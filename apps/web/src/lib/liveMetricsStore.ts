import { MeterTelemetry } from '@smartmeter/shared';
import { fetchHistoryRpc, HistoryRow } from './historyService';
import { RollingTelemetryPoint } from './wsClient';
import {
  ENERGY_BAR_KEYS,
  EnergyBarMetricKey,
  LINE_METRIC_KEYS,
  LineMetricKey,
  TimeWindowMinutes,
} from './liveChartConfig';

export const MAX_BUFFER_POINTS = 1500;
export const PREFILL_WINDOW_MS = 10 * 60 * 1000; // 10 minutes from readings_raw
export const ENERGY_BAR_WINDOW_MINUTES = 30;
export const ENERGY_BAR_REFRESH_MS = 60_000;

export interface MetricSample {
  /** Unix timestamp in milliseconds */
  t: number;
  /** Numeric reading value */
  v: number;
}

export interface EnergyBarPoint {
  /** Bucket start timestamp in milliseconds */
  t: number;
  /** Energy used in this 1-minute bucket (0 on counter reset) */
  v: number;
  /** True when counter decreased compared to previous bucket */
  wasReset: boolean;
}

export interface WindowStats {
  count: number;
  min: number | null;
  max: number | null;
  avg: number | null;
  latest: MetricSample | null;
  minSample: MetricSample | null;
  maxSample: MetricSample | null;
}

/**
 * Bounded ring buffer storing time-ordered, timestamp-deduplicated numeric samples.
 * Keeps memory strictly bounded at `capacity` (default 1,500 points) with O(1) append
 * for chronological live frames and clean merge/deduplication for historical prefills.
 */
export class MetricRingBuffer {
  private readonly capacity: number;
  private items: MetricSample[] = [];

  constructor(capacity = MAX_BUFFER_POINTS) {
    this.capacity = Math.max(1, capacity);
  }

  get length(): number {
    return this.items.length;
  }

  clear(): void {
    this.items = [];
  }

  /**
   * Append a single real sample. Ignores non-finite values.
   * Deduplicates exact timestamp matches (newer value wins) and preserves chronological order.
   */
  push(t: number, v: number): boolean {
    if (!Number.isFinite(t) || !Number.isFinite(v)) return false;

    const n = this.items.length;
    if (n === 0 || t > this.items[n - 1].t) {
      this.items.push({ t, v });
      if (this.items.length > this.capacity) {
        this.items.splice(0, this.items.length - this.capacity);
      }
      return true;
    }

    // Exact match with latest sample: overwrite in place
    if (t === this.items[n - 1].t) {
      this.items[n - 1].v = v;
      return true;
    }

    // Out-of-order sample: binary search insertion / deduplication
    let lo = 0;
    let hi = n - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const mt = this.items[mid].t;
      if (mt === t) {
        this.items[mid].v = v;
        return true;
      }
      if (mt < t) lo = mid + 1;
      else hi = mid - 1;
    }

    this.items.splice(lo, 0, { t, v });
    if (this.items.length > this.capacity) {
      this.items.splice(0, this.items.length - this.capacity);
    }
    return true;
  }

  /**
   * Merge stored prefill samples with existing live points.
   * Deduplicates by timestamp (existing live points win on tie), sorts ascending,
   * and bounds length to `capacity` keeping the newest samples.
   */
  mergePrefill(incoming: MetricSample[]): void {
    if (!incoming || incoming.length === 0) return;

    const byTs = new Map<number, number>();
    for (const sample of incoming) {
      if (Number.isFinite(sample.t) && Number.isFinite(sample.v)) {
        byTs.set(sample.t, sample.v);
      }
    }
    // Live points take precedence on exact timestamp collisions
    for (const existing of this.items) {
      byTs.set(existing.t, existing.v);
    }

    const merged: MetricSample[] = Array.from(byTs.entries())
      .map(([t, v]) => ({ t, v }))
      .sort((a, b) => a.t - b.t);

    if (merged.length > this.capacity) {
      this.items = merged.slice(merged.length - this.capacity);
    } else {
      this.items = merged;
    }
  }

  getAll(): readonly MetricSample[] {
    return this.items;
  }

  /**
   * Returns samples within [startMs, endMs], including one anchor sample just before
   * startMs when present so curves enter cleanly from the left edge without inventing data.
   */
  getVisibleSlice(startMs: number, endMs: number, includeLeadingAnchor = true): MetricSample[] {
    const n = this.items.length;
    if (n === 0) return [];

    // Binary search first index with t >= startMs
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.items[mid].t < startMs) lo = mid + 1;
      else hi = mid;
    }

    const startIdx = includeLeadingAnchor && lo > 0 ? lo - 1 : lo;
    const out: MetricSample[] = [];
    for (let i = startIdx; i < n; i++) {
      const s = this.items[i];
      if (s.t > endMs) break;
      out.push(s);
    }
    return out;
  }

  getWindowStats(startMs: number, endMs: number): WindowStats {
    const slice = this.getVisibleSlice(startMs, endMs, false);
    if (slice.length === 0) {
      return {
        count: 0,
        min: null,
        max: null,
        avg: null,
        latest: this.items.length > 0 ? this.items[this.items.length - 1] : null,
        minSample: null,
        maxSample: null,
      };
    }

    let minSample = slice[0];
    let maxSample = slice[0];
    let sum = 0;

    for (const s of slice) {
      sum += s.v;
      if (s.v < minSample.v) minSample = s;
      if (s.v > maxSample.v) maxSample = s;
    }

    return {
      count: slice.length,
      min: minSample.v,
      max: maxSample.v,
      avg: sum / slice.length,
      latest: slice[slice.length - 1],
      minSample,
      maxSample,
    };
  }
}

/**
 * Computes 1-minute energy usage bars from consecutive `get_history` 1-minute buckets.
 * Each bar is the difference of `active_energy_last` / `reactive_energy_last` between
 * consecutive buckets. A negative delta (PZEM / firmware counter reset) counts as 0
 * and is flagged with `wasReset: true`.
 */
export function computeEnergyBarsFromHistory(rows: HistoryRow[]): {
  active: EnergyBarPoint[];
  reactive: EnergyBarPoint[];
} {
  if (!rows || rows.length < 2) {
    return { active: [], reactive: [] };
  }

  const sorted = [...rows].sort(
    (a, b) => new Date(a.bucket).getTime() - new Date(b.bucket).getTime()
  );

  const active: EnergyBarPoint[] = [];
  const reactive: EnergyBarPoint[] = [];

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const t = new Date(curr.bucket).getTime();
    if (!Number.isFinite(t)) continue;

    if (curr.active_energy_last !== null && prev.active_energy_last !== null) {
      const diff = curr.active_energy_last - prev.active_energy_last;
      if (diff < 0) {
        active.push({ t, v: 0, wasReset: true });
      } else {
        active.push({ t, v: Number(diff.toFixed(6)), wasReset: false });
      }
    }

    if (curr.reactive_energy_last !== null && prev.reactive_energy_last !== null) {
      const diff = curr.reactive_energy_last - prev.reactive_energy_last;
      if (diff < 0) {
        reactive.push({ t, v: 0, wasReset: true });
      } else {
        reactive.push({ t, v: Number(diff.toFixed(6)), wasReset: false });
      }
    }
  }

  return {
    active: active.slice(-ENERGY_BAR_WINDOW_MINUTES),
    reactive: reactive.slice(-ENERGY_BAR_WINDOW_MINUTES),
  };
}

export interface LiveStoreSnapshot {
  deviceId: string | null;
  windowMinutes: TimeWindowMinutes;
  prefillStatus: 'idle' | 'loading' | 'ready' | 'error';
  prefillError: string | null;
  energyStatus: 'idle' | 'loading' | 'ready' | 'error';
  energyError: string | null;
  lastSampleAtMs: number | null;
  sampleRevision: number;
}

type VoidListener = () => void;

export interface ReadingsRawRow {
  received_at: string;
  voltage: number | string;
  current: number | string;
  frequency: number | string;
  active_power: number | string;
  apparent_power: number | string;
  reactive_power: number | string;
  power_factor: number | string;
}

/**
 * Shared non-React store holding all 7 continuous ring buffers and both 1-minute energy bar series.
 * Canvas renderers read directly from these buffers inside the shared rAF loop without triggering
 * React re-renders per frame.
 */
export class LiveMetricsStore {
  private deviceId: string | null = null;
  private windowMinutes: TimeWindowMinutes = 2;
  private prefillStatus: LiveStoreSnapshot['prefillStatus'] = 'idle';
  private prefillError: string | null = null;
  private energyStatus: LiveStoreSnapshot['energyStatus'] = 'idle';
  private energyError: string | null = null;
  private lastSampleAtMs: number | null = null;
  private sampleRevision = 0;
  private prefillSeq = 0;
  private energySeq = 0;

  private readonly lineBuffers: Record<LineMetricKey, MetricRingBuffer> = {
    activePowerW: new MetricRingBuffer(MAX_BUFFER_POINTS),
    vRms: new MetricRingBuffer(MAX_BUFFER_POINTS),
    iRms: new MetricRingBuffer(MAX_BUFFER_POINTS),
    frequencyHz: new MetricRingBuffer(MAX_BUFFER_POINTS),
    powerFactor: new MetricRingBuffer(MAX_BUFFER_POINTS),
    apparentPowerVa: new MetricRingBuffer(MAX_BUFFER_POINTS),
    reactivePowerVar: new MetricRingBuffer(MAX_BUFFER_POINTS),
  };

  private energyBars: Record<EnergyBarMetricKey, EnergyBarPoint[]> = {
    activeEnergyKwh: [],
    reactiveEnergyKvarh: [],
  };

  /** Listeners notified on low-frequency UI state changes (loading/error/window/device) */
  private metaListeners = new Set<VoidListener>();
  /** Listeners notified whenever new samples arrive (used by reduced-motion redraws & SR summary) */
  private dataListeners = new Set<VoidListener>();

  private cachedSnapshot: LiveStoreSnapshot;

  constructor() {
    this.cachedSnapshot = this.buildSnapshot();
  }

  private buildSnapshot(): LiveStoreSnapshot {
    return {
      deviceId: this.deviceId,
      windowMinutes: this.windowMinutes,
      prefillStatus: this.prefillStatus,
      prefillError: this.prefillError,
      energyStatus: this.energyStatus,
      energyError: this.energyError,
      lastSampleAtMs: this.lastSampleAtMs,
      sampleRevision: this.sampleRevision,
    };
  }

  private emitMeta(): void {
    this.cachedSnapshot = this.buildSnapshot();
    this.metaListeners.forEach((l) => l());
  }

  private emitData(): void {
    this.sampleRevision++;
    this.dataListeners.forEach((l) => l());
  }

  subscribeMeta = (listener: VoidListener): (() => void) => {
    this.metaListeners.add(listener);
    return () => {
      this.metaListeners.delete(listener);
    };
  };

  subscribeData = (listener: VoidListener): (() => void) => {
    this.dataListeners.add(listener);
    return () => {
      this.dataListeners.delete(listener);
    };
  };

  getSnapshot = (): LiveStoreSnapshot => this.cachedSnapshot;

  getLineBuffer(key: LineMetricKey): MetricRingBuffer {
    return this.lineBuffers[key];
  }

  getEnergyBars(key: EnergyBarMetricKey): readonly EnergyBarPoint[] {
    return this.energyBars[key];
  }

  getEnergyBarStats(key: EnergyBarMetricKey): WindowStats {
    const bars = this.energyBars[key];
    if (bars.length === 0) {
      return {
        count: 0,
        min: null,
        max: null,
        avg: null,
        latest: null,
        minSample: null,
        maxSample: null,
      };
    }
    let minSample: MetricSample = { t: bars[0].t, v: bars[0].v };
    let maxSample: MetricSample = { t: bars[0].t, v: bars[0].v };
    let sum = 0;
    for (const b of bars) {
      sum += b.v;
      if (b.v < minSample.v) minSample = { t: b.t, v: b.v };
      if (b.v > maxSample.v) maxSample = { t: b.t, v: b.v };
    }
    const last = bars[bars.length - 1];
    return {
      count: bars.length,
      min: minSample.v,
      max: maxSample.v,
      avg: sum / bars.length,
      latest: { t: last.t, v: last.v },
      minSample,
      maxSample,
    };
  }

  setWindowMinutes(minutes: TimeWindowMinutes): void {
    if (this.windowMinutes === minutes) return;
    this.windowMinutes = minutes;
    this.emitMeta();
    this.emitData();
  }

  /**
   * Switches active device and clears all buffers immediately so no stale device data leaks.
   */
  setDevice(deviceId: string | null): void {
    const normalized = deviceId ? deviceId.toLowerCase() : null;
    if (this.deviceId === normalized) return;

    this.prefillSeq++;
    this.energySeq++;
    this.deviceId = normalized;
    this.lastSampleAtMs = null;
    this.prefillStatus = normalized ? 'loading' : 'idle';
    this.prefillError = null;
    this.energyStatus = normalized ? 'loading' : 'idle';
    this.energyError = null;

    for (const key of LINE_METRIC_KEYS) {
      this.lineBuffers[key].clear();
    }
    for (const key of ENERGY_BAR_KEYS) {
      this.energyBars[key] = [];
    }

    this.emitMeta();
    this.emitData();
  }

  reset(): void {
    this.setDevice(null);
  }

  /**
   * Appends a real WebSocket telemetry sample into all 7 continuous ring buffers.
   * Ignores frames belonging to another device.
   */
  pushTelemetry(reading: MeterTelemetry, fallbackTimestampMs?: number): boolean {
    if (!this.deviceId || reading.deviceId.toLowerCase() !== this.deviceId) {
      return false;
    }

    const parsedTs = reading.timestamp ? new Date(reading.timestamp).getTime() : NaN;
    const t = Number.isFinite(parsedTs) ? parsedTs : (fallbackTimestampMs ?? Date.now());

    this.lineBuffers.activePowerW.push(t, reading.activePowerW);
    this.lineBuffers.vRms.push(t, reading.vRms);
    this.lineBuffers.iRms.push(t, reading.iRms);
    this.lineBuffers.frequencyHz.push(t, reading.frequencyHz);
    this.lineBuffers.powerFactor.push(t, Math.abs(reading.powerFactor));
    this.lineBuffers.apparentPowerVa.push(t, reading.apparentPowerVa);
    this.lineBuffers.reactivePowerVar.push(t, Math.abs(reading.reactivePowerVar));

    this.lastSampleAtMs = this.lastSampleAtMs === null ? t : Math.max(this.lastSampleAtMs, t);
    this.emitData();
    return true;
  }

  /**
   * Merges points already buffered in WebSocketContext's rollingBuffer.
   */
  mergeRollingBuffer(deviceId: string, points: RollingTelemetryPoint[]): void {
    if (!this.deviceId || deviceId.toLowerCase() !== this.deviceId || points.length === 0) {
      return;
    }

    const activePowerW: MetricSample[] = [];
    const vRms: MetricSample[] = [];
    const iRms: MetricSample[] = [];
    const frequencyHz: MetricSample[] = [];
    const powerFactor: MetricSample[] = [];
    const apparentPowerVa: MetricSample[] = [];
    const reactivePowerVar: MetricSample[] = [];

    let latestTs = this.lastSampleAtMs ?? 0;

    for (const pt of points) {
      const t = pt.timestamp > 1e12 ? pt.timestamp : pt.timestamp * 1000;
      if (!Number.isFinite(t)) continue;
      if (t > latestTs) latestTs = t;
      activePowerW.push({ t, v: pt.activePowerW });
      vRms.push({ t, v: pt.vRms });
      iRms.push({ t, v: pt.iRms });
      frequencyHz.push({ t, v: pt.frequencyHz });
      powerFactor.push({ t, v: Math.abs(pt.powerFactor) });
      apparentPowerVa.push({ t, v: pt.apparentPowerVa });
      reactivePowerVar.push({ t, v: Math.abs(pt.reactivePowerVar) });
    }

    this.lineBuffers.activePowerW.mergePrefill(activePowerW);
    this.lineBuffers.vRms.mergePrefill(vRms);
    this.lineBuffers.iRms.mergePrefill(iRms);
    this.lineBuffers.frequencyHz.mergePrefill(frequencyHz);
    this.lineBuffers.powerFactor.mergePrefill(powerFactor);
    this.lineBuffers.apparentPowerVa.mergePrefill(apparentPowerVa);
    this.lineBuffers.reactivePowerVar.mergePrefill(reactivePowerVar);

    if (latestTs > 0) this.lastSampleAtMs = latestTs;
    this.emitData();
  }

  /**
   * Prefills the last 10 minutes from `readings_raw` via supabase-js (protected by RLS),
   * merges & deduplicates with any live points already arrived, capped at 1,500 points.
   */
  async prefillFromReadingsRaw(
    deviceId: string,
    supabaseClient: any,
    nowMs = Date.now()
  ): Promise<void> {
    const normalized = deviceId.toLowerCase();
    const seq = ++this.prefillSeq;
    this.prefillStatus = 'loading';
    this.prefillError = null;
    this.emitMeta();

    try {
      const sinceIso = new Date(nowMs - PREFILL_WINDOW_MS).toISOString();
      const { data, error } = await supabaseClient
        .from('readings_raw')
        .select(
          'received_at, voltage, current, frequency, active_power, apparent_power, reactive_power, power_factor'
        )
        .eq('device_id', normalized)
        .gte('received_at', sinceIso)
        .order('received_at', { ascending: false })
        .limit(MAX_BUFFER_POINTS);

      if (seq !== this.prefillSeq || this.deviceId !== normalized) return;

      if (error) {
        this.prefillStatus = 'error';
        this.prefillError = 'Could not load recent history — live readings continue below.';
        this.emitMeta();
        return;
      }

      const rows: ReadingsRawRow[] = Array.isArray(data) ? data : [];
      this.mergeReadingsRawRows(normalized, rows);

      this.prefillStatus = 'ready';
      this.prefillError = null;
      this.emitMeta();
      this.emitData();
    } catch {
      if (seq !== this.prefillSeq || this.deviceId !== normalized) return;
      this.prefillStatus = 'error';
      this.prefillError = 'Could not load recent history — live readings continue below.';
      this.emitMeta();
    }
  }

  mergeReadingsRawRows(deviceId: string, rows: ReadingsRawRow[]): void {
    if (!this.deviceId || deviceId.toLowerCase() !== this.deviceId || rows.length === 0) {
      return;
    }

    const activePowerW: MetricSample[] = [];
    const vRms: MetricSample[] = [];
    const iRms: MetricSample[] = [];
    const frequencyHz: MetricSample[] = [];
    const powerFactor: MetricSample[] = [];
    const apparentPowerVa: MetricSample[] = [];
    const reactivePowerVar: MetricSample[] = [];
    let maxTs = this.lastSampleAtMs ?? 0;

    for (const row of rows) {
      const t = new Date(row.received_at).getTime();
      if (!Number.isFinite(t)) continue;
      if (t > maxTs) maxTs = t;

      activePowerW.push({ t, v: Number(row.active_power) });
      vRms.push({ t, v: Number(row.voltage) });
      iRms.push({ t, v: Number(row.current) });
      frequencyHz.push({ t, v: Number(row.frequency) });
      powerFactor.push({ t, v: Math.abs(Number(row.power_factor)) });
      apparentPowerVa.push({ t, v: Number(row.apparent_power) });
      reactivePowerVar.push({ t, v: Math.abs(Number(row.reactive_power)) });
    }

    this.lineBuffers.activePowerW.mergePrefill(activePowerW);
    this.lineBuffers.vRms.mergePrefill(vRms);
    this.lineBuffers.iRms.mergePrefill(iRms);
    this.lineBuffers.frequencyHz.mergePrefill(frequencyHz);
    this.lineBuffers.powerFactor.mergePrefill(powerFactor);
    this.lineBuffers.apparentPowerVa.mergePrefill(apparentPowerVa);
    this.lineBuffers.reactivePowerVar.mergePrefill(reactivePowerVar);

    if (maxTs > 0) this.lastSampleAtMs = maxTs;
  }

  /**
   * Fetches the last 30 minutes of 1-minute buckets from `get_history` and computes
   * consecutive counter differences (counter resets count as 0).
   */
  async refreshEnergyBars(
    deviceId: string,
    supabaseClient: any,
    nowMs = Date.now()
  ): Promise<void> {
    const normalized = deviceId.toLowerCase();
    const seq = ++this.energySeq;

    if (this.energyStatus === 'idle') {
      this.energyStatus = 'loading';
      this.emitMeta();
    }

    try {
      const to = new Date(nowMs);
      const from = new Date(nowMs - (ENERGY_BAR_WINDOW_MINUTES + 1) * 60 * 1000);
      const rows = await fetchHistoryRpc(supabaseClient, {
        deviceId: normalized,
        from,
        to,
        bucket: '1m',
      });

      if (seq !== this.energySeq || this.deviceId !== normalized) return;

      const { active, reactive } = computeEnergyBarsFromHistory(rows);
      this.energyBars.activeEnergyKwh = active;
      this.energyBars.reactiveEnergyKvarh = reactive;
      this.energyStatus = 'ready';
      this.energyError = null;
      this.emitMeta();
      this.emitData();
    } catch {
      if (seq !== this.energySeq || this.deviceId !== normalized) return;
      this.energyStatus = 'error';
      this.energyError = 'Could not load 30-minute energy history.';
      this.emitMeta();
    }
  }

  /**
   * Seeds realistic prefill points & 30-minute 1-min energy bars ONLY in dev/mock mode
   * (where no Supabase DB is connected).
   */
  seedMockPrefill(deviceId: string, baseReading?: MeterTelemetry | null, nowMs = Date.now()): void {
    const normalized = deviceId.toLowerCase();
    if (this.deviceId !== normalized) return;

    const baseV = baseReading?.vRms ?? 230.2;
    const baseP = baseReading?.activePowerW ?? 1200;
    const baseF = baseReading?.frequencyHz ?? 50.0;
    const basePf = baseReading?.powerFactor ?? 0.99;

    const rows: ReadingsRawRow[] = [];
    // 120 stored 1-second samples (last 2 minutes) so live charts immediately render rich curves
    for (let sec = 120; sec >= 1; sec--) {
      const t = nowMs - sec * 1000;
      const wave1 = Math.sin(sec / 14);
      const wave2 = Math.cos(sec / 23);
      const v = baseV + wave1 * 0.9 + wave2 * 0.4;
      const p = Math.max(0, baseP + wave1 * 18 + wave2 * 9);
      const pf = Math.min(1, Math.max(0.5, basePf - Math.abs(wave2) * 0.004));
      const s = pf > 0 ? p / pf : p;
      const q = Math.sqrt(Math.max(0, s * s - p * p));
      const i = v > 0 ? s / v : 0;
      const f = baseF + wave2 * 0.04;

      rows.push({
        received_at: new Date(t).toISOString(),
        voltage: v,
        current: i,
        frequency: f,
        active_power: p,
        apparent_power: s,
        reactive_power: q,
        power_factor: pf,
      });
    }

    this.mergeReadingsRawRows(normalized, rows);
    this.prefillStatus = 'ready';
    this.prefillError = null;

    // 30 1-minute energy bars derived from base load (~kWh/min = W / 60000)
    const activeBars: EnergyBarPoint[] = [];
    const reactiveBars: EnergyBarPoint[] = [];
    const baseKwhPerMin = Math.max(0.002, baseP / 60000);
    const baseKvarhPerMin = Math.max(0.0005, (baseP * 0.14) / 60000);
    const minuteFloor = Math.floor(nowMs / 60000) * 60000;

    for (let m = ENERGY_BAR_WINDOW_MINUTES; m >= 1; m--) {
      const t = minuteFloor - m * 60000;
      const factor = 0.85 + 0.3 * Math.abs(Math.sin(m / 4.5));
      activeBars.push({
        t,
        v: Number((baseKwhPerMin * factor).toFixed(4)),
        wasReset: false,
      });
      reactiveBars.push({
        t,
        v: Number((baseKvarhPerMin * (0.8 + 0.4 * Math.abs(Math.cos(m / 3.8)))).toFixed(4)),
        wasReset: false,
      });
    }

    this.energyBars.activeEnergyKwh = activeBars;
    this.energyBars.reactiveEnergyKvarh = reactiveBars;
    this.energyStatus = 'ready';
    this.energyError = null;
    this.emitMeta();
    this.emitData();
  }
}

export const liveMetricsStore = new LiveMetricsStore();
