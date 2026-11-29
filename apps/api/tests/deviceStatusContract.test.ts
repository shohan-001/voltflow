import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FastifyInstance } from 'fastify';
import WebSocket from 'ws';
import { WsDeviceStatusFrameSchema, WsRelayStateFrameSchema } from '@smartmeter/shared';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { TelemetryIngestService } from '../src/ingest/telemetryIngest';
import { createMockSupabaseClient, MockSupabaseStore } from './mocks/mockSupabase';

describe('Item 2 Verification: device_status contract, transitions, and subscribe snapshot', () => {
  const TEST_DEVICE = 'e83dc1941aa4';
  const ownerId = '11111111-1111-1111-1111-111111111111';

  const testEnv: EnvConfig = {
    PORT: 0,
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
    CLAIM_CODE_PEPPER: 'test_pepper_long_enough_32_characters_for_security',
    CORS_ORIGINS: 'http://localhost:5173',
    TRUST_PROXY_HOPS: 0,
    REQUIRE_EMAIL_CONFIRMATION: false,
    MQTT_ENABLED: false,
    DB_FLUSH_INTERVAL_MS: 60000,
    ROLLUP_ENABLED: false,
    ROLLUP_INTERVAL_MS: 60000,
    corsOriginsList: ['http://localhost:5173'],
  };

  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  let store: MockSupabaseStore;
  let app: FastifyInstance;
  let wsUrl: string;

  const makeJwt = (userId: string, email: string) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: userId, email, exp, role: 'authenticated' })
    ).toString('base64url');
    const token = `${header}.${payload}.mockSig`;
    store.authUsers.set(token, { id: userId, email });
    return token;
  };

  const makeWirePayload = (seq: number, relay: 'ON' | 'OFF' = 'ON') =>
    Buffer.from(
      JSON.stringify({
        device_id: TEST_DEVICE,
        ts: Math.floor(Date.now() / 1000),
        seq,
        voltage: 230.2,
        current: relay === 'ON' ? 1.5 : 0.0,
        frequency: 50.0,
        active_power: relay === 'ON' ? 345.3 : 0.0,
        apparent_power: relay === 'ON' ? 345.3 : 0.0,
        reactive_power: 0.0,
        power_factor: 1.0,
        active_energy: 1.23,
        reactive_energy: 0.0,
        relay,
        rssi: -62,
      })
    );

  async function connectAndAuth(): Promise<{ ws: WebSocket; frames: any[] }> {
    const token = makeJwt(ownerId, 'owner@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    const frames: any[] = [];
    ws.on('message', (d) => frames.push(JSON.parse(d.toString())));
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token }));
    await vi.waitFor(() => {
      expect(frames.some((f) => f.type === 'auth_ack')).toBe(true);
    });
    return { ws, frames };
  }

  beforeEach(async () => {
    mockSupabase = createMockSupabaseClient();
    store = mockSupabase.store;
    store.profiles.set(ownerId, { id: ownerId, full_name: 'Owner', is_admin: false });
    store.devices.set(TEST_DEVICE, {
      id: TEST_DEVICE,
      name: 'Bench Meter',
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    });
    store.deviceMembers.set(TEST_DEVICE, [
      { device_id: TEST_DEVICE, user_id: ownerId, role: 'owner', status: 'approved' },
    ]);

    app = await buildApp({ env: testEnv, supabaseClient: mockSupabase.client as any });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const addr = app.server.address() as any;
    wsUrl = `ws://127.0.0.1:${addr.port}/api/v1/ws`;
  });

  afterEach(async () => {
    await app.close();
  });

  it('produces device_status frames matching contract/ws.md (isOnline & timestamp) across transitions and flapping', async () => {
    const { ws, frames } = await connectAndAuth();
    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE }));
    await vi.waitFor(() => {
      expect(frames.some((f) => f.type === 'subscription_ack')).toBe(true);
      expect(frames.some((f) => f.type === 'device_status')).toBe(true);
      expect(frames.some((f) => f.type === 'relay_state')).toBe(true);
    });
    frames.length = 0;

    const ingest: TelemetryIngestService = (app as any).telemetryIngest;

    // 1. Online -> Offline via status 'offline'
    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('offline'));
    // 2. Offline -> Online via status 'online'
    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('online'));
    // 3. Online -> Offline via stale timeout (both lastSeenAt and lastTelemetryAt aged)
    const state = ingest.getDeviceState(TEST_DEVICE)!;
    const staleDate = new Date(Date.now() - 25000);
    state.lastSeenAt = staleDate;
    state.lastTelemetryAt = staleDate;
    await ingest.checkStaleDevices();
    // 4. Offline -> Online via telemetry frame alone
    await ingest.handleMessage(`meters/${TEST_DEVICE}/telemetry`, makeWirePayload(1));
    // 5. Flapping offline -> online
    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('offline'));
    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('online'));

    await vi.waitFor(() => {
      const statuses = frames.filter((f) => f.type === 'device_status');
      expect(statuses.length).toBeGreaterThanOrEqual(6);
    });

    const statuses = frames.filter((f) => f.type === 'device_status');
    for (const frame of statuses) {
      const parsed = WsDeviceStatusFrameSchema.strict().parse(frame);
      expect(parsed.deviceId).toBe(TEST_DEVICE);
    }
    expect(statuses.map((s) => s.isOnline)).toEqual([false, true, false, true, false, true]);

    ws.close();
  });

  it('sends current online=true AND relay_state snapshot to a client subscribing AFTER transition even without fresh telemetry', async () => {
    const ingest: TelemetryIngestService = (app as any).telemetryIngest;

    // Device transitions to online and relay OFF via MQTT status/relay topics (no telemetry)
    await ingest.handleMessage(`meters/${TEST_DEVICE}/status`, Buffer.from('online'));
    await ingest.handleMessage(`meters/${TEST_DEVICE}/relay/state`, Buffer.from('OFF'));

    // Client subscribes AFTER the transition
    const { ws, frames } = await connectAndAuth();
    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE }));

    await vi.waitFor(() => {
      expect(frames.some((f) => f.type === 'subscription_ack')).toBe(true);
    });

    // Allow any immediate subscribe-time snapshot frames to arrive
    await new Promise((r) => setTimeout(r, 50));

    const statusSnap = frames.find((f) => f.type === 'device_status');
    const relaySnap = frames.find((f) => f.type === 'relay_state');

    expect(statusSnap).toBeDefined();
    const parsedStatus = WsDeviceStatusFrameSchema.strict().parse(statusSnap);
    expect(parsedStatus.isOnline).toBe(true);
    expect(relaySnap).toBeDefined();
    const parsedRelay = WsRelayStateFrameSchema.strict().parse(relaySnap);
    expect(parsedRelay.relayState).toBe('OFF');

    ws.close();
  });
});
