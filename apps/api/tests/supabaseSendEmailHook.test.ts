import { afterEach, describe, expect, it, vi } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import {
  parseStandardWebhookSecret,
  signStandardWebhook,
  verifyStandardWebhook,
  WebhookVerificationError,
} from '../src/utils/standardWebhook';
import { createMockSupabaseClient } from './mocks/mockSupabase';
import { createPinoLogger } from '../src/utils/logger';

describe('Supabase Send Email Hook & Standard Webhooks Verification', () => {
  const rawBase64Secret = Buffer.from('voltflow-webhook-test-secret-32b').toString('base64');
  const hookSecret = `v1,whsec_${rawBase64Secret}`;
  const rotatedSecret = `v1,whsec_${Buffer.from('voltflow-webhook-next-secret-32b').toString('base64')}`;

  const baseEnv: EnvConfig = {
    PORT: 4000,
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://project-ref.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
    CLAIM_CODE_PEPPER: 'test_secret_pepper_min_32_characters_for_hmac',
    CORS_ORIGINS: 'https://voltflow.isharaka.tech',
    TRUST_PROXY_HOPS: 0,
    REQUIRE_EMAIL_CONFIRMATION: false,
    EMAIL_ENABLED: false,
    RESEND_API_KEY: 're_test_mock_api_key',
    EMAIL_FROM: 'VoltFlow <no-reply@voltflow.isharaka.tech>',
    APP_BASE_URL: 'https://voltflow.isharaka.tech',
    EMAIL_DAILY_CAP: 80,
    EMAIL_PER_USER_DAILY_CAP: 10,
    SUPABASE_SEND_EMAIL_HOOK_SECRET: hookSecret,
    corsOriginsList: ['https://voltflow.isharaka.tech'],
  };

  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  describe('Standard Webhooks Utility', () => {
    it('strips v1,whsec_ prefix and rejects malformed or short secrets', () => {
      const key = parseStandardWebhookSecret(hookSecret);
      expect(key.toString('utf8')).toBe('voltflow-webhook-test-secret-32b');

      expect(() => parseStandardWebhookSecret('')).toThrow(WebhookVerificationError);
      expect(() => parseStandardWebhookSecret('v1,whsec_c2hvcnQ=')).toThrow(WebhookVerificationError);
    });

    it('verifies valid signature, supports key rotation, and rejects tampering/stale timestamps', () => {
      const nowMs = 1_760_000_000_000;
      const ts = Math.floor(nowMs / 1000);
      const rawBody = JSON.stringify({ hello: 'voltflow' });
      const webhookId = 'msg_test_001';

      const validSig = signStandardWebhook({
        webhookId,
        timestampSeconds: ts,
        rawBody,
        secret: hookSecret,
      });
      const secondSig = signStandardWebhook({
        webhookId,
        timestampSeconds: ts,
        rawBody,
        secret: rotatedSecret,
      });

      const verified = verifyStandardWebhook<{ hello: string }>({
        rawBody,
        headers: {
          'webhook-id': webhookId,
          'webhook-timestamp': String(ts),
          'webhook-signature': `${secondSig} ${validSig}`,
        },
        secret: hookSecret,
        nowMs,
      });
      expect(verified.hello).toBe('voltflow');

      // Tampered payload
      expect(() =>
        verifyStandardWebhook({
          rawBody: JSON.stringify({ hello: 'tampered' }),
          headers: {
            'webhook-id': webhookId,
            'webhook-timestamp': String(ts),
            'webhook-signature': validSig,
          },
          secret: hookSecret,
          nowMs,
        })
      ).toThrow(WebhookVerificationError);

      // Expired timestamp (> 300 s)
      expect(() =>
        verifyStandardWebhook({
          rawBody,
          headers: {
            'webhook-id': webhookId,
            'webhook-timestamp': String(ts - 301),
            'webhook-signature': signStandardWebhook({
              webhookId,
              timestampSeconds: ts - 301,
              rawBody,
              secret: hookSecret,
            }),
          },
          secret: hookSecret,
          nowMs,
        })
      ).toThrow(WebhookVerificationError);
    });
  });

  describe('POST /api/v1/webhooks/supabase/send-email', () => {
    function buildSignedRequest(payloadObj: unknown, overrideSecret = hookSecret) {
      const rawBody = JSON.stringify(payloadObj);
      const webhookId = 'wh_msg_12345';
      const ts = Math.floor(Date.now() / 1000);
      const sig = signStandardWebhook({
        webhookId,
        timestampSeconds: ts,
        rawBody,
        secret: overrideSecret,
      });
      return {
        rawBody,
        headers: {
          'content-type': 'application/json',
          'webhook-id': webhookId,
          'webhook-timestamp': String(ts),
          'webhook-signature': sig,
        },
      };
    }

    it('fails closed with 503 when hook secret is not configured', async () => {
      app = await buildApp({
        env: { ...baseEnv, SUPABASE_SEND_EMAIL_HOOK_SECRET: undefined },
        supabaseClient: createMockSupabaseClient(),
        fastifyOptions: { logger: false },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/supabase/send-email',
        headers: { 'content-type': 'application/json' },
        payload: '{}',
      });

      expect(res.statusCode).toBe(503);
    });

    it('rejects missing or invalid Standard Webhooks signatures with 401', async () => {
      app = await buildApp({
        env: baseEnv,
        supabaseClient: createMockSupabaseClient(),
        fastifyOptions: { logger: false },
      });

      const signed = buildSignedRequest(
        {
          user: { email: 'user@example.com' },
          email_data: { email_action_type: 'recovery', token_hash: 'abc123' },
        },
        rotatedSecret
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/supabase/send-email',
        headers: signed.headers,
        payload: signed.rawBody,
      });

      expect(res.statusCode).toBe(401);
    });

    it('renders recovery emails with /reset-password?token_hash=...&type=recovery and logs no secrets/PII', async () => {
      const resendCalls: Array<{ url: string; body: any }> = [];
      const logs: string[] = [];
      const loggerDest = { write: (chunk: string) => logs.push(chunk) };

      const mockFetch = vi.fn(async (url: any, init: any) => {
        resendCalls.push({ url: String(url), body: JSON.parse(init.body) });
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'resend_1' }),
          text: async () => '{}',
        } as any;
      });

      app = await buildApp({
        env: baseEnv,
        supabaseClient: createMockSupabaseClient(),
        fetchFn: mockFetch as any,
        fastifyOptions: { loggerInstance: createPinoLogger(loggerDest as any, 'info') },
      });

      const payload = {
        user: { id: 'user-1', email: 'victim@example.com' },
        email_data: {
          token: '123456',
          token_hash: 'hash_abc_987',
          redirect_to: 'https://voltflow.isharaka.tech/reset-password',
          email_action_type: 'recovery',
          site_url: 'https://voltflow.isharaka.tech',
        },
      };
      const signed = buildSignedRequest(payload);

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/supabase/send-email',
        headers: signed.headers,
        payload: signed.rawBody,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({});
      expect(resendCalls).toHaveLength(1);

      const sent = resendCalls[0].body;
      expect(sent.to).toEqual(['victim@example.com']);
      expect(sent.subject).toBe('VoltFlow: Reset your password');
      expect(sent.subject.length).toBeLessThan(70);
      expect(sent.html).toContain('https://voltflow.isharaka.tech/brand/email/logo-badge.png');
      expect(sent.html).toContain(
        'https://voltflow.isharaka.tech/reset-password?token_hash=hash_abc_987&amp;type=recovery'
      );
      expect(sent.text).toContain(
        'https://voltflow.isharaka.tech/reset-password?token_hash=hash_abc_987&type=recovery'
      );
      expect(Buffer.byteLength(sent.html, 'utf8')).toBeLessThan(100 * 1024);

      const combinedLogs = logs.join('\n');
      expect(combinedLogs).toContain('supabase_send_email_hook');
      expect(combinedLogs).not.toContain('victim@example.com');
      expect(combinedLogs).not.toContain('hash_abc_987');
      expect(combinedLogs).not.toContain(rawBase64Secret);
      expect(combinedLogs).not.toContain('re_test_mock_api_key');
    });

    it('sanitizes untrusted redirect_to origins on signup/magiclink verify URLs', async () => {
      const resendCalls: any[] = [];
      const mockFetch = vi.fn(async (_url: any, init: any) => {
        resendCalls.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ id: 'ok' }) } as any;
      });

      app = await buildApp({
        env: baseEnv,
        supabaseClient: createMockSupabaseClient(),
        fetchFn: mockFetch as any,
        fastifyOptions: { logger: false },
      });

      const signed = buildSignedRequest({
        user: { email: 'member@example.com' },
        email_data: {
          token: '999999',
          token_hash: 'signup_tok_hash',
          redirect_to: 'https://evil-phishing.example.com/steal',
          email_action_type: 'signup',
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/supabase/send-email',
        headers: signed.headers,
        payload: signed.rawBody,
      });

      expect(res.statusCode).toBe(200);
      expect(resendCalls).toHaveLength(1);
      expect(resendCalls[0].html).toContain(
        'https://project-ref.supabase.co/auth/v1/verify?token=signup_tok_hash&amp;type=signup&amp;redirect_to=https%3A%2F%2Fvoltflow.isharaka.tech%2F'
      );
      expect(resendCalls[0].html).not.toContain('evil-phishing.example.com');
    });

    it('handles Secure Email Change dual tokens cleanly and renders reauthentication + security notices', async () => {
      const resendCalls: any[] = [];
      const mockFetch = vi.fn(async (_url: any, init: any) => {
        resendCalls.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ id: 'ok' }) } as any;
      });

      app = await buildApp({
        env: baseEnv,
        supabaseClient: createMockSupabaseClient(),
        fetchFn: mockFetch as any,
        fastifyOptions: { logger: false },
      });

      // 1. Secure Email Change (2 tokens)
      const changeSigned = buildSignedRequest({
        user: { email: 'current@example.com', email_new: 'next@example.com' },
        email_data: {
          token: '111111',
          token_hash: 'hash_for_new_email',
          token_new: '222222',
          token_hash_new: 'hash_for_current_email',
          email_action_type: 'email_change',
          redirect_to: 'https://voltflow.isharaka.tech/',
        },
      });
      const res1 = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/supabase/send-email',
        headers: changeSigned.headers,
        payload: changeSigned.rawBody,
      });
      expect(res1.statusCode).toBe(200);
      expect(resendCalls).toHaveLength(2);
      expect(resendCalls[0].to).toEqual(['current@example.com']);
      expect(resendCalls[0].text).toContain('token=hash_for_current_email');
      expect(resendCalls[1].to).toEqual(['next@example.com']);
      expect(resendCalls[1].text).toContain('token=hash_for_new_email');

      // 2. Reauthentication OTP
      const reauthSigned = buildSignedRequest({
        user: { email: 'current@example.com' },
        email_data: { token: '482916', email_action_type: 'reauthentication' },
      });
      const res2 = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/supabase/send-email',
        headers: reauthSigned.headers,
        payload: reauthSigned.rawBody,
      });
      expect(res2.statusCode).toBe(200);
      expect(resendCalls[2].html).toContain('482916');

      // 3. Password changed security notice
      const pwSigned = buildSignedRequest({
        user: { email: 'current@example.com' },
        email_data: { email_action_type: 'password_changed_notification' },
      });
      const res3 = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/supabase/send-email',
        headers: pwSigned.headers,
        payload: pwSigned.rawBody,
      });
      expect(res3.statusCode).toBe(200);
      expect(resendCalls[3].subject).toBe('VoltFlow: Your password was changed');
      expect(resendCalls[3].html).toContain('https://voltflow.isharaka.tech/forgot-password');
    });

    it('returns 502 when Resend rejects delivery and keeps other JSON routes working normally', async () => {
      const mockFetch = vi.fn(async () => ({ ok: false, status: 500 }) as any);

      app = await buildApp({
        env: baseEnv,
        supabaseClient: createMockSupabaseClient(),
        fetchFn: mockFetch as any,
        fastifyOptions: { logger: false },
      });

      const signed = buildSignedRequest({
        user: { email: 'user@example.com' },
        email_data: { email_action_type: 'recovery', token_hash: 'tok1' },
      });
      const hookRes = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/supabase/send-email',
        headers: signed.headers,
        payload: signed.rawBody,
      });
      expect(hookRes.statusCode).toBe(502);

      // Verify standard JSON parsing on unrelated routes was not broken by raw buffer parser
      const regRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'content-type': 'application/json' },
        payload: { invalid: true },
      });
      expect(regRes.statusCode).toBe(400);
    });

    it('accepts realistic GoTrue recovery payloads containing empty strings and nulls for optional fields', async () => {
      const resendCalls: any[] = [];
      const mockFetch = vi.fn(async (_url: any, init: any) => {
        resendCalls.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ id: 'ok' }) } as any;
      });

      app = await buildApp({
        env: baseEnv,
        supabaseClient: createMockSupabaseClient(),
        fetchFn: mockFetch as any,
        fastifyOptions: { logger: false },
      });

      const gotrueLikePayload = buildSignedRequest({
        user: {
          id: '5408ac10-5259-4627-806a-c5a60e52015b',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'real-user@gmail.com',
          new_email: '',
          email_new: '',
          phone: '',
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: { full_name: 'Real User' },
          identities: [],
          created_at: '2026-11-01T00:00:00Z',
        },
        email_data: {
          token: '482910',
          token_hash: 'gotrue_real_hash_xyz',
          redirect_to: 'https://voltflow.isharaka.tech/reset-password',
          email_action_type: 'recovery',
          site_url: 'https://voltflow.isharaka.tech',
          token_new: '',
          token_hash_new: '',
          old_email: null,
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/supabase/send-email',
        headers: gotrueLikePayload.headers,
        payload: gotrueLikePayload.rawBody,
      });

      expect(res.statusCode).toBe(200);
      expect(resendCalls).toHaveLength(1);
      expect(resendCalls[0].html).toContain('token_hash=gotrue_real_hash_xyz&amp;type=recovery');
    });
  });
});
