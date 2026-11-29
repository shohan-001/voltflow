import { z } from 'zod';

export const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, 'SUPABASE_SERVICE_ROLE_KEY is required'),
  CLAIM_CODE_PEPPER: z.string().min(32, 'CLAIM_CODE_PEPPER must be at least 32 characters long'),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:3000'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  REQUIRE_EMAIL_CONFIRMATION: z.preprocess((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') return val.toLowerCase() === 'true';
    return false;
  }, z.boolean()).default(false),

  // MQTT Ingestion Configuration
  MQTT_ENABLED: z.preprocess((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') return val.toLowerCase() === 'true';
    if (val === undefined) return true;
    return val;
  }, z.boolean()).default(true),
  MQTT_URL: z.string().optional(),
  MQTT_USERNAME: z.string().optional(),
  MQTT_PASSWORD: z.string().optional(),
  MQTT_CA_PATH: z.string().optional(),
  MQTT_CA_BASE64: z.string().optional(),

  // DB Telemetry Write Policy & Rollup Engine
  DB_FLUSH_INTERVAL_MS: z.coerce.number().int().min(1000).default(5000),
  STALE_TIMEOUT_MS: z.coerce.number().int().min(1000).default(20000),
  ROLLUP_ENABLED: z.preprocess((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') return val.toLowerCase() === 'true';
    if (val === undefined) return true;
    return val;
  }, z.boolean()).default(true),
  ROLLUP_INTERVAL_MS: z.coerce.number().int().min(1000).default(60000),

  // WebSocket Live Feed Capacity Caps
  WS_MAX_UNAUTH: z.coerce.number().int().min(1).default(200),
  WS_MAX_PER_IP: z.coerce.number().int().min(1).default(20),

  // Email Notifications (Resend & Queued Outbox)
  EMAIL_ENABLED: z.preprocess((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') return val.toLowerCase() === 'true';
    return false;
  }, z.boolean()).default(false),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('VoltFlow <no-reply@mail.isharaka.tech>'),
  APP_BASE_URL: z.string().url().default('http://localhost:5173'),
  EMAIL_DAILY_CAP: z.coerce.number().int().min(1).default(80),
  EMAIL_PER_USER_DAILY_CAP: z.coerce.number().int().min(1).default(10),
  EMAIL_TEST_ALLOWLIST: z.string().optional(),
  SUPABASE_SEND_EMAIL_HOOK_SECRET: z.string().optional(),
});

export type EnvConfig = Omit<
  z.infer<typeof EnvSchema>,
  'MQTT_ENABLED' | 'DB_FLUSH_INTERVAL_MS' | 'STALE_TIMEOUT_MS' | 'ROLLUP_ENABLED' | 'ROLLUP_INTERVAL_MS'
> & {
  corsOriginsList: string[];
  mqttCaBuffer?: Buffer;
  MQTT_ENABLED?: boolean;
  DB_FLUSH_INTERVAL_MS?: number;
  STALE_TIMEOUT_MS?: number;
  ROLLUP_ENABLED?: boolean;
  ROLLUP_INTERVAL_MS?: number;
  WS_MAX_UNAUTH?: number;
  WS_MAX_PER_IP?: number;
};

export function loadEnv(envInput: Record<string, string | undefined> = process.env): EnvConfig {
  const result = EnvSchema.safeParse(envInput);
  if (!result.success) {
    const errorDetails = result.error.errors
      .map((e) => `  - ${e.path.join('.')}: ${e.message}`)
      .join('\n');
    throw new Error(
      `[VoltFlow API Configuration Error] Failed to validate environment variables:\n${errorDetails}`
    );
  }

  const rawOrigins = result.data.CORS_ORIGINS || '';
  const origins = rawOrigins
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  // In production, enforce strict fail-closed CORS: wildcard '*' or empty list is disallowed
  if (result.data.NODE_ENV === 'production') {
    if (origins.length === 0 || origins.includes('*')) {
      throw new Error(
        '[VoltFlow API Configuration Error] CORS_ORIGINS cannot be empty or contain "*" in production environment.'
      );
    }
    if (!result.data.APP_BASE_URL.startsWith('https://')) {
      throw new Error(
        '[VoltFlow API Configuration Error] APP_BASE_URL must use https:// in production.'
      );
    }
  }

  // Email Configuration Validation
  if (result.data.EMAIL_ENABLED) {
    if (!result.data.RESEND_API_KEY || result.data.RESEND_API_KEY.trim() === '') {
      throw new Error(
        '[VoltFlow API Configuration Error] RESEND_API_KEY is required when EMAIL_ENABLED is true.'
      );
    }
  }

  // MQTT Ingestion Validation
  if (result.data.MQTT_ENABLED) {
    if (!result.data.MQTT_URL) {
      throw new Error(
        '[VoltFlow API Configuration Error] MQTT_URL is required when MQTT_ENABLED is true.'
      );
    }

    if (result.data.NODE_ENV === 'production') {
      if (!result.data.MQTT_URL.startsWith('mqtts://')) {
        throw new Error(
          '[VoltFlow API Configuration Error] MQTT_URL must start with mqtts:// in production.'
        );
      }
    } else {
      if (
        !result.data.MQTT_URL.startsWith('mqtt://') &&
        !result.data.MQTT_URL.startsWith('mqtts://')
      ) {
        throw new Error(
          '[VoltFlow API Configuration Error] MQTT_URL must start with mqtt:// or mqtts://'
        );
      }
    }

    if (!result.data.MQTT_USERNAME) {
      throw new Error(
        '[VoltFlow API Configuration Error] MQTT_USERNAME is required when MQTT_ENABLED is true.'
      );
    }

    if (!result.data.MQTT_PASSWORD) {
      throw new Error(
        '[VoltFlow API Configuration Error] MQTT_PASSWORD is required when MQTT_ENABLED is true.'
      );
    }
  }

  // Base64 CA Certificate validation and decoding (precedence: MQTT_CA_BASE64 over MQTT_CA_PATH)
  let mqttCaBuffer: Buffer | undefined;
  if (result.data.MQTT_CA_BASE64 !== undefined && result.data.MQTT_CA_BASE64.trim() !== '') {
    const raw = result.data.MQTT_CA_BASE64.replace(/\s+/g, '');
    const base64Regex = /^[A-Za-z0-9+/]+={0,2}$/;
    if (raw.length === 0 || raw.length % 4 !== 0 || !base64Regex.test(raw)) {
      throw new Error(
        '[VoltFlow API Configuration Error] Invalid MQTT_CA_BASE64: value is not valid base64.'
      );
    }
    const decoded = Buffer.from(raw, 'base64');
    const decodedText = decoded.toString('utf-8');
    if (!decodedText.includes('BEGIN CERTIFICATE')) {
      throw new Error(
        '[VoltFlow API Configuration Error] Invalid MQTT_CA_BASE64: decoded certificate does not contain "BEGIN CERTIFICATE".'
      );
    }
    mqttCaBuffer = decoded;
  }

  return {
    ...result.data,
    corsOriginsList: origins,
    ...(mqttCaBuffer ? { mqttCaBuffer } : {}),
  };
}
