import {
  AdminDeviceSummary,
  AdminRegisterDeviceRequest,
  AdminRegisterDeviceResponse,
  AdminUpdateDeviceRequest,
  AdminUserSummary,
  AlertEvent,
  AlertRule,
  AuthResponse,
  ClaimDeviceRequest,
  CreateAlertRuleRequest,
  Device,
  DeviceMember,
  EnergySummaryResponse,
  HistoryQueryParams,
  HistoryResponse,
  JoinDeviceRequest,
  JoinDeviceResponse,
  RegisterRequest,
  RegisterResponse,
  RelayControlRequest,
  ReportJob,
  ReportRequest,
  TelemetryReading,
  TokenPair,
  UpdateAlertRuleRequest,
  UpdateDeviceRequest,
  UserProfile,
} from '../types/api';

export interface ApiClientConfig {
  baseUrl: string;
  getAccessToken?: () => string | null | Promise<string | null>;
  getRefreshToken?: () => string | null | Promise<string | null>;
  onTokensRefreshed?: (tokens: TokenPair) => void | Promise<void>;
  onUnauthorized?: () => void;
}

export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public error: string,
    message: string,
    public details?: string[]
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function createApiClient(config: ApiClientConfig) {
  const {
    baseUrl,
    getAccessToken,
    getRefreshToken,
    onTokensRefreshed,
    onUnauthorized,
  } = config;

  let refreshPromise: Promise<string | null> | null = null;

  async function silentRefreshToken(): Promise<string | null> {
    if (!getRefreshToken) return null;
    const currentRefreshToken = await getRefreshToken();
    if (!currentRefreshToken) return null;

    try {
      const url = `${baseUrl.replace(/\/$/, '')}/api/v1/auth/refresh`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: currentRefreshToken }),
      });

      if (!response.ok) {
        throw new Error('Refresh token invalid or expired');
      }

      const data: TokenPair = (await response.json()) as TokenPair;
      if (onTokensRefreshed) {
        await onTokensRefreshed(data);
      }
      return data.accessToken;
    } catch (err) {
      if (onUnauthorized) {
        onUnauthorized();
      }
      return null;
    }
  }

  async function request<T>(
    path: string,
    options: RequestInit = {},
    isRetry = false
  ): Promise<T> {
    const url = `${baseUrl.replace(/\/$/, '')}${path}`;
    const headers = new Headers(options.headers || {});

    if (options.body && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    if (getAccessToken) {
      const token = await getAccessToken();
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }

    const response = await fetch(url, { ...options, headers });

    // Handle 401 Unauthorized with Silent Refresh
    if (response.status === 401 && !isRetry && !path.includes('/auth/login') && !path.includes('/auth/refresh')) {
      if (!refreshPromise) {
        refreshPromise = silentRefreshToken().finally(() => {
          refreshPromise = null;
        });
      }

      const newAccessToken = await refreshPromise;
      if (newAccessToken) {
        // Retry request with fresh access token
        const retryHeaders = new Headers(options.headers || {});
        retryHeaders.set('Authorization', `Bearer ${newAccessToken}`);
        return request<T>(path, { ...options, headers: retryHeaders }, true);
      } else {
        if (onUnauthorized) onUnauthorized();
      }
    }

    if (!response.ok) {
      let errorBody: any = {};
      try {
        errorBody = await response.json();
      } catch {
        // Non-JSON error body
      }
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

    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      return (await response.json()) as T;
    }
    return (await response.text()) as unknown as T;
  }

  return {
    auth: {
      register: (body: RegisterRequest) =>
        request<RegisterResponse>('/api/v1/auth/register', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      login: (body: { email: string; password: string }) =>
        request<AuthResponse>('/api/v1/auth/login', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      refresh: (refreshToken: string) =>
        request<TokenPair>('/api/v1/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refreshToken }),
        }),
      me: () => request<UserProfile>('/api/v1/auth/me'),
    },

    devices: {
      list: () => request<Device[]>('/api/v1/devices'),
      join: (body: JoinDeviceRequest) =>
        request<JoinDeviceResponse>('/api/v1/devices/join', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      claim: (body: ClaimDeviceRequest) =>
        request<Device>('/api/v1/devices/claim', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      get: (deviceId: string) => request<Device>(`/api/v1/devices/${deviceId}`),
      update: (deviceId: string, body: UpdateDeviceRequest) =>
        request<Device>(`/api/v1/devices/${deviceId}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
      delete: (deviceId: string) =>
        request<void>(`/api/v1/devices/${deviceId}`, { method: 'DELETE' }),
      setRelay: (deviceId: string, body: RelayControlRequest) =>
        request<{ success: boolean; commandId: string; targetState: 'ON' | 'OFF' }>(
          `/api/v1/devices/${deviceId}/relay`,
          {
            method: 'POST',
            body: JSON.stringify(body),
          }
        ),
      listMembers: (deviceId: string) =>
        request<DeviceMember[]>(`/api/v1/devices/${deviceId}/members`),
      approveMember: (deviceId: string, userId: string) =>
        request<DeviceMember>(
          `/api/v1/devices/${deviceId}/members/${userId}/approve`,
          { method: 'POST', body: '{}' }
        ),
      rejectMember: (deviceId: string, userId: string) =>
        request<{ success: boolean }>(
          `/api/v1/devices/${deviceId}/members/${userId}/reject`,
          { method: 'POST', body: '{}' }
        ),
      removeMember: (deviceId: string, userId: string) =>
        request<void>(`/api/v1/devices/${deviceId}/members/${userId}`, {
          method: 'DELETE',
        }),
    },

    telemetry: {
      getLatest: (deviceId: string) =>
        request<TelemetryReading>(`/api/v1/devices/${deviceId}/readings/latest`),
      getHistory: (deviceId: string, params: HistoryQueryParams) => {
        const query = new URLSearchParams({
          from: params.from,
          to: params.to,
        });
        if (params.bucket) query.set('bucket', params.bucket);
        if (params.metrics) query.set('metrics', params.metrics);
        return request<HistoryResponse>(
          `/api/v1/devices/${deviceId}/readings/history?${query.toString()}`
        );
      },
    },

    // REMOVED: waveform API methods removed because PZEM-004T v3 does not sample raw ADC waveforms.

    energy: {
      getSummary: (
        deviceId: string,
        period: 'day' | 'week' | 'month' = 'day',
        timezone = 'Asia/Colombo'
      ) => {
        const query = new URLSearchParams({ period, timezone });
        return request<EnergySummaryResponse>(
          `/api/v1/devices/${deviceId}/energy/summary?${query.toString()}`
        );
      },
    },

    alerts: {
      listRules: (deviceId: string) =>
        request<AlertRule[]>(`/api/v1/devices/${deviceId}/alerts/rules`),
      createRule: (deviceId: string, body: CreateAlertRuleRequest) =>
        request<AlertRule>(`/api/v1/devices/${deviceId}/alerts/rules`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      updateRule: (
        deviceId: string,
        ruleId: string,
        body: UpdateAlertRuleRequest
      ) =>
        request<AlertRule>(`/api/v1/devices/${deviceId}/alerts/rules/${ruleId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      deleteRule: (deviceId: string, ruleId: string) =>
        request<void>(`/api/v1/devices/${deviceId}/alerts/rules/${ruleId}`, {
          method: 'DELETE',
        }),
      listEvents: (params?: {
        deviceId?: string;
        status?: 'ACTIVE' | 'ACKNOWLEDGED' | 'CLEARED';
        limit?: number;
      }) => {
        const query = new URLSearchParams();
        if (params?.deviceId) query.set('deviceId', params.deviceId);
        if (params?.status) query.set('status', params.status);
        if (params?.limit) query.set('limit', String(params.limit));
        return request<AlertEvent[]>(`/api/v1/alerts/events?${query.toString()}`);
      },
      acknowledgeEvent: (eventId: string) =>
        request<AlertEvent>(`/api/v1/alerts/events/${eventId}/acknowledge`, {
          method: 'POST',
        }),
    },

    reports: {
      list: (deviceId: string) =>
        request<ReportJob[]>(`/api/v1/devices/${deviceId}/reports`),
      generate: (deviceId: string, body: ReportRequest) =>
        request<ReportJob>(`/api/v1/devices/${deviceId}/reports/generate`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      getDownloadUrl: (deviceId: string, reportId: string) =>
        `${baseUrl.replace(/\/$/, '')}/api/v1/devices/${deviceId}/reports/${reportId}/download`,
      getCsvExportUrl: (
        deviceId: string,
        params: { from: string; to: string; resolution?: string }
      ) => {
        const query = new URLSearchParams({
          from: params.from,
          to: params.to,
          resolution: params.resolution || '1m',
        });
        return `${baseUrl.replace(/\/$/, '')}/api/v1/devices/${deviceId}/export/csv?${query.toString()}`;
      },
    },

    admin: {
      listUsers: () => request<AdminUserSummary[]>('/api/v1/admin/users'),
      listDevices: () => request<AdminDeviceSummary[]>('/api/v1/admin/devices'),
      registerDevice: (body: AdminRegisterDeviceRequest) =>
        request<AdminRegisterDeviceResponse>('/api/v1/admin/devices', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      updateDeviceAdmin: (deviceId: string, body: AdminUpdateDeviceRequest) =>
        request<Device>(`/api/v1/admin/devices/${deviceId}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
    },
  };
}
