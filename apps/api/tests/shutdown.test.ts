import * as net from 'net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Aedes } from 'aedes';
import WebSocket from 'ws';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { VoltFlowMqttClient } from '../src/mqtt/client';
import { TelemetryIngestService } from '../src/ingest/telemetryIngest';
import { createMockSupabaseClient, MockSupabaseStore } from './mocks/mockSupabase';

describe('Graceful Shutdown & Lifecycle Management', () => {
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

  it('app.close() flushes buffered readings to Supabase, closes WebSockets with code 1001, and disconnects MQTT cleanly', async () => {
    const mockSupabase = createMockSupabaseClient();
    const store = mockSupabase.store;

    const deviceId = '112233445566';
    store.devices.set(deviceId, {
      id: deviceId,
      name: 'Meter Shutdown Test',
      online: true,
      relay_state: 'ON',
      created_at: new Date().toISOString(),
    });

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
      MQTT_URL: `mqtt://127.0.0.1:${brokerPort}`,
      DB_FLUSH_INTERVAL_MS: 60000, // Do not auto-flush
      ROLLUP_ENABLED: false,
      ROLLUP_INTERVAL_MS: 60000,
      corsOriginsList: ['http://localhost:5173'],
    };

    const mqttClient = new VoltFlowMqttClient({
      url: `mqtt://127.0.0.1:${brokerPort}`,
      logger: undefined,
    });
    await mqttClient.connect();

    const app = await buildApp({
      env,
      supabaseClient: mockSupabase.client,
      mqttClient,
    });

    await app.listen({ port: 0, host: '127.0.0.1' });
    const port = (app.server.address() as any).port;

    // 1. Ingest telemetry so there are buffered rows waiting for flush
    const ingest: TelemetryIngestService = (app as any).telemetryIngest;
    const wireTelemetry = {
      device_id: deviceId,
      ts: Math.floor(Date.now() / 1000),
      seq: 1,
      voltage: 230.0,
      current: 2.5,
      frequency: 50.0,
      active_power: 575.0,
      apparent_power: 575.0,
      reactive_power: 0.0,
      power_factor: 1.0,
      active_energy: 10.0,
      reactive_energy: 1.0,
      relay: 'ON',
      rssi: -65,
    };
    await ingest.handleMessage(`meters/${deviceId}/telemetry`, Buffer.from(JSON.stringify(wireTelemetry)));

    // Verify database has NOT yet received the reading
    expect(store.readingsRaw.length).toBe(0);

    // 2. Open an active WebSocket connection
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/v1/ws`, {
      headers: { origin: 'http://localhost:5173' },
    });
    await new Promise((r) => ws.on('open', r));
    await new Promise((r) => setTimeout(r, 50));

    const wsClosePromise = new Promise<{ code: number; reason: string }>((resolve) => {
      ws.on('close', (code, reason) => {
        resolve({ code, reason: reason.toString() });
      });
    });

    // Track order of shutdown operations
    const shutdownOrder: string[] = [];
    const origMqttClose = mqttClient.close.bind(mqttClient);
    vi.spyOn(mqttClient, 'close').mockImplementation(async () => {
      shutdownOrder.push('mqtt_close');
      return origMqttClose();
    });
    const origFlush = ingest.flushToDatabase.bind(ingest);
    vi.spyOn(ingest, 'flushToDatabase').mockImplementation(async () => {
      shutdownOrder.push('db_flush');
      return origFlush();
    });

    // 3. Trigger graceful shutdown via app.close()
    await app.close();

    // Verification 0: Order of shutdown (MQTT client closed FIRST, then DB flush)
    expect(shutdownOrder).toEqual(['mqtt_close', 'db_flush']);

    // Verification 1: Buffered reading flushed to database
    expect(store.readingsRaw.length).toBe(1);
    expect(store.readingsRaw[0].device_id).toBe(deviceId);
    expect(store.readingsRaw[0].voltage).toBe(230.0);

    // Verification 2: Active WebSockets closed with 1001 ("Server shutting down")
    const wsClose = await wsClosePromise;
    expect(wsClose.code).toBe(1001);

    // Verification 3: MQTT client cleanly disconnected
    expect(mqttClient.connected).toBe(false);
  });

  it('slow DB flush does not hang shutdown past the 5-second timeout', async () => {
    const mockSupabase = createMockSupabaseClient();

    const env: EnvConfig = {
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

    const telemetryIngest = new TelemetryIngestService({
      supabase: mockSupabase.client,
      dbFlushIntervalMs: 60000,
    });

    // Mock flushToDatabase to hang forever
    vi.spyOn(telemetryIngest, 'flushToDatabase').mockImplementation(
      () => new Promise<void>(() => {}) // Never resolves
    );

    const app = await buildApp({
      env,
      supabaseClient: mockSupabase.client,
      telemetryIngest,
    });

    await app.ready();

    const startTime = Date.now();
    // app.close() should hit the 5000ms timeout in onClose hook and continue cleanly
    await app.close();
    const elapsed = Date.now() - startTime;

    // Bounded by ~5000 ms timeout (with small tolerance)
    expect(elapsed).toBeGreaterThanOrEqual(4900);
    expect(elapsed).toBeLessThan(7500);
  }, 10000);
});
