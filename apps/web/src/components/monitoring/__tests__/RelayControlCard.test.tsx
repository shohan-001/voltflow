import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RelayControlCard } from '../RelayControlCard';
import * as DeviceContextModule from '../../../context/DeviceContext';
import * as WebSocketContextModule from '../../../context/WebSocketContext';
import { api, ApiError } from '../../../lib/api';

describe('RelayControlCard & Safety Confirmation', () => {
  let queryClient: QueryClient;
  const mockSetRelay = vi.fn();

  const mockActiveDevice = {
    deviceId: 'e83dc1941aa4',
    customName: 'Bench meter',
    isOnline: true,
    relayState: 'ON' as const,
    memberStatus: 'approved' as const,
    memberRole: 'owner' as const,
  };

  const defaultWsContext: WebSocketContextModule.WebSocketContextValue = {
    connectionStatus: 'LIVE',
    reading: {
      deviceId: 'e83dc1941aa4',
      seq: 1,
      timestamp: new Date().toISOString(),
      vRms: 230,
      iRms: 2,
      frequencyHz: 50,
      activePowerW: 460,
      apparentPowerVa: 460,
      reactivePowerVar: 0,
      powerFactor: 1,
      activeEnergyKwh: 0.1,
      reactiveEnergyKvarh: 0,
      relayState: 'ON',
      gridStatus: 'NORMAL',
    },
    serverTime: new Date().toISOString(),
    relayState: 'ON',
    isDeviceOnline: true,
    lastSeenAt: null,
    lastTelemetryAt: null,
    rollingBuffer: [],
    accessRevokedDeviceId: null,
    latestAlert: null,
    clearAccessRevoked: vi.fn(),
    setScenario: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    vi.spyOn(DeviceContextModule, 'useDevice').mockReturnValue({
      devices: [mockActiveDevice as any],
      approvedDevices: [mockActiveDevice as any],
      pendingDevices: [],
      hasApprovedDevice: true,
      activeDevice: mockActiveDevice as any,
      activeDeviceId: 'e83dc1941aa4',
      setActiveDeviceId: vi.fn(),
      isLoading: false,
      error: null,
      pendingNotice: null,
      clearPendingNotice: vi.fn(),
      refetchDevices: vi.fn(),
      toggleActiveRelay: vi.fn(),
    });

    vi.spyOn(WebSocketContextModule, 'useWebSocket').mockReturnValue(defaultWsContext);
    vi.spyOn(api.devices, 'setRelay').mockImplementation(mockSetRelay);
    vi.spyOn(api.devices, 'getRelayCommands').mockResolvedValue({ commands: [] } as any);
    vi.spyOn(api.devices, 'listMembers').mockResolvedValue([]);
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <RelayControlCard />
      </QueryClientProvider>
    );

  it('displays the live relay state strictly from socket/telemetry frames (On)', () => {
    renderComponent();
    expect(screen.getByText('On')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Outlet switch' })).toBeInTheDocument();
  });

  it('disables control when device is offline', () => {
    vi.spyOn(WebSocketContextModule, 'useWebSocket').mockReturnValue({
      ...defaultWsContext,
      isDeviceOnline: false,
      connectionStatus: 'DEVICE_OFFLINE',
    });

    renderComponent();
    const btn = screen.getByRole('switch', { name: 'Outlet switch' });
    expect(btn).toBeDisabled();
    expect(screen.getByText(/Control unavailable: Meter offline: no heartbeat or readings/i)).toBeInTheDocument();
  });

  it('disables control when there is no telemetry reading', () => {
    vi.spyOn(WebSocketContextModule, 'useWebSocket').mockReturnValue({
      ...defaultWsContext,
      reading: null,
      connectionStatus: 'NO_DATA',
    });

    renderComponent();
    const btn = screen.getByRole('switch', { name: 'Outlet switch' });
    expect(btn).toBeDisabled();
    expect(screen.getByText(/Control unavailable: Meter online, no readings/i)).toBeInTheDocument();
  });

  it('disables control when user does not have an approved device', () => {
    vi.spyOn(DeviceContextModule, 'useDevice').mockReturnValue({
      devices: [],
      approvedDevices: [],
      pendingDevices: [],
      hasApprovedDevice: false,
      activeDevice: null,
      activeDeviceId: '',
      setActiveDeviceId: vi.fn(),
      isLoading: false,
      error: null,
      pendingNotice: null,
      clearPendingNotice: vi.fn(),
      refetchDevices: vi.fn(),
      toggleActiveRelay: vi.fn(),
    });

    renderComponent();
    const btn = screen.getByRole('switch', { name: 'Outlet switch' });
    expect(btn).toBeDisabled();
    expect(screen.getByText(/Approved membership required/i)).toBeInTheDocument();
  });

  it('opens confirmation modal when clicking Switch OFF with exact warning and default focus on Cancel', async () => {
    renderComponent();
    const switchOffBtn = screen.getByRole('switch', { name: 'Outlet switch' });
    fireEvent.click(switchOffBtn);

    expect(screen.getByText('Switch outlet off')).toBeInTheDocument();
    expect(
      screen.getByText('Switch OFF: connected equipment will lose power')
    ).toBeInTheDocument();

    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    expect(cancelBtn).toBeInTheDocument();

    await waitFor(() => {
      expect(document.activeElement).toBe(cancelBtn);
    });
  });

  it('opens confirmation modal when switching ON with exact safety warning', () => {
    vi.spyOn(WebSocketContextModule, 'useWebSocket').mockReturnValue({
      ...defaultWsContext,
      relayState: 'OFF',
      reading: {
        ...defaultWsContext.reading!,
        relayState: 'OFF',
      },
    });

    renderComponent();
    expect(screen.getByText('Off')).toBeInTheDocument();

    const switchOnBtn = screen.getByRole('switch', { name: 'Outlet switch' });
    fireEvent.click(switchOnBtn);

    expect(screen.getByText('Switch outlet on')).toBeInTheDocument();
    expect(
      screen.getByText('Switch ON: make sure whatever is plugged in is safe to power')
    ).toBeInTheDocument();
  });

  it('on 200 confirmed, shows the measured latency notice briefly', async () => {
    mockSetRelay.mockResolvedValueOnce({
      deviceId: 'e83dc1941aa4',
      relayState: 'OFF',
      status: 'confirmed',
      latencyMs: 384,
    });

    renderComponent();
    fireEvent.click(screen.getByRole('switch', { name: 'Outlet switch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm switch off' }));

    await waitFor(() => {
      expect(screen.getByText(/Switch actuation confirmed by device:/i)).toBeInTheDocument();
      expect(screen.getByText(/Confirmed in 384 ms/i)).toBeInTheDocument();
      expect(screen.getByRole('switch', { name: 'Outlet switch' })).toHaveAttribute('aria-checked', 'true');
    });
  });

  it('maps 409 DEVICE_OFFLINE to "The meter is offline, nothing was sent"', async () => {
    const err = new ApiError(409, 'DEVICE_OFFLINE', 'Device is currently offline');
    (err as any).error = { code: 'DEVICE_OFFLINE', message: 'Device is offline' };
    mockSetRelay.mockRejectedValueOnce(err);

    renderComponent();
    fireEvent.click(screen.getByRole('switch', { name: 'Outlet switch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm switch off' }));

    await waitFor(() => {
      expect(screen.getByText('The meter is offline, nothing was sent')).toBeInTheDocument();
    });
    // Displayed state remains untouched from live frames
    expect(screen.getByText('On')).toBeInTheDocument();
  });

  it('maps 409 COMMAND_IN_FLIGHT to non-alarming in-flight message', async () => {
    const err = new ApiError(409, 'COMMAND_IN_FLIGHT', 'A relay command is in flight');
    (err as any).error = { code: 'COMMAND_IN_FLIGHT' };
    mockSetRelay.mockRejectedValueOnce(err);

    renderComponent();
    fireEvent.click(screen.getByRole('switch', { name: 'Outlet switch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm switch off' }));

    await waitFor(() => {
      expect(screen.getByText('A switch command is already in flight, please wait')).toBeInTheDocument();
    });
  });

  it('maps 504 to "No confirmation from the device: the outlet state is unknown, check the live state"', async () => {
    const err = new ApiError(504, 'DEVICE_NO_CONFIRMATION', 'Device did not confirm');
    (err as any).error = { code: 'DEVICE_NO_CONFIRMATION' };
    mockSetRelay.mockRejectedValueOnce(err);

    renderComponent();
    fireEvent.click(screen.getByRole('switch', { name: 'Outlet switch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm switch off' }));

    await waitFor(() => {
      expect(
        screen.getByText(
          'No confirmation from the device: the outlet state is unknown, check the live state'
        )
      ).toBeInTheDocument();
    });
  });

  it('maps 500 AUDIT_UNAVAILABLE to "Could not send, try again"', async () => {
    const err = new ApiError(500, 'AUDIT_UNAVAILABLE', 'Audit log unavailable');
    (err as any).error = { code: 'AUDIT_UNAVAILABLE' };
    mockSetRelay.mockRejectedValueOnce(err);

    renderComponent();
    fireEvent.click(screen.getByRole('switch', { name: 'Outlet switch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm switch off' }));

    await waitFor(() => {
      expect(screen.getByText('Could not send, try again')).toBeInTheDocument();
    });
  });

  it('maps network failure to clear connection message', async () => {
    mockSetRelay.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    renderComponent();
    fireEvent.click(screen.getByRole('switch', { name: 'Outlet switch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm switch off' }));

    await waitFor(() => {
      expect(
        screen.getByText('Network connection failure. Please check your connection and try again.')
      ).toBeInTheDocument();
    });
  });

  it('does not change visual state on click, displays neutral intermediate state while pending, and returns to reported state on error', async () => {
    let rejectCommand: (err: any) => void = () => {};
    mockSetRelay.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectCommand = reject;
        })
    );

    renderComponent();
    const switchBtn = screen.getByRole('switch', { name: 'Outlet switch' });
    expect(switchBtn).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('On')).toBeInTheDocument();

    // 1. Click switch - opens modal, but visual state does NOT toggle
    fireEvent.click(switchBtn);
    expect(switchBtn).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('On')).toBeInTheDocument();

    // 2. Confirm command - mutation enters pending state
    fireEvent.click(screen.getByRole('button', { name: 'Confirm switch off' }));

    // Shows intermediate "Switching…" state while in flight
    await waitFor(() => {
      expect(screen.getByText('Switching…')).toBeInTheDocument();
      expect(screen.getAllByText('Waiting for device confirmation…').length).toBeGreaterThan(0);
    });

    // 3. Simulate failure / timeout - returns to original reported state (On)
    rejectCommand(new ApiError(504, 'DEVICE_TIMEOUT', 'Command timed out'));

    await waitFor(() => {
      expect(screen.getByText('On')).toBeInTheDocument();
      expect(switchBtn).toHaveAttribute('aria-checked', 'true');
    });
  });
});
