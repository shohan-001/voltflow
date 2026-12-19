import { FastifyInstance, FastifyPluginOptions, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  JoinDeviceRequestSchema,
  ListAlertsQuerySchema,
  mapWireToMeterTelemetry,
  RelayControlRequestSchema,
  UpdateDeviceRequestSchema,
} from '@smartmeter/shared';
import { VoltFlowSupabaseClient } from '../lib/supabase';
import { TelemetryIngestService } from '../ingest/telemetryIngest';
import { VoltFlowMqttClient } from '../mqtt/client';
import { WebSocketGateway } from '../ws/gateway';
import { generateClaimCode, hashClaimCode, normalizeClaimCode, verifyClaimCode } from '../utils/claimCode';
import { formatError, mapRpcResult } from '../utils/errors';
import { InMemoryDeviceRateLimiter } from '../utils/rateLimiter';
import { InMemoryRelayRateLimiter } from '../utils/relayRateLimiter';
import { EmailService } from '../services/emailService';

const DeviceIdParamSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{12}$/i, 'Device ID must be 12 lowercase hex characters'),
});

const MemberParamSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{12}$/i, 'Device ID must be 12 lowercase hex characters'),
  userId: z.string().uuid('Invalid user UUID parameter'),
});

const RelayCommandsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const AlertEventParamSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{12}$/i, 'Device ID must be 12 lowercase hex characters'),
  eventId: z.string().uuid('Invalid event UUID parameter'),
});

export interface DeviceRouteOptions extends FastifyPluginOptions {
  supabase: VoltFlowSupabaseClient;
  claimCodePepper: string;
  authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  deviceRateLimiter: InMemoryDeviceRateLimiter;
  relayRateLimiter?: InMemoryRelayRateLimiter;
  telemetryIngest?: TelemetryIngestService;
  mqttClient?: VoltFlowMqttClient | null;
  wsGateway?: WebSocketGateway;
  emailService?: EmailService;
}

export async function deviceRoutes(app: FastifyInstance, opts: DeviceRouteOptions) {
  const {
    supabase,
    claimCodePepper,
    authenticate,
    deviceRateLimiter,
    telemetryIngest = (app as any).telemetryIngest,
    mqttClient = (app as any).mqttClient,
    wsGateway = (app as any).wsGateway,
    emailService,
  } = opts;

  const relayRateLimiter = opts.relayRateLimiter || new InMemoryRelayRateLimiter(10, 60000);
  const inFlightRelayCommands = new Set<string>();

  // Helper to ensure authenticated user is approved owner of device
  async function verifyDeviceOwner(deviceId: string, userId: string): Promise<boolean> {
    const { data: member } = await supabase
      .from('device_members')
      .select('role, status')
      .eq('device_id', deviceId)
      .eq('user_id', userId)
      .single();

    return member?.role === 'owner' && member?.status === 'approved';
  }

  async function getDeviceName(devId: string): Promise<string> {
    try {
      const { data } = await supabase.from('devices').select('name').eq('id', devId.toLowerCase()).maybeSingle();
      return data?.name || devId.toLowerCase();
    } catch {
      return devId.toLowerCase();
    }
  }

  // Helper to ensure authenticated user is an approved member (owner or member) of device
  async function verifyApprovedMember(deviceId: string, userId: string): Promise<boolean> {
    const { data: member } = await supabase
      .from('device_members')
      .select('role, status')
      .eq('device_id', deviceId)
      .eq('user_id', userId)
      .single();

    return member?.status === 'approved';
  }

  /**
   * POST /api/v1/devices/join
   * Existing authenticated user joins or claims a smart meter using claim code.
   */
  app.post(
    '/api/v1/devices/join',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseResult = JoinDeviceRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        const fieldErrors = parseResult.error.flatten().fieldErrors;
        // If claimCode is malformed, return the identical generic 401 response as a wrong code
        if (fieldErrors.claimCode && Object.keys(fieldErrors).length === 1) {
          const rawDeviceId = (request.body as any)?.deviceId;
          const normalizedDeviceId =
            typeof rawDeviceId === 'string' && /^[0-9a-f]{12}$/i.test(rawDeviceId)
              ? rawDeviceId.toLowerCase()
              : 'unknown';
          const userDeviceKey = `${request.user!.userId}:${normalizedDeviceId}`;
          deviceRateLimiter.recordFailure(userDeviceKey, normalizedDeviceId);
          return reply.status(401).send(
            formatError('INVALID_CREDENTIALS', 'Invalid device ID or claim code')
          );
        }

        if (fieldErrors.claimCode) {
          delete fieldErrors.claimCode;
        }

        return reply.status(400).send(
          formatError('VALIDATION_ERROR', 'Invalid join request payload', fieldErrors)
        );
      }

      const { deviceId, claimCode } = parseResult.data;
      const normalizedDeviceId = deviceId.toLowerCase();
      const userId = request.user!.userId;
      const userDeviceKey = `${userId}:${normalizedDeviceId}`;

      // 1. Read-only rate limit check (10 failures/hr per user+device, 200 failures/hr backstop per device)
      if (deviceRateLimiter.isBlocked(userDeviceKey, normalizedDeviceId)) {
        return reply.status(429).send(
          formatError(
            'RATE_LIMIT_EXCEEDED',
            'Too many failed attempts to join this device. Please try again later.'
          )
        );
      }

      // 2. Verify Claim Code against device_secrets
      const { data: secretRow, error: secretError } = await supabase
        .from('device_secrets')
        .select('claim_code_hash')
        .eq('device_id', normalizedDeviceId)
        .single();

      const isValidCode =
        !secretError &&
        Boolean(secretRow?.claim_code_hash) &&
        verifyClaimCode(claimCode, secretRow.claim_code_hash, claimCodePepper);

      if (!isValidCode) {
        deviceRateLimiter.recordFailure(userDeviceKey, normalizedDeviceId);
        return reply.status(401).send(
          formatError('INVALID_CREDENTIALS', 'Invalid device ID or claim code')
        );
      }

      // 3. Invoke join_device() RPC
      const { data: joinCode, error: joinError } = await supabase.rpc('join_device', {
        p_user: userId,
        p_device: normalizedDeviceId,
      });

      if (joinError || !joinCode) {
        request.log.error({ err: joinError }, 'join_device RPC failed');
        return reply.status(500).send(
          formatError('JOIN_FAILED', 'Failed to join device')
        );
      }

      if (joinCode === 'OWNER_CREATED') {
        deviceRateLimiter.clear(userDeviceKey);
        return reply.status(200).send({
          deviceId: normalizedDeviceId,
          role: 'owner',
          status: 'approved',
          message: 'Device successfully claimed as owner',
        });
      }

      if (joinCode === 'PENDING') {
        deviceRateLimiter.clear(userDeviceKey);

        if (emailService) {
          try {
            const { data: dev } = await supabase
              .from('devices')
              .select('name, owner_id')
              .eq('id', normalizedDeviceId)
              .maybeSingle();

            if (dev?.owner_id) {
              const { count } = await supabase
                .from('device_members')
                .select('*', { count: 'exact', head: true })
                .eq('device_id', normalizedDeviceId)
                .eq('status', 'pending');

              await emailService.enqueueJoinRequestDigest({
                ownerId: dev.owner_id,
                deviceId: normalizedDeviceId,
                deviceName: dev.name || normalizedDeviceId,
                waitingCount: count || 1,
              });
            }
          } catch (err: any) {
            request.log.warn({ err: err?.message || String(err) }, 'Failed to enqueue join request email (non-fatal)');
          }
        }

        return reply.status(200).send({
          deviceId: normalizedDeviceId,
          role: 'member',
          status: 'pending',
          message: 'Join request submitted and pending owner approval',
        });
      }

      const mapped = mapRpcResult(joinCode);
      return reply.status(mapped.status).send(formatError(mapped.code, mapped.message));
    }
  );

  /**
   * GET /api/v1/devices
   * Retrieves all devices where the caller is an approved owner or member.
   */
  app.get(
    '/api/v1/devices',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const userId = request.user!.userId;

      const { data: memberships, error: memberError } = await supabase
        .from('device_members')
        .select('device_id, role, status')
        .eq('user_id', userId);

      if (memberError) {
        request.log.error({ err: memberError }, 'Failed to fetch user memberships');
        return reply.status(500).send(formatError('QUERY_FAILED', 'Failed to retrieve devices'));
      }

      if (!memberships || memberships.length === 0) {
        return reply.status(200).send([]);
      }

      // Only query the devices table for APPROVED memberships to avoid leaking metadata
      const approvedMemberships = memberships.filter((m) => m.status === 'approved');
      const approvedDeviceIds = approvedMemberships.map((m) => m.device_id);

      let devices: any[] = [];
      if (approvedDeviceIds.length > 0) {
        const { data: fetchedDevices, error: deviceError } = await supabase
          .from('devices')
          .select('*')
          .in('id', approvedDeviceIds);

        if (deviceError) {
          request.log.error({ err: deviceError }, 'Failed to fetch device details');
          return reply.status(500).send(formatError('QUERY_FAILED', 'Failed to retrieve devices'));
        }
        devices = fetchedDevices || [];
      }

      const deviceMap = new Map(devices.map((d) => [d.id, d]));

      const responseDevices = memberships.map((m) => {
        if (m.status === 'approved') {
          const d = deviceMap.get(m.device_id);
          const runtime = telemetryIngest?.getDeviceState(m.device_id.toLowerCase());
          return {
            deviceId: m.device_id,
            customName: d?.name || '',
            locationTag: d?.location_tag || undefined,
            isOnline: runtime ? runtime.online : Boolean(d?.online),
            relayState: runtime?.relayState || d?.relay_state || 'ON',
            tariffPerKwhLkr: d?.tariff_per_kwh_lkr ? Number(d.tariff_per_kwh_lkr) : 42.0,
            maxMembers: d?.max_members,
            memberRole: m.role,
            memberStatus: 'approved' as const,
            claimedAt: d?.claimed_at,
            lastSeenAt: runtime?.lastSeenAt ? runtime.lastSeenAt.toISOString() : d?.last_seen_at,
            lastTelemetryAt: runtime?.lastTelemetryAt ? runtime.lastTelemetryAt.toISOString() : null,
          };
        } else {
          // Pending or rejected return ONLY {deviceId, memberRole, memberStatus}
          return {
            deviceId: m.device_id,
            memberRole: m.role,
            memberStatus: m.status,
          };
        }
      });

      return reply.status(200).send(responseDevices);
    }
  );

  /**
   * PATCH /api/v1/devices/:id
   * Allows the approved device owner to update settings (customName, locationTag, tariffPerKwhLkr).
   */
  app.patch(
    '/api/v1/devices/:id',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseParams = DeviceIdParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid device ID format'));
      }

      const parseBody = UpdateDeviceRequestSchema.safeParse(request.body);
      if (!parseBody.success) {
        return reply.status(400).send(
          formatError('VALIDATION_ERROR', 'Invalid update device payload', parseBody.error.flatten().fieldErrors)
        );
      }

      const deviceId = parseParams.data.id.toLowerCase();
      const userId = request.user!.userId;

      // 1. Authorization: check caller's membership on this device.
      // Must be an approved owner. Non-members, pending, rejected, and regular members return 403.
      // Crucial: checking membership first guarantees device existence is never leaked to non-members.
      const isOwner = await verifyDeviceOwner(deviceId, userId);
      if (!isOwner) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Only the approved device owner can update device settings')
        );
      }

      // 2. Device existence check (only approved owners reach here)
      const { data: existingDevice, error: fetchError } = await supabase
        .from('devices')
        .select('id')
        .eq('id', deviceId)
        .single();

      if (fetchError || !existingDevice) {
        return reply.status(404).send(formatError('DEVICE_NOT_FOUND', 'Device not found'));
      }

      // 3. Build update payload
      const { customName, locationTag, tariffPerKwhLkr } = parseBody.data;
      const updates: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (customName !== undefined) {
        updates.name = customName;
      }
      if (locationTag !== undefined) {
        updates.location_tag = locationTag;
      }
      if (tariffPerKwhLkr !== undefined) {
        updates.tariff_per_kwh_lkr = tariffPerKwhLkr;
      }

      const { error: updateError } = await supabase
        .from('devices')
        .update(updates)
        .eq('id', deviceId);

      if (updateError) {
        request.log.error({ err: updateError, deviceId }, 'Failed to update device settings');
        return reply.status(500).send(formatError('UPDATE_FAILED', 'Failed to update device settings'));
      }

      // 4. Invalidate device cache if present
      (telemetryIngest as any)?.deviceCache?.invalidate(deviceId);

      // 5. Query updated device row and return the approved device shape
      const { data: updatedDevice, error: reloadError } = await supabase
        .from('devices')
        .select('*')
        .eq('id', deviceId)
        .single();

      if (reloadError || !updatedDevice) {
        request.log.error({ err: reloadError, deviceId }, 'Failed to reload updated device');
        return reply.status(500).send(formatError('QUERY_FAILED', 'Failed to reload device after update'));
      }

      const runtime = telemetryIngest?.getDeviceState(deviceId);
      return reply.status(200).send({
        deviceId: updatedDevice.id,
        customName: updatedDevice.name,
        locationTag: updatedDevice.location_tag || undefined,
        isOnline: runtime ? runtime.online : Boolean(updatedDevice.online),
        relayState: runtime?.relayState || updatedDevice.relay_state || 'ON',
        tariffPerKwhLkr: updatedDevice.tariff_per_kwh_lkr ? Number(updatedDevice.tariff_per_kwh_lkr) : 42.0,
        maxMembers: updatedDevice.max_members,
        memberRole: 'owner' as const,
        memberStatus: 'approved' as const,
        claimedAt: updatedDevice.claimed_at,
        lastSeenAt: runtime?.lastSeenAt ? runtime.lastSeenAt.toISOString() : updatedDevice.last_seen_at,
        lastTelemetryAt: runtime?.lastTelemetryAt ? runtime.lastTelemetryAt.toISOString() : null,
      });
    }
  );

  /**
   * GET /api/v1/devices/:id/members
   * Approved device owner retrieves all members and applicants.
   */
  app.get(
    '/api/v1/devices/:id/members',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseParams = DeviceIdParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid device ID format'));
      }

      const deviceId = parseParams.data.id.toLowerCase();
      const userId = request.user!.userId;

      // Verify caller is approved owner
      const isOwner = await verifyDeviceOwner(deviceId, userId);
      if (!isOwner) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Only the approved device owner can view members')
        );
      }

      const { data: members, error: memberError } = await supabase
        .from('device_members')
        .select('user_id, device_id, role, status, requested_at, decided_at, decided_by')
        .eq('device_id', deviceId);

      if (memberError) {
        request.log.error({ err: memberError }, 'Failed to fetch device members');
        return reply.status(500).send(formatError('QUERY_FAILED', 'Failed to retrieve members'));
      }

      const userIds = (members || []).map((m) => m.user_id);
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name')
        .in('id', userIds);

      const profileMap = new Map((profiles || []).map((p) => [p.id, p]));

      // Fetch user emails via getUserById for distinct user IDs (capped at 100 IDs)
      const distinctUserIds = Array.from(new Set(userIds)).slice(0, 100);
      const emailMap = new Map<string, string>();
      await Promise.all(
        distinctUserIds.map(async (uid) => {
          try {
            const { data, error } = await supabase.auth.admin.getUserById(uid);
            if (!error && data?.user?.email) {
              emailMap.set(uid, data.user.email);
            } else {
              emailMap.set(uid, '');
            }
          } catch {
            emailMap.set(uid, '');
          }
        })
      );

      const result = (members || []).map((m) => ({
        userId: m.user_id,
        deviceId: m.device_id,
        email: emailMap.get(m.user_id) || '',
        fullName: profileMap.get(m.user_id)?.full_name || '',
        role: m.role,
        status: m.status,
        joinedAt: m.requested_at,
        decidedAt: m.decided_at,
        decidedBy: m.decided_by,
      }));

      return reply.status(200).send(result);
    }
  );

  /**
   * POST /api/v1/devices/:id/members/:userId/approve
   * Approved owner approves pending applicant.
   */
  app.post(
    '/api/v1/devices/:id/members/:userId/approve',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseParams = MemberParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid path parameters'));
      }

      const deviceId = parseParams.data.id.toLowerCase();
      const targetUserId = parseParams.data.userId;
      const ownerId = request.user!.userId;

      // Owner verification
      const isOwner = await verifyDeviceOwner(deviceId, ownerId);
      if (!isOwner) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Only the approved device owner can approve members')
        );
      }

      const { data: code, error: rpcError } = await supabase.rpc('approve_member', {
        p_owner: ownerId,
        p_device: deviceId,
        p_user: targetUserId,
      });

      if (rpcError || !code) {
        request.log.error({ err: rpcError }, 'approve_member RPC failed');
        return reply.status(500).send(formatError('OPERATION_FAILED', 'Failed to approve member'));
      }

      if (code === 'APPROVED') {
        wsGateway?.invalidateMembership(targetUserId, deviceId);

        if (emailService) {
          getDeviceName(deviceId)
            .then((devName) =>
              emailService.enqueueMembershipDecision({
                userId: targetUserId,
                deviceId,
                deviceName: devName,
                decision: 'approved',
              })
            )
            .catch((err: any) => {
              request.log.warn({ err: err?.message || String(err) }, 'Failed to enqueue approval email (non-fatal)');
            });
        }

        return reply.status(200).send({ message: 'Member request approved successfully' });
      }

      const mapped = mapRpcResult(code);
      return reply.status(mapped.status).send(formatError(mapped.code, mapped.message));
    }
  );

  /**
   * POST /api/v1/devices/:id/members/:userId/reject
   * Approved owner rejects pending applicant.
   */
  app.post(
    '/api/v1/devices/:id/members/:userId/reject',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseParams = MemberParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid path parameters'));
      }

      const deviceId = parseParams.data.id.toLowerCase();
      const targetUserId = parseParams.data.userId;
      const ownerId = request.user!.userId;

      const isOwner = await verifyDeviceOwner(deviceId, ownerId);
      if (!isOwner) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Only the approved device owner can reject members')
        );
      }

      const { data: code, error: rpcError } = await supabase.rpc('reject_member', {
        p_owner: ownerId,
        p_device: deviceId,
        p_user: targetUserId,
      });

      if (rpcError || !code) {
        request.log.error({ err: rpcError }, 'reject_member RPC failed');
        return reply.status(500).send(formatError('OPERATION_FAILED', 'Failed to reject member'));
      }

      if (code === 'REJECTED') {
        wsGateway?.invalidateMembership(targetUserId, deviceId);
        wsGateway?.revokeDeviceAccess(targetUserId, deviceId);

        if (emailService) {
          getDeviceName(deviceId)
            .then((devName) =>
              emailService.enqueueMembershipDecision({
                userId: targetUserId,
                deviceId,
                deviceName: devName,
                decision: 'rejected',
              })
            )
            .catch((err: any) => {
              request.log.warn({ err: err?.message || String(err) }, 'Failed to enqueue rejection email (non-fatal)');
            });
        }

        return reply.status(200).send({ message: 'Member application rejected' });
      }

      const mapped = mapRpcResult(code);
      return reply.status(mapped.status).send(formatError(mapped.code, mapped.message));
    }
  );

  /**
   * DELETE /api/v1/devices/:id/members/:userId
   * Approved owner removes a member.
   */
  app.delete(
    '/api/v1/devices/:id/members/:userId',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseParams = MemberParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid path parameters'));
      }

      const deviceId = parseParams.data.id.toLowerCase();
      const targetUserId = parseParams.data.userId;
      const ownerId = request.user!.userId;

      const isOwner = await verifyDeviceOwner(deviceId, ownerId);
      if (!isOwner) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Only the approved device owner can remove members')
        );
      }

      const { data: code, error: rpcError } = await supabase.rpc('remove_member', {
        p_owner: ownerId,
        p_device: deviceId,
        p_user: targetUserId,
      });

      if (rpcError || !code) {
        request.log.error({ err: rpcError }, 'remove_member RPC failed');
        return reply.status(500).send(formatError('OPERATION_FAILED', 'Failed to remove member'));
      }

      if (code === 'REMOVED') {
        wsGateway?.invalidateMembership(targetUserId, deviceId);
        wsGateway?.revokeDeviceAccess(targetUserId, deviceId);

        if (emailService) {
          getDeviceName(deviceId)
            .then((devName) =>
              emailService.enqueueMembershipDecision({
                userId: targetUserId,
                deviceId,
                deviceName: devName,
                decision: 'removed',
              })
            )
            .catch((err: any) => {
              request.log.warn({ err: err?.message || String(err) }, 'Failed to enqueue removal email (non-fatal)');
            });
        }

        return reply.status(200).send({ message: 'Member successfully removed from device' });
      }

      const mapped = mapRpcResult(code);
      return reply.status(mapped.status).send(formatError(mapped.code, mapped.message));
    }
  );

  /**
   * POST /api/v1/devices/:id/claim-code/rotate
   * Approved owner rotates claim code. Returns plaintext code ONCE.
   */
  app.post(
    '/api/v1/devices/:id/claim-code/rotate',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseParams = DeviceIdParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid device ID format'));
      }

      const deviceId = parseParams.data.id.toLowerCase();
      const ownerId = request.user!.userId;

      const isOwner = await verifyDeviceOwner(deviceId, ownerId);
      if (!isOwner) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Only the approved device owner can rotate claim codes')
        );
      }

      const newPlaintextCode = generateClaimCode();
      const normalized = normalizeClaimCode(newPlaintextCode);
      const newHash = hashClaimCode(normalized, claimCodePepper);

      const { error: upsertError } = await supabase
        .from('device_secrets')
        .upsert({
          device_id: deviceId,
          claim_code_hash: newHash,
        });

      if (upsertError) {
        request.log.error({ err: upsertError }, 'Failed to persist rotated claim code');
        return reply.status(500).send(
          formatError('ROTATION_FAILED', 'Failed to rotate device claim code')
        );
      }

      // Plaintext returned ONCE in response
      return reply.status(200).send({
        deviceId,
        claimCode: newPlaintextCode,
        message: 'New claim code generated. Store this code securely; it will not be displayed again.',
      });
    }
  );

  /**
   * POST /api/v1/devices/:id/relay
   * Dispatches remote relay toggle command ("ON" | "OFF") to device via MQTT.
   * Requires approved device membership.
   */
  app.post(
    '/api/v1/devices/:id/relay',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseParams = DeviceIdParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid device ID parameter'));
      }

      const parseBody = RelayControlRequestSchema.safeParse(request.body);
      if (!parseBody.success) {
        return reply.status(400).send(
          formatError('VALIDATION_ERROR', 'Invalid relay control payload', parseBody.error.flatten().fieldErrors)
        );
      }

      const deviceId = parseParams.data.id.toLowerCase();
      const { relayState } = parseBody.data;
      const userId = request.user!.userId;

      // 1. Membership authorization: caller must be an approved member (owner or member)
      const isApproved = await verifyApprovedMember(deviceId, userId);
      if (!isApproved) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Approved device membership required to actuate relay')
        );
      }

      // 2. Per-(user, device) rate limit: max 10 requests / minute
      const rateLimitKey = `${userId}:${deviceId}`;
      if (!relayRateLimiter.checkAndRecord(rateLimitKey)) {
        return reply.status(429).send(
          formatError('TOO_MANY_REQUESTS', 'Too many relay commands for this device. Please wait 1 minute.')
        );
      }

      // 3. Device online check via ingestion state
      const isOnline = telemetryIngest ? telemetryIngest.isDeviceOnline(deviceId) : false;
      if (!isOnline) {
        return reply.status(409).send(
          formatError('DEVICE_OFFLINE', 'Device is currently offline; cannot dispatch relay command')
        );
      }

      // 4. In-flight command check & lock taken synchronously BEFORE any await
      if (inFlightRelayCommands.has(deviceId)) {
        return reply.status(409).send(
          formatError('COMMAND_IN_FLIGHT', 'A relay command for this device is already in flight')
        );
      }
      inFlightRelayCommands.add(deviceId);

      try {
        // 5. Insert audit log row (status "requested")
        const { data: cmdRow, error: insertError } = await supabase
          .from('relay_commands')
          .insert({
            device_id: deviceId,
            requested_by: userId,
            target: relayState,
            status: 'requested',
          })
          .select('id')
          .single();

        if (insertError || !cmdRow?.id) {
          request.log.error({ err: insertError, deviceId }, 'Failed to insert relay_commands audit row');
          return reply.status(500).send(
            formatError('AUDIT_UNAVAILABLE', 'Relay command audit log unavailable; command cancelled')
          );
        }
        const cmdId = cmdRow.id;
        const startTime = Date.now();

        // 6. Publish command to MQTT broker (meters/{id}/cmd/relay, QoS 1, retain false)
        const topic = `meters/${deviceId}/cmd/relay`;
        const effectiveMqtt = opts.mqttClient ?? (app as any).mqttClient;
        try {
          if (!effectiveMqtt || !effectiveMqtt.connected) {
            throw new Error('MQTT client is not connected to broker');
          }
          await effectiveMqtt.publish(topic, relayState, { qos: 1, retain: false });
        } catch (pubErr) {
          request.log.error({ err: pubErr, deviceId }, 'Failed to publish relay command');
          try {
            await supabase
              .from('relay_commands')
              .update({
                status: 'failed',
                resolved_at: new Date().toISOString(),
              })
              .eq('id', cmdId);
          } catch (updateErr) {
            request.log.error({ err: updateErr, deviceId }, 'Failed to update audit log on publish failure');
          }
          return reply.status(502).send(
            formatError('BAD_GATEWAY', 'Failed to publish relay command to device broker')
          );
        }

        // 7. Await confirmation from ingestion layer (up to 4000 ms)
        const confirmed = telemetryIngest
          ? await telemetryIngest.waitForRelayState(deviceId, relayState, 4000)
          : false;

        const resolvedAt = new Date().toISOString();
        if (confirmed) {
          const latencyMs = Math.max(0, Date.now() - startTime);
          try {
            await supabase
              .from('relay_commands')
              .update({
                status: 'confirmed',
                resolved_at: resolvedAt,
              })
              .eq('id', cmdId);
          } catch (updateErr) {
            request.log.error({ err: updateErr, deviceId }, 'Failed to update audit log on confirmation');
          }

          return reply.status(200).send({
            deviceId,
            relayState,
            status: 'confirmed',
            latencyMs,
          });
        } else {
          try {
            await supabase
              .from('relay_commands')
              .update({
                status: 'timeout',
                resolved_at: resolvedAt,
              })
              .eq('id', cmdId);
          } catch (updateErr) {
            request.log.error({ err: updateErr, deviceId }, 'Failed to update audit log on timeout');
          }

          return reply.status(504).send(
            formatError('DEVICE_NO_CONFIRMATION', 'Device did not confirm relay actuation within 4000 ms')
          );
        }
      } finally {
        inFlightRelayCommands.delete(deviceId);
      }
    }
  );

  /**
   * GET /api/v1/devices/:id/relay-commands
   * Audit trail of remote relay actuation commands.
   * Requires approved device membership.
   */
  app.get(
    '/api/v1/devices/:id/relay-commands',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseParams = DeviceIdParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid device ID parameter'));
      }

      const parseQuery = RelayCommandsQuerySchema.safeParse(request.query);
      const limit = parseQuery.success ? parseQuery.data.limit : 20;

      const deviceId = parseParams.data.id.toLowerCase();
      const userId = request.user!.userId;

      const isApproved = await verifyApprovedMember(deviceId, userId);
      if (!isApproved) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Approved device membership required to view relay audit history')
        );
      }

      const { data, error } = await supabase
        .from('relay_commands')
        .select('id, device_id, requested_by, target, status, created_at, resolved_at')
        .eq('device_id', deviceId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) {
        request.log.error({ err: error, deviceId }, 'Failed to fetch relay commands history');
        return reply.status(500).send(formatError('OPERATION_FAILED', 'Failed to retrieve relay commands'));
      }

      const rows = data || [];
      const actorIds = Array.from(
        new Set(
          rows
            .map((row: any) => row.requested_by)
            .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
        )
      );

      const profileNameMap = new Map<string, string>();
      const roleMap = new Map<string, 'owner' | 'member'>();

      if (actorIds.length > 0) {
        const [{ data: profiles }, { data: memberships }] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, full_name')
            .in('id', actorIds),
          supabase
            .from('device_members')
            .select('user_id, role')
            .eq('device_id', deviceId)
            .in('user_id', actorIds),
        ]);

        for (const profile of profiles || []) {
          const trimmed = typeof profile.full_name === 'string' ? profile.full_name.trim() : '';
          if (trimmed) {
            profileNameMap.set(profile.id, trimmed);
          }
        }

        for (const membership of memberships || []) {
          if (membership.role === 'owner') {
            roleMap.set(membership.user_id, 'owner');
          }
        }
      }

      return reply.status(200).send({
        commands: rows.map((row: any) => {
          const actorId = typeof row.requested_by === 'string' ? row.requested_by : null;
          return {
            id: row.id,
            deviceId: row.device_id,
            actor: {
              name: (actorId && profileNameMap.get(actorId)) || 'Member',
              isYou: Boolean(actorId && actorId === userId),
              role: actorId && roleMap.get(actorId) === 'owner' ? 'owner' : 'member',
            },
            target: row.target,
            status: row.status,
            createdAt: row.created_at,
            resolvedAt: row.resolved_at,
          };
        }),
      });
    }
  );

  /**
   * GET /api/v1/devices/:id/readings/latest
   * Returns the latest telemetry reading for an approved member.
   * Non-members and unknown devices receive identical 403 FORBIDDEN (no existence leak).
   */
  app.get(
    '/api/v1/devices/:id/readings/latest',
    {
      preHandler: [authenticate],
      config: {
        rateLimit: {
          max: 60,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const parseParams = DeviceIdParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid device ID parameter'));
      }

      const deviceId = parseParams.data.id.toLowerCase();
      const userId = request.user!.userId;

      const isApproved = await verifyApprovedMember(deviceId, userId);
      if (!isApproved) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Approved device membership required')
        );
      }

      const inMemory = telemetryIngest?.getLatest(deviceId);
      if (inMemory) {
        return reply.status(200).send(inMemory);
      }

      const { data: row, error } = await supabase
        .from('readings_raw')
        .select('*')
        .eq('device_id', deviceId)
        .order('received_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        request.log.error({ err: error, deviceId }, 'Failed to fetch latest reading');
        return reply.status(500).send(formatError('OPERATION_FAILED', 'Failed to retrieve latest reading'));
      }

      if (!row) {
        return reply.status(404).send(
          formatError('NO_READING', 'No telemetry reading recorded for this device yet')
        );
      }

      const mapped = mapWireToMeterTelemetry(
        {
          device_id: row.device_id,
          ts: row.device_ts ? Math.floor(new Date(row.device_ts).getTime() / 1000) : Math.floor(new Date(row.received_at).getTime() / 1000),
          seq: Number(row.seq ?? 0),
          voltage: Number(row.voltage),
          current: Number(row.current),
          frequency: Number(row.frequency),
          active_power: Number(row.active_power),
          apparent_power: Number(row.apparent_power),
          reactive_power: Number(row.reactive_power),
          power_factor: Number(row.power_factor),
          active_energy: Number(row.active_energy),
          reactive_energy: Number(row.reactive_energy),
          relay: row.relay === 'OFF' ? 'OFF' : 'ON',
        },
        row.received_at
      );

      return reply.status(200).send(mapped);
    }
  );

  /**
   * GET /api/v1/devices/:id/alerts
   * List historical or open alerts for a device.
   * Requires approved device membership.
   */
  app.get(
    '/api/v1/devices/:id/alerts',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseParams = DeviceIdParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid device ID parameter'));
      }

      const parseQuery = ListAlertsQuerySchema.safeParse(request.query);
      if (!parseQuery.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid query parameters'));
      }

      const { status, limit } = parseQuery.data;
      const deviceId = parseParams.data.id.toLowerCase();
      const userId = request.user!.userId;

      const isApproved = await verifyApprovedMember(deviceId, userId);
      if (!isApproved) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Approved device membership required to view alert events')
        );
      }

      let query = supabase
        .from('alert_events')
        .select('*')
        .eq('device_id', deviceId)
        .order('started_at', { ascending: false })
        .limit(limit);

      if (status === 'open') {
        query = query.is('ended_at', null);
      } else if (status === 'closed') {
        query = query.not('ended_at', 'is', null);
      }

      const { data, error } = await query;
      if (error) {
        request.log.error({ err: error, deviceId }, 'Failed to fetch alert events');
        return reply.status(500).send(formatError('OPERATION_FAILED', 'Failed to retrieve alert events'));
      }

      return reply.status(200).send({
        alerts: (data || []).map((row: any) => ({
          id: row.id,
          deviceId: row.device_id,
          kind: row.kind,
          severity: row.severity,
          startedAt: row.started_at,
          endedAt: row.ended_at,
          peakValue: Number(row.peak_value ?? 0),
          threshold: Number(row.threshold ?? 0),
          message: row.message ?? '',
          acknowledgedBy: row.acknowledged_by,
          acknowledgedAt: row.acknowledged_at,
        })),
      });
    }
  );

  /**
   * POST /api/v1/devices/:id/alerts/:eventId/ack
   * Acknowledge an alert event (idempotent).
   * Requires approved device membership.
   */
  app.post(
    '/api/v1/devices/:id/alerts/:eventId/ack',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const parseParams = AlertEventParamSchema.safeParse(request.params);
      if (!parseParams.success) {
        return reply.status(400).send(formatError('INVALID_PARAMETER', 'Invalid parameters'));
      }

      const { id: deviceIdRaw, eventId } = parseParams.data;
      const deviceId = deviceIdRaw.toLowerCase();
      const userId = request.user!.userId;

      const isApproved = await verifyApprovedMember(deviceId, userId);
      if (!isApproved) {
        return reply.status(403).send(
          formatError('FORBIDDEN', 'Approved device membership required to acknowledge alerts')
        );
      }

      // Check existing alert
      const { data: existing, error: findError } = await supabase
        .from('alert_events')
        .select('*')
        .eq('id', eventId)
        .eq('device_id', deviceId)
        .single();

      if (findError || !existing) {
        return reply.status(404).send(formatError('NOT_FOUND', 'Alert event not found'));
      }

      // Idempotency: if already acknowledged, return existing record
      if (existing.acknowledged_at) {
        return reply.status(200).send({
          alert: {
            id: existing.id,
            deviceId: existing.device_id,
            kind: existing.kind,
            severity: existing.severity,
            startedAt: existing.started_at,
            endedAt: existing.ended_at,
            peakValue: Number(existing.peak_value ?? 0),
            threshold: Number(existing.threshold ?? 0),
            message: existing.message ?? '',
            acknowledgedBy: existing.acknowledged_by,
            acknowledgedAt: existing.acknowledged_at,
          },
          message: 'Alert already acknowledged',
        });
      }

      const nowIso = new Date().toISOString();
      const { data: updated, error: updateError } = await supabase
        .from('alert_events')
        .update({
          acknowledged_by: userId,
          acknowledged_at: nowIso,
        })
        .eq('id', eventId)
        .select('*')
        .single();

      if (updateError || !updated) {
        request.log.error({ err: updateError, eventId }, 'Failed to acknowledge alert');
        return reply.status(500).send(formatError('OPERATION_FAILED', 'Failed to acknowledge alert'));
      }

      return reply.status(200).send({
        alert: {
          id: updated.id,
          deviceId: updated.device_id,
          kind: updated.kind,
          severity: updated.severity,
          startedAt: updated.started_at,
          endedAt: updated.ended_at,
          peakValue: Number(updated.peak_value ?? 0),
          threshold: Number(updated.threshold ?? 0),
          message: updated.message ?? '',
          acknowledgedBy: updated.acknowledged_by,
          acknowledgedAt: updated.acknowledged_at,
        },
        message: 'Alert acknowledged successfully',
      });
    }
  );
}
