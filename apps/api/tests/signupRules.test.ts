import { describe, expect, it } from 'vitest';
import {
  RegisterRequestSchema,
  JoinDeviceRequestSchema,
  isValidClaimCodeFormat,
  normalizeClaimCode,
} from '@smartmeter/shared';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { createMockSupabaseClient } from './mocks/mockSupabase';
import { hashClaimCode } from '../src/utils/claimCode';

const testEnv: EnvConfig = {
  PORT: 4001,
  NODE_ENV: 'test',
  SUPABASE_URL: 'http://localhost:54321',
  SUPABASE_SERVICE_ROLE_KEY: 'mock_service_key',
  CLAIM_CODE_PEPPER: 'test_pepper_at_least_32_characters_long_for_security',
  CORS_ORIGINS: '*',
  REQUIRE_EMAIL_CONFIRMATION: false,
  TRUST_PROXY_HOPS: 0,
  corsOriginsList: ['*'],
};

describe('Signup & Registration Input Rules', () => {
  const validBase = {
    email: 'user@example.com',
    password: 'ValidPassword123!',
    fullName: 'Alice Walker',
    deviceId: 'aabbccddeeff',
    claimCode: '23456-789AB',
  };

  describe('Email Rules', () => {
    it('trims and lowercases valid email', () => {
      const parsed = RegisterRequestSchema.parse({
        ...validBase,
        email: '   Alice.Smith@Example.COM   ',
      });
      expect(parsed.email).toBe('alice.smith@example.com');
    });

    it('rejects invalid email formats', () => {
      const res = RegisterRequestSchema.safeParse({
        ...validBase,
        email: 'not-an-email',
      });
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.flatten().fieldErrors.email).toBeDefined();
      }
    });

    it('rejects email exceeding 254 characters', () => {
      const longEmail = 'a'.repeat(245) + '@example.com'; // > 254 chars
      expect(longEmail.length).toBeGreaterThan(254);
      const res = RegisterRequestSchema.safeParse({
        ...validBase,
        email: longEmail,
      });
      expect(res.success).toBe(false);
    });
  });

  describe('Password Rules', () => {
    it('rejects passwords shorter than 8 characters', () => {
      const res = RegisterRequestSchema.safeParse({
        ...validBase,
        password: 'short',
      });
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.flatten().fieldErrors.password?.[0]).toContain('at least 8 characters');
      }
    });

    it('accepts valid passwords within 8-72 bytes', () => {
      const res = RegisterRequestSchema.safeParse({
        ...validBase,
        password: 'ValidPassword123!',
      });
      expect(res.success).toBe(true);
    });

    it('rejects a 73-byte password built from multi-byte characters', () => {
      // In UTF-8, 'é' is 2 bytes. 71 ASCII chars ('a') + 'é' = 72 characters, but 73 bytes!
      const password73Bytes = 'a'.repeat(71) + 'é';
      expect(password73Bytes.length).toBe(72); // character count <= 72
      expect(Buffer.byteLength(password73Bytes, 'utf8')).toBe(73); // byte count 73

      const res = RegisterRequestSchema.safeParse({
        ...validBase,
        password: password73Bytes,
      });
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.flatten().fieldErrors.password?.[0]).toContain('cannot exceed 72 bytes');
      }
    });

    it('accepts a 72-byte password built from multi-byte characters', () => {
      // 70 ASCII chars ('a') + 'é' (2 bytes) = 72 bytes
      const password72Bytes = 'a'.repeat(70) + 'é';
      expect(Buffer.byteLength(password72Bytes, 'utf8')).toBe(72);

      const res = RegisterRequestSchema.safeParse({
        ...validBase,
        password: password72Bytes,
      });
      expect(res.success).toBe(true);
    });
  });

  describe('Full Name Rules', () => {
    it('trims leading and trailing whitespace from fullName', () => {
      const parsed = RegisterRequestSchema.parse({
        ...validBase,
        fullName: '   Kasun Silva   ',
      });
      expect(parsed.fullName).toBe('Kasun Silva');
    });

    it('rejects empty or whitespace-only fullName', () => {
      const res = RegisterRequestSchema.safeParse({
        ...validBase,
        fullName: '   ',
      });
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.flatten().fieldErrors.fullName).toBeDefined();
      }
    });

    it('rejects fullName longer than 100 characters', () => {
      const res = RegisterRequestSchema.safeParse({
        ...validBase,
        fullName: 'a'.repeat(101),
      });
      expect(res.success).toBe(false);
    });
  });

  describe('Device ID Rules', () => {
    it('normalizes deviceId to lowercase', () => {
      const parsed = RegisterRequestSchema.parse({
        ...validBase,
        deviceId: 'AABBCCDDEEFF',
      });
      expect(parsed.deviceId).toBe('aabbccddeeff');
    });

    it('rejects deviceId not matching 12 hex characters', () => {
      const res = RegisterRequestSchema.safeParse({
        ...validBase,
        deviceId: 'not-hex-12',
      });
      expect(res.success).toBe(false);
    });
  });

  describe('Claim Code Rules', () => {
    it('validates 10-char codes from unambiguous alphabet (with dashes or spaces)', () => {
      expect(isValidClaimCodeFormat('23456-789AB')).toBe(true);
      expect(isValidClaimCodeFormat('23456789AB')).toBe(true);
      expect(isValidClaimCodeFormat('23456 789ab')).toBe(true);
      expect(normalizeClaimCode('23456-789AB')).toBe('23456789AB');
    });

    it('rejects codes with ambiguous characters (0, O, 1, I, L)', () => {
      expect(isValidClaimCodeFormat('01234-56789')).toBe(false);
      expect(isValidClaimCodeFormat('ABCDE-FOIL1')).toBe(false);
    });

    it('rejects raw input exceeding 16 characters', () => {
      expect(isValidClaimCodeFormat('23456-789AB-EXTRA')).toBe(false);
      const res = RegisterRequestSchema.safeParse({
        ...validBase,
        claimCode: '23456-789AB-EXTRA-LONG',
      });
      expect(res.success).toBe(false);
    });

    it('rejects codes not exactly 10 characters after normalization', () => {
      expect(isValidClaimCodeFormat('23456')).toBe(false);
      expect(isValidClaimCodeFormat('23456-789ABC')).toBe(false);
    });
  });

  describe('Route Uniformity & Anti-Enumeration (Apps/API)', () => {
    it('returns generic 401 INVALID_CREDENTIALS for malformed claim codes on POST /api/v1/auth/register', async () => {
      const mockSupabase = createMockSupabaseClient();
      const app = await buildApp({
        supabaseClient: mockSupabase.client,
        env: testEnv,
      });

      // Submit malformed claim code (e.g. contains '0' and '1' and length 5)
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          ...validBase,
          claimCode: '01OIL-BAD',
        },
      });

      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.body);
      expect(body).toEqual({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid device ID or claim code',
        },
      });
      await app.close();
    });

    it('returns generic 401 INVALID_CREDENTIALS for malformed claim codes on POST /api/v1/devices/join', async () => {
      const mockSupabase = createMockSupabaseClient();
      const userId = '00000000-0000-0000-0000-000000000001';
      mockSupabase.store.authUsers.set('user_valid_token', { id: userId, email: 'joining@example.com' });
      mockSupabase.store.profiles.set(userId, { id: userId, full_name: 'Joining User', is_admin: false });

      const app = await buildApp({
        supabaseClient: mockSupabase.client,
        env: testEnv,
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/devices/join',
        headers: { authorization: 'Bearer user_valid_token' },
        payload: {
          deviceId: 'aabbccddeeff',
          claimCode: 'INVALID-CODE-1',
        },
      });

      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.body);
      expect(body).toEqual({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid device ID or claim code',
        },
      });
      await app.close();
    });

    it('returns 400 VALIDATION_ERROR when email or password is invalid', async () => {
      const mockSupabase = createMockSupabaseClient();
      const app = await buildApp({
        supabaseClient: mockSupabase.client,
        env: testEnv,
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          ...validBase,
          email: 'invalid-email',
        },
      });

      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.body);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      await app.close();
    });
  });
});
