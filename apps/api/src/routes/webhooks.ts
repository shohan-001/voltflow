import { FastifyInstance, FastifyPluginOptions } from 'fastify';
import { z } from 'zod';
import { renderSupabaseAuthEmail } from '../services/emailTemplates';
import { sendViaResend } from '../services/resendClient';
import { formatError } from '../utils/errors';
import { verifyStandardWebhook, WebhookVerificationError } from '../utils/standardWebhook';

export interface WebhookRouteOptions extends FastifyPluginOptions {
  supabaseUrl: string;
  appBaseUrl: string;
  resendApiKey?: string;
  emailFrom: string;
  sendEmailHookSecret?: string;
  fetchFn?: typeof fetch;
}

const SupabaseSendEmailHookPayloadSchema = z.object({
  user: z.object({
    id: z.string().optional(),
    email: z.string().email(),
    email_new: z.string().email().optional(),
    new_email: z.string().email().optional(),
  }),
  email_data: z.object({
    token: z.string().optional().default(''),
    token_hash: z.string().optional().default(''),
    redirect_to: z.string().optional().default(''),
    email_action_type: z.string().min(1),
    site_url: z.string().optional().default(''),
    token_new: z.string().optional().default(''),
    token_hash_new: z.string().optional().default(''),
    old_email: z.string().optional().default(''),
  }),
});

/**
 * Encapsulated webhook plugin for Supabase Auth HTTP hooks.
 * Scopes raw Buffer parsing solely to routes registered inside this plugin
 * so Standard Webhooks HMAC signatures verify against exact wire bytes.
 */
export async function webhookRoutes(app: FastifyInstance, opts: WebhookRouteOptions) {
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'buffer' },
    (_req, body, done) => {
      done(null, body);
    }
  );

  app.post(
    '/api/v1/webhooks/supabase/send-email',
    {
      bodyLimit: 64 * 1024,
    },
    async (request, reply) => {
      if (!opts.sendEmailHookSecret || !opts.resendApiKey) {
        request.log.warn(
          { event: 'supabase_send_email_hook', result: 'not_configured' },
          'Supabase send-email webhook called without secret or RESEND_API_KEY configured'
        );
        return reply.status(503).send(
          formatError(
            'WEBHOOK_NOT_CONFIGURED',
            'Supabase send-email webhook is not configured on this server.'
          )
        );
      }

      const rawBody = Buffer.isBuffer(request.body)
        ? request.body
        : typeof request.body === 'string'
          ? Buffer.from(request.body, 'utf8')
          : Buffer.from(JSON.stringify(request.body ?? {}), 'utf8');

      let rawPayload: unknown;
      try {
        rawPayload = verifyStandardWebhook({
          rawBody,
          headers: request.headers,
          secret: opts.sendEmailHookSecret,
        });
      } catch (err) {
        const reason =
          err instanceof WebhookVerificationError ? err.message : 'Signature verification failed';
        request.log.warn(
          { event: 'supabase_send_email_hook', result: 'unauthorized', reason },
          'Rejected unauthenticated Supabase send-email hook request'
        );
        return reply
          .status(401)
          .send(formatError('UNAUTHORIZED', 'Invalid webhook signature'));
      }

      const parsed = SupabaseSendEmailHookPayloadSchema.safeParse(rawPayload);
      if (!parsed.success) {
        return reply.status(400).send(
          formatError(
            'VALIDATION_ERROR',
            'Invalid Supabase send-email hook payload',
            parsed.error.flatten().fieldErrors
          )
        );
      }

      const { user, email_data: emailData } = parsed.data;
      const actionType = emailData.email_action_type;
      const candidateNewEmail = user.email_new || user.new_email;

      // Supabase Secure Email Change emits dual tokens:
      // - Current email (user.email) receives token_hash_new + token_new (or fallback token)
      // - New email receives token_hash + token
      const targets =
        actionType === 'email_change' && candidateNewEmail && emailData.token_hash_new
          ? [
              {
                to: user.email,
                tokenHash: emailData.token_hash_new,
                token: emailData.token_new || emailData.token,
              },
              {
                to: candidateNewEmail,
                tokenHash: emailData.token_hash,
                token: emailData.token,
              },
            ]
          : [
              {
                to: actionType === 'email_change' && candidateNewEmail ? candidateNewEmail : user.email,
                tokenHash: emailData.token_hash,
                token: emailData.token,
              },
            ];

      for (const target of targets) {
        const content = renderSupabaseAuthEmail({
          actionType,
          email: target.to,
          appBaseUrl: opts.appBaseUrl,
          supabaseUrl: opts.supabaseUrl,
          token: target.token,
          tokenHash: target.tokenHash,
          redirectTo: emailData.redirect_to,
          oldEmail: emailData.old_email || (actionType === 'email_changed_notification' ? user.email : undefined),
          newEmail: candidateNewEmail || target.to,
        });

        const result = await sendViaResend({
          apiKey: opts.resendApiKey,
          from: opts.emailFrom,
          to: target.to,
          content,
          fetchFn: opts.fetchFn,
        });

        if (!result.success) {
          request.log.error(
            {
              event: 'supabase_send_email_hook',
              actionType,
              result: result.errorCode || 'failed',
            },
            'Failed to deliver Supabase auth email via Resend'
          );
          return reply.status(502).send(
            formatError(
              'EMAIL_DELIVERY_FAILED',
              'Failed to deliver authentication email'
            )
          );
        }
      }

      request.log.info(
        {
          event: 'supabase_send_email_hook',
          actionType,
          emailCount: targets.length,
          result: 'sent',
        },
        'Delivered Supabase auth email via Resend'
      );

      return reply.status(200).send({});
    }
  );
}
