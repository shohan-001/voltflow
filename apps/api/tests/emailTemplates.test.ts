import { describe, expect, it } from 'vitest';
import {
  buildAppUrl,
  renderAlert,
  renderAnnouncement,
  renderJoinRequestDigest,
  renderMembershipApproved,
  renderMembershipRejected,
} from '../src/services/emailTemplates';
import { assertTestSendAllowed, EMAIL_SAMPLES } from '../src/services/emailTestAllowlist';

const APP_BASE_URL = 'https://voltflow.isharaka.tech';

describe('Email Brand Templates & Security Contracts', () => {
  it.each(EMAIL_SAMPLES.map((s) => [s.name, s]))(
    '%s satisfies HTML, security, contrast, link, and plain-text requirements',
    (_name, sample) => {
      const result = sample.render(APP_BASE_URL);

      // Subject constraints: no CR/LF and < 70 chars
      expect(result.subject).not.toMatch(/[\r\n]/);
      expect(result.subject.length).toBeGreaterThan(0);
      expect(result.subject.length).toBeLessThan(70);

      // Size constraint: < 100 KB
      expect(Buffer.byteLength(result.html, 'utf8')).toBeLessThan(100 * 1024);

      // Plain-text twin exists and is substantial
      expect(result.text.trim().length).toBeGreaterThan(30);

      // No scripts, external stylesheets, web-font URLs, or rounded pill-badge slop
      expect(result.html).not.toMatch(/<script/i);
      expect(result.html).not.toMatch(/<link[^>]+rel=["']?stylesheet/i);
      expect(result.html).not.toMatch(/fonts\.googleapis|fonts\.gstatic|@font-face/i);
      expect(result.html).not.toContain('border-radius:9999px');

      // Table-based layout with lang and color-scheme
      expect(result.html).toContain('<html lang="en"');
      expect(result.html).toContain('role="presentation"');
      expect(result.html).toContain('name="color-scheme" content="light dark"');

      // Logo image has alt="VoltFlow" and absolute APP_BASE_URL src
      expect(result.html).toContain(`src="${APP_BASE_URL}/brand/email/logo-badge.png"`);
      expect(result.html).toContain('alt="VoltFlow"');

      // Live text wordmark and manage notifications link
      expect(result.html).toContain('>VoltFlow</span>');
      expect(result.html).toContain(`href="${APP_BASE_URL}/settings/notifications"`);

      // Every href and src starts with APP_BASE_URL
      const urls = [
        ...Array.from(result.html.matchAll(/\b(?:href|src)="([^"]+)"/g)).map((m) => m[1]),
      ];
      expect(urls.length).toBeGreaterThanOrEqual(3); // logo, CTA button, manage notifications
      for (const u of urls) {
        expect(u.startsWith(APP_BASE_URL)).toBe(true);
      }

      // Non-transactional notifications & announcements carry List-Unsubscribe
      if (['join_request_owner', 'alert', 'device_offline', 'announcement'].includes(sample.kind)) {
        expect(result.headers?.['List-Unsubscribe']).toBe(
          `<${APP_BASE_URL}/settings/notifications>`
        );
      }
    }
  );

  it('escapes <script> and HTML in device names and announcement bodies and preserves paragraphs', () => {
    const xssDevice = '<script>alert(1)</script>\r\nBench <b>1</b>';
    const digest = renderJoinRequestDigest({
      deviceName: xssDevice,
      waitingCount: 3,
      appBaseUrl: APP_BASE_URL,
    });
    expect(digest.subject).not.toMatch(/[\r\n]/);
    expect(digest.html).not.toContain('<script>');
    expect(digest.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    const ann = renderAnnouncement({
      subject: 'Notice <img src=x onerror=alert(1)>\nExtra',
      body: 'Line 1 <script>evil()</script>\nLine 2\n\nSecond paragraph & more',
      important: true,
      appBaseUrl: APP_BASE_URL,
    });
    expect(ann.subject).not.toMatch(/[\r\n]/);
    expect(ann.html).not.toContain('<script>');
    expect(ann.html).not.toContain('<img src=x');
    expect(ann.html).toContain('Line 1 &lt;script&gt;evil()&lt;/script&gt;<br />Line 2');
    expect(ann.html).toContain('Second paragraph &amp; more');
    expect(ann.html).toContain('IMPORTANT');
  });

  it('renders alert kind, value with unit, threshold, UTC fallback, and never leaks secrets or members', () => {
    const alert = renderAlert({
      deviceName: 'Lab Socket',
      kindTitle: 'Voltage Sag',
      severity: 'critical',
      valueWithUnit: '198.40 V',
      thresholdWithUnit: '< 207.00 V',
      message: 'Voltage sag detected',
      startedAt: '2026-11-26T09:00:00.000Z',
      appBaseUrl: APP_BASE_URL,
    });
    expect(alert.html).toContain('198.40 V');
    expect(alert.html).toContain('&lt; 207.00 V');
    expect(alert.html).toContain('UTC');
    expect(alert.html).toContain(`${APP_BASE_URL}/alerts`);

    const approved = renderMembershipApproved({ deviceName: 'Lab Socket', appBaseUrl: APP_BASE_URL });
    const rejected = renderMembershipRejected({ deviceName: 'Lab Socket', appBaseUrl: APP_BASE_URL });
    expect(approved.html).not.toMatch(/other member|waiting|pending/i);
    expect(rejected.html).not.toMatch(/other member|waiting|approved/i);
  });

  it('enforces link path allowlist', () => {
    expect(buildAppUrl(APP_BASE_URL, '/alerts')).toBe(`${APP_BASE_URL}/alerts`);
    expect(() => buildAppUrl(APP_BASE_URL, '/evil' as any)).toThrow(/Disallowed/);
  });

  it('enforces EMAIL_TEST_ALLOWLIST and production flag guard', () => {
    expect(() =>
      assertTestSendAllowed({
        to: 'outsider@example.com',
        allowlistRaw: 'owner@univ.lk, tester@univ.lk',
        nodeEnv: 'development',
      })
    ).toThrow(/EMAIL_TEST_ALLOWLIST/);

    expect(() =>
      assertTestSendAllowed({
        to: 'owner@univ.lk',
        allowlistRaw: 'owner@univ.lk',
        nodeEnv: 'production',
        allowProductionFlag: false,
      })
    ).toThrow(/--allow-production/);

    expect(() =>
      assertTestSendAllowed({
        to: 'Owner@Univ.lk',
        allowlistRaw: 'owner@univ.lk, tester@univ.lk',
        nodeEnv: 'development',
      })
    ).not.toThrow();
  });
});
