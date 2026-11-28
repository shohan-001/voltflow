import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AlertEngine } from '../src/alerts/alertEngine';
import { TelemetryIngestService } from '../src/ingest/telemetryIngest';
import { createMockSupabaseClient, MockSupabaseStore } from './mocks/mockSupabase';

describe('Item 6 Verification: device_offline recovery across restart, telemetry-only, and reconciler', () => {
  const TEST_DEVICE = 'e83dc1941aa4';
  const ownerId = '11111111-1111-1111-1111-111111111111';

  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  let store: MockSupabaseStore;
  let currentTime = 1_700_000_000_000;
  const mockNow = () => currentTime;

  const makeWireTelemetry = (seq: number) =>
    Buffer.from(
      JSON.stringify({
        device_id: TEST_DEVICE,
        ts: Math.floor(currentTime / 1000),
        seq,
        voltage: 230.0,
        current: 1.5,
        frequency: 50.0,
        active_power: 345.0,
        apparent_power: 345.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 5.0 + seq * 0.001,
        reactive_energy: 0.0,
        relay: 'ON',
        rssi: -60,
      })
    );

  beforeEach(() => {
    vi.useFakeTimers();
    currentTime = 1_700_000_000_000;
    vi.setSystemTime(currentTime);
    mockSupabase = createMockSupabaseClient();
    store = mockSupabase.store;
    store.devices.set(TEST_DEVICE, {
      id: TEST_DEVICE,
      name: 'Bench Meter',
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      last_seen_at: new Date(currentTime).toISOString(),
      created_at: new Date(currentTime - 86400000).toISOString(),
    });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('(a) closes device_offline after engine restart when device returns via a single status "online" message', async () => {
    const engine1 = new AlertEngine({
      supabase: mockSupabase.client as any,
      now: mockNow,
    });
    const ingest1 = new TelemetryIngestService({
      supabase: mockSupabase.client as any,
      now: mockNow,
      alertEngine: engine1,
    });

    await ingest1.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('offline'));
    expect(store.alertEvents.size).toBe(1);
    const openEvent = Array.from(store.alertEvents.values())[0];
    expect(openEvent.kind).toBe('device_offline');
    expect(openEvent.ended_at).toBeNull();

    // Simulate API restart: new AlertEngine + new TelemetryIngestService
    await ingest1.close();
    engine1.close();

    currentTime += 10000;
    vi.setSystemTime(currentTime);

    const engine2 = new AlertEngine({
      supabase: mockSupabase.client as any,
      now: mockNow,
    });
    await engine2.init();
    const ingest2 = new TelemetryIngestService({
      supabase: mockSupabase.client as any,
      now: mockNow,
      alertEngine: engine2,
    });

    // Device publishes single birth "online" status message
    await ingest2.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('online'));

    // Advance past 5s hysteresis without artificial manual double-calls
    for (let s = 1; s <= 7; s++) {
      currentTime += 1000;
      await vi.advanceTimersByTimeAsync(1000);
    }

    const updated = store.alertEvents.get(openEvent.id)!;
    expect(updated.ended_at).not.toBeNull();

    await ingest2.close();
    engine2.close();
  });

  it('(b) closes device_offline after engine restart when device returns via telemetry ONLY (no status topic)', async () => {
    const engine1 = new AlertEngine({
      supabase: mockSupabase.client as any,
      now: mockNow,
    });
    const ingest1 = new TelemetryIngestService({
      supabase: mockSupabase.client as any,
      now: mockNow,
      alertEngine: engine1,
    });

    await ingest1.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('offline'));
    const openEvent = Array.from(store.alertEvents.values())[0];
    expect(openEvent.ended_at).toBeNull();

    await ingest1.close();
    engine1.close();

    // Restart API
    currentTime += 10000;
    vi.setSystemTime(currentTime);

    const engine2 = new AlertEngine({
      supabase: mockSupabase.client as any,
      now: mockNow,
    });
    await engine2.init();
    const ingest2 = new TelemetryIngestService({
      supabase: mockSupabase.client as any,
      now: mockNow,
      alertEngine: engine2,
    });

    // Stream 1 Hz telemetry for 8 seconds (no status message sent)
    for (let seq = 1; seq <= 8; seq++) {
      currentTime += 1000;
      vi.setSystemTime(currentTime);
      await ingest2.handleMessage(`meters/${TEST_DEVICE}/telemetry`, makeWireTelemetry(seq));
    }

    const updated = store.alertEvents.get(openEvent.id)!;
    expect(updated.ended_at).not.toBeNull();

    await ingest2.close();
    engine2.close();
  });

  it('(c) reconciler closes orphaned device_offline on API startup when device last_seen_at > started_at', async () => {
    const eventId = 'orphaned-offline-0001';
    const startedAt = new Date(currentTime - 600_000).toISOString();
    const lastSeenAt = new Date(currentTime - 5_000).toISOString(); // Device was already back!

    store.devices.set(TEST_DEVICE, {
      id: TEST_DEVICE,
      name: 'Bench Meter',
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      last_seen_at: lastSeenAt,
      created_at: new Date(currentTime - 86400000).toISOString(),
    });
    store.alertEvents.set(eventId, {
      id: eventId,
      device_id: TEST_DEVICE,
      kind: 'device_offline',
      severity: 'critical',
      started_at: startedAt,
      ended_at: null,
      peak_value: 0,
      threshold: 0,
      message: 'Smart meter disconnected from broker',
    });

    const engine = new AlertEngine({
      supabase: mockSupabase.client as any,
      now: mockNow,
    });
    await engine.init();

    // Reconciler should have closed the orphaned alert on startup
    const row = store.alertEvents.get(eventId)!;
    expect(row.ended_at).not.toBeNull();

    engine.close();
  });

  it('periodic reconciler closes open device_offline when DB last_seen_at advances past started_at, and ignores truly offline devices', async () => {
    const staleEventId = 'still-offline-0001';
    const startedAt = new Date(currentTime).toISOString();

    store.devices.set(TEST_DEVICE, {
      id: TEST_DEVICE,
      name: 'Bench Meter',
      online: false,
      relay_state: 'ON',
      owner_id: ownerId,
      last_seen_at: new Date(currentTime - 10_000).toISOString(), // older than started_at
      created_at: new Date(currentTime - 86400000).toISOString(),
    });
    store.alertEvents.set(staleEventId, {
      id: staleEventId,
      device_id: TEST_DEVICE,
      kind: 'device_offline',
      severity: 'critical',
      started_at: startedAt,
      ended_at: null,
      peak_value: 0,
      threshold: 0,
      message: 'Offline',
    });

    const engine = new AlertEngine({
      supabase: mockSupabase.client as any,
      now: mockNow,
    });
    await engine.init();

    // Must remain open while last_seen_at <= started_at
    expect(store.alertEvents.get(staleEventId)!.ended_at).toBeNull();

    // Device updates last_seen_at out-of-band (e.g. another path or DB update)
    currentTime += 65_000;
    store.devices.get(TEST_DEVICE)!.last_seen_at = new Date(currentTime - 1000).toISOString();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(store.alertEvents.get(staleEventId)!.ended_at).not.toBeNull();
    engine.close();
  });

  it('primary path: single recovery through TelemetryIngestService closes device_offline without the reconciler', async () => {
    const engine = new AlertEngine({
      supabase: mockSupabase.client as any,
      now: mockNow,
    });
    const reconcileSpy = vi.spyOn(engine, 'reconcileOfflineAlerts').mockResolvedValue(0);

    const ingest = new TelemetryIngestService({
      supabase: mockSupabase.client as any,
      now: mockNow,
      alertEngine: engine,
    });

    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('offline'));
    const openEvent = Array.from(store.alertEvents.values())[0];
    expect(openEvent.ended_at).toBeNull();

    // Single "online" message (no second status call, no telemetry, reconciler stubbed out)
    currentTime += 2000;
    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('online'));
    expect(store.alertEvents.get(openEvent.id)!.ended_at).toBeNull();

    // Advance 5.5s hysteresis -> primary timer closes it without reconciler
    currentTime += 5500;
    await vi.advanceTimersByTimeAsync(5500);

    expect(reconcileSpy).not.toHaveBeenCalled();
    expect(store.alertEvents.get(openEvent.id)!.ended_at).not.toBeNull();

    await ingest.close();
    engine.close();
  });

  it('closes device_offline within documented 5 s hysteresis during 10 s heartbeats and does not restart recovery timer', async () => {
    const engine = new AlertEngine({
      supabase: mockSupabase.client as any,
      now: mockNow,
    });
    const scheduleSpy = vi.spyOn(engine as any, 'scheduleOfflineRecoveryTimer');
    const ingest = new TelemetryIngestService({
      supabase: mockSupabase.client as any,
      now: mockNow,
      alertEngine: engine,
    });

    // Go offline at t = 0
    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('offline'));
    const openEvent = Array.from(store.alertEvents.values())[0];
    expect(openEvent.ended_at).toBeNull();

    // First 10 s heartbeat "online" arrives at t = 10 s
    currentTime += 10_000;
    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('online'));
    expect(scheduleSpy).toHaveBeenCalledTimes(1);

    // Additional telemetry / online signals arrive every 1 s during the 5 s hysteresis window
    for (let s = 1; s <= 4; s++) {
      currentTime += 1000;
      await vi.advanceTimersByTimeAsync(1000);
      await ingest.handleMessage(`meters/${TEST_DEVICE}/telemetry`, makeWireTelemetry(s));
      await engine.processStatus(TEST_DEVICE, true);
    }
    // Timer must NOT have been restarted by repeated online signals or telemetry
    expect(scheduleSpy).toHaveBeenCalledTimes(1);
    expect(store.alertEvents.get(openEvent.id)!.ended_at).toBeNull();

    // At 5 s from first recovery signal, alert closes
    currentTime += 1000;
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.alertEvents.get(openEvent.id)!.ended_at).not.toBeNull();

    // Subsequent 10 s heartbeats do not reopen or create extra events
    currentTime += 10_000;
    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('online'));
    currentTime += 10_000;
    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('online'));
    expect(store.alertEvents.size).toBe(1);

    await ingest.close();
    engine.close();
  });

  it('does not open and close dozens of alert events when flapping offline/online every 5 s', async () => {
    const engine = new AlertEngine({
      supabase: mockSupabase.client as any,
      now: mockNow,
    });
    const ingest = new TelemetryIngestService({
      supabase: mockSupabase.client as any,
      now: mockNow,
      alertEngine: engine,
    });

    // Simulate 24 offline/online transitions over 120 s (every 5 s)
    for (let cycle = 0; cycle < 12; cycle++) {
      await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('offline'));
      currentTime += 5000;
      await vi.advanceTimersByTimeAsync(5000);

      await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('online'));
      currentTime += 5000;
      await vi.advanceTimersByTimeAsync(5000);
    }

    // 5 s hysteresis + 60 s cooldown keep event count to at most 2 in 120 s (never 12+)
    expect(store.alertEvents.size).toBeLessThanOrEqual(2);

    await ingest.close();
    engine.close();
  });
});
