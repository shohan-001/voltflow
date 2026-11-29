import { describe, expect, it } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { createPinoLogger } from '../src/utils/logger';
import { EnvConfig, loadEnv } from '../src/config/env';
import { hashClaimCode, normalizeClaimCode } from '../src/utils/claimCode';
import { InMemoryDeviceRateLimiter } from '../src/utils/rateLimiter';
import { createMockSupabaseClient } from './mocks/mockSupabase';

describe('Security & Rate Limiting Hardening', () => {
  const pepper = 'test_secret_pepper_min_32_characters_for_hmac';
  const testDeviceId = 'c0ffee123456';
  const validCode = '23456-789AB';
  const validHash = hashClaimCode(normalizeClaimCode(validCode), pepper);

  function createTestEnv(overrides: Partial<EnvConfig> = {}): EnvConfig {
    return {
      PORT: 4000,
      NODE_ENV: 'test',
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
      CLAIM_CODE_PEPPER: pepper,
      CORS_ORIGINS: 'http://localhost:5173,https://dashboard.voltflow.lk',
      TRUST_PROXY_HOPS: 1,
      REQUIRE_EMAIL_CONFIRMATION: false,
      corsOriginsList: ['http://localhost:5173', 'https://dashboard.voltflow.lk'],
      ...overrides,
    };
  }

  it('keeps request credentials out of logs and unknown-route responses', async () => {
    const logs: string[] = [];
    const logger = createPinoLogger({ write: line => { logs.push(line); } }, 'info');
    const mockSupabase = createMockSupabaseClient();
    mockSupabase.store.devices.set(testDeviceId, { id: testDeviceId, name: 'Fixture meter' });
    mockSupabase.store.deviceSecrets.set(testDeviceId, { device_id: testDeviceId, claim_code_hash: validHash });
    const app = await buildApp({
      env: createTestEnv(),
      supabaseClient: mockSupabase.client,
      fastifyOptions: { loggerInstance: logger },
    });
    const fixturePassword = 'FixturePassword123!';
    const wrongCode = 'ABCDE-FGHJK';
    const fixtureToken = 'fixture-invalid-bearer';
    const fixtureCookie = 'fixture-session-cookie';
    const fixtureQuery = 'fixture-private-query';

    try {
      const registration = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { email: 'fixture@example.test', password: fixturePassword, fullName: 'Fixture User', deviceId: testDeviceId, claimCode: wrongCode },
      });
      expect(registration.statusCode).toBe(401);

      const relay = await app.inject({
        method: 'POST',
        url: '/api/v1/devices/' + testDeviceId + '/relay',
        headers: { authorization: 'Bearer ' + fixtureToken, cookie: 'session=' + fixtureCookie },
        payload: { relayState: 'ON' },
      });
      expect(relay.statusCode).toBe(401);

      const unknown = await app.inject('/unknown-route?value=' + fixtureQuery);
      expect(unknown.statusCode).toBe(404);
      expect(unknown.body).not.toContain(fixtureQuery);

      const captured = logs.join('');
      expect(captured).toContain('/api/v1/auth/register');
      expect(captured).toContain('/relay');
      for (const value of [fixturePassword, wrongCode, fixtureToken, fixtureCookie, fixtureQuery]) {
        expect(captured).not.toContain(value);
      }
    } finally {
      await app.close();
    }
  });

  it('redacts sensitive credentials across failed auth, wrong claim code on join, and authenticated relay command logs', async () => {
    const logs: string[] = [];
    const logger = createPinoLogger({ write: (line: string) => { logs.push(line); } }, 'info');
    const mockSupabase = createMockSupabaseClient();
    const approvedUserId = '11111111-1111-1111-1111-111111111111';
    const validBearer = 'valid-secret-bearer-token-xyz987';
    const failedLoginBearer = 'invalid-failed-login-token-abc123';
    const wrongJoinCode = 'ZZZZZ-99999';
    const registerPassword = 'VerySecretPassword!456';

    mockSupabase.store.authUsers.set(validBearer, { id: approvedUserId, email: 'owner@voltflow.test' });
    mockSupabase.store.profiles.set(approvedUserId, { id: approvedUserId, full_name: 'Owner', is_admin: false });
    mockSupabase.store.devices.set(testDeviceId, {
      id: testDeviceId,
      name: 'Bench Meter',
      online: true,
      relay_state: 'OFF',
      owner_id: approvedUserId,
    });
    mockSupabase.store.deviceSecrets.set(testDeviceId, {
      device_id: testDeviceId,
      claim_code_hash: validHash,
    });
    mockSupabase.store.deviceMembers.set(testDeviceId, [
      { device_id: testDeviceId, user_id: approvedUserId, role: 'owner', status: 'approved' },
    ]);

    const app = await buildApp({
      env: createTestEnv(),
      supabaseClient: mockSupabase.client,
      fastifyOptions: { loggerInstance: logger },
    });

    try {
      // 1. Failed login / invalid Bearer token on authenticated endpoint
      const failedAuth = await app.inject({
        method: 'GET',
        url: '/api/v1/devices',
        headers: { authorization: `Bearer ${failedLoginBearer}` },
      });
      expect(failedAuth.statusCode).toBe(401);

      // 2. Wrong claim code + password on /api/v1/auth/register
      const wrongReg = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'newuser@voltflow.test',
          password: registerPassword,
          fullName: 'New User',
          deviceId: testDeviceId,
          claimCode: wrongJoinCode,
        },
      });
      expect(wrongReg.statusCode).toBe(401);

      // 3. Wrong claim code on authenticated /api/v1/devices/join
      const wrongJoin = await app.inject({
        method: 'POST',
        url: '/api/v1/devices/join',
        headers: { authorization: `Bearer ${validBearer}` },
        payload: { deviceId: testDeviceId, claimCode: wrongJoinCode },
      });
      expect(wrongJoin.statusCode).toBe(401);

      // 4. Authenticated relay command (exercises full auth, membership check, and relay handler logging)
      const relayCmd = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${testDeviceId}/relay`,
        headers: { authorization: `Bearer ${validBearer}` },
        payload: { relayState: 'ON' },
      });
      expect([200, 409, 503]).toContain(relayCmd.statusCode);

      const captured = logs.join('');
      expect(captured.length).toBeGreaterThan(0);
      for (const secret of [validBearer, failedLoginBearer, wrongJoinCode, registerPassword]) {
        expect(captured).not.toContain(secret);
      }
    } finally {
      await app.close();
    }
  });

  describe('Proxy & X-Forwarded-For Trust', () => {
    it('separates rate-limit buckets by client IP when trustProxy is on', async () => {
      const mockSupabase = createMockSupabaseClient();
      mockSupabase.store.devices.set(testDeviceId, { id: testDeviceId, name: 'Proxy Test Meter' });
      mockSupabase.store.deviceSecrets.set(testDeviceId, { device_id: testDeviceId, claim_code_hash: validHash });

      const rateLimiter = new InMemoryDeviceRateLimiter(10, 3600 * 1000, 200);
      const app = await buildApp({
        env: createTestEnv({ TRUST_PROXY_HOPS: 1 }),
        supabaseClient: mockSupabase.client,
        deviceRateLimiter: rateLimiter,
      });
      await app.ready();

      const ipA = '198.51.100.1';
      const ipB = '198.51.100.2';

      // IP A exhausts its 5 req/min route budget
      for (let i = 0; i < 5; i++) {
        const resA = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/register',
          headers: { 'x-forwarded-for': ipA },
          payload: {
            email: `user_a_${i}@test.lk`,
            password: 'ValidPassword123!',
            fullName: 'User A',
            deviceId: testDeviceId,
            claimCode: 'WRONG-CODE',
          },
        });
        expect(resA.statusCode).toBe(401);
      }

      // 6th attempt from IP A is blocked by route rate limit (429)
      const resABlocked = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': ipA },
        payload: {
          email: 'blocked_a@test.lk',
          password: 'ValidPassword123!',
          fullName: 'User A',
          deviceId: testDeviceId,
          claimCode: validCode,
        },
      });
      expect(resABlocked.statusCode).toBe(429);
      const bodyA = JSON.parse(resABlocked.body);
      expect(bodyA.error.code).toBe('RATE_LIMIT_EXCEEDED');

      // IP B attempting on the SAME device has its own bucket and is NOT blocked
      const resB = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': ipB },
        payload: {
          email: 'legit_b@test.lk',
          password: 'ValidPassword123!',
          fullName: 'Legitimate Owner B',
          deviceId: testDeviceId,
          claimCode: validCode,
        },
      });
      expect(resB.statusCode).toBe(201);
    });

    it('failures from IP A do not block IP B on the same device until device backstop', async () => {
      const mockSupabase = createMockSupabaseClient();
      mockSupabase.store.devices.set(testDeviceId, { id: testDeviceId, name: 'Dual Key Meter' });
      mockSupabase.store.deviceSecrets.set(testDeviceId, { device_id: testDeviceId, claim_code_hash: validHash });

      const rateLimiter = new InMemoryDeviceRateLimiter(10, 3600 * 1000, 200);
      const app = await buildApp({
        env: createTestEnv({ TRUST_PROXY_HOPS: 1 }),
        supabaseClient: mockSupabase.client,
        deviceRateLimiter: rateLimiter,
      });
      await app.ready();

      const ipA = '192.0.2.1';
      const ipB = '192.0.2.2';

      // Record 10 claim code failures specifically for IP A on this device
      for (let i = 0; i < 10; i++) {
        rateLimiter.recordFailure(`${ipA}:${testDeviceId}`, testDeviceId);
      }

      // IP A is now blocked on this device by the claim code limiter (429)
      const resABlocked = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': ipA },
        payload: {
          email: 'ipa_blocked@test.lk',
          password: 'ValidPassword123!',
          fullName: 'Attacker A',
          deviceId: testDeviceId,
          claimCode: validCode,
        },
      });
      expect(resABlocked.statusCode).toBe(429);
      const bodyA = JSON.parse(resABlocked.body);
      expect(bodyA.error.code).toBe('DEVICE_RATE_LIMIT_EXCEEDED');

      // IP B is NOT blocked on this device
      const resB = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': ipB },
        payload: {
          email: 'ipb_allowed@test.lk',
          password: 'ValidPassword123!',
          fullName: 'Owner B',
          deviceId: testDeviceId,
          claimCode: validCode,
        },
      });
      expect(resB.statusCode).toBe(201);
    });

    it('blocks all IPs once the device backstop limit of 200 failures is reached', async () => {
      const mockSupabase = createMockSupabaseClient();
      mockSupabase.store.devices.set(testDeviceId, { id: testDeviceId, name: 'Backstop Test Meter' });
      mockSupabase.store.deviceSecrets.set(testDeviceId, { device_id: testDeviceId, claim_code_hash: validHash });

      const rateLimiter = new InMemoryDeviceRateLimiter(10, 3600 * 1000, 200);
      const app = await buildApp({
        env: createTestEnv({ TRUST_PROXY_HOPS: 1 }),
        supabaseClient: mockSupabase.client,
        deviceRateLimiter: rateLimiter,
      });
      await app.ready();

      // Simulate 200 distributed failures on the device across 25 different IPs (8 failures each)
      for (let ipIdx = 0; ipIdx < 25; ipIdx++) {
        const ip = `10.0.0.${ipIdx}`;
        for (let attempt = 0; attempt < 8; attempt++) {
          rateLimiter.recordFailure(`${ip}:${testDeviceId}`, testDeviceId);
        }
      }

      // 201st attempt from a fresh, never-before-seen IP (ipFresh) is blocked by the device backstop
      const resFresh = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': '192.0.2.99' },
        payload: {
          email: 'fresh_ip@test.lk',
          password: 'ValidPassword123!',
          fullName: 'Fresh User',
          deviceId: testDeviceId,
          claimCode: validCode,
        },
      });

      expect(resFresh.statusCode).toBe(429);
      const body = JSON.parse(resFresh.body);
      expect(body.error.code).toBe('DEVICE_RATE_LIMIT_EXCEEDED');
    });
  });

  describe('Budget Consumption & Success Clearing', () => {
    it('successful registrations do not consume failure budget and clear failure key', async () => {
      const mockSupabase = createMockSupabaseClient();
      mockSupabase.store.devices.set(testDeviceId, { id: testDeviceId, name: 'Success Clear Meter' });
      mockSupabase.store.deviceSecrets.set(testDeviceId, { device_id: testDeviceId, claim_code_hash: validHash });

      const rateLimiter = new InMemoryDeviceRateLimiter(10, 3600 * 1000, 200);
      const app = await buildApp({
        env: createTestEnv({ TRUST_PROXY_HOPS: 1 }),
        supabaseClient: mockSupabase.client,
        deviceRateLimiter: rateLimiter,
      });
      await app.ready();

      const clientIp = '198.51.100.50';

      // 9 claim code failures recorded for this IP + device (1 away from the limit of 10)
      for (let i = 0; i < 9; i++) {
        rateLimiter.recordFailure(`${clientIp}:${testDeviceId}`, testDeviceId);
      }

      // Next attempt succeeds with valid claim code
      const resSuccess = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-forwarded-for': clientIp },
        payload: {
          email: 'success_user@test.lk',
          password: 'ValidPassword123!',
          fullName: 'Successful User',
          deviceId: testDeviceId,
          claimCode: validCode,
        },
      });
      expect(resSuccess.statusCode).toBe(201);

      // Success clears the failure budget for this IP+device, so subsequent attempts are not blocked
      const isBlockedNow = rateLimiter.isBlocked(`${clientIp}:${testDeviceId}`, testDeviceId);
      expect(isBlockedNow).toBe(false);
    });
  });

  describe('Unbounded Growth Prevention', () => {
    it('bounds the rate limiter map size when inundated with random device IDs', () => {
      const maxKeys = 50;
      const rateLimiter = new InMemoryDeviceRateLimiter(10, 3600 * 1000, 200, maxKeys);

      // Record failures across 300 random device IDs
      for (let i = 0; i < 300; i++) {
        const fakeDeviceId = `dev_${i.toString(16).padStart(12, '0')}`;
        rateLimiter.recordFailure(`10.0.0.1:${fakeDeviceId}`, fakeDeviceId);
      }

      // Map size must be bounded at maxKeys
      expect(rateLimiter.size).toBeLessThanOrEqual(maxKeys);
      rateLimiter.destroy();
    });
  });

  describe('CORS Fail-Closed Policy', () => {
    it('allowed origin receives Access-Control-Allow-Origin header and credentials false', async () => {
      const app = await buildApp({
        env: createTestEnv(),
        supabaseClient: createMockSupabaseClient().client,
      });
      await app.ready();

      const res = await app.inject({
        method: 'GET',
        url: '/healthz',
        headers: {
          origin: 'https://dashboard.voltflow.lk',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe('https://dashboard.voltflow.lk');
      expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    });

    it('disallowed origin receives NO Access-Control-Allow-Origin header and is not a 500 error', async () => {
      const app = await buildApp({
        env: createTestEnv(),
        supabaseClient: createMockSupabaseClient().client,
      });
      await app.ready();

      const res = await app.inject({
        method: 'GET',
        url: '/healthz',
        headers: {
          origin: 'https://evil-unauthorized-site.com',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('throws during configuration if NODE_ENV=production and CORS_ORIGINS contains wildcard *', () => {
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          SUPABASE_URL: 'https://prod.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'secret-key',
          CLAIM_CODE_PEPPER: 'pepper_at_least_32_characters_long_for_security',
          CORS_ORIGINS: '*',
        })
      ).toThrow(/CORS_ORIGINS cannot be empty or contain "\*"/);
    });

    it('throws during configuration if NODE_ENV=production and CORS_ORIGINS is empty', () => {
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          SUPABASE_URL: 'https://prod.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'secret-key',
          CLAIM_CODE_PEPPER: 'pepper_at_least_32_characters_long_for_security',
          CORS_ORIGINS: '',
        })
      ).toThrow(/CORS_ORIGINS cannot be empty or contain "\*"/);
    });
  });

  describe('Healthz Rate Limit Exemption', () => {
    it('exempts /healthz from rate limiting even under rapid repeated requests', async () => {
      const app = await buildApp({
        env: createTestEnv(),
        supabaseClient: createMockSupabaseClient().client,
      });
      await app.ready();

      // Send 130 requests to /healthz (global limit is 120/min)
      for (let i = 0; i < 130; i++) {
        const res = await app.inject({
          method: 'GET',
          url: '/healthz',
        });
        expect(res.statusCode).toBe(200);
      }
    });
  });
});
