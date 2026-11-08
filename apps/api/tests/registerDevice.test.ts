import { describe, expect, it, beforeEach } from 'vitest';
import { runRegisterDevice } from '../scripts/register-device';
import { createMockSupabaseClient } from './mocks/mockSupabase';
import { hashClaimCode, normalizeClaimCode } from '../src/utils/claimCode';

describe('Device Registration CLI (register-device.ts)', () => {
  const pepper = 'test_secret_pepper_min_32_characters_for_hmac';
  const projectRef = 'xyzprojectref123';
  const defaultEnv = {
    NODE_ENV: 'test',
    SUPABASE_URL: `https://${projectRef}.supabase.co`,
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    CLAIM_CODE_PEPPER: pepper,
  };

  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  let outLines: string[];
  let errLines: string[];

  const customOut = (msg: string) => outLines.push(msg);
  const customErr = (msg: string) => errLines.push(msg);

  beforeEach(() => {
    mockSupabase = createMockSupabaseClient();
    outLines = [];
    errLines = [];

    // Prepopulate an existing device
    const existingId = '112233445566';
    mockSupabase.store.devices.set(existingId, {
      id: existingId,
      name: 'Existing Outlet',
      location_tag: 'Hallway',
      tariff_per_kwh_lkr: 42.0,
      max_members: 5,
      online: false,
      relay_state: 'ON',
      owner_id: null,
    });
    mockSupabase.store.deviceSecrets.set(existingId, {
      device_id: existingId,
      claim_code_hash: hashClaimCode(normalizeClaimCode('AAAAA-BBBBB'), pepper),
    });
  });

  it('successfully provisions a new device with valid 12-hex ID and prints claim code once in box', async () => {
    const code = await runRegisterDevice(
      [
        '--id',
        'AABBCCDDEEFF',
        '--name',
        'Lab 3 North Outlet',
        '--location',
        'Engineering Building',
        '--confirm-project',
        projectRef,
      ],
      {
        supabase: mockSupabase.client,
        env: defaultEnv,
        out: customOut,
        errOut: customErr,
      }
    );

    expect(code).toBe(0);
    expect(errLines).toHaveLength(0);

    // Device stored normalized to lowercase
    const stored = mockSupabase.store.devices.get('aabbccddeeff');
    expect(stored).toBeDefined();
    expect(stored.name).toBe('Lab 3 North Outlet');
    expect(stored.location_tag).toBe('Engineering Building');

    // Secret hash stored
    const secret = mockSupabase.store.deviceSecrets.get('aabbccddeeff');
    expect(secret).toBeDefined();
    expect(secret.claim_code_hash).toBeDefined();

    // Check output contains formatted box and EMQX checklist
    const fullOut = outLines.join('\n');
    expect(fullOut).toContain('CLAIM CODE:');
    expect(fullOut).toContain('+--------------------------------------------------------------+');
    expect(fullOut).toContain('WILL NEVER BE SHOWN AGAIN');
    expect(fullOut).toContain('EMQX Cloud Console -> Access Control');
    expect(fullOut).toContain('meter-aabbccddeeff');

    // Claim code should appear only once in the box
    const claimCodeMatches = fullOut.match(/CLAIM CODE:\s*([2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5})/g);
    expect(claimCodeMatches).toHaveLength(1);
  });

  it('rejects invalid device ID formats and shows MAC address derivation guide', async () => {
    const invalidIds = ['xyz', 'AABBCCDDEE', '12:34:56:78:9A:BC', 'zzzzzzzzzzzz'];

    for (const badId of invalidIds) {
      errLines = [];
      outLines = [];

      const code = await runRegisterDevice(
        ['--id', badId, '--name', 'Test', '--confirm-project', projectRef],
        {
          supabase: mockSupabase.client,
          env: defaultEnv,
          out: customOut,
          errOut: customErr,
        }
      );

      expect(code).toBe(1);
      const fullErr = errLines.join('\n');
      expect(fullErr).toContain('Device ID must be exactly 12 hexadecimal characters');
      expect(fullErr).toContain('WiFi.macAddress()');
      expect(fullErr).toContain("'AA:BB:CC:DD:EE:FF' -> 'aabbccddeeff'");
    }
  });

  it('rejects when device already exists with 409 DEVICE_EXISTS', async () => {
    const code = await runRegisterDevice(
      ['--id', '112233445566', '--name', 'Duplicate Outlet', '--confirm-project', projectRef],
      {
        supabase: mockSupabase.client,
        env: defaultEnv,
        out: customOut,
        errOut: customErr,
      }
    );

    expect(code).toBe(1);
    expect(errLines.join('\n')).toContain('DEVICE_EXISTS');
  });

  it('refuses to run if --confirm-project is missing or does not match SUPABASE_URL', async () => {
    // Missing --confirm-project
    const missingCode = await runRegisterDevice(
      ['--id', 'aabbccddeeff', '--name', 'Test'],
      {
        supabase: mockSupabase.client,
        env: defaultEnv,
        out: customOut,
        errOut: customErr,
      }
    );
    expect(missingCode).toBe(1);
    expect(errLines.join('\n')).toContain('--confirm-project <project-ref> is REQUIRED');

    // Wrong project ref
    errLines = [];
    const wrongCode = await runRegisterDevice(
      ['--id', 'aabbccddeeff', '--name', 'Test', '--confirm-project', 'otherproject'],
      {
        supabase: mockSupabase.client,
        env: defaultEnv,
        out: customOut,
        errOut: customErr,
      }
    );
    expect(wrongCode).toBe(1);
    expect(errLines.join('\n')).toContain("Target database does not match --confirm-project 'otherproject'");
  });

  it('refuses to run in production without --i-know-this-is-production', async () => {
    const prodEnv = { ...defaultEnv, NODE_ENV: 'production' };

    const code = await runRegisterDevice(
      ['--id', 'aabbccddeeff', '--name', 'Test', '--confirm-project', projectRef],
      {
        supabase: mockSupabase.client,
        env: prodEnv,
        out: customOut,
        errOut: customErr,
      }
    );

    expect(code).toBe(1);
    expect(errLines.join('\n')).toContain('Pass --i-know-this-is-production to proceed');
  });

  it('rotates claim code for an existing device when --rotate-code is provided', async () => {
    const existingId = '112233445566';
    const oldHash = mockSupabase.store.deviceSecrets.get(existingId).claim_code_hash;

    const code = await runRegisterDevice(
      ['--id', existingId, '--rotate-code', '--confirm-project', projectRef],
      {
        supabase: mockSupabase.client,
        env: defaultEnv,
        out: customOut,
        errOut: customErr,
      }
    );

    expect(code).toBe(0);
    const newHash = mockSupabase.store.deviceSecrets.get(existingId).claim_code_hash;
    expect(newHash).not.toBe(oldHash);

    const fullOut = outLines.join('\n');
    expect(fullOut).toContain(`Successfully rotated claim code for device: ${existingId}`);
    expect(fullOut).toContain('CLAIM CODE:');
  });
});
