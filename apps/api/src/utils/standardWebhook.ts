import { createHmac, timingSafeEqual } from 'node:crypto';

export class WebhookVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebhookVerificationError';
  }
}

/**
 * Parses a Standard Webhooks signing secret.
 * Supports Supabase's `v1,whsec_<base64>` format as well as `whsec_<base64>` or raw base64.
 */
export function parseStandardWebhookSecret(rawSecret: string): Buffer {
  const trimmed = (rawSecret || '').trim();
  if (!trimmed) {
    throw new WebhookVerificationError('Webhook secret is empty');
  }

  const withoutVersion = trimmed.startsWith('v1,') ? trimmed.slice(3) : trimmed;
  const base64Part = withoutVersion.startsWith('whsec_')
    ? withoutVersion.slice('whsec_'.length)
    : withoutVersion;

  if (!base64Part || !/^[A-Za-z0-9+/=]+$/.test(base64Part)) {
    throw new WebhookVerificationError('Invalid base64 webhook secret format');
  }

  const key = Buffer.from(base64Part, 'base64');
  if (key.length < 16) {
    throw new WebhookVerificationError('Decoded webhook secret is too short');
  }
  return key;
}

/**
 * Generates a Standard Webhooks `v1,<base64>` signature header value.
 */
export function signStandardWebhook(params: {
  webhookId: string;
  timestampSeconds: number;
  rawBody: Buffer | string;
  secret: string;
}): string {
  const key = parseStandardWebhookSecret(params.secret);
  const bodyBuf = Buffer.isBuffer(params.rawBody)
    ? params.rawBody
    : Buffer.from(params.rawBody, 'utf8');
  const prefix = Buffer.from(`${params.webhookId}.${params.timestampSeconds}.`, 'utf8');
  const digest = createHmac('sha256', key)
    .update(Buffer.concat([prefix, bodyBuf]))
    .digest('base64');
  return `v1,${digest}`;
}

function readSingleHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string | null {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (typeof raw === 'string') return raw.trim() || null;
  if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'string') {
    return raw[0].trim() || null;
  }
  return null;
}

/**
 * Verifies a Standard Webhooks HTTP request (headers + exact raw body bytes)
 * and enforces replay tolerance (default 300 seconds).
 */
export function verifyStandardWebhook<T = unknown>(params: {
  rawBody: Buffer | string;
  headers: Record<string, string | string[] | undefined>;
  secret: string;
  nowMs?: number;
  toleranceSeconds?: number;
}): T {
  const webhookId = readSingleHeader(params.headers, 'webhook-id');
  const timestampStr = readSingleHeader(params.headers, 'webhook-timestamp');
  const signatureHeader = readSingleHeader(params.headers, 'webhook-signature');

  if (!webhookId || !timestampStr || !signatureHeader) {
    throw new WebhookVerificationError('Missing required Standard Webhooks headers');
  }

  if (!/^\d+$/.test(timestampStr)) {
    throw new WebhookVerificationError('Invalid webhook-timestamp header');
  }

  const timestampSeconds = Number.parseInt(timestampStr, 10);
  const nowSeconds = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const tolerance = params.toleranceSeconds ?? 300;
  if (Math.abs(nowSeconds - timestampSeconds) > tolerance) {
    throw new WebhookVerificationError('Webhook timestamp outside allowed tolerance window');
  }

  const key = parseStandardWebhookSecret(params.secret);
  const bodyBuf = Buffer.isBuffer(params.rawBody)
    ? params.rawBody
    : Buffer.from(params.rawBody, 'utf8');

  const signedPrefix = Buffer.from(`${webhookId}.${timestampSeconds}.`, 'utf8');
  const expectedDigest = createHmac('sha256', key)
    .update(Buffer.concat([signedPrefix, bodyBuf]))
    .digest();

  const signatures = signatureHeader.split(/\s+/).filter(Boolean);
  let matched = false;

  for (const entry of signatures) {
    const commaIdx = entry.indexOf(',');
    if (commaIdx <= 0) continue;
    const version = entry.slice(0, commaIdx);
    const sigBase64 = entry.slice(commaIdx + 1);
    if (version !== 'v1' || !sigBase64) continue;

    const providedDigest = Buffer.from(sigBase64, 'base64');
    if (
      providedDigest.length === expectedDigest.length &&
      timingSafeEqual(expectedDigest, providedDigest)
    ) {
      matched = true;
      break;
    }
  }

  if (!matched) {
    throw new WebhookVerificationError('Invalid webhook signature');
  }

  try {
    return JSON.parse(bodyBuf.toString('utf8')) as T;
  } catch {
    throw new WebhookVerificationError('Invalid JSON payload');
  }
}
