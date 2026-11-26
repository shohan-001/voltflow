import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUPABASE_DIR = __dirname;
const PREVIEW_DIR = path.resolve(__dirname, '../preview/supabase');

const SITE_URL = process.env.VITE_SITE_URL || 'https://voltflow.isharaka.tech';

const SAMPLES = [
  {
    file: 'reset-password.html',
    label: 'Reset Password (Active)',
    status: 'Active in VoltFlow',
    subject: 'VoltFlow: Reset your password',
    vars: {
      '{{ .SiteURL }}': SITE_URL,
      '{{ .TokenHash }}': 'sample_recovery_token_hash_9f3c2a1b8e7d6c5a',
    },
  },
  {
    file: 'confirm-signup.html',
    label: 'Confirm Signup (Currently Unused)',
    status: 'Currently unused in this project',
    subject: 'VoltFlow: Confirm your email address',
    vars: {
      '{{ .ConfirmationURL }}': `https://your-project.supabase.co/auth/v1/verify?token=sample_signup_token&type=signup&redirect_to=${encodeURIComponent(SITE_URL + '/')}`,
    },
  },
  {
    file: 'invite-user.html',
    label: 'Invite User (Currently Unused)',
    status: 'Currently unused in this project',
    subject: 'VoltFlow: You have been invited',
    vars: {
      '{{ .ConfirmationURL }}': `https://your-project.supabase.co/auth/v1/verify?token=sample_invite_token&type=invite&redirect_to=${encodeURIComponent(SITE_URL + '/')}`,
    },
  },
  {
    file: 'magic-link.html',
    label: 'Magic Link (Currently Unused)',
    status: 'Currently unused in this project',
    subject: 'VoltFlow: Your sign-in link',
    vars: {
      '{{ .ConfirmationURL }}': `https://your-project.supabase.co/auth/v1/verify?token=sample_magiclink_token&type=magiclink&redirect_to=${encodeURIComponent(SITE_URL + '/')}`,
    },
  },
  {
    file: 'change-email.html',
    label: 'Change Email Address (Currently Unused)',
    status: 'Currently unused in this project',
    subject: 'VoltFlow: Confirm your new email address',
    vars: {
      '{{ .ConfirmationURL }}': `https://your-project.supabase.co/auth/v1/verify?token=sample_email_change_token&type=email_change&redirect_to=${encodeURIComponent(SITE_URL + '/')}`,
    },
  },
  {
    file: 'reauthentication.html',
    label: 'Reauthentication',
    status: 'Available in Supabase Auth',
    subject: 'VoltFlow: Your verification code',
    vars: {
      '{{ .Token }}': '482916',
      '{{ .SiteURL }}': SITE_URL,
    },
  },
  {
    file: 'password-changed.html',
    label: 'Password Changed (Security Notification)',
    status: 'Optional Supabase Security Notification',
    subject: 'VoltFlow: Your password was changed',
    vars: {
      '{{ .Email }}': 'member@example.com',
      '{{ .SiteURL }}': SITE_URL,
    },
  },
  {
    file: 'email-changed.html',
    label: 'Email Address Changed (Security Notification)',
    status: 'Optional Supabase Security Notification',
    subject: 'VoltFlow: Your email address was changed',
    vars: {
      '{{ .OldEmail }}': 'old-address@example.com',
      '{{ .NewEmail }}': 'new-address@example.com',
      '{{ .SiteURL }}': SITE_URL,
    },
  },
];

function escapeHtml(input) {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const cards = [];

for (const sample of SAMPLES) {
  const srcPath = path.join(SUPABASE_DIR, sample.file);
  let html = fs.readFileSync(srcPath, 'utf8');

  for (const [token, value] of Object.entries(sample.vars)) {
    html = html.split(token).join(value);
  }

  const leftover = html.match(/\{\{[^}]+\}\}/g);
  if (leftover && leftover.length > 0) {
    throw new Error(`Unresolved template variables in ${sample.file}: ${leftover.join(', ')}`);
  }

  const outPath = path.join(PREVIEW_DIR, sample.file);
  fs.writeFileSync(outPath, html, 'utf8');

  const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(2);
  const varsUsed = Object.keys(sample.vars).join(', ');

  cards.push(`
  <section class="sample">
    <div class="meta">
      <h2>${escapeHtml(sample.label)} <code>${escapeHtml(sample.file)}</code></h2>
      <p><strong>Subject (${sample.subject.length} chars):</strong> ${escapeHtml(sample.subject)} · <strong>HTML:</strong> ${sizeKb} KB · <strong>Status:</strong> ${escapeHtml(sample.status)}</p>
      <p><strong>Variables:</strong> <code>${escapeHtml(varsUsed)}</code> · <a href="${sample.file}">Open rendered HTML</a></p>
    </div>
    <div class="viewports">
      <div>
        <div class="vp-label">Desktop (600 px) — Light</div>
        <iframe src="${sample.file}" width="600" height="580" loading="lazy"></iframe>
      </div>
      <div>
        <div class="vp-label">Mobile (375 px) — Light</div>
        <iframe src="${sample.file}" width="375" height="580" loading="lazy"></iframe>
      </div>
      <div>
        <div class="vp-label">Desktop (600 px) — Dark Simulation</div>
        <div class="dark-sim">
          <iframe src="${sample.file}" width="600" height="580" loading="lazy"></iframe>
        </div>
      </div>
    </div>
  </section>`);
}

const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>VoltFlow Supabase Auth Email Templates Preview</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px; font-family: system-ui, -apple-system, sans-serif; background: #F2F2EE; color: #242725; }
  h1, h2 { margin: 0 0 8px; }
  .sample { margin-bottom: 40px; padding: 24px; background: #FDFDFB; border: 1px solid #D8DCD5; border-radius: 16px; }
  .meta { margin-bottom: 16px; font-size: 14px; }
  .viewports { display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start; }
  .vp-label { font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #555B58; }
  iframe { border: 1px solid #D8DCD5; border-radius: 12px; background: #F2F2EE; }
  .dark-sim { padding: 8px; background: #191C1E; border-radius: 14px; color-scheme: dark; }
  .dark-sim iframe { filter: invert(0.9) hue-rotate(180deg); }
</style>
</head>
<body>
  <h1>VoltFlow Supabase Auth Email Templates Preview</h1>
  <p>Rendered from static HTML templates in <code>docs/brand/emails/supabase/</code> with sample Go-template values (Site URL: <code>${escapeHtml(SITE_URL)}</code>).</p>
  ${cards.join('\n')}
</body>
</html>
`;

fs.writeFileSync(path.join(PREVIEW_DIR, 'index.html'), indexHtml, 'utf8');
console.log(`Generated ${SAMPLES.length} Supabase email previews in ${PREVIEW_DIR}`);
