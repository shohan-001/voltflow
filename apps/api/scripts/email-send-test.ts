import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertTestSendAllowed, EMAIL_SAMPLES } from '../src/services/emailTestAllowlist';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_DIR = path.resolve(__dirname, '..');

function loadLocalEnv(): void {
  const envPath = path.join(API_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

function parseArgs(argv: string[]) {
  let to = '';
  let template = 'test';
  let allowProduction = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--to' && argv[i + 1]) {
      to = argv[++i];
    } else if (arg === '--template' && argv[i + 1]) {
      template = argv[++i];
    } else if (arg === '--allow-production') {
      allowProduction = true;
    }
  }
  return { to, template, allowProduction };
}

async function main() {
  loadLocalEnv();
  const { to, template, allowProduction } = parseArgs(process.argv.slice(2));

  assertTestSendAllowed({
    to,
    allowlistRaw: process.env.EMAIL_TEST_ALLOWLIST,
    nodeEnv: process.env.NODE_ENV,
    allowProductionFlag: allowProduction,
  });

  const sample = EMAIL_SAMPLES.find((s) => s.name === template);
  if (!sample) {
    const validNames = EMAIL_SAMPLES.map((s) => s.name).join(', ');
    throw new Error(`Unknown --template "${template}". Available: ${validNames}`);
  }

  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    throw new Error('RESEND_API_KEY is not configured in environment.');
  }

  const appBaseUrl = process.env.APP_BASE_URL || 'https://voltflow.isharaka.tech';
  const emailFrom = process.env.EMAIL_FROM || 'VoltFlow <no-reply@voltflow.isharaka.tech>';
  const content = sample.render(appBaseUrl);

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: emailFrom,
      to: [to.trim()],
      subject: content.subject,
      text: content.text,
      html: content.html,
      ...(content.headers ? { headers: content.headers } : {}),
    }),
    signal: AbortSignal.timeout(10000),
  });

  // Never log API key or recipient email
  console.log(`Status: ${response.ok ? 'sent' : 'failed'} (template=${sample.name}, http=${response.status})`);
  if (!response.ok) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
