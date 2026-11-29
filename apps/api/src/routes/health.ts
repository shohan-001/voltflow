import { FastifyInstance, FastifyPluginOptions } from 'fastify';

export interface HealthRouteOptions extends FastifyPluginOptions {
  getMqttHealth?: () => { connected: boolean; devicesSeen: number };
  getIngestHealthy?: () => boolean;
}

export async function healthRoutes(app: FastifyInstance, opts: HealthRouteOptions) {
  const { getMqttHealth, getIngestHealthy } = opts;

  app.get('/healthz', { config: { rateLimit: false } }, async () => {
    const mqtt = getMqttHealth ? getMqttHealth() : { connected: false, devicesSeen: 0 };
    const ingestHealthy = getIngestHealthy ? getIngestHealthy() : true;
    const commit = process.env.GIT_COMMIT?.trim() || 'unknown';
    const builtAt = process.env.BUILD_TIME?.trim() || 'unknown';
    return {
      status: ingestHealthy ? 'ok' : 'degraded',
      service: 'voltflow-cloud-api',
      timestamp: new Date().toISOString(),
      ingestHealthy,
      mqtt,
      build: {
        commit,
        builtAt,
      },
    };
  });
}
