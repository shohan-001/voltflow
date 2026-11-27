import { Logger } from 'pino';
import {
  mapWireToMeterTelemetry,
  MeterTelemetry,
  RelayState,
  WireMeterTelemetry,
  WireMeterTelemetrySchema,
} from '@smartmeter/shared';
import { VoltFlowSupabaseClient } from '../lib/supabase';
import { DeviceExistenceCache } from './deviceCache';
import { IngestionDropCounters } from './dropCounters';
import { AlertEngine } from '../alerts/alertEngine';

export interface RawReadingRow {
  device_id: string;
  received_at: string;
  device_ts: string | null;
  seq: number;
  voltage: number;
  current: number;
  frequency: number;
  active_power: number;
  apparent_power: number;
  reactive_power: number;
  power_factor: number;
  active_energy: number;
  reactive_energy: number;
  relay: RelayState;
}

interface RetryItem {
  row: RawReadingRow;
  attempts: number;
}

interface DeviceRuntimeState {
  online: boolean;
  relayState?: RelayState;
  lastSeenAt: Date;
  lastTelemetryAt: Date | null;
  lastDbTouchAt: number;
}

export type ConnectivityTransitionReason =
  | 'telemetry'
  | 'status_online'
  | 'last_will_or_status_offline'
  | 'stale_timeout';

export interface TelemetryIngestOptions {
  supabase: VoltFlowSupabaseClient;
  logger?: any;
  dbFlushIntervalMs?: number;
  staleCheckIntervalMs?: number;
  staleTimeoutMs?: number;
  transitionLogCooldownMs?: number;
  now?: () => number;
  alertEngine?: AlertEngine;
}

const TELEMETRY_TOPIC_REGEX = /^meters\/([0-9a-f]{12})\/telemetry$/;
const STATUS_TOPIC_REGEX = /^meters\/([0-9a-f]{12})\/status$/;
const RELAY_STATE_TOPIC_REGEX = /^meters\/([0-9a-f]{12})\/relay\/state$/;

export class TelemetryIngestService {
  private readonly supabase: VoltFlowSupabaseClient;
  private readonly logger?: any;
  private readonly dbFlushIntervalMs: number;
  private readonly staleCheckIntervalMs: number;
  private readonly staleTimeoutMs: number;
  private readonly transitionLogCooldownMs: number;
  private readonly now: () => number;

  private deviceCache: DeviceExistenceCache;
  private dropCounters: IngestionDropCounters;
  private alertEngine?: AlertEngine;

  // In-memory latest state per device
  private latestReadings = new Map<string, MeterTelemetry>();
  private deviceStates = new Map<string, DeviceRuntimeState>();
  private devicesSeenSet = new Set<string>();

  // Pub/Sub listeners for WebSocket / live feeds
  private telemetrySubscribers = new Map<string, Set<(data: MeterTelemetry) => void>>();
  private statusSubscribers = new Set<(deviceId: string, online: boolean) => void>();
  private relaySubscribers = new Set<(deviceId: string, relayState: RelayState) => void>();

  // DB batching & retry buffers
  private pendingLatestRows = new Map<string, RawReadingRow>();
  private retryBuffers = new Map<string, RetryItem[]>(); // max 500 rows per device
  private flushTimer: NodeJS.Timeout | null = null;
  private staleTimer: NodeJS.Timeout | null = null;
  private isFlushing = false;
  private retryBackoffMs = 1000;
  private nextFlushAllowedAt = 0;
  private droppedRetryCount = 0;
  private lastHandlerErrorLoggedAt = 0;
  private lastSchemaErrorLoggedAt = 0;
  private lastTransitionLogAt = new Map<string, number>();
  private suppressedTransitionLogs = new Map<string, number>();
  private ingestHealthy = true;

  constructor(options: TelemetryIngestOptions) {
    this.supabase = options.supabase;
    this.logger = options.logger;
    this.dbFlushIntervalMs = options.dbFlushIntervalMs ?? 5000;
    this.staleCheckIntervalMs = options.staleCheckIntervalMs ?? 2500;
    this.staleTimeoutMs = options.staleTimeoutMs ?? 20000;
    this.transitionLogCooldownMs = options.transitionLogCooldownMs ?? 5000;
    this.now = options.now ?? Date.now;

    this.deviceCache = new DeviceExistenceCache(this.supabase);
    this.dropCounters = new IngestionDropCounters(this.logger);
    this.alertEngine = options.alertEngine;

    this.startTimers();
  }

  public setAlertEngine(engine: AlertEngine): void {
    this.alertEngine = engine;
  }

  public getDropCounters(): IngestionDropCounters {
    return this.dropCounters;
  }

  public getDroppedRetryCount(): number {
    return this.droppedRetryCount;
  }

  public getRetryBackoffMs(): number {
    return this.retryBackoffMs;
  }

  public getNextFlushAllowedAt(): number {
    return this.nextFlushAllowedAt;
  }

  public getDevicesSeenCount(): number {
    return this.devicesSeenSet.size;
  }

  public isIngestHealthy(): boolean {
    return this.ingestHealthy;
  }

  public getLatest(deviceId: string): MeterTelemetry | null {
    return this.latestReadings.get(deviceId.toLowerCase()) || null;
  }

  public isDeviceOnline(deviceId: string): boolean {
    const state = this.deviceStates.get(deviceId.toLowerCase());
    return Boolean(state?.online);
  }

  public subscribe(deviceId: string, cb: (data: MeterTelemetry) => void): () => void {
    const id = deviceId.toLowerCase();
    if (!this.telemetrySubscribers.has(id)) {
      this.telemetrySubscribers.set(id, new Set());
    }
    this.telemetrySubscribers.get(id)!.add(cb);
    return () => {
      this.unsubscribe(id, cb);
    };
  }

  public unsubscribe(deviceId: string, cb: (data: MeterTelemetry) => void): void {
    const id = deviceId.toLowerCase();
    this.telemetrySubscribers.get(id)?.delete(cb);
    if (this.telemetrySubscribers.get(id)?.size === 0) {
      this.telemetrySubscribers.delete(id);
    }
  }

  public onStatusChange(cb: (deviceId: string, online: boolean) => void): () => void {
    this.statusSubscribers.add(cb);
    return () => {
      this.statusSubscribers.delete(cb);
    };
  }

  public onRelayStateChange(cb: (deviceId: string, relayState: RelayState) => void): () => void {
    this.relaySubscribers.add(cb);
    return () => {
      this.relaySubscribers.delete(cb);
    };
  }

  public waitForRelayState(deviceId: string, targetState: RelayState, timeoutMs = 4000): Promise<boolean> {
    const normalizedId = deviceId.toLowerCase();
    return new Promise((resolve) => {
      // Check if current state already matches target
      const current = this.deviceStates.get(normalizedId)?.relayState;
      if (current === targetState) {
        return resolve(true);
      }

      let timer: NodeJS.Timeout | null = null;
      const unsubscribe = this.onRelayStateChange((changedId, newState) => {
        if (changedId.toLowerCase() === normalizedId && newState === targetState) {
          if (timer) clearTimeout(timer);
          unsubscribe();
          resolve(true);
        }
      });

      timer = setTimeout(() => {
        unsubscribe();
        resolve(false);
      }, timeoutMs);

      if (timer.unref) {
        timer.unref();
      }
    });
  }

  /**
   * Primary entry point for incoming MQTT messages from VoltFlowMqttClient.
   */
  public async handleMessage(topic: string, payload: Buffer | string): Promise<boolean> {
    try {
      const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload, 'utf8');

      // 1. Topic Parsing
      const telMatch = topic.match(TELEMETRY_TOPIC_REGEX);
      if (telMatch) {
        return await this.handleTelemetry(telMatch[1], buf);
      }

      const statusMatch = topic.match(STATUS_TOPIC_REGEX);
      if (statusMatch) {
        return await this.handleStatus(statusMatch[1], buf);
      }

      const relayMatch = topic.match(RELAY_STATE_TOPIC_REGEX);
      if (relayMatch) {
        return await this.handleRelayState(relayMatch[1], buf);
      }

      // Invalid topic pattern
      this.dropCounters.increment('bad_topic');
      return false;
    } catch (err: any) {
      this.dropCounters.increment('handler_error');
      const now = this.now();
      if (now - this.lastHandlerErrorLoggedAt > 5000) {
        this.lastHandlerErrorLoggedAt = now;
        this.logger?.error(
          { topic, err: err instanceof Error ? err.message : String(err) },
          'Error in handleMessage; dropped message'
        );
      }
      return false;
    }
  }

  private async handleTelemetry(topicDeviceId: string, payload: Buffer): Promise<boolean> {
    const currentMs = this.now();
    const serverReceivedAt = new Date(currentMs);

    // 1. Payload size check (max 2 KB = 2048 bytes)
    if (payload.length > 2048) {
      this.dropCounters.increment('too_large');
      return false;
    }

    // 2. Parse JSON
    let json: any;
    try {
      json = JSON.parse(payload.toString('utf8'));
    } catch {
      this.dropCounters.increment('bad_json');
      return false;
    }

    // 3. Schema validation against WireMeterTelemetrySchema
    const parseResult = WireMeterTelemetrySchema.safeParse(json);
    if (!parseResult.success) {
      const hasRangeIssue = parseResult.error.issues.some(
        (issue) => issue.code === 'too_small' || issue.code === 'too_big'
      );
      if (hasRangeIssue) {
        this.dropCounters.increment('out_of_range');
      } else {
        this.dropCounters.increment('schema');
      }
      return false;
    }

    const wire = parseResult.data;

    // 4. Device ID match: payload device_id must equal topic deviceId
    if (wire.device_id.toLowerCase() !== topicDeviceId.toLowerCase()) {
      this.dropCounters.increment('id_mismatch');
      return false;
    }

    // 5. Unknown device check (cached query against devices table)
    const exists = await this.deviceCache.hasDevice(topicDeviceId);
    if (!exists) {
      this.dropCounters.increment('unknown_device');
      return false;
    }

    // 6. Range checks matching database constraints
    // voltage: 0-320 V, current: 0-20 A, frequency: 40-70 Hz, power_factor: 0-1, reactive_power >= 0
    if (
      wire.voltage < 0 ||
      wire.voltage > 320 ||
      wire.current < 0 ||
      wire.current > 20 ||
      wire.frequency < 40 ||
      wire.frequency > 70 ||
      wire.power_factor < 0 ||
      wire.power_factor > 1 ||
      wire.reactive_power < 0
    ) {
      this.dropCounters.increment('out_of_range');
      return false;
    }

    // 7. Authoritative receive timestamp & mapping to canonical MeterTelemetry
    // Note: NEVER reject reading because of bad wire.ts (server time is authoritative)
    const canonical = mapWireToMeterTelemetry(wire, serverReceivedAt);
    const normalizedId = topicDeviceId.toLowerCase();

    // Track devices seen
    this.devicesSeenSet.add(normalizedId);

    // Update in-memory latest reading
    this.latestReadings.set(normalizedId, canonical);

    // Update in-memory device state
    const nowMs = serverReceivedAt.getTime();
    const existingState = this.deviceStates.get(normalizedId);
    const wasOffline = !existingState || !existingState.online;

    this.deviceStates.set(normalizedId, {
      online: true,
      relayState: wire.relay,
      lastSeenAt: serverReceivedAt,
      lastTelemetryAt: serverReceivedAt,
      lastDbTouchAt: existingState?.lastDbTouchAt || 0,
    });

    if (wasOffline) {
      this.emitStatus(normalizedId, true, 'telemetry');
    }

    // Refresh DB last_seen_at & online status at most every 30s or on offline->online transition
    const lastTouch = existingState?.lastDbTouchAt || 0;
    if (wasOffline || nowMs - lastTouch > 30000) {
      const state = this.deviceStates.get(normalizedId)!;
      state.lastDbTouchAt = nowMs;
      Promise.resolve(
        this.supabase
          .from('devices')
          .update({
            online: true,
            last_seen_at: serverReceivedAt.toISOString(),
            relay_state: wire.relay,
          })
          .eq('id', normalizedId)
      )
        .then(({ error }: any) => {
          if (error) {
            this.logger?.error({ err: error, deviceId: normalizedId }, 'Failed to touch device last_seen_at in DB');
          }
        })
        .catch(() => {});
    }

    // Queue latest reading row for next DB flush
    let deviceTs: string | null = null;
    if (
      typeof wire.ts === 'number' &&
      Number.isFinite(wire.ts) &&
      Number.isInteger(wire.ts) &&
      wire.ts >= 946684800 &&
      wire.ts <= 4102444800
    ) {
      try {
        const d = new Date(wire.ts * 1000);
        deviceTs = d.toISOString();
      } catch {
        deviceTs = null;
      }
    }

    this.pendingLatestRows.set(normalizedId, {
      device_id: normalizedId,
      received_at: serverReceivedAt.toISOString(),
      device_ts: deviceTs,
      seq: wire.seq,
      voltage: wire.voltage,
      current: wire.current,
      frequency: wire.frequency,
      active_power: wire.active_power,
      apparent_power: wire.apparent_power,
      reactive_power: Math.abs(wire.reactive_power),
      power_factor: wire.power_factor,
      active_energy: wire.active_energy,
      reactive_energy: wire.reactive_energy,
      relay: wire.relay,
    });

    // Notify live subscribers (e.g. WebSocket feed)
    this.emitTelemetry(normalizedId, canonical);
    return true;
  }

  private async handleStatus(topicDeviceId: string, payload: Buffer): Promise<boolean> {
    const normalizedId = topicDeviceId.toLowerCase();
    const text = payload.toString('utf8').trim().toLowerCase();

    if (text !== 'online' && text !== 'offline') {
      this.dropCounters.increment('schema');
      return false;
    }

    // 1. Unknown device check: MUST run DeviceExistenceCache check BEFORE touching any in-memory state or DB
    const exists = await this.deviceCache.hasDevice(normalizedId);
    if (!exists) {
      this.dropCounters.increment('unknown_device');
      return false;
    }

    // Track devices seen for known devices
    this.devicesSeenSet.add(normalizedId);

    const isOnline = text === 'online';
    const now = new Date(this.now());
    const nowMs = now.getTime();

    const existingState = this.deviceStates.get(normalizedId);
    const stateChanged = !existingState || existingState.online !== isOnline;

    this.deviceStates.set(normalizedId, {
      online: isOnline,
      relayState: existingState?.relayState,
      lastSeenAt: now,
      lastTelemetryAt: existingState?.lastTelemetryAt ?? null,
      lastDbTouchAt: existingState?.lastDbTouchAt || 0,
    });

    if (stateChanged) {
      this.emitStatus(
        normalizedId,
        isOnline,
        isOnline ? 'status_online' : 'last_will_or_status_offline'
      );
    }

    const lastTouch = existingState?.lastDbTouchAt || 0;
    if (stateChanged || nowMs - lastTouch > 30000) {
      const state = this.deviceStates.get(normalizedId)!;
      state.lastDbTouchAt = nowMs;

      Promise.resolve(
        this.supabase
          .from('devices')
          .update({
            online: isOnline,
            last_seen_at: now.toISOString(),
          })
          .eq('id', normalizedId)
      )
        .then(({ error }: any) => {
          if (error) {
            this.logger?.error({ err: error, deviceId: normalizedId }, 'Failed to update device status in DB');
          }
        })
        .catch(() => {});
    }
    return true;
  }

  private async handleRelayState(topicDeviceId: string, payload: Buffer): Promise<boolean> {
    const normalizedId = topicDeviceId.toLowerCase();
    const text = payload.toString('utf8').trim().toUpperCase();

    if (text !== 'ON' && text !== 'OFF') {
      this.dropCounters.increment('schema');
      return false;
    }

    // 1. Unknown device check: MUST run DeviceExistenceCache check BEFORE touching any in-memory state or DB
    const exists = await this.deviceCache.hasDevice(normalizedId);
    if (!exists) {
      this.dropCounters.increment('unknown_device');
      return false;
    }

    // Track devices seen for known devices
    this.devicesSeenSet.add(normalizedId);

    const relayState = text as RelayState;
    let existingState = this.deviceStates.get(normalizedId);
    const changed = !existingState || existingState.relayState !== relayState;

    if (!existingState) {
      // Create state entry when none exists (online=false until telemetry or status says otherwise)
      const now = new Date(this.now());
      existingState = {
        online: false,
        relayState,
        lastSeenAt: now,
        lastTelemetryAt: null,
        lastDbTouchAt: 0,
      };
      this.deviceStates.set(normalizedId, existingState);
    } else {
      existingState.relayState = relayState;
    }

    if (changed) {
      this.emitRelay(normalizedId, relayState);

      Promise.resolve(
        this.supabase
          .from('devices')
          .update({
            relay_state: relayState,
          })
          .eq('id', normalizedId)
      )
        .then(({ error }: any) => {
          if (error) {
            this.logger?.error({ err: error, deviceId: normalizedId }, 'Failed to update device relay_state in DB');
          }
        })
        .catch(() => {});
    }
    return true;
  }

  public getPendingRetryCount(deviceId: string): number {
    return this.retryBuffers.get(deviceId.toLowerCase())?.length ?? 0;
  }

  public getDeviceState(deviceId: string): DeviceRuntimeState | undefined {
    return this.deviceStates.get(deviceId.toLowerCase());
  }

  public async checkStaleDevices(): Promise<void> {
    const nowMs = this.now();
    const promises: Promise<any>[] = [];

    for (const [deviceId, state] of this.deviceStates.entries()) {
      if (state.online) {
        const elapsed = nowMs - state.lastSeenAt.getTime();
        if (elapsed > this.staleTimeoutMs) {
          // Transition in-memory to offline
          state.online = false;
          this.emitStatus(deviceId, false, 'stale_timeout');

          // Write to DB ONLY on the transition
          const p = Promise.resolve(
            this.supabase
              .from('devices')
              .update({ online: false })
              .eq('id', deviceId)
          )
            .then(({ error }: any) => {
              if (error) {
                this.logger?.error({ err: error, deviceId }, 'Failed to mark stale device offline in DB');
              }
            })
            .catch(() => {});
          promises.push(p);
        }
      }
    }

    await Promise.all(promises);
  }

  public async flushToDatabase(force = false): Promise<void> {
    if (this.isFlushing) return;

    const now = this.now();
    if (!force && now < this.nextFlushAllowedAt) {
      return;
    }

    this.isFlushing = true;

    try {
      // 1. Collect candidate items per device: existing retry buffer + new pending row
      const candidateMap = new Map<string, RetryItem[]>();

      // Copy existing retry items
      for (const [deviceId, items] of this.retryBuffers.entries()) {
        if (items.length > 0) {
          candidateMap.set(deviceId, [...items]);
        }
      }

      // Add new pending latest rows
      for (const [deviceId, row] of this.pendingLatestRows.entries()) {
        let items = candidateMap.get(deviceId);
        if (!items) {
          items = [];
          candidateMap.set(deviceId, items);
        }
        items.push({ row, attempts: 0 });
      }
      this.pendingLatestRows.clear();

      // 2. Drop expired rows (> 10 minutes old) or exceeded attempts (>= 5)
      const tenMinutesAgoMs = now - 10 * 60 * 1000;
      let totalDroppedStale = 0;

      for (const [deviceId, items] of candidateMap.entries()) {
        const validItems: RetryItem[] = [];
        for (const item of items) {
          const rowTime = new Date(item.row.received_at).getTime();
          if (rowTime < tenMinutesAgoMs || item.attempts >= 5) {
            totalDroppedStale++;
          } else {
            validItems.push(item);
          }
        }
        if (validItems.length > 0) {
          candidateMap.set(deviceId, validItems);
        } else {
          candidateMap.delete(deviceId);
        }
      }

      if (totalDroppedStale > 0) {
        this.droppedRetryCount += totalDroppedStale;
        this.logger?.warn(
          { count: totalDroppedStale },
          'Dropped stale or repeatedly failing telemetry rows from retry buffer'
        );
      }

      // If no valid rows to insert across any device
      if (candidateMap.size === 0) {
        this.retryBuffers.clear();
        return;
      }

      // Gather all rows into flat batch for initial attempt
      const allRows: RawReadingRow[] = [];
      for (const items of candidateMap.values()) {
        for (const item of items) {
          allRows.push(item.row);
        }
      }

      // Helper to identify missing unique constraint error
      const isMissingConstraintError = (err: any) =>
        Boolean(
          err &&
            (err.code === '42P10' ||
              err.message?.includes('no unique or exclusion constraint') ||
              err.message?.includes('ON CONFLICT'))
        );

      // 3. Attempt batch upsert (with ON CONFLICT (device_id, received_at) DO NOTHING)
      let batchSuccess = false;
      let missingConstraint = false;
      try {
        const { error } = await this.supabase
          .from('readings_raw')
          .upsert(allRows, {
            onConflict: 'device_id,received_at',
            ignoreDuplicates: true,
          });

        if (!error) {
          batchSuccess = true;
          this.ingestHealthy = true;
        } else if (isMissingConstraintError(error)) {
          missingConstraint = true;
          this.ingestHealthy = false;
          this.dropCounters.increment('schema_not_migrated');
          const nowMs = this.now();
          if (nowMs - this.lastSchemaErrorLoggedAt > 30000) {
            this.lastSchemaErrorLoggedAt = nowMs;
            this.logger?.error(
              'readings_raw unique index missing: apply supabase/migrations/20261110000100_readings_raw_unique.sql'
            );
          }
        } else {
          this.logger?.warn({ err: error.message, code: error.code }, 'Batch write to readings_raw failed');
        }
      } catch (err: any) {
        this.logger?.warn({ err: err?.message }, 'Batch write exception');
        batchSuccess = false;
      }

      if (batchSuccess) {
        // Full batch success: clear retry buffers and reset backoff
        this.retryBuffers.clear();
        this.retryBackoffMs = 1000;
        this.nextFlushAllowedAt = 0;
        return;
      }

      if (missingConstraint) {
        // Schema constraint missing: retain rows in bounded retry buffer without trying alternate paths
        for (const [deviceId, items] of candidateMap.entries()) {
          const failedItems: RetryItem[] = [];
          for (const item of items) {
            const nextAttempts = item.attempts + 1;
            const rowTime = new Date(item.row.received_at).getTime();
            if (nextAttempts >= 5 || rowTime < tenMinutesAgoMs) {
              this.droppedRetryCount++;
            } else {
              failedItems.push({ row: item.row, attempts: nextAttempts });
            }
          }
          while (failedItems.length > 500) {
            failedItems.shift();
            this.droppedRetryCount++;
          }
          this.retryBuffers.set(deviceId, failedItems);
        }
        this.nextFlushAllowedAt = this.now() + this.retryBackoffMs;
        this.retryBackoffMs = Math.min(this.retryBackoffMs * 2, 30000);
        return;
      }

      // 4. Poison-batch isolation: batch flush failed, retry each device individually
      this.logger?.warn(
        { count: allRows.length },
        'Batch flush to readings_raw failed; retrying device-by-device for poison-batch isolation'
      );

      let anyDeviceFailed = false;

      for (const [deviceId, items] of candidateMap.entries()) {
        const deviceRows = items.map((it) => it.row);
        let singleSuccess = false;

        try {
          const { error } = await this.supabase
            .from('readings_raw')
            .upsert(deviceRows, {
              onConflict: 'device_id,received_at',
              ignoreDuplicates: true,
            });

          if (!error) {
            singleSuccess = true;
          } else if (isMissingConstraintError(error)) {
            this.ingestHealthy = false;
            this.dropCounters.increment('schema_not_migrated');
            const nowMs = this.now();
            if (nowMs - this.lastSchemaErrorLoggedAt > 30000) {
              this.lastSchemaErrorLoggedAt = nowMs;
              this.logger?.error(
                'readings_raw unique index missing: apply supabase/migrations/20261110000100_readings_raw_unique.sql'
              );
            }
          }
        } catch {
          singleSuccess = false;
        }

        if (singleSuccess) {
          // Device succeeded: clear retry buffer for this device
          this.retryBuffers.delete(deviceId);
        } else {
          // Device failed: increment attempts on each item
          anyDeviceFailed = true;
          const failedItems: RetryItem[] = [];
          for (const item of items) {
            const nextAttempts = item.attempts + 1;
            const rowTime = new Date(item.row.received_at).getTime();
            if (nextAttempts >= 5 || rowTime < tenMinutesAgoMs) {
              this.droppedRetryCount++;
            } else {
              failedItems.push({ row: item.row, attempts: nextAttempts });
            }
          }

          // Enforce 500-row cap per device (drop oldest)
          while (failedItems.length > 500) {
            failedItems.shift();
            this.droppedRetryCount++;
          }

          // Replace this device's retry buffer with exactly these rows (no duplicate appending)
          this.retryBuffers.set(deviceId, failedItems);
        }
      }

      // 5. Backoff logic
      if (anyDeviceFailed) {
        this.nextFlushAllowedAt = this.now() + this.retryBackoffMs;
        this.retryBackoffMs = Math.min(this.retryBackoffMs * 2, 30000);
      } else {
        this.retryBackoffMs = 1000;
        this.nextFlushAllowedAt = 0;
      }
    } catch (err) {
      this.logger?.error({ err }, 'Unexpected exception during DB telemetry flush');
    } finally {
      this.isFlushing = false;
    }
  }

  private emitTelemetry(deviceId: string, data: MeterTelemetry): void {
    // Feed alert engine in ingest path (catch, count, continue)
    try {
      this.alertEngine?.processTelemetry(data);
    } catch {
      this.dropCounters.increment('alert_engine_error');
    }

    const subs = this.telemetrySubscribers.get(deviceId.toLowerCase());
    if (subs) {
      for (const cb of subs) {
        try {
          cb(data);
        } catch (err) {
          this.logger?.error({ err, deviceId }, 'Error notifying telemetry subscriber');
        }
      }
    }

    const wildcardSubs = this.telemetrySubscribers.get('*');
    if (wildcardSubs) {
      for (const cb of wildcardSubs) {
        try {
          cb(data);
        } catch (err) {
          this.logger?.error({ err, deviceId }, 'Error notifying wildcard telemetry subscriber');
        }
      }
    }
  }

  private emitStatus(
    deviceId: string,
    online: boolean,
    reason: ConnectivityTransitionReason
  ): void {
    const nowMs = this.now();
    const lastLoggedAt = this.lastTransitionLogAt.get(deviceId);
    if (lastLoggedAt === undefined || nowMs - lastLoggedAt >= this.transitionLogCooldownMs) {
      const suppressedCount = this.suppressedTransitionLogs.get(deviceId) ?? 0;
      this.lastTransitionLogAt.set(deviceId, nowMs);
      this.suppressedTransitionLogs.set(deviceId, 0);
      this.logger?.info(
        {
          deviceId,
          online,
          reason,
          ...(suppressedCount > 0 ? { suppressedCount } : {}),
        },
        `Device transitioned ${online ? 'online' : 'offline'} (${reason})`
      );
    } else {
      this.suppressedTransitionLogs.set(
        deviceId,
        (this.suppressedTransitionLogs.get(deviceId) ?? 0) + 1
      );
    }

    // Feed alert engine in ingest path for connectivity changes (catch, count, continue)
    try {
      this.alertEngine?.processStatus(deviceId, online);
    } catch {
      this.dropCounters.increment('alert_engine_error');
    }

    for (const cb of this.statusSubscribers) {
      try {
        cb(deviceId, online);
      } catch (err) {
        this.logger?.error({ err, deviceId }, 'Error notifying status subscriber');
      }
    }
  }

  private emitRelay(deviceId: string, relayState: RelayState): void {
    for (const cb of this.relaySubscribers) {
      try {
        cb(deviceId, relayState);
      } catch (err) {
        this.logger?.error({ err, deviceId }, 'Error notifying relay subscriber');
      }
    }
  }

  private startTimers(): void {
    this.flushTimer = setInterval(() => {
      this.flushToDatabase().catch(() => {});
    }, this.dbFlushIntervalMs);
    if (this.flushTimer.unref) {
      this.flushTimer.unref();
    }

    this.staleTimer = setInterval(() => {
      this.checkStaleDevices();
    }, this.staleCheckIntervalMs);
    if (this.staleTimer.unref) {
      this.staleTimer.unref();
    }
  }

  public async close(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.staleTimer) {
      clearInterval(this.staleTimer);
      this.staleTimer = null;
    }

    this.dropCounters.close();
  }
}
