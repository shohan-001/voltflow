import { FastifyReply, FastifyRequest } from 'fastify';
import { VoltFlowSupabaseClient } from '../lib/supabase';
import { TokenAuthCache } from '../lib/tokenCache';
import { formatError } from '../utils/errors';

export interface RequestUser {
  userId: string;
  email: string;
  isAdmin: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: RequestUser;
  }
}

export function createAuthHooks(
  supabase: VoltFlowSupabaseClient,
  tokenCache: TokenAuthCache
) {
  /**
   * Fastify preHandler to verify Bearer JWT with Supabase Auth
   * and attach verified user context { userId, email, isAdmin } to request.
   */
  async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return reply
        .status(401)
        .send(formatError('UNAUTHORIZED', 'Missing or malformed Authorization header'));
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      return reply
        .status(401)
        .send(formatError('UNAUTHORIZED', 'Authentication token is empty'));
    }

    // 1. Check in-memory 30s token cache
    const cached = tokenCache.get(token);
    if (cached) {
      request.user = {
        userId: cached.userId,
        email: cached.email,
        isAdmin: cached.isAdmin,
      };
      return;
    }

    // 2. Verify with Supabase Auth service client
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser(token);
      if (authError || !authData?.user) {
        return reply
          .status(401)
          .send(formatError('UNAUTHORIZED', 'Invalid or expired session token'));
      }

      // 3. Retrieve administrative status from public.profiles
      const { data: profile } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', authData.user.id)
        .single();

      const isAdmin = Boolean(profile?.is_admin);
      const userContext: RequestUser = {
        userId: authData.user.id,
        email: authData.user.email || '',
        isAdmin,
      };

      // 4. Populate cache
      tokenCache.set(token, userContext);
      request.user = userContext;
    } catch (err) {
      request.log.error({ err }, 'Error during token verification');
      return reply
        .status(401)
        .send(formatError('UNAUTHORIZED', 'Failed to authenticate user token'));
    }
  }

  /**
   * Fastify preHandler to enforce is_admin = true
   */
  async function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
    if (!request.user) {
      await authenticate(request, reply);
      if (reply.sent) return;
    }

    if (!request.user?.isAdmin) {
      return reply
        .status(403)
        .send(formatError('FORBIDDEN', 'Access denied: CEB administrator privileges required'));
    }
  }

  return {
    authenticate,
    requireAdmin,
  };
}
