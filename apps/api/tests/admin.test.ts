import { beforeEach, describe, expect, it } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { hashClaimCode, normalizeClaimCode } from '../src/utils/claimCode';
import { createMockSupabaseClient } from './mocks/mockSupabase';

describe('Admin Endpoints (/api/v1/admin/devices)', () => {
  const pepper = 'test_secret_pepper_min_32_characters_for_hmac';
  const existingDeviceId = '001122334455';
  const newDeviceId = 'aabbccddeeff';

  const adminToken = 'token-admin-uuid';
  const nonAdminToken = 'token-user-uuid';
  const adminId = '99999999-9999-9999-9999-999999999999';
  const nonAdminId = '88888888-8888-8888-8888-888888888888';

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

  beforeEach(async () => {
    mockSupabase = createMockSupabaseClient();

    // Setup Auth Users
    mockSupabase.store.authUsers.set(adminToken, { id: adminId, email: 'admin@smartmeter.ceb.lk' });
    mockSupabase.store.authUsers.set(nonAdminToken, { id: nonAdminId, email: 'student@university.ac.lk' });

    // Setup Profiles (Admin vs Normal)
    mockSupabase.store.profiles.set(adminId, { id: adminId, full_name: 'CEB Admin', is_admin: true });
    mockSupabase.store.profiles.set(nonAdminId, { id: nonAdminId, full_name: 'Regular Student', is_admin: false });

    // Setup Existing Device
    mockSupabase.store.devices.set(existingDeviceId, {
      id: existingDeviceId,
      name: 'Substation Outlet',
      location_tag: 'Sector A',
      tariff_per_kwh_lkr: 42.0,
      max_members: 5,
      online: true,
      relay_state: 'ON',
      owner_id: null,
    });
    mockSupabase.store.deviceSecrets.set(existingDeviceId, {
      device_id: existingDeviceId,
      claim_code_hash: hashClaimCode(normalizeClaimCode('AAAAA-BBBBB'), pepper),
    });

    app = await buildApp({
      env,
      supabaseClient: mockSupabase.client,
    });
    await app.ready();
  });

  describe('Authorization Checks', () => {
    it('returns 403 FORBIDDEN when regular user accesses admin create endpoint', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/devices',
        headers: { authorization: `Bearer ${nonAdminToken}` },
        payload: {
          deviceId: newDeviceId,
          customName: 'Unauthorized Create',
        },
      });

      expect(res.statusCode).toBe(403);
      const body = JSON.parse(res.body);
      expect(body.error.code).toBe('FORBIDDEN');
    });

    it('returns 403 FORBIDDEN when regular user accesses admin list endpoint', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/devices',
        headers: { authorization: `Bearer ${nonAdminToken}` },
      });

      expect(res.statusCode).toBe(403);
    });

    it('returns 403 FORBIDDEN when regular user accesses admin patch endpoint', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/devices/${existingDeviceId}`,
        headers: { authorization: `Bearer ${nonAdminToken}` },
        payload: { maxMembers: 10 },
      });

      expect(res.statusCode).toBe(403);
    });

    it('returns 403 FORBIDDEN when regular user accesses admin rotate endpoint', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/devices/${existingDeviceId}/claim-code/rotate`,
        headers: { authorization: `Bearer ${nonAdminToken}` },
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe('Device Provisioning (POST /api/v1/admin/devices)', () => {
    it('provisions a new device, hashes the code, and returns the plaintext claim code ONCE', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/devices',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          deviceId: newDeviceId,
          customName: 'Main Switchboard Meter',
          locationTag: 'Building 1',
          tariffPerKwhLkr: 50.0,
          maxMembers: 10,
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.body);
      expect(body.deviceId).toBe(newDeviceId);
      expect(body.customName).toBe('Main Switchboard Meter');
      expect(body.maxMembers).toBe(10);
      expect(body.claimCode).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}$/);

      // Verify stored secret is a hash, NOT plaintext
      const storedSecret = mockSupabase.store.deviceSecrets.get(newDeviceId);
      expect(storedSecret).toBeDefined();
      expect(storedSecret.claim_code_hash).toMatch(/^hmac-sha256\$[0-9a-f]{64}$/);
      expect(storedSecret.claim_code_hash).not.toContain(body.claimCode);
    });

    it('returns 409 if deviceId already exists', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/devices',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          deviceId: existingDeviceId,
          customName: 'Duplicate Device',
        },
      });

      expect(res.statusCode).toBe(409);
      const body = JSON.parse(res.body);
      expect(body.error.code).toBe('DEVICE_EXISTS');
    });

    it('returns 400 for invalid deviceId format', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/devices',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          deviceId: 'invalid-mac-hex',
          customName: 'Invalid Device',
        },
      });

      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.body);
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Device Fleet Inspection (GET /api/v1/admin/devices)', () => {
    it('returns fleet list with member counts', async () => {
      mockSupabase.store.deviceMembers.set(existingDeviceId, [
        { device_id: existingDeviceId, user_id: 'user-1', role: 'member', status: 'approved' },
        { device_id: existingDeviceId, user_id: 'user-2', role: 'member', status: 'pending' },
      ]);

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/devices',
        headers: { authorization: `Bearer ${adminToken}` },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      expect(Array.isArray(body)).toBe(true);
      expect(body.length).toBe(1);
      expect(body[0].deviceId).toBe(existingDeviceId);
      expect(body[0].customName).toBe('Substation Outlet');
      expect(body[0].memberCount).toBe(1);
    });
  });

  describe('Device Modification (PATCH /api/v1/admin/devices/:id)', () => {
    it('calls set_max_members RPC and updates metadata', async () => {
      mockSupabase.store.rpcResponses.set('set_max_members', 'UPDATED');

      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/devices/${existingDeviceId}`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          customName: 'Renamed Substation Outlet',
          maxMembers: 15,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      expect(body.deviceId).toBe(existingDeviceId);
      expect(body.customName).toBe('Renamed Substation Outlet');
      expect(body.maxMembers).toBe(15);
    });

    it('maps BELOW_CURRENT_MEMBERS error to 409 Conflict', async () => {
      mockSupabase.store.rpcResponses.set('set_max_members', 'BELOW_CURRENT_MEMBERS');

      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/devices/${existingDeviceId}`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          maxMembers: 1,
        },
      });

      expect(res.statusCode).toBe(409);
      const body = JSON.parse(res.body);
      expect(body.error.code).toBe('BELOW_CURRENT_MEMBERS');
    });

    it('returns 404 DEVICE_NOT_FOUND when updating a non-existent device', async () => {
      const missingDeviceId = 'ffffffffffff';
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/devices/${missingDeviceId}`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          customName: 'Non Existent Device',
          maxMembers: 10,
        },
      });

      expect(res.statusCode).toBe(404);
      const body = JSON.parse(res.body);
      expect(body.error.code).toBe('DEVICE_NOT_FOUND');
      expect(body.error.message).toBe('Device not found');
    });
  });

  describe('Claim Code Rotation (POST /api/v1/admin/devices/:id/claim-code/rotate)', () => {
    it('admin can rotate claim code and receives new plaintext code', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/devices/${existingDeviceId}/claim-code/rotate`,
        headers: { authorization: `Bearer ${adminToken}` },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      expect(body.deviceId).toBe(existingDeviceId);
      expect(body.claimCode).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}$/);

      const updatedSecret = mockSupabase.store.deviceSecrets.get(existingDeviceId);
      expect(updatedSecret.claim_code_hash).not.toBe(
        hashClaimCode(normalizeClaimCode('AAAAA-BBBBB'), pepper)
      );
    });
  });
});
