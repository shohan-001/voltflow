import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { EnvConfig } from '../src/config/env';
import { createMockSupabaseClient } from './mocks/mockSupabase';
import { escapeHtml, sanitizeHeader } from '../src/services/emailTemplates';
import { EmailService } from '../src/services/emailService';
import { EmailWorker } from '../src/services/emailWorker';

describe('Email Notifications Module', () => {
  const pepper = 'test_secret_pepper_min_32_characters_for_hmac';
  const adminToken = 'token-admin-uuid';
  const userToken = 'token-user-uuid';
  const otherUserToken = 'token-other-uuid';

  const adminId = '99999999-9999-9999-9999-999999999999';
  const userId = '11111111-1111-1111-1111-111111111111';
  const otherUserId = '22222222-2222-2222-2222-222222222222';
  const deviceId = 'e83dc1941aa4';

  const baseEnv: EnvConfig = {
    PORT: 4000,
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
    CLAIM_CODE_PEPPER: pepper,
    CORS_ORIGINS: 'http://localhost:5173',
    TRUST_PROXY_HOPS: 0,
    REQUIRE_EMAIL_CONFIRMATION: false,
    EMAIL_ENABLED: true,
    RESEND_API_KEY: 're_test_mock_api_key_12345',
    EMAIL_FROM: 'VoltFlow <notifications@voltflow.isharaka.tech>',
    APP_BASE_URL: 'http://localhost:5173',
    EMAIL_DAILY_CAP: 80,
    EMAIL_PER_USER_DAILY_CAP: 10,
    corsOriginsList: ['http://localhost:5173'],
  };

  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  let app: FastifyInstance;
  let fetchMock: any;

  beforeEach(async () => {
    mockSupabase = createMockSupabaseClient();

    // Setup Auth Users
    mockSupabase.store.authUsers.set(adminToken, { id: adminId, email: 'admin@smartmeter.ceb.lk' });
    mockSupabase.store.authUsers.set(userToken, { id: userId, email: 'student1@university.ac.lk' });
    mockSupabase.store.authUsers.set(otherUserToken, { id: otherUserId, email: 'student2@university.ac.lk' });

    // Setup direct user lookups by ID
    mockSupabase.store.authUsers.set(adminId, { id: adminId, email: 'admin@smartmeter.ceb.lk' });
    mockSupabase.store.authUsers.set(userId, { id: userId, email: 'student1@university.ac.lk' });
    mockSupabase.store.authUsers.set(otherUserId, { id: otherUserId, email: 'student2@university.ac.lk' });

    // Setup Profiles
    mockSupabase.store.profiles.set(adminId, { id: adminId, full_name: 'Admin User', is_admin: true });
    mockSupabase.store.profiles.set(userId, { id: userId, full_name: 'Student One', is_admin: false });
    mockSupabase.store.profiles.set(otherUserId, { id: otherUserId, full_name: 'Student Two', is_admin: false });

    // Setup Device
    mockSupabase.store.devices.set(deviceId, {
      id: deviceId,
      name: 'Bench Meter 1',
      location_tag: 'Lab B',
      owner_id: userId,
      online: true,
      relay_state: 'ON',
      max_members: 5,
    });

    // Mock global fetch for Resend API
    fetchMock = vi.fn(async (url: any, opts: any) => {
      if (typeof url === 'string' && url.includes('api.resend.com/emails')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'resend_email_id_123' }),
          text: async () => JSON.stringify({ id: 'resend_email_id_123' }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
    });
    vi.stubGlobal('fetch', fetchMock);

    app = await buildApp({
      env: baseEnv,
      supabaseClient: mockSupabase.client,
    });
    await app.ready();
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
    vi.restoreAllMocks();
  });

  describe('Template Security & Sanitization', () => {
    it('escapes HTML special characters to prevent HTML/XSS injection', () => {
      const malicious = '<script>alert("xss")</script> & "quotes" \'single\'';
      const escaped = escapeHtml(malicious);
      expect(escaped).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &quot;quotes&quot; &#39;single&#39;');
      expect(escaped).not.toContain('<script>');
    });

    it('sanitizes headers by stripping CRLF characters to prevent header injection', () => {
      const injection = 'VoltFlow Notification\r\nBcc: hacker@bad.com\r\nSubject: Pwned';
      const sanitized = sanitizeHeader(injection);
      expect(sanitized).toBe('VoltFlow Notification Bcc: hacker@bad.com Subject: Pwned');
      expect(sanitized).not.toContain('\r');
      expect(sanitized).not.toContain('\n');
    });
  });

  describe('Notification Preferences API', () => {
    it('GET /api/v1/me/notification-prefs returns system defaults if no prefs recorded', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/me/notification-prefs',
        headers: { authorization: `Bearer ${userToken}` },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.joinRequests).toBe(true);
      expect(body.membershipDecisions).toBe(true);
      expect(body.alertsCritical).toBe(true);
      expect(body.alertsWarning).toBe(false);
      expect(body.offlineAlerts).toBe(true);
      expect(body.announcements).toBe(true);
    });

    it('PUT /api/v1/me/notification-prefs updates preferences and returns updated row', async () => {
      const updateRes = await app.inject({
        method: 'PUT',
        url: '/api/v1/me/notification-prefs',
        headers: { authorization: `Bearer ${userToken}` },
        payload: {
          alertsWarning: true,
          announcements: false,
        },
      });

      expect(updateRes.statusCode).toBe(200);
      const updated = updateRes.json();
      expect(updated.alertsWarning).toBe(true);
      expect(updated.announcements).toBe(false);
      expect(updated.alertsCritical).toBe(true);

      // Verify GET returns the new values
      const getRes = await app.inject({
        method: 'GET',
        url: '/api/v1/me/notification-prefs',
        headers: { authorization: `Bearer ${userToken}` },
      });
      expect(getRes.json().alertsWarning).toBe(true);
      expect(getRes.json().announcements).toBe(false);
    });

    it('PUT /api/v1/me/notification-prefs rejects empty body', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/api/v1/me/notification-prefs',
        headers: { authorization: `Bearer ${userToken}` },
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });
  });

  describe('Admin Announcements API', () => {
    it('rejects non-admin users with 403 FORBIDDEN', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/announcements',
        headers: { authorization: `Bearer ${userToken}` },
        payload: {
          subject: 'Maintenance Notice',
          body: 'Grid power down tonight.',
          audience: 'all',
          confirm: false,
        },
      });
      expect(res.statusCode).toBe(403);
    });

    it('supports dry-run mode (confirm: false) calculating recipient count', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/announcements',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          subject: 'Campus Power Cut',
          body: 'Power outage planned for Sunday 2pm-4pm.',
          audience: 'all',
          confirm: false,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.dryRun).toBe(true);
      expect(body.recipientCount).toBeGreaterThanOrEqual(1);
      expect(typeof body.estimatedDaysToDeliver).toBe('number');
    });

    it('creates announcement and enqueues outbox entries on confirm: true', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/announcements',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          subject: 'Campus Power Cut Confirmed',
          body: 'Power outage planned for Sunday 2pm-4pm.',
          audience: 'all',
          confirm: true,
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.status).toBe('queued');
      expect(body.announcementId).toBeDefined();

      // Verify list endpoint returns the announcement
      const listRes = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/announcements',
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(listRes.statusCode).toBe(200);
      const list = listRes.json().announcements;
      expect(list.length).toBeGreaterThan(0);
      expect(list[0].subject).toBe('Campus Power Cut Confirmed');
    });
  });

  describe('EmailService & Outbox Enqueueing', () => {
    it('prevents duplicate enqueueing via deduplication keys', async () => {
      const emailService = new EmailService({
        supabase: mockSupabase.client,
        logger: app.log,
      });

      // Enqueue join request
      const first = await emailService.enqueueJoinRequestDigest({
        ownerId: userId,
        deviceId,
        deviceName: 'Bench Meter 1',
        waitingCount: 1,
      });
      expect(first).toBe(true);

      // Enqueue duplicate join request immediately
      const second = await emailService.enqueueJoinRequestDigest({
        ownerId: userId,
        deviceId,
        deviceName: 'Bench Meter 1',
        waitingCount: 2,
      });
      // Should be deduplicated
      expect(second).toBe(false);
    });
  });

  describe('EmailWorker Processing & Rate Limits', () => {
    it('does not send any HTTP requests if EMAIL_ENABLED=false', async () => {
      const worker = new EmailWorker({
        supabase: mockSupabase.client,
        logger: app.log,
        emailEnabled: false,
        resendApiKey: 'key',
        emailFrom: 'test@example.com',
        appBaseUrl: 'http://localhost:5173',
      });

      // Add a pending email to outbox
      mockSupabase.store.emailOutbox.set('item-1', {
        id: 'item-1',
        user_id: userId,
        kind: 'announcement',
        payload: { subject: 'Disabled Test', body: 'Hello' },
        status: 'queued',
        attempts: 0,
        send_after: new Date().toISOString(),
        created_at: new Date().toISOString(),
      });

      await worker.processOutboxBatch();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('delivers queued email via Resend and updates outbox status to sent', async () => {
      const worker = new EmailWorker({
        supabase: mockSupabase.client,
        logger: app.log,
        emailEnabled: true,
        resendApiKey: 're_test_mock_api_key_12345',
        emailFrom: 'VoltFlow <notifications@voltflow.isharaka.tech>',
        appBaseUrl: 'http://localhost:5173',
      });

      mockSupabase.store.emailOutbox.set('item-success', {
        id: 'item-success',
        user_id: userId,
        kind: 'membership_approved',
        payload: { deviceName: 'Bench Meter 1' },
        status: 'queued',
        attempts: 0,
        send_after: new Date().toISOString(),
        created_at: new Date().toISOString(),
      });

      await worker.processOutboxBatch();

      expect(fetchMock).toHaveBeenCalled();
      const updated = mockSupabase.store.emailOutbox.get('item-success');
      expect(updated.status).toBe('sent');
      expect(updated.sent_at).toBeDefined();
    });

    it('respects user preferences and skips warning alerts when alerts_warning is false', async () => {
      const worker = new EmailWorker({
        supabase: mockSupabase.client,
        logger: app.log,
        emailEnabled: true,
        resendApiKey: 're_test_mock_api_key_12345',
        emailFrom: 'VoltFlow <notifications@voltflow.isharaka.tech>',
        appBaseUrl: 'http://localhost:5173',
      });

      // Default user preference has alertsWarning: false
      mockSupabase.store.emailOutbox.set('item-warning-alert', {
        id: 'item-warning-alert',
        user_id: userId,
        kind: 'alert',
        payload: { severity: 'warning', deviceName: 'Bench Meter 1' },
        status: 'queued',
        attempts: 0,
        send_after: new Date().toISOString(),
        created_at: new Date().toISOString(),
      });

      await worker.processOutboxBatch();

      // Since alertsWarning is false by default, it should be marked skipped without calling Resend
      const updated = mockSupabase.store.emailOutbox.get('item-warning-alert');
      expect(updated.status).toBe('skipped');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('critical alerts bypass daily caps while non-critical items are deferred', async () => {
      const worker = new EmailWorker({
        supabase: mockSupabase.client,
        logger: app.log,
        emailEnabled: true,
        resendApiKey: 're_test_mock_api_key_12345',
        emailFrom: 'VoltFlow <notifications@voltflow.isharaka.tech>',
        appBaseUrl: 'http://localhost:5173',
        dailyCap: 0, // Cap is 0, so all non-critical emails will be skipped
      });

      // Non-critical announcement
      mockSupabase.store.emailOutbox.set('non-critical-msg', {
        id: 'non-critical-msg',
        user_id: userId,
        kind: 'announcement',
        payload: { subject: 'Info only', body: 'Just info', important: false },
        status: 'queued',
        attempts: 0,
        send_after: new Date().toISOString(),
        created_at: new Date().toISOString(),
      });

      // Critical alert
      mockSupabase.store.emailOutbox.set('critical-alert', {
        id: 'critical-alert',
        user_id: userId,
        kind: 'alert',
        payload: { severity: 'critical', deviceName: 'Bench Meter 1' },
        status: 'queued',
        attempts: 0,
        send_after: new Date().toISOString(),
        created_at: new Date().toISOString(),
      });

      await worker.processOutboxBatch();

      // Critical alert must be sent even though cap is 0
      const crit = mockSupabase.store.emailOutbox.get('critical-alert');
      expect(crit.status).toBe('sent');

      // Non-critical message should be skipped
      const nonCrit = mockSupabase.store.emailOutbox.get('non-critical-msg');
      expect(nonCrit.status).toBe('skipped');
    });

    it('handles Resend API 4xx permanent failure without endless retries', async () => {
      fetchMock.mockImplementationOnce(async () => ({
        ok: false,
        status: 422,
        json: async () => ({ message: 'Invalid recipient address' }),
        text: async () => 'Invalid recipient address',
      }));

      const worker = new EmailWorker({
        supabase: mockSupabase.client,
        logger: app.log,
        emailEnabled: true,
        resendApiKey: 're_test_mock_api_key_12345',
        emailFrom: 'VoltFlow <notifications@voltflow.isharaka.tech>',
        appBaseUrl: 'http://localhost:5173',
      });

      mockSupabase.store.emailOutbox.set('item-invalid-addr', {
        id: 'item-invalid-addr',
        user_id: userId,
        kind: 'announcement',
        payload: { subject: 'Test', body: 'Test' },
        status: 'queued',
        attempts: 0,
        send_after: new Date().toISOString(),
        created_at: new Date().toISOString(),
      });

      await worker.processOutboxBatch();

      const item = mockSupabase.store.emailOutbox.get('item-invalid-addr');
      expect(item.status).toBe('failed');
      expect(item.error_code).toBe('HTTP_422');
    });
  });
});
