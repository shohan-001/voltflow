import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { createMockSupabaseClient } from './mocks/mockSupabase';

describe('Item 7a Verification: GET /api/v1/devices/:id/readings/latest contract alignment', () => {
  let app: FastifyInstance;
  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;

  const ownerId = '11111111-1111-1111-1111-111111111111';
  const nonMemberId = '22222222-2222-2222-2222-222222222222';
  const deviceId = 'e83dc1941aa4';
  const offlineEmptyDeviceId = 'aabbccddeeff';
  const unknownDeviceId = '001122334455';

  beforeAll(async () => {
    mockSupabase = createMockSupabaseClient();
    mockSupabase.store.authUsers.set(`token_${ownerId}`, { id: ownerId, email: 'owner@example.com' });
    mockSupabase.store.authUsers.set(`token_${nonMemberId}`, { id: nonMemberId, email: 'outsider@example.com' });
    mockSupabase.store.profiles.set(ownerId, { id: ownerId, full_name: 'Owner', is_admin: false });
    mockSupabase.store.profiles.set(nonMemberId, { id: nonMemberId, full_name: 'Outsider', is_admin: false });

    mockSupabase.store.devices.set(deviceId, {
      id: deviceId,
      name: 'Live Device',
      online: true,
      relay_state: 'ON',
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    });
    mockSupabase.store.devices.set(offlineEmptyDeviceId, {
      id: offlineEmptyDeviceId,
      name: 'Offline Empty Device',
      online: false,
      relay_state: 'OFF',
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    });

    mockSupabase.store.deviceMembers.set(deviceId, [
      { device_id: deviceId, user_id: ownerId, role: 'owner', status: 'approved' },
    ]);
    mockSupabase.store.deviceMembers.set(offlineEmptyDeviceId, [
      { device_id: offlineEmptyDeviceId, user_id: ownerId, role: 'owner', status: 'approved' },
    ]);

    mockSupabase.store.readingsRaw.push({
      device_id: deviceId,
      received_at: '2026-11-27T10:00:00.000Z',
      seq: 1,
      voltage: 230.5,
      current: 2.0,
      frequency: 50.0,
      active_power: 461.0,
      apparent_power: 461.0,
      reactive_power: 0.0,
      power_factor: 1.0,
      active_energy: 12.34,
      reactive_energy: 0.1,
      relay: 'ON',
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
      corsOriginsList: ['http://localhost:5173'],
    };

    app = await buildApp({ env, supabaseClient: mockSupabase.client as any });
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/devices/:id/readings/latest returns 200 with latest reading when present', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/devices/${deviceId}/readings/latest`,
      headers: { authorization: `Bearer token_${ownerId}` },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.deviceId).toBe(deviceId);
    expect(body.vRms).toBe(230.5);
    expect(body.activePowerW).toBe(461.0);
  });

  it('GET /api/v1/devices/:id/readings/latest returns 404 NO_READING (handled route) when offline device has no readings', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/devices/${offlineEmptyDeviceId}/readings/latest`,
      headers: { authorization: `Bearer token_${ownerId}` },
    });

    expect(res.statusCode).toBe(404);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('NO_READING');
  });

  it('returns identical 403 FORBIDDEN for non-member on real device and unknown device (no existence leak)', async () => {
    const resNonMember = await app.inject({
      method: 'GET',
      url: `/api/v1/devices/${deviceId}/readings/latest`,
      headers: { authorization: `Bearer token_${nonMemberId}` },
    });
    const resUnknown = await app.inject({
      method: 'GET',
      url: `/api/v1/devices/${unknownDeviceId}/readings/latest`,
      headers: { authorization: `Bearer token_${nonMemberId}` },
    });

    expect(resNonMember.statusCode).toBe(403);
    expect(resUnknown.statusCode).toBe(403);
    expect(JSON.parse(resNonMember.body)).toEqual(JSON.parse(resUnknown.body));
  });

  it('enforces per-route rate limit (429 TOO_MANY_REQUESTS)', async () => {
    let hit429 = false;
    for (let i = 0; i < 65; i++) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/devices/${deviceId}/readings/latest`,
        headers: { authorization: `Bearer token_${ownerId}` },
      });
      if (res.statusCode === 429) {
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
  });
});
