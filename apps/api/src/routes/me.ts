import { FastifyInstance, FastifyPluginOptions, FastifyReply, FastifyRequest } from 'fastify';
import {
  NotificationPrefsSchema,
  UpdateNotificationPrefsSchema,
} from '@smartmeter/shared';
import { VoltFlowSupabaseClient } from '../lib/supabase';
import { formatError } from '../utils/errors';

export interface MeRouteOptions extends FastifyPluginOptions {
  supabase: VoltFlowSupabaseClient;
  authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

export async function meRoutes(app: FastifyInstance, opts: MeRouteOptions) {
  const { supabase, authenticate } = opts;

  /**
   * GET /api/v1/me/notification-prefs
   * Retrieves the authenticated user's notification preferences.
   * If not found, returns system defaults.
   */
  app.get(
    '/api/v1/me/notification-prefs',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const user = (request as any).user;
      const userId = user?.userId || user?.id;
      if (!userId) {
        return reply.status(401).send(formatError('UNAUTHORIZED', 'Authentication required'));
      }

      const { data, error } = await supabase
        .from('notification_prefs')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        request.log.error({ err: error }, 'Failed to query notification_prefs');
        return reply.status(500).send(formatError('DATABASE_ERROR', 'Failed to retrieve notification preferences'));
      }

      if (!data) {
        return reply.status(200).send({
          joinRequests: true,
          membershipDecisions: true,
          alertsCritical: true,
          alertsWarning: false,
          offlineAlerts: true,
          announcements: true,
        });
      }

      return reply.status(200).send({
        joinRequests: Boolean(data.join_requests),
        membershipDecisions: Boolean(data.membership_decisions),
        alertsCritical: Boolean(data.alerts_critical),
        alertsWarning: Boolean(data.alerts_warning),
        offlineAlerts: Boolean(data.offline_alerts),
        announcements: Boolean(data.announcements),
        updatedAt: data.updated_at,
      });
    }
  );

  /**
   * PUT /api/v1/me/notification-prefs
   * Updates the authenticated user's notification preferences.
   */
  app.put(
    '/api/v1/me/notification-prefs',
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const user = (request as any).user;
        const userId = user?.userId || user?.id;
        if (!userId) {
          return reply.status(401).send(formatError('UNAUTHORIZED', 'Authentication required'));
        }

        const parseResult = UpdateNotificationPrefsSchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send(
            formatError('VALIDATION_ERROR', 'Invalid notification preferences payload', parseResult.error.flatten().fieldErrors)
          );
        }

        const body = parseResult.data;
        const updatePayload: Record<string, any> = {
          user_id: userId,
          updated_at: new Date().toISOString(),
        };

        if (body.joinRequests !== undefined) updatePayload.join_requests = body.joinRequests;
        if (body.membershipDecisions !== undefined) updatePayload.membership_decisions = body.membershipDecisions;
        if (body.alertsCritical !== undefined) updatePayload.alerts_critical = body.alertsCritical;
        if (body.alertsWarning !== undefined) updatePayload.alerts_warning = body.alertsWarning;
        if (body.offlineAlerts !== undefined) updatePayload.offline_alerts = body.offlineAlerts;
        if (body.announcements !== undefined) updatePayload.announcements = body.announcements;

        const { data, error } = await supabase
          .from('notification_prefs')
          .upsert(updatePayload, { onConflict: 'user_id' })
          .select('*')
          .single();

        if (error) {
          request.log.error({ err: error }, 'Failed to upsert notification_prefs');
          return reply.status(500).send(formatError('DATABASE_ERROR', 'Failed to update notification preferences'));
        }

        return reply.status(200).send({
          joinRequests: Boolean(data.join_requests),
          membershipDecisions: Boolean(data.membership_decisions),
          alertsCritical: Boolean(data.alerts_critical),
          alertsWarning: Boolean(data.alerts_warning),
          offlineAlerts: Boolean(data.offline_alerts),
          announcements: Boolean(data.announcements),
          updatedAt: data.updated_at,
        });
      } catch (err: any) {
        request.log.error({ err }, 'Unhandled exception in notification-prefs update');
        throw err;
      }
    }
  );
}
