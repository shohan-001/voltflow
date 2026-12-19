import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FastifyInstance } from 'fastify';
import {
  AdminDeviceSummarySchema,
  AdminRegisterDeviceResponseSchema,
  AdminUpdateDeviceResponseSchema,
  DeviceMemberSchema,
  DeviceSchema,
  ErrorResponseSchema,
  HealthCheckResponseSchema,
  JoinDeviceResponseSchema,
  MemberActionResponseSchema,
  MinimalDeviceMembershipSchema,
  RegisterResponseSchema,
  RelayCommandActorSchema,
  RelayCommandAuditItemSchema,
  RelayCommandAuditListResponseSchema,
  RelayCommandResponseSchema,
  RotateClaimCodeResponseSchema,
} from '@smartmeter/shared';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { createMockSupabaseClient } from './mocks/mockSupabase';
import { hashClaimCode } from '../src/utils/claimCode';

describe('Strict Contract & Schema Validation Suite', () => {
  let app: FastifyInstance;
  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;

  const pepper = 'test_pepper_at_least_32_characters_long_for_security';
  const adminId = '11111111-1111-1111-1111-111111111111';
  const ownerId = '22222222-2222-2222-2222-222222222222';
  const memberId = '33333333-3333-3333-3333-333333333333';
  const applicantId = '44444444-4444-4444-4444-444444444444';

  const testDeviceId = 'aabbccddeeff';
  const testClaimCode = '23456-789AB';
  const testClaimCodeHash = hashClaimCode('23456789AB', pepper);

  beforeAll(async () => {
    mockSupabase = createMockSupabaseClient();

    // Auth Users (Tokens)
    mockSupabase.store.authUsers.set(`token_${adminId}`, { id: adminId, email: 'admin@example.com' });
    mockSupabase.store.authUsers.set(`token_${ownerId}`, { id: ownerId, email: 'owner@example.com' });
    mockSupabase.store.authUsers.set(`token_${memberId}`, { id: memberId, email: 'member@example.com' });
    mockSupabase.store.authUsers.set(`token_${applicantId}`, { id: applicantId, email: 'applicant@example.com' });

    // Profiles
    mockSupabase.store.profiles.set(adminId, { id: adminId, full_name: 'Admin User', is_admin: true });
    mockSupabase.store.profiles.set(ownerId, { id: ownerId, full_name: 'Owner User', is_admin: false });
    mockSupabase.store.profiles.set(memberId, { id: memberId, full_name: 'Member User', is_admin: false });
    mockSupabase.store.profiles.set(applicantId, { id: applicantId, full_name: 'Applicant User', is_admin: false });

    // Seed test device
    mockSupabase.store.devices.set(testDeviceId, {
      id: testDeviceId,
      name: 'Contract Test Meter',
      location_tag: 'Lab Bench 1',
      tariff_per_kwh_lkr: 42.0,
      max_members: 5,
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      claimed_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
    });

    mockSupabase.store.deviceSecrets.set(testDeviceId, {
      device_id: testDeviceId,
      claim_code_hash: testClaimCodeHash,
    });

    mockSupabase.store.deviceMembers.set(testDeviceId, [
      {
        device_id: testDeviceId,
        user_id: ownerId,
        role: 'owner',
        status: 'approved',
        requested_at: new Date().toISOString(),
        decided_at: new Date().toISOString(),
        decided_by: ownerId,
      },
      {
        device_id: testDeviceId,
        user_id: memberId,
        role: 'member',
        status: 'approved',
        requested_at: new Date().toISOString(),
        decided_at: new Date().toISOString(),
        decided_by: ownerId,
      },
      {
        device_id: testDeviceId,
        user_id: applicantId,
        role: 'member',
        status: 'pending',
        requested_at: new Date().toISOString(),
        decided_at: null,
        decided_by: null,
      },
    ]);

    const testEnv: EnvConfig = {
      PORT: 4002,
      NODE_ENV: 'test',
      SUPABASE_URL: 'http://localhost:54321',
      SUPABASE_SERVICE_ROLE_KEY: 'mock_service_key',
      CLAIM_CODE_PEPPER: pepper,
      CORS_ORIGINS: '*',
      REQUIRE_EMAIL_CONFIRMATION: false,
      TRUST_PROXY_HOPS: 0,
      corsOriginsList: ['*'],
    };

    app = await buildApp({
      supabaseClient: mockSupabase.client,
      env: testEnv,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /healthz', () => {
    it('matches HealthCheckResponseSchema (strict)', async () => {
      const res = await app.inject({ method: 'GET', url: '/healthz' });
      expect(res.statusCode).toBe(200);
      const parsed = HealthCheckResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.status).toBe('ok');
      expect(parsed.ingestHealthy).toBe(true);
      expect(parsed.build).toEqual({
        commit: process.env.GIT_COMMIT?.trim() || 'unknown',
        builtAt: process.env.BUILD_TIME?.trim() || 'unknown',
      });
    });

    it('exposes GIT_COMMIT and BUILD_TIME env overrides when set', async () => {
      const prevCommit = process.env.GIT_COMMIT;
      const prevBuiltAt = process.env.BUILD_TIME;
      process.env.GIT_COMMIT = 'deadbeef1234';
      process.env.BUILD_TIME = '2026-11-27T17:30:00Z';
      try {
        const res = await app.inject({ method: 'GET', url: '/healthz' });
        expect(res.statusCode).toBe(200);
        const parsed = HealthCheckResponseSchema.strict().parse(JSON.parse(res.body));
        expect(parsed.build).toEqual({
          commit: 'deadbeef1234',
          builtAt: '2026-11-27T17:30:00Z',
        });
      } finally {
        if (prevCommit === undefined) delete process.env.GIT_COMMIT;
        else process.env.GIT_COMMIT = prevCommit;
        if (prevBuiltAt === undefined) delete process.env.BUILD_TIME;
        else process.env.BUILD_TIME = prevBuiltAt;
      }
    });
  });

  describe('POST /api/v1/auth/register', () => {
    it('matches RegisterResponseSchema (strict) on owner creation', async () => {
      mockSupabase.store.rpcResponses.set('join_device', 'OWNER_CREATED');
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'newowner@example.com',
          password: 'ValidPassword123!',
          fullName: 'New Owner',
          deviceId: testDeviceId,
          claimCode: testClaimCode,
        },
      });

      expect(res.statusCode).toBe(201);
      const parsed = RegisterResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.status).toBe('owner');
      expect(parsed.userId).toBeDefined();
    });

    it('matches RegisterResponseSchema (strict) on pending member signup', async () => {
      mockSupabase.store.rpcResponses.set('join_device', 'PENDING');
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'pendinguser@example.com',
          password: 'ValidPassword123!',
          fullName: 'Pending Applicant',
          deviceId: testDeviceId,
          claimCode: testClaimCode,
        },
      });

      expect(res.statusCode).toBe(201);
      const parsed = RegisterResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.status).toBe('pending');
    });

    it('matches ErrorResponseSchema (strict) on invalid claim code (401)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'test401@example.com',
          password: 'ValidPassword123!',
          fullName: 'Test User',
          deviceId: testDeviceId,
          claimCode: '99999-99999',
        },
      });

      expect(res.statusCode).toBe(401);
      const parsed = ErrorResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('matches ErrorResponseSchema (strict) on validation error (400)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'invalid-email',
          password: '123',
          fullName: '',
          deviceId: 'bad',
          claimCode: 'bad',
        },
      });

      expect(res.statusCode).toBe(400);
      const parsed = ErrorResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /api/v1/devices/join', () => {
    it('matches JoinDeviceResponseSchema (strict) when claiming as owner', async () => {
      mockSupabase.store.rpcResponses.set('join_device', 'OWNER_CREATED');
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/devices/join',
        headers: { authorization: `Bearer token_${ownerId}` },
        payload: {
          deviceId: testDeviceId,
          claimCode: testClaimCode,
        },
      });

      expect(res.statusCode).toBe(200);
      const parsed = JoinDeviceResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.deviceId).toBe(testDeviceId);
      expect(parsed.role).toBe('owner');
      expect(parsed.status).toBe('approved');
    });

    it('matches JoinDeviceResponseSchema (strict) when joining as pending member', async () => {
      mockSupabase.store.rpcResponses.set('join_device', 'PENDING');
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/devices/join',
        headers: { authorization: `Bearer token_${memberId}` },
        payload: {
          deviceId: testDeviceId,
          claimCode: testClaimCode,
        },
      });

      expect(res.statusCode).toBe(200);
      const parsed = JoinDeviceResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.role).toBe('member');
      expect(parsed.status).toBe('pending');
    });

    it('matches ErrorResponseSchema (strict) on wrong claim code (401)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/devices/join',
        headers: { authorization: `Bearer token_${memberId}` },
        payload: {
          deviceId: testDeviceId,
          claimCode: '88888-88888',
        },
      });

      expect(res.statusCode).toBe(401);
      const parsed = ErrorResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('GET /api/v1/devices', () => {
    it('matches UserDeviceSchema (strict) for both approved and pending devices', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/devices',
        headers: { authorization: `Bearer token_${ownerId}` },
      });

      expect(res.statusCode).toBe(200);
      const items = JSON.parse(res.body);
      expect(Array.isArray(items)).toBe(true);

      for (const item of items) {
        if (item.memberStatus === 'approved') {
          DeviceSchema.strict().parse(item);
        } else {
          MinimalDeviceMembershipSchema.strict().parse(item);
        }
      }
    });

    it('matches ErrorResponseSchema (strict) on missing authorization (401)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/devices',
      });

      expect(res.statusCode).toBe(401);
      const parsed = ErrorResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('PATCH /api/v1/devices/:id', () => {
    it('matches DeviceSchema (strict) on successful owner update (200)', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/devices/${testDeviceId}`,
        headers: { authorization: `Bearer token_${ownerId}` },
        payload: {
          customName: 'Updated Contract Meter',
          locationTag: 'Bench 2',
          tariffPerKwhLkr: 48.75,
        },
      });

      expect(res.statusCode).toBe(200);
      const parsed = DeviceSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.deviceId).toBe(testDeviceId);
      expect(parsed.customName).toBe('Updated Contract Meter');
      expect(parsed.locationTag).toBe('Bench 2');
      expect(parsed.tariffPerKwhLkr).toBe(48.75);
      expect(parsed.memberRole).toBe('owner');
      expect(parsed.memberStatus).toBe('approved');
    });

    it('matches ErrorResponseSchema (strict) when non-owner updates settings (403)', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/devices/${testDeviceId}`,
        headers: { authorization: `Bearer token_${memberId}` },
        payload: {
          customName: 'Unauthorized Update',
        },
      });

      expect(res.statusCode).toBe(403);
      const parsed = ErrorResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.error.code).toBe('FORBIDDEN');
    });

    it('matches ErrorResponseSchema (strict) on validation failure (400)', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/devices/${testDeviceId}`,
        headers: { authorization: `Bearer token_${ownerId}` },
        payload: {
          tariffPerKwhLkr: 9999,
        },
      });

      expect(res.statusCode).toBe(400);
      const parsed = ErrorResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/v1/devices/:id/members', () => {
    it('matches DeviceMemberSchema (strict) for all member items', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/devices/${testDeviceId}/members`,
        headers: { authorization: `Bearer token_${ownerId}` },
      });

      expect(res.statusCode).toBe(200);
      const items = JSON.parse(res.body);
      expect(Array.isArray(items)).toBe(true);

      for (const member of items) {
        DeviceMemberSchema.strict().parse(member);
      }
    });

    it('matches ErrorResponseSchema (strict) when non-owner accesses members (403)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/devices/${testDeviceId}/members`,
        headers: { authorization: `Bearer token_${memberId}` },
      });

      expect(res.statusCode).toBe(403);
      const parsed = ErrorResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.error.code).toBe('FORBIDDEN');
    });
  });

  describe('Member Moderation Actions', () => {
    it('POST /approve matches MemberActionResponseSchema (strict)', async () => {
      mockSupabase.store.rpcResponses.set('approve_member', 'APPROVED');
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${testDeviceId}/members/${applicantId}/approve`,
        headers: { authorization: `Bearer token_${ownerId}` },
      });

      expect(res.statusCode).toBe(200);
      const parsed = MemberActionResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.message).toContain('approved');
    });

    it('POST /reject matches MemberActionResponseSchema (strict)', async () => {
      mockSupabase.store.rpcResponses.set('reject_member', 'REJECTED');
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${testDeviceId}/members/${applicantId}/reject`,
        headers: { authorization: `Bearer token_${ownerId}` },
      });

      expect(res.statusCode).toBe(200);
      const parsed = MemberActionResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.message).toContain('rejected');
    });

    it('DELETE /:userId matches MemberActionResponseSchema (strict)', async () => {
      mockSupabase.store.rpcResponses.set('remove_member', 'REMOVED');
      const res = await app.inject({
        method: 'DELETE',
        url: `/api/v1/devices/${testDeviceId}/members/${memberId}`,
        headers: { authorization: `Bearer token_${ownerId}` },
      });

      expect(res.statusCode).toBe(200);
      const parsed = MemberActionResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.message).toContain('removed');
    });
  });

  describe('POST /api/v1/devices/:id/claim-code/rotate (Owner)', () => {
    it('matches RotateClaimCodeResponseSchema (strict)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${testDeviceId}/claim-code/rotate`,
        headers: { authorization: `Bearer token_${ownerId}` },
      });

      expect(res.statusCode).toBe(200);
      const parsed = RotateClaimCodeResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.deviceId).toBe(testDeviceId);
      expect(parsed.claimCode).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}$/);
    });
  });

  describe('Admin Endpoints (/api/v1/admin/devices)', () => {
    const adminDeviceId = '1234567890ab';

    it('POST /api/v1/admin/devices matches AdminRegisterDeviceResponseSchema (strict)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/devices',
        headers: { authorization: `Bearer token_${adminId}` },
        payload: {
          deviceId: adminDeviceId,
          customName: 'Admin Provisioned Outlet',
          locationTag: 'Server Room',
          tariffPerKwhLkr: 45.0,
          maxMembers: 10,
        },
      });

      expect(res.statusCode).toBe(201);
      const parsed = AdminRegisterDeviceResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.deviceId).toBe(adminDeviceId);
      expect(parsed.customName).toBe('Admin Provisioned Outlet');
      expect(parsed.maxMembers).toBe(10);
      expect(parsed.claimCode).toBeDefined();
    });

    it('GET /api/v1/admin/devices matches AdminDeviceSummarySchema (strict)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/devices',
        headers: { authorization: `Bearer token_${adminId}` },
      });

      expect(res.statusCode).toBe(200);
      const fleet = JSON.parse(res.body);
      expect(Array.isArray(fleet)).toBe(true);
      for (const dev of fleet) {
        AdminDeviceSummarySchema.strict().parse(dev);
      }
    });

    it('PATCH /api/v1/admin/devices/:id matches AdminUpdateDeviceResponseSchema (strict)', async () => {
      mockSupabase.store.rpcResponses.set('set_max_members', 'UPDATED');
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/devices/${testDeviceId}`,
        headers: { authorization: `Bearer token_${adminId}` },
        payload: {
          customName: 'Updated Custom Name',
          maxMembers: 8,
        },
      });

      expect(res.statusCode).toBe(200);
      const parsed = AdminUpdateDeviceResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.deviceId).toBe(testDeviceId);
      expect(parsed.customName).toBe('Updated Custom Name');
    });

    it('PATCH /api/v1/admin/devices/:id matches ErrorResponseSchema (strict) on 404', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/api/v1/admin/devices/000000000000',
        headers: { authorization: `Bearer token_${adminId}` },
        payload: {
          customName: 'Ghost Device',
        },
      });

      expect(res.statusCode).toBe(404);
      const parsed = ErrorResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.error.code).toBe('DEVICE_NOT_FOUND');
    });

    it('POST /api/v1/admin/devices/:id/claim-code/rotate matches RotateClaimCodeResponseSchema (strict)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/devices/${testDeviceId}/claim-code/rotate`,
        headers: { authorization: `Bearer token_${adminId}` },
      });

      expect(res.statusCode).toBe(200);
      const parsed = RotateClaimCodeResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.deviceId).toBe(testDeviceId);
      expect(parsed.claimCode).toBeDefined();
    });

    it('POST /api/v1/devices/:id/relay matches RelayCommandResponseSchema (strict) when command resolves', async () => {
      // Mock mqttClient and telemetryIngest resolution
      (app as any).mqttClient = {
        connected: true,
        publish: vi.fn(async () => {}),
      };

      const ingest = (app as any).telemetryIngest;
      // Pre-set in-memory state to online
      ingest.deviceStates.set(testDeviceId, {
        online: true,
        relayState: 'ON',
        lastSeenAt: new Date(),
        lastTelemetryAt: new Date(),
        lastDbTouchAt: Date.now(),
      });

      // Emulate confirmation trigger
      setTimeout(() => {
        ingest.emitRelay(testDeviceId, 'OFF');
      }, 50);

      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/devices/${testDeviceId}/relay`,
        headers: { authorization: `Bearer token_${ownerId}` },
        payload: { relayState: 'OFF' },
      });

      expect(res.statusCode).toBe(200);
      const parsed = RelayCommandResponseSchema.strict().parse(JSON.parse(res.body));
      expect(parsed.deviceId).toBe(testDeviceId);
      expect(parsed.relayState).toBe('OFF');
      expect(parsed.status).toBe('confirmed');
      expect(typeof parsed.latencyMs).toBe('number');
    });

    it('GET /api/v1/devices/:id/relay-commands matches RelayCommandAuditListResponseSchema (strict)', async () => {
      mockSupabase.store.relayCommands.set('cmd-audit-1', {
        id: '99999999-9999-9999-9999-999999999999',
        device_id: testDeviceId,
        requested_by: ownerId,
        target: 'ON',
        status: 'confirmed',
        created_at: new Date().toISOString(),
        resolved_at: new Date().toISOString(),
      });

      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/devices/${testDeviceId}/relay-commands`,
        headers: { authorization: `Bearer token_${memberId}` },
      });

      expect(res.statusCode).toBe(200);
      const rawBody = JSON.parse(res.body);
      const parsed = RelayCommandAuditListResponseSchema.strict().parse(rawBody);
      expect(parsed.commands).toBeInstanceOf(Array);
      expect(parsed.commands.length).toBeGreaterThanOrEqual(1);
      for (const cmd of rawBody.commands) {
        RelayCommandAuditItemSchema.strict().parse(cmd);
        RelayCommandActorSchema.strict().parse(cmd.actor);
      }
      expect(parsed.commands[0].target).toBe('ON');
      expect(parsed.commands[0].status).toBe('confirmed');
      expect(parsed.commands[0].actor).toEqual({
        name: 'Owner User',
        isYou: false,
        role: 'owner',
      });
      expect(res.body).not.toContain('requestedBy');
      expect(res.body).not.toContain(ownerId);
      expect(res.body).not.toContain('owner@example.com');
    });

    it('429 response body adheres strictly to ErrorResponseSchema with NO top-level statusCode property', async () => {
      // Trigger 429 via auth/register IP rate limiter (5 req / min)
      for (let i = 0; i < 5; i++) {
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/register',
          payload: {
            email: `limit-${i}@example.com`,
            password: 'ValidPassword123!',
            fullName: 'Test User',
            deviceId: 'aabbccddeeff',
            claimCode: 'ABCDEFGHJK',
          },
        });
      }

      const res429 = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'limit-excess@example.com',
          password: 'ValidPassword123!',
          fullName: 'Test User',
          deviceId: 'aabbccddeeff',
          claimCode: 'ABCDEFGHJK',
        },
      });

      expect(res429.statusCode).toBe(429);
      const parsedBody = JSON.parse(res429.body);

      // Must validate against ErrorResponseSchema strictly
      const validated = ErrorResponseSchema.strict().parse(parsedBody);
      expect(['TOO_MANY_REQUESTS', 'RATE_LIMIT_EXCEEDED']).toContain(validated.error.code);
      expect(typeof validated.error.message).toBe('string');

      // Crucial: No statusCode property leaked in JSON response body
      expect(parsedBody).not.toHaveProperty('statusCode');
    });

    it('thrown unhandled error inside a route is caught by setErrorHandler and returns standard 500 body', async () => {
      // Force an unhandled error inside an existing route
      const origFrom = mockSupabase.client.from;
      mockSupabase.client.from = vi.fn(() => {
        throw new Error('Database connection unexpectedly dropped by kernel');
      });

      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/devices/${testDeviceId}/members`,
        headers: { authorization: `Bearer token_${ownerId}` },
      });

      mockSupabase.client.from = origFrom;

      expect(res.statusCode).toBe(500);
      const parsedBody = JSON.parse(res.body);

      const validated = ErrorResponseSchema.strict().parse(parsedBody);
      expect(validated.error.code).toBe('INTERNAL_SERVER_ERROR');
      expect(validated.error.message).toBe('An unexpected server error occurred');
      expect(parsedBody).not.toHaveProperty('statusCode');
    });

    it('authenticated route returns 503 AUTH_UNAVAILABLE strictly matching ErrorResponseSchema when upstream auth fails', async () => {
      const origGetUser = mockSupabase.client.auth.getUser;
      // Mock upstream 503 failure from Supabase Auth
      mockSupabase.client.auth.getUser = vi.fn().mockResolvedValue({
        data: { user: null },
        error: { message: 'Database connection failure', status: 503 },
      });

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/devices',
        headers: { authorization: 'Bearer some_unauthenticated_token_here' },
      });

      mockSupabase.client.auth.getUser = origGetUser;

      expect(res.statusCode).toBe(503);
      const parsedBody = JSON.parse(res.body);
      const validated = ErrorResponseSchema.strict().parse(parsedBody);
      expect(validated.error.code).toBe('AUTH_UNAVAILABLE');
      expect(typeof validated.error.message).toBe('string');
      expect(parsedBody).not.toHaveProperty('statusCode');
    });

    it('authenticated route returns 401 UNAUTHORIZED strictly matching ErrorResponseSchema when token is invalid', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/devices',
        headers: { authorization: 'Bearer invalid-token' },
      });

      expect(res.statusCode).toBe(401);
      const parsedBody = JSON.parse(res.body);
      const validated = ErrorResponseSchema.strict().parse(parsedBody);
      expect(validated.error.code).toBe('UNAUTHORIZED');
      expect(typeof validated.error.message).toBe('string');
      expect(parsedBody).not.toHaveProperty('statusCode');
    });
  });
});
