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

/**
 * Returns true ONLY if the response status is 503 AND the backend error code is AUTH_UNAVAILABLE.
 */
export function isAuthUnavailableError(err: unknown): boolean {
  if (!err) return false;
  const is503 =
    err instanceof ApiError
      ? err.statusCode === 503
      : (err as any)?.statusCode === 503 || (err as any)?.status === 503;

  if (!is503) return false;

  const code = getApiErrorCode(err);
  return code?.toUpperCase() === 'AUTH_UNAVAILABLE';
}

export interface AuthRetryDeps {
  refreshSession?: () => Promise<string | null>;
  signOut?: () => Promise<void>;
  onAuthUnavailable?: (isUnavailable: boolean) => void;
  maxUnavailableRetries?: number;
  initialBackoffMs?: number;
}

// Module-scoped single-flight promise & short failed-refresh cooldown to coalesce concurrent/sequential 401s
const FAILED_REFRESH_COOLDOWN_MS = 10_000;
export const SESSION_EXPIRED_STORAGE_KEY = 'vf_session_expired_notice';
export const SESSION_EXPIRED_MESSAGE = 'Your session expired, please sign in';

let sharedRefreshPromise: Promise<string | null> | null = null;
let sharedFailedRefreshUntilMs = 0;
let sharedSignOutPromise: Promise<void> | null = null;
let sharedSignedOutUntilMs = 0;

export function markSessionExpiredNotice(): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(SESSION_EXPIRED_STORAGE_KEY, SESSION_EXPIRED_MESSAGE);
    }
  } catch {}
}

export function consumeSessionExpiredNotice(): string | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const msg = window.sessionStorage.getItem(SESSION_EXPIRED_STORAGE_KEY);
      if (msg) {
        window.sessionStorage.removeItem(SESSION_EXPIRED_STORAGE_KEY);
        return msg;
      }
    }
  } catch {}
  return null;
}

export function resetAuthRetryState(): void {
  sharedFailedRefreshUntilMs = 0;
  sharedSignedOutUntilMs = 0;
}

export async function defaultRefreshSession(): Promise<string | null> {
  const now = Date.now();
  if (now < sharedFailedRefreshUntilMs) {
    return null;
  }
  if (sharedRefreshPromise) {
    return sharedRefreshPromise;
  }
  sharedRefreshPromise = (async () => {
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error || !data.session?.access_token) {
        sharedFailedRefreshUntilMs = Date.now() + FAILED_REFRESH_COOLDOWN_MS;
        return null;
      }
      sharedFailedRefreshUntilMs = 0;
      sharedSignedOutUntilMs = 0;
      return data.session.access_token;
    } catch {
      sharedFailedRefreshUntilMs = Date.now() + FAILED_REFRESH_COOLDOWN_MS;
      return null;
    } finally {
      sharedRefreshPromise = null;
    }
  })();
  return sharedRefreshPromise;
}

export async function defaultSignOut(): Promise<void> {
  const now = Date.now();
  if (now < sharedSignedOutUntilMs) {
    return;
  }
  if (sharedSignOutPromise) {
    return sharedSignOutPromise;
  }
  markSessionExpiredNotice();
  sharedSignedOutUntilMs = now + FAILED_REFRESH_COOLDOWN_MS;
  sharedSignOutPromise = (async () => {
    try {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    } finally {
      sharedSignOutPromise = null;
    }
  })();
  return sharedSignOutPromise;
}

function wrapMethodWithRetry(
  thisArg: any,
  fn: Function,
  refreshSession: () => Promise<string | null>,
  signOut: () => Promise<void>,
  onAuthUnavailable?: (isUnavailable: boolean) => void,
  maxUnavailableRetries = 2,
  initialBackoffMs = 300
) {
  return async (...args: any[]) => {
    let unavailableAttempts = 0;

    while (true) {
      try {
        const result = await fn.apply(thisArg, args);
        if (unavailableAttempts > 0) {
          onAuthUnavailable?.(false);
        }
        return result;
      } catch (err: unknown) {
        if (isAuthUnavailableError(err)) {
          if (unavailableAttempts < maxUnavailableRetries) {
            unavailableAttempts++;
            onAuthUnavailable?.(true);
            const delay = initialBackoffMs * Math.pow(2, unavailableAttempts - 1);
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
          // Exhausted retries for 503 AUTH_UNAVAILABLE:
          // Do NOT refresh session and do NOT sign out!
          onAuthUnavailable?.(true);
          throw err;
        }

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
  let failedRefreshUntilMs = 0;
  let inFlightSignOut: Promise<void> | null = null;
  let signedOutUntilMs = 0;

  const refreshSession = async (): Promise<string | null> => {
    if (Date.now() < failedRefreshUntilMs) {
      return null;
    }
    if (!inFlightRefresh) {
      inFlightRefresh = (async () => {
        try {
          const token = await rawRefresh();
          if (!token) {
            failedRefreshUntilMs = Date.now() + FAILED_REFRESH_COOLDOWN_MS;
          } else {
            failedRefreshUntilMs = 0;
            signedOutUntilMs = 0;
          }
          return token;
        } catch {
          failedRefreshUntilMs = Date.now() + FAILED_REFRESH_COOLDOWN_MS;
          return null;
        } finally {
          inFlightRefresh = null;
        }
      })();
    }
    return inFlightRefresh;
  };

  const rawSignOut = deps.signOut ?? defaultSignOut;
  const signOut = async (): Promise<void> => {
    const now = Date.now();
    if (now < signedOutUntilMs) {
      return;
    }
    if (!inFlightSignOut) {
      markSessionExpiredNotice();
      signedOutUntilMs = now + FAILED_REFRESH_COOLDOWN_MS;
      inFlightSignOut = (async () => {
        try {
          await rawSignOut();
        } finally {
          inFlightSignOut = null;
        }
      })();
    }
    return inFlightSignOut;
  };
  const onAuthUnavailable = deps.onAuthUnavailable;
  const maxUnavailableRetries = deps.maxUnavailableRetries ?? 2;
  const initialBackoffMs = deps.initialBackoffMs ?? 300;

  const wrapObject = <U extends object>(subTarget: U): U =>
    new Proxy(subTarget, {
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
                return wrapMethodWithRetry(
                  aObj,
                  aVal,
                  refreshSession,
                  signOut,
                  onAuthUnavailable,
                  maxUnavailableRetries,
                  initialBackoffMs
                );
              }
              return aVal;
            },
          });
        }

        if (typeof val === 'function') {
          return wrapMethodWithRetry(
            obj,
            val,
            refreshSession,
            signOut,
            onAuthUnavailable,
            maxUnavailableRetries,
            initialBackoffMs
          );
        }
        if (val !== null && typeof val === 'object') {
          return wrapObject(val);
        }
        return val;
      },
    });

  return wrapObject(target);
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

export interface DeviceAlertsResponse {
  alerts: import('@smartmeter/shared').AlertEventItem[];
}

export interface DeviceAlertAckResponse {
  alert: import('@smartmeter/shared').AlertEventItem;
  message: string;
}

async function authedFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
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
    const errorCode =
      (typeof errorBody?.error === 'string' ? errorBody.error : errorBody?.error?.code) ||
      errorBody?.code ||
      response.statusText;
    const errorMessage =
      (typeof errorBody?.error === 'object' && errorBody?.error?.message ? errorBody.error.message : null) ||
      errorBody?.message ||
      (typeof errorBody?.error === 'string' ? errorBody.error : null) ||
      `HTTP Request failed with status ${response.status}`;
    const errorDetails = errorBody?.error?.details || errorBody?.details;

    throw new ApiError(
      response.status,
      errorCode,
      errorMessage,
      errorDetails
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

type BaseApiClient = ReturnType<typeof createApiClient>;

export type WebApiClient = Omit<BaseApiClient, 'devices' | 'admin'> & {
  devices: BaseApiClient['devices'] & {
    getRelayCommands: (deviceId: string, limit?: number) => Promise<RelayCommandAuditListResponse>;
    rotateClaimCode: (deviceId: string) => Promise<RotateClaimCodeResponse>;
    getAlerts: (
      deviceId: string,
      params?: { status?: 'open' | 'closed' | 'all'; limit?: number }
    ) => Promise<DeviceAlertsResponse>;
    ackAlert: (deviceId: string, eventId: string) => Promise<DeviceAlertAckResponse>;
  };
  admin: BaseApiClient['admin'] & {
    rotateClaimCode: (deviceId: string) => Promise<RotateClaimCodeResponse>;
    listAnnouncements: () => Promise<import('@smartmeter/shared').ListAnnouncementsResponse>;
    createAnnouncement: (
      body: import('@smartmeter/shared').CreateAnnouncementRequest
    ) => Promise<
      | import('@smartmeter/shared').AnnouncementDryRunResponse
      | import('@smartmeter/shared').AnnouncementCreatedResponse
    >;
  };
  me: {
    getNotificationPrefs: () => Promise<import('@smartmeter/shared').NotificationPrefs>;
    updateNotificationPrefs: (
      body: import('@smartmeter/shared').UpdateNotificationPrefs
    ) => Promise<import('@smartmeter/shared').NotificationPrefs>;
  };
};

const baseRawApi = createApiClient({
  baseUrl: API_BASE_URL,
  getAccessToken: async () => {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  },
});

// Extend baseRawApi with endpoints not present in base client
(baseRawApi.devices as any).getRelayCommands = (deviceId: string, limit = 20): Promise<RelayCommandAuditListResponse> =>
  authedFetch<RelayCommandAuditListResponse>(`/api/v1/devices/${deviceId}/relay-commands?limit=${limit}`);

(baseRawApi.devices as any).rotateClaimCode = (deviceId: string): Promise<RotateClaimCodeResponse> =>
  authedFetch<RotateClaimCodeResponse>(`/api/v1/devices/${deviceId}/claim-code/rotate`, {
    method: 'POST',
    body: '{}',
  });

(baseRawApi.devices as any).getAlerts = (
  deviceId: string,
  params?: { status?: 'open' | 'closed' | 'all'; limit?: number }
): Promise<DeviceAlertsResponse> => {
  const query = new URLSearchParams();
  if (params?.status) query.set('status', params.status);
  if (params?.limit) query.set('limit', String(params.limit));
  const qs = query.toString() ? `?${query.toString()}` : '';
  return authedFetch<DeviceAlertsResponse>(`/api/v1/devices/${deviceId}/alerts${qs}`);
};

(baseRawApi.devices as any).ackAlert = (
  deviceId: string,
  eventId: string
): Promise<DeviceAlertAckResponse> =>
  authedFetch<DeviceAlertAckResponse>(`/api/v1/devices/${deviceId}/alerts/${eventId}/ack`, {
    method: 'POST',
    body: '{}',
  });

(baseRawApi.admin as any).rotateClaimCode = (deviceId: string): Promise<RotateClaimCodeResponse> =>
  authedFetch<RotateClaimCodeResponse>(`/api/v1/admin/devices/${deviceId}/claim-code/rotate`, {
    method: 'POST',
    body: '{}',
  });

(baseRawApi.admin as any).listAnnouncements = (): Promise<import('@smartmeter/shared').ListAnnouncementsResponse> =>
  authedFetch<import('@smartmeter/shared').ListAnnouncementsResponse>('/api/v1/admin/announcements');

(baseRawApi.admin as any).createAnnouncement = (
  body: import('@smartmeter/shared').CreateAnnouncementRequest
): Promise<import('@smartmeter/shared').AnnouncementDryRunResponse | import('@smartmeter/shared').AnnouncementCreatedResponse> =>
  authedFetch('/api/v1/admin/announcements', {
    method: 'POST',
    body: JSON.stringify(body),
  });

(baseRawApi as any).me = {
  getNotificationPrefs: (): Promise<import('@smartmeter/shared').NotificationPrefs> =>
    authedFetch<import('@smartmeter/shared').NotificationPrefs>('/api/v1/me/notification-prefs'),
  updateNotificationPrefs: (
    body: import('@smartmeter/shared').UpdateNotificationPrefs
  ): Promise<import('@smartmeter/shared').NotificationPrefs> =>
    authedFetch<import('@smartmeter/shared').NotificationPrefs>('/api/v1/me/notification-prefs', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
};

export const rawApi = baseRawApi as WebApiClient;

export const api = createAuthRetryProxy(rawApi) as WebApiClient;
export { ApiError };
export type { DeviceMember, Device, UserDevice } from '@smartmeter/shared';
