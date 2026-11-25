import { FastifyInstance, FastifyPluginOptions } from 'fastify';
import { RegisterRequestSchema } from '@smartmeter/shared';
import { VoltFlowSupabaseClient } from '../lib/supabase';
import { verifyClaimCode } from '../utils/claimCode';
import { formatError, mapRpcResult } from '../utils/errors';
import { InMemoryDeviceRateLimiter } from '../utils/rateLimiter';
import { EmailService } from '../services/emailService';

export interface AuthRouteOptions extends FastifyPluginOptions {
  supabase: VoltFlowSupabaseClient;
  claimCodePepper: string;
  requireEmailConfirmation: boolean;
  deviceRateLimiter: InMemoryDeviceRateLimiter;
  emailService?: EmailService;
}

export async function authRoutes(app: FastifyInstance, opts: AuthRouteOptions) {
  const { supabase, claimCodePepper, requireEmailConfirmation, deviceRateLimiter } = opts;

  /**
   * POST /api/v1/auth/register
   * Registers a user mediated by physical device claim code validation.
   * Rate limited per IP (5/min) and per deviceId (10/hr).
   */
  app.post(
    '/api/v1/auth/register',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '1 minute',
          errorResponseBuilder: () => ({
            statusCode: 429,
            error: {
              code: 'RATE_LIMIT_EXCEEDED',
              message: 'Too many registration requests from this IP. Please wait 1 minute.',
            },
          }),
        },
      },
    },
    async (request, reply) => {
      // 1. Zod input validation
      const parseResult = RegisterRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        const fieldErrors = parseResult.error.flatten().fieldErrors;
        // If claimCode is malformed, return the identical generic 401 response as a wrong code
        // so that format rules cannot be used to distinguish unknown devices from wrong codes.
        if (fieldErrors.claimCode && Object.keys(fieldErrors).length === 1) {
          const rawDeviceId = (request.body as any)?.deviceId;
          const normalizedDeviceId =
            typeof rawDeviceId === 'string' && /^[0-9a-f]{12}$/i.test(rawDeviceId)
              ? rawDeviceId.toLowerCase()
              : 'unknown';
          const clientKey = `${request.ip}:${normalizedDeviceId}`;
          deviceRateLimiter.recordFailure(clientKey, normalizedDeviceId);
          return reply.status(401).send(
            formatError('INVALID_CREDENTIALS', 'Invalid device ID or claim code')
          );
        }

        if (fieldErrors.claimCode) {
          delete fieldErrors.claimCode;
        }

        return reply.status(400).send(
          formatError(
            'VALIDATION_ERROR',
            'Invalid registration payload',
            fieldErrors
          )
        );
      }

      const { email, password, fullName, deviceId, claimCode } = parseResult.data;
      const normalizedDeviceId = deviceId.toLowerCase();
      const clientIp = request.ip;
      const clientKey = `${clientIp}:${normalizedDeviceId}`;

      // 2. Read-only Rate Limit Check (10 failures/hr per IP+device, 200 failures/hr backstop per device)
      if (deviceRateLimiter.isBlocked(clientKey, normalizedDeviceId)) {
        return reply.status(429).send(
          formatError(
            'DEVICE_RATE_LIMIT_EXCEEDED',
            'Too many failed registration attempts for this device. Please try again later.'
          )
        );
      }

      // 3. Verify Claim Code BEFORE creating any database or auth entities
      const { data: secretRow, error: secretError } = await supabase
        .from('device_secrets')
        .select('claim_code_hash')
        .eq('device_id', normalizedDeviceId)
        .single();

      const isValidCode =
        !secretError &&
        Boolean(secretRow?.claim_code_hash) &&
        verifyClaimCode(claimCode, secretRow.claim_code_hash, claimCodePepper);

      // Record failure only if claim code check failed; unknown device and wrong code return identical 401
      if (!isValidCode) {
        deviceRateLimiter.recordFailure(clientKey, normalizedDeviceId);
        return reply.status(401).send(
          formatError('INVALID_CREDENTIALS', 'Invalid device ID or claim code')
        );
      }

      // 4. Create user in Supabase Auth via Admin API
      const { data: authCreated, error: createError } = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: !requireEmailConfirmation,
        user_metadata: {
          full_name: fullName,
        },
      });

      if (createError || !authCreated?.user) {
        const errorMsg = (createError?.message || '').toLowerCase();
        if (errorMsg.includes('already registered') || errorMsg.includes('already exists')) {
          return reply.status(409).send(
            formatError('USER_ALREADY_EXISTS', 'A user with this email address is already registered')
          );
        }
        request.log.error({ err: createError }, 'Failed to create user in Supabase Auth');
        return reply.status(500).send(
          formatError('REGISTRATION_FAILED', 'Failed to provision user credentials')
        );
      }

      const newUserId = authCreated.user.id;

      // 5. Invoke join_device() RPC
      const { data: joinCode, error: joinError } = await supabase.rpc('join_device', {
        p_user: newUserId,
        p_device: normalizedDeviceId,
      });

      if (joinError || !joinCode) {
        // Rollback: delete provisioned auth user safely
        const { error: delError } = await supabase.auth.admin.deleteUser(newUserId);
        if (delError) {
          request.log.error(
            { userId: newUserId, err: delError },
            'Failed to delete provisioned user during registration rollback'
          );
        }
        request.log.error({ err: joinError }, 'join_device RPC failed; rolled back created user');
        return reply.status(500).send(
          formatError('JOIN_FAILED', 'Failed to register membership with device')
        );
      }

      // 6. Map join_device outcome
      if (joinCode === 'OWNER_CREATED') {
        deviceRateLimiter.clear(clientKey);
        return reply.status(201).send({
          userId: newUserId,
          status: 'owner',
        });
      }

      if (joinCode === 'PENDING') {
        deviceRateLimiter.clear(clientKey);

        if (opts.emailService) {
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

              await opts.emailService.enqueueJoinRequestDigest({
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

        return reply.status(201).send({
          userId: newUserId,
          status: 'pending',
        });
      }

      // Failure outcome (e.g. PENDING_LIMIT_REACHED, REJECTED, ALREADY_MEMBER)
      // Rollback newly created user safely
      const { error: rollbackDelError } = await supabase.auth.admin.deleteUser(newUserId);
      if (rollbackDelError) {
        request.log.error(
          { userId: newUserId, err: rollbackDelError },
          'Failed to delete provisioned user during registration rollback'
        );
      }
      const mapped = mapRpcResult(joinCode);
      return reply.status(mapped.status).send(formatError(mapped.code, mapped.message));
    }
  );
}
