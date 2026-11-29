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
  const applicantToken = 'token-applicant-uuid';
  const nonMemberToken = 'token-nonmember-uuid';
  const ownerId = '11111111-1111-1111-1111-111111111111';
  const memberId = '22222222-2222-2222-2222-222222222222';
  const applicantId = '33333333-3333-3333-3333-333333333333';
  const nonMemberId = '55555555-5555-5555-5555-555555555555';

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
    mockSupabase.store.authUsers.set(applicantToken, { id: applicantId, email: 'applicant@test.lk' });
    mockSupabase.store.authUsers.set(nonMemberToken, { id: nonMemberId, email: 'nonmember@test.lk' });

    // Setup Profiles
    mockSupabase.store.profiles.set(ownerId, { id: ownerId, full_name: 'Owner User', is_admin: false });
    mockSupabase.store.profiles.set(memberId, { id: memberId, full_name: 'Member User', is_admin: false });
    mockSupabase.store.profiles.set(applicantId, { id: applicantId, full_name: 'Applicant User', is_admin: false });
    mockSupabase.store.profiles.set(nonMemberId, { id: nonMemberId, full_name: 'Non Member User', is_admin: false });

    // Setup Device & Secrets
    mockSupabase.store.devices.set(testDeviceId, {
      id: testDeviceId,
      name: 'Lab Socket',
      location_tag: 'Lab Bench 1',
      tariff_per_kwh_lkr: 42.0,
      owner_id: ownerId,
      max_members: 5,
      online: true,
      relay_state: 'ON',
      claimed_at: '2026-11-10T00:00:00.000Z',
      last_seen_at: '2026-11-10T00:00:00.000Z',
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

  describe('PATCH /api/v1/devices/:id (Owner Settings Update)', () => {
    it('allows approved owner to update device settings and returns full approved device shape', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/devices/${testDeviceId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          customName: 'Kitchen Power Socket',
          locationTag: 'Kitchen Counter',
          tariffPerKwhLkr: 68.5,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);

      expect(body).toEqual({
        deviceId: testDeviceId,
        customName: 'Kitchen Power Socket',
        locationTag: 'Kitchen Counter',
        isOnline: true,
        relayState: 'ON',
        tariffPerKwhLkr: 68.5,
        maxMembers: 5,
        memberRole: 'owner',
        memberStatus: 'approved',
        claimedAt: '2026-11-10T00:00:00.000Z',
        lastSeenAt: '2026-11-10T00:00:00.000Z',
        lastTelemetryAt: null,
      });

      // Verify DB was updated
      const updated = mockSupabase.store.devices.get(testDeviceId);
      expect(updated.name).toBe('Kitchen Power Socket');
      expect(updated.location_tag).toBe('Kitchen Counter');
      expect(updated.tariff_per_kwh_lkr).toBe(68.5);
    });

    it('returns exact approved device shape with NO unexpected fields', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/devices/${testDeviceId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          customName: 'Renamed Device',
        },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      const expectedKeys = [
        'claimedAt',
        'customName',
        'deviceId',
        'isOnline',
        'lastSeenAt',
        'lastTelemetryAt',
        'locationTag',
        'maxMembers',
        'memberRole',
        'memberStatus',
        'relayState',
        'tariffPerKwhLkr',
      ].sort();

      expect(Object.keys(body).sort()).toEqual(expectedKeys);
    });

    it('allows owner to update individual optional fields (partial update)', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/devices/${testDeviceId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          tariffPerKwhLkr: 52.75,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      expect(body.tariffPerKwhLkr).toBe(52.75);
      expect(body.customName).toBe('Lab Socket');
    });

    it('rejects update with 403 when caller is a regular approved member (not owner)', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/devices/${testDeviceId}`,
        headers: { authorization: `Bearer ${memberToken}` },
        payload: {
          customName: 'Hacked Name',
        },
      });

      expect(res.statusCode).toBe(403);
      const body = JSON.parse(res.body);
      expect(body.error.code).toBe('FORBIDDEN');
      expect(body.error.message).toBe('Only the approved device owner can update device settings');
    });

    it('rejects update with 403 when caller is a pending applicant', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/devices/${testDeviceId}`,
        headers: { authorization: `Bearer ${applicantToken}` },
        payload: {
          customName: 'Pending Update',
        },
      });

      expect(res.statusCode).toBe(403);
      const body = JSON.parse(res.body);
      expect(body.error.code).toBe('FORBIDDEN');
      expect(body.error.message).toBe('Only the approved device owner can update device settings');
    });

    it('rejects update with 403 for non-members and never leaks device existence', async () => {
      // Non-member on existing device -> 403
      const resExisting = await app.inject({
        method: 'PATCH',
        url: `/api/v1/devices/${testDeviceId}`,
        headers: { authorization: `Bearer ${nonMemberToken}` },
        payload: {
          customName: 'Stranger Edit',
        },
      });
      expect(resExisting.statusCode).toBe(403);
      const bodyExisting = JSON.parse(resExisting.body);
      expect(bodyExisting.error.code).toBe('FORBIDDEN');

      // Non-member on non-existent device -> still 403 (does NOT return 404)
      const resUnknown = await app.inject({
        method: 'PATCH',
        url: '/api/v1/devices/999999999999',
        headers: { authorization: `Bearer ${nonMemberToken}` },
        payload: {
          customName: 'Probe Edit',
        },
      });
      expect(resUnknown.statusCode).toBe(403);
      const bodyUnknown = JSON.parse(resUnknown.body);
      expect(bodyUnknown.error.code).toBe('FORBIDDEN');
    });

    it('returns 404 when approved owner calls update on an unknown/missing device record', async () => {
      const orphanDeviceId = 'ffffffffffff';
      // Register caller as owner in device_members for orphanDeviceId
      const members = mockSupabase.store.deviceMembers.get(orphanDeviceId) || [];
      members.push({
        device_id: orphanDeviceId,
        user_id: ownerId,
        role: 'owner',
        status: 'approved',
      });
      mockSupabase.store.deviceMembers.set(orphanDeviceId, members);

      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/devices/${orphanDeviceId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          customName: 'Orphan Device',
        },
      });

      expect(res.statusCode).toBe(404);
      const body = JSON.parse(res.body);
      expect(body.error.code).toBe('DEVICE_NOT_FOUND');
    });

    describe('Validation Constraints', () => {
      it('rejects empty customName with 400', async () => {
        const res = await app.inject({
          method: 'PATCH',
          url: `/api/v1/devices/${testDeviceId}`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: { customName: '' },
        });
        expect(res.statusCode).toBe(400);
        const body = JSON.parse(res.body);
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });

      it('rejects customName exceeding 100 characters with 400', async () => {
        const res = await app.inject({
          method: 'PATCH',
          url: `/api/v1/devices/${testDeviceId}`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: { customName: 'a'.repeat(101) },
        });
        expect(res.statusCode).toBe(400);
        const body = JSON.parse(res.body);
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });

      it('rejects locationTag exceeding 50 characters with 400', async () => {
        const res = await app.inject({
          method: 'PATCH',
          url: `/api/v1/devices/${testDeviceId}`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: { locationTag: 'a'.repeat(51) },
        });
        expect(res.statusCode).toBe(400);
        const body = JSON.parse(res.body);
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });

      it('rejects negative tariffPerKwhLkr with 400', async () => {
        const res = await app.inject({
          method: 'PATCH',
          url: `/api/v1/devices/${testDeviceId}`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: { tariffPerKwhLkr: -0.01 },
        });
        expect(res.statusCode).toBe(400);
        const body = JSON.parse(res.body);
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });

      it('rejects tariffPerKwhLkr greater than 1000 with 400', async () => {
        const res = await app.inject({
          method: 'PATCH',
          url: `/api/v1/devices/${testDeviceId}`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: { tariffPerKwhLkr: 1000.01 },
        });
        expect(res.statusCode).toBe(400);
        const body = JSON.parse(res.body);
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });

      it('rejects tariffPerKwhLkr with more than two decimal places with 400', async () => {
        const res = await app.inject({
          method: 'PATCH',
          url: `/api/v1/devices/${testDeviceId}`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: { tariffPerKwhLkr: 42.125 },
        });
        expect(res.statusCode).toBe(400);
        const body = JSON.parse(res.body);
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });

      it('rejects empty payload when no fields are provided with 400', async () => {
        const res = await app.inject({
          method: 'PATCH',
          url: `/api/v1/devices/${testDeviceId}`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: {},
        });
        expect(res.statusCode).toBe(400);
        const body = JSON.parse(res.body);
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });

      it('rejects unknown fields (e.g. maxMembers, hackerField) with 400', async () => {
        const resMaxMembers = await app.inject({
          method: 'PATCH',
          url: `/api/v1/devices/${testDeviceId}`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: {
            customName: 'Allowed Name',
            maxMembers: 10,
          },
        });
        expect(resMaxMembers.statusCode).toBe(400);
        const bodyMax = JSON.parse(resMaxMembers.body);
        expect(bodyMax.error.code).toBe('VALIDATION_ERROR');

        const resUnknown = await app.inject({
          method: 'PATCH',
          url: `/api/v1/devices/${testDeviceId}`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: {
            customName: 'Allowed Name',
            unknownProperty: 'test',
          },
        });
        expect(resUnknown.statusCode).toBe(400);
        const bodyUnknown = JSON.parse(resUnknown.body);
        expect(bodyUnknown.error.code).toBe('VALIDATION_ERROR');
      });

      it('rejects malformed device ID format in URL path with 400', async () => {
        const res = await app.inject({
          method: 'PATCH',
          url: '/api/v1/devices/invalid-not-12-hex',
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: { customName: 'Valid Name' },
        });
        expect(res.statusCode).toBe(400);
        const body = JSON.parse(res.body);
        expect(body.error.code).toBe('INVALID_PARAMETER');
      });
    });
  });
});
