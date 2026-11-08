import { beforeEach, describe, expect, it } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { hashClaimCode, normalizeClaimCode } from '../src/utils/claimCode';
import { createMockSupabaseClient } from './mocks/mockSupabase';

describe('Device & Member Moderation Endpoints', () => {
  const pepper = 'test_secret_pepper_min_32_characters_for_hmac';
  const testDeviceId = 'a0b7651234ab';
  const validCode = '4M6K8-9PQ2Z';
  const validHash = hashClaimCode(normalizeClaimCode(validCode), pepper);

  const ownerToken = 'token-owner-uuid';
  const memberToken = 'token-member-uuid';
  const ownerId = '11111111-1111-1111-1111-111111111111';
  const memberId = '22222222-2222-2222-2222-222222222222';
  const applicantId = '33333333-3333-3333-3333-333333333333';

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
    mockSupabase.store.authUsers.set(ownerToken, { id: ownerId, email: 'owner@test.lk' });
    mockSupabase.store.authUsers.set(memberToken, { id: memberId, email: 'member@test.lk' });

    // Setup Profiles
    mockSupabase.store.profiles.set(ownerId, { id: ownerId, full_name: 'Owner User', is_admin: false });
    mockSupabase.store.profiles.set(memberId, { id: memberId, full_name: 'Member User', is_admin: false });

    // Setup Device & Secrets
    mockSupabase.store.devices.set(testDeviceId, {
      id: testDeviceId,
      name: 'Lab Socket',
      owner_id: ownerId,
      max_members: 5,
    });
    mockSupabase.store.deviceSecrets.set(testDeviceId, {
      device_id: testDeviceId,
      claim_code_hash: validHash,
    });

    // Setup Memberships
    mockSupabase.store.deviceMembers.set(testDeviceId, [
      { device_id: testDeviceId, user_id: ownerId, role: 'owner', status: 'approved' },
      { device_id: testDeviceId, user_id: memberId, role: 'member', status: 'approved' },
      { device_id: testDeviceId, user_id: applicantId, role: 'member', status: 'pending' },
    ]);

    app = await buildApp({
      env,
      supabaseClient: mockSupabase.client,
    });
    await app.ready();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/devices',
    });
    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('allows authenticated user to join device with valid claim code', async () => {
    mockSupabase.store.rpcResponses.set('join_device', 'PENDING');

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/devices/join',
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        deviceId: testDeviceId,
        claimCode: validCode,
      },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.deviceId).toBe(testDeviceId);
    expect(body.status).toBe('pending');
  });

  it('returns caller devices list on GET /api/v1/devices', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/devices',
      headers: { authorization: `Bearer ${memberToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBe(1);
    expect(body[0].deviceId).toBe(testDeviceId);
    expect(body[0].memberRole).toBe('member');
  });

  it('denies non-owner from viewing member management list with 403', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/devices/${testDeviceId}/members`,
      headers: { authorization: `Bearer ${memberToken}` },
    });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('allows approved owner to view device members', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/devices/${testDeviceId}/members`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBe(3);
  });

  it('denies non-owner on approve, reject, remove, and rotate with 403', async () => {
    // 1. Approve
    const resApprove = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${testDeviceId}/members/${applicantId}/approve`,
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(resApprove.statusCode).toBe(403);

    // 2. Reject
    const resReject = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${testDeviceId}/members/${applicantId}/reject`,
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(resReject.statusCode).toBe(403);

    // 3. Remove
    const resRemove = await app.inject({
      method: 'DELETE',
      url: `/api/v1/devices/${testDeviceId}/members/${applicantId}`,
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(resRemove.statusCode).toBe(403);

    // 4. Rotate
    const resRotate = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${testDeviceId}/claim-code/rotate`,
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(resRotate.statusCode).toBe(403);
  });

  it('allows owner to approve, reject, and remove members', async () => {
    // Approve
    mockSupabase.store.rpcResponses.set('approve_member', 'APPROVED');
    const resApprove = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${testDeviceId}/members/${applicantId}/approve`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(resApprove.statusCode).toBe(200);

    // Reject
    mockSupabase.store.rpcResponses.set('reject_member', 'REJECTED');
    const resReject = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${testDeviceId}/members/${applicantId}/reject`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(resReject.statusCode).toBe(200);

    // Remove
    mockSupabase.store.rpcResponses.set('remove_member', 'REMOVED');
    const resRemove = await app.inject({
      method: 'DELETE',
      url: `/api/v1/devices/${testDeviceId}/members/${applicantId}`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(resRemove.statusCode).toBe(200);
  });

  it('allows owner to rotate claim code and returns plaintext code ONCE', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/devices/${testDeviceId}/claim-code/rotate`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.deviceId).toBe(testDeviceId);
    expect(body.claimCode).toBeDefined();
    expect(body.claimCode).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}$/);
  });

  it('pending or rejected user gets only minimal fields from GET /devices while approved user gets full details', async () => {
    const applicantToken = 'token-applicant-uuid';
    const approvedSecondDeviceId = 'b1c2d3e4f5a6';

    mockSupabase.store.authUsers.set(applicantToken, { id: applicantId, email: 'applicant@test.lk' });
    mockSupabase.store.profiles.set(applicantId, { id: applicantId, full_name: 'Applicant User', is_admin: false });

    // Setup second device where applicant is APPROVED
    mockSupabase.store.devices.set(approvedSecondDeviceId, {
      id: approvedSecondDeviceId,
      name: 'Approved Room Socket',
      location_tag: 'Room 101',
      online: true,
      relay_state: 'ON',
      tariff_per_kwh_lkr: 45.0,
      max_members: 10,
    });

    // Applicant has 2 memberships: pending on testDeviceId, approved on approvedSecondDeviceId
    mockSupabase.store.deviceMembers.set(approvedSecondDeviceId, [
      { device_id: approvedSecondDeviceId, user_id: applicantId, role: 'member', status: 'approved' },
    ]);

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/devices',
      headers: { authorization: `Bearer ${applicantToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBe(2);

    const pendingDevice = body.find((d: any) => d.deviceId === testDeviceId);
    const approvedDevice = body.find((d: any) => d.deviceId === approvedSecondDeviceId);

    // Pending membership returns ONLY minimal fields
    expect(pendingDevice).toEqual({
      deviceId: testDeviceId,
      memberRole: 'member',
      memberStatus: 'pending',
    });
    expect(pendingDevice.customName).toBeUndefined();
    expect(pendingDevice.isOnline).toBeUndefined();
    expect(pendingDevice.relayState).toBeUndefined();
    expect(pendingDevice.locationTag).toBeUndefined();

    // Approved membership returns full device details
    expect(approvedDevice.deviceId).toBe(approvedSecondDeviceId);
    expect(approvedDevice.customName).toBe('Approved Room Socket');
    expect(approvedDevice.locationTag).toBe('Room 101');
    expect(approvedDevice.isOnline).toBe(true);
    expect(approvedDevice.relayState).toBe('ON');
    expect(approvedDevice.tariffPerKwhLkr).toBe(45.0);
    expect(approvedDevice.memberStatus).toBe('approved');
  });

  it('resolves emails for more than 60 users via getUserById in GET /devices/:id/members', async () => {
    const largeMemberList: any[] = [
      { device_id: testDeviceId, user_id: ownerId, role: 'owner', status: 'approved' },
    ];

    for (let i = 0; i < 70; i++) {
      const uid = `user-bulk-${i}`;
      largeMemberList.push({
        device_id: testDeviceId,
        user_id: uid,
        role: 'member',
        status: 'approved',
        requested_at: new Date().toISOString(),
      });
      mockSupabase.store.authUsers.set(uid, { id: uid, email: `bulk${i}@test.lk` });
      mockSupabase.store.profiles.set(uid, { id: uid, full_name: `Bulk Member ${i}` });
    }

    mockSupabase.store.deviceMembers.set(testDeviceId, largeMemberList);

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/devices/${testDeviceId}/members`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.length).toBe(71);

    // Verify email resolution on members beyond index 60
    const sampleMember = body.find((m: any) => m.userId === 'user-bulk-65');
    expect(sampleMember).toBeDefined();
    expect(sampleMember.email).toBe('bulk65@test.lk');
    expect(sampleMember.fullName).toBe('Bulk Member 65');
  });

  it('enforces rate limiting on POST /api/v1/devices/join after failed attempts', async () => {
    // 10 failed attempts for this user and device
    for (let i = 0; i < 10; i++) {
      const resFail = await app.inject({
        method: 'POST',
        url: '/api/v1/devices/join',
        headers: { authorization: `Bearer ${memberToken}` },
        payload: {
          deviceId: testDeviceId,
          claimCode: 'WRONG-CODE',
        },
      });
      expect(resFail.statusCode).toBe(401);
    }

    // 11th attempt is rate limited (429) before claim code verification
    const resBlocked = await app.inject({
      method: 'POST',
      url: '/api/v1/devices/join',
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        deviceId: testDeviceId,
        claimCode: validCode,
      },
    });

    expect(resBlocked.statusCode).toBe(429);
    const body = JSON.parse(resBlocked.body);
    expect(body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
