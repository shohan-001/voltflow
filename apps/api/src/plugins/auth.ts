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

let lastDiagnosticLogTime = 0;
const DIAGNOSTIC_LOG_COOLDOWN_MS = 5000;

/**
 * Distinguishes upstream auth service failures (5xx, network drops, timeouts, invalid service-role keys)
 * from client authentication errors (invalid or expired user JWT).
 */
export function isAuthServiceFailure(error: any): boolean {
  if (!error) return false;

  // 1. Supabase / HTTP 5xx errors
  const status = typeof error.status === 'number'
    ? error.status
    : typeof error.statusCode === 'number'
    ? error.statusCode
    : Number(error.status || error.statusCode);

  if (!isNaN(status) && status >= 500) {
    return true;
  }

  // 2. Network / DNS / Connection / Timeout errors
  const name = String(error.name || '');
  const code = String(error.code || '');
  if (
    name === 'FetchError' ||
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    error.cause?.code === 'ECONNREFUSED' ||
    error.cause?.code === 'ENOTFOUND'
  ) {
    return true;
  }

  const msg = String(error.message || '').toLowerCase();
  if (
    msg.includes('fetch failed') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound')
  ) {
    return true;
  }

  // 3. Invalid API key error caused by our backend service role key
  if (
    msg.includes('invalid api key') ||
    msg.includes('invalid apikey') ||
    msg.includes('api key not found') ||
    code === 'invalid_api_key'
  ) {
    return true;
  }

  return false;
}

/**
 * Logs ONE rate-limited, safe diagnostic.
 * Never logs the token, keys, passwords, or full credentials.
 */
export function logAuthDiagnostic(logger: any, err: any, defaultReason: string): void {
  const now = Date.now();
  if (now - lastDiagnosticLogTime < DIAGNOSTIC_LOG_COOLDOWN_MS) {
    return;
  }
  lastDiagnosticLogTime = now;

  const errorName = String(err?.name || 'AuthServiceError');
  const status = typeof err?.status === 'number'
    ? err.status
    : typeof err?.statusCode === 'number'
    ? err.statusCode
    : 503;
  const rawReason = String(err?.message || defaultReason);
  const safeReason = rawReason.length > 120 ? rawReason.substring(0, 120) + '...' : rawReason;

  if (logger && typeof logger.warn === 'function') {
    logger.warn(
      { authDiagnostic: { errorName, status, reason: safeReason } },
      'Authentication service temporarily unavailable'
    );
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
    let authResult: { data: any; error: any };
    try {
      authResult = await supabase.auth.getUser(token);
    } catch (err: any) {
      logAuthDiagnostic(request.log, err, 'Network or timeout exception during token verification');
      return reply
        .status(503)
        .send(formatError('AUTH_UNAVAILABLE', 'Authentication service temporarily unavailable'));
    }

    const { data: authData, error: authError } = authResult;
    if (authError || !authData?.user) {
      if (authError && isAuthServiceFailure(authError)) {
        logAuthDiagnostic(request.log, authError, 'Upstream auth service error');
        return reply
          .status(503)
          .send(formatError('AUTH_UNAVAILABLE', 'Authentication service temporarily unavailable'));
      }

      return reply
        .status(401)
        .send(formatError('UNAUTHORIZED', 'Invalid or expired session token'));
    }

    // 3. Retrieve administrative status from public.profiles
    let profile: { is_admin?: boolean } | null = null;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', authData.user.id)
        .single();

      if (error && isAuthServiceFailure(error)) {
        logAuthDiagnostic(request.log, error, 'Database error retrieving profile');
        return reply
          .status(503)
          .send(formatError('AUTH_UNAVAILABLE', 'Authentication service temporarily unavailable'));
      }
      profile = data;
    } catch (profileErr: any) {
      if (isAuthServiceFailure(profileErr)) {
        logAuthDiagnostic(request.log, profileErr, 'Database failure reading profile');
        return reply
          .status(503)
          .send(formatError('AUTH_UNAVAILABLE', 'Authentication service temporarily unavailable'));
      }
    }

    const isAdmin = Boolean(profile?.is_admin);
    const userContext: RequestUser = {
      userId: authData.user.id,
      email: authData.user.email || '',
      isAdmin,
    };

    // 4. Populate cache
    tokenCache.set(token, userContext);
    request.user = userContext;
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
