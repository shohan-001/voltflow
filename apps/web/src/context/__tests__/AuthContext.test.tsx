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
});
