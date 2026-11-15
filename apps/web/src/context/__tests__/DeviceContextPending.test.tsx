import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { DeviceProvider, useDevice } from '../DeviceContext';
import * as AuthContextModule from '../AuthContext';
import { api } from '../../lib/api';

function TestConsumer() {
  const { devices, pendingDevices, approvedDevices, pendingNotice, clearPendingNotice } = useDevice();
  return (
    <div>
      <div data-testid="pending-count">{pendingDevices.length}</div>
      <div data-testid="approved-count">{approvedDevices.length}</div>
      {pendingNotice && <div data-testid="notice">{pendingNotice}</div>}
      <button onClick={clearPendingNotice}>Dismiss Notice</button>
    </div>
  );
}

describe('DeviceContext Pending Devices Polling and Approval Detection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'test-user', email: 'test@example.com' } as any,
      session: null,
      isAuthenticated: true,
      isAdmin: false,
      isLoading: false,
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('polls GET /api/v1/devices every 30s when user has pending devices and tab is visible', async () => {
    const listSpy = vi.spyOn(api.devices, 'list').mockResolvedValue([
      {
        deviceId: 'pending-dev-01',
        memberRole: 'member',
        memberStatus: 'pending',
      } as any,
    ]);

    render(
      <DeviceProvider>
        <TestConsumer />
      </DeviceProvider>
    );

    // Initial fetch on mount
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByTestId('pending-count').textContent).toBe('1');
    expect(listSpy).toHaveBeenCalledTimes(1);

    // Advance 30s with visible tab
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(listSpy).toHaveBeenCalledTimes(2);

    // Advance another 30s
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(listSpy).toHaveBeenCalledTimes(3);
  });

  it('stops polling when tab is hidden', async () => {
    const listSpy = vi.spyOn(api.devices, 'list').mockResolvedValue([
      {
        deviceId: 'pending-dev-01',
        memberRole: 'member',
        memberStatus: 'pending',
      } as any,
    ]);

    render(
      <DeviceProvider>
        <TestConsumer />
      </DeviceProvider>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(listSpy).toHaveBeenCalledTimes(1);

    // Hide tab
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });

    // Advance 30s while hidden -> should NOT trigger fetch
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(listSpy).toHaveBeenCalledTimes(1);
  });

  it('detects when a previously pending device is approved and displays a notification notice', async () => {
    // Initial fetch returns pending device
    const listSpy = vi.spyOn(api.devices, 'list').mockResolvedValueOnce([
      {
        deviceId: 'pending-dev-01',
        memberRole: 'member',
        memberStatus: 'pending',
      } as any,
    ]);

    render(
      <DeviceProvider>
        <TestConsumer />
      </DeviceProvider>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByTestId('pending-count').textContent).toBe('1');

    // Next fetch returns the device approved by owner
    listSpy.mockResolvedValueOnce([
      {
        deviceId: 'pending-dev-01',
        customName: 'Kitchen Outlet',
        memberRole: 'member',
        memberStatus: 'approved',
        isOnline: true,
        relayState: 'ON',
      } as any,
    ]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });

    // Notice should now be visible!
    expect(
      screen.getByTestId('notice').textContent
    ).toBe('Your membership request for outlet Kitchen Outlet has been approved!');
  });
});
