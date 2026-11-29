import crypto from 'node:crypto';
import {
  AlertEventItem,
  AlertEventSeverity,
  AlertKind,
  MeterTelemetry,
} from '@smartmeter/shared';
import { VoltFlowSupabaseClient } from '../lib/supabase';

export interface AlertRuleConfig {
  kind: AlertKind;
  severity: AlertEventSeverity;
  threshold: number;
  minDurationMs: number;
  hysteresisMs: number;
  cooldownMs: number;
  evaluate: (tel: MeterTelemetry) => boolean;
  getMetricValue: (tel: MeterTelemetry) => number;
  isMoreExtreme: (currentVal: number, peakVal: number) => boolean;
  formatMessage: (val: number, threshold: number) => string;
}

export const ALERT_RULES: AlertRuleConfig[] = [
  {
    kind: 'voltage_sag',
    severity: 'critical',
    threshold: 207.0,
    minDurationMs: 3000,
    hysteresisMs: 5000,
    cooldownMs: 60000,
    evaluate: (tel) => tel.vRms < 207.0,
    getMetricValue: (tel) => tel.vRms,
    isMoreExtreme: (current, peak) => current < peak,
    formatMessage: (val, thresh) =>
      `Voltage sag detected: ${val.toFixed(2)} V dropped below ${thresh.toFixed(2)} V statutory limit`,
  },
  {
    kind: 'voltage_surge',
    severity: 'critical',
    threshold: 253.0,
    minDurationMs: 3000,
    hysteresisMs: 5000,
    cooldownMs: 60000,
    evaluate: (tel) => tel.vRms > 253.0,
    getMetricValue: (tel) => tel.vRms,
    isMoreExtreme: (current, peak) => current > peak,
    formatMessage: (val, thresh) =>
      `Voltage surge detected: ${val.toFixed(2)} V exceeded ${thresh.toFixed(2)} V statutory limit`,
  },
  {
    kind: 'frequency_low',
    severity: 'warning',
    threshold: 49.5,
    minDurationMs: 3000,
    hysteresisMs: 5000,
    cooldownMs: 60000,
    evaluate: (tel) => tel.frequencyHz < 49.5,
    getMetricValue: (tel) => tel.frequencyHz,
    isMoreExtreme: (current, peak) => current < peak,
    formatMessage: (val, thresh) =>
      `Grid frequency under-excursion: ${val.toFixed(2)} Hz dropped below ${thresh.toFixed(2)} Hz`,
  },
  {
    kind: 'frequency_high',
    severity: 'warning',
    threshold: 50.5,
    minDurationMs: 3000,
    hysteresisMs: 5000,
    cooldownMs: 60000,
    evaluate: (tel) => tel.frequencyHz > 50.5,
    getMetricValue: (tel) => tel.frequencyHz,
    isMoreExtreme: (current, peak) => current > peak,
    formatMessage: (val, thresh) =>
      `Grid frequency over-excursion: ${val.toFixed(2)} Hz exceeded ${thresh.toFixed(2)} Hz`,
  },
  {
    kind: 'overload_warning',
    severity: 'warning',
    threshold: 3600.0,
    minDurationMs: 3000,
    hysteresisMs: 5000,
    cooldownMs: 60000,
    evaluate: (tel) => tel.activePowerW >= 3600.0,
    getMetricValue: (tel) => tel.activePowerW,
    isMoreExtreme: (current, peak) => current > peak,
    formatMessage: (val, thresh) =>
      `Outlet power warning: ${val.toFixed(1)} W reached ${thresh.toFixed(1)} W threshold`,
  },
  {
    kind: 'overload_critical',
    severity: 'critical',
    threshold: 4000.0,
    minDurationMs: 3000,
    hysteresisMs: 5000,
    cooldownMs: 60000,
    evaluate: (tel) => tel.activePowerW >= 4000.0,
    getMetricValue: (tel) => tel.activePowerW,
    isMoreExtreme: (current, peak) => current > peak,
    formatMessage: (val, thresh) =>
      `Outlet continuous capacity trip limit: ${val.toFixed(1)} W reached ${thresh.toFixed(1)} W maximum`,
  },
  {
    kind: 'current_high',
    severity: 'warning',
    threshold: 16.0,
    minDurationMs: 3000,
    hysteresisMs: 5000,
    cooldownMs: 60000,
    evaluate: (tel) => tel.iRms >= 16.0,
    getMetricValue: (tel) => tel.iRms,
    isMoreExtreme: (current, peak) => current > peak,
    formatMessage: (val, thresh) =>
      `Outlet current draw capacity warning: ${val.toFixed(2)} A reached ${thresh.toFixed(2)} A`,
  },
];

interface AlertKindRuntimeState {
  status: 'IDLE' | 'PENDING_OPEN' | 'OPEN' | 'COOLDOWN';
  pendingStartedAt?: number;
  initialValue?: number;
  eventId?: string;
  startedAt?: number;
  peakValue?: number;
  threshold?: number;
  severity?: AlertEventSeverity;
  message?: string;
  clearStartedAt?: number;
  cooldownUntil?: number;
}

interface DeviceAlertState {
  deviceId: string;
  kinds: Map<AlertKind, AlertKindRuntimeState>;
  lastActivityAt: number;
}

export interface AlertEngineOptions {
  supabase: VoltFlowSupabaseClient;
  logger?: any;
  onAlert?: (deviceId: string, alert: AlertEventItem) => void;
  now?: () => number;
  maxTrackedDevices?: number;
}

export class AlertEngine {
  private readonly supabase: VoltFlowSupabaseClient;
  private readonly logger?: any;
  private readonly onAlert?: (deviceId: string, alert: AlertEventItem) => void;
  private readonly now: () => number;
  private readonly maxTrackedDevices: number;

  private deviceStates = new Map<string, DeviceAlertState>();
  private offlineRecoveryTimers = new Map<string, NodeJS.Timeout>();
  private errorCount = 0;
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(options: AlertEngineOptions) {
    this.supabase = options.supabase;
    this.logger = options.logger;
    this.onAlert = options.onAlert;
    this.now = options.now ?? Date.now;
    this.maxTrackedDevices = options.maxTrackedDevices ?? 10000;

    // Periodic sweep for bounded memory + 1-minute backup reconciler for orphaned device_offline alerts
    this.sweepTimer = setInterval(() => {
      this.purgeStaleDeviceStates();
      this.reconcileOfflineAlerts().catch(() => {});
    }, 60000);
    if (this.sweepTimer.unref) {
      this.sweepTimer.unref();
    }
  }

  public getErrorCount(): number {
    return this.errorCount;
  }

  /**
   * Loads open alert events from database on API startup.
   * Ensures restarts do not duplicate open alert events.
   */
  public async init(): Promise<void> {
    try {
      const { data: openRows, error } = await this.supabase
        .from('alert_events')
        .select('*')
        .is('ended_at', null);

      if (error) {
        this.logger?.error({ err: error }, 'Failed to load open alert events on engine init');
        return;
      }

      if (openRows && Array.isArray(openRows)) {
        for (const row of openRows) {
          const deviceId = String(row.device_id).toLowerCase();
          const devState = this.getOrCreateDeviceState(deviceId);
          const kind = row.kind as AlertKind;
          const kState = devState.kinds.get(kind);
          if (kState) {
            kState.status = 'OPEN';
            kState.eventId = row.id;
            kState.startedAt = new Date(row.started_at).getTime();
            kState.peakValue = Number(row.peak_value ?? row.threshold);
            kState.threshold = Number(row.threshold);
            kState.severity = row.severity as AlertEventSeverity;
            kState.message = row.message ?? '';
            kState.clearStartedAt = undefined;
          }
        }
        this.logger?.info({ count: openRows.length }, 'AlertEngine loaded open alerts from DB on startup');
      }

      // Backup reconciler on API startup: close any orphaned device_offline alerts whose device is already newer
      await this.reconcileOfflineAlerts();
    } catch (err) {
      this.errorCount++;
      this.logger?.error({ err }, 'Unexpected exception during AlertEngine.init()');
    }
  }

  /**
   * Backup reconciler: closes any open device_offline alert whose device already has
   * last_seen_at newer than the alert's started_at.
   */
  public async reconcileOfflineAlerts(): Promise<number> {
    let closedCount = 0;
    try {
      const { data: openOffline, error } = await this.supabase
        .from('alert_events')
        .select('*')
        .eq('kind', 'device_offline')
        .is('ended_at', null);

      if (error || !openOffline || !Array.isArray(openOffline) || openOffline.length === 0) {
        return 0;
      }

      const deviceIds = Array.from(new Set(openOffline.map((r: any) => String(r.device_id).toLowerCase())));
      const { data: devices, error: devErr } = await this.supabase
        .from('devices')
        .select('id, online, last_seen_at')
        .in('id', deviceIds);

      if (devErr || !devices || !Array.isArray(devices)) {
        return 0;
      }

      const deviceMap = new Map<string, any>();
      for (const d of devices) {
        deviceMap.set(String(d.id).toLowerCase(), d);
      }

      const nowMs = this.now();
      for (const row of openOffline) {
        const deviceId = String(row.device_id).toLowerCase();
        const dev = deviceMap.get(deviceId);
        if (!dev?.last_seen_at) continue;

        const startedMs = new Date(row.started_at).getTime();
        const lastSeenMs = new Date(dev.last_seen_at).getTime();
        if (!Number.isFinite(startedMs) || !Number.isFinite(lastSeenMs)) continue;
        if (lastSeenMs <= startedMs) continue;

        const endedAtMs = Math.max(lastSeenMs, startedMs);
        const endedAtIso = new Date(endedAtMs).toISOString();

        const { error: updErr } = await this.supabase
          .from('alert_events')
          .update({ ended_at: endedAtIso })
          .eq('id', row.id);

        if (updErr) {
          this.logger?.error({ err: updErr, eventId: row.id, deviceId }, 'Reconciler failed to close orphaned device_offline alert');
          continue;
        }

        closedCount++;
        this.cancelOfflineRecoveryTimer(deviceId);

        const devState = this.getOrCreateDeviceState(deviceId);
        const kState = devState.kinds.get('device_offline');
        if (kState) {
          kState.status = 'COOLDOWN';
          kState.cooldownUntil = nowMs + 60000;
          kState.clearStartedAt = undefined;
          kState.eventId = row.id;
        }

        const alertItem: AlertEventItem = {
          id: row.id,
          deviceId,
          kind: 'device_offline',
          severity: (row.severity as AlertEventSeverity) || 'critical',
          startedAt: row.started_at,
          endedAt: endedAtIso,
          peakValue: Number(row.peak_value ?? 0),
          threshold: Number(row.threshold ?? 0),
          message: row.message ?? '',
          acknowledgedBy: row.acknowledged_by ?? null,
          acknowledgedAt: row.acknowledged_at ?? null,
        };

        try {
          this.onAlert?.(deviceId, alertItem);
        } catch {
          // Non-fatal WS broadcast failure
        }
      }

      if (closedCount > 0) {
        this.logger?.info({ closedCount }, 'AlertEngine reconciler closed orphaned device_offline alerts');
      }
    } catch (err) {
      this.errorCount++;
      this.logger?.error({ err }, 'Unexpected exception during AlertEngine.reconcileOfflineAlerts()');
    }
    return closedCount;
  }

  /**
   * Ingest path entry for electrical readings.
   * NEVER throws into the ingest path.
   */
  public async processTelemetry(telemetry: MeterTelemetry): Promise<void> {
    try {
      const deviceId = telemetry.deviceId.toLowerCase();
      const now = this.now();
      const devState = this.getOrCreateDeviceState(deviceId);
      devState.lastActivityAt = now;

      // Incoming telemetry proves the meter is online: advance any open device_offline recovery too
      const offlineState = devState.kinds.get('device_offline');
      if (offlineState && offlineState.status === 'OPEN') {
        await this.updateKindState(
          deviceId,
          'device_offline',
          offlineState,
          false,
          0,
          0,
          'critical',
          0,
          5000,
          60000,
          () => false,
          () => 'Smart meter disconnected from broker (presence lost or stale)',
          now
        );
      }

      // Evaluate each electrical rule
      for (const rule of ALERT_RULES) {
        const kState = devState.kinds.get(rule.kind)!;
        const conditionMet = rule.evaluate(telemetry);
        const currentVal = rule.getMetricValue(telemetry);

        await this.updateKindState(
          deviceId,
          rule.kind,
          kState,
          conditionMet,
          currentVal,
          rule.threshold,
          rule.severity,
          rule.minDurationMs,
          rule.hysteresisMs,
          rule.cooldownMs,
          rule.isMoreExtreme,
          rule.formatMessage,
          now
        );
      }
    } catch (err) {
      this.errorCount++;
      this.logger?.error({ err }, 'Error in AlertEngine.processTelemetry');
    }
  }

  /**
   * Ingest path entry for device online/offline transitions.
   * NEVER throws into the ingest path.
   */
  public async processStatus(deviceIdRaw: string, online: boolean): Promise<void> {
    try {
      const deviceId = deviceIdRaw.toLowerCase();
      const now = this.now();
      const devState = this.getOrCreateDeviceState(deviceId);
      devState.lastActivityAt = now;

      const kind: AlertKind = 'device_offline';
      const kState = devState.kinds.get(kind)!;
      const conditionMet = !online; // Active when offline
      const currentVal = 0;
      const threshold = 0;
      const severity: AlertEventSeverity = 'critical';
      const minDurationMs = 0; // 0s duration for offline: opens immediately
      const hysteresisMs = 5000; // 5s online before closing
      const cooldownMs = 60000;

      await this.updateKindState(
        deviceId,
        kind,
        kState,
        conditionMet,
        currentVal,
        threshold,
        severity,
        minDurationMs,
        hysteresisMs,
        cooldownMs,
        () => false,
        () => 'Smart meter disconnected from broker (presence lost or stale)',
        now
      );
    } catch (err) {
      this.errorCount++;
      this.logger?.error({ err }, 'Error in AlertEngine.processStatus');
    }
  }

  private async updateKindState(
    deviceId: string,
    kind: AlertKind,
    kState: AlertKindRuntimeState,
    conditionMet: boolean,
    currentVal: number,
    threshold: number,
    severity: AlertEventSeverity,
    minDurationMs: number,
    hysteresisMs: number,
    cooldownMs: number,
    isMoreExtreme: (current: number, peak: number) => boolean,
    formatMessage: (val: number, threshold: number) => string,
    now: number
  ): Promise<void> {
    // 1. Check if cooldown has expired
    if (kState.status === 'COOLDOWN') {
      if (kState.cooldownUntil && now >= kState.cooldownUntil) {
        kState.status = 'IDLE';
        kState.cooldownUntil = undefined;
      } else {
        // Still cooling down: ignore condition triggers
        return;
      }
    }

    // 2. IDLE state: transition to PENDING_OPEN or OPEN immediately if minDurationMs === 0
    if (kState.status === 'IDLE') {
      if (conditionMet) {
        if (minDurationMs === 0) {
          // Open immediately
          await this.openAlert(deviceId, kind, currentVal, threshold, severity, formatMessage(currentVal, threshold), now);
        } else {
          kState.status = 'PENDING_OPEN';
          kState.pendingStartedAt = now;
          kState.initialValue = currentVal;
        }
      }
      return;
    }

    // 3. PENDING_OPEN state: check if condition held for min duration
    if (kState.status === 'PENDING_OPEN') {
      if (conditionMet) {
        const elapsed = now - (kState.pendingStartedAt || now);
        if (elapsed >= minDurationMs) {
          // Hold duration satisfied -> Open alert!
          const peakVal = isMoreExtreme(currentVal, kState.initialValue ?? currentVal)
            ? currentVal
            : kState.initialValue ?? currentVal;
          await this.openAlert(deviceId, kind, peakVal, threshold, severity, formatMessage(peakVal, threshold), now);
        }
      } else {
        // Condition cleared before min duration elapsed -> revert to IDLE
        kState.status = 'IDLE';
        kState.pendingStartedAt = undefined;
        kState.initialValue = undefined;
      }
      return;
    }

    // 4. OPEN state: track peak and manage hysteresis clear timer
    if (kState.status === 'OPEN') {
      if (conditionMet) {
        // Condition still holds: reset hysteresis clear timer
        kState.clearStartedAt = undefined;
        if (kind === 'device_offline') {
          this.cancelOfflineRecoveryTimer(deviceId);
        }

        // Update peak value while open
        if (kState.peakValue !== undefined && isMoreExtreme(currentVal, kState.peakValue)) {
          kState.peakValue = currentVal;
          if (kState.eventId) {
            Promise.resolve(
              this.supabase
                .from('alert_events')
                .update({ peak_value: currentVal })
                .eq('id', kState.eventId)
            ).catch(() => {});
          }
        }
      } else {
        // Condition is clear: check 5s hysteresis
        if (kState.clearStartedAt === undefined) {
          kState.clearStartedAt = now;
          if (kind === 'device_offline') {
            this.scheduleOfflineRecoveryTimer(deviceId, kState, hysteresisMs, cooldownMs);
          }
        } else {
          const clearElapsed = now - kState.clearStartedAt;
          if (clearElapsed >= hysteresisMs) {
            // Cleared for 5s -> Close alert!
            if (kind === 'device_offline') {
              this.cancelOfflineRecoveryTimer(deviceId);
            }
            await this.closeAlert(deviceId, kind, kState, cooldownMs, now);
          }
        }
      }
    }
  }

  private async openAlert(
    deviceId: string,
    kind: AlertKind,
    peakValue: number,
    threshold: number,
    severity: AlertEventSeverity,
    message: string,
    now: number
  ): Promise<void> {
    const devState = this.getOrCreateDeviceState(deviceId);
    const kState = devState.kinds.get(kind)!;

    const startedAtIso = new Date(now).toISOString();
    const eventId = crypto.randomUUID();

    kState.status = 'OPEN';
    kState.eventId = eventId;
    kState.startedAt = now;
    kState.peakValue = peakValue;
    kState.threshold = threshold;
    kState.severity = severity;
    kState.message = message;
    kState.clearStartedAt = undefined;
    kState.pendingStartedAt = undefined;

    try {
      const { data, error } = await this.supabase
        .from('alert_events')
        .insert({
          id: eventId,
          device_id: deviceId,
          kind,
          severity,
          started_at: startedAtIso,
          ended_at: null,
          peak_value: peakValue,
          threshold,
          message,
        })
        .select('*')
        .single();

      if (error) {
        this.logger?.error({ err: error, deviceId, kind }, 'Failed to insert alert_event row');
        return;
      }

      const alertItem: AlertEventItem = {
        id: eventId,
        deviceId,
        kind,
        severity,
        startedAt: startedAtIso,
        endedAt: null,
        peakValue,
        threshold,
        message,
        acknowledgedBy: null,
        acknowledgedAt: null,
      };

      try {
        this.onAlert?.(deviceId, alertItem);
      } catch (wsErr) {
        this.logger?.debug({ wsErr }, 'Failed to broadcast open alert frame');
      }
    } catch (err) {
      this.errorCount++;
      this.logger?.error({ err, deviceId, kind }, 'Async insert alert exception');
    }
  }

  private async closeAlert(
    deviceId: string,
    kind: AlertKind,
    kState: AlertKindRuntimeState,
    cooldownMs: number,
    now: number
  ): Promise<void> {
    const eventId = kState.eventId;
    const endedAtIso = new Date(now).toISOString();
    const peakVal = kState.peakValue ?? kState.threshold ?? 0;
    const thresh = kState.threshold ?? 0;
    const sev = kState.severity ?? 'warning';
    const msg = kState.message ?? '';
    const startedAtIso = kState.startedAt ? new Date(kState.startedAt).toISOString() : endedAtIso;

    // Transition in-memory state to COOLDOWN
    kState.status = 'COOLDOWN';
    kState.cooldownUntil = now + cooldownMs;
    kState.clearStartedAt = undefined;

    if (eventId) {
      try {
        const { error } = await this.supabase
          .from('alert_events')
          .update({
            ended_at: endedAtIso,
            peak_value: peakVal,
          })
          .eq('id', eventId);

        if (error) {
          this.logger?.error({ err: error, eventId }, 'Failed to close alert_event in DB');
        }
      } catch (err) {
        this.errorCount++;
        this.logger?.error({ err, eventId }, 'Async close alert exception');
      }

      const alertItem: AlertEventItem = {
        id: eventId,
        deviceId,
        kind,
        severity: sev,
        startedAt: startedAtIso,
        endedAt: endedAtIso,
        peakValue: peakVal,
        threshold: thresh,
        message: msg,
        acknowledgedBy: null,
        acknowledgedAt: null,
      };

      try {
        this.onAlert?.(deviceId, alertItem);
      } catch (wsErr) {
        this.logger?.debug({ wsErr }, 'Failed to broadcast closed alert frame');
      }
    }
  }

  private getOrCreateDeviceState(deviceId: string): DeviceAlertState {
    let state = this.deviceStates.get(deviceId);
    if (!state) {
      state = {
        deviceId,
        kinds: new Map(),
        lastActivityAt: this.now(),
      };
      // Initialize all kinds in IDLE state
      const allKinds: AlertKind[] = [
        'voltage_sag',
        'voltage_surge',
        'frequency_low',
        'frequency_high',
        'overload_warning',
        'overload_critical',
        'current_high',
        'device_offline',
      ];
      for (const k of allKinds) {
        state.kinds.set(k, { status: 'IDLE' });
      }

      // Check max tracked devices capacity
      if (this.deviceStates.size >= this.maxTrackedDevices) {
        this.purgeStaleDeviceStates();
      }

      this.deviceStates.set(deviceId, state);
    }
    return state;
  }

  /**
   * Purges device states that are purely IDLE (no pending, open, or cooling alerts)
   * to guarantee bounded memory consumption.
   */
  private purgeStaleDeviceStates(): void {
    const now = this.now();
    for (const [deviceId, state] of this.deviceStates.entries()) {
      let isBusy = false;
      for (const kState of state.kinds.values()) {
        if (kState.status === 'PENDING_OPEN' || kState.status === 'OPEN') {
          isBusy = true;
          break;
        }
        if (kState.status === 'COOLDOWN') {
          if (kState.cooldownUntil && now < kState.cooldownUntil) {
            isBusy = true;
            break;
          } else {
            kState.status = 'IDLE';
            kState.cooldownUntil = undefined;
          }
        }
      }

      if (!isBusy && now - state.lastActivityAt > 300000) {
        this.deviceStates.delete(deviceId);
      }
    }
  }

  private scheduleOfflineRecoveryTimer(
    deviceId: string,
    kState: AlertKindRuntimeState,
    hysteresisMs: number,
    cooldownMs: number,
    delayMs = hysteresisMs
  ): void {
    this.cancelOfflineRecoveryTimer(deviceId);
    const timer = setTimeout(() => {
      this.offlineRecoveryTimers.delete(deviceId);
      if (kState.status !== 'OPEN' || kState.clearStartedAt === undefined) {
        return;
      }
      const nowMs = this.now();
      const elapsed = nowMs - kState.clearStartedAt;
      if (elapsed >= hysteresisMs) {
        this.closeAlert(deviceId, 'device_offline', kState, cooldownMs, nowMs).catch((err) => {
          this.errorCount++;
          this.logger?.error({ err, deviceId }, 'Failed to close device_offline in recovery timer');
        });
      } else {
        const remaining = Math.max(50, hysteresisMs - elapsed);
        this.scheduleOfflineRecoveryTimer(deviceId, kState, hysteresisMs, cooldownMs, remaining);
      }
    }, delayMs);

    if (timer.unref) {
      timer.unref();
    }
    this.offlineRecoveryTimers.set(deviceId, timer);
  }

  private cancelOfflineRecoveryTimer(deviceId: string): void {
    const existing = this.offlineRecoveryTimers.get(deviceId);
    if (existing) {
      clearTimeout(existing);
      this.offlineRecoveryTimers.delete(deviceId);
    }
  }

  public getDeviceState(deviceId: string): DeviceAlertState | undefined {
    return this.deviceStates.get(deviceId.toLowerCase());
  }

  public close(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    for (const timer of this.offlineRecoveryTimers.values()) {
      clearTimeout(timer);
    }
    this.offlineRecoveryTimers.clear();
  }
}
