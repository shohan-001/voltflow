/**
 * Email Templates for VoltFlow Notifications
 *
 * Security & Anti-Abuse:
 * - Strips CR/LF from subjects to prevent email header injection
 * - HTML-escapes all user-supplied dynamic content
 * - No tracking pixels, web beacons, or external images
 * - Includes standard plain text and clean accessible HTML alternatives
 * - Every email includes a link to manage notification preferences
 */

export function sanitizeHeader(input: string, maxLength = 120): string {
  if (!input) return '';
  return input.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLength);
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

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

function renderBaseLayout(title: string, bodyHtml: string, appBaseUrl: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0B0E14; color: #F1F5F9; margin: 0; padding: 24px; }
    .container { max-width: 580px; margin: 0 auto; background-color: #141923; border: 1px solid #263044; border-radius: 8px; padding: 32px; }
    .header { border-bottom: 1px solid #263044; padding-bottom: 16px; margin-bottom: 24px; }
    .wordmark { color: #FF6600; font-size: 20px; font-weight: bold; letter-spacing: -0.5px; text-decoration: none; }
    .title { font-size: 18px; font-weight: 600; color: #F1F5F9; margin: 16px 0 8px 0; }
    .body-text { font-size: 14px; line-height: 1.6; color: #9CA3AF; margin: 16px 0; }
    .btn { display: inline-block; background-color: #FF6600; color: #FFFFFF !important; font-weight: 600; font-size: 14px; padding: 10px 20px; border-radius: 6px; text-decoration: none; margin: 16px 0; }
    .badge-critical { display: inline-block; background-color: rgba(255, 23, 68, 0.15); color: #FF1744; border: 1px solid rgba(255, 23, 68, 0.3); padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: bold; }
    .badge-warning { display: inline-block; background-color: rgba(255, 179, 0, 0.15); color: #FFB300; border: 1px solid rgba(255, 179, 0, 0.3); padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: bold; }
    .footer { border-top: 1px solid #263044; padding-top: 20px; margin-top: 32px; font-size: 12px; color: #64748B; line-height: 1.5; }
    .footer a { color: #9CA3AF; text-decoration: underline; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <span class="wordmark">VoltFlow</span>
    </div>
    ${bodyHtml}
    <div class="footer">
      <p>VoltFlow Smart Energy Meter — Sri Lanka 230V / 50Hz Grid Monitor</p>
      <p><a href="${escapeHtml(appBaseUrl)}/settings">Manage notification preferences</a></p>
    </div>
  </div>
</body>
</html>`;
}

export function renderJoinRequestDigest(params: {
  deviceName: string;
  waitingCount: number;
  appBaseUrl: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 60);
  const count = params.waitingCount;
  const plural = count === 1 ? 'person is' : `${count} people are`;
  const subject = sanitizeHeader(`VoltFlow: ${plural} waiting to join ${safeName}`);

  const text = `VoltFlow: Join Request\n\n` +
    `${plural} waiting to join your outlet "${safeName}".\n\n` +
    `Review and approve membership requests:\n${params.appBaseUrl}/devices\n\n` +
    `Manage notification preferences:\n${params.appBaseUrl}/settings\n`;

  const bodyHtml = `
    <h2 class="title">Membership Join Request</h2>
    <p class="body-text"><strong>${count}</strong> ${count === 1 ? 'person is' : 'people are'} waiting to join your outlet <strong>${escapeHtml(safeName)}</strong>.</p>
    <a href="${escapeHtml(params.appBaseUrl)}/devices" class="btn">Review Requests</a>
  `;

  return {
    subject,
    text,
    html: renderBaseLayout(subject, bodyHtml, params.appBaseUrl),
  };
}

export function renderMembershipApproved(params: {
  deviceName: string;
  appBaseUrl: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 60);
  const subject = sanitizeHeader(`VoltFlow: You have been approved for ${safeName}`);

  const text = `VoltFlow: Membership Approved\n\n` +
    `You have been approved to access "${safeName}". You can now view live telemetry and energy consumption.\n\n` +
    `Open Dashboard:\n${params.appBaseUrl}\n\n` +
    `Manage notification preferences:\n${params.appBaseUrl}/settings\n`;

  const bodyHtml = `
    <h2 class="title">Membership Approved</h2>
    <p class="body-text">You have been approved to access <strong>${escapeHtml(safeName)}</strong>. You can now monitor power and review telemetry history.</p>
    <a href="${escapeHtml(params.appBaseUrl)}" class="btn">Open Dashboard</a>
  `;

  return {
    subject,
    text,
    html: renderBaseLayout(subject, bodyHtml, params.appBaseUrl),
  };
}

export function renderMembershipRejected(params: {
  deviceName: string;
  appBaseUrl: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 60);
  const subject = sanitizeHeader(`VoltFlow: Join request for ${safeName} was declined`);

  const text = `VoltFlow: Join Request Declined\n\n` +
    `Your request to join "${safeName}" was not approved by the outlet owner.\n\n` +
    `Manage notification preferences:\n${params.appBaseUrl}/settings\n`;

  const bodyHtml = `
    <h2 class="title">Join Request Declined</h2>
    <p class="body-text">Your request to join <strong>${escapeHtml(safeName)}</strong> was not approved by the outlet owner.</p>
  `;

  return {
    subject,
    text,
    html: renderBaseLayout(subject, bodyHtml, params.appBaseUrl),
  };
}

export function renderMembershipRemoved(params: {
  deviceName: string;
  appBaseUrl: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 60);
  const subject = sanitizeHeader(`VoltFlow: Access removed for ${safeName}`);

  const text = `VoltFlow: Access Removed\n\n` +
    `Your membership access to "${safeName}" has been removed by the owner.\n\n` +
    `Manage notification preferences:\n${params.appBaseUrl}/settings\n`;

  const bodyHtml = `
    <h2 class="title">Access Removed</h2>
    <p class="body-text">Your membership access to <strong>${escapeHtml(safeName)}</strong> has been removed by the owner.</p>
  `;

  return {
    subject,
    text,
    html: renderBaseLayout(subject, bodyHtml, params.appBaseUrl),
  };
}

export function renderAlert(params: {
  deviceName: string;
  kindTitle: string;
  severity: 'critical' | 'warning';
  message: string;
  startedAt: string;
  appBaseUrl: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 60);
  const safeKind = sanitizeHeader(params.kindTitle, 60);
  const isCritical = params.severity === 'critical';
  const prefix = isCritical ? 'CRITICAL ALERT' : 'WARNING';
  const subject = sanitizeHeader(`VoltFlow [${prefix}]: ${safeKind} on ${safeName}`);

  const text = `VoltFlow Grid Alert: [${prefix}]\n\n` +
    `Outlet: ${safeName}\n` +
    `Event: ${safeKind}\n` +
    `Details: ${params.message}\n` +
    `Triggered at: ${new Date(params.startedAt).toUTCString()}\n\n` +
    `View Alert Monitor:\n${params.appBaseUrl}/alerts\n\n` +
    `Manage notification preferences:\n${params.appBaseUrl}/settings\n`;

  const badgeClass = isCritical ? 'badge-critical' : 'badge-warning';
  const bodyHtml = `
    <div style="margin-bottom: 12px;">
      <span class="${badgeClass}">${escapeHtml(prefix)}</span>
    </div>
    <h2 class="title">${escapeHtml(safeKind)}</h2>
    <p class="body-text">A statutory or safety excursion was detected on <strong>${escapeHtml(safeName)}</strong>:</p>
    <p class="body-text" style="color: #F1F5F9; background: #1C2333; padding: 12px; border-radius: 6px; border: 1px solid #263044;">
      ${escapeHtml(params.message)}
    </p>
    <p class="body-text" style="font-size: 12px;">Timestamp: ${escapeHtml(new Date(params.startedAt).toUTCString())}</p>
    <a href="${escapeHtml(params.appBaseUrl)}/alerts" class="btn">View Alert in Monitor</a>
  `;

  return {
    subject,
    text,
    html: renderBaseLayout(subject, bodyHtml, params.appBaseUrl),
  };
}

export function renderDeviceOffline(params: {
  deviceName: string;
  appBaseUrl: string;
}): EmailContent {
  const safeName = sanitizeHeader(params.deviceName, 60);
  const subject = sanitizeHeader(`VoltFlow: Meter offline — ${safeName}`);

  const text = `VoltFlow: Meter Offline Notice\n\n` +
    `Your outlet "${safeName}" has been offline for more than 5 minutes.\n` +
    `Live telemetry streaming and remote control are currently unavailable.\n\n` +
    `Check device status:\n${params.appBaseUrl}/devices\n\n` +
    `Manage notification preferences:\n${params.appBaseUrl}/settings\n`;

  const bodyHtml = `
    <div style="margin-bottom: 12px;">
      <span class="badge-warning">DEVICE OFFLINE</span>
    </div>
    <h2 class="title">Meter Offline Notice</h2>
    <p class="body-text">Your outlet <strong>${escapeHtml(safeName)}</strong> has been offline for more than 5 minutes.</p>
    <p class="body-text">Please check that the smart meter is plugged in and connected to Wi-Fi.</p>
    <a href="${escapeHtml(params.appBaseUrl)}/devices" class="btn">Check Device Status</a>
  `;

  return {
    subject,
    text,
    html: renderBaseLayout(subject, bodyHtml, params.appBaseUrl),
  };
}

export function renderAnnouncement(params: {
  subject: string;
  body: string;
  important: boolean;
  appBaseUrl: string;
}): EmailContent {
  const safeSubject = sanitizeHeader(params.subject, 120);
  const fullSubject = params.important
    ? sanitizeHeader(`VoltFlow [IMPORTANT]: ${safeSubject}`)
    : sanitizeHeader(`VoltFlow: ${safeSubject}`);

  const text = `VoltFlow Announcement${params.important ? ' [IMPORTANT]' : ''}\n\n` +
    `${params.body}\n\n` +
    `VoltFlow Console:\n${params.appBaseUrl}\n\n` +
    `Manage notification preferences:\n${params.appBaseUrl}/settings\n`;

  const formattedBody = escapeHtml(params.body).replace(/\n/g, '<br>');
  const bodyHtml = `
    ${params.important ? '<div style="margin-bottom: 12px;"><span class="badge-critical">IMPORTANT NOTICE</span></div>' : ''}
    <h2 class="title">${escapeHtml(safeSubject)}</h2>
    <div class="body-text" style="color: #F1F5F9; line-height: 1.7;">
      ${formattedBody}
    </div>
    <a href="${escapeHtml(params.appBaseUrl)}" class="btn">Open VoltFlow Console</a>
  `;

  return {
    subject: fullSubject,
    text,
    html: renderBaseLayout(fullSubject, bodyHtml, params.appBaseUrl),
  };
}
