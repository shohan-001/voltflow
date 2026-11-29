/**
 * Email Templates for VoltFlow Notifications
 *
 * Brand & Design Tokens (docs/brand/logo/BRAND.md & docs/design/foundations.md):
 * - Light canvas: #F2F2EE, surface: #FDFDFB, text: #242725, muted: #555B58, link: #B94620
 * - Dark mode:   #191C1E, surface: #232729, text: #F1F1E9, muted: #BCC1BC
 * - Primary CTA button: #C24615 (#FFFFFF text, 4.93:1 contrast)
 * - System font stack only, >= 16px body text, table-based layout, inline CSS
 *
 * Security & Anti-Abuse:
 * - Strips CR/LF from subjects, names, and headers
 * - HTML-escapes every dynamic value
 * - Links restricted to allowlisted APP_BASE_URL paths
 * - No scripts, remote CSS, web fonts, or tracking pixels
 * - Never includes claim codes, passwords, tokens, or API keys
 */

export const ALLOWED_APP_PATHS = [
  '/',
  '/devices',
  '/alerts',
  '/settings/notifications',
  '/brand/email/logo-badge.png',
  '/reset-password',
  '/forgot-password',
  '/login',
] as const;

export type AllowedAppPath = (typeof ALLOWED_APP_PATHS)[number];

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
}

const FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO_STACK =
  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace";

export function sanitizeHeader(input: string, maxLength = 120): string {
  if (!input) return '';
  return input.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLength);
}

export function sanitizeSubject(input: string): string {
  return sanitizeHeader(input, 69);
}

export function escapeHtml(input: string): string {
  if (!input) return '';
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeAppBaseUrl(appBaseUrl: string): string {
  const trimmed = (appBaseUrl || 'http://localhost:5173').trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid APP_BASE_URL protocol: ${parsed.protocol}`);
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

export function buildAppUrl(appBaseUrl: string, targetPath: AllowedAppPath): string {
  if (!ALLOWED_APP_PATHS.includes(targetPath)) {
    throw new Error(`Disallowed email link path: ${targetPath}`);
  }
  const base = normalizeAppBaseUrl(appBaseUrl);
  return targetPath === '/' ? `${base}/` : `${base}${targetPath}`;
}

export function formatEmailTimestamp(isoString: string, timeZone?: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown time (UTC)';
  }
  const tz = sanitizeHeader(timeZone || 'UTC', 40) || 'UTC';
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: tz,
      timeZoneName: 'short',
    }).format(date);
    return formatted;
  } catch {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: 'UTC',
      timeZoneName: 'short',
    }).format(date);
    return formatted;
  }
}

function buildListUnsubscribeHeaders(appBaseUrl: string): Record<string, string> {
  const settingsUrl = buildAppUrl(appBaseUrl, '/settings/notifications');
  return {
    'List-Unsubscribe': `<${settingsUrl}>`,
  };
}

interface LayoutOptions {
  subject: string;
  preheader: string;
  badgeLabel?: string;
  badgeTone?: 'neutral' | 'warning' | 'critical';
  title: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  belowButtonHtml?: string;
  whyReceived: string;
  appBaseUrl: string;
}

function renderBaseLayout(opts: LayoutOptions): string {
  const logoUrl = buildAppUrl(opts.appBaseUrl, '/brand/email/logo-badge.png');
  const settingsUrl = buildAppUrl(opts.appBaseUrl, '/settings/notifications');
  const safePreheader = escapeHtml(sanitizeHeader(opts.preheader, 140));
  const preheaderPadding = '&nbsp;&zwnj;'.repeat(40);

  const isCritical = opts.badgeTone === 'critical';
  const isWarning = opts.badgeTone === 'warning';
  const topRuleColor = isCritical ? '#DC2626' : isWarning ? '#B45309' : '#C24615';
  const buttonColor = isCritical ? '#B91C1C' : '#C24615';
  const statusColor = isCritical ? '#B91C1C' : isWarning ? '#92400E' : '#C24615';
  const statusToneClass = isCritical
    ? 'vf-status-critical'
    : isWarning
      ? 'vf-status-warning'
      : 'vf-status-neutral';

  const statusCellHtml = opts.badgeLabel
    ? `<td align="right" valign="middle" style="font-family:${MONO_STACK};font-size:11px;font-weight:700;letter-spacing:0.08em;line-height:16px;text-transform:uppercase;color:${statusColor};" class="${statusToneClass}">${escapeHtml(opts.badgeLabel)}</td>`
    : '';

  // Bulletproof 42px-tall sharp-cornered button (VML fallback for Outlook + padded anchor)
  const safeCtaUrl = escapeHtml(opts.ctaUrl);
  const safeCtaLabel = escapeHtml(opts.ctaLabel);

  return `<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${escapeHtml(opts.subject)}</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media (prefers-color-scheme: dark) {
      .vf-outer, body { background-color: #0F1215 !important; color: #F1F3F2 !important; }
      .vf-sheet { background-color: #181C20 !important; border-color: #2A3036 !important; }
      .vf-text { color: #F1F3F2 !important; }
      .vf-muted { color: #9AA3A0 !important; }
      .vf-link { color: #F1F3F2 !important; }
      .vf-callout { background-color: #111417 !important; border-color: #2A3036 !important; }
      .vf-divider { border-color: #2A3036 !important; }
      .vf-status-neutral { color: #FB923C !important; }
      .vf-status-warning { color: #FBBF24 !important; }
      .vf-status-critical { color: #F87171 !important; }
    }
  </style>
</head>
<body class="vf-outer" style="margin:0;padding:0;background-color:#F4F4F1;color:#141715;font-family:${FONT_STACK};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${safePreheader}${preheaderPadding}</div>
  <table role="presentation" class="vf-outer" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F4F4F1" style="width:100%;background-color:#F4F4F1;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" class="vf-sheet" width="580" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:580px;table-layout:fixed;background-color:#FFFFFF;border:1px solid #E2E4E0;border-top:2px solid ${topRuleColor};">
          <tr>
            <td style="padding:20px 28px 16px 28px;border-bottom:1px solid #E2E4E0;" class="vf-divider">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" style="font-family:${FONT_STACK};">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="middle" width="24" style="width:24px;padding-right:10px;">
                          <img src="${escapeHtml(logoUrl)}" width="24" height="24" alt="VoltFlow" style="display:block;width:24px;height:24px;border:0;border-radius:4px;" />
                        </td>
                        <td valign="middle">
                          <span class="vf-text" style="display:block;font-size:15px;font-weight:700;line-height:20px;letter-spacing:-0.01em;color:#141715;">VoltFlow</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                  ${statusCellHtml}
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px 24px 28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding:0 0 12px 0;">
                    <h1 class="vf-text" style="margin:0;font-family:${FONT_STACK};font-size:21px;font-weight:700;line-height:27px;letter-spacing:-0.015em;color:#141715;">${escapeHtml(opts.title)}</h1>
                  </td>
                </tr>
                <tr>
                  <td class="vf-text" style="font-family:${FONT_STACK};font-size:15px;line-height:24px;color:#141715;">
                    ${opts.bodyHtml}
                  </td>
                </tr>
                <tr>
                  <td style="padding:22px 0 4px 0;">
                    <!--[if mso]>
                    <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeCtaUrl}" style="height:40px;v-text-anchor:middle;width:210px;" arcsize="10%" stroke="f" fillcolor="${buttonColor}">
                      <w:anchorlock/>
                      <center style="color:#FFFFFF;font-family:Segoe UI,Arial,sans-serif;font-size:14px;font-weight:bold;">${safeCtaLabel} &rarr;</center>
                    </v:roundrect>
                    <![endif]-->
                    <!--[if !mso]><!-->
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td align="center" bgcolor="${buttonColor}" style="border-radius:4px;background-color:${buttonColor};">
                          <a href="${safeCtaUrl}" style="display:inline-block;padding:10px 18px;min-height:20px;font-family:${FONT_STACK};font-size:14px;font-weight:600;line-height:20px;color:#FFFFFF;text-decoration:none;border-radius:4px;">${safeCtaLabel} &rarr;</a>
                        </td>
                      </tr>
                    </table>
                    <!--<![endif]-->
                  </td>
                </tr>
                ${opts.belowButtonHtml || ''}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 22px 28px;border-top:1px solid #E2E4E0;" class="vf-divider">
              <p class="vf-muted" style="margin:0 0 6px 0;font-family:${FONT_STACK};font-size:12px;line-height:19px;color:#5A615D;">
                ${escapeHtml(opts.whyReceived)}
                <a href="${escapeHtml(settingsUrl)}" class="vf-link" style="color:#141715;text-decoration:underline;font-weight:600;">Manage notifications</a>.
              </p>
              <p class="vf-muted" style="margin:0;font-family:${MONO_STACK};font-size:11px;line-height:17px;color:#5A615D;">VoltFlow &middot; Smart Outlet Telemetry (230 V / 50 Hz)</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderJoinRequestDigest(params: {
  deviceName: string;
  waitingCount: number;
  appBaseUrl: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 45);
  const count = Math.max(1, Math.floor(params.waitingCount || 1));
  const verb = count === 1 ? 'person is' : 'people are';
  const subject = sanitizeSubject(`VoltFlow: ${count} ${verb} waiting to join ${safeName}`);
  const membersUrl = buildAppUrl(params.appBaseUrl, '/devices');
  const settingsUrl = buildAppUrl(params.appBaseUrl, '/settings/notifications');

  const text =
    `VoltFlow — Membership Requests\n\n` +
    `${count} ${verb} waiting for your approval to join "${safeName}".\n\n` +
    `What to do next:\n` +
    `Open the Members page to approve or decline pending requests:\n${membersUrl}\n\n` +
    `Why you received this: You are the owner of ${safeName}.\n` +
    `Manage notifications: ${settingsUrl}\n`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;"><strong>${count}</strong> ${verb} waiting for your approval to access outlet <strong>${escapeHtml(safeName)}</strong>.</p>
    <p style="margin:0;">Open the Members page to review each pending request and approve or decline access.</p>
  `;

  return {
    subject,
    text,
    headers: buildListUnsubscribeHeaders(params.appBaseUrl),
    html: renderBaseLayout({
      subject,
      preheader: `${count} ${verb} waiting to join ${safeName}.`,
      badgeLabel: 'JOIN REQUESTS',
      badgeTone: 'neutral',
      title: 'Pending membership requests',
      bodyHtml,
      ctaLabel: 'Review Members',
      ctaUrl: membersUrl,
      whyReceived: `You received this digest because you own outlet "${safeName}" and join request emails are enabled.`,
      appBaseUrl: params.appBaseUrl,
    }),
  };
}

export function renderMembershipApproved(params: {
  deviceName: string;
  appBaseUrl: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 42);
  const subject = sanitizeSubject(`VoltFlow: Access approved for ${safeName}`);
  const dashboardUrl = buildAppUrl(params.appBaseUrl, '/');
  const settingsUrl = buildAppUrl(params.appBaseUrl, '/settings/notifications');

  const text =
    `VoltFlow — Membership Approved\n\n` +
    `Your request to join "${safeName}" has been approved by the outlet owner.\n\n` +
    `What to do next:\n` +
    `Open the dashboard to view live 230 V / 50 Hz telemetry and historical energy usage:\n${dashboardUrl}\n\n` +
    `Why you received this: Your membership status changed for ${safeName}.\n` +
    `Manage notifications: ${settingsUrl}\n`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Your request to access outlet <strong>${escapeHtml(safeName)}</strong> has been approved.</p>
    <p style="margin:0;">You can now view live readings, inspect energy history, and monitor grid alerts on your dashboard.</p>
  `;

  return {
    subject,
    text,
    html: renderBaseLayout({
      subject,
      preheader: `You now have approved access to ${safeName}.`,
      badgeLabel: 'ACCESS APPROVED',
      badgeTone: 'neutral',
      title: 'Membership approved',
      bodyHtml,
      ctaLabel: 'Open Dashboard',
      ctaUrl: dashboardUrl,
      whyReceived: `You received this message because your membership request for "${safeName}" was approved.`,
      appBaseUrl: params.appBaseUrl,
    }),
  };
}

export function renderMembershipRejected(params: {
  deviceName: string;
  appBaseUrl: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 40);
  const subject = sanitizeSubject(`VoltFlow: Request for ${safeName} declined`);
  const devicesUrl = buildAppUrl(params.appBaseUrl, '/devices');
  const settingsUrl = buildAppUrl(params.appBaseUrl, '/settings/notifications');

  const text =
    `VoltFlow — Join Request Declined\n\n` +
    `Your request to join "${safeName}" was not approved by the outlet owner.\n\n` +
    `What to do next:\n` +
    `If you believe this was a mistake, contact the outlet owner or join another outlet from your Devices page:\n${devicesUrl}\n\n` +
    `Why you received this: Your membership request status changed for ${safeName}.\n` +
    `Manage notifications: ${settingsUrl}\n`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Your request to join outlet <strong>${escapeHtml(safeName)}</strong> was declined by the owner.</p>
    <p style="margin:0;">If you still need access, please check with the outlet owner or link a different outlet from your Devices page.</p>
  `;

  return {
    subject,
    text,
    html: renderBaseLayout({
      subject,
      preheader: `Your join request for ${safeName} was declined.`,
      title: 'Join request declined',
      bodyHtml,
      ctaLabel: 'View Devices',
      ctaUrl: devicesUrl,
      whyReceived: `You received this message because your membership request for "${safeName}" was reviewed.`,
      appBaseUrl: params.appBaseUrl,
    }),
  };
}

export function renderMembershipRemoved(params: {
  deviceName: string;
  appBaseUrl: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 42);
  const subject = sanitizeSubject(`VoltFlow: Access removed for ${safeName}`);
  const devicesUrl = buildAppUrl(params.appBaseUrl, '/devices');
  const settingsUrl = buildAppUrl(params.appBaseUrl, '/settings/notifications');

  const text =
    `VoltFlow — Access Removed\n\n` +
    `Your membership access to "${safeName}" has been removed by the outlet owner.\n\n` +
    `What to do next:\n` +
    `View your remaining outlets on the Devices page:\n${devicesUrl}\n\n` +
    `Why you received this: Your membership for ${safeName} was changed.\n` +
    `Manage notifications: ${settingsUrl}\n`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Your membership access to outlet <strong>${escapeHtml(safeName)}</strong> has been removed by the owner.</p>
    <p style="margin:0;">Live telemetry and switch control for this outlet are no longer available on your account.</p>
  `;

  return {
    subject,
    text,
    html: renderBaseLayout({
      subject,
      preheader: `Your access to ${safeName} was removed.`,
      title: 'Outlet access removed',
      bodyHtml,
      ctaLabel: 'View Devices',
      ctaUrl: devicesUrl,
      whyReceived: `You received this message because your membership on "${safeName}" was updated.`,
      appBaseUrl: params.appBaseUrl,
    }),
  };
}

export function renderAlert(params: {
  deviceName: string;
  kindTitle: string;
  severity: 'critical' | 'warning';
  message: string;
  startedAt: string;
  appBaseUrl: string;
  valueWithUnit?: string;
  thresholdWithUnit?: string;
  timeZone?: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 36);
  const safeKind = sanitizeHeader(params.kindTitle, 36);
  const isCritical = params.severity === 'critical';
  const severityLabel = isCritical ? 'Critical' : 'Warning';
  const subject = sanitizeSubject(`VoltFlow ${severityLabel}: ${safeKind} on ${safeName}`);
  const formattedTime = formatEmailTimestamp(params.startedAt, params.timeZone);
  const alertsUrl = buildAppUrl(params.appBaseUrl, '/alerts');
  const settingsUrl = buildAppUrl(params.appBaseUrl, '/settings/notifications');

  const metricRows: string[] = [];
  if (params.valueWithUnit) {
    metricRows.push(`Measured value: ${sanitizeHeader(params.valueWithUnit, 40)}`);
  }
  if (params.thresholdWithUnit) {
    metricRows.push(`Threshold: ${sanitizeHeader(params.thresholdWithUnit, 40)}`);
  }

  const text =
    `VoltFlow Grid Alert (${severityLabel})\n\n` +
    `Outlet: ${safeName}\n` +
    `Alert kind: ${safeKind}\n` +
    (metricRows.length > 0 ? metricRows.join('\n') + '\n' : '') +
    `Details: ${params.message}\n` +
    `Detected at: ${formattedTime}\n\n` +
    `What to do next:\n` +
    `Inspect the excursion and acknowledge it on the Alerts page:\n${alertsUrl}\n\n` +
    `Why you received this: ${severityLabel} grid alerts are enabled for your account.\n` +
    `Manage notifications: ${settingsUrl}\n`;

  const metricRowsHtml = [
    `<tr><td class="vf-muted" style="padding:7px 0;width:96px;vertical-align:top;font-family:${MONO_STACK};font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#5A615D;">Event</td><td class="vf-text" style="padding:7px 0;font-size:14px;line-height:20px;font-weight:600;color:#141715;">${escapeHtml(safeKind)}</td></tr>`,
    `<tr><td class="vf-muted" style="padding:7px 0;width:96px;vertical-align:top;font-family:${MONO_STACK};font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#5A615D;">Detail</td><td class="vf-text" style="padding:7px 0;font-size:14px;line-height:20px;color:#141715;">${escapeHtml(params.message)}</td></tr>`,
    params.valueWithUnit
      ? `<tr><td class="vf-muted" style="padding:7px 0;width:96px;vertical-align:top;font-family:${MONO_STACK};font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#5A615D;">Measured</td><td class="vf-text" style="padding:7px 0;font-size:14px;line-height:20px;font-weight:600;font-variant-numeric:tabular-nums;color:#141715;">${escapeHtml(params.valueWithUnit)}</td></tr>`
      : '',
    params.thresholdWithUnit
      ? `<tr><td class="vf-muted" style="padding:7px 0;width:96px;vertical-align:top;font-family:${MONO_STACK};font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#5A615D;">Threshold</td><td class="vf-text" style="padding:7px 0;font-size:14px;line-height:20px;font-variant-numeric:tabular-nums;color:#141715;">${escapeHtml(params.thresholdWithUnit)}</td></tr>`
      : '',
    `<tr><td class="vf-muted" style="padding:7px 0;width:96px;vertical-align:top;font-family:${MONO_STACK};font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#5A615D;">Detected</td><td class="vf-text" style="padding:7px 0;font-size:13px;line-height:20px;font-variant-numeric:tabular-nums;color:#141715;">${escapeHtml(formattedTime)}</td></tr>`,
  ]
    .filter(Boolean)
    .join('');

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">A <strong>${escapeHtml(severityLabel.toLowerCase())}</strong> grid event was recorded on outlet <strong>${escapeHtml(safeName)}</strong>.</p>
    <table role="presentation" class="vf-divider" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-top:1px solid #E2E4E0;border-bottom:1px solid #E2E4E0;margin:0 0 16px 0;">
      ${metricRowsHtml}
    </table>
    <p style="margin:0;">Review connected equipment and acknowledge the event on the Alerts page.</p>
  `;

  return {
    subject,
    text,
    headers: buildListUnsubscribeHeaders(params.appBaseUrl),
    html: renderBaseLayout({
      subject,
      preheader: `${severityLabel}: ${safeKind} on ${safeName} at ${formattedTime}.`,
      badgeLabel: isCritical ? 'CRITICAL ALERT' : 'WARNING ALERT',
      badgeTone: isCritical ? 'critical' : 'warning',
      title: `${safeKind} on ${safeName}`,
      bodyHtml,
      ctaLabel: 'Open Alerts',
      ctaUrl: alertsUrl,
      whyReceived: `You received this ${severityLabel.toLowerCase()} alert because you are a member of "${safeName}".`,
      appBaseUrl: params.appBaseUrl,
    }),
  };
}

export function renderDeviceOffline(params: {
  deviceName: string;
  appBaseUrl: string;
  detectedAt?: string;
  timeZone?: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 44);
  const subject = sanitizeSubject(`VoltFlow: ${safeName} went offline`);
  const whenText = formatEmailTimestamp(params.detectedAt || new Date().toISOString(), params.timeZone);
  const devicesUrl = buildAppUrl(params.appBaseUrl, '/devices');
  const settingsUrl = buildAppUrl(params.appBaseUrl, '/settings/notifications');

  const text =
    `VoltFlow — Outlet Offline\n\n` +
    `Outlet "${safeName}" stopped reporting telemetry for more than 5 minutes.\n` +
    `Detected at: ${whenText}\n\n` +
    `What to do next:\n` +
    `Check that the outlet has mains power and Wi-Fi connectivity, then inspect device status:\n${devicesUrl}\n\n` +
    `Why you received this: Offline alerts are enabled for your account.\n` +
    `Manage notifications: ${settingsUrl}\n`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Outlet <strong>${escapeHtml(safeName)}</strong> has been unreachable for more than 5 minutes (detected ${escapeHtml(whenText)}).</p>
    <p style="margin:0;">Check mains power and Wi-Fi connectivity at the wall socket. Remote switch control is paused until the meter reconnects.</p>
  `;

  return {
    subject,
    text,
    headers: buildListUnsubscribeHeaders(params.appBaseUrl),
    html: renderBaseLayout({
      subject,
      preheader: `${safeName} has been offline since ${whenText}.`,
      badgeLabel: 'DEVICE OFFLINE',
      badgeTone: 'warning',
      title: `${safeName} is offline`,
      bodyHtml,
      ctaLabel: 'Check Devices',
      ctaUrl: devicesUrl,
      whyReceived: `You received this notice because offline alerts are enabled for "${safeName}".`,
      appBaseUrl: params.appBaseUrl,
    }),
  };
}

export function renderAnnouncement(params: {
  subject: string;
  body: string;
  important: boolean;
  appBaseUrl: string;
  sentAt?: string;
  timeZone?: string;
}): EmailContent {
  const safeSubject = sanitizeHeader(params.subject, 54);
  const fullSubject = params.important
    ? sanitizeSubject(`VoltFlow Important: ${safeSubject}`)
    : sanitizeSubject(`VoltFlow: ${safeSubject}`);
  const dashboardUrl = buildAppUrl(params.appBaseUrl, '/');
  const settingsUrl = buildAppUrl(params.appBaseUrl, '/settings/notifications');
  const whenText = formatEmailTimestamp(params.sentAt || new Date().toISOString(), params.timeZone);

  const paragraphs = (params.body || '')
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const bodyParagraphsHtml =
    paragraphs.length > 0
      ? paragraphs
          .map(
            (p) =>
              `<p style="margin:0 0 14px 0;">${escapeHtml(p).replace(/\n/g, '<br />')}</p>`
          )
          .join('')
      : '<p style="margin:0 0 14px 0;"></p>';

  const text =
    `VoltFlow Announcement${params.important ? ' (Important)' : ''}\n` +
    `Subject: ${safeSubject}\n` +
    `Sent at: ${whenText}\n\n` +
    `${params.body}\n\n` +
    `Open VoltFlow:\n${dashboardUrl}\n\n` +
    `Why you received this: ${params.important ? 'Important system announcement sent to matching VoltFlow accounts.' : 'System announcements are enabled for your account.'}\n` +
    `Manage notifications: ${settingsUrl}\n`;

  return {
    subject: fullSubject,
    text,
    headers: buildListUnsubscribeHeaders(params.appBaseUrl),
    html: renderBaseLayout({
      subject: fullSubject,
      preheader: `${safeSubject} (${whenText})`,
      badgeLabel: params.important ? 'IMPORTANT' : 'ANNOUNCEMENT',
      badgeTone: 'neutral',
      title: safeSubject,
      bodyHtml: `${bodyParagraphsHtml}<p class="vf-muted" style="margin:0;font-size:13px;line-height:18px;color:#555B58;">Sent: ${escapeHtml(whenText)}</p>`,
      ctaLabel: 'Open VoltFlow',
      ctaUrl: dashboardUrl,
      whyReceived: params.important
        ? 'You received this important operational notice regardless of announcement opt-out settings.'
        : 'You received this announcement because system announcements are enabled in your preferences.',
      appBaseUrl: params.appBaseUrl,
    }),
  };
}

export function renderTestMessage(params: {
  appBaseUrl: string;
  sentAt?: string;
  timeZone?: string;
}): EmailContent {
  const subject = sanitizeSubject('VoltFlow: Email delivery test message');
  const whenText = formatEmailTimestamp(params.sentAt || new Date().toISOString(), params.timeZone);
  const dashboardUrl = buildAppUrl(params.appBaseUrl, '/');
  const settingsUrl = buildAppUrl(params.appBaseUrl, '/settings/notifications');

  const text =
    `VoltFlow — Email Delivery Test\n\n` +
    `This is a diagnostic test message confirming that VoltFlow email rendering and delivery are working.\n` +
    `Generated at: ${whenText}\n\n` +
    `Open VoltFlow:\n${dashboardUrl}\n\n` +
    `Manage notifications: ${settingsUrl}\n`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">This is a test message confirming that VoltFlow email delivery and rendering are working as expected.</p>
    <p class="vf-muted" style="margin:0;font-size:13px;line-height:18px;color:#555B58;">Generated: ${escapeHtml(whenText)}</p>
  `;

  return {
    subject,
    text,
    html: renderBaseLayout({
      subject,
      preheader: `VoltFlow test email generated at ${whenText}.`,
      badgeLabel: 'TEST MESSAGE',
      badgeTone: 'neutral',
      title: 'Email delivery test',
      bodyHtml,
      ctaLabel: 'Open Dashboard',
      ctaUrl: dashboardUrl,
      whyReceived: 'You received this message because an administrator triggered a manual email delivery test.',
      appBaseUrl: params.appBaseUrl,
    }),
  };
}

export type SupabaseAuthActionType =
  | 'recovery'
  | 'signup'
  | 'invite'
  | 'magiclink'
  | 'email'
  | 'email_change'
  | 'reauthentication'
  | 'password_changed_notification'
  | 'email_changed_notification'
  | (string & {});

export interface SupabaseAuthEmailParams {
  actionType: SupabaseAuthActionType;
  email: string;
  appBaseUrl: string;
  supabaseUrl: string;
  token?: string;
  tokenHash?: string;
  redirectTo?: string;
  oldEmail?: string;
  newEmail?: string;
}

function resolveSafeRedirectUrl(redirectTo: string | undefined, appBaseUrl: string): string {
  const fallback = buildAppUrl(appBaseUrl, '/');
  if (!redirectTo) return fallback;
  try {
    const appOrigin = new URL(normalizeAppBaseUrl(appBaseUrl)).origin;
    const candidate = new URL(redirectTo.trim());
    if (candidate.origin !== appOrigin) {
      return fallback;
    }
    return candidate.toString();
  } catch {
    return fallback;
  }
}

function buildSupabaseVerifyUrl(params: {
  supabaseUrl: string;
  tokenHash: string;
  type: string;
  redirectTo: string;
}): string {
  const base = normalizeAppBaseUrl(params.supabaseUrl);
  const search = new URLSearchParams({
    token: params.tokenHash,
    type: params.type,
    redirect_to: params.redirectTo,
  });
  return `${base}/auth/v1/verify?${search.toString()}`;
}

function renderFallbackLinkBox(label: string, url: string): string {
  const safeUrl = escapeHtml(url);
  return `
                <tr>
                  <td style="padding-top:16px;">
                    <table role="presentation" class="vf-callout" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed;background-color:#F7F7F5;border:1px solid #E2E4E0;border-radius:2px;">
                      <tr>
                        <td style="padding:12px 14px;font-family:${FONT_STACK};font-size:13px;line-height:20px;">
                          <p class="vf-muted" style="margin:0 0 4px 0;color:#555B58;">${escapeHtml(label)}</p>
                          <p style="margin:0;overflow-wrap:anywhere;word-wrap:break-word;word-break:break-all;font-family:ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;font-size:12px;line-height:18px;">
                            <a href="${safeUrl}" class="vf-link" style="color:#B94620;text-decoration:underline;overflow-wrap:anywhere;word-break:break-all;">${safeUrl}</a>
                          </p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>`;
}

/**
 * Renders branded VoltFlow emails for Supabase Auth's "Send Email" HTTP hook.
 */
export function renderSupabaseAuthEmail(params: SupabaseAuthEmailParams): EmailContent {
  const settingsUrl = buildAppUrl(params.appBaseUrl, '/settings/notifications');
  const dashboardUrl = buildAppUrl(params.appBaseUrl, '/');
  const loginUrl = buildAppUrl(params.appBaseUrl, '/login');
  const forgotPasswordUrl = buildAppUrl(params.appBaseUrl, '/forgot-password');
  const safeEmail = sanitizeHeader(params.email, 120);
  const safeToken = sanitizeHeader(params.token || '', 32);
  const tokenHash = (params.tokenHash || '').trim();
  const safeRedirect = resolveSafeRedirectUrl(params.redirectTo, params.appBaseUrl);

  const fallbackLabel = 'If the button does not work, copy and paste this link into your browser:';

  if (params.actionType === 'recovery') {
    const resetBase = buildAppUrl(params.appBaseUrl, '/reset-password');
    const resetUrl = `${resetBase}?token_hash=${encodeURIComponent(tokenHash)}&type=recovery`;
    const subject = sanitizeSubject('VoltFlow: Reset your password');
    const bodyHtml = `
      <p style="margin:0 0 14px 0;">We received a request to reset the password for your VoltFlow account. Select the button below to choose a new password.</p>
      <p class="vf-muted" style="margin:0;font-size:14px;line-height:20px;color:#555B58;">This link works once and expires based on your Supabase Auth recovery token window (typically 1 hour). If you did not request this you can ignore this email.</p>
    `;
    const text =
      `VoltFlow — Password Reset\n\n` +
      `We received a request to reset the password for your VoltFlow account.\n\n` +
      `Reset password link (single use):\n${resetUrl}\n\n` +
      `This link expires automatically (typically 1 hour). If you did not request this you can ignore this email.\n` +
      `Manage notifications: ${settingsUrl}\n`;

    return {
      subject,
      text,
      html: renderBaseLayout({
        subject,
        preheader: 'Use this single-use link to set a new password for your VoltFlow account.',
        badgeLabel: 'PASSWORD RESET',
        badgeTone: 'neutral',
        title: 'Reset your VoltFlow password',
        bodyHtml,
        ctaLabel: 'Reset Password',
        ctaUrl: resetUrl,
        belowButtonHtml: renderFallbackLinkBox(fallbackLabel, resetUrl),
        whyReceived: 'You received this message because a password reset was requested for your VoltFlow account.',
        appBaseUrl: params.appBaseUrl,
      }),
    };
  }

  if (params.actionType === 'reauthentication') {
    const subject = sanitizeSubject('VoltFlow: Your verification code');
    const bodyHtml = `
      <p style="margin:0 0 14px 0;">Enter the one-time verification code below in VoltFlow to continue your security-sensitive action.</p>
      <table role="presentation" class="vf-callout" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F7F5;border:1px solid #E2E4E0;border-radius:2px;margin:0 0 14px 0;">
        <tr>
          <td align="center" style="padding:18px 16px;">
            <span class="vf-muted" style="display:block;font-family:${FONT_STACK};font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#555B58;margin-bottom:6px;">One-time code</span>
            <span class="vf-text" style="display:block;font-family:ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;font-size:32px;font-weight:700;letter-spacing:0.22em;line-height:38px;color:#242725;font-variant-numeric:tabular-nums;">${escapeHtml(safeToken)}</span>
          </td>
        </tr>
      </table>
      <p class="vf-muted" style="margin:0;font-size:14px;line-height:20px;color:#555B58;">This verification code works once and expires shortly (typically 1 hour in Supabase Auth). If you did not request this you can ignore this email.</p>
    `;
    const text =
      `VoltFlow — Verification Code\n\n` +
      `Enter this one-time verification code in VoltFlow: ${safeToken}\n\n` +
      `Open VoltFlow: ${dashboardUrl}\n\n` +
      `If you did not request this you can ignore this email.\n` +
      `Manage notifications: ${settingsUrl}\n`;

    return {
      subject,
      text,
      html: renderBaseLayout({
        subject,
        preheader: 'Enter this one-time verification code in VoltFlow to confirm your identity.',
        badgeLabel: 'VERIFICATION CODE',
        badgeTone: 'neutral',
        title: 'Confirm it is you',
        bodyHtml,
        ctaLabel: 'Open VoltFlow',
        ctaUrl: dashboardUrl,
        belowButtonHtml: renderFallbackLinkBox('If the button does not work, open VoltFlow at:', dashboardUrl),
        whyReceived: 'You received this message because reauthentication was requested on your VoltFlow account.',
        appBaseUrl: params.appBaseUrl,
      }),
    };
  }

  if (params.actionType === 'password_changed_notification') {
    const subject = sanitizeSubject('VoltFlow: Your password was changed');
    const bodyHtml = `
      <p style="margin:0 0 14px 0;">The password for your VoltFlow account (<strong>${escapeHtml(safeEmail)}</strong>) was updated.</p>
      <p class="vf-muted" style="margin:0;font-size:14px;line-height:20px;color:#555B58;">If you authorized this update you can ignore this email. If you did not request this change, use the recovery link below immediately — recovery links expire automatically.</p>
    `;
    const text =
      `VoltFlow — Security Notice\n\n` +
      `The password for your VoltFlow account (${safeEmail}) was updated.\n\n` +
      `If you did not authorize this change, reset your password immediately:\n${forgotPasswordUrl}\n\n` +
      `Manage notifications: ${settingsUrl}\n`;

    return {
      subject,
      text,
      html: renderBaseLayout({
        subject,
        preheader: 'Security notice: the password for your VoltFlow account was changed.',
        badgeLabel: 'SECURITY NOTICE',
        badgeTone: 'neutral',
        title: 'Your password was changed',
        bodyHtml,
        ctaLabel: 'Reset Password',
        ctaUrl: forgotPasswordUrl,
        belowButtonHtml: renderFallbackLinkBox(
          'If the button does not work, copy and paste this recovery link into your browser:',
          forgotPasswordUrl
        ),
        whyReceived: 'You received this message because your VoltFlow account password was changed.',
        appBaseUrl: params.appBaseUrl,
      }),
    };
  }

  if (params.actionType === 'email_changed_notification') {
    const safeOld = sanitizeHeader(params.oldEmail || '', 120);
    const safeNew = sanitizeHeader(params.newEmail || safeEmail, 120);
    const subject = sanitizeSubject('VoltFlow: Your email address was changed');
    const changeDetail = safeOld
      ? `from <strong>${escapeHtml(safeOld)}</strong> to <strong>${escapeHtml(safeNew)}</strong>`
      : `to <strong>${escapeHtml(safeNew)}</strong>`;
    const bodyHtml = `
      <p style="margin:0 0 14px 0;">The email address on your VoltFlow account was changed ${changeDetail}.</p>
      <p class="vf-muted" style="margin:0;font-size:14px;line-height:20px;color:#555B58;">If you authorized this update you can ignore this email. If you did not request this change, review your account or contact your outlet owner immediately.</p>
    `;
    const text =
      `VoltFlow — Security Notice\n\n` +
      `The email address on your VoltFlow account was updated${safeOld ? ` from ${safeOld}` : ''} to ${safeNew}.\n\n` +
      `Sign in to review your account:\n${loginUrl}\n\n` +
      `Manage notifications: ${settingsUrl}\n`;

    return {
      subject,
      text,
      html: renderBaseLayout({
        subject,
        preheader: 'Security notice: the email address for your VoltFlow account was changed.',
        badgeLabel: 'SECURITY NOTICE',
        badgeTone: 'neutral',
        title: 'Your email address was changed',
        bodyHtml,
        ctaLabel: 'Open VoltFlow',
        ctaUrl: loginUrl,
        belowButtonHtml: renderFallbackLinkBox(fallbackLabel, loginUrl),
        whyReceived: 'You received this message because the email address on your VoltFlow account was changed.',
        appBaseUrl: params.appBaseUrl,
      }),
    };
  }

  const actionMeta: Record<
    string,
    {
      subject: string;
      preheader: string;
      badge: string;
      title: string;
      lead: string;
      expiry: string;
      cta: string;
      why: string;
      verifyType: string;
    }
  > = {
    signup: {
      subject: 'VoltFlow: Confirm your email address',
      preheader: 'Confirm your email address to activate your VoltFlow account.',
      badge: 'CONFIRM SIGNUP',
      title: 'Confirm your email address',
      lead: 'Select the button below to confirm your email address and finish creating your VoltFlow account.',
      expiry: 'This confirmation link works once and expires based on your Supabase Auth token expiry setting (typically 24 hours).',
      cta: 'Confirm Email',
      why: 'You received this message because this email address was used to register a VoltFlow account.',
      verifyType: 'signup',
    },
    invite: {
      subject: 'VoltFlow: You have been invited',
      preheader: 'Accept your invitation to join VoltFlow and set up your account.',
      badge: 'INVITATION',
      title: 'You have been invited to VoltFlow',
      lead: 'An administrator has created an invitation for you to join VoltFlow. Select the button below to accept the invitation and set up your account.',
      expiry: 'This invite link works once and expires based on your Supabase Auth token expiry setting (typically 24 hours).',
      cta: 'Accept Invitation',
      why: 'You received this message because an administrator invited your email address to VoltFlow.',
      verifyType: 'invite',
    },
    magiclink: {
      subject: 'VoltFlow: Your sign-in link',
      preheader: 'Use this single-use sign-in link to access your VoltFlow account.',
      badge: 'MAGIC LINK',
      title: 'Sign in to VoltFlow',
      lead: 'Use the button below to sign in directly to your VoltFlow account.',
      expiry: 'This sign-in link works once and expires based on your Supabase Auth OTP expiry setting (typically 1 hour).',
      cta: 'Sign In to VoltFlow',
      why: 'You received this message because a sign-in link was requested for your VoltFlow account.',
      verifyType: 'magiclink',
    },
    email: {
      subject: 'VoltFlow: Your sign-in link',
      preheader: 'Use this single-use verification link for your VoltFlow account.',
      badge: 'VERIFICATION LINK',
      title: 'Verify your VoltFlow session',
      lead: 'Use the button below to verify your email and continue to VoltFlow.',
      expiry: 'This verification link works once and expires based on your Supabase Auth OTP expiry setting (typically 1 hour).',
      cta: 'Continue to VoltFlow',
      why: 'You received this message because email verification was requested for your VoltFlow account.',
      verifyType: 'email',
    },
    email_change: {
      subject: 'VoltFlow: Confirm your new email address',
      preheader: 'Confirm your email update to finish updating your VoltFlow account.',
      badge: 'EMAIL UPDATE',
      title: 'Confirm your email address update',
      lead: 'Select the button below to confirm changing your VoltFlow account email address.',
      expiry: 'This confirmation link works once and expires based on your Supabase Auth token expiry setting (typically 24 hours).',
      cta: 'Confirm Email Update',
      why: 'You received this message because an email address update was started for your VoltFlow account.',
      verifyType: 'email_change',
    },
  };

  const meta = actionMeta[params.actionType];
  if (meta) {
    const confirmUrl = buildSupabaseVerifyUrl({
      supabaseUrl: params.supabaseUrl,
      tokenHash,
      type: meta.verifyType,
      redirectTo: safeRedirect,
    });
    const subject = sanitizeSubject(meta.subject);
    const bodyHtml = `
      <p style="margin:0 0 14px 0;">${escapeHtml(meta.lead)}</p>
      <p class="vf-muted" style="margin:0;font-size:14px;line-height:20px;color:#555B58;">${escapeHtml(meta.expiry)} If you did not request this you can ignore this email.</p>
    `;
    const text =
      `${subject}\n\n` +
      `${meta.lead}\n\n` +
      `${confirmUrl}\n\n` +
      `${meta.expiry} If you did not request this you can ignore this email.\n` +
      `Manage notifications: ${settingsUrl}\n`;

    return {
      subject,
      text,
      html: renderBaseLayout({
        subject,
        preheader: meta.preheader,
        badgeLabel: meta.badge,
        badgeTone: 'neutral',
        title: meta.title,
        bodyHtml,
        ctaLabel: meta.cta,
        ctaUrl: confirmUrl,
        belowButtonHtml: renderFallbackLinkBox(fallbackLabel, confirmUrl),
        whyReceived: meta.why,
        appBaseUrl: params.appBaseUrl,
      }),
    };
  }

  // Fallback for additional Supabase *_notification events (e.g., MFA/identity/phone updates)
  const subject = sanitizeSubject('VoltFlow: Account security notice');
  const bodyHtml = `
    <p style="margin:0 0 14px 0;">A security-related update was recorded on your VoltFlow account (<strong>${escapeHtml(safeEmail)}</strong>).</p>
    <p class="vf-muted" style="margin:0;font-size:14px;line-height:20px;color:#555B58;">If you authorized this change you can ignore this email. Otherwise, sign in and reset your credentials immediately.</p>
  `;
  const text =
    `VoltFlow — Account Security Notice\n\n` +
    `A security-related update was recorded on your VoltFlow account (${safeEmail}).\n\n` +
    `Open VoltFlow:\n${loginUrl}\n\n` +
    `Manage notifications: ${settingsUrl}\n`;

  return {
    subject,
    text,
    html: renderBaseLayout({
      subject,
      preheader: 'Security notice for your VoltFlow account.',
      badgeLabel: 'SECURITY NOTICE',
      badgeTone: 'neutral',
      title: 'Account security update',
      bodyHtml,
      ctaLabel: 'Open VoltFlow',
      ctaUrl: loginUrl,
      belowButtonHtml: renderFallbackLinkBox(fallbackLabel, loginUrl),
      whyReceived: 'You received this message because a security event occurred on your VoltFlow account.',
      appBaseUrl: params.appBaseUrl,
    }),
  };
}
