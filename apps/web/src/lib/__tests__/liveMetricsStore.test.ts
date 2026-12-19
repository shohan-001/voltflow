import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeEnergyBarsFromHistory,
  LiveMetricsStore,
  MAX_BUFFER_POINTS,
  MetricRingBuffer,
} from '../liveMetricsStore';
import { SharedChartAnimationLoop } from '../liveChartLoop';
import { HistoryRow } from '../historyService';

describe('MetricRingBuffer', () => {
  it('bounds memory strictly to capacity and evicts oldest samples', () => {
    const buf = new MetricRingBuffer(5);
    for (let i = 1; i <= 8; i++) {
      buf.push(i * 1000, i * 10);
    }
    expect(buf.length).toBe(5);
    expect(buf.getAll().map((s) => s.t)).toEqual([4000, 5000, 6000, 7000, 8000]);
    expect(buf.getAll().map((s) => s.v)).toEqual([40, 50, 60, 70, 80]);
  });

  it('merges prefill with live points, deduplicates by timestamp (live wins), sorts, and caps at 1500', () => {
    const buf = new MetricRingBuffer(MAX_BUFFER_POINTS);
    // Live points arrive first
    buf.push(3000, 231.5);
    buf.push(5000, 232.0);

    // Prefill arrives with overlapping timestamp 3000 (different value) and older/middle samples
    buf.mergePrefill([
      { t: 1000, v: 229.0 },
      { t: 2000, v: 230.0 },
      { t: 3000, v: 200.0 }, // duplicate: live 231.5 must win
      { t: 4000, v: 231.0 },
    ]);

    expect(buf.getAll()).toEqual([
      { t: 1000, v: 229.0 },
      { t: 2000, v: 230.0 },
      { t: 3000, v: 231.5 },
      { t: 4000, v: 231.0 },
      { t: 5000, v: 232.0 },
    ]);

    // Verify 1500-point hard cap on oversized prefill
    const bigPrefill = Array.from({ length: 1800 }, (_, i) => ({ t: 10_000 + i * 1000, v: 230 }));
    buf.mergePrefill(bigPrefill);
    expect(buf.length).toBe(1500);
    expect(buf.getAll()[0].t).toBe(10_000 + 300 * 1000);
    expect(buf.getAll()[1499].t).toBe(10_000 + 1799 * 1000);
  });

  it('slices accurately across 2 min, 10 min, and 30 min windows', () => {
    const buf = new MetricRingBuffer(1500);
    const now = 1_700_000_000_000;
    // Place points at -25m, -8m, -1m, and now
    buf.push(now - 25 * 60_000, 225);
    buf.push(now - 8 * 60_000, 228);
    buf.push(now - 1 * 60_000, 230);
    buf.push(now, 231);

    const stats2m = buf.getWindowStats(now - 2 * 60_000, now);
    expect(stats2m.count).toBe(2);
    expect(stats2m.min).toBe(230);
    expect(stats2m.max).toBe(231);

    const stats10m = buf.getWindowStats(now - 10 * 60_000, now);
    expect(stats10m.count).toBe(3);
    expect(stats10m.min).toBe(228);

    const stats30m = buf.getWindowStats(now - 30 * 60_000, now);
    expect(stats30m.count).toBe(4);
    expect(stats30m.min).toBe(225);
    expect(stats30m.max).toBe(231);
  });
});

describe('computeEnergyBarsFromHistory (with counter resets)', () => {
  const makeRow = (minuteOffset: number, activeLast: number, reactiveLast: number): HistoryRow => ({
    bucket: new Date(1_700_000_000_000 + minuteOffset * 60_000).toISOString(),
    voltage_avg: 230,
    voltage_min: 229,
    voltage_max: 231,
    current_avg: 5,
    current_min: 4.8,
    current_max: 5.2,
    active_power_avg: 1150,
    active_power_min: 1100,
    active_power_max: 1200,
    apparent_power_avg: 1150,
    reactive_power_avg: 100,
    power_factor_avg: 0.99,
    frequency_avg: 50,
    active_energy_last: activeLast,
    reactive_energy_last: reactiveLast,
    sample_count: 60,
  });

  it('computes consecutive 1-minute deltas and treats a counter reset as zero', () => {
    const rows: HistoryRow[] = [
      makeRow(0, 10.0, 1.0),
      makeRow(1, 10.025, 1.005), // +0.025 kWh, +0.005 kVArh
      makeRow(2, 0.01, 0.002),   // counter reset! -> 0 with wasReset=true
      makeRow(3, 0.035, 0.008),  // +0.025 kWh, +0.006 kVArh
    ];

    const { active, reactive } = computeEnergyBarsFromHistory(rows);
    expect(active).toHaveLength(3);
    expect(active[0]).toMatchObject({ v: 0.025, wasReset: false });
    expect(active[1]).toMatchObject({ v: 0, wasReset: true });
    expect(active[2]).toMatchObject({ v: 0.025, wasReset: false });

    expect(reactive).toHaveLength(3);
    expect(reactive[0]).toMatchObject({ v: 0.005, wasReset: false });
    expect(reactive[1]).toMatchObject({ v: 0, wasReset: true });
    expect(reactive[2]).toMatchObject({ v: 0.006, wasReset: false });
  });
});

describe('LiveMetricsStore prefill, device isolation & window selection', () => {
  it('prefills last 10m from readings_raw, switches windows, handles prefill error while live points still draw, and clears on device switch', async () => {
    const store = new LiveMetricsStore();
    store.setDevice('e83dc1941aa4');

    const now = Date.now();
    const mockSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({
          data: [
            {
              received_at: new Date(now - 5000).toISOString(),
              voltage: 230.4,
              current: 2.0,
              frequency: 50.01,
              active_power: 460,
              apparent_power: 461,
              reactive_power: 30,
              power_factor: 0.998,
            },
          ],
          error: null,
        }),
      })),
    };

    await store.prefillFromReadingsRaw('e83dc1941aa4', mockSupabase, now);
    expect(store.getSnapshot().prefillStatus).toBe('ready');
    expect(store.getLineBuffer('vRms').length).toBe(1);

    // Window selector
    store.setWindowMinutes(10);
    expect(store.getSnapshot().windowMinutes).toBe(10);
    store.setWindowMinutes(30);
    expect(store.getSnapshot().windowMinutes).toBe(30);

    // Prefill error still allows live telemetry to append
    const failingSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: null, error: { message: 'network' } }),
      })),
    };
    await store.prefillFromReadingsRaw('e83dc1941aa4', failingSupabase, now);
    expect(store.getSnapshot().prefillStatus).toBe('error');
    expect(store.getSnapshot().prefillError).toBeTruthy();

    store.pushTelemetry({
      deviceId: 'e83dc1941aa4',
      timestamp: new Date(now).toISOString(),
      seq: 2,
      vRms: 231.2,
      iRms: 2.1,
      frequencyHz: 50.0,
      activePowerW: 485,
      apparentPowerVa: 486,
      reactivePowerVar: 25,
      powerFactor: 0.998,
      activeEnergyKwh: 1.5,
      reactiveEnergyKvarh: 0.1,
      relayState: 'ON',
      gridStatus: 'NORMAL',
    });
    expect(store.getLineBuffer('vRms').length).toBe(2);

    // Device switch clears old device data completely
    store.setDevice('112233445566');
    expect(store.getLineBuffer('vRms').length).toBe(0);
    // Rejects stale frames from previous device
    const accepted = store.pushTelemetry({
      deviceId: 'e83dc1941aa4',
      timestamp: new Date(now + 1000).toISOString(),
      seq: 3,
      vRms: 232.0,
      iRms: 2.1,
      frequencyHz: 50.0,
      activePowerW: 485,
      apparentPowerVa: 486,
      reactivePowerVar: 25,
      powerFactor: 0.998,
      activeEnergyKwh: 1.5,
      reactiveEnergyKvarh: 0.1,
      relayState: 'ON',
      gridStatus: 'NORMAL',
    });
    expect(accepted).toBe(false);
    expect(store.getLineBuffer('vRms').length).toBe(0);
  });
});

describe('SharedChartAnimationLoop (reduced motion & visibility pause)', () => {
  let reduced = false;
  const mqListeners = new Set<() => void>();

  beforeEach(() => {
    reduced = false;
    mqListeners.clear();
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      get matches() { return reduced; },
      addEventListener: (_e: string, cb: () => void) => mqListeners.add(cb),
      removeEventListener: (_e: string, cb: () => void) => mqListeners.delete(cb),
    })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not run continuous requestAnimationFrame when prefers-reduced-motion is enabled, and redraws on demand', () => {
    reduced = true;
    const rafSpy = vi.fn(() => 42);
    vi.stubGlobal('requestAnimationFrame', rafSpy);

    const loop = new SharedChartAnimationLoop(33);
    const drawCb = vi.fn();
    const unreg = loop.register('chart-1', drawCb);

    expect(loop.isReducedMotion()).toBe(true);
    expect(loop.isRunning).toBe(false);
    expect(rafSpy).not.toHaveBeenCalled();
    expect(drawCb).toHaveBeenCalledTimes(1); // initial draw

    // On-demand redraw when a new sample arrives
    loop.drawOneNow('chart-1');
    expect(drawCb).toHaveBeenCalledTimes(2);
    expect(rafSpy).not.toHaveBeenCalled();

    unreg();
    expect(loop.activeCount).toBe(0);
  });

  it('pauses rAF when tab becomes hidden and cleans up on unregister', () => {
    reduced = false;
    const rafSpy = vi.fn(() => 99);
    const cancelSpy = vi.fn();
    vi.stubGlobal('requestAnimationFrame', rafSpy);
    vi.stubGlobal('cancelAnimationFrame', cancelSpy);

    const loop = new SharedChartAnimationLoop(33);
    const drawCb = vi.fn();
    const unreg = loop.register('chart-1', drawCb);
    expect(loop.isRunning).toBe(true);
    expect(rafSpy).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(cancelSpy).toHaveBeenCalledWith(99);
    expect(loop.isRunning).toBe(false);

    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(loop.isRunning).toBe(true);

    unreg();
    expect(loop.isRunning).toBe(false);
  });
});
