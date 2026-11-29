import crypto from 'node:crypto';
import net from 'node:net';
import { Aedes } from 'aedes';
import WebSocket from 'ws';
import { DeviceSimulator } from './simulator';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { VoltFlowWsClient, WsConnectionStatus } from '../../web/src/lib/wsClient';

const DEVICE_ID = 'e83dc1941aa4';
const OWNER_ID = '11111111-1111-1111-1111-111111111111';

function createPlainSupabaseMock() {
  const store = {
    devices: new Map<string, any>(),
    deviceMembers: new Map<string, any[]>(),
    profiles: new Map<string, any>(),
    authUsers: new Map<string, any>(),
    readingsRaw: [] as any[],
    alertEvents: new Map<string, any>(),
    emailOutbox: new Map<string, any>(),
  };

  const client: any = {
    auth: {
      getUser: async (token: string) => {
        const user = store.authUsers.get(token);
        return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'Invalid' } };
      },
    },
    from: (table: string) => {
      const filters: Array<{ col: string; val: any; op: string }> = [];
      let insertData: any = null;
      let updateData: any = null;
      let isUpsert = false;

      const exec = () => {
        if (table === 'devices') {
          if (updateData) {
            const id = filters.find((f) => f.col === 'id')?.val;
            const cur = store.devices.get(id);
            if (cur) {
              const next = { ...cur, ...updateData };
              store.devices.set(id, next);
              return { data: [next], error: null };
            }
            return { data: [], error: null };
          }
          let rows = Array.from(store.devices.values());
          for (const f of filters) {
            if (f.op === 'eq') rows = rows.filter((r) => r[f.col] === f.val);
          }
          return { data: rows, error: null };
        }
        if (table === 'device_members') {
          const devId = filters.find((f) => f.col === 'device_id')?.val;
          const userId = filters.find((f) => f.col === 'user_id')?.val;
          const status = filters.find((f) => f.col === 'status')?.val;
          let list = devId ? store.deviceMembers.get(devId) || [] : [];
          if (userId) list = list.filter((m) => m.user_id === userId);
          if (status) list = list.filter((m) => m.status === status);
          return { data: list, error: null };
        }
        if (table === 'profiles') {
          const id = filters.find((f) => f.col === 'id')?.val;
          const p = store.profiles.get(id);
          return { data: p ? [p] : [], error: null };
        }
        if (table === 'readings_raw') {
          if (insertData) {
            const rows = Array.isArray(insertData) ? insertData : [insertData];
            for (const row of rows) {
              const dup = store.readingsRaw.some(
                (r) => r.device_id === row.device_id && r.received_at === row.received_at
              );
              if (!dup || !isUpsert) store.readingsRaw.push(row);
            }
            return { data: rows, error: null };
          }
          return { data: store.readingsRaw, error: null };
        }
        if (table === 'alert_events') {
          if (insertData) {
            const row = { ...insertData, id: insertData.id || crypto.randomUUID() };
            store.alertEvents.set(row.id, row);
            return { data: [row], error: null };
          }
          if (updateData) {
            const id = filters.find((f) => f.col === 'id')?.val;
            const cur = store.alertEvents.get(id);
            if (cur) {
              const next = { ...cur, ...updateData };
              store.alertEvents.set(id, next);
              return { data: [next], error: null };
            }
            return { data: [], error: null };
          }
          let rows = Array.from(store.alertEvents.values());
          for (const f of filters) {
            if (f.op === 'is' && f.val === null) rows = rows.filter((r) => r[f.col] == null);
            if (f.op === 'eq') rows = rows.filter((r) => r[f.col] === f.val);
          }
          return { data: rows, error: null };
        }
        return { data: [], error: null };
      };

      const builder: any = {
        select: () => builder,
        insert: (d: any) => { insertData = d; return builder; },
        update: (d: any) => { updateData = d; return builder; },
        upsert: (d: any) => { isUpsert = true; insertData = d; return builder; },
        eq: (col: string, val: any) => { filters.push({ col, val, op: 'eq' }); return builder; },
        is: (col: string, val: any) => { filters.push({ col, val, op: 'is' }); return builder; },
        in: () => builder,
        order: () => builder,
        limit: () => builder,
        single: async () => { const r = exec(); return { data: r.data[0] ?? null, error: r.error }; },
        maybeSingle: async () => { const r = exec(); return { data: r.data[0] ?? null, error: r.error }; },
        then: (onFulfilled: any, onRejected: any) => Promise.resolve(exec()).then(onFulfilled, onRejected),
      };
      return builder;
    },
  };

  return { client, store };
}

function makeJwt(userId: string, email: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: userId, email, exp, role: 'authenticated' })).toString('base64url');
  return `${header}.${payload}.sig`;
}

async function runScenario(
  name: string,
  simOptions: Partial<ConstructorParameters<typeof DeviceSimulator>[0]>,
  driver: (ctx: {
    sim: DeviceSimulator;
    ingest: any;
    wsClient: VoltFlowWsClient;
    store: any;
    t0: number;
    brokerPublish: (topic: string, payload: string) => void;
    statusLog: Array<{ tSec: number; status: WsConnectionStatus }>;
    deviceOnlineLog: Array<{ tSec: number; isOnline: boolean }>;
  }) => Promise<void>
) {
  const broker = await Aedes.createBroker();
  const server = net.createServer(broker.handle);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const mqttPort = (server.address() as net.AddressInfo).port;
  const brokerUrl = `mqtt://127.0.0.1:${mqttPort}`;

  const mockSupabase = createPlainSupabaseMock();
  const { store } = mockSupabase;
  const token = makeJwt(OWNER_ID, 'owner@example.com');
  store.authUsers.set(token, { id: OWNER_ID, email: 'owner@example.com' });
  store.profiles.set(OWNER_ID, { id: OWNER_ID, full_name: 'Owner', is_admin: false });
  store.devices.set(DEVICE_ID, {
    id: DEVICE_ID,
    name: 'Bench Meter',
    online: false,
    relay_state: 'ON',
    owner_id: OWNER_ID,
    created_at: new Date().toISOString(),
  });
  store.deviceMembers.set(DEVICE_ID, [
    { device_id: DEVICE_ID, user_id: OWNER_ID, role: 'owner', status: 'approved' },
  ]);

  const env: EnvConfig = {
    PORT: 0,
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
    CLAIM_CODE_PEPPER: 'test_pepper_long_enough_32_characters_for_security',
    CORS_ORIGINS: 'http://localhost:5173',
    TRUST_PROXY_HOPS: 0,
    REQUIRE_EMAIL_CONFIRMATION: false,
    MQTT_ENABLED: true,
    MQTT_URL: brokerUrl,
    DB_FLUSH_INTERVAL_MS: 2000,
    ROLLUP_ENABLED: false,
    ROLLUP_INTERVAL_MS: 60000,
    corsOriginsList: ['http://localhost:5173'],
  };

  const app = await buildApp({
    env,
    supabaseClient: mockSupabase.client,
    fastifyOptions: { logger: false },
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const httpPort = (app.server.address() as net.AddressInfo).port;
  const wsUrl = `ws://127.0.0.1:${httpPort}/api/v1/ws`;

  const t0 = Date.now();
  const statusLog: Array<{ tSec: number; status: WsConnectionStatus }> = [];
  const deviceOnlineLog: Array<{ tSec: number; isOnline: boolean }> = [];

  const wsClient = new VoltFlowWsClient({
    url: wsUrl,
    getToken: () => token,
    WebSocketClass: WebSocket as any,
    onStatusChange: (status) => {
      statusLog.push({ tSec: Number(((Date.now() - t0) / 1000).toFixed(1)), status });
    },
    onDeviceStatus: (_devId, isOnline) => {
      deviceOnlineLog.push({ tSec: Number(((Date.now() - t0) / 1000).toFixed(1)), isOnline });
    },
  });

  await wsClient.connect();
  wsClient.subscribe(DEVICE_ID);
  await new Promise((r) => setTimeout(r, 400));

  const sim = new DeviceSimulator({
    brokerUrl,
    deviceIds: [DEVICE_ID],
    scenario: 'heater',
    ...simOptions,
  });

  const brokerPublish = (topic: string, payload: string) => {
    broker.publish({ cmd: 'publish', topic, payload: Buffer.from(payload), qos: 1, retain: false, dup: false }, () => {});
  };

  try {
    await driver({
      sim,
      ingest: (app as any).telemetryIngest,
      wsClient,
      store,
      t0,
      brokerPublish,
      statusLog,
      deviceOnlineLog,
    });
  } finally {
    const alerts = Array.from(store.alertEvents.values()).map((a: any) => ({
      kind: a.kind,
      startedAt: a.started_at,
      endedAt: a.ended_at,
      open: a.ended_at === null,
    }));
    console.log(`\n=== SCENARIO: ${name} ===`);
    console.log('WS Status transitions:', JSON.stringify(statusLog));
    console.log('Device online transitions:', JSON.stringify(deviceOnlineLog));
    console.log('Alert events:', JSON.stringify(alerts));
    console.log('readings_raw count (History source):', store.readingsRaw.length);
    console.log('DB device.online:', store.devices.get(DEVICE_ID)?.online, 'relay_state:', store.devices.get(DEVICE_ID)?.relay_state);

    wsClient.dispose();
    await sim.stop();
    await app.close();
    await new Promise<void>((r) => server.close(() => r()));
    await new Promise<void>((r) => broker.close(() => r()));
  }
}

async function main() {
  // 1. --gap-seconds 20 (stay connected, no telemetry for 20s, repeat every 40s)
  await runScenario(
    '1. --gap-seconds 20 --gap-every-seconds 40 (no heartbeat)',
    { gapSeconds: 20, gapEverySeconds: 40 },
    async ({ sim }) => {
      await sim.start();
      await new Promise((r) => setTimeout(r, 32000));
    }
  );

  // 2. --gap-seconds 20 + --heartbeat-ms 10000
  await runScenario(
    '2. --gap-seconds 20 --gap-every-seconds 40 --heartbeat-ms 10000',
    { gapSeconds: 20, gapEverySeconds: 40, heartbeatMs: 10000 },
    async ({ sim }) => {
      await sim.start();
      await new Promise((r) => setTimeout(r, 32000));
    }
  );

  // 3a. --silent-when-relay-off (without heartbeat)
  await runScenario(
    '3a. --silent-when-relay-off (no heartbeat)',
    { silentWhenRelayOff: true },
    async ({ sim, brokerPublish }) => {
      await sim.start();
      await new Promise((r) => setTimeout(r, 3500));
      brokerPublish(`meters/${DEVICE_ID}/cmd/relay`, 'OFF');
      await new Promise((r) => setTimeout(r, 20000));
    }
  );

  // 3b. --silent-when-relay-off + --heartbeat-ms 10000
  await runScenario(
    '3b. --silent-when-relay-off --heartbeat-ms 10000',
    { silentWhenRelayOff: true, heartbeatMs: 10000 },
    async ({ sim, brokerPublish }) => {
      await sim.start();
      await new Promise((r) => setTimeout(r, 3500));
      brokerPublish(`meters/${DEVICE_ID}/cmd/relay`, 'OFF');
      await new Promise((r) => setTimeout(r, 20000));
    }
  );

  // 4. --reset-when-relay-off
  await runScenario(
    '4. --reset-when-relay-off --boot-relay OFF',
    { resetWhenRelayOff: true, bootRelayState: 'OFF', resetDelayMs: 2500 },
    async ({ sim, brokerPublish }) => {
      await sim.start();
      await new Promise((r) => setTimeout(r, 3500));
      brokerPublish(`meters/${DEVICE_ID}/cmd/relay`, 'OFF');
      await new Promise((r) => setTimeout(r, 8000));
    }
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
