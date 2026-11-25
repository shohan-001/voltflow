import { FastifyInstance, FastifyPluginOptions, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  AdminRegisterDeviceRequestSchema,
  AdminUpdateDeviceRequestSchema,
  CreateAnnouncementRequestSchema,
} from '@smartmeter/shared';
import { VoltFlowSupabaseClient } from '../lib/supabase';
import { provisionDevice, rotateDeviceClaimCode } from '../services/provisionDevice';
import { EmailService } from '../services/emailService';
import { AppError, formatError, mapRpcResult } from '../utils/errors';

const DeviceIdParamSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{12}$/i, 'Device ID must be 12 hex characters'),
});

export interface AdminRouteOptions extends FastifyPluginOptions {
  supabase: VoltFlowSupabaseClient;
  claimCodePepper: string;
  requireAdmin: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  emailService?: EmailService;
  dailyCap?: number;
}

export async function adminRoutes(app: FastifyInstance, opts: AdminRouteOptions) {
  const { supabase, claimCodePepper, requireAdmin } = opts;

  /**
   * POST /api/v1/admin/devices
   * Admin provisions a new physical device and generates its initial claim code.
   * Returns the plaintext claim code ONCE.
   */
  app.post(
    '/api/v1/admin/devices',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const parseResult = AdminRegisterDeviceRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send(
          formatError('VALIDATION_ERROR', 'Invalid device payload', parseResult.error.flatten().fieldErrors)
        );
      }

      const { deviceId, customName, locationTag, tariffPerKwhLkr, maxMembers } = parseResult.data;

      try {
        const result = await provisionDevice({
          supabase,
          claimCodePepper,
          deviceId,
          customName,
          locationTag,
          tariffPerKwhLkr,
          maxMembers,
          logger: request.log,
        });
        return reply.status(201).send(result);
      } catch (err: any) {
        if (err instanceof AppError) {
          return reply.status(err.statusCode).send(formatError(err.code, err.message));
        }
        request.log.error({ err }, 'Failed to provision device');
        return reply.status(500).send(formatError('CREATION_FAILED', 'Failed to create device'));
      }
    }
  );

  /**
   * GET /api/v1/admin/devices
   * List all registered devices with member counts, owner details, and online status.
   */
  app.get(
    '/api/v1/admin/devices',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const { data: devices, error: deviceError } = await supabase
        .from('devices')
        .select('*')
        .order('created_at', { ascending: false });

      if (deviceError) {
        request.log.error({ err: deviceError }, 'Failed to list admin devices');
        return reply.status(500).send(formatError('QUERY_FAILED', 'Failed to fetch devices'));
      }

      // Fetch all approved memberships to calculate counts
      const { data: members } = await supabase
        .from('device_members')
        .select('device_id, status')
        .eq('status', 'approved');

      const memberCounts = new Map<string, number>();
      for (const m of members || []) {
        memberCounts.set(m.device_id, (memberCounts.get(m.device_id) || 0) + 1);
      }

      // Fetch owner emails via getUserById for distinct owner IDs (capped at 100 IDs)
      const distinctOwnerIds = Array.from(
        new Set(
          (devices || [])
            .map((d) => d.owner_id)
            .filter((id): id is string => Boolean(id))
        )
      ).slice(0, 100);

      const userMap = new Map<string, string>();
      await Promise.all(
        distinctOwnerIds.map(async (uid) => {
          try {
            const { data, error } = await supabase.auth.admin.getUserById(uid);
            if (!error && data?.user?.email) {
              userMap.set(uid, data.user.email);
            } else {
              userMap.set(uid, '');
            }
          } catch {
            userMap.set(uid, '');
          }
        })
      );

      let profiles: any[] = [];
      if (distinctOwnerIds.length > 0) {
        const { data: fetchedProfiles } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', distinctOwnerIds);
        profiles = fetchedProfiles || [];
      }

      const profileMap = new Map((profiles || []).map((p) => [p.id, p.full_name || '']));

      const result = (devices || []).map((d) => ({
        deviceId: d.id,
        customName: d.name,
        locationTag: d.location_tag || null,
        tariffPerKwhLkr: Number(d.tariff_per_kwh_lkr),
        maxMembers: d.max_members,
        memberCount: memberCounts.get(d.id) || 0,
        ownerId: d.owner_id || null,
        ownerEmail: d.owner_id ? userMap.get(d.owner_id) || null : null,
        ownerName: d.owner_id ? profileMap.get(d.owner_id) || null : null,
        online: Boolean(d.online),
        relayState: d.relay_state,
        lastSeenAt: d.last_seen_at || null,
        claimedAt: d.claimed_at || null,
      }));

      return reply.status(200).send(result);
    }
  );

  /**
   * PATCH /api/v1/admin/devices/:id
   * Admin updates device metadata or adjusts member capacity limit.
   */
  app.patch(
    '/api/v1/admin/devices/:id',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const parseParams = DeviceIdParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid device ID format'));
      }

      const parseBody = AdminUpdateDeviceRequestSchema.safeParse(request.body);
      if (!parseBody.success) {
        return reply.status(400).send(
          formatError('VALIDATION_ERROR', 'Invalid update payload', parseBody.error.flatten().fieldErrors)
        );
      }

      const deviceId = parseParams.data.id.toLowerCase();
      const { customName, locationTag, tariffPerKwhLkr, maxMembers } = parseBody.data;

      // 1. Check device existence FIRST before calling any RPC or applying updates
      const { data: existingDevice, error: fetchError } = await supabase
        .from('devices')
        .select('id')
        .eq('id', deviceId)
        .single();

      if (fetchError || !existingDevice) {
        return reply.status(404).send(formatError('DEVICE_NOT_FOUND', 'Device not found'));
      }

      // 2. If maxMembers is specified, invoke RPC set_max_members()
      if (maxMembers !== undefined) {
        const { data: code, error: rpcError } = await supabase.rpc('set_max_members', {
          p_device: deviceId,
          p_max: maxMembers,
        });

        if (rpcError || !code) {
          request.log.error({ err: rpcError }, 'set_max_members RPC failed');
          return reply.status(500).send(formatError('UPDATE_FAILED', 'Failed to update member capacity'));
        }

        if (code !== 'UPDATED') {
          const mapped = mapRpcResult(code);
          return reply.status(mapped.status).send(formatError(mapped.code, mapped.message));
        }
      }

      // 3. Update remaining fields on devices table
      const updates: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (customName !== undefined) updates.name = customName;
      if (locationTag !== undefined) updates.location_tag = locationTag;
      if (tariffPerKwhLkr !== undefined) updates.tariff_per_kwh_lkr = tariffPerKwhLkr;

      if (Object.keys(updates).length > 1) {
        const { error: updateError } = await supabase
          .from('devices')
          .update(updates)
          .eq('id', deviceId);

        if (updateError) {
          request.log.error({ err: updateError }, 'Failed to update device record');
          return reply.status(500).send(formatError('UPDATE_FAILED', 'Failed to update device'));
        }
      }

      // 4. Return updated device
      const { data: updatedDevice } = await supabase
        .from('devices')
        .select('*')
        .eq('id', deviceId)
        .single();

      return reply.status(200).send({
        deviceId: updatedDevice?.id,
        customName: updatedDevice?.name,
        locationTag: updatedDevice?.location_tag || null,
        tariffPerKwhLkr: Number(updatedDevice?.tariff_per_kwh_lkr),
        maxMembers: updatedDevice?.max_members,
        online: Boolean(updatedDevice?.online),
        relayState: updatedDevice?.relay_state,
        updatedAt: updatedDevice?.updated_at,
      });
    }
  );

  /**
   * POST /api/v1/admin/devices/:id/claim-code/rotate
   * Admin rotates claim code for any device. Returns plaintext code ONCE.
   */
  app.post(
    '/api/v1/admin/devices/:id/claim-code/rotate',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const parseParams = DeviceIdParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid device ID format'));
      }

      const deviceId = parseParams.data.id.toLowerCase();

      try {
        const result = await rotateDeviceClaimCode({
          supabase,
          claimCodePepper,
          deviceId,
          logger: request.log,
        });
        return reply.status(200).send(result);
      } catch (err: any) {
        if (err instanceof AppError) {
          return reply.status(err.statusCode).send(formatError(err.code, err.message));
        }
        request.log.error({ err }, 'Admin failed to rotate claim code');
        return reply.status(500).send(formatError('ROTATION_FAILED', 'Failed to rotate claim code'));
      }
    }
  );

  // Rate limiter for announcements: max 5 per hour
  const announcementTimestamps: number[] = [];
  function checkAnnouncementRateLimit(): boolean {
    const oneHourAgo = Date.now() - 3600 * 1000;
    while (announcementTimestamps.length > 0 && announcementTimestamps[0] < oneHourAgo) {
      announcementTimestamps.shift();
    }
    if (announcementTimestamps.length >= 5) {
      return false;
    }
    announcementTimestamps.push(Date.now());
    return true;
  }

  async function resolveRecipients(
    audience: 'all' | 'owners' | 'device',
    deviceId?: string | null,
    important = false
  ): Promise<string[]> {
    let candidateUserIds: string[] = [];

    if (audience === 'device' && deviceId) {
      const { data } = await supabase
        .from('device_members')
        .select('user_id')
        .eq('device_id', deviceId.toLowerCase())
        .eq('status', 'approved');
      candidateUserIds = Array.from(new Set((data || []).map((r) => r.user_id)));
    } else if (audience === 'owners') {
      const { data } = await supabase
        .from('device_members')
        .select('user_id')
        .eq('role', 'owner')
        .eq('status', 'approved');
      candidateUserIds = Array.from(new Set((data || []).map((r) => r.user_id)));
    } else {
      // audience === 'all'
      try {
        const { data } = await supabase.auth.admin.listUsers({ perPage: 1000 });
        candidateUserIds = (data?.users || []).map((u) => u.id);
      } catch {
        const { data } = await supabase.from('device_members').select('user_id');
        candidateUserIds = Array.from(new Set((data || []).map((r) => r.user_id)));
      }
    }

    if (important || candidateUserIds.length === 0) {
      return candidateUserIds;
    }

    // Filter out users who turned off announcements
    const { data: optOuts } = await supabase
      .from('notification_prefs')
      .select('user_id')
      .in('user_id', candidateUserIds)
      .eq('announcements', false);

    const optOutSet = new Set((optOuts || []).map((r) => r.user_id));
    return candidateUserIds.filter((id) => !optOutSet.has(id));
  }

  /**
   * POST /api/v1/admin/announcements
   * Admin creates or previews an announcement broadcast.
   */
  app.post(
    '/api/v1/admin/announcements',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const parseResult = CreateAnnouncementRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send(
          formatError('VALIDATION_ERROR', 'Invalid announcement payload', parseResult.error.flatten().fieldErrors)
        );
      }

      const { subject, body, audience, deviceId, important, confirm } = parseResult.data;
      const { emailService, dailyCap } = opts;

      // Dry run mode (confirm !== true)
      if (!confirm) {
        const recipientIds = await resolveRecipients(audience, deviceId, important);
        const recipientCount = recipientIds.length;
        const cap = dailyCap || 80;
        const estimatedDaysToDeliver = Math.max(1, Math.ceil(recipientCount / cap));

        return reply.status(200).send({
          dryRun: true,
          recipientCount,
          estimatedDaysToDeliver,
        });
      }

      // Confirmation mode: check rate limit (max 5 per hour)
      if (!checkAnnouncementRateLimit()) {
        return reply.status(429).send(
          formatError('RATE_LIMIT_EXCEEDED', 'Announcement creation rate limit exceeded (maximum 5 per hour)')
        );
      }

      const recipientIds = await resolveRecipients(audience, deviceId, important);
      const recipientCount = recipientIds.length;
      const adminUser = (request as any).user;
      const adminUserId = adminUser?.userId || adminUser?.id;

      const { data: ann, error: insertError } = await supabase
        .from('announcements')
        .insert({
          created_by: adminUserId,
          subject,
          body,
          audience,
          device_id: deviceId ? deviceId.toLowerCase() : null,
          important,
          recipient_count: recipientCount,
        })
        .select('*')
        .single();

      if (insertError || !ann) {
        request.log.error({ err: insertError }, 'Failed to create announcement row');
        return reply.status(500).send(formatError('DATABASE_ERROR', 'Failed to create announcement'));
      }

      if (emailService) {
        for (const uId of recipientIds) {
          await emailService.enqueueAnnouncement({
            announcementId: ann.id,
            userId: uId,
            subject,
            body,
            important,
          });
        }
      }

      request.log.info(
        { audit: true, action: 'create_announcement', announcementId: ann.id, recipientCount, audience },
        'Admin announcement created and queued'
      );

      return reply.status(201).send({
        announcementId: ann.id,
        recipientCount,
        status: 'queued',
      });
    }
  );

  /**
   * GET /api/v1/admin/announcements
   * Admin lists announcements and their delivery progress.
   */
  app.get(
    '/api/v1/admin/announcements',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const { data: announcements, error } = await supabase
        .from('announcements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) {
        request.log.error({ err: error }, 'Failed to list announcements');
        return reply.status(500).send(formatError('DATABASE_ERROR', 'Failed to list announcements'));
      }

      const items = await Promise.all(
        (announcements || []).map(async (ann) => {
          const { data: outboxRows } = await supabase
            .from('email_outbox')
            .select('status')
            .eq('kind', 'announcement')
            .filter('payload->>announcementId', 'eq', ann.id);

          let deliveredCount = 0;
          let failedCount = 0;
          let pendingCount = 0;

          for (const row of outboxRows || []) {
            if (row.status === 'sent') deliveredCount++;
            else if (row.status === 'failed' || row.status === 'skipped') failedCount++;
            else pendingCount++;
          }

          return {
            id: ann.id,
            createdBy: ann.created_by,
            subject: ann.subject,
            body: ann.body,
            audience: ann.audience,
            deviceId: ann.device_id,
            important: Boolean(ann.important),
            createdAt: ann.created_at,
            recipientCount: ann.recipient_count || 0,
            deliveredCount,
            failedCount,
            pendingCount,
          };
        })
      );

      return reply.status(200).send({ announcements: items });
    }
  );
}
