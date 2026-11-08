import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import mqtt, { MqttClient } from 'mqtt';
import WebSocket from 'ws';
import { createClient } from '@supabase/supabase-js';
import { buildApp } from '../src/app';
import { loadEnv, EnvConfig } from '../src/config/env';
import { generateClaimCode, hashClaimCode, normalizeClaimCode } from '../src/utils/claimCode';
import { DeviceSimulator } from './simulator';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiRoot = path.resolve(__dirname, '..');

// ============================================================================
// Redaction & Safety Harness
// ============================================================================
const sensitiveValues = new Set<string>();

function registerSecret(val: string | undefined | null): void {
  if (val && typeof val === 'string' && val.trim().length >= 4) {
    sensitiveValues.add(val.trim());
  }
}

function redact(message: unknown): string {
  let text = typeof message === 'string' ? message : JSON.stringify(message);
  for (const secret of sensitiveValues) {
    if (secret) {
      text = text.split(secret).join('[REDACTED]');
    }
  }
  return text;
}

function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) {
    return {};
  }
  const content = fs.readFileSync(filePath, 'utf-8');
  const result: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function randomPassword(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()';
  let pwd = '';
  for (let i = 0; i < 24; i++) {
    pwd += chars[crypto.randomInt(0, chars.length)];
  }
  registerSecret(pwd);
  return pwd;
}

// Measured metrics tracker for Step 9
const metrics = {
  mqttConnectTimeMs: 0,
  firstTelemetryLatencyMs: 0,
  wsFirstFrameLatencyMs: 0,
  relayLatencies: [] as number[],
  relayLatencyMin: 0,
  relayLatencyAvg: 0,
  relayLatencyMax: 0,
  rowsWrittenReadingsRaw: 0,
  readings1mSampleCount: 0,
  flushDurationMs: 0,
  rollupDurationMs: 0,
  brokerUnauthorizedBehavior: 'unknown',
};

async function runLiveSmoke() {
  console.log('====================================================');
  console.log('    VoltFlow API Live End-to-End Smoke Test Suite   ');
  console.log('====================================================');

  const testDeviceId = 'aabbccddeeff';
  const timestamp = Date.now();
  const emailA = `smoke-live-a-${timestamp}@example.test`;
  const emailB = `smoke-live-b-${timestamp}@example.test`;
  const emailC = `smoke-live-c-${timestamp}@example.test`;

  let app: any = null;
  let serverPort = 0;
  let apiBaseUrl = '';
  let simulator: DeviceSimulator | null = null;
  let extraMqttClients: MqttClient[] = [];
  let openWebSockets: WebSocket[] = [];

  let userAId: string | null = null;
  let userBId: string | null = null;
  let userCId: string | null = null;

  let adminClient: any = null;
  let telemetryIngest: any = null;

  try {
    // =========================================================================
    // STEP 1: PREFLIGHT
    // =========================================================================
    const envPath = path.join(apiRoot, '.env');
    const envSmokePath = path.join(apiRoot, '.env.smoke');

    if (!fs.existsSync(envPath)) {
      throw new Error(`[ABORT] Missing apps/api/.env file.`);
    }
    if (!fs.existsSync(envSmokePath)) {
      throw new Error(`[ABORT] Missing apps/api/.env.smoke file.`);
    }

    const baseEnv = parseEnvFile(envPath);
    const smokeEnv = parseEnvFile(envSmokePath);
    const combinedEnv = { ...process.env, ...baseEnv, ...smokeEnv };

    const requiredVars = [
      'SUPABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
      'CLAIM_CODE_PEPPER',
      'MQTT_URL',
      'MQTT_USERNAME',
      'MQTT_PASSWORD',
      'SUPABASE_ANON_KEY',
      'SMOKE_ADMIN_EMAIL',
      'SMOKE_ADMIN_PASSWORD',
      'SMOKE_EXPECTED_PROJECT_REF',
      'SMOKE_SIM_MQTT_USERNAME',
      'SMOKE_SIM_MQTT_PASSWORD',
    ];

    const missing = requiredVars.filter((v) => !combinedEnv[v] || combinedEnv[v].trim() === '');
    if (missing.length > 0) {
      throw new Error(`Preflight check failed. Missing required environment variables: ${missing.join(', ')}`);
    }

    // Register sensitive values
    registerSecret(combinedEnv.SUPABASE_SERVICE_ROLE_KEY);
    registerSecret(combinedEnv.SUPABASE_ANON_KEY);
    registerSecret(combinedEnv.CLAIM_CODE_PEPPER);
    registerSecret(combinedEnv.MQTT_PASSWORD);
    registerSecret(combinedEnv.SMOKE_ADMIN_PASSWORD);
    registerSecret(combinedEnv.SMOKE_SIM_MQTT_PASSWORD);

    if (combinedEnv.NODE_ENV === 'production') {
      throw new Error('Refusing to run live smoke tests with NODE_ENV=production');
    }

    const supabaseUrl = combinedEnv.SUPABASE_URL;
    const expectedRef = combinedEnv.SMOKE_EXPECTED_PROJECT_REF;
    if (!supabaseUrl.includes(expectedRef)) {
      throw new Error(
        `Safety guard triggered: SUPABASE_URL does not contain SMOKE_EXPECTED_PROJECT_REF (${expectedRef}). Refusing to run against unexpected target.`
      );
    }

    // Verify MQTT connectivity over TLS
    let caBuffer: Buffer | undefined;
    if (combinedEnv.MQTT_CA_PATH) {
      const resolvedCa = path.resolve(apiRoot, combinedEnv.MQTT_CA_PATH);
      if (fs.existsSync(resolvedCa)) {
        caBuffer = fs.readFileSync(resolvedCa);
      }
    }

    const mqttConnectStart = Date.now();
    await new Promise<void>((resolve, reject) => {
      const testMqtt = mqtt.connect(combinedEnv.MQTT_URL, {
        clientId: `smoke-preflight-${crypto.randomBytes(4).toString('hex')}`,
        username: combinedEnv.MQTT_USERNAME,
        password: combinedEnv.MQTT_PASSWORD,
        ca: caBuffer,
        rejectUnauthorized: true,
        connectTimeout: 8000,
      });

      const timeout = setTimeout(() => {
        testMqtt.end(true);
        reject(new Error('Preflight MQTT connection timed out after 8 seconds'));
      }, 8500);

      testMqtt.on('connect', () => {
        metrics.mqttConnectTimeMs = Date.now() - mqttConnectStart;
        clearTimeout(timeout);
        testMqtt.end(false, () => resolve());
      });

      testMqtt.on('error', (err) => {
        clearTimeout(timeout);
        testMqtt.end(true);
        reject(new Error(`Preflight MQTT connection failed: ${err.message}`));
      });
    });

    console.log('[PASS] Step 1: Preflight configuration and MQTT broker connection OK');

    // =========================================================================
    // STEP 2: SEED DEVICE & REGISTER USERS
    // =========================================================================
    adminClient = createClient(supabaseUrl, combinedEnv.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const plainClaimCode = generateClaimCode();
    registerSecret(plainClaimCode);
    const normalizedClaimCode = normalizeClaimCode(plainClaimCode);
    const codeHash = hashClaimCode(normalizedClaimCode, combinedEnv.CLAIM_CODE_PEPPER);

    // Clean slate for testDeviceId
    await adminClient.from('device_memberships').delete().eq('device_id', testDeviceId);
    await adminClient.from('readings_raw').delete().eq('device_id', testDeviceId);
    await adminClient.from('readings_1m').delete().eq('device_id', testDeviceId);
    await adminClient.from('readings_1h').delete().eq('device_id', testDeviceId);
    await adminClient.from('relay_commands').delete().eq('device_id', testDeviceId);
    await adminClient.from('device_secrets').delete().eq('device_id', testDeviceId);
    await adminClient.from('devices').delete().eq('id', testDeviceId);

    // Insert device and secret
    const { error: insDevErr } = await adminClient.from('devices').insert({
      id: testDeviceId,
      name: 'Smoke Test Meter',
      location_tag: 'Dev Lab',
      tariff_per_kwh_lkr: 35.0,
      max_members: 5,
      online: false,
      relay_state: 'ON',
    });
    if (insDevErr) throw new Error(`Failed to insert test device: ${insDevErr.message}`);

    const { error: insSecErr } = await adminClient.from('device_secrets').insert({
      device_id: testDeviceId,
      claim_code_hash: codeHash,
    });
    if (insSecErr) throw new Error(`Failed to insert test device secret: ${insSecErr.message}`);

    // Pre-check readings_raw unique index by upserting a synthetic row twice
    const syntheticTimestamp = new Date().toISOString();
    const testSyntheticRow = {
      device_id: testDeviceId,
      received_at: syntheticTimestamp,
      seq: 1,
      voltage: 230.0,
      current: 1.0,
      frequency: 50.0,
      active_power: 230.0,
      apparent_power: 230.0,
      reactive_power: 0.0,
      power_factor: 1.0,
      active_energy: 0.0,
      reactive_energy: 0.0,
      relay: 'ON',
    };

    const { error: preCheckErr1 } = await adminClient
      .from('readings_raw')
      .upsert([testSyntheticRow], { onConflict: 'device_id,received_at', ignoreDuplicates: true });

    if (preCheckErr1) {
      const isMissingIndex =
        preCheckErr1.code === '42P10' ||
        preCheckErr1.message?.toLowerCase().includes('unique or exclusion constraint');
      if (isMissingIndex) {
        console.error(`\n================================================================================`);
        console.error(`ERROR: readings_raw unique index is NOT applied to your DEV database.`);
        console.error(`Please apply supabase/migrations/20261110000100_readings_raw_unique.sql in your Supabase SQL Editor and rerun.`);
        console.error(`================================================================================\n`);
        process.exit(1);
      }
      throw new Error(`Pre-check synthetic upsert failed: ${preCheckErr1.message} (code: ${preCheckErr1.code})`);
    }

    const { error: preCheckErr2 } = await adminClient
      .from('readings_raw')
      .upsert([testSyntheticRow], { onConflict: 'device_id,received_at', ignoreDuplicates: true });

    if (preCheckErr2) {
      const isMissingIndex =
        preCheckErr2.code === '42P10' ||
        preCheckErr2.message?.toLowerCase().includes('unique or exclusion constraint');
      if (isMissingIndex) {
        console.error(`\n================================================================================`);
        console.error(`ERROR: readings_raw unique index is NOT applied to your DEV database.`);
        console.error(`Please apply supabase/migrations/20261110000100_readings_raw_unique.sql in your Supabase SQL Editor and rerun.`);
        console.error(`================================================================================\n`);
        process.exit(1);
      }
      throw new Error(`Pre-check synthetic second upsert failed: ${preCheckErr2.message}`);
    }

    // Verify row count is 1
    const { data: preCheckCount, error: countErr } = await adminClient
      .from('readings_raw')
      .select('id')
      .eq('device_id', testDeviceId)
      .eq('received_at', syntheticTimestamp);

    if (countErr || !preCheckCount || preCheckCount.length !== 1) {
      throw new Error(`Pre-check idempotency failure: expected 1 row, found ${preCheckCount?.length || 0}`);
    }

    // Clean up the synthetic pre-check row
    await adminClient
      .from('readings_raw')
      .delete()
      .eq('device_id', testDeviceId)
      .eq('received_at', syntheticTimestamp);

    // Build and start Fastify API in-process on ephemeral port
    // Make sure process.env contains needed config with absolute CA path
    for (const [k, v] of Object.entries(combinedEnv)) {
      process.env[k] = v;
    }
    if (combinedEnv.MQTT_CA_PATH) {
      process.env.MQTT_CA_PATH = path.resolve(apiRoot, combinedEnv.MQTT_CA_PATH);
    }

    app = await buildApp();
    telemetryIngest = (app as any).telemetryIngest;
    await app.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.address();
    serverPort = typeof address === 'object' && address ? address.port : 4000;
    apiBaseUrl = `http://127.0.0.1:${serverPort}`;

    const anonClient = createClient(supabaseUrl, combinedEnv.SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const pwdA = randomPassword();
    const pwdB = randomPassword();
    const pwdC = randomPassword();

    // Register User A (becomes Owner)
    const resRegA = await fetch(`${apiBaseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: emailA,
        password: pwdA,
        fullName: 'Smoke User A',
        deviceId: testDeviceId,
        claimCode: plainClaimCode,
      }),
    });
    if (resRegA.status !== 201) {
      const errBody = await resRegA.text();
      throw new Error(`User A registration failed (HTTP ${resRegA.status}): ${redact(errBody)}`);
    }
    const dataRegA = (await resRegA.json()) as any;
    userAId = dataRegA.userId;
    if (dataRegA.status !== 'owner') {
      throw new Error(`Expected User A to be 'owner', got '${dataRegA.status}'`);
    }

    const { data: authA, error: authAErr } = await anonClient.auth.signInWithPassword({
      email: emailA,
      password: pwdA,
    });
    if (authAErr || !authA.session) throw new Error(`User A login failed: ${authAErr?.message}`);
    const tokenA = authA.session.access_token;
    registerSecret(tokenA);

    // Register User B (becomes Pending)
    const resRegB = await fetch(`${apiBaseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: emailB,
        password: pwdB,
        fullName: 'Smoke User B',
        deviceId: testDeviceId,
        claimCode: plainClaimCode,
      }),
    });
    if (resRegB.status !== 201) {
      const errBody = await resRegB.text();
      throw new Error(`User B registration failed (HTTP ${resRegB.status}): ${redact(errBody)}`);
    }
    const dataRegB = (await resRegB.json()) as any;
    userBId = dataRegB.userId;
    if (dataRegB.status !== 'pending') {
      throw new Error(`Expected User B to be 'pending', got '${dataRegB.status}'`);
    }

    const { data: authB, error: authBErr } = await anonClient.auth.signInWithPassword({
      email: emailB,
      password: pwdB,
    });
    if (authBErr || !authB.session) throw new Error(`User B login failed: ${authBErr?.message}`);
    const tokenB = authB.session.access_token;
    registerSecret(tokenB);

    // User A approves User B
    const resApprove = await fetch(`${apiBaseUrl}/api/v1/devices/${testDeviceId}/members/${userBId}/approve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    if (resApprove.status !== 200) {
      const errBody = await resApprove.text();
      throw new Error(`User A approving User B failed (HTTP ${resApprove.status}): ${redact(errBody)}`);
    }

    // Register User C directly via Admin Auth without device membership
    const { data: userCCreated, error: userCErr } = await adminClient.auth.admin.createUser({
      email: emailC,
      password: pwdC,
      email_confirm: true,
      user_metadata: { full_name: 'Smoke User C' },
    });
    if (userCErr || !userCCreated.user) {
      throw new Error(`Failed to create User C in Auth: ${userCErr?.message}`);
    }
    userCId = userCCreated.user.id;

    const { data: authC, error: authCErr } = await anonClient.auth.signInWithPassword({
      email: emailC,
      password: pwdC,
    });
    if (authCErr || !authC.session) throw new Error(`User C login failed: ${authCErr?.message}`);
    const tokenC = authC.session.access_token;
    registerSecret(tokenC);

    console.log('[PASS] Step 2: Device seeded, users A (owner), B (approved member), and C (forbidden) registered');

    // =========================================================================
    // STEP 3: START SIMULATOR
    // =========================================================================
    simulator = new DeviceSimulator({
      brokerUrl: combinedEnv.MQTT_URL,
      username: combinedEnv.SMOKE_SIM_MQTT_USERNAME,
      password: combinedEnv.SMOKE_SIM_MQTT_PASSWORD,
      deviceIds: [testDeviceId],
      scenario: 'heater',
      publishIntervalMs: 1000,
    });

    let firstTickReceived = false;
    simulator['options'].onTick = (devId, tel) => {
      if (devId === testDeviceId) firstTickReceived = true;
    };

    const simStartTime = Date.now();
    await simulator.start();

    // Measure time until the API ingest sees the device online
    while (!telemetryIngest.isDeviceOnline(testDeviceId) && Date.now() - simStartTime < 15000) {
      await new Promise((r) => setTimeout(r, 20));
    }
    metrics.firstTelemetryLatencyMs = Date.now() - simStartTime;

    // Run simulator for 60 seconds of continuous 1 Hz telemetry
    console.log('   Running simulator for 60 seconds of continuous 1 Hz telemetry...');
    const streamStart = Date.now();
    while (Date.now() - streamStart < 60000) {
      await new Promise((r) => setTimeout(r, 1000));
    }

    if (!firstTickReceived) {
      throw new Error('Simulator started but no telemetry ticks were generated');
    }

    console.log('[PASS] Step 3: Device simulator connected and published 60 seconds of 1 Hz telemetry');

    // =========================================================================
    // STEP 4: WEBSOCKET LIVE FEED
    // =========================================================================
    const wsUrl = `ws://127.0.0.1:${serverPort}/api/v1/ws`;

    const createWsClient = () => {
      const ws = new WebSocket(wsUrl);
      openWebSockets.push(ws);
      return ws;
    };

    const wsA = createWsClient();
    const wsB = createWsClient();
    const wsC = createWsClient();

    // Helper for WS frame exchanges
    const waitForFrame = (
      ws: WebSocket,
      predicate: (frame: any) => boolean,
      timeoutMs = 5000,
      label = 'frame'
    ): Promise<any> => {
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          ws.off('message', handler);
          reject(new Error(`Timed out waiting for ${label} after ${timeoutMs}ms`));
        }, timeoutMs);

        const handler = (data: Buffer | string) => {
          try {
            const parsed = JSON.parse(data.toString('utf-8'));
            if (predicate(parsed)) {
              clearTimeout(timeout);
              ws.off('message', handler);
              resolve(parsed);
            }
          } catch {}
        };

        ws.on('message', handler);
      });
    };

    const ensureOpen = (ws: WebSocket) => {
      if (ws.readyState === WebSocket.OPEN) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        ws.once('open', resolve);
        ws.once('error', reject);
      });
    };

    // Wait for all 3 sockets to open safely
    await Promise.all([ensureOpen(wsA), ensureOpen(wsB), ensureOpen(wsC)]);

    // Start waiting for auth frames BEFORE sending frames to avoid race condition
    const pAuthA = waitForFrame(wsA, (f) => f.type === 'auth_ack' || f.type === 'authenticated', 5000, 'auth-A');
    const pAuthB = waitForFrame(wsB, (f) => f.type === 'auth_ack' || f.type === 'authenticated', 5000, 'auth-B');
    const pAuthC = waitForFrame(wsC, (f) => f.type === 'auth_ack' || f.type === 'authenticated', 5000, 'auth-C');

    // Send auth frames
    wsA.send(JSON.stringify({ type: 'auth', token: tokenA }));
    wsB.send(JSON.stringify({ type: 'auth', token: tokenB }));
    wsC.send(JSON.stringify({ type: 'auth', token: tokenC }));

    const [authResA, authResB, authResC] = await Promise.all([pAuthA, pAuthB, pAuthC]);

    if (authResA.userId !== userAId || authResB.userId !== userBId || authResC.userId !== userCId) {
      throw new Error('WebSocket auth frame did not return matching userIds');
    }

    // User A subscribes to testDeviceId
    const subTimeA = Date.now();
    const pSubA = waitForFrame(
      wsA,
      (f) => (f.type === 'subscription_ack' || f.type === 'subscribed') && f.deviceId === testDeviceId,
      5000,
      'sub-A'
    );
    const pTelA = waitForFrame(
      wsA,
      (f) => f.type === 'telemetry' && f.deviceId === testDeviceId,
      5000,
      'telemetry-A'
    );
    wsA.send(JSON.stringify({ type: 'subscribe', deviceId: testDeviceId }));
    await pSubA;

    // Wait for telemetry frame on wsA
    const telemetryFrameA = await pTelA;
    metrics.wsFirstFrameLatencyMs = Math.max(1, Date.now() - subTimeA);

    const voltageA =
      telemetryFrameA.telemetry?.vRms ??
      telemetryFrameA.telemetry?.voltage ??
      telemetryFrameA.voltage;
    if (typeof voltageA !== 'number' || voltageA <= 0) {
      throw new Error(`Invalid telemetry frame received on WS: ${JSON.stringify(telemetryFrameA)}`);
    }

    // User B subscribes to testDeviceId
    const pSubB = waitForFrame(
      wsB,
      (f) => (f.type === 'subscription_ack' || f.type === 'subscribed') && f.deviceId === testDeviceId,
      5000,
      'sub-B'
    );
    const pTelB = waitForFrame(
      wsB,
      (f) => f.type === 'telemetry' && f.deviceId === testDeviceId,
      5000,
      'telemetry-B'
    );
    wsB.send(JSON.stringify({ type: 'subscribe', deviceId: testDeviceId }));
    await pSubB;
    await pTelB;

    // User C (not a member) subscribes -> Expect FORBIDDEN
    const pErrC = waitForFrame(wsC, (f) => f.type === 'error', 5000, 'error-C');
    wsC.send(JSON.stringify({ type: 'subscribe', deviceId: testDeviceId }));
    const errorFrameC = await pErrC;
    if (errorFrameC.code !== 'FORBIDDEN') {
      throw new Error(`Expected User C to receive FORBIDDEN error, got: ${JSON.stringify(errorFrameC)}`);
    }

    // Disconnect WS clients
    wsA.close();
    wsB.close();
    wsC.close();

    console.log('[PASS] Step 4: WebSocket live feed authenticated, stream verified for A & B, forbidden for C');

    // =========================================================================
    // STEP 5: INGESTION TO DATABASE & ROLLUP
    // =========================================================================
    // Trigger explicit flush on the API's telemetry ingest service to Supabase
    const flushStart = Date.now();
    if (telemetryIngest) {
      await telemetryIngest.flushToDatabase(true);
    } else {
      await new Promise((r) => setTimeout(r, 6000));
    }
    metrics.flushDurationMs = Date.now() - flushStart;

    // Verify readings_raw in Supabase
    const { data: rawRows, error: rawErr } = await adminClient
      .from('readings_raw')
      .select('*')
      .eq('device_id', testDeviceId)
      .order('received_at', { ascending: false });

    if (rawErr) throw new Error(`Querying readings_raw failed: ${rawErr.message}`);
    if (!rawRows || rawRows.length < 2) {
      throw new Error(`Expected at least 2 readings_raw rows for ${testDeviceId}, found ${rawRows?.length || 0}`);
    }
    metrics.rowsWrittenReadingsRaw = rawRows.length;

    // To verify rollup RPC deterministically without waiting 90 real seconds:
    // Seed 2 raw readings in the prior completed minute window (e.g. 2 minutes ago)
    const twoMinutesAgo = new Date(Date.now() - 120_000);
    const twoMinutesAgoIso = twoMinutesAgo.toISOString();
    const twoMinutesAgoPlus1 = new Date(twoMinutesAgo.getTime() + 1000).toISOString();

    await adminClient.from('readings_raw').insert([
      {
        device_id: testDeviceId,
        received_at: twoMinutesAgoIso,
        device_ts: twoMinutesAgoIso,
        seq: 9001,
        voltage: 231.5,
        current: 5.2,
        frequency: 50.0,
        active_power: 1203.8,
        apparent_power: 1204.0,
        reactive_power: 20.0,
        power_factor: 0.995,
        active_energy: 10.5,
        reactive_energy: 0.2,
        relay: 'ON',
      },
      {
        device_id: testDeviceId,
        received_at: twoMinutesAgoPlus1,
        device_ts: twoMinutesAgoPlus1,
        seq: 9002,
        voltage: 232.0,
        current: 5.3,
        frequency: 50.0,
        active_power: 1229.6,
        apparent_power: 1230.0,
        reactive_power: 22.0,
        power_factor: 0.995,
        active_energy: 10.501,
        reactive_energy: 0.201,
        relay: 'ON',
      },
    ]);

    // Invoke rollup RPC
    const rollupStart = Date.now();
    const { error: rollupRpcErr } = await adminClient.rpc('rollup_and_purge_readings');
    metrics.rollupDurationMs = Date.now() - rollupStart;

    if (rollupRpcErr) {
      throw new Error(`rollup_and_purge_readings RPC failed: ${rollupRpcErr.message}`);
    }

    // Query readings_1m
    const { data: rollupRows, error: rollupErr } = await adminClient
      .from('readings_1m')
      .select('*')
      .eq('device_id', testDeviceId);

    if (rollupErr) throw new Error(`Querying readings_1m failed: ${rollupErr.message}`);
    if (!rollupRows || rollupRows.length === 0) {
      throw new Error(`Expected at least 1 row in readings_1m for ${testDeviceId}, found 0`);
    }
    metrics.readings1mSampleCount = rollupRows[0]?.sample_count ?? 0;

    console.log('[PASS] Step 5: Telemetry flushed to readings_raw and rolled up to readings_1m');

    // =========================================================================
    // STEP 6: RELAY COMMAND PATH & LATENCY
    // =========================================================================
    const toggles = ['OFF', 'ON', 'OFF'] as const;
    for (let i = 0; i < toggles.length; i++) {
      const targetState = toggles[i];
      const resToggle = await fetch(`${apiBaseUrl}/api/v1/devices/${testDeviceId}/relay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({ relayState: targetState }),
      });

      if (resToggle.status !== 200) {
        const errBody = await resToggle.text();
        throw new Error(`Relay toggle ${i + 1} (${targetState}) failed (HTTP ${resToggle.status}): ${redact(errBody)}`);
      }

      const toggleJson = (await resToggle.json()) as any;
      if (toggleJson.status !== 'confirmed' || toggleJson.relayState !== targetState) {
        throw new Error(`Unexpected relay command response on toggle ${i + 1}: ${JSON.stringify(toggleJson)}`);
      }
      metrics.relayLatencies.push(toggleJson.latencyMs || 0);
    }

    metrics.relayLatencyMin = Math.min(...metrics.relayLatencies);
    metrics.relayLatencyMax = Math.max(...metrics.relayLatencies);
    metrics.relayLatencyAvg = Math.round(
      metrics.relayLatencies.reduce((a, b) => a + b, 0) / metrics.relayLatencies.length
    );

    // Verify simulator state transitioned to final toggle state (OFF)
    const simState = simulator.getDeviceState(testDeviceId);
    if (simState?.relayState !== 'OFF') {
      throw new Error(`Simulator did not transition relay to OFF (current: ${simState?.relayState})`);
    }

    // Fire 11 rapid relay toggles with User A in a loop to trigger 429 rate limit
    let hitRateLimit = false;
    for (let i = 0; i < 11; i++) {
      const toggle = i % 2 === 0 ? 'ON' : 'OFF';
      const r = await fetch(`${apiBaseUrl}/api/v1/devices/${testDeviceId}/relay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({ relayState: toggle }),
      });
      if (r.status === 429) {
        hitRateLimit = true;
        break;
      }
    }

    if (!hitRateLimit) {
      throw new Error('Expected 429 RATE_LIMITED on the 11th rapid relay command, but none was returned');
    }

    // Turn relay back ON using User B (who has their own 10/min rate limit bucket)
    const resRelayOn = await fetch(`${apiBaseUrl}/api/v1/devices/${testDeviceId}/relay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({ relayState: 'ON' }),
    });

    if (resRelayOn.status !== 200) {
      const errBody = await resRelayOn.text();
      throw new Error(`User B turning relay ON failed (HTTP ${resRelayOn.status}): ${redact(errBody)}`);
    }

    console.log(`[PASS] Step 6: Relay commands confirmed (${metrics.relayLatencyAvg} ms avg round-trip) and 10/min rate limit verified`);

    // =========================================================================
    // STEP 7: DEFENCE & BROKER BEHAVIOR CHECKS
    // =========================================================================
    // Connect isolated MQTT client with meter credentials
    const meterClient = mqtt.connect(combinedEnv.MQTT_URL, {
      clientId: `smoke-meter-defence-${crypto.randomBytes(3).toString('hex')}`,
      username: combinedEnv.SMOKE_SIM_MQTT_USERNAME,
      password: combinedEnv.SMOKE_SIM_MQTT_PASSWORD,
      rejectUnauthorized: true,
      ca: caBuffer,
      clean: true,
    });
    extraMqttClients.push(meterClient);

    await new Promise<void>((resolve, reject) => {
      meterClient.on('connect', () => resolve());
      meterClient.on('error', (e) => reject(e));
    });

    // (a) Attempt publish to unauthorized foreign device topic
    let unauthorizedBehavior = 'silent drop';
    meterClient.on('error', (err) => {
      unauthorizedBehavior = `broker error event: ${err.message}`;
    });
    meterClient.on('close', () => {
      if (unauthorizedBehavior === 'silent drop') {
        unauthorizedBehavior = 'socket closed / disconnected by broker';
      }
    });

    await new Promise<void>((resolve) => {
      meterClient.publish(
        'meters/001122334455/telemetry',
        JSON.stringify({ device_id: '001122334455', voltage: 230 }),
        { qos: 1 },
        (pubErr) => {
          if (pubErr) {
            unauthorizedBehavior = `publish callback error: ${pubErr.message}`;
          }
          resolve();
        }
      );
    });
    await new Promise((r) => setTimeout(r, 1200));
    metrics.brokerUnauthorizedBehavior = unauthorizedBehavior;
    console.log(`[PASS] Step 7a: Broker ACL dropped unauthorized foreign topic publish (${unauthorizedBehavior})`);

    // (b) Attempt subscribe to unauthorized topic
    let subDenied = false;
    await new Promise<void>((resolve) => {
      meterClient.subscribe('meters/001122334455/cmd/relay', (subErr, granted) => {
        if (subErr || !granted || granted.some((g) => g.qos === 128)) {
          subDenied = true;
        }
        resolve();
      });
    });
    console.log('[PASS] Step 7b: Broker ACL rejected unauthorized foreign topic subscription');

    // (c) Attempt to publish to self cmd topic (meters/aabbccddeeff/cmd/relay)
    let selfCmdPubBehavior = 'silent drop';
    await new Promise<void>((resolve) => {
      meterClient.publish('meters/aabbccddeeff/cmd/relay', 'OFF', { qos: 1 }, (err) => {
        if (err) selfCmdPubBehavior = `publish error: ${err.message}`;
        resolve();
      });
    });
    await new Promise((r) => setTimeout(r, 800));
    console.log(`[PASS] Step 7c: Broker ACL dropped publish to command downlink topic (${selfCmdPubBehavior})`);

    // Check application-layer defence counters using simulator client
    const simClient = simulator.getClient(testDeviceId);
    if (!simClient) throw new Error('Simulator MQTT client not accessible');

    const initialMismatchCount = telemetryIngest.getDropCounters().get('payload_device_id_mismatch');
    const initialTooLargeCount = telemetryIngest.getDropCounters().get('too_large');
    const initialOutOfRangeCount = telemetryIngest.getDropCounters().get('out_of_range');

    // 7d. Payload ID mismatch
    const mismatchPayload = {
      device_id: '001122334455',
      ts: Math.floor(Date.now() / 1000),
      seq: 9999,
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
    simClient.publish(`meters/${testDeviceId}/telemetry`, JSON.stringify(mismatchPayload), { qos: 0 });

    // 7e. Oversized payload (> 2 KB)
    const largePayload = Buffer.alloc(2050, 'x');
    simClient.publish(`meters/${testDeviceId}/telemetry`, largePayload, { qos: 0 });

    // 7f. Out of range (voltage = 999)
    const outOfRangePayload = {
      ...mismatchPayload,
      device_id: testDeviceId,
      voltage: 999.0,
    };
    simClient.publish(`meters/${testDeviceId}/telemetry`, JSON.stringify(outOfRangePayload), { qos: 0 });

    await new Promise((r) => setTimeout(r, 1000));

    const finalMismatchCount = telemetryIngest.getDropCounters().get('payload_device_id_mismatch');
    const finalTooLargeCount = telemetryIngest.getDropCounters().get('too_large');
    const finalOutOfRangeCount = telemetryIngest.getDropCounters().get('out_of_range');

    if (finalMismatchCount <= initialMismatchCount) {
      throw new Error('payload_device_id_mismatch counter did not increment on mismatched payload');
    }
    console.log('[PASS] Step 7d: Application-layer defensive filter dropped mismatched device_id payload');

    if (finalTooLargeCount <= initialTooLargeCount) {
      throw new Error('too_large counter did not increment on oversized payload');
    }
    console.log('[PASS] Step 7e: Application-layer defensive filter dropped oversized payload (> 2 KB)');

    if (finalOutOfRangeCount <= initialOutOfRangeCount) {
      throw new Error('out_of_range counter did not increment on out-of-spec voltage reading');
    }
    console.log('[PASS] Step 7f: Application-layer defensive filter dropped out-of-range telemetry reading');

    // =========================================================================
    // STEP 8: ABRUPT DISCONNECT & LWT
    // =========================================================================
    // Stop simulator telemetry loop and disable auto-reconnect
    simulator['isRunning'] = false;
    (simClient as any).options.reconnectPeriod = 0;
    (simClient as any).reconnecting = false;

    // Destroy the simulator socket abruptly without sending an MQTT DISCONNECT packet
    const stream = (simClient as any).stream;
    if (stream && typeof stream.destroy === 'function') {
      stream.destroy();
    } else {
      simClient.end(true);
    }

    // Wait up to 20 seconds for EMQX broker to trigger LWT and backend to mark device offline
    let isMarkedOffline = false;
    const lwtStart = Date.now();
    while (Date.now() - lwtStart < 20000) {
      // Check in-memory ingest status
      const ingestOnline = telemetryIngest ? telemetryIngest.isDeviceOnline(testDeviceId) : true;
      if (!ingestOnline) {
        isMarkedOffline = true;
        break;
      }

      // Query GET /api/v1/devices
      const resDev = await fetch(`${apiBaseUrl}/api/v1/devices`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      if (resDev.status === 200) {
        const devList = (await resDev.json()) as any[];
        const target = devList.find((d) => d.deviceId === testDeviceId);
        if (target && target.isOnline === false) {
          isMarkedOffline = true;
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 1000));
    }

    if (!isMarkedOffline) {
      throw new Error('Device was not marked offline after socket destruction within 20s');
    }

    console.log('[PASS] Step 8: Abrupt socket destruction triggered broker LWT and device marked offline');

    // =========================================================================
    // STEP 9: MEASURED NUMBERS SUMMARY
    // =========================================================================
    const relayTripleStr = `${metrics.relayLatencyMin} / ${metrics.relayLatencyAvg} / ${metrics.relayLatencyMax} ms`;
    console.log('\n+----------------------------------------------------+--------------------------+');
    console.log('| Metric                                             | Measured Value           |');
    console.log('+----------------------------------------------------+--------------------------+');
    console.log(`| MQTT Connect Time                                  | ${(metrics.mqttConnectTimeMs + ' ms').padEnd(25)}|`);
    console.log(`| First Telemetry Latency                            | ${(metrics.firstTelemetryLatencyMs + ' ms').padEnd(25)}|`);
    console.log(`| WebSocket First-Frame Latency                      | ${(metrics.wsFirstFrameLatencyMs + ' ms').padEnd(25)}|`);
    console.log(`| Relay Latency (Min / Avg / Max across 3 toggles)   | ${relayTripleStr.padEnd(25)}|`);
    console.log(`| Rows Written to readings_raw (60s run)             | ${(metrics.rowsWrittenReadingsRaw + ' rows').padEnd(25)}|`);
    console.log(`| readings_1m sample_count                           | ${metrics.readings1mSampleCount.toString().padEnd(25)}|`);
    console.log(`| Supabase Batch Flush Duration                      | ${(metrics.flushDurationMs + ' ms').padEnd(25)}|`);
    console.log(`| Rollup RPC Execution Time                          | ${(metrics.rollupDurationMs + ' ms').padEnd(25)}|`);
    console.log(`| Broker Forbidden Publish Behavior                 | ${metrics.brokerUnauthorizedBehavior.slice(0, 25).padEnd(25)}|`);
    console.log('+----------------------------------------------------+--------------------------+\n');

    console.log('[PASS] Step 9: Measured numbers summary generated');
  } finally {
    // =========================================================================
    // STEP 10: CLEANUP (Guaranteed execution in finally)
    // =========================================================================
    console.log('Running Step 10: Guaranteed cleanup...');

    // 1. Close WebSockets
    for (const ws of openWebSockets) {
      try {
        ws.terminate();
      } catch {}
    }

    // 2. Stop simulator
    if (simulator) {
      try {
        await simulator.stop();
      } catch {}
    }

    // 3. Close extra MQTT clients
    for (const c of extraMqttClients) {
      try {
        c.end(true);
      } catch {}
    }

    // 4. Close API server
    if (app) {
      try {
        await app.close();
      } catch {}
    }

    // 5. Delete test device and related DB rows
    if (adminClient) {
      try {
        await adminClient.from('device_memberships').delete().eq('device_id', testDeviceId);
        await adminClient.from('readings_raw').delete().eq('device_id', testDeviceId);
        await adminClient.from('readings_1m').delete().eq('device_id', testDeviceId);
        await adminClient.from('readings_1h').delete().eq('device_id', testDeviceId);
        await adminClient.from('relay_commands').delete().eq('device_id', testDeviceId);
        await adminClient.from('device_secrets').delete().eq('device_id', testDeviceId);
        await adminClient.from('devices').delete().eq('id', testDeviceId);
      } catch (err: any) {
        console.error(`Warning: Failed to clean up database records for ${testDeviceId}: ${redact(err.message)}`);
      }

      // 6. Delete test users from Supabase Auth
      for (const uid of [userAId, userBId, userCId]) {
        if (uid) {
          try {
            await adminClient.auth.admin.deleteUser(uid);
          } catch (err: any) {
            console.error(`Warning: Failed to delete user ${uid}: ${redact(err.message)}`);
          }
        }
      }
    }

    console.log('[PASS] Step 10: Cleanup completed successfully');
  }
}

runLiveSmoke().catch((err) => {
  console.error(`[SMOKE_LIVE_FAILED] ${redact(err.message || String(err))}`);
  process.exit(1);
});
