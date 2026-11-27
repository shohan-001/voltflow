import * as fs from 'fs';
import * as net from 'net';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Aedes } from 'aedes';
import { DeviceSimulator } from '../scripts/simulator';
import { buildApp } from '../src/app';
import { TelemetryIngestService } from '../src/ingest/telemetryIngest';
import { RollupService } from '../src/rollup/rollupService';
import { createMockSupabaseClient, MockSupabaseStore } from './mocks/mockSupabase';

describe('MQTT Ingestion, Rollup and Device Simulation', () => {
  const TEST_DEVICE_1 = 'a0b7651234ab';
  const TEST_DEVICE_2 = 'c0d8763456ef';

  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  let store: MockSupabaseStore;

  beforeEach(() => {
    mockSupabase = createMockSupabaseClient();
    store = mockSupabase.store;

    // Seed test devices as registered
    store.devices.set(TEST_DEVICE_1, {
      id: TEST_DEVICE_1,
      name: 'Kitchen Socket',
      online: false,
      relay_state: 'ON',
      created_at: new Date().toISOString(),
    });
    store.devices.set(TEST_DEVICE_2, {
      id: TEST_DEVICE_2,
      name: 'AC Unit',
      online: false,
      relay_state: 'ON',
      created_at: new Date().toISOString(),
    });
  });

  describe('1. Ingestion Downsampling & Batching', () => {
    it('5 messages in one flush window produce exactly ONE row per device with latest values', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000, // Do not auto-flush
      });

      // Send 5 messages for TEST_DEVICE_1 with increasing active power
      for (let i = 1; i <= 5; i++) {
        const payload = {
          device_id: TEST_DEVICE_1,
          ts: Math.floor(Date.now() / 1000),
          seq: i,
          voltage: 230.0 + i,
          current: 1.0 + i,
          frequency: 50.0,
          active_power: 230.0 * i,
          apparent_power: 235.0 * i,
          reactive_power: 10.0,
          power_factor: 0.98,
          active_energy: 1.0 + i * 0.01,
          reactive_energy: 0.1,
          relay: 'ON',
          rssi: -65,
        };

        const success = await ingest.handleMessage(
          `meters/${TEST_DEVICE_1}/telemetry`,
          Buffer.from(JSON.stringify(payload))
        );
        expect(success).toBe(true);
      }

      // Latest in-memory reading has seq 5 and active_power 1150
      const latest = ingest.getLatest(TEST_DEVICE_1);
      expect(latest).toBeDefined();
      expect(latest?.activePowerW).toBe(1150);

      // Trigger flush
      await ingest.flushToDatabase();

      // Only ONE row should have been inserted into readings_raw
      expect(store.readingsRaw.length).toBe(1);
      expect(store.readingsRaw[0].device_id).toBe(TEST_DEVICE_1);
      expect(store.readingsRaw[0].active_power).toBe(1150);
      expect(store.readingsRaw[0].voltage).toBe(235);

      await ingest.close();
    });

    it('batches multiple distinct devices independently in the same window', async () => {
      let simulatedTime = 1762476900000;
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
        now: () => simulatedTime++,
      });

      const makePayload = (id: string, power: number) => ({
        device_id: id,
        ts: Math.floor(Date.now() / 1000),
        seq: 10,
        voltage: 230.0,
        current: 2.0,
        frequency: 50.0,
        active_power: power,
        apparent_power: power + 5,
        reactive_power: 12.0,
        power_factor: 0.95,
        active_energy: 5.0,
        reactive_energy: 0.5,
        relay: 'ON',
      });

      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(makePayload(TEST_DEVICE_1, 500)));
      await ingest.handleMessage(`meters/${TEST_DEVICE_2}/telemetry`, JSON.stringify(makePayload(TEST_DEVICE_2, 1200)));

      await ingest.flushToDatabase();

      expect(store.readingsRaw.length).toBe(2);
      const dev1Row = store.readingsRaw.find((r) => r.device_id === TEST_DEVICE_1);
      const dev2Row = store.readingsRaw.find((r) => r.device_id === TEST_DEVICE_2);

      expect(dev1Row?.active_power).toBe(500);
      expect(dev2Row?.active_power).toBe(1200);

      await ingest.close();
    });
  });

  describe('2. Drop Counters & Defensive Boundary Validation', () => {
    it('drops and counts payload.device_id mismatch', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      const payload = {
        device_id: 'ffffffffffff', // Mismatched
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };

      const result = await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(payload));
      expect(result).toBe(false);

      const counters = ingest.getDropCounters().getSnapshot();
      expect(counters.payload_device_id_mismatch).toBe(1);

      await ingest.close();
    });

    it('drops and counts unknown unregistered devices', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      const UNKNOWN_DEV = '998877665544';
      const payload = {
        device_id: UNKNOWN_DEV,
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };

      const result = await ingest.handleMessage(`meters/${UNKNOWN_DEV}/telemetry`, JSON.stringify(payload));
      expect(result).toBe(false);

      const counters = ingest.getDropCounters().getSnapshot();
      expect(counters.unknown_device).toBe(1);

      await ingest.close();
    });

    it('drops and counts malformed JSON', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      const result = await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, 'NOT_VALID_JSON{:::');
      expect(result).toBe(false);

      const counters = ingest.getDropCounters().getSnapshot();
      expect(counters.malformed_json).toBe(1);

      await ingest.close();
    });

    it('drops and counts oversized payloads (> 2 KB)', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      const bigString = 'X'.repeat(2100);
      const payload = {
        device_id: TEST_DEVICE_1,
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
        junk: bigString,
      };

      const result = await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(payload));
      expect(result).toBe(false);

      const counters = ingest.getDropCounters().getSnapshot();
      expect(counters.payload_too_large).toBe(1);

      await ingest.close();
    });

    it('drops and counts out-of-range electrical values', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      const basePayload = {
        device_id: TEST_DEVICE_1,
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };

      // Voltage > 320 V
      const overVoltage = { ...basePayload, voltage: 350.0 };
      expect(await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(overVoltage))).toBe(false);

      // Current > 20 A
      const overCurrent = { ...basePayload, current: 25.0 };
      expect(await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(overCurrent))).toBe(false);

      // Frequency < 40 Hz
      const underFreq = { ...basePayload, frequency: 35.0 };
      expect(await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(underFreq))).toBe(false);

      // Power factor < 0
      const negativePf = { ...basePayload, power_factor: -0.5 };
      expect(await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(negativePf))).toBe(false);

      const counters = ingest.getDropCounters().getSnapshot();
      expect(counters.out_of_range).toBe(4);

      await ingest.close();
    });

    it('drops and counts invalid topic structures', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      const validPayload = JSON.stringify({
        device_id: TEST_DEVICE_1,
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      });

      // Invalid MAC format in topic
      expect(await ingest.handleMessage('meters/bad-mac-123/telemetry', validPayload)).toBe(false);

      // Unknown subtopic
      expect(await ingest.handleMessage(`meters/${TEST_DEVICE_1}/unknown_topic`, validPayload)).toBe(false);

      // Wrong prefix
      expect(await ingest.handleMessage(`sensors/${TEST_DEVICE_1}/telemetry`, validPayload)).toBe(false);

      const counters = ingest.getDropCounters().getSnapshot();
      expect(counters.invalid_topic).toBe(3);

      await ingest.close();
    });
  });

  describe('3. Clock Drift & Authoritative Timestamping', () => {
    it('stores bad device ts (year 2000) into device_ts while received_at is server time', async () => {
      let simulatedTime = 1762476900000;
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
        now: () => simulatedTime++,
      });

      const badTsYear2000 = 946684800; // 2000-01-01T00:00:00Z
      const payload = {
        device_id: TEST_DEVICE_1,
        ts: badTsYear2000,
        seq: 42,
        voltage: 230.0,
        current: 3.5,
        frequency: 50.0,
        active_power: 805.0,
        apparent_power: 805.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 10.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };

      const result = await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(payload));
      expect(result).toBe(true);

      await ingest.flushToDatabase();

      expect(store.readingsRaw.length).toBe(1);
      const row = store.readingsRaw[0];

      // device_ts must preserve the device's clock (stored as timestamptz string)
      expect(new Date(row.device_ts).getFullYear()).toBe(2000);

      // received_at must be an ISO 8601 string for the current server year
      const parsedServerYear = new Date(row.received_at).getFullYear();
      expect(parsedServerYear).toBeGreaterThanOrEqual(2024);

      await ingest.close();
    });
  });

  describe('4. Status, Relay State & Stale Detection', () => {
    it('status updates device online row in database', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      // Status online
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/status`, 'online');
      expect(store.devices.get(TEST_DEVICE_1)?.online).toBe(true);
      expect(ingest.isDeviceOnline(TEST_DEVICE_1)).toBe(true);

      // Status offline
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/status`, 'offline');
      expect(store.devices.get(TEST_DEVICE_1)?.online).toBe(false);
      expect(ingest.isDeviceOnline(TEST_DEVICE_1)).toBe(false);

      await ingest.close();
    });

    it('relay/state updates device relay_state row in database', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      // Relay OFF
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/relay/state`, 'OFF');
      expect(store.devices.get(TEST_DEVICE_1)?.relay_state).toBe('OFF');

      // Relay ON
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/relay/state`, 'ON');
      expect(store.devices.get(TEST_DEVICE_1)?.relay_state).toBe('ON');

      await ingest.close();
    });

    it('stale detection automatically marks device offline after 15 s of silence', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        staleTimeoutMs: 15000,
      });

      // Send telemetry message to mark device as online and record lastTelemetryAt
      const payload = {
        device_id: TEST_DEVICE_1,
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(payload));
      expect(store.devices.get(TEST_DEVICE_1)?.online).toBe(true);
      expect(ingest.isDeviceOnline(TEST_DEVICE_1)).toBe(true);

      // Artificially age the device's lastSeenAt and lastTelemetryAt by 16 seconds
      const state = ingest.getDeviceState(TEST_DEVICE_1);
      expect(state).toBeDefined();
      if (state) {
        const staleDate = new Date(Date.now() - 16000);
        state.lastSeenAt = staleDate;
        state.lastTelemetryAt = staleDate;
      }

      // Run stale check
      await ingest.checkStaleDevices();

      // Device must transition to offline
      expect(ingest.isDeviceOnline(TEST_DEVICE_1)).toBe(false);
      expect(store.devices.get(TEST_DEVICE_1)?.online).toBe(false);

      await ingest.close();
    });

    it('keeps device online when status "online" heartbeat is fresh even if lastTelemetryAt is stale', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        staleTimeoutMs: 20000,
      });

      const payload = {
        device_id: TEST_DEVICE_1,
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(payload));
      const state = ingest.getDeviceState(TEST_DEVICE_1)!;
      const oldTelemetry = new Date(Date.now() - 35000);
      state.lastTelemetryAt = oldTelemetry;
      state.lastSeenAt = oldTelemetry;

      // Heartbeat "online" arrives without telemetry
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/status`, Buffer.from('online'));
      await ingest.checkStaleDevices();

      expect(ingest.isDeviceOnline(TEST_DEVICE_1)).toBe(true);
      expect(ingest.getDeviceState(TEST_DEVICE_1)!.lastTelemetryAt?.getTime()).toBe(oldTelemetry.getTime());

      await ingest.close();
    });

    it('uses 20000ms default stale timeout and logs transition reasons with rate limiting', async () => {
      let nowMs = 1762476900000;
      const infoLogs: Array<{ obj: any; msg: string }> = [];
      const logger = {
        info: (obj: any, msg: string) => infoLogs.push({ obj, msg }),
        warn: () => {},
        error: () => {},
      };
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        logger,
        transitionLogCooldownMs: 5000,
        now: () => nowMs,
      });

      const makePayload = (seq: number) => ({
        device_id: TEST_DEVICE_1,
        ts: Math.floor(nowMs / 1000),
        seq,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      });

      // 1. Offline -> online via telemetry logs reason 'telemetry'
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(makePayload(1)));
      expect(infoLogs.some((l) => l.obj.reason === 'telemetry' && l.obj.online === true)).toBe(true);

      // Stays online at 18s (> 15s old default, <= 20s new default)
      nowMs += 18000;
      await ingest.checkStaleDevices();
      expect(ingest.isDeviceOnline(TEST_DEVICE_1)).toBe(true);

      // Transitions offline at 21s (> 20s new default) with reason 'stale_timeout'
      nowMs += 3000;
      await ingest.checkStaleDevices();
      expect(ingest.isDeviceOnline(TEST_DEVICE_1)).toBe(false);
      expect(infoLogs.some((l) => l.obj.reason === 'stale_timeout' && l.obj.online === false)).toBe(true);

      // Rapid flapping within 5s cooldown is rate-limited
      const countBeforeFlap = infoLogs.length;
      nowMs += 1000;
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/status`, Buffer.from('online'));
      nowMs += 1000;
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/status`, Buffer.from('offline'));
      expect(infoLogs.length).toBe(countBeforeFlap);

      // After cooldown expires, next transition logs with suppressedCount
      nowMs += 6000;
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/status`, Buffer.from('online'));
      const recoveryLog = infoLogs[infoLogs.length - 1];
      expect(recoveryLog.obj.reason).toBe('status_online');
      expect(recoveryLog.obj.online).toBe(true);
      expect(recoveryLog.obj.suppressedCount).toBe(2);

      await ingest.close();
    });
  });

  describe('5. Database Retry Buffer & 500-Row Bound', () => {
    it('retains rows in retry buffer during DB error, flushes on recovery, and caps at 500', async () => {
      let simulatedTime = 1762476900000;
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
        now: () => simulatedTime++,
      });

      // Simulate database failure for readings_raw
      store.tableErrors.set('readings_raw', { message: 'Supabase storage temporarily unavailable' });

      // Seed 550 rows into retry buffer to test the 500-row cap
      const baseMs = Date.now();
      const rows: any[] = [];
      for (let i = 1; i <= 550; i++) {
        const rowTime = new Date(baseMs - (560 - i) * 1000).toISOString();
        rows.push({
          row: {
            device_id: TEST_DEVICE_1,
            received_at: rowTime,
            device_ts: rowTime,
            seq: i,
            voltage: 230.0,
            current: 1.0,
            frequency: 50.0,
            active_power: 230.0,
            apparent_power: 230.0,
            reactive_power: 0.0,
            power_factor: 1.0,
            active_energy: 1.0,
            reactive_energy: 0.0,
            relay: 'ON',
          },
          attempts: 0,
        });
      }
      (ingest as any).retryBuffers.set(TEST_DEVICE_1, rows);

      // Flush once with DB failure: should trim to 500
      await ingest.flushToDatabase(true);

      // DB has zero rows due to simulated error
      expect(store.readingsRaw.length).toBe(0);

      // Verify the 500-row cap per device holds
      const pendingCount = ingest.getPendingRetryCount(TEST_DEVICE_1);
      expect(pendingCount).toBe(500);

      // Recover database
      store.tableErrors.delete('readings_raw');

      // Next flush should successfully write the buffered rows
      await ingest.flushToDatabase(true);

      expect(store.readingsRaw.length).toBe(500);
      expect(ingest.getPendingRetryCount(TEST_DEVICE_1)).toBe(0);

      await ingest.close();
    });

    it('retried batch upsert does not create duplicate rows when (device_id, received_at) matches', async () => {
      let simulatedTime = 1762476900000;
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
        now: () => simulatedTime++,
      });

      const fixedReceivedAt = '2026-11-10T12:00:00.000Z';
      const rowItem = {
        row: {
          device_id: TEST_DEVICE_1,
          received_at: fixedReceivedAt,
          device_ts: fixedReceivedAt,
          seq: 42,
          voltage: 230.0,
          current: 1.0,
          frequency: 50.0,
          active_power: 230.0,
          apparent_power: 230.0,
          reactive_power: 0.0,
          power_factor: 1.0,
          active_energy: 1.0,
          reactive_energy: 0.0,
          relay: 'ON' as const,
        },
        attempts: 0,
      };

      // Seed row into retry buffer and flush successfully
      (ingest as any).retryBuffers.set(TEST_DEVICE_1, [rowItem]);
      await ingest.flushToDatabase(true);

      expect(store.readingsRaw.length).toBe(1);
      expect(store.readingsRaw[0].seq).toBe(42);

      // Simulate a network partition where the client retries the identical row
      (ingest as any).retryBuffers.set(TEST_DEVICE_1, [rowItem]);
      await ingest.flushToDatabase(true);

      // ON CONFLICT (device_id, received_at) DO NOTHING (ignoreDuplicates: true) prevents duplication
      expect(store.readingsRaw.length).toBe(1);

      await ingest.close();
    });

    it('a simulated 42P10 missing-constraint error marks ingestHealthy false, buffers rows and does NOT insert them via any other path', async () => {
      let simulatedTime = 1762476900000;
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
        now: () => simulatedTime++,
      });

      const fixedReceivedAt = '2026-11-10T12:05:00.000Z';
      const rowItem = {
        row: {
          device_id: TEST_DEVICE_1,
          received_at: fixedReceivedAt,
          device_ts: fixedReceivedAt,
          seq: 101,
          voltage: 230.0,
          current: 1.0,
          frequency: 50.0,
          active_power: 230.0,
          apparent_power: 230.0,
          reactive_power: 0.0,
          power_factor: 1.0,
          active_energy: 1.0,
          reactive_energy: 0.0,
          relay: 'ON' as const,
        },
        attempts: 0,
      };

      (ingest as any).retryBuffers.set(TEST_DEVICE_1, [rowItem]);

      // Simulate Postgres 42P10 error (missing unique index)
      store.tableErrors.set('readings_raw', {
        code: '42P10',
        message: 'there is no unique or exclusion constraint matching the ON CONFLICT specification',
      });

      await ingest.flushToDatabase(true);

      // Ingest becomes unhealthy and drop counter increments
      expect(ingest.isIngestHealthy()).toBe(false);
      expect(ingest.getDropCounters().get('schema_not_migrated')).toBe(1);

      // Rows are NOT inserted via fallback or any other path
      expect(store.readingsRaw.length).toBe(0);

      // Rows remain buffered in retry buffer
      expect(ingest.getPendingRetryCount(TEST_DEVICE_1)).toBe(1);

      // Simulate migration applied (error cleared)
      store.tableErrors.delete('readings_raw');

      await ingest.flushToDatabase(true);

      // Ingest recovers to healthy, rows flushed, retry buffer cleared
      expect(ingest.isIngestHealthy()).toBe(true);
      expect(store.readingsRaw.length).toBe(1);
      expect(ingest.getPendingRetryCount(TEST_DEVICE_1)).toBe(0);

      await ingest.close();
    });
  });

  describe('6. Rollup Service & Overlap Protection', () => {
    it('calls RPC rollup_and_purge_readings and prevents overlapping executions', async () => {
      let rpcCallCount = 0;
      let resolveFirstRpc: (() => void) | null = null;
      const firstRpcPromise = new Promise<{ data: null; error: null }>((resolve) => {
        resolveFirstRpc = () => resolve({ data: null, error: null });
      });

      // Mock custom RPC behavior: first call is delayed; subsequent calls resolve immediately
      store.rpcResponses.set('rollup_and_purge_readings', () => {
        rpcCallCount++;
        if (rpcCallCount === 1) {
          return firstRpcPromise;
        }
        return Promise.resolve({ data: null, error: null });
      });

      const rollup = new RollupService({
        supabase: mockSupabase.client,
        enabled: false, // Manual trigger only
      });

      // 1. First trigger starts execution and is pending
      const triggerPromise1 = rollup.triggerRollup();
      expect(rpcCallCount).toBe(1);

      // 2. Second trigger during active RPC execution should skip (overlap protection)
      const triggerPromise2 = rollup.triggerRollup();
      await triggerPromise2;
      expect(rpcCallCount).toBe(1); // Call count remains 1, skipped!

      // 3. Resolve the first RPC
      if (resolveFirstRpc) {
        (resolveFirstRpc as () => void)();
      }
      await triggerPromise1;

      // 4. Now that first execution finished, a subsequent trigger executes immediately
      await rollup.triggerRollup();
      expect(rpcCallCount).toBe(2);

      rollup.close();
    });
  });

  describe('7. Healthz MQTT Diagnostics', () => {
    it('exposes mqtt.connected and devicesSeen without secrets', async () => {
      const app = await buildApp({
        env: {
          PORT: 4000,
          NODE_ENV: 'test',
          SUPABASE_URL: 'https://test.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'test-service-key-do-not-leak',
          CLAIM_CODE_PEPPER: 'pepper-pepper-pepper-min-32-chars-long',
          CORS_ORIGINS: 'http://localhost:3000',
          TRUST_PROXY_HOPS: 0,
          REQUIRE_EMAIL_CONFIRMATION: false,
          MQTT_ENABLED: false, // Inactive client
          MQTT_URL: undefined,
          MQTT_USERNAME: 'mqtt-user',
          MQTT_PASSWORD: 'super-secret-mqtt-password',
          DB_FLUSH_INTERVAL_MS: 5000,
          ROLLUP_ENABLED: false,
          ROLLUP_INTERVAL_MS: 60000,
          corsOriginsList: ['http://localhost:3000'],
        },
        supabaseClient: mockSupabase.client,
      });

      const res = await app.inject({
        method: 'GET',
        url: '/healthz',
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);

      expect(body.status).toBe('ok');
      expect(body.timestamp).toBeDefined();
      expect(body.mqtt).toEqual({
        connected: false,
        devicesSeen: 0,
      });

      // Ensure NO secrets leaked
      const rawText = res.payload;
      expect(rawText).not.toContain('super-secret-mqtt-password');
      expect(rawText).not.toContain('pepper-pepper-pepper');
      expect(rawText).not.toContain('test-service-key');

      await app.close();
    });
  });

  describe('8. End-to-End: Simulator -> Aedes Broker -> API Ingestion -> readings_raw', () => {
    let aedesBroker: any;
    let netServer: net.Server;
    let brokerPort: number;

    beforeAll(async () => {
      aedesBroker = await Aedes.createBroker();
      netServer = net.createServer(aedesBroker.handle);
      await new Promise<void>((resolve) => netServer.listen(0, '127.0.0.1', resolve));
      brokerPort = (netServer.address() as net.AddressInfo).port;
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => aedesBroker.close(() => resolve()));
      await new Promise<void>((resolve) => netServer.close(() => resolve()));
    });

    it('simulator connects, publishes 1 Hz telemetry, and rows land in mocked readings_raw', async () => {
      const SIM_DEVICE = '112233445566';
      store.devices.set(SIM_DEVICE, {
        id: SIM_DEVICE,
        name: 'Simulated Lab Bench',
        online: false,
        relay_state: 'ON',
        created_at: new Date().toISOString(),
      });

      // 1. Build and boot Fastify App configured with local Aedes broker URL
      const app = await buildApp({
        env: {
          PORT: 4000,
          NODE_ENV: 'test',
          SUPABASE_URL: 'https://test.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'test-key',
          CLAIM_CODE_PEPPER: 'pepper-pepper-pepper-min-32-chars-long',
          CORS_ORIGINS: 'http://localhost:3000',
          TRUST_PROXY_HOPS: 0,
          REQUIRE_EMAIL_CONFIRMATION: false,
          MQTT_ENABLED: true,
          MQTT_URL: `mqtt://127.0.0.1:${brokerPort}`,
          MQTT_USERNAME: 'test_user',
          MQTT_PASSWORD: 'test_password',
          DB_FLUSH_INTERVAL_MS: 500, // Fast flush for test
          ROLLUP_ENABLED: false,
          ROLLUP_INTERVAL_MS: 60000,
          corsOriginsList: ['http://localhost:3000'],
        },
        supabaseClient: mockSupabase.client,
      });

      // Wait 100 ms for Fastify MQTT client to connect to Aedes
      await new Promise((r) => setTimeout(r, 150));

      // 2. Start DeviceSimulator with 3 ticks at 100 ms intervals
      let ticksReceived = 0;
      const simulator = new DeviceSimulator({
        brokerUrl: `mqtt://127.0.0.1:${brokerPort}`,
        deviceIds: [SIM_DEVICE],
        scenario: 'heater',
        publishIntervalMs: 100,
        iterations: 3,
        onTick: () => {
          ticksReceived++;
        },
      });

      await simulator.start();

      // Wait for simulator ticks + batch flush (approx 600 ms)
      await new Promise((r) => setTimeout(r, 700));

      expect(ticksReceived).toBeGreaterThanOrEqual(2);

      // Verify device was updated to online and status landed in DB
      expect(store.devices.get(SIM_DEVICE)?.online).toBe(true);

      // Verify at least one batch flush landed in store.readingsRaw
      expect(store.readingsRaw.length).toBeGreaterThanOrEqual(1);

      const simRow = store.readingsRaw.find((r) => r.device_id === SIM_DEVICE);
      expect(simRow).toBeDefined();
      expect(simRow?.voltage).toBeGreaterThan(220);
      expect(simRow?.voltage).toBeLessThan(245);
      expect(simRow?.current).toBeGreaterThan(4.5);
      expect(simRow?.active_power).toBeGreaterThan(1000);

      // Check /healthz now reports 1 device seen
      const healthRes = await app.inject({ method: 'GET', url: '/healthz' });
      const healthBody = JSON.parse(healthRes.payload);
      expect(healthBody.mqtt.connected).toBe(true);
      expect(healthBody.mqtt.devicesSeen).toBeGreaterThanOrEqual(1);

      // Clean teardown
      await simulator.stop();
      await app.close();
    });
  });

  describe('9. Timestamp Safety', () => {
    it('handles ts = 1e18, -5, 0, and normal value without throwing or dropping the reading', async () => {
      let simulatedTime = 1762476900000;
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
        now: () => simulatedTime++,
      });

      const basePayload = {
        device_id: TEST_DEVICE_1,
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };

      // 1. ts = 1e18 (out of range/date overflow)
      const res1e18 = await ingest.handleMessage(
        `meters/${TEST_DEVICE_1}/telemetry`,
        JSON.stringify({ ...basePayload, seq: 101, ts: 1e18 })
      );
      expect(res1e18).toBe(true);
      await ingest.flushToDatabase(true);
      expect(store.readingsRaw.length).toBe(1);
      expect(store.readingsRaw[0].device_ts).toBeNull();
      store.readingsRaw.length = 0;

      // 2. ts = -5 (negative epoch)
      const resNeg = await ingest.handleMessage(
        `meters/${TEST_DEVICE_1}/telemetry`,
        JSON.stringify({ ...basePayload, seq: 102, ts: -5 })
      );
      expect(resNeg).toBe(true);
      await ingest.flushToDatabase(true);
      expect(store.readingsRaw.length).toBe(1);
      expect(store.readingsRaw[0].device_ts).toBeNull();
      store.readingsRaw.length = 0;

      // 3. ts = 0 (before year 2000)
      const resZero = await ingest.handleMessage(
        `meters/${TEST_DEVICE_1}/telemetry`,
        JSON.stringify({ ...basePayload, seq: 103, ts: 0 })
      );
      expect(resZero).toBe(true);
      await ingest.flushToDatabase(true);
      expect(store.readingsRaw.length).toBe(1);
      expect(store.readingsRaw[0].device_ts).toBeNull();
      store.readingsRaw.length = 0;

      // 4. normal value: ts = 1762476900 (2025-11-07T00:55:00.000Z)
      const normalTs = 1762476900;
      const resNormal = await ingest.handleMessage(
        `meters/${TEST_DEVICE_1}/telemetry`,
        JSON.stringify({ ...basePayload, seq: 104, ts: normalTs })
      );
      expect(resNormal).toBe(true);
      await ingest.flushToDatabase(true);
      expect(store.readingsRaw.length).toBe(1);
      expect(store.readingsRaw[0].device_ts).toBe(new Date(normalTs * 1000).toISOString());

      await ingest.close();
    });
  });

  describe('10. Handler Safety', () => {
    it('a handler that throws does not crash and increments handler_error', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      // Force handleTelemetry to throw unexpectedly
      vi.spyOn(ingest as any, 'handleTelemetry').mockImplementationOnce(() => {
        throw new Error('Simulated runtime bug in telemetry parser');
      });

      const payload = {
        device_id: TEST_DEVICE_1,
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };

      const result = await ingest.handleMessage(
        `meters/${TEST_DEVICE_1}/telemetry`,
        JSON.stringify(payload)
      );

      expect(result).toBe(false);
      expect(ingest.getDropCounters().getCounts().handler_error).toBe(1);

      await ingest.close();
    });
  });

  describe('11. Unknown Device Filtering for Status and Relay State', () => {
    it('status and relay messages for 1000 random unknown ids create no state, no DB calls and no events', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      let statusEvents = 0;
      let relayEvents = 0;
      ingest.onStatusChange(() => { statusEvents++; });
      ingest.onRelayStateChange(() => { relayEvents++; });

      const initialDevicesCount = store.devices.size;

      // Send 1000 status & relay messages for unknown devices
      for (let i = 0; i < 1000; i++) {
        const unknownId = 'f0' + i.toString(16).padStart(10, '0');
        await ingest.handleMessage(`meters/${unknownId}/status`, 'online');
        await ingest.handleMessage(`meters/${unknownId}/relay/state`, 'ON');
      }

      // 1. Drop counter incremented by 2000
      expect(ingest.getDropCounters().getCounts().unknown_device).toBe(2000);

      // 2. No in-memory state created
      expect(ingest.getDevicesSeenCount()).toBe(0);
      for (let i = 0; i < 1000; i++) {
        const unknownId = 'f0' + i.toString(16).padStart(10, '0');
        expect(ingest.getDeviceState(unknownId)).toBeUndefined();
        expect(ingest.getLatest(unknownId)).toBeNull();
      }

      // 3. No events emitted
      expect(statusEvents).toBe(0);
      expect(relayEvents).toBe(0);

      // 4. No DB updates/insertions
      expect(store.devices.size).toBe(initialDevicesCount);

      await ingest.close();
    });

    it('relay-state-first for a known device is stored so waitForRelayState and getDeviceState work', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
      });

      // Relay message arrives BEFORE any telemetry or status
      const success = await ingest.handleMessage(`meters/${TEST_DEVICE_1}/relay/state`, 'OFF');
      expect(success).toBe(true);

      const state = ingest.getDeviceState(TEST_DEVICE_1);
      expect(state).toBeDefined();
      expect(state?.online).toBe(false);
      expect(state?.relayState).toBe('OFF');

      // waitForRelayState immediately resolves true
      const matched = await ingest.waitForRelayState(TEST_DEVICE_1, 'OFF', 100);
      expect(matched).toBe(true);

      await ingest.close();
    });
  });

  describe('12. Flush/Retry Correctness & Poison Batch Isolation', () => {
    it('failure then recovery inserts each row exactly once (no duplicates)', async () => {
      let simulatedTime = 1762476900000;
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
        now: () => simulatedTime++,
      });

      const makePayload = (seq: number) =>
        JSON.stringify({
          device_id: TEST_DEVICE_1,
          ts: Math.floor(Date.now() / 1000),
          seq,
          voltage: 230.0,
          current: 1.0,
          frequency: 50.0,
          active_power: 230.0,
          apparent_power: 230.0,
          reactive_power: 0.0,
          power_factor: 1.0,
          active_energy: 1.0,
          reactive_energy: 0.0,
          relay: 'ON',
        });

      // Message 1 arrives
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, makePayload(1));

      // Simulate DB failure for first flush
      store.tableErrors.set('readings_raw', { message: 'DB down' });
      await ingest.flushToDatabase(true);

      expect(store.readingsRaw.length).toBe(0);
      expect(ingest.getPendingRetryCount(TEST_DEVICE_1)).toBe(1);

      // Message 2 arrives while previous row is buffered
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, makePayload(2));

      // DB recovers
      store.tableErrors.delete('readings_raw');

      // Flush should insert exactly row 1 and row 2 without duplicating row 1
      await ingest.flushToDatabase(true);

      expect(store.readingsRaw.length).toBe(2);
      expect(store.readingsRaw.map((r) => r.seq)).toEqual([1, 2]);
      expect(ingest.getPendingRetryCount(TEST_DEVICE_1)).toBe(0);

      // Flush again: no phantom duplicates
      await ingest.flushToDatabase(true);
      expect(store.readingsRaw.length).toBe(2);

      await ingest.close();
    });

    it('a poison row for device A does not block device B', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
      });

      const payloadA = {
        device_id: TEST_DEVICE_1,
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };
      const payloadB = {
        device_id: TEST_DEVICE_2,
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 2.0,
        frequency: 50.0,
        active_power: 460.0,
        apparent_power: 460.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 2.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };

      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(payloadA));
      await ingest.handleMessage(`meters/${TEST_DEVICE_2}/telemetry`, JSON.stringify(payloadB));

      // Mock DB: batch fails if TEST_DEVICE_1 is in the batch, or single upsert for TEST_DEVICE_1 fails
      const originalFrom = mockSupabase.client.from.bind(mockSupabase.client);
      vi.spyOn(mockSupabase.client, 'from').mockImplementation((tableName: string) => {
        const builder = originalFrom(tableName);
        if (tableName === 'readings_raw') {
          const origUpsert = builder.upsert.bind(builder);
          const mockHandler = (rows: any) => {
            const arr = Array.isArray(rows) ? rows : [rows];
            if (arr.some((r) => r.device_id === TEST_DEVICE_1)) {
              return {
                then: (onfulfilled: any, onrejected: any) =>
                  Promise.resolve({ data: null, error: { message: 'Poison device constraint error' } }).then(
                    onfulfilled,
                    onrejected
                  ),
              };
            }
            return origUpsert(rows);
          };
          builder.upsert = vi.fn(mockHandler);
          builder.insert = vi.fn(mockHandler);
        }
        return builder;
      });

      await ingest.flushToDatabase(true);

      // Device B was successfully inserted!
      const insertedDeviceIds = store.readingsRaw.map((r) => r.device_id);
      expect(insertedDeviceIds).toContain(TEST_DEVICE_2);
      expect(insertedDeviceIds).not.toContain(TEST_DEVICE_1);

      // Device A remains in retry buffer
      expect(ingest.getPendingRetryCount(TEST_DEVICE_1)).toBe(1);
      expect(ingest.getPendingRetryCount(TEST_DEVICE_2)).toBe(0);

      await ingest.close();
    });

    it('rows older than 10 minutes are dropped', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
      });

      // Inject a stale row into retry buffer directly (> 10 minutes old = 11 minutes ago)
      const elevenMinutesAgo = new Date(Date.now() - 11 * 60 * 1000).toISOString();
      const staleRow = {
        device_id: TEST_DEVICE_1,
        received_at: elevenMinutesAgo,
        device_ts: elevenMinutesAgo,
        seq: 999,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON' as const,
      };

      (ingest as any).retryBuffers.set(TEST_DEVICE_1, [{ row: staleRow, attempts: 1 }]);

      await ingest.flushToDatabase(true);

      // Stale row was NOT inserted into readings_raw
      expect(store.readingsRaw.length).toBe(0);
      // Dropped retry count incremented
      expect(ingest.getDroppedRetryCount()).toBe(1);
      // Retry buffer cleared of stale row
      expect(ingest.getPendingRetryCount(TEST_DEVICE_1)).toBe(0);

      await ingest.close();
    });

    it('backoff skips flush attempts until elapsed', async () => {
      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
      });

      const payload = {
        device_id: TEST_DEVICE_1,
        ts: Math.floor(Date.now() / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };
      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(payload));

      // 1. First flush fails
      store.tableErrors.set('readings_raw', { message: 'Database down' });
      await ingest.flushToDatabase(); // force=false

      // Backoff active: nextFlushAllowedAt is in future
      expect(ingest.getNextFlushAllowedAt()).toBeGreaterThan(Date.now());
      expect(ingest.getRetryBackoffMs()).toBe(2000);

      // 2. Clear DB error, but attempt immediate second flush
      store.tableErrors.delete('readings_raw');

      const insertSpy = vi.spyOn(mockSupabase.client, 'from');
      insertSpy.mockClear();

      // Flush without force should be skipped by backoff!
      await ingest.flushToDatabase();

      // No insert was attempted
      expect(insertSpy).not.toHaveBeenCalled();
      expect(store.readingsRaw.length).toBe(0);

      await ingest.close();
    });
  });

  describe('12. MQTT CA Certificate Configuration', () => {
    it('fails fast on startup when MQTT_CA_PATH points to a non-existent file', async () => {
      const nonExistentPath = path.join(os.tmpdir(), `non-existent-ca-${Date.now()}.pem`);

      await expect(
        buildApp({
          env: {
            MQTT_ENABLED: true,
            MQTT_URL: 'mqtt://localhost:1883',
            MQTT_USERNAME: 'test-user',
            MQTT_PASSWORD: 'test-password',
            MQTT_CA_PATH: nonExistentPath,
          },
          supabase: mockSupabase.client,
        })
      ).rejects.toThrow(/Failed to read MQTT CA certificate from MQTT_CA_PATH/);
    });

    it('loads CA certificate file into buffer when MQTT_CA_PATH is provided', async () => {
      const tempCaFile = path.join(os.tmpdir(), `test-ca-${Date.now()}.pem`);
      const mockCertContent = '-----BEGIN CERTIFICATE-----\nMOCKCERT\n-----END CERTIFICATE-----';
      fs.writeFileSync(tempCaFile, mockCertContent, 'utf-8');

      try {
        const app = await buildApp({
          env: {
            MQTT_ENABLED: true,
            MQTT_URL: 'mqtt://localhost:1883',
            MQTT_USERNAME: 'test-user',
            MQTT_PASSWORD: 'test-password',
            MQTT_CA_PATH: tempCaFile,
          },
          supabase: mockSupabase.client,
        });

        const mqttClient = (app as any).mqttClient;
        expect(mqttClient).toBeDefined();
        // Clean up client without connecting
        await app.close();
      } finally {
        if (fs.existsSync(tempCaFile)) {
          fs.unlinkSync(tempCaFile);
        }
      }
    });

    it('successfully decodes and uses valid MQTT_CA_BASE64 certificate', async () => {
      const mockCertContent = '-----BEGIN CERTIFICATE-----\nVALIDBASE64CERT\n-----END CERTIFICATE-----';
      const validBase64 = Buffer.from(mockCertContent, 'utf-8').toString('base64');

      const app = await buildApp({
        env: {
          MQTT_ENABLED: true,
          MQTT_URL: 'mqtt://localhost:1883',
          MQTT_USERNAME: 'test-user',
          MQTT_PASSWORD: 'test-password',
          MQTT_CA_BASE64: validBase64,
        },
        supabase: mockSupabase.client,
      });

      const mqttClient = (app as any).mqttClient;
      expect(mqttClient).toBeDefined();
      expect((mqttClient as any).options.ca).toBeDefined();
      expect((mqttClient as any).options.ca.toString('utf-8')).toBe(mockCertContent);
      await app.close();
    });

    it('fails fast on startup when MQTT_CA_BASE64 is invalid base64 (no secrets leaked)', async () => {
      await expect(
        buildApp({
          env: {
            MQTT_ENABLED: true,
            MQTT_URL: 'mqtt://localhost:1883',
            MQTT_USERNAME: 'test-user',
            MQTT_PASSWORD: 'test-password',
            MQTT_CA_BASE64: 'not-valid-base64!@#$',
          },
          supabase: mockSupabase.client,
        })
      ).rejects.toThrow(/Invalid MQTT_CA_BASE64: value is not valid base64/);
    });

    it('fails fast on startup when MQTT_CA_BASE64 is valid base64 but does not contain BEGIN CERTIFICATE', async () => {
      const nonPemBase64 = Buffer.from('just some random text without pem headers', 'utf-8').toString('base64');

      await expect(
        buildApp({
          env: {
            MQTT_ENABLED: true,
            MQTT_URL: 'mqtt://localhost:1883',
            MQTT_USERNAME: 'test-user',
            MQTT_PASSWORD: 'test-password',
            MQTT_CA_BASE64: nonPemBase64,
          },
          supabase: mockSupabase.client,
        })
      ).rejects.toThrow(/Invalid MQTT_CA_BASE64: decoded certificate does not contain "BEGIN CERTIFICATE"/);
    });

    it('precedence: MQTT_CA_BASE64 overrides MQTT_CA_PATH', async () => {
      const base64CertContent = '-----BEGIN CERTIFICATE-----\nFROM_BASE64\n-----END CERTIFICATE-----';
      const base64Val = Buffer.from(base64CertContent, 'utf-8').toString('base64');

      const tempCaFile = path.join(os.tmpdir(), `test-file-ca-${Date.now()}.pem`);
      const fileCertContent = '-----BEGIN CERTIFICATE-----\nFROM_FILE\n-----END CERTIFICATE-----';
      fs.writeFileSync(tempCaFile, fileCertContent, 'utf-8');

      try {
        const app = await buildApp({
          env: {
            MQTT_ENABLED: true,
            MQTT_URL: 'mqtt://localhost:1883',
            MQTT_USERNAME: 'test-user',
            MQTT_PASSWORD: 'test-password',
            MQTT_CA_BASE64: base64Val,
            MQTT_CA_PATH: tempCaFile,
          },
          supabase: mockSupabase.client,
        });

        const mqttClient = (app as any).mqttClient;
        expect(mqttClient).toBeDefined();
        // CA buffer must match the Base64 value, not the file content
        expect((mqttClient as any).options.ca.toString('utf-8')).toBe(base64CertContent);
        await app.close();
      } finally {
        if (fs.existsSync(tempCaFile)) {
          fs.unlinkSync(tempCaFile);
        }
      }
    });
  });

  describe('13. Clock Injectability & Server Receive Time', () => {
    it('sets received_at to exact injected clock time without monotonic tie-breaking', async () => {
      const fixedTime = 1762476900000; // 2025-11-07T00:55:00.000Z
      const fixedIso = new Date(fixedTime).toISOString();

      const ingest = new TelemetryIngestService({
        supabase: mockSupabase.client,
        dbFlushIntervalMs: 60000,
        now: () => fixedTime,
      });

      const payload = {
        device_id: TEST_DEVICE_1,
        ts: Math.floor(fixedTime / 1000),
        seq: 1,
        voltage: 230.0,
        current: 1.0,
        frequency: 50.0,
        active_power: 230.0,
        apparent_power: 230.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.0,
        reactive_energy: 0.0,
        relay: 'ON',
      };

      await ingest.handleMessage(`meters/${TEST_DEVICE_1}/telemetry`, JSON.stringify(payload));
      await ingest.flushToDatabase(true);

      expect(store.readingsRaw.length).toBe(1);
      expect(store.readingsRaw[0].received_at).toBe(fixedIso);
      await ingest.close();
    });
  });
});
