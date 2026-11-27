import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { TelemetryIngestService } from '../src/ingest/telemetryIngest';
import { createMockSupabaseClient, MockSupabaseStore } from './mocks/mockSupabase';

describe('Authenticated WebSocket Live Feed (/api/v1/ws)', () => {
  const TEST_DEVICE_A = '112233445566';
  const TEST_DEVICE_B = '778899aabbcc';
  const FORBIDDEN_DEVICE = 'eeddccbbaa99';

  const ownerId = '11111111-1111-1111-1111-111111111111';
  const approvedMemberId = '22222222-2222-2222-2222-222222222222';
  const nonMemberId = '33333333-3333-3333-3333-333333333333';

  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  let store: MockSupabaseStore;
  let app: FastifyInstance;
  let serverPort: number;
  let wsUrl: string;

  const makeJwt = (userId: string, email: string, expSec?: number) => {
    const exp = expSec ?? Math.floor(Date.now() / 1000) + 3600;
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: userId, email, exp, role: 'authenticated' })
    ).toString('base64url');
    const token = `${header}.${payload}.mockSignature`;
    store.authUsers.set(token, { id: userId, email });
    return token;
  };

  beforeEach(async () => {
    mockSupabase = createMockSupabaseClient();
    store = mockSupabase.store;

    store.profiles.set(ownerId, { id: ownerId, full_name: 'Owner', is_admin: false });
    store.profiles.set(approvedMemberId, { id: approvedMemberId, full_name: 'Member', is_admin: false });
    store.profiles.set(nonMemberId, { id: nonMemberId, full_name: 'NonMember', is_admin: false });

    // Devices
    store.devices.set(TEST_DEVICE_A, {
      id: TEST_DEVICE_A,
      name: 'Meter A',
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    });
    store.devices.set(TEST_DEVICE_B, {
      id: TEST_DEVICE_B,
      name: 'Meter B',
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    });
    store.devices.set(FORBIDDEN_DEVICE, {
      id: FORBIDDEN_DEVICE,
      name: 'Secret Meter',
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    });

    // Memberships
    store.deviceMembers.set(TEST_DEVICE_A, [
      { device_id: TEST_DEVICE_A, user_id: ownerId, role: 'owner', status: 'approved' },
      { device_id: TEST_DEVICE_A, user_id: approvedMemberId, role: 'member', status: 'approved' },
    ]);
    store.deviceMembers.set(TEST_DEVICE_B, [
      { device_id: TEST_DEVICE_B, user_id: approvedMemberId, role: 'member', status: 'approved' },
    ]);
    store.deviceMembers.set(FORBIDDEN_DEVICE, [
      { device_id: FORBIDDEN_DEVICE, user_id: ownerId, role: 'owner', status: 'approved' },
    ]);

    const env: EnvConfig = {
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

    app = await buildApp({
      env,
      supabaseClient: mockSupabase.client,
    });

    await app.listen({ port: 0, host: '127.0.0.1' });
    const addr = app.server.address() as any;
    serverPort = addr.port;
    wsUrl = `ws://127.0.0.1:${serverPort}/api/v1/ws`;
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  it('connect and send no auth within 5 seconds -> closed with code 4401', async () => {
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });

    const closePromise = new Promise<{ code: number; reason: string }>((resolve) => {
      ws.on('close', (code, reason) => {
        resolve({ code, reason: reason.toString() });
      });
    });

    const res = await closePromise;
    expect(res.code).toBe(4401);
  }, 7000);

  it('send {type:"auth", token:"bad"} -> closed with code 4401', async () => {
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });

    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token: 'invalid_malformed_token' }));

    const closePromise = new Promise<{ code: number; reason: string }>((resolve) => {
      ws.on('close', (code, reason) => {
        resolve({ code, reason: reason.toString() });
      });
    });

    const res = await closePromise;
    expect(res.code).toBe(4401);
  });

  it('upstream auth failure (5xx or timeout) -> closed with code 1011 and AUTH_UNAVAILABLE error frame', async () => {
    const validFutureExpToken = makeJwt('unknown-user', 'user@example.com', Math.floor(Date.now() / 1000) + 3600);
    const origGetUser = mockSupabase.client.auth.getUser;
    mockSupabase.client.auth.getUser = vi.fn().mockResolvedValue({
      data: { user: null },
      error: { message: 'Supabase gateway 502 Bad Gateway', status: 502 },
    });

    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    await new Promise((r) => ws.on('open', r));

    let receivedMsg: any = null;
    ws.on('message', (data) => {
      try {
        receivedMsg = JSON.parse(data.toString());
      } catch {}
    });

    const closePromise = new Promise<{ code: number; reason: string }>((resolve) => {
      ws.on('close', (code, reason) => resolve({ code, reason: reason.toString() }));
    });

    ws.send(JSON.stringify({ type: 'auth', token: validFutureExpToken }));

    const res = await closePromise;
    mockSupabase.client.auth.getUser = origGetUser;

    expect(res.code).toBe(1011);
    expect(receivedMsg).toMatchObject({
      type: 'error',
      code: 'AUTH_UNAVAILABLE',
    });
  });

  it('send expired token -> closed with code 4401', async () => {
    const expiredToken = makeJwt(approvedMemberId, 'member@example.com', Math.floor(Date.now() / 1000) - 100);
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });

    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token: expiredToken }));

    const closePromise = new Promise<{ code: number }>((resolve) => {
      ws.on('close', (code) => resolve({ code }));
    });

    const res = await closePromise;
    expect(res.code).toBe(4401);
  });

  it('authenticate successfully, subscribe to a device the user is NOT an approved member of -> receives {type:"error", code:"FORBIDDEN", deviceId} without revealing device info', async () => {
    const token = makeJwt(nonMemberId, 'nonmember@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });

    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token }));

    // Wait for auth_ack
    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    // Attempt to subscribe to forbidden device
    ws.send(JSON.stringify({ type: 'subscribe', deviceId: FORBIDDEN_DEVICE }));

    const errorMsg = await new Promise<any>((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'error') resolve(msg);
      });
    });

    expect(errorMsg.type).toBe('error');
    expect(errorMsg.code).toBe('FORBIDDEN');
    expect(errorMsg.deviceId).toBe(FORBIDDEN_DEVICE);
    // Does not leak device name, location, or online status
    expect(errorMsg.name).toBeUndefined();
    expect(errorMsg.online).toBeUndefined();

    ws.close();
  });

  it('approved member subscribes -> receives 1 Hz telemetry frames matching the Wire -> camelCase conversion', async () => {
    const token = makeJwt(approvedMemberId, 'member@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });

    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token }));

    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));

    // Ingest telemetry reading via telemetryIngest service
    const ingest: TelemetryIngestService = (app as any).telemetryIngest;
    const wireTelemetry = {
      device_id: TEST_DEVICE_A,
      ts: Math.floor(Date.now() / 1000),
      seq: 42,
      voltage: 231.5,
      current: 4.82,
      frequency: 50.01,
      active_power: 1115.83,
      reactive_power: 12.4,
      apparent_power: 1115.9,
      power_factor: 0.999,
      active_energy: 12.3456,
      reactive_energy: 1.2345,
      relay: 'ON',
      rssi: -60,
    };

    const telemetryPromise = new Promise<any>((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'telemetry') resolve(msg);
      });
    });

    await ingest.handleMessage(
      `meters/${TEST_DEVICE_A}/telemetry`,
      Buffer.from(JSON.stringify(wireTelemetry))
    );

    const received = await telemetryPromise;
    expect(received.type).toBe('telemetry');
    expect(received.deviceId).toBe(TEST_DEVICE_A);
    expect(received.serverTime).toBeDefined();
    expect(received.telemetry.vRms).toBe(231.5);
    expect(received.telemetry.iRms).toBe(4.82);
    expect(received.telemetry.activePowerW).toBe(1115.83);
    expect(received.telemetry.powerFactor).toBe(0.999);
    expect(received.telemetry.activeEnergyKwh).toBe(12.3456);

    ws.close();
  });

  it('while subscribed, remove the member via the devices route -> the user active subscription is revoked immediately', async () => {
    const token = makeJwt(approvedMemberId, 'member@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });

    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token }));

    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));
    await new Promise((r) => setTimeout(r, 50));

    const revocationPromise = new Promise<any>((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'error' && msg.code === 'FORBIDDEN') {
          resolve(msg);
        }
      });
    });

    // Owner removes member via REST API DELETE /api/v1/devices/:id/members/:userId
    const removeRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/devices/${TEST_DEVICE_A}/members/${approvedMemberId}`,
      headers: { authorization: `Bearer ${makeJwt(ownerId, 'owner@example.com')}` },
    });

    expect(removeRes.statusCode).toBe(200);

    const revMsg = await revocationPromise;
    expect(revMsg.type).toBe('error');
    expect(revMsg.code).toBe('FORBIDDEN');
    expect(revMsg.deviceId).toBe(TEST_DEVICE_A);

    ws.close();
  });

  it('advance simulated time past token exp -> connection closes with 4401 unless refreshed', async () => {
    // Token expires in 1 second
    const shortToken = makeJwt(approvedMemberId, 'member@example.com', Math.floor(Date.now() / 1000) + 1);
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });

    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token: shortToken }));

    const closePromise = new Promise<{ code: number }>((resolve) => {
      ws.on('close', (code) => resolve({ code }));
    });

    const res = await closePromise;
    expect(res.code).toBe(4401);
  }, 4000);

  it('6th connection for the same user is refused with 4429', async () => {
    const token = makeJwt(approvedMemberId, 'member@example.com');
    const sockets: WebSocket[] = [];

    // Open 5 concurrent connections
    for (let i = 0; i < 5; i++) {
      const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
      await new Promise((r) => ws.on('open', r));
      ws.send(JSON.stringify({ type: 'auth', token }));
      await new Promise((resolve) => {
        ws.on('message', (data) => {
          const msg = JSON.parse(data.toString());
          if (msg.type === 'auth_ack') resolve(true);
        });
      });
      sockets.push(ws);
    }

    // 6th connection attempts to authenticate
    const ws6 = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    await new Promise((r) => ws6.on('open', r));
    ws6.send(JSON.stringify({ type: 'auth', token }));

    const closePromise = new Promise<{ code: number }>((resolve) => {
      ws6.on('close', (code) => resolve({ code }));
    });

    const res6 = await closePromise;
    expect(res6.code).toBe(4429);

    for (const s of sockets) {
      s.close();
    }
  });

  it('subscribing to a 6th device on the same connection is refused', async () => {
    const token = makeJwt(ownerId, 'owner@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });

    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token }));

    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    // Seed 6 devices where owner is approved
    for (let i = 1; i <= 6; i++) {
      const devId = `00000000000${i}`;
      store.devices.set(devId, { id: devId, name: `Meter ${i}`, online: true });
      store.deviceMembers.set(devId, [
        { device_id: devId, user_id: ownerId, role: 'owner', status: 'approved' },
      ]);
    }

    // Subscribe to first 5 devices
    for (let i = 1; i <= 5; i++) {
      ws.send(JSON.stringify({ type: 'subscribe', deviceId: `00000000000${i}` }));
    }
    await new Promise((r) => setTimeout(r, 50));

    // Subscribe to 6th device
    ws.send(JSON.stringify({ type: 'subscribe', deviceId: '000000000006' }));

    const err = await new Promise<any>((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'error' && msg.code === 'SUBSCRIPTION_LIMIT_EXCEEDED') {
          resolve(msg);
        }
      });
    });

    expect(err.code).toBe('SUBSCRIPTION_LIMIT_EXCEEDED');
    ws.close();
  });

  it('disallowed Origin on HTTP upgrade returns 403', async () => {
    const ws = new WebSocket(wsUrl, {
      headers: { origin: 'http://malicious-attacker.com' },
    });

    const errorPromise = new Promise<number>((resolve) => {
      ws.on('unexpected-response', (_req, res) => {
        resolve(res.statusCode);
      });
      ws.on('error', () => {});
    });

    const status = await errorPromise;
    expect(status).toBe(403);
  });

  it('oversized frame (> 4 KB) closes connection with 1009', async () => {
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    await new Promise((r) => ws.on('open', r));

    // Send frame larger than 4096 bytes
    const hugePayload = 'A'.repeat(5000);
    ws.send(hugePayload);

    const closePromise = new Promise<{ code: number }>((resolve) => {
      ws.on('close', (code) => resolve({ code }));
    });

    const res = await closePromise;
    expect(res.code).toBe(1009); // 1009 Message Too Big
  });

  it("refresh with another user's token closes 4401 and leaves no stale entries", async () => {
    const tokenA = makeJwt(ownerId, 'owner@example.com');
    const tokenB = makeJwt(approvedMemberId, 'member@example.com');

    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token: tokenA }));

    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    const gateway: any = (app as any).wsGateway;
    expect(gateway.getUserClientsCount(ownerId)).toBe(1);

    // Refresh with User B token (user mismatch)
    ws.send(JSON.stringify({ type: 'auth', token: tokenB }));

    const closeRes = await new Promise<{ code: number }>((resolve) => {
      ws.on('close', (code) => resolve({ code }));
    });

    expect(closeRes.code).toBe(4401);
    // Leaves no stale entries in userClients
    expect(gateway.getUserClientsCount(ownerId)).toBe(0);
    expect(gateway.getUserClientsCount(approvedMemberId)).toBe(0);
  });

  it('token without numeric exp claim is refused with 4401', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: approvedMemberId, email: 'member@example.com', role: 'authenticated' })
    ).toString('base64url');
    const tokenNoExp = `${header}.${payload}.mockSig`;
    store.authUsers.set(tokenNoExp, { id: approvedMemberId, email: 'member@example.com' });

    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token: tokenNoExp }));

    const closeRes = await new Promise<{ code: number }>((resolve) => {
      ws.on('close', (code) => resolve({ code }));
    });

    expect(closeRes.code).toBe(4401);
  });

  it('burst test: 12 subscribe frames in one burst for 12 approved devices -> ends with exactly 5 subscribed', async () => {
    const token = makeJwt(approvedMemberId, 'member@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token }));

    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    // Seed 12 devices approved for approvedMemberId
    const burstDevices: string[] = [];
    for (let i = 1; i <= 12; i++) {
      const devId = `bb00000000${i.toString(16).padStart(2, '0')}`;
      burstDevices.push(devId);
      store.devices.set(devId, { id: devId, name: `Burst Meter ${i}`, online: true });
      store.deviceMembers.set(devId, [
        { device_id: devId, user_id: approvedMemberId, role: 'member', status: 'approved' },
      ]);
    }

    let acks = 0;
    let limitErrors = 0;
    const totalResponsesPromise = new Promise<void>((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'subscription_ack') {
          acks++;
        } else if (msg.type === 'error' && msg.code === 'SUBSCRIPTION_LIMIT_EXCEEDED') {
          limitErrors++;
        }
        if (acks + limitErrors === 12) {
          resolve();
        }
      });
    });

    // Send all 12 in one synchronous burst
    for (const devId of burstDevices) {
      ws.send(JSON.stringify({ type: 'subscribe', deviceId: devId }));
    }

    await totalResponsesPromise;
    expect(acks).toBe(5);
    expect(limitErrors).toBe(7);

    ws.close();
  });

  it('per-IP cap refuses the 21st socket and prunes counters on close', async () => {
    const sockets: WebSocket[] = [];

    // Connect 20 sockets from 127.0.0.1
    for (let i = 0; i < 20; i++) {
      const s = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
      await new Promise((r) => s.on('open', r));
      sockets.push(s);
    }

    // 21st socket from same IP
    const s21 = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    const closeRes = await new Promise<{ code: number }>((resolve) => {
      s21.on('close', (code) => resolve({ code }));
    });

    expect(closeRes.code).toBe(4429);

    for (const s of sockets) {
      s.close();
    }
    await new Promise((r) => setTimeout(r, 50));
    const gateway: any = (app as any).wsGateway;
    expect(gateway.getIpConnectionCount('127.0.0.1')).toBe(0);
  });

  it('unauth global cap refuses extra connection with code 1013 before reading anything', async () => {
    const customApp = await buildApp({
      env: {
        PORT: 0,
        NODE_ENV: 'test',
        SUPABASE_URL: 'https://mock.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
        CLAIM_CODE_PEPPER: 'test_pepper_long_enough_32_characters_for_security',
        CORS_ORIGINS: 'http://localhost:5173',
        TRUST_PROXY_HOPS: 0,
        WS_MAX_UNAUTH: 3,
        WS_MAX_PER_IP: 20,
        corsOriginsList: ['http://localhost:5173'],
      },
      supabaseClient: mockSupabase.client,
    });
    await customApp.listen({ port: 0, host: '127.0.0.1' });
    const customPort = (customApp.server.address() as any).port;
    const customWsUrl = `ws://127.0.0.1:${customPort}/api/v1/ws`;

    const sockets: WebSocket[] = [];
    for (let i = 0; i < 3; i++) {
      const s = new WebSocket(customWsUrl, { headers: { origin: 'http://localhost:5173' } });
      await new Promise((r) => s.on('open', r));
      sockets.push(s);
    }

    // 4th unauthenticated socket
    const s4 = new WebSocket(customWsUrl, { headers: { origin: 'http://localhost:5173' } });
    const closeRes = await new Promise<{ code: number }>((resolve) => {
      s4.on('close', (code) => resolve({ code }));
    });

    expect(closeRes.code).toBe(1013);

    for (const s of sockets) s.close();
    await customApp.close();
  });

  it('the 4th auth frame closes connection with 4429', async () => {
    const token = makeJwt(approvedMemberId, 'member@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    await new Promise((r) => ws.on('open', r));

    // 1st auth frame (initial auth)
    ws.send(JSON.stringify({ type: 'auth', token }));
    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    // 2nd auth frame
    ws.send(JSON.stringify({ type: 'auth', token }));
    await new Promise((r) => setTimeout(r, 20));

    // 3rd auth frame
    ws.send(JSON.stringify({ type: 'auth', token }));
    await new Promise((r) => setTimeout(r, 20));

    // 4th auth frame
    ws.send(JSON.stringify({ type: 'auth', token }));

    const closeRes = await new Promise<{ code: number }>((resolve) => {
      ws.on('close', (code) => resolve({ code }));
    });

    expect(closeRes.code).toBe(4429);
  });

  it("failed-auth limiter blocks that IP's next upgrade with 429", async () => {
    // Fail auth 10 times from 127.0.0.1
    for (let i = 1; i <= 10; i++) {
      const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
      await new Promise((r) => ws.on('open', r));
      ws.send(JSON.stringify({ type: 'auth', token: 'invalid_token' }));
      await new Promise((resolve) => {
        ws.on('close', resolve);
      });
    }

    const gateway: any = (app as any).wsGateway;
    expect(gateway.isIpBlocked('127.0.0.1')).toBe(true);

    // Next HTTP upgrade request from that IP is rejected with HTTP 429
    const wsBlocked = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    const statusPromise = new Promise<number>((resolve) => {
      wsBlocked.on('unexpected-response', (_req, res) => {
        resolve(res.statusCode);
      });
      wsBlocked.on('error', () => {});
    });

    const status = await statusPromise;
    expect(status).toBe(429);
  });

  it('subscribe rate limit returns RATE_LIMITED and connection stays open', async () => {
    const token = makeJwt(approvedMemberId, 'member@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token }));

    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    // Send 30 subscribe attempts in 2 batches of 15 (spaced by 1050ms so per-connection 20 msg/s flood guard does not trip)
    for (let i = 1; i <= 15; i++) {
      ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));
    }
    await new Promise((r) => setTimeout(r, 1050));
    for (let i = 16; i <= 30; i++) {
      ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));
    }
    await new Promise((r) => setTimeout(r, 100));

    // 31st subscribe attempt triggers per-user 30/min limit
    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));

    const rateLimitedMsg = await new Promise<any>((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'error' && msg.code === 'RATE_LIMITED') {
          resolve(msg);
        }
      });
    });

    expect(rateLimitedMsg.code).toBe('RATE_LIMITED');

    // Connection STAYS OPEN: ping still receives pong
    ws.send(JSON.stringify({ type: 'ping' }));
    const pongMsg = await new Promise<any>((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'pong') resolve(msg);
      });
    });
    expect(pongMsg.type).toBe('pong');

    ws.close();
  });

  it('a user who subscribes before approval is accepted on retry right after the owner approves (no 30 s wait)', async () => {
    const applicantId = '44444444-4444-4444-4444-444444444444';
    store.profiles.set(applicantId, { id: applicantId, full_name: 'Applicant', is_admin: false });
    store.deviceMembers.set(TEST_DEVICE_A, [
      { device_id: TEST_DEVICE_A, user_id: ownerId, role: 'owner', status: 'approved' },
      { device_id: TEST_DEVICE_A, user_id: applicantId, role: 'member', status: 'pending' },
    ]);

    const applicantToken = makeJwt(applicantId, 'applicant@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token: applicantToken }));

    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    // 1. Subscribe while still pending -> FORBIDDEN
    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));
    const err1 = await new Promise<any>((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'error' && msg.code === 'FORBIDDEN') resolve(msg);
      });
    });
    expect(err1.code).toBe('FORBIDDEN');

    // 2. Owner approves applicant via REST route (triggers invalidateMembership)
    store.rpcResponses.set('approve_member', 'APPROVED');
    // Also update mock store deviceMembers row to approved
    store.deviceMembers.set(TEST_DEVICE_A, [
      { device_id: TEST_DEVICE_A, user_id: ownerId, role: 'owner', status: 'approved' },
      { device_id: TEST_DEVICE_A, user_id: applicantId, role: 'member', status: 'approved' },
    ]);

    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_A}/members/${applicantId}/approve`,
      headers: { authorization: `Bearer ${makeJwt(ownerId, 'owner@example.com')}` },
    });
    expect(approveRes.statusCode).toBe(200);

    // 3. User retries subscribe immediately without waiting 30s
    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));
    const ack = await new Promise<any>((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'subscription_ack') resolve(msg);
      });
    });
    expect(ack.type).toBe('subscription_ack');
    expect(ack.deviceId).toBe(TEST_DEVICE_A);

    ws.close();
  });

  it('negative cache expires in 5 s', async () => {
    const pendingUserId = '55555555-5555-5555-5555-555555555555';
    store.profiles.set(pendingUserId, { id: pendingUserId, full_name: 'PendingUser', is_admin: false });
    store.deviceMembers.set(TEST_DEVICE_A, [
      { device_id: TEST_DEVICE_A, user_id: ownerId, role: 'owner', status: 'approved' },
      { device_id: TEST_DEVICE_A, user_id: pendingUserId, role: 'member', status: 'pending' },
    ]);

    const token = makeJwt(pendingUserId, 'pending@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token }));

    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    // 1. Subscribe -> returns FORBIDDEN (cached as negative for 5s)
    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));
    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'error' && msg.code === 'FORBIDDEN') resolve(true);
      });
    });

    // 2. Directly update store without invalidating cache
    store.deviceMembers.set(TEST_DEVICE_A, [
      { device_id: TEST_DEVICE_A, user_id: ownerId, role: 'owner', status: 'approved' },
      { device_id: TEST_DEVICE_A, user_id: pendingUserId, role: 'member', status: 'approved' },
    ]);

    // Retry after 100ms -> still FORBIDDEN (negative cache hit)
    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));
    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'error' && msg.code === 'FORBIDDEN') resolve(true);
      });
    });

    // 3. Wait 5100ms for 5s negative cache TTL to expire
    await new Promise((r) => setTimeout(r, 5100));

    // Retry subscribe -> accepted with subscription_ack
    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));
    const ack = await new Promise<any>((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'subscription_ack') resolve(msg);
      });
    });
    expect(ack.type).toBe('subscription_ack');

    ws.close();
  }, 10000);

  it('global @fastify/rate-limit applies to upgrade route', async () => {
    // Make 120 requests to /api/v1/ws (upgrade request path)
    for (let i = 0; i < 120; i++) {
      await app.inject({
        method: 'GET',
        url: '/api/v1/ws',
        headers: { origin: 'http://localhost:5173' },
      });
    }

    // 121st request should be blocked by global rate limiter (120 req / min)
    const blockedRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ws',
      headers: { origin: 'http://localhost:5173' },
    });

    expect(blockedRes.statusCode).toBe(429);
    const body = JSON.parse(blockedRes.body);
    expect(body.error.code).toBe('TOO_MANY_REQUESTS');
  });

  it('broadcasts device_status frames with contract field isOnline on offline/online transitions', async () => {
    const token = makeJwt(approvedMemberId, 'member@example.com');
    const ws = new WebSocket(wsUrl, { headers: { origin: 'http://localhost:5173' } });

    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'auth', token }));

    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ack') resolve(true);
      });
    });

    ws.send(JSON.stringify({ type: 'subscribe', deviceId: TEST_DEVICE_A }));
    await new Promise((resolve) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'subscription_ack') resolve(true);
      });
    });

    const ingest: TelemetryIngestService = (app as any).telemetryIngest;
    const statusFrames: any[] = [];
    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'device_status') statusFrames.push(msg);
    });

    await ingest.handleMessage(`meters/${TEST_DEVICE_A}/status`, Buffer.from('offline'));
    await new Promise((r) => setTimeout(r, 30));
    await ingest.handleMessage(`meters/${TEST_DEVICE_A}/status`, Buffer.from('online'));
    await new Promise((r) => setTimeout(r, 30));

    expect(statusFrames.length).toBeGreaterThanOrEqual(2);
    expect(statusFrames[0]).toMatchObject({
      type: 'device_status',
      deviceId: TEST_DEVICE_A,
      isOnline: false,
      online: false,
    });
    expect(statusFrames[1]).toMatchObject({
      type: 'device_status',
      deviceId: TEST_DEVICE_A,
      isOnline: true,
      online: true,
    });
    expect(statusFrames[1].timestamp).toBeDefined();

    ws.close();
  });
});
