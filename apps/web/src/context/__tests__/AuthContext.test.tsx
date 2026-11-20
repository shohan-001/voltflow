import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { AuthProvider, useAuth } from '../AuthContext';

function TestConsumer() {
  const { user, isAuthenticated, isLoading } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="auth">{String(isAuthenticated)}</span>
      <span data-testid="user">{user?.email || 'none'}</span>
    </div>
  );
}

describe('AuthContext Deadlock Prevention', () => {
  it('proves no supabase call is made synchronously inside the onAuthStateChange callback', async () => {
    let capturedAuthCallback: ((event: string, session: any) => void) | null = null;
    const unsubMock = vi.fn();

    const fromMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: { is_admin: true }, error: null }),
        }),
      }),
    });

    const getSessionMock = vi.fn().mockResolvedValue({
      data: { session: null },
      error: null,
    });

    const onAuthStateChangeMock = vi.fn().mockImplementation((cb) => {
      capturedAuthCallback = cb;
      return {
        data: {
          subscription: {
            unsubscribe: unsubMock,
          },
        },
      };
    });

    const fakeSupabase = {
      auth: {
        getSession: getSessionMock,
        onAuthStateChange: onAuthStateChangeMock,
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
      from: fromMock,
    } as any;

    await act(async () => {
      render(
        <AuthProvider supabaseClient={fakeSupabase}>
          <TestConsumer />
        </AuthProvider>
      );
    });

    // Initial getSession was called
    expect(getSessionMock).toHaveBeenCalledTimes(1);
    expect(capturedAuthCallback).toBeDefined();

    // Reset mocks before triggering auth callback
    fromMock.mockClear();
    getSessionMock.mockClear();

    const mockSession = {
      user: { id: 'usr-123', email: 'user@example.com' },
      access_token: 'valid-token',
    };

    // Spy on whether any supabase method is called DURING the auth callback execution
    let callsDuringCallback = 0;
    const countCall = () => {
      callsDuringCallback++;
    };

    fakeSupabase.from = vi.fn().mockImplementation((...args) => {
      countCall();
      return fromMock(...args);
    });
    fakeSupabase.auth.getSession = vi.fn().mockImplementation((...args) => {
      countCall();
      return getSessionMock(...args);
    });

    // Invoke the callback synchronously as Supabase's auth state change listener would
    act(() => {
      capturedAuthCallback!('SIGNED_IN', mockSession);
    });

    // Zero supabase calls must have occurred synchronously inside the callback
    expect(callsDuringCallback).toBe(0);

    // On SIGNED_OUT, localStorage item is cleared
    localStorage.setItem('smart_meter_active_device_id', 'some-device');
    act(() => {
      capturedAuthCallback!('SIGNED_OUT', null);
    });
    expect(localStorage.getItem('smart_meter_active_device_id')).toBeNull();
  });

  it('removes legacy auth keys from localStorage on startup', async () => {
    localStorage.setItem('access_token', 'old_mock_access_token');
    localStorage.setItem('refresh_token', 'old_mock_refresh_token');
    localStorage.setItem('smart_meter_user', 'old_user_json');

    const fakeSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      },
    } as any;

    await act(async () => {
      render(
        <AuthProvider supabaseClient={fakeSupabase}>
          <TestConsumer />
        </AuthProvider>
      );
    });

    expect(localStorage.getItem('access_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).toBeNull();
    expect(localStorage.getItem('smart_meter_user')).toBeNull();
  });

  it('clears active device when switching accounts so the next user does not inherit it', async () => {
    let capturedAuthCallback: ((event: string, session: any) => void) | null = null;
    const fakeSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: vi.fn().mockImplementation((cb) => {
          capturedAuthCallback = cb;
          return { data: { subscription: { unsubscribe: vi.fn() } } };
        }),
      },
    } as any;

    await act(async () => {
      render(
        <AuthProvider supabaseClient={fakeSupabase}>
          <TestConsumer />
        </AuthProvider>
      );
    });

    // User A signs in and selects a device
    act(() => {
      capturedAuthCallback!('SIGNED_IN', {
        user: { id: 'user-a', email: 'userA@example.com' },
        access_token: 'token-a',
      });
    });
    localStorage.setItem('smart_meter_active_device_id', 'device-from-user-a');

    // User B signs in directly (account switch)
    act(() => {
      capturedAuthCallback!('SIGNED_IN', {
        user: { id: 'user-b', email: 'userB@example.com' },
        access_token: 'token-b',
      });
    });

    // Active device must be cleared on account switch
    expect(localStorage.getItem('smart_meter_active_device_id')).toBeNull();
  });
});
