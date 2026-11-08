import { FastifyInstance, FastifyPluginOptions } from 'fastify';

export interface HealthRouteOptions extends FastifyPluginOptions {
  getMqttHealth?: () => { connected: boolean; devicesSeen: number };
}

export async function healthRoutes(app: FastifyInstance, opts: HealthRouteOptions) {
  const { getMqttHealth } = opts;

  app.get('/healthz', { config: { rateLimit: false } }, async () => {
    const mqtt = getMqttHealth ? getMqttHealth() : { connected: false, devicesSeen: 0 };
    return {
      status: 'ok',
      service: 'voltflow-cloud-api',
      timestamp: new Date().toISOString(),
      mqtt,
    };
  });
}
