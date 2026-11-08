import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { buildApp } from '../src/app';
import { loadEnv, EnvConfig } from '../src/config/env';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiRoot = path.resolve(__dirname, '..');

// Track sensitive strings to redact from all output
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

async function runSmokeTests() {
  console.log('====================================================');
  console.log('       VoltFlow API Live Smoke Test Suite           ');
  console.log('====================================================');

  const envPath = path.join(apiRoot, '.env');
  const envSmokePath = path.join(apiRoot, '.env.smoke');

  if (!fs.existsSync(envPath)) {
    console.error('[ABORT] Missing apps/api/.env file.');
    console.error('Please create apps/api/.env before running smoke tests.');
    process.exit(1);
  }

  if (!fs.existsSync(envSmokePath)) {
    console.error('[ABORT] Missing apps/api/.env.smoke file.');
    console.error('Please copy apps/api/.env.smoke.example to apps/api/.env.smoke and fill in:');
    console.error('  - SUPABASE_ANON_KEY');
    console.error('  - SMOKE_ADMIN_EMAIL');
    console.error('  - SMOKE_ADMIN_PASSWORD');
    console.error('  - SMOKE_EXPECTED_PROJECT_REF');
    process.exit(1);
  }

  const baseEnv = parseEnvFile(envPath);
  const smokeEnv = parseEnvFile(envSmokePath);

  // Merge into process.env
  const combinedEnv = { ...process.env, ...baseEnv, ...smokeEnv };

  // Validate required smoke environment variables
  const requiredSmokeVars = [
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'CLAIM_CODE_PEPPER',
    'SUPABASE_ANON_KEY',
    'SMOKE_ADMIN_EMAIL',
    'SMOKE_ADMIN_PASSWORD',
    'SMOKE_EXPECTED_PROJECT_REF',
  ];

  const missing = requiredSmokeVars.filter((v) => !combinedEnv[v] || combinedEnv[v].trim() === '');
  if (missing.length > 0) {
    console.error(`[ABORT] Missing required environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }

  // Register all secrets for redaction
  registerSecret(combinedEnv.SUPABASE_SERVICE_ROLE_KEY);
  registerSecret(combinedEnv.SUPABASE_ANON_KEY);
  registerSecret(combinedEnv.CLAIM_CODE_PEPPER);
  registerSecret(combinedEnv.SMOKE_ADMIN_PASSWORD);

  const supabaseUrl = combinedEnv.SUPABASE_URL;
  const serviceRoleKey = combinedEnv.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = combinedEnv.SUPABASE_ANON_KEY;
  const adminEmail = combinedEnv.SMOKE_ADMIN_EMAIL;
  const adminPassword = combinedEnv.SMOKE_ADMIN_PASSWORD;
  const expectedRef = combinedEnv.SMOKE_EXPECTED_PROJECT_REF;

  // Project ref guard
  if (!supabaseUrl.includes(expectedRef)) {
    console.error(
      `[ABORT] SUPABASE_URL does not contain expected project ref "${expectedRef}". Refusing to run.`
    );
    process.exit(1);
  }

  // Load app environment configuration
  let envConfig: EnvConfig;
  try {
    envConfig = loadEnv(combinedEnv);
  } catch (err: any) {
    console.error(`[ABORT] Environment validation failed: ${redact(err.message)}`);
    process.exit(1);
  }

  // Setup service role client for verification & cleanup
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Setup script's own anon client for user/admin simulations
  const anonClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Track created resources for guaranteed cleanup
  const testDeviceId = 'aabbccddeeff';
  const createdUserIds: string[] = [];
  let app: any = null;

  try {
    // Build Fastify application using real Supabase client with simulated proxy trust and quiet logger
    app = await buildApp({
      env: {
        ...envConfig,
        TRUST_PROXY_HOPS: envConfig.TRUST_PROXY_HOPS > 0 ? envConfig.TRUST_PROXY_HOPS : 1,
      },
      fastifyOptions: {
        logger: false, // keep terminal output focused on PASS/FAIL list
      },
    });
    await app.ready();

    const timestamp = Date.now();
    const userA = { email: `smoke-a-${timestamp}@example.test`, password: randomPassword(), id: '' };
    const userB = { email: `smoke-b-${timestamp}@example.test`, password: randomPassword(), id: '' };
    const userC = { email: `smoke-c-${timestamp}@example.test`, password: randomPassword(), id: '' };
    const userD = { email: `smoke-d-${timestamp}@example.test`, password: randomPassword(), id: '' };
    const userE = { email: `smoke-e-${timestamp}@example.test`, password: randomPassword(), id: '' };

    let adminToken = '';
    let userAToken = '';
    let userBToken = '';
    let claimCode = '';
    let rotatedClaimCode = '';

    // Pre-cleanup check to ensure testDeviceId is not left over from previous runs
    await serviceClient.from('devices').delete().eq('id', testDeviceId);
    await serviceClient.from('device_secrets').delete().eq('device_id', testDeviceId);

    // =========================================================================
    // STEP 1: Admin sign in via Anon client
    // =========================================================================
    {
      const { data, error } = await anonClient.auth.signInWithPassword({
        email: adminEmail,
        password: adminPassword,
      });

      if (error || !data.session?.access_token) {
        throw new Error(`Step 1 Failed: Admin sign-in failed: ${error?.message || 'No token'}`);
      }
      adminToken = data.session.access_token;
      registerSecret(adminToken);
      console.log('[PASS] Step 1: Admin signed in with Anon client to obtain JWT');
    }

    // =========================================================================
    // STEP 2: Unauthenticated /admin access returns 401
    // =========================================================================
    {
      const resUnauth = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/devices',
      });
      if (resUnauth.statusCode !== 401) {
        throw new Error(`Step 2 Failed: Expected 401, got ${resUnauth.statusCode}`);
      }
      console.log('[PASS] Step 2: Unauthenticated GET /api/v1/admin/devices returned 401');
    }

    // =========================================================================
    // STEP 3: Admin provisions device (aabbccddeeff, maxMembers: 3)
    // =========================================================================
    {
      const resCreate = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/devices',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          deviceId: testDeviceId,
          customName: 'Smoke Test Meter',
          locationTag: 'Smoke Lab',
          maxMembers: 3,
        },
      });

      if (resCreate.statusCode !== 201) {
        throw new Error(`Step 3 Failed: Provisioning failed with status ${resCreate.statusCode}: ${resCreate.body}`);
      }
      const body = JSON.parse(resCreate.body);
      claimCode = body.claimCode;
      registerSecret(claimCode);
      if (!claimCode || !body.deviceId) {
        throw new Error('Step 3 Failed: Missing claimCode or deviceId in response');
      }
      console.log(`[PASS] Step 3: Admin provisioned device ${testDeviceId} (maxMembers: 3) and received claim code`);
    }

    // =========================================================================
    // STEP 4: Register User A with claim code => status "owner"
    // =========================================================================
    {
      const resRegA = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': '198.51.100.11' },
        payload: {
          email: userA.email,
          password: userA.password,
          fullName: 'Smoke User A',
          deviceId: testDeviceId,
          claimCode,
        },
      });

      if (resRegA.statusCode !== 201) {
        throw new Error(`Step 4 Failed: User A register returned ${resRegA.statusCode}: ${resRegA.body}`);
      }
      const bodyA = JSON.parse(resRegA.body);
      if (bodyA.status !== 'owner') {
        throw new Error(`Step 4 Failed: Expected status "owner", got "${bodyA.status}"`);
      }
      userA.id = bodyA.userId;
      createdUserIds.push(userA.id);
      console.log('[PASS] Step 4: User A registered with claim code and claimed device as "owner"');
    }

    // =========================================================================
    // STEP 5: Register User B => "pending", wrong code tests, normal user on admin => 403
    // =========================================================================
    {
      // 5a. User B registers with valid code => status "pending"
      const resRegB = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': '198.51.100.22' },
        payload: {
          email: userB.email,
          password: userB.password,
          fullName: 'Smoke User B',
          deviceId: testDeviceId,
          claimCode,
        },
      });

      if (resRegB.statusCode !== 201) {
        throw new Error(`Step 5a Failed: User B register returned ${resRegB.statusCode}: ${resRegB.body}`);
      }
      const bodyB = JSON.parse(resRegB.body);
      if (bodyB.status !== 'pending') {
        throw new Error(`Step 5a Failed: Expected status "pending", got "${bodyB.status}"`);
      }
      userB.id = bodyB.userId;
      createdUserIds.push(userB.id);

      // 5b. Wrong code on known device => 401
      const resWrong = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': '198.51.100.33' },
        payload: {
          email: `wrong-code-${timestamp}@example.test`,
          password: randomPassword(),
          fullName: 'Wrong Code User',
          deviceId: testDeviceId,
          claimCode: '22222-33333',
        },
      });
      if (resWrong.statusCode !== 401) {
        throw new Error(`Step 5b Failed: Expected 401 for wrong claim code, got ${resWrong.statusCode}`);
      }

      // 5c. Unknown device with wrong code => identical 401 status and response body
      const resUnknown = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': '198.51.100.33' },
        payload: {
          email: `unknown-dev-${timestamp}@example.test`,
          password: randomPassword(),
          fullName: 'Unknown Device User',
          deviceId: '000000000000',
          claimCode: '22222-33333',
        },
      });
      if (resUnknown.statusCode !== 401) {
        throw new Error(`Step 5c Failed: Expected 401 for unknown device, got ${resUnknown.statusCode}`);
      }
      if (resWrong.body !== resUnknown.body) {
        throw new Error(`Step 5c Failed: Response body for wrong code does not match unknown device response`);
      }

      // 5d. Authenticate User A and verify 403 on admin route
      const clientA = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
      const { data: authA, error: errAuthA } = await clientA.auth.signInWithPassword({
        email: userA.email,
        password: userA.password,
      });
      if (errAuthA || !authA.session?.access_token) {
        throw new Error(`Step 5d Failed: User A sign in failed: ${errAuthA?.message}`);
      }
      userAToken = authA.session.access_token;
      registerSecret(userAToken);

      const resAdminForbid = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/devices',
        headers: { authorization: `Bearer ${userAToken}` },
      });
      if (resAdminForbid.statusCode !== 403) {
        throw new Error(`Step 5d Failed: Expected 403 for normal user on /admin, got ${resAdminForbid.statusCode}`);
      }

      console.log('[PASS] Step 5: User B registered as "pending"; wrong code returns identical 401; normal user denied with 403 on /admin');
    }

    // =========================================================================
    // STEP 6: Owner (User A) checks members list => User B pending with email
    // =========================================================================
    {
      const resMembers = await app.inject({
        method: 'GET',
        url: `/api/v1/devices/${testDeviceId}/members`,
        headers: { authorization: `Bearer ${userAToken}` },
      });

      if (resMembers.statusCode !== 200) {
        throw new Error(`Step 6 Failed: GET members returned ${resMembers.statusCode}: ${resMembers.body}`);
      }
      const members = JSON.parse(resMembers.body);
      const pendingMemberB = members.find((m: any) => m.userId === userB.id);
      if (!pendingMemberB || pendingMemberB.status !== 'pending') {
        throw new Error('Step 6 Failed: Member B not found or not pending in owner members list');
      }
      if (pendingMemberB.email !== userB.email) {
        throw new Error(`Step 6 Failed: Member B email mismatch. Expected ${userB.email}, got "${pendingMemberB.email}"`);
      }
      console.log('[PASS] Step 6: Owner retrieved member list showing User B pending with email resolved');
    }

    // =========================================================================
    // STEP 7: User B GET /devices returns ONLY minimal fields
    // =========================================================================
    {
      const clientB = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
      const { data: authB, error: errAuthB } = await clientB.auth.signInWithPassword({
        email: userB.email,
        password: userB.password,
      });
      if (errAuthB || !authB.session?.access_token) {
        throw new Error(`Step 7 Failed: User B sign in failed: ${errAuthB?.message}`);
      }
      userBToken = authB.session.access_token;
      registerSecret(userBToken);

      const resDevicesB = await app.inject({
        method: 'GET',
        url: '/api/v1/devices',
        headers: { authorization: `Bearer ${userBToken}` },
      });

      if (resDevicesB.statusCode !== 200) {
        throw new Error(`Step 7 Failed: GET /devices returned ${resDevicesB.statusCode}: ${resDevicesB.body}`);
      }
      const devicesB = JSON.parse(resDevicesB.body);
      if (!Array.isArray(devicesB) || devicesB.length !== 1) {
        throw new Error(`Step 7 Failed: Expected 1 device in list, got ${devicesB?.length}`);
      }

      const itemB = devicesB[0];
      if (itemB.deviceId !== testDeviceId || itemB.memberRole !== 'member' || itemB.memberStatus !== 'pending') {
        throw new Error(`Step 7 Failed: Minimal fields mismatch on pending device: ${JSON.stringify(itemB)}`);
      }
      if (itemB.customName !== undefined || itemB.isOnline !== undefined || itemB.relayState !== undefined) {
        throw new Error(`Step 7 Failed: Leaked metadata in pending device response: ${JSON.stringify(itemB)}`);
      }
      console.log('[PASS] Step 7: Pending User B received ONLY minimal fields from GET /devices');
    }

    // =========================================================================
    // STEP 8: Owner approves B => 200; User B GET /devices returns full details
    // =========================================================================
    {
      const resApproveB = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${testDeviceId}/members/${userB.id}/approve`,
        headers: { authorization: `Bearer ${userAToken}` },
      });
      if (resApproveB.statusCode !== 200) {
        throw new Error(`Step 8 Failed: Approve B returned ${resApproveB.statusCode}: ${resApproveB.body}`);
      }

      const resDevicesBApproved = await app.inject({
        method: 'GET',
        url: '/api/v1/devices',
        headers: { authorization: `Bearer ${userBToken}` },
      });
      if (resDevicesBApproved.statusCode !== 200) {
        throw new Error(`Step 8 Failed: GET /devices returned ${resDevicesBApproved.statusCode}`);
      }
      const approvedDevicesB = JSON.parse(resDevicesBApproved.body);
      const approvedItem = approvedDevicesB.find((d: any) => d.deviceId === testDeviceId);
      if (!approvedItem || approvedItem.memberStatus !== 'approved') {
        throw new Error('Step 8 Failed: Device status not approved for User B');
      }
      if (!approvedItem.customName || approvedItem.isOnline === undefined) {
        throw new Error('Step 8 Failed: Approved device missing full details');
      }
      console.log('[PASS] Step 8: Owner approved User B; User B now receives full device details');
    }

    // =========================================================================
    // STEP 9: Capacity cap enforcement (PATCH 1 => 409, reset 3, approve C, D blocked)
    // =========================================================================
    {
      // 9a. Admin tries to lower maxMembers below current count (2) => 409 Conflict
      const resPatch1 = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/devices/${testDeviceId}`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { maxMembers: 1 },
      });
      if (resPatch1.statusCode !== 409) {
        throw new Error(`Step 9a Failed: Expected 409 when maxMembers < current members, got ${resPatch1.statusCode}`);
      }

      // 9b. Reset maxMembers to 3
      const resPatch3 = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/devices/${testDeviceId}`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { maxMembers: 3 },
      });
      if (resPatch3.statusCode !== 200) {
        throw new Error(`Step 9b Failed: Failed to reset maxMembers to 3: ${resPatch3.statusCode}`);
      }

      // 9c. Register user C with code => pending
      const resRegC = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': '198.51.100.44' },
        payload: {
          email: userC.email,
          password: userC.password,
          fullName: 'Smoke User C',
          deviceId: testDeviceId,
          claimCode,
        },
      });
      if (resRegC.statusCode !== 201) {
        throw new Error(`Step 9c Failed: Register C returned ${resRegC.statusCode}`);
      }
      userC.id = JSON.parse(resRegC.body).userId;
      createdUserIds.push(userC.id);

      // 9d. Owner approves C => 200 (now 3 approved out of 3 cap)
      const resApproveC = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${testDeviceId}/members/${userC.id}/approve`,
        headers: { authorization: `Bearer ${userAToken}` },
      });
      if (resApproveC.statusCode !== 200) {
        throw new Error(`Step 9d Failed: Owner approve C returned ${resApproveC.statusCode}`);
      }

      // 9e. Register 4th user D with code => pending
      const resRegD = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': '198.51.100.55' },
        payload: {
          email: userD.email,
          password: userD.password,
          fullName: 'Smoke User D',
          deviceId: testDeviceId,
          claimCode,
        },
      });
      if (resRegD.statusCode !== 201) {
        throw new Error(`Step 9e Failed: Register D returned ${resRegD.statusCode}`);
      }
      userD.id = JSON.parse(resRegD.body).userId;
      createdUserIds.push(userD.id);

      // 9f. Owner approving D must fail with 409 CAP_REACHED
      const resApproveDBlocked = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${testDeviceId}/members/${userD.id}/approve`,
        headers: { authorization: `Bearer ${userAToken}` },
      });
      if (resApproveDBlocked.statusCode !== 409) {
        throw new Error(`Step 9f Failed: Expected 409 CAP_REACHED on exceeding cap, got ${resApproveDBlocked.statusCode}`);
      }
      const errD = JSON.parse(resApproveDBlocked.body);
      if (errD.error?.code !== 'CAP_REACHED') {
        throw new Error(`Step 9f Failed: Expected error code CAP_REACHED, got ${errD.error?.code}`);
      }
      console.log('[PASS] Step 9: Capacity cap enforced (maxMembers < current returned 409; 4th member approval returned 409 CAP_REACHED)');
    }

    // =========================================================================
    // STEP 10: Admin increases cap to 4 => Owner approves D
    // =========================================================================
    {
      const resPatch4 = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/devices/${testDeviceId}`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { maxMembers: 4 },
      });
      if (resPatch4.statusCode !== 200) {
        throw new Error(`Step 10 Failed: PATCH maxMembers 4 returned ${resPatch4.statusCode}`);
      }

      const resApproveDSuccess = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${testDeviceId}/members/${userD.id}/approve`,
        headers: { authorization: `Bearer ${userAToken}` },
      });
      if (resApproveDSuccess.statusCode !== 200) {
        throw new Error(`Step 10 Failed: Approving D after cap increase returned ${resApproveDSuccess.statusCode}`);
      }
      console.log('[PASS] Step 10: Admin expanded maxMembers to 4 and User D was approved');
    }

    // =========================================================================
    // STEP 11: Owner rotates claim code; old code fails (401), new code succeeds (201)
    // =========================================================================
    {
      const resRotate = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${testDeviceId}/claim-code/rotate`,
        headers: { authorization: `Bearer ${userAToken}` },
      });
      if (resRotate.statusCode !== 200) {
        throw new Error(`Step 11 Failed: Rotate claim code returned ${resRotate.statusCode}`);
      }
      const rotateBody = JSON.parse(resRotate.body);
      rotatedClaimCode = rotateBody.claimCode;
      registerSecret(rotatedClaimCode);

      // Old claim code must now fail
      const resOldCode = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': '198.51.100.66' },
        payload: {
          email: `old-code-user-${timestamp}@example.test`,
          password: randomPassword(),
          fullName: 'Old Code User',
          deviceId: testDeviceId,
          claimCode,
        },
      });
      if (resOldCode.statusCode !== 401) {
        throw new Error(`Step 11 Failed: Old claim code expected 401, got ${resOldCode.statusCode}`);
      }

      // New claim code must succeed
      const resNewCode = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': '198.51.100.77' },
        payload: {
          email: userE.email,
          password: userE.password,
          fullName: 'Smoke User E',
          deviceId: testDeviceId,
          claimCode: rotatedClaimCode,
        },
      });
      if (resNewCode.statusCode !== 201) {
        throw new Error(`Step 11 Failed: New claim code registration failed with ${resNewCode.statusCode}`);
      }
      userE.id = JSON.parse(resNewCode.body).userId;
      createdUserIds.push(userE.id);
      console.log('[PASS] Step 11: Claim code rotated; old code failed with 401; new code successfully onboarded User E');
    }

    // =========================================================================
    // STEP 12: Direct Database RLS Policy Verifications
    // =========================================================================
    {
      const clientB = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false },
      });
      await clientB.auth.signInWithPassword({
        email: userB.email,
        password: userB.password,
      });

      // 12a. User B sees only their approved device
      const { data: bDevices, error: errBDev } = await clientB.from('devices').select('id');
      if (errBDev) {
        throw new Error(`Step 12a Failed: Querying devices failed: ${errBDev.message}`);
      }
      const deviceIds = (bDevices || []).map((d: any) => d.id);
      if (!deviceIds.includes(testDeviceId)) {
        throw new Error('Step 12a Failed: User B cannot see their own device under RLS');
      }

      // 12b. User B selecting from device_secrets => 0 rows or permission error
      const { data: secretData, error: errSecret } = await clientB.from('device_secrets').select('*');
      if (!errSecret && secretData && secretData.length > 0) {
        throw new Error('Step 12b Failed: Security violation - User B was able to read device_secrets rows!');
      }

      // 12c. User B inserting directly into device_members => must fail
      const { error: errInsertMember } = await clientB
        .from('device_members')
        .insert({ device_id: testDeviceId, user_id: userB.id, role: 'owner' });
      if (!errInsertMember) {
        throw new Error('Step 12c Failed: Direct INSERT into device_members should have been blocked by RLS');
      }

      // 12d. User B updating profiles.is_admin => must fail
      const { error: errUpdateAdmin } = await clientB
        .from('profiles')
        .update({ is_admin: true })
        .eq('id', userB.id);
      if (!errUpdateAdmin) {
        throw new Error('Step 12d Failed: Updating profiles.is_admin directly should have been blocked by column privilege grant');
      }

      // 12e. Unauthenticated anon client sees 0 rows from devices and readings_raw
      const unauthClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
      const { data: unauthDevices } = await unauthClient.from('devices').select('*');
      if (unauthDevices && unauthDevices.length > 0) {
        throw new Error('Step 12e Failed: Unauthenticated client read devices table rows!');
      }
      const { data: unauthReadings } = await unauthClient.from('readings_raw').select('*');
      if (unauthReadings && unauthReadings.length > 0) {
        throw new Error('Step 12e Failed: Unauthenticated client read readings_raw table rows!');
      }

      console.log('[PASS] Step 12: Direct Supabase RLS policies verified (table isolation, privilege blocks, anon lockout)');
    }

    console.log('====================================================');
    console.log('       ALL LIVE SMOKE TESTS PASSED (12/12)          ');
    console.log('====================================================');
  } catch (err: any) {
    console.error(`\n[FAIL] Smoke test failed: ${redact(err.message)}`);
    process.exitCode = 1;
  } finally {
    // =========================================================================
    // STEP 13: Clean up all test users, device, and secrets
    // =========================================================================
    console.log('\n--- Initiating Test Resource Teardown ---');
    try {
      // Delete all created users
      for (const uid of createdUserIds) {
        if (uid) {
          await serviceClient.auth.admin.deleteUser(uid);
        }
      }

      // Delete test device (cascades memberships and commands)
      await serviceClient.from('devices').delete().eq('id', testDeviceId);
      await serviceClient.from('device_secrets').delete().eq('device_id', testDeviceId);

      // Verification of zero remaining rows
      const { data: remainingDev } = await serviceClient.from('devices').select('id').eq('id', testDeviceId);
      const { data: remainingMem } = await serviceClient.from('device_members').select('user_id').eq('device_id', testDeviceId);
      const { data: remainingSec } = await serviceClient.from('device_secrets').select('device_id').eq('device_id', testDeviceId);

      const isClean =
        (!remainingDev || remainingDev.length === 0) &&
        (!remainingMem || remainingMem.length === 0) &&
        (!remainingSec || remainingSec.length === 0);

      if (isClean) {
        console.log(`[PASS] Step 13: Cleanup verified - all test users and test device (${testDeviceId}) purged.`);
      } else {
        console.warn('[WARN] Step 13: Cleanup finished with residual test artifacts.');
      }
    } catch (cleanupErr: any) {
      console.error(`[ERROR] Cleanup encountered an error: ${redact(cleanupErr.message)}`);
    }

    if (app) {
      await app.close();
    }
  }
}

runSmokeTests().catch((err) => {
  console.error(`Unhandled error during smoke runner: ${redact(err)}`);
  process.exit(1);
});
