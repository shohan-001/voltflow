import * as net from 'net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Aedes } from 'aedes';
import { FastifyInstance } from 'fastify';
import { DeviceSimulator } from '../scripts/simulator';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { VoltFlowMqttClient } from '../src/mqtt/client';
import { createMockSupabaseClient, MockSupabaseStore } from './mocks/mockSupabase';

describe('Relay Control and Audit Logging API', () => {
  let aedesBroker: any;
  let netServer: net.Server;
  let brokerPort: number;

  const TEST_DEVICE_ONLINE = 'aabbccddeeff';
  const TEST_DEVICE_OFFLINE = '112233445566';

  const ownerId = '11111111-1111-1111-1111-111111111111';
  const approvedMemberId = '22222222-2222-2222-2222-222222222222';
  const pendingMemberId = '33333333-3333-3333-3333-333333333333';
  const rejectedMemberId = '44444444-4444-4444-4444-444444444444';
  const nonMemberId = '55555555-5555-5555-5555-555555555555';

  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  let store: MockSupabaseStore;
  let app: FastifyInstance;
  let simulator: DeviceSimulator | null = null;
  let mqttClient: VoltFlowMqttClient;

  beforeAll(async () => {
    aedesBroker = await Aedes.createBroker();
    netServer = net.createServer(aedesBroker.handle);
    await new Promise<void>((resolve) => netServer.listen(0, '127.0.0.1', resolve));
    brokerPort = (netServer.address() as net.AddressInfo).port;
  });

  afterAll(async () => {
    if (simulator) {
      await simulator.stop();
    }
    if (app) {
      await app.close();
    }
    await new Promise<void>((resolve) => aedesBroker.close(() => resolve()));
    await new Promise<void>((resolve) => netServer.close(() => resolve()));
  });

  beforeEach(async () => {
    mockSupabase = createMockSupabaseClient();
    store = mockSupabase.store;

    // Users and profiles
    const users = [
      { id: ownerId, email: 'owner@example.com' },
      { id: approvedMemberId, email: 'member@example.com' },
      { id: pendingMemberId, email: 'pending@example.com' },
      { id: rejectedMemberId, email: 'rejected@example.com' },
      { id: nonMemberId, email: 'nonmember@example.com' },
    ];

    for (const u of users) {
      store.authUsers.set(`token_${u.id}`, u);
      store.profiles.set(u.id, { id: u.id, full_name: u.email.split('@')[0], is_admin: false });
    }

    // Devices in DB
    store.devices.set(TEST_DEVICE_ONLINE, {
      id: TEST_DEVICE_ONLINE,
      name: 'Living Room Meter',
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    });

    store.devices.set(TEST_DEVICE_OFFLINE, {
      id: TEST_DEVICE_OFFLINE,
      name: 'Offline Meter',
      online: false,
      relay_state: 'ON',
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    });

    // Memberships for TEST_DEVICE_ONLINE
    store.deviceMembers.set(TEST_DEVICE_ONLINE, [
      { device_id: TEST_DEVICE_ONLINE, user_id: ownerId, role: 'owner', status: 'approved' },
      { device_id: TEST_DEVICE_ONLINE, user_id: approvedMemberId, role: 'member', status: 'approved' },
      { device_id: TEST_DEVICE_ONLINE, user_id: pendingMemberId, role: 'member', status: 'pending' },
      { device_id: TEST_DEVICE_ONLINE, user_id: rejectedMemberId, role: 'member', status: 'rejected' },
    ]);

    // Memberships for TEST_DEVICE_OFFLINE
    store.deviceMembers.set(TEST_DEVICE_OFFLINE, [
      { device_id: TEST_DEVICE_OFFLINE, user_id: approvedMemberId, role: 'member', status: 'approved' },
    ]);

    const env: EnvConfig = {
      PORT: 4000,
      NODE_ENV: 'test',
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
      CLAIM_CODE_PEPPER: 'test_pepper_long_enough_32_characters_for_security',
      CORS_ORIGINS: 'http://localhost:5173',
      TRUST_PROXY_HOPS: 0,
      REQUIRE_EMAIL_CONFIRMATION: false,
      MQTT_ENABLED: true,
      MQTT_URL: `mqtt://127.0.0.1:${brokerPort}`,
      DB_FLUSH_INTERVAL_MS: 60000,
      ROLLUP_ENABLED: false,
      ROLLUP_INTERVAL_MS: 60000,
      corsOriginsList: ['http://localhost:5173'],
    };

    mqttClient = new VoltFlowMqttClient({
      url: `mqtt://127.0.0.1:${brokerPort}`,
      logger: undefined,
    });
    await mqttClient.connect();

    app = await buildApp({
      env,
      supabaseClient: mockSupabase.client,
      mqttClient,
    });
    await app.ready();
  });

  afterEach(async () => {
    if (simulator) {
      await simulator.stop();
      simulator = null;
    }
    if (app) {
      await app.close();
    }
  });

  it('approved member can toggle relay and receives {deviceId, relayState, status: "confirmed", latencyMs}', async () => {
    // Start simulator with responsive commands
    simulator = new DeviceSimulator({
      brokerUrl: `mqtt://127.0.0.1:${brokerPort}`,
      deviceIds: [TEST_DEVICE_ONLINE],
      relayDelayMs: 50,
      publishIntervalMs: 500,
    });
    await simulator.start();
    await new Promise((r) => setTimeout(r, 200));

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${approvedMemberId}` },
      payload: { relayState: 'OFF' },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.deviceId).toBe(TEST_DEVICE_ONLINE);
    expect(body.relayState).toBe('OFF');
    expect(body.status).toBe('confirmed');
    expect(typeof body.latencyMs).toBe('number');
    expect(body.latencyMs).toBeGreaterThanOrEqual(0);

    // Verify row recorded in mock database
    const commands = Array.from(store.relayCommands.values()).filter(
      (c) => c.device_id === TEST_DEVICE_ONLINE
    );
    expect(commands.length).toBe(1);
    expect(commands[0].status).toBe('confirmed');
    expect(commands[0].requested_by).toBe(approvedMemberId);
    expect(commands[0].target).toBe('OFF');
  });

  it('owner can toggle relay', async () => {
    simulator = new DeviceSimulator({
      brokerUrl: `mqtt://127.0.0.1:${brokerPort}`,
      deviceIds: [TEST_DEVICE_ONLINE],
      relayDelayMs: 50,
      publishIntervalMs: 500,
    });
    await simulator.start();
    await new Promise((r) => setTimeout(r, 200));

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${ownerId}` },
      payload: { relayState: 'OFF' },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.status).toBe('confirmed');
    expect(body.relayState).toBe('OFF');
  });

  it('pending member gets 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${pendingMemberId}` },
      payload: { relayState: 'OFF' },
    });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('rejected member gets 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${rejectedMemberId}` },
      payload: { relayState: 'OFF' },
    });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('non-member gets 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${nonMemberId}` },
      payload: { relayState: 'OFF' },
    });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('device offline returns 409 DEVICE_OFFLINE and no MQTT publish happens', async () => {
    let commandTopicPublished = false;
    aedesBroker.on('publish', (packet: any) => {
      if (packet.topic === `meters/${TEST_DEVICE_OFFLINE}/cmd/relay`) {
        commandTopicPublished = true;
      }
    });

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_OFFLINE}/relay`,
      headers: { authorization: `Bearer token_${approvedMemberId}` },
      payload: { relayState: 'OFF' },
    });

    expect(res.statusCode).toBe(409);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('DEVICE_OFFLINE');
    expect(commandTopicPublished).toBe(false);
  });

  it('simulator configured with --drop-commands returns 504 DEVICE_NO_CONFIRMATION after 4 seconds and updates row to timeout', async () => {
    simulator = new DeviceSimulator({
      brokerUrl: `mqtt://127.0.0.1:${brokerPort}`,
      deviceIds: [TEST_DEVICE_ONLINE],
      dropCommands: true, // Drops command
      publishIntervalMs: 500,
    });
    await simulator.start();
    await new Promise((r) => setTimeout(r, 200));

    const start = Date.now();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${approvedMemberId}` },
      payload: { relayState: 'OFF' },
    });
    const elapsed = Date.now() - start;

    expect(elapsed).toBeGreaterThanOrEqual(3900); // ~4000ms timeout
    expect(res.statusCode).toBe(504);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('DEVICE_NO_CONFIRMATION');

    // Row in DB must have transitioned to 'timeout'
    const commands = Array.from(store.relayCommands.values()).filter(
      (c) => c.device_id === TEST_DEVICE_ONLINE
    );
    expect(commands.length).toBe(1);
    expect(commands[0].status).toBe('timeout');
    expect(commands[0].resolved_at).toBeDefined();
  }, 10000);

  it('a second command for the same device sent while the first is in flight returns 409 COMMAND_IN_FLIGHT', async () => {
    simulator = new DeviceSimulator({
      brokerUrl: `mqtt://127.0.0.1:${brokerPort}`,
      deviceIds: [TEST_DEVICE_ONLINE],
      dropCommands: true,
      publishIntervalMs: 500,
    });
    await simulator.start();
    await new Promise((r) => setTimeout(r, 200));

    // Fire first command asynchronously
    const p1 = app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${approvedMemberId}` },
      payload: { relayState: 'OFF' },
    });

    // Short wait to ensure first command has acquired the lock
    await new Promise((r) => setTimeout(r, 100));

    // Fire second command concurrently
    const res2 = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${approvedMemberId}` },
      payload: { relayState: 'OFF' },
    });

    expect(res2.statusCode).toBe(409);
    const body2 = JSON.parse(res2.body);
    expect(body2.error.code).toBe('COMMAND_IN_FLIGHT');

    await p1; // wait for first command to finish timing out
  }, 10000);

  it('per-(user,device) limit triggers 429 on the 11th command within a minute', async () => {
    simulator = new DeviceSimulator({
      brokerUrl: `mqtt://127.0.0.1:${brokerPort}`,
      deviceIds: [TEST_DEVICE_ONLINE],
      relayDelayMs: 10,
      publishIntervalMs: 500,
    });
    await simulator.start();
    await new Promise((r) => setTimeout(r, 200));

    let lastStatus = 0;
    for (let i = 0; i < 11; i++) {
      const toggle = i % 2 === 0 ? 'OFF' : 'ON';
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
        headers: { authorization: `Bearer token_${approvedMemberId}` },
        payload: { relayState: toggle },
      });
      lastStatus = res.statusCode;
      if (res.statusCode === 429) {
        const body = JSON.parse(res.body);
        expect(body.error.code).toBe('TOO_MANY_REQUESTS');
        break;
      }
    }

    expect(lastStatus).toBe(429);
  });

  it('GET /api/v1/devices/:id/relay-commands returns the audit trail, newest first, with actor objects', async () => {
    store.profiles.set(ownerId, { id: ownerId, full_name: 'Nimal Perera', is_admin: false });
    store.profiles.set(approvedMemberId, { id: approvedMemberId, full_name: 'Sahan Silva', is_admin: false });

    // Seed audit rows directly in mock store
    const now = Date.now();
    store.relayCommands.set('cmd-1', {
      id: '11111111-1111-1111-1111-111111111111',
      device_id: TEST_DEVICE_ONLINE,
      requested_by: ownerId,
      target: 'ON',
      status: 'confirmed',
      created_at: new Date(now - 30000).toISOString(),
      resolved_at: new Date(now - 29800).toISOString(),
    });
    store.relayCommands.set('cmd-2', {
      id: '22222222-2222-2222-2222-222222222222',
      device_id: TEST_DEVICE_ONLINE,
      requested_by: approvedMemberId,
      target: 'OFF',
      status: 'confirmed',
      created_at: new Date(now - 10000).toISOString(),
      resolved_at: new Date(now - 9750).toISOString(),
    });

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay-commands`,
      headers: { authorization: `Bearer token_${approvedMemberId}` },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.commands).toBeInstanceOf(Array);
    expect(body.commands.length).toBe(2);
    // Newest first
    expect(body.commands[0].id).toBe('22222222-2222-2222-2222-222222222222');
    expect(body.commands[0].target).toBe('OFF');
    expect(body.commands[0].actor).toEqual({
      name: 'Sahan Silva',
      isYou: true,
      role: 'member',
    });
    expect(body.commands[1].id).toBe('11111111-1111-1111-1111-111111111111');
    expect(body.commands[1].target).toBe('ON');
    expect(body.commands[1].actor).toEqual({
      name: 'Nimal Perera',
      isYou: false,
      role: 'owner',
    });
  });

  it('GET /api/v1/devices/:id/relay-commands denies outsider, pending, and rejected callers with 403', async () => {
    for (const callerId of [nonMemberId, pendingMemberId, rejectedMemberId]) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay-commands`,
        headers: { authorization: `Bearer token_${callerId}` },
      });
      expect(res.statusCode).toBe(403);
      expect(JSON.parse(res.body).error.code).toBe('FORBIDDEN');
    }
  });

  it('GET /api/v1/devices/:id/relay-commands hides emails and user IDs, falls back to "Member", and batches profile lookups into ONE query', async () => {
    const secondMemberId = '66666666-6666-6666-6666-666666666666';
    const namelessMemberId = '77777777-7777-7777-7777-777777777777';

    store.authUsers.set(`token_${secondMemberId}`, { id: secondMemberId, email: 'second@example.com' });
    store.authUsers.set(`token_${namelessMemberId}`, { id: namelessMemberId, email: 'nameless@example.com' });
    store.profiles.set(ownerId, { id: ownerId, full_name: 'Owner Name', is_admin: false });
    store.profiles.set(approvedMemberId, { id: approvedMemberId, full_name: 'Plain Member', is_admin: false });
    store.profiles.set(secondMemberId, { id: secondMemberId, full_name: 'Second Member', is_admin: false });
    store.profiles.set(namelessMemberId, { id: namelessMemberId, full_name: '   ', is_admin: false });

    store.deviceMembers.get(TEST_DEVICE_ONLINE)!.push(
      { device_id: TEST_DEVICE_ONLINE, user_id: secondMemberId, role: 'member', status: 'approved' },
      { device_id: TEST_DEVICE_ONLINE, user_id: namelessMemberId, role: 'member', status: 'approved' }
    );

    const now = Date.now();
    const seeded = [
      { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', actor: ownerId, offset: 50000 },
      { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', actor: secondMemberId, offset: 40000 },
      { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', actor: ownerId, offset: 30000 },
      { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', actor: namelessMemberId, offset: 20000 },
      { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', actor: approvedMemberId, offset: 10000 },
    ];
    for (const item of seeded) {
      store.relayCommands.set(item.id, {
        id: item.id,
        device_id: TEST_DEVICE_ONLINE,
        requested_by: item.actor,
        target: 'ON',
        status: 'confirmed',
        created_at: new Date(now - item.offset).toISOString(),
        resolved_at: new Date(now - item.offset + 200).toISOString(),
      });
    }

    (mockSupabase.client.from as any).mockClear();
    (mockSupabase.client.auth.admin.getUserById as any).mockClear();

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay-commands`,
      headers: { authorization: `Bearer token_${approvedMemberId}` },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.commands).toHaveLength(5);

    // Verify names, fallback, roles, and isYou
    expect(body.commands[0].actor).toEqual({ name: 'Plain Member', isYou: true, role: 'member' });
    expect(body.commands[1].actor).toEqual({ name: 'Member', isYou: false, role: 'member' });
    expect(body.commands[2].actor).toEqual({ name: 'Owner Name', isYou: false, role: 'owner' });
    expect(body.commands[3].actor).toEqual({ name: 'Second Member', isYou: false, role: 'member' });
    expect(body.commands[4].actor).toEqual({ name: 'Owner Name', isYou: false, role: 'owner' });

    // Never expose raw user IDs or email addresses to plain members
    for (const cmd of body.commands) {
      expect(cmd).not.toHaveProperty('requestedBy');
      expect(cmd).not.toHaveProperty('userId');
      expect(cmd).not.toHaveProperty('email');
      expect(cmd.actor).not.toHaveProperty('userId');
      expect(cmd.actor).not.toHaveProperty('email');
    }
    for (const secret of [
      ownerId,
      approvedMemberId,
      secondMemberId,
      namelessMemberId,
      'owner@example.com',
      'member@example.com',
      'second@example.com',
      'nameless@example.com',
    ]) {
      expect(res.body).not.toContain(secret);
    }
    expect(mockSupabase.client.auth.admin.getUserById).not.toHaveBeenCalled();

    // Exactly ONE batched query against profiles for actor names across all 5 commands / 4 distinct actors
    // (plus the single authenticate middleware lookup for the caller's profile -> 2 total, never N+1)
    const fromMock = mockSupabase.client.from as any;
    const profileBuilders = fromMock.mock.calls
      .map((call: any[], idx: number) => ({ table: call[0], builder: fromMock.mock.results[idx]?.value }))
      .filter((entry: any) => entry.table === 'profiles');
    const batchedNameQueries = profileBuilders.filter(
      (entry: any) => entry.builder?.in?.mock?.calls?.length > 0
    );
    expect(batchedNameQueries).toHaveLength(1);
    const queriedIds = batchedNameQueries[0].builder.in.mock.calls[0][1];
    expect(new Set(queriedIds)).toEqual(
      new Set([ownerId, approvedMemberId, secondMemberId, namelessMemberId])
    );
    expect(profileBuilders).toHaveLength(2); // 1 auth middleware lookup + 1 batched actor-name lookup
  });

  it('two requests fired with Promise.all against delayed insert: exactly one proceeds and other gets 409', async () => {
    simulator = new DeviceSimulator({
      brokerUrl: `mqtt://127.0.0.1:${brokerPort}`,
      deviceIds: [TEST_DEVICE_ONLINE],
      relayDelayMs: 20,
      publishIntervalMs: 500,
    });
    await simulator.start();
    await new Promise((r) => setTimeout(r, 200));

    // Delay relay_commands table operations by 150ms
    store.tableDelays = new Map([['relay_commands', 150]]);

    const [r1, r2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
        headers: { authorization: `Bearer token_${ownerId}` },
        payload: { relayState: 'OFF' },
      }),
      app.inject({
        method: 'POST',
        url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
        headers: { authorization: `Bearer token_${approvedMemberId}` },
        payload: { relayState: 'OFF' },
      }),
    ]);

    store.tableDelays.clear();

    const statuses = [r1.statusCode, r2.statusCode].sort();
    expect(statuses).toEqual([200, 409]);

    const errorRes = r1.statusCode === 409 ? r1 : r2;
    const body = JSON.parse(errorRes.body);
    expect(body.error.code).toBe('COMMAND_IN_FLIGHT');
  });

  it('insert failure results in 500 AUDIT_UNAVAILABLE and NO publish observed on the broker', async () => {
    // Mark device online in ingestion state so it passes the online check
    const ingest: any = (app as any).telemetryIngest;
    await ingest.handleMessage(`meters/${TEST_DEVICE_ONLINE}/status`, 'online');

    let publishedPackets: any[] = [];
    const onPublish = (packet: any) => {
      if (packet.topic === `meters/${TEST_DEVICE_ONLINE}/cmd/relay`) {
        publishedPackets.push(packet);
      }
    };
    aedesBroker.on('publish', onPublish);

    store.tableErrors.set('relay_commands', { message: 'DB connection broken' });

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${ownerId}` },
      payload: { relayState: 'OFF' },
    });

    aedesBroker.removeListener('publish', onPublish);
    store.tableErrors.delete('relay_commands');

    expect(res.statusCode).toBe(500);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('AUDIT_UNAVAILABLE');
    expect(publishedPackets.length).toBe(0);
  });

  it('lock is released after a thrown error so the next command works', async () => {
    simulator = new DeviceSimulator({
      brokerUrl: `mqtt://127.0.0.1:${brokerPort}`,
      deviceIds: [TEST_DEVICE_ONLINE],
      relayDelayMs: 20,
      publishIntervalMs: 500,
    });
    await simulator.start();
    await new Promise((r) => setTimeout(r, 200));

    // Force failure on first call
    store.tableErrors.set('relay_commands', { message: 'Transient DB failure' });

    const res1 = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${ownerId}` },
      payload: { relayState: 'OFF' },
    });
    expect(res1.statusCode).toBe(500);

    // Clear error
    store.tableErrors.delete('relay_commands');

    // Next command should NOT be locked with 409
    const res2 = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${ownerId}` },
      payload: { relayState: 'OFF' },
    });
    expect(res2.statusCode).toBe(200);
    const body2 = JSON.parse(res2.body);
    expect(body2.status).toBe('confirmed');
  });

  it('failed MQTT publish records status failed in relay_commands and returns 502', async () => {
    // Ensure device is online
    const ingest: any = (app as any).telemetryIngest;
    await ingest.handleMessage(`meters/${TEST_DEVICE_ONLINE}/status`, 'online');

    // Force publish failure on mqttClient
    vi.spyOn((app as any).mqttClient, 'publish').mockImplementationOnce(() => {
      throw new Error('MQTT connection dropped during publish');
    });

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${ownerId}` },
      payload: { relayState: 'OFF' },
    });

    expect(res.statusCode).toBe(502);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('BAD_GATEWAY');

    // Audit row must have status 'failed'
    const commands = Array.from(store.relayCommands.values()).filter(
      (c) => c.device_id === TEST_DEVICE_ONLINE
    );
    const lastCmd = commands[commands.length - 1];
    expect(lastCmd).toBeDefined();
    expect(lastCmd.status).toBe('failed');
    expect(lastCmd.resolved_at).toBeDefined();
  });

  it('firmware downlink acceptance: commands published with QoS 1, retain false, and simulator ignores payloads other than ON/OFF', async () => {
    let capturedPacket: any = null;
    const onPublish = (packet: any) => {
      if (packet.topic === `meters/${TEST_DEVICE_ONLINE}/cmd/relay`) {
        capturedPacket = packet;
      }
    };
    aedesBroker.on('publish', onPublish);

    simulator = new DeviceSimulator({
      brokerUrl: `mqtt://127.0.0.1:${brokerPort}`,
      deviceIds: [TEST_DEVICE_ONLINE],
      relayDelayMs: 20,
      publishIntervalMs: 500,
    });
    await simulator.start();
    await new Promise((r) => setTimeout(r, 200));

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${TEST_DEVICE_ONLINE}/relay`,
      headers: { authorization: `Bearer token_${ownerId}` },
      payload: { relayState: 'OFF' },
    });

    aedesBroker.removeListener('publish', onPublish);

    expect(res.statusCode).toBe(200);
    expect(capturedPacket).toBeDefined();
    expect(capturedPacket.qos).toBe(1);
    expect(capturedPacket.retain).toBe(false);
    expect(capturedPacket.payload.toString('utf8')).toBe('OFF');

    // Also verify simulator clean session & command validation behavior:
    // Simulator ignores invalid commands such as "TOGGLE", "REBOOT", "{}"
    const stateBefore = simulator.getDeviceState(TEST_DEVICE_ONLINE)?.relayState;
    await mqttClient.publish(`meters/${TEST_DEVICE_ONLINE}/cmd/relay`, 'TOGGLE', { qos: 1 });
    await new Promise((r) => setTimeout(r, 100));
    expect(simulator.getDeviceState(TEST_DEVICE_ONLINE)?.relayState).toBe(stateBefore);
  });
});
