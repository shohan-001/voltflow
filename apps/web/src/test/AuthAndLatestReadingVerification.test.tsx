import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@smartmeter/shared';
import { DevicesPage } from '../pages/DevicesPage';
import { LoginPage } from '../pages/LoginPage';
import { AuthProvider } from '../context/AuthContext';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { api, createAuthRetryProxy, resetAuthRetryState } from '../lib/api';

const deviceCtxMocks = vi.hoisted(() => ({
  devices: [] as any[],
  approvedDevices: [] as any[],
  pendingDevices: [] as any[],
  activeDeviceId: 'aabbccddeeff',
  refetchDevices: vi.fn(),
}));

const authCtxMocks = vi.hoisted(() => ({
  isAdmin: false,
}));

vi.mock('../context/DeviceContext', () => ({
  useDevice: () => ({
    ...deviceCtxMocks,
    hasApprovedDevice: deviceCtxMocks.approvedDevices.length > 0,
    activeDevice: deviceCtxMocks.approvedDevices[0] || null,
    setActiveDeviceId: vi.fn(),
    isLoading: false,
    error: null,
    pendingNotice: null,
    clearPendingNotice: vi.fn(),
    toggleActiveRelay: vi.fn(),
  }),
}));

vi.mock('../context/AuthContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../context/AuthContext')>();
  return {
    ...actual,
    // Keep AuthProvider real for 7(b), allow mocking useAuth only if needed
  };
});

describe('Item 7 Verification: readings/latest offline handling & expired session 400/401', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAuthRetryState();
    sessionStorage.clear();
    const offlineDevice = {
      deviceId: 'aabbccddeeff',
      customName: 'Offline Bench Outlet',
      locationTag: 'Lab',
      isOnline: false,
      relayState: 'OFF' as const,
      memberStatus: 'approved' as const,
      memberRole: 'owner' as const,
      maxMembers: 5,
    };
    deviceCtxMocks.devices = [offlineDevice];
    deviceCtxMocks.approvedDevices = [offlineDevice];
    deviceCtxMocks.pendingDevices = [];
  });

  afterEach(cleanup);

  it('7(a): offline device with 404 from readings/latest must NOT fabricate 230 V or show an error banner', async () => {
    vi.spyOn(api.telemetry, 'getLatest').mockRejectedValue(
      new ApiError(404, 'NO_READING', 'No telemetry recorded yet')
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { AuthProvider: RealAuthProvider } = await import('../context/AuthContext');
    const fakeSupabase: any = {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { access_token: 'tok', user: { id: 'u1', email: 'u@test.com' } } },
        }),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
      from: vi.fn(() => ({
        select: () => ({ eq: () => ({ single: async () => ({ data: { is_admin: false }, error: null }) }) }),
      })),
    };

    render(
      <QueryClientProvider client={qc}>
        <RealAuthProvider supabaseClient={fakeSupabase}>
          <MemoryRouter>
            <DevicesPage />
          </MemoryRouter>
        </RealAuthProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Offline Bench Outlet').length).toBeGreaterThan(0);
    });

    // Must not render an error alert banner
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // Must not fabricate fake 230.00 V on an offline/no-reading device; should show "No data" / "—"
    expect(screen.queryByText(/230\.00\s*V/)).not.toBeInTheDocument();
    expect(screen.getByText('No data')).toBeInTheDocument();
  });

  it('7(b): expired session where refreshSession returns HTTP 400 signs out cleanly ONCE and redirects to /login without loops; 401 still refreshes once', async () => {
    let authChangeCb: ((event: string, session: any) => void) | null = null;
    const signOutMock = vi.fn().mockImplementation(async () => {
      authChangeCb?.('SIGNED_OUT', null);
      return { error: null };
    });

    // Simulate Supabase refresh returning 400 Invalid Refresh Token
    const refreshSessionMock = vi.fn().mockResolvedValue({
      data: { session: null, user: null },
      error: { status: 400, message: 'Invalid Refresh Token: Refresh Token Not Found' },
    });

    const fakeSupabase: any = {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'expired-jwt',
              refresh_token: 'bad-refresh',
              user: { id: 'u1', email: 'u@test.com' },
            },
          },
        }),
        refreshSession: refreshSessionMock,
        signOut: signOutMock,
        onAuthStateChange: vi.fn((cb) => {
          authChangeCb = cb;
          return { data: { subscription: { unsubscribe: vi.fn() } } };
        }),
      },
      from: vi.fn(() => ({
        select: () => ({ eq: () => ({ single: async () => ({ data: { is_admin: false }, error: null }) }) }),
      })),
    };

    // Simulate 3 concurrent/sequential API calls hitting 401 UNAUTHORIZED while refresh returns 400
    const rawCall = vi.fn().mockRejectedValue(
      new ApiError(401, { code: 'UNAUTHORIZED', message: 'JWT expired' } as any, 'JWT expired')
    );

    const proxied = createAuthRetryProxy(
      { devices: { list: rawCall, getLatest: rawCall } },
      {
        refreshSession: async () => {
          const { data, error } = await fakeSupabase.auth.refreshSession();
          if (error || !data.session) return null;
          return data.session.access_token;
        },
        signOut: async () => {
          await fakeSupabase.auth.signOut();
        },
      }
    );

    render(
      <AuthProvider supabaseClient={fakeSupabase}>
        <MemoryRouter initialEntries={['/devices']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/devices" element={<div data-testid="protected-page">Devices</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('protected-page')).toBeInTheDocument();
    });

    // Fire sequential calls (e.g. a loop over devices or React Query retry) after refresh already failed with 400
    await expect(proxied.devices.list()).rejects.toThrow();
    await expect(proxied.devices.getLatest()).rejects.toThrow();

    await waitFor(() => {
      expect(screen.getByText('Your session expired, please sign in')).toBeInTheDocument();
    });

    // Must refresh at most ONCE and sign out ONCE (no 400/401 error loop!)
    expect(refreshSessionMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalledTimes(1);
  });

  it('7(b): 401 UNAUTHORIZED with valid refresh token still refreshes once and retries cleanly', async () => {
    let calls = 0;
    const rawList = vi.fn().mockImplementation(async () => {
      calls++;
      if (calls === 1) {
        throw new ApiError(401, { code: 'UNAUTHORIZED', message: 'Expired' } as any, 'Expired');
      }
      return [{ deviceId: 'aabbccddeeff' }];
    });
    const refreshMock = vi.fn().mockResolvedValue('fresh-jwt');
    const signOutMock = vi.fn().mockResolvedValue(undefined);

    const proxied = createAuthRetryProxy(
      { devices: { list: rawList } },
      { refreshSession: refreshMock, signOut: signOutMock }
    );

    const res = await proxied.devices.list();
    expect(res).toEqual([{ deviceId: 'aabbccddeeff' }]);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(rawList).toHaveBeenCalledTimes(2);
    expect(signOutMock).not.toHaveBeenCalled();
  });
});
