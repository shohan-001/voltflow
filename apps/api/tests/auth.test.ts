import { beforeEach, describe, expect, it } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { hashClaimCode, normalizeClaimCode } from '../src/utils/claimCode';
import { InMemoryDeviceRateLimiter } from '../src/utils/rateLimiter';
import { createMockSupabaseClient, MockSupabaseStore } from './mocks/mockSupabase';

describe('Auth & Registration Endpoints', () => {
  const pepper = 'test_secret_pepper_min_32_characters_for_hmac';
  const testDeviceId = 'a0b7651234ab';
  const validCode = '23456-789AB';
  const validHash = hashClaimCode(normalizeClaimCode(validCode), pepper);

  const env: EnvConfig = {
    PORT: 4000,
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
    CLAIM_CODE_PEPPER: pepper,
    CORS_ORIGINS: 'http://localhost:5173',
    TRUST_PROXY_HOPS: 0,
    REQUIRE_EMAIL_CONFIRMATION: false,
    corsOriginsList: ['http://localhost:5173'],
  };

  let app: FastifyInstance;
  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  let rateLimiter: InMemoryDeviceRateLimiter;

  beforeEach(async () => {
    rateLimiter = new InMemoryDeviceRateLimiter(10, 3600 * 1000);
    mockSupabase = createMockSupabaseClient();

    // Seed mock device and claim code hash
    mockSupabase.store.devices.set(testDeviceId, {
      id: testDeviceId,
      name: 'Workshop Outlet',
      owner_id: null,
    });
    mockSupabase.store.deviceSecrets.set(testDeviceId, {
      device_id: testDeviceId,
      claim_code_hash: validHash,
    });

    app = await buildApp({
      env,
      supabaseClient: mockSupabase.client,
      deviceRateLimiter: rateLimiter,
    });
    await app.ready();
  });

  it('registers user and claims device as owner (happy path)', async () => {
    mockSupabase.store.rpcResponses.set('join_device', 'OWNER_CREATED');

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'kasun@test.lk',
        password: 'ValidPassword123!',
        fullName: 'Kasun Perera',
        deviceId: testDeviceId,
        claimCode: validCode,
      },
    });

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body);
    expect(body.status).toBe('owner');
    expect(body.userId).toBeDefined();
  });

  it('registers user as pending applicant when device is already owned', async () => {
    mockSupabase.store.rpcResponses.set('join_device', 'PENDING');

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'nimal@test.lk',
        password: 'ValidPassword123!',
        fullName: 'Nimal Silva',
        deviceId: testDeviceId,
        claimCode: validCode,
      },
    });

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body);
    expect(body.status).toBe('pending');
    expect(body.userId).toBeDefined();
  });

  it('returns identical 401 response for unknown device and wrong claim code', async () => {
    // 1. Unknown device ID
    const resUnknown = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'user1@test.lk',
        password: 'ValidPassword123!',
        fullName: 'Test User',
        deviceId: '000000000000',
        claimCode: validCode,
      },
    });

    // 2. Known device ID with wrong claim code
    const resWrongCode = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'user2@test.lk',
        password: 'ValidPassword123!',
        fullName: 'Test User',
        deviceId: testDeviceId,
        claimCode: 'WRONG-CODE1',
      },
    });

    expect(resUnknown.statusCode).toBe(401);
    expect(resWrongCode.statusCode).toBe(401);

    const bodyUnknown = JSON.parse(resUnknown.body);
    const bodyWrong = JSON.parse(resWrongCode.body);

    expect(bodyUnknown).toEqual(bodyWrong);
    expect(bodyUnknown.error.code).toBe('INVALID_CREDENTIALS');
    expect(bodyUnknown.error.message).toBe('Invalid device ID or claim code');
  });

  it('deletes created auth user (rollback) when join_device fails', async () => {
    mockSupabase.store.rpcResponses.set('join_device', 'PENDING_LIMIT_REACHED');

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'overflow@test.lk',
        password: 'ValidPassword123!',
        fullName: 'Overflow Applicant',
        deviceId: testDeviceId,
        claimCode: validCode,
      },
    });

    expect(res.statusCode).toBe(409);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('PENDING_LIMIT_REACHED');

    // Assert that the newly provisioned user was deleted via admin.deleteUser
    expect(mockSupabase.store.deletedUsers.length).toBe(1);
  });

  it('returns 409 when email is already registered', async () => {
    // Seed existing user
    mockSupabase.store.authUsers.set('existing-user-id', {
      id: 'existing-user-id',
      email: 'taken@test.lk',
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'taken@test.lk',
        password: 'ValidPassword123!',
        fullName: 'Duplicate User',
        deviceId: testDeviceId,
        claimCode: validCode,
      },
    });

    expect(res.statusCode).toBe(409);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('USER_ALREADY_EXISTS');
  });

  it('triggers device rate limiter after 10 attempts', async () => {
    // Record 10 failures for this IP and device
    for (let i = 0; i < 10; i++) {
      rateLimiter.recordFailure(`127.0.0.1:${testDeviceId}`, testDeviceId);
    }

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'ratelimit@test.lk',
        password: 'ValidPassword123!',
        fullName: 'Rate Limited',
        deviceId: testDeviceId,
        claimCode: validCode,
      },
    });

    expect(res.statusCode).toBe(429);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('DEVICE_RATE_LIMIT_EXCEEDED');
  });
});
