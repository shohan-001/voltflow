import { createApiClient, ApiError } from '@smartmeter/shared';
import { API_BASE_URL } from './config';
import { supabase } from './supabase';

/**
 * Extracts backend error code from an ApiError or error object.
 * Fastify routes format errors as { error: { code, message } }.
 * In packages/shared apiClient.ts, this inner object is assigned to err.error.
 */
export function getApiErrorCode(err: unknown): string | null {
  if (!err) return null;
  const raw = (err as any).error;
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'object' && raw !== null && 'code' in raw) {
    return String(raw.code);
  }
  if ('code' in (err as any) && typeof (err as any).code === 'string') {
    return (err as any).code;
  }
  return null;
}

/**
 * Returns true ONLY if the response status is 401 AND the backend error code is UNAUTHORIZED.
 * Other 401s (such as 401 INVALID_CREDENTIALS on a wrong claim code) return false.
 */
export function isUnauthorizedError(err: unknown): boolean {
  if (!err) return false;
  const is401 =
    err instanceof ApiError
      ? err.statusCode === 401
      : (err as any)?.statusCode === 401 || (err as any)?.status === 401;

  if (!is401) return false;

  const code = getApiErrorCode(err);
  return code?.toUpperCase() === 'UNAUTHORIZED';
}

export interface AuthRetryDeps {
  refreshSession?: () => Promise<string | null>;
  signOut?: () => Promise<void>;
}

// Module-scoped single-flight promise to coalesce concurrent UNAUTHORIZED refreshes
let sharedRefreshPromise: Promise<string | null> | null = null;

export async function defaultRefreshSession(): Promise<string | null> {
  if (sharedRefreshPromise) {
    return sharedRefreshPromise;
  }
  sharedRefreshPromise = (async () => {
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error || !data.session?.access_token) {
        return null;
      }
      return data.session.access_token;
    } catch {
      return null;
    } finally {
      sharedRefreshPromise = null;
    }
  })();
  return sharedRefreshPromise;
}

export async function defaultSignOut(): Promise<void> {
  await supabase.auth.signOut().catch(() => {});
}

function wrapMethodWithRetry(
  thisArg: any,
  fn: Function,
  refreshSession: () => Promise<string | null>,
  signOut: () => Promise<void>
) {
  return async (...args: any[]) => {
    try {
      return await fn.apply(thisArg, args);
    } catch (err: unknown) {
      if (!isUnauthorizedError(err)) {
        // 401 INVALID_CREDENTIALS (wrong claim code), 403, 409, 429, 5xx must never trigger a refresh, a retry or a sign-out
        throw err;
      }

      // 401 UNAUTHORIZED: token has expired or is invalid.
      // NOTE: Retrying non-idempotent calls (POST/PATCH/DELETE) is safe ONLY on UNAUTHORIZED
      // because Fastify's authenticate preHandler rejected the request before any route handler
      // or database mutation was executed. The request never ran.
      const freshToken = await refreshSession();
      if (freshToken) {
        // Retry at most once per request with the fresh session token
        return await fn.apply(thisArg, args);
      }

      // Refresh failed; sign out user once and propagate the error
      await signOut();
      throw err;
    }
  };
}

/**
 * Creates an auth retry proxy around an API client.
 * Coalesces concurrent 401 UNAUTHORIZED responses to a single refresh call.
 * api.auth.register is called through the raw unauthenticated client (no proxy).
 */
export function createAuthRetryProxy<T extends object>(
  target: T,
  deps: AuthRetryDeps = {}
): T {
  const rawRefresh = deps.refreshSession ?? defaultRefreshSession;
  let inFlightRefresh: Promise<string | null> | null = null;

  const refreshSession = async (): Promise<string | null> => {
    if (!inFlightRefresh) {
      inFlightRefresh = (async () => {
        try {
          return await rawRefresh();
        } finally {
          inFlightRefresh = null;
        }
      })();
    }
    return inFlightRefresh;
  };

  const signOut = deps.signOut ?? defaultSignOut;

  return new Proxy(target, {
    get(obj: any, prop: string | symbol) {
      const val = obj[prop];

      // Call api.auth.register through raw, unauthenticated client
      if (prop === 'auth' && val !== null && typeof val === 'object') {
        const authObj = val;
        return new Proxy(authObj, {
          get(aObj: any, aProp: string | symbol) {
            if (aProp === 'register') {
              // Raw, unauthenticated call without retry proxy
              return aObj[aProp];
            }
            const aVal = aObj[aProp];
            if (typeof aVal === 'function') {
              return wrapMethodWithRetry(aObj, aVal, refreshSession, signOut);
            }
            return aVal;
          },
        });
      }

      if (typeof val === 'function') {
        return wrapMethodWithRetry(obj, val, refreshSession, signOut);
      }
      if (val !== null && typeof val === 'object') {
        return createAuthRetryProxy(val, deps);
      }
      return val;
    },
  });
}

export interface RelayCommandAuditItem {
  id: string;
  deviceId: string;
  requestedBy: string;
  target: 'ON' | 'OFF';
  status: 'requested' | 'confirmed' | 'timeout' | 'failed';
  createdAt: string;
  resolvedAt?: string | null;
}

export interface RelayCommandAuditListResponse {
  commands: RelayCommandAuditItem[];
}

export interface RelayControlResult {
  deviceId: string;
  relayState: 'ON' | 'OFF';
  status: 'confirmed';
  latencyMs: number;
}

export interface RotateClaimCodeResponse {
  deviceId: string;
  claimCode: string;
  message: string;
}

async function authedFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const url = `${API_BASE_URL.replace(/\/$/, '')}${path}`;
  const response = await fetch(url, { ...options, headers });
  if (!response.ok) {
    let errorBody: any = {};
    try {
      errorBody = await response.json();
    } catch {}
    throw new ApiError(
      response.status,
      errorBody.error || response.statusText,
      errorBody.message || `HTTP Request failed with status ${response.status}`,
      errorBody.details
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

// Raw API client without onUnauthorized callback that would prematurely sign out on non-UNAUTHORIZED 401s
export const rawApi = createApiClient({
  baseUrl: API_BASE_URL,
  getAccessToken: async () => {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  },
});

// Extend rawApi.devices with endpoints not present in base client
(rawApi.devices as any).getRelayCommands = (deviceId: string, limit = 20): Promise<RelayCommandAuditListResponse> =>
  authedFetch<RelayCommandAuditListResponse>(`/api/v1/devices/${deviceId}/relay-commands?limit=${limit}`);

(rawApi.devices as any).rotateClaimCode = (deviceId: string): Promise<RotateClaimCodeResponse> =>
  authedFetch<RotateClaimCodeResponse>(`/api/v1/devices/${deviceId}/claim-code/rotate`, {
    method: 'POST',
  });

type BaseApiClient = ReturnType<typeof createApiClient>;

export type WebApiClient = Omit<BaseApiClient, 'devices'> & {
  devices: BaseApiClient['devices'] & {
    getRelayCommands: (deviceId: string, limit?: number) => Promise<RelayCommandAuditListResponse>;
    rotateClaimCode: (deviceId: string) => Promise<RotateClaimCodeResponse>;
  };
};

export const api = createAuthRetryProxy(rawApi) as WebApiClient;
export { ApiError };
export type { DeviceMember, Device, UserDevice } from '@smartmeter/shared';
