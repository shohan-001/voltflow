import fastify, { FastifyInstance, FastifyServerOptions } from 'fastify';
import fs from 'node:fs';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import { EnvConfig, loadEnv } from './config/env';
import { TelemetryIngestService } from './ingest/telemetryIngest';
import { createSupabaseServiceClient, VoltFlowSupabaseClient } from './lib/supabase';
import { TokenAuthCache } from './lib/tokenCache';
import { VoltFlowMqttClient } from './mqtt/client';
import { createAuthHooks } from './plugins/auth';
import { RollupService } from './rollup/rollupService';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { deviceRoutes } from './routes/devices';
import { healthRoutes } from './routes/health';
import { meRoutes } from './routes/me';
import { webhookRoutes } from './routes/webhooks';
import { EmailService } from './services/emailService';
import { EmailWorker } from './services/emailWorker';
import { AppError, formatError } from './utils/errors';
import { createPinoLogger } from './utils/logger';
import { InMemoryDeviceRateLimiter } from './utils/rateLimiter';
import { WebSocketGateway } from './ws/gateway';
import { AlertEngine } from './alerts/alertEngine';

export interface BuildAppOptions {
  env?: Partial<EnvConfig>;
  supabaseClient?: VoltFlowSupabaseClient;
  supabase?: VoltFlowSupabaseClient;
  tokenCache?: TokenAuthCache;
  deviceRateLimiter?: InMemoryDeviceRateLimiter;
  mqttClient?: VoltFlowMqttClient;
  telemetryIngest?: TelemetryIngestService;
  rollupService?: RollupService;
  wsGateway?: WebSocketGateway;
  alertEngine?: AlertEngine;
  emailService?: EmailService;
  emailWorker?: EmailWorker;
  fetchFn?: typeof fetch;
  fastifyOptions?: FastifyServerOptions;
  loggerDestination?: any;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const defaultEnv: EnvConfig = {
    PORT: 4000,
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
    CLAIM_CODE_PEPPER: 'pepper-pepper-pepper-min-32-chars-long',
    CORS_ORIGINS: 'http://localhost:5173',
    TRUST_PROXY_HOPS: 0,
    REQUIRE_EMAIL_CONFIRMATION: false,
    MQTT_ENABLED: false,
    MQTT_URL: undefined,
    MQTT_USERNAME: undefined,
    MQTT_PASSWORD: undefined,
    MQTT_CA_PATH: undefined,
    DB_FLUSH_INTERVAL_MS: 5000,
    ROLLUP_ENABLED: false,
    ROLLUP_INTERVAL_MS: 60000,
    WS_MAX_UNAUTH: 200,
    WS_MAX_PER_IP: 20,
    EMAIL_ENABLED: false,
    RESEND_API_KEY: undefined,
    EMAIL_FROM: 'VoltFlow <notifications@voltflow.isharaka.tech>',
    APP_BASE_URL: 'http://localhost:5173',
    EMAIL_DAILY_CAP: 80,
    EMAIL_PER_USER_DAILY_CAP: 10,
    SUPABASE_SEND_EMAIL_HOOK_SECRET: undefined,
    corsOriginsList: ['http://localhost:5173'],
  };

  const env: EnvConfig = options.env
    ? {
        ...defaultEnv,
        ...options.env,
        corsOriginsList:
          options.env.corsOriginsList ||
          (options.env.CORS_ORIGINS
            ? options.env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
            : defaultEnv.corsOriginsList),
      }
    : loadEnv();
  const rawTp = options.fastifyOptions?.trustProxy;
  const hops =
    rawTp !== undefined
      ? typeof rawTp === 'number'
        ? rawTp
        : typeof rawTp === 'function'
          ? rawTp
          : 0
      : env.TRUST_PROXY_HOPS;

  const trustProxyConfig =
    typeof hops === 'function'
      ? hops
      : typeof hops === 'number' && hops > 0
        ? (_addr: string, hop: number) => hop < hops
        : false;

  const hasExplicitLogger =
    options.fastifyOptions?.logger !== undefined ||
    (options.fastifyOptions as any)?.loggerInstance !== undefined;

  const defaultLoggerInstance = hasExplicitLogger
    ? undefined
    : createPinoLogger(options.loggerDestination);

  const app = fastify({
    ...(defaultLoggerInstance ? { loggerInstance: defaultLoggerInstance } : {}),
    trustProxy: trustProxyConfig,
    bodyLimit: 10 * 1024,
    ...options.fastifyOptions,
  });

  // Allow empty bodies on requests that include Content-Type: application/json but 0-length payload
  app.addHook('onRequest', async (req) => {
    const cl = req.headers['content-length'];
    if (cl === '0' && req.headers['content-type']?.includes('application/json')) {
      delete req.headers['content-type'];
      if (req.raw?.headers) {
        delete req.raw.headers['content-type'];
      }
    }
  });

  // 1. Security Headers
  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  });

  // 2. CORS Handling
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (env.corsOriginsList.includes('*')) return cb(null, true);
      if (env.corsOriginsList.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // 3. Global Rate Limiter
  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
    allowList: (req) => req.url === '/healthz' || (req as any).routerPath === '/healthz',
    errorResponseBuilder: (_req, context) => {
      const err = formatError('TOO_MANY_REQUESTS', 'Rate limit exceeded. Please try again later.') as any;
      err.statusCode = context.statusCode || 429;
      return err;
    },
  });

  let wsGateway: WebSocketGateway;

  // Pre-close hook registered BEFORE @fastify/websocket so WebSockets close cleanly with code 1001
  app.addHook('preClose', async () => {
    if (wsGateway) {
      try {
        await wsGateway.closeAll(1001, 'Server shutting down');
      } catch (err) {
        app.log.warn({ err }, 'Error closing WebSockets during preClose');
      }
    }
  });

  // 4. WebSocket Support
  await app.register(websocket, {
    options: {
      maxPayload: 4096, // 4 KB max message payload
    },
  });

  // 5. Shared Dependencies
  const supabase =
    options.supabaseClient ||
    options.supabase ||
    createSupabaseServiceClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const tokenCache = options.tokenCache || new TokenAuthCache(30);
  const deviceRateLimiter =
    options.deviceRateLimiter || new InMemoryDeviceRateLimiter(10, 3600 * 1000);

  // 6. Auth Hooks
  const { authenticate, requireAdmin } = createAuthHooks(supabase, tokenCache);

  // 7. Ingestion & MQTT Integration
  const telemetryIngest =
    options.telemetryIngest ||
    new TelemetryIngestService({
      supabase,
      logger: app.log,
      dbFlushIntervalMs: env.DB_FLUSH_INTERVAL_MS,
      staleTimeoutMs: env.STALE_TIMEOUT_MS,
    });

  let mqttClient = options.mqttClient;
  if (!mqttClient && env.MQTT_ENABLED && env.MQTT_URL) {
    let caBuffer: Buffer | undefined = env.mqttCaBuffer;
    if (!caBuffer && env.MQTT_CA_BASE64 && env.MQTT_CA_BASE64.trim() !== '') {
      const raw = env.MQTT_CA_BASE64.replace(/\s+/g, '');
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
      caBuffer = decoded;
    }
    if (!caBuffer && env.MQTT_CA_PATH) {
      try {
        caBuffer = fs.readFileSync(env.MQTT_CA_PATH);
      } catch (caErr: any) {
        throw new Error(
          `Failed to read MQTT CA certificate from MQTT_CA_PATH (${env.MQTT_CA_PATH}): ${caErr.message}`
        );
      }
    }

    mqttClient = new VoltFlowMqttClient({
      url: env.MQTT_URL,
      username: env.MQTT_USERNAME,
      password: env.MQTT_PASSWORD,
      ca: caBuffer,
      logger: app.log,
    });
  }

  if (mqttClient) {
    mqttClient.addMessageHandler(async (topic, payload) => {
      try {
        await telemetryIngest.handleMessage(topic, payload);
      } catch (err: any) {
        telemetryIngest.getDropCounters().increment('handler_error');
        app.log.error(
          { topic, err: err instanceof Error ? err.message : String(err) },
          'Unhandled exception in MQTT message handler callback'
        );
      }
    });

    if (!mqttClient.connected) {
      mqttClient.connect().catch((err) => {
        app.log.error({ err }, 'Initial MQTT connection attempt failed');
      });
    }
  }

  // 8. WebSocket Gateway
  wsGateway =
    options.wsGateway ||
    new WebSocketGateway({
      supabase,
      tokenCache,
      telemetryIngest,
      logger: app.log,
      maxUnauthSockets: env.WS_MAX_UNAUTH,
      maxPerIp: env.WS_MAX_PER_IP,
    });

  // 9. Rollup Service
  const rollupService =
    options.rollupService ||
    new RollupService({
      supabase,
      intervalMs: env.ROLLUP_INTERVAL_MS,
      enabled: env.ROLLUP_ENABLED,
      logger: app.log,
    });

  // 10. Email Service & Worker
  const emailService =
    options.emailService ||
    new EmailService({
      supabase,
      logger: app.log,
    });

  const emailWorker =
    options.emailWorker ||
    new EmailWorker({
      supabase,
      logger: app.log,
      config: {
        enabled: env.EMAIL_ENABLED,
        resendApiKey: env.RESEND_API_KEY,
        emailFrom: env.EMAIL_FROM,
        appBaseUrl: env.APP_BASE_URL,
        emailDailyCap: env.EMAIL_DAILY_CAP,
        emailPerUserDailyCap: env.EMAIL_PER_USER_DAILY_CAP,
      },
    });

  if (env.EMAIL_ENABLED || options.emailWorker) {
    emailWorker.start();
  }

  // 11. Alert Engine
  const alertEngine =
    options.alertEngine ||
    new AlertEngine({
      supabase,
      logger: app.log,
      onAlert: (deviceId, alert) => {
        wsGateway.broadcastAlert(deviceId, alert);
        // Hook email notification safely in background without blocking
        (async () => {
          try {
            const { data: members, error } = await supabase
              .from('device_members')
              .select('user_id')
              .eq('device_id', deviceId)
              .eq('status', 'approved');

            if (error || !members || members.length === 0) return;

            const { data: dev } = await supabase
              .from('devices')
              .select('name')
              .eq('id', deviceId)
              .maybeSingle();
            const deviceName = dev?.name || deviceId;

            for (const m of members) {
              if (alert.kind === 'device_offline') {
                await emailService.enqueueDeviceOffline({
                  userId: m.user_id,
                  deviceId,
                  deviceName,
                  eventId: alert.id,
                });
              } else {
                await emailService.enqueueAlert({
                  userId: m.user_id,
                  deviceId,
                  deviceName,
                  alert: {
                    id: alert.id,
                    kind: alert.kind,
                    severity: alert.severity,
                    message: alert.message,
                    startedAt: alert.startedAt,
                  },
                });
              }
            }
          } catch (err) {
            app.log.warn({ err, deviceId, alertId: alert.id }, 'Failed to enqueue alert notification emails');
          }
        })();
      },
    });

  telemetryIngest.setAlertEngine(alertEngine);
  await alertEngine.init();

  // Decorators for introspection and testing
  app.decorate('telemetryIngest', telemetryIngest);
  app.decorate('mqttClient', mqttClient || null);
  app.decorate('rollupService', rollupService);
  app.decorate('wsGateway', wsGateway);
  app.decorate('alertEngine', alertEngine);
  app.decorate('emailService', emailService);
  app.decorate('emailWorker', emailWorker);

  // 9. Standardized Error Handling (registered BEFORE routes)
  app.setErrorHandler((error: any, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send(formatError(error.code, error.message, error.details));
    }

    if (error?.validation) {
      return reply.status(400).send(formatError('VALIDATION_ERROR', error.message, error.validation));
    }

    if (error?.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      if (error?.error?.code) {
        return reply.status(error.statusCode).send({
          error: {
            code: error.error.code,
            message: error.error.message,
            ...(error.error.details ? { details: error.error.details } : {}),
          },
        });
      }
      return reply.status(error.statusCode).send(formatError(error.code || 'BAD_REQUEST', error.message));
    }

    request.log.error({ err: error }, 'Unhandled server exception');
    return reply.status(500).send(formatError('INTERNAL_SERVER_ERROR', 'An unexpected server error occurred'));
  });

  // 10. 404 Not Found Handler (registered BEFORE routes)
  app.setNotFoundHandler((request, reply) => {
    return reply.status(404).send(formatError('NOT_FOUND', `Route ${request.method} ${request.url} not found`));
  });

  app.addHook('onClose', async () => {
    // 1. Disconnect MQTT cleanly FIRST so no new messages enter ingestion queue during flush
    if (mqttClient) {
      try {
        await mqttClient.close();
      } catch (err) {
        app.log.warn({ err }, 'Error closing MQTT client during shutdown');
      }
    }

    // 2. Flush telemetry ingest to database bounded by 5000ms
    try {
      const flushPromise = telemetryIngest.flushToDatabase();
      const timeoutPromise = new Promise((_, reject) => {
        const t = setTimeout(() => reject(new Error('DB flush timed out')), 5000);
        if (t.unref) t.unref();
      });
      await Promise.race([flushPromise, timeoutPromise]);
    } catch (err) {
      app.log.warn({ err }, 'Error or timeout flushing telemetry buffer during shutdown');
    }

    // 3. Close WebSockets gateway resources
    try {
      await wsGateway.close();
    } catch (err) {
      app.log.warn({ err }, 'Error closing WebSocket gateway during shutdown');
    }

    // 4. Close tokenCache, rollupService, telemetryIngest, alertEngine, emailWorker intervals
    tokenCache.close();
    rollupService.close();
    alertEngine.close();
    emailWorker.stop();
    await telemetryIngest.close();
  });

  // 10. Register WebSocket Route
  app.get(
    '/api/v1/ws',
    {
      websocket: true,
      preHandler: async (req, reply) => {
        // 1. Check if IP is temporarily blocked due to repeated auth failures
        if (wsGateway.isIpBlocked(req.ip)) {
          return reply
            .status(429)
            .send(formatError('TOO_MANY_REQUESTS', 'IP temporarily blocked due to repeated authentication failures'));
        }

        // 2. Validate Origin against CORS allow-list
        const origin = req.headers.origin;
        const isDevOrTest = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
        if (!origin) {
          if (!isDevOrTest) {
            return reply.status(403).send(formatError('FORBIDDEN', 'Origin header is required'));
          }
          return;
        }
        if (env.corsOriginsList.includes('*') || env.corsOriginsList.includes(origin)) {
          return;
        }
        return reply.status(403).send(formatError('FORBIDDEN', 'Origin not allowed'));
      },
    },
    (socket, req) => {
      wsGateway.handleConnection(socket, req);
    }
  );

  // 12. Register HTTP Routes
  await app.register(healthRoutes, {
    getMqttHealth: () => ({
      connected: mqttClient?.connected ?? false,
      devicesSeen: telemetryIngest.getDevicesSeenCount(),
    }),
    getIngestHealthy: () => telemetryIngest.isIngestHealthy(),
  });
  await app.register(authRoutes, {
    supabase,
    claimCodePepper: env.CLAIM_CODE_PEPPER,
    requireEmailConfirmation: env.REQUIRE_EMAIL_CONFIRMATION,
    deviceRateLimiter,
    emailService,
  });
  await app.register(deviceRoutes, {
    supabase,
    claimCodePepper: env.CLAIM_CODE_PEPPER,
    authenticate,
    deviceRateLimiter,
    telemetryIngest,
    mqttClient,
    wsGateway,
    emailService,
  });
  await app.register(adminRoutes, {
    supabase,
    claimCodePepper: env.CLAIM_CODE_PEPPER,
    requireAdmin,
    emailService,
    dailyCap: env.EMAIL_DAILY_CAP,
  });
  await app.register(meRoutes, {
    supabase,
    authenticate,
  });
  await app.register(webhookRoutes, {
    supabaseUrl: env.SUPABASE_URL,
    appBaseUrl: env.APP_BASE_URL,
    resendApiKey: env.RESEND_API_KEY,
    emailFrom: env.EMAIL_FROM,
    sendEmailHookSecret: env.SUPABASE_SEND_EMAIL_HOOK_SECRET,
    fetchFn: options.fetchFn,
  });

  return app;
}
