import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FastifyInstance } from 'fastify';
import WebSocket from 'ws';
import { AlertEngine } from '../src/alerts/alertEngine';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { TelemetryIngestService } from '../src/ingest/telemetryIngest';
import { createMockSupabaseClient, MockSupabaseStore } from './mocks/mockSupabase';
import { MeterTelemetry } from '@smartmeter/shared';

describe('Alerts Engine & REST / WebSocket Endpoints', () => {
  const TEST_DEVICE = 'e83dc1941aa4';
  const FORBIDDEN_DEVICE = 'a0b765000001';

  const ownerId = '11111111-1111-1111-1111-111111111111';
  const approvedMemberId = '22222222-2222-2222-2222-222222222222';
  const pendingMemberId = '33333333-3333-3333-3333-333333333333';
  const nonMemberId = '44444444-4444-4444-4444-444444444444';

  const testEnv: EnvConfig = {
    PORT: 0,
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
    CLAIM_CODE_PEPPER: 'test_pepper_long_enough_32_characters_for_security',
    CORS_ORIGINS: 'http://localhost:5173,https://voltflow.app',
    TRUST_PROXY_HOPS: 0,
    REQUIRE_EMAIL_CONFIRMATION: false,
    MQTT_ENABLED: false,
    DB_FLUSH_INTERVAL_MS: 60000,
    ROLLUP_ENABLED: false,
    ROLLUP_INTERVAL_MS: 60000,
    corsOriginsList: ['http://localhost:5173', 'https://voltflow.app'],
  };

  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  let store: MockSupabaseStore;
  let app: FastifyInstance;
  let serverPort: number;
  let wsUrl: string;

  let currentTime = 100000;
  const mockNow = () => currentTime;

  const makeJwt = (userId: string, email: string) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: userId, email, exp, role: 'authenticated' })
    ).toString('base64url');
    const token = `${header}.${payload}.mockSignature`;
    store.authUsers.set(token, { id: userId, email });
    return token;
  };

  const createReading = (overrides: Partial<MeterTelemetry> = {}): MeterTelemetry => ({
    deviceId: TEST_DEVICE,
    timestamp: new Date(currentTime).toISOString(),
    seq: 1,
    vRms: 230.0,
    iRms: 5.0,
    frequencyHz: 50.0,
    activePowerW: 1150.0,
    apparentPowerVa: 1150.0,
    reactivePowerVar: 0.0,
    powerFactor: 1.0,
    activeEnergyKwh: 10.0,
    reactiveEnergyKvarh: 0.0,
    relayState: 'ON',
    gridStatus: 'NORMAL',
    ...overrides,
  });

  beforeEach(async () => {
    currentTime = 100000;
    mockSupabase = createMockSupabaseClient();
    store = mockSupabase.store;

    // Seed profiles
    store.profiles.set(ownerId, { id: ownerId, full_name: 'Owner', is_admin: false });
    store.profiles.set(approvedMemberId, { id: approvedMemberId, full_name: 'Member', is_admin: false });
    store.profiles.set(pendingMemberId, { id: pendingMemberId, full_name: 'Pending', is_admin: false });
    store.profiles.set(nonMemberId, { id: nonMemberId, full_name: 'Outsider', is_admin: false });

    // Seed devices
    store.devices.set(TEST_DEVICE, {
      id: TEST_DEVICE,
      name: 'Bench Meter',
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    });
    store.devices.set(FORBIDDEN_DEVICE, {
      id: FORBIDDEN_DEVICE,
      name: 'Other Meter',
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    });

    // Seed memberships
    store.deviceMembers.set(TEST_DEVICE, [
      { device_id: TEST_DEVICE, user_id: ownerId, role: 'owner', status: 'approved' },
      { device_id: TEST_DEVICE, user_id: approvedMemberId, role: 'member', status: 'approved' },
      { device_id: TEST_DEVICE, user_id: pendingMemberId, role: 'member', status: 'pending' },
    ]);
    store.deviceMembers.set(FORBIDDEN_DEVICE, [
      { device_id: FORBIDDEN_DEVICE, user_id: ownerId, role: 'owner', status: 'approved' },
    ]);
  });

  describe('1. Duration and Hysteresis', () => {
    it('requires electrical condition to hold for 3 seconds before opening an event', async () => {
      const alertEventsEmitted: any[] = [];
      const engine = new AlertEngine({
        supabase: mockSupabase.client as any,
        now: mockNow,
        onAlert: (_dev, alert) => alertEventsEmitted.push(alert),
      });

      // Normal reading at t = 100000
      await engine.processTelemetry(createReading({ vRms: 230.0 }));
      expect(store.alertEvents.size).toBe(0);

      // Voltage sag reading at t = 100000 (vRms = 195 V < 207 V)
      await engine.processTelemetry(createReading({ vRms: 195.0 }));
      expect(store.alertEvents.size).toBe(0); // Not open yet (pending duration)

      // At t = 102000 (2s elapsed < 3s)
      currentTime = 102000;
      await engine.processTelemetry(createReading({ vRms: 194.0 }));
      expect(store.alertEvents.size).toBe(0);

      // At t = 103000 (3s elapsed >= 3s) -> Event opens!
      currentTime = 103000;
      await engine.processTelemetry(createReading({ vRms: 193.0 }));
      expect(store.alertEvents.size).toBe(1);

      const openEvent = Array.from(store.alertEvents.values())[0];
      expect(openEvent.kind).toBe('voltage_sag');
      expect(openEvent.severity).toBe('critical');
      expect(openEvent.ended_at).toBeNull();
      expect(openEvent.threshold).toBe(207);
      expect(openEvent.peak_value).toBe(193.0);

      engine.close();
    });

    it('requires condition to be clear continuously for 5 seconds (hysteresis) before closing', async () => {
      const alertEventsEmitted: any[] = [];
      const engine = new AlertEngine({
        supabase: mockSupabase.client as any,
        now: mockNow,
        onAlert: (_dev, alert) => alertEventsEmitted.push(alert),
      });

      // Open overload_warning (activePowerW = 3700 W >= 3600 W)
      currentTime = 100000;
      await engine.processTelemetry(createReading({ activePowerW: 3700 }));
      currentTime = 103500;
      await engine.processTelemetry(createReading({ activePowerW: 3750 }));
      expect(store.alertEvents.size).toBe(1);

      const event = Array.from(store.alertEvents.values())[0];
      expect(event.ended_at).toBeNull();

      // Condition clears at t = 105000 (activePowerW = 1500 W < 3600 W)
      currentTime = 105000;
      await engine.processTelemetry(createReading({ activePowerW: 1500 }));
      expect(event.ended_at).toBeNull(); // Still open, clear timer started

      // At t = 108000 (3s clear < 5s)
      currentTime = 108000;
      await engine.processTelemetry(createReading({ activePowerW: 1500 }));
      expect(event.ended_at).toBeNull();

      // At t = 110500 (5.5s clear >= 5s) -> Event closes!
      currentTime = 110500;
      await engine.processTelemetry(createReading({ activePowerW: 1500 }));
      const closedEvent = store.alertEvents.get(event.id)!;
      expect(closedEvent.ended_at).not.toBeNull();
      expect(closedEvent.peak_value).toBe(3750);

      engine.close();
    });

    it('resets hysteresis clear timer if condition re-triggers before 5 seconds elapse', async () => {
      const engine = new AlertEngine({
        supabase: mockSupabase.client as any,
        now: mockNow,
      });

      // Open voltage_surge (vRms = 258 V > 253 V)
      currentTime = 100000;
      await engine.processTelemetry(createReading({ vRms: 258.0 }));
      currentTime = 103000;
      await engine.processTelemetry(createReading({ vRms: 260.0 }));
      expect(store.alertEvents.size).toBe(1);

      const event = Array.from(store.alertEvents.values())[0];

      // Clears at t = 105000
      currentTime = 105000;
      await engine.processTelemetry(createReading({ vRms: 240.0 }));

      // At t = 108000 (3s clear), surge re-triggers!
      currentTime = 108000;
      await engine.processTelemetry(createReading({ vRms: 255.0 }));

      // At t = 111000 (3s after re-trigger), reading is normal again
      currentTime = 111000;
      await engine.processTelemetry(createReading({ vRms: 240.0 }));
      expect(event.ended_at).toBeNull(); // Still open!

      // At t = 116500 (5.5s after second clear), closes!
      currentTime = 116500;
      await engine.processTelemetry(createReading({ vRms: 240.0 }));
      const closedEvent = store.alertEvents.get(event.id)!;
      expect(closedEvent.ended_at).not.toBeNull();

      engine.close();
    });
  });

  describe('2. Cooldown Period', () => {
    it('enforces 60-second cooldown after close before reopening the same kind', async () => {
      const engine = new AlertEngine({
        supabase: mockSupabase.client as any,
        now: mockNow,
      });

      // 1. Open and close current_high (iRms >= 16 A)
      currentTime = 100000;
      await engine.processTelemetry(createReading({ iRms: 17.5 }));
      currentTime = 103000;
      await engine.processTelemetry(createReading({ iRms: 17.5 }));
      expect(store.alertEvents.size).toBe(1);

      // Clear for 5s
      currentTime = 104000;
      await engine.processTelemetry(createReading({ iRms: 10.0 }));
      currentTime = 109500;
      await engine.processTelemetry(createReading({ iRms: 10.0 }));
      // Closed at t = 109500; cooldown until 109500 + 60000 = 169500

      // 2. High current recurs at t = 130000 (20.5s into cooldown < 60s)
      currentTime = 130000;
      await engine.processTelemetry(createReading({ iRms: 18.0 }));
      currentTime = 134000;
      await engine.processTelemetry(createReading({ iRms: 18.0 }));
      expect(store.alertEvents.size).toBe(1); // Ignored due to cooldown!

      // 3. After cooldown expires at t = 170000
      currentTime = 170000;
      await engine.processTelemetry(createReading({ iRms: 18.0 }));
      currentTime = 173500;
      await engine.processTelemetry(createReading({ iRms: 18.0 }));
      expect(store.alertEvents.size).toBe(2); // New event opened!

      engine.close();
    });
  });

  describe('3. Restart Deduplication', () => {
    it('loads open events on init so restart does not duplicate them', async () => {
      // Pre-seed an open voltage_sag event in the database
      const existingId = 'd1a2b3c4-0000-0000-0000-000000000001';
      store.alertEvents.set(existingId, {
        id: existingId,
        device_id: TEST_DEVICE,
        kind: 'voltage_sag',
        severity: 'critical',
        started_at: new Date(50000).toISOString(),
        ended_at: null,
        peak_value: 198.0,
        threshold: 207.0,
        message: 'Pre-existing open sag',
      });

      const engine = new AlertEngine({
        supabase: mockSupabase.client as any,
        now: mockNow,
      });

      await engine.init();

      // Sag condition continues after restart
      currentTime = 100000;
      await engine.processTelemetry(createReading({ vRms: 195.0 }));
      currentTime = 104000;
      await engine.processTelemetry(createReading({ vRms: 194.0 }));

      // Database must still have only 1 event, not 2!
      expect(store.alertEvents.size).toBe(1);
      const event = store.alertEvents.get(existingId);
      expect(event.ended_at).toBeNull();
      // Peak value updated from 198.0 to 194.0
      expect(event.peak_value).toBe(194.0);

      engine.close();
    });
  });

  describe('4. Offline and Recovery', () => {
    it('opens device_offline immediately (0s hold duration) and closes when back online', async () => {
      const engine = new AlertEngine({
        supabase: mockSupabase.client as any,
        now: mockNow,
      });

      // Device goes offline at t = 100000
      currentTime = 100000;
      await engine.processStatus(TEST_DEVICE, false);

      expect(store.alertEvents.size).toBe(1);
      const offlineEvent = Array.from(store.alertEvents.values())[0];
      expect(offlineEvent.kind).toBe('device_offline');
      expect(offlineEvent.severity).toBe('critical');
      expect(offlineEvent.ended_at).toBeNull();

      // Device returns online at t = 105000
      currentTime = 105000;
      await engine.processStatus(TEST_DEVICE, true);
      expect(offlineEvent.ended_at).toBeNull(); // In 5s hysteresis

      // After 5s online at t = 110500
      currentTime = 110500;
      await engine.processStatus(TEST_DEVICE, true);
      const closedOffline = store.alertEvents.get(offlineEvent.id)!;
      expect(closedOffline.ended_at).not.toBeNull();

      engine.close();
    });
  });

  describe('5. Peak Value Tracking', () => {
    it('tracks minimum peak for sag and maximum peak for surge/overload', async () => {
      const engine = new AlertEngine({
        supabase: mockSupabase.client as any,
        now: mockNow,
      });

      // Sag: starts at 200V, dips to 188V, recovers to 202V
      currentTime = 100000;
      await engine.processTelemetry(createReading({ vRms: 200.0 }));
      currentTime = 103000;
      await engine.processTelemetry(createReading({ vRms: 188.0 }));
      currentTime = 104000;
      await engine.processTelemetry(createReading({ vRms: 202.0 }));

      const sagEvent = Array.from(store.alertEvents.values()).find((e) => e.kind === 'voltage_sag');
      expect(sagEvent.peak_value).toBe(188.0); // Min peak!

      // Overload: starts at 4050W, peaks at 4250W, dips to 4100W
      currentTime = 105000;
      await engine.processTelemetry(createReading({ activePowerW: 4050 }));
      currentTime = 108000;
      await engine.processTelemetry(createReading({ activePowerW: 4250 }));
      currentTime = 109000;
      await engine.processTelemetry(createReading({ activePowerW: 4100 }));

      const overloadEvent = Array.from(store.alertEvents.values()).find(
        (e) => e.kind === 'overload_critical'
      );
      expect(overloadEvent.peak_value).toBe(4250); // Max peak!

      engine.close();
    });
  });

  describe('6. Engine Failure Never Breaks Ingest', () => {
    it('catches internal exceptions, increments error count, and allows ingest to proceed', () => {
      const engine = new AlertEngine({
        supabase: mockSupabase.client as any,
        now: mockNow,
      });

      // Intentionally corrupt internal state map to trigger exception
      (engine as any).deviceStates = null;

      expect(() => {
        engine.processTelemetry(createReading({ vRms: 150.0 }));
      }).not.toThrow();

      expect(() => {
        engine.processStatus(TEST_DEVICE, false);
      }).not.toThrow();

      expect(engine.getErrorCount()).toBeGreaterThanOrEqual(2);
      engine.close();
    });
  });

  describe('7. REST Endpoints Authorization & Listing', () => {
    beforeEach(async () => {
      app = await buildApp({
        env: testEnv,
        supabaseClient: mockSupabase.client as any,
      });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('allows approved members to view device alerts', async () => {
      // Pre-seed an alert
      store.alertEvents.set('event-1', {
        id: '11111111-2222-3333-4444-555555555555',
        device_id: TEST_DEVICE,
        kind: 'voltage_sag',
        severity: 'critical',
        started_at: new Date().toISOString(),
        ended_at: null,
        peak_value: 198.0,
        threshold: 207.0,
        message: 'Voltage sag',
      });

      const token = makeJwt(approvedMemberId, 'member@voltflow.lk');
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/devices/${TEST_DEVICE}/alerts?status=open&limit=10`,
        headers: { authorization: `Bearer ${token}` },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.alerts).toHaveLength(1);
      expect(body.alerts[0].kind).toBe('voltage_sag');
    });

    it('rejects pending members and outsiders with 403 Forbidden', async () => {
      const pendingToken = makeJwt(pendingMemberId, 'pending@voltflow.lk');
      const resPending = await app.inject({
        method: 'GET',
        url: `/api/v1/devices/${TEST_DEVICE}/alerts`,
        headers: { authorization: `Bearer ${pendingToken}` },
      });
      expect(resPending.statusCode).toBe(403);

      const outsiderToken = makeJwt(nonMemberId, 'outsider@voltflow.lk');
      const resOutsider = await app.inject({
        method: 'GET',
        url: `/api/v1/devices/${TEST_DEVICE}/alerts`,
        headers: { authorization: `Bearer ${outsiderToken}` },
      });
      expect(resOutsider.statusCode).toBe(403);
    });

    it('acknowledges an alert event and verifies idempotency', async () => {
      const eventId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
      store.alertEvents.set(eventId, {
        id: eventId,
        device_id: TEST_DEVICE,
        kind: 'frequency_low',
        severity: 'warning',
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        peak_value: 49.2,
        threshold: 49.5,
        message: 'Under-frequency',
        acknowledged_by: null,
        acknowledged_at: null,
      });

      const token = makeJwt(ownerId, 'owner@voltflow.lk');

      // 1. First acknowledgment -> 200 OK
      const res1 = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${TEST_DEVICE}/alerts/${eventId}/ack`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res1.statusCode).toBe(200);
      const body1 = JSON.parse(res1.payload);
      expect(body1.alert.acknowledgedBy).toBe(ownerId);
      expect(body1.alert.acknowledgedAt).toBeTruthy();

      // 2. Second acknowledgment -> idempotent 200 OK with identical ack data
      const res2 = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${TEST_DEVICE}/alerts/${eventId}/ack`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res2.statusCode).toBe(200);
      const body2 = JSON.parse(res2.payload);
      expect(body2.alert.acknowledgedBy).toBe(ownerId);
      expect(body2.message).toBe('Alert already acknowledged');
    });
  });

  describe('8. WebSocket Alert Broadcasts', () => {
    let wsServerApp: FastifyInstance;

    beforeEach(async () => {
      wsServerApp = await buildApp({
        env: testEnv,
        supabaseClient: mockSupabase.client as any,
      });
      await wsServerApp.listen({ port: 0, host: '127.0.0.1' });
      const addr = wsServerApp.server.address() as any;
      serverPort = addr.port;
      wsUrl = `ws://127.0.0.1:${serverPort}/api/v1/ws`;
    });

    afterEach(async () => {
      await wsServerApp.close();
    });

    it('pushes alert frame to subscribed member when an event opens', async () => {
      const clientWs = new WebSocket(wsUrl);
      const receivedFrames: any[] = [];

      await new Promise<void>((resolve, reject) => {
        clientWs.on('open', resolve);
        clientWs.on('error', reject);
      });

      clientWs.on('message', (msg) => {
        receivedFrames.push(JSON.parse(msg.toString()));
      });

      // 1. Authenticate
      const token = makeJwt(approvedMemberId, 'member@voltflow.lk');
      clientWs.send(JSON.stringify({ type: 'auth', token }));

      await new Promise((r) => setTimeout(r, 50));

      // 2. Subscribe to TEST_DEVICE
      clientWs.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE }));
      await new Promise((r) => setTimeout(r, 50));

      // 3. Trigger alert broadcast via AlertEngine
      const alertEngine: AlertEngine = (wsServerApp as any).alertEngine;
      (alertEngine as any).now = () => currentTime;
      currentTime = 100000;
      await alertEngine.processTelemetry(createReading({ vRms: 190.0 }));
      currentTime = 103500;
      await alertEngine.processTelemetry(createReading({ vRms: 190.0 }));

      // Wait for WS message delivery
      await new Promise((r) => setTimeout(r, 100));

      const alertFrame = receivedFrames.find((f) => f.type === 'alert');
      expect(alertFrame).toBeDefined();
      expect(alertFrame.deviceId).toBe(TEST_DEVICE);
      expect(alertFrame.event.kind).toBe('voltage_sag');
      expect(alertFrame.event.severity).toBe('critical');

      clientWs.close();
    });

    it('does NOT push alert frame to clients not subscribed to the device', async () => {
      const clientWs = new WebSocket(wsUrl);
      const receivedFrames: any[] = [];

      await new Promise<void>((resolve, reject) => {
        clientWs.on('open', resolve);
        clientWs.on('error', reject);
      });

      clientWs.on('message', (msg) => {
        receivedFrames.push(JSON.parse(msg.toString()));
      });

      // Authenticate as owner
      const token = makeJwt(ownerId, 'owner@voltflow.lk');
      clientWs.send(JSON.stringify({ type: 'auth', token }));
      await new Promise((r) => setTimeout(r, 50));

      // Subscribe ONLY to FORBIDDEN_DEVICE, NOT to TEST_DEVICE
      clientWs.send(JSON.stringify({ type: 'subscribe', deviceId: FORBIDDEN_DEVICE }));
      await new Promise((r) => setTimeout(r, 50));

      // Trigger alert on TEST_DEVICE
      const alertEngine: AlertEngine = (wsServerApp as any).alertEngine;
      (alertEngine as any).now = () => currentTime;
      currentTime = 100000;
      await alertEngine.processTelemetry(createReading({ deviceId: TEST_DEVICE, vRms: 190.0 }));
      currentTime = 103500;
      await alertEngine.processTelemetry(createReading({ deviceId: TEST_DEVICE, vRms: 190.0 }));

      await new Promise((r) => setTimeout(r, 100));

      const alertFrame = receivedFrames.find((f) => f.type === 'alert');
      expect(alertFrame).toBeUndefined(); // Must NOT receive alert for unsubscribed device!

      clientWs.close();
    });
  });
});
