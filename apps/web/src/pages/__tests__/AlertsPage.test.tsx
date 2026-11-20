import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AlertsPage } from '../AlertsPage';
import * as DeviceContextModule from '../../context/DeviceContext';
import * as AlertContextModule from '../../context/AlertContext';
import { rawApi } from '../../lib/api';
import { AlertEventItem } from '@smartmeter/shared';

describe('AlertsPage (/alerts)', () => {
  let queryClient: QueryClient;
  const mockMarkAlertsAsRead = vi.fn();
  const mockRefreshActiveAlerts = vi.fn();

  const mockOpenAlert: AlertEventItem = {
    id: 'f87a0224-b0eb-4852-95b6-7be1a70081bf',
    deviceId: 'e83dc1941aa4',
    kind: 'voltage_sag',
    severity: 'critical',
    startedAt: '2026-11-16T00:30:00.000Z',
    endedAt: null,
    peakValue: 198.4,
    threshold: 207.0,
    message: 'Grid RMS voltage dropped to 198.40 V (below statutory 207.00 V trip threshold)',
    acknowledgedBy: null,
    acknowledgedAt: null,
  };

  const mockClosedAlert: AlertEventItem = {
    id: '018f2d56-b0eb-4852-95b6-7be1a70082aa',
    deviceId: 'e83dc1941aa4',
    kind: 'overload_warning',
    severity: 'warning',
    startedAt: '2026-11-15T22:00:00.000Z',
    endedAt: '2026-11-15T22:05:30.000Z',
    peakValue: 3750.5,
    threshold: 3600.0,
    message: 'Continuous socket load reached 3750.50 W (warning threshold 3600.00 W)',
    acknowledgedBy: 'aedf08a9-57fa-47de-9c94-9ac0d0347df3',
    acknowledgedAt: '2026-11-15T22:02:10.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.spyOn(DeviceContextModule, 'useDevice').mockReturnValue({
      devices: [],
      approvedDevices: [],
      pendingDevices: [],
      hasApprovedDevice: true,
      activeDevice: { deviceId: 'e83dc1941aa4' } as any,
      activeDeviceId: 'e83dc1941aa4',
      setActiveDeviceId: vi.fn(),
      isLoading: false,
      error: null,
      pendingNotice: null,
      clearPendingNotice: vi.fn(),
      refetchDevices: vi.fn(),
      toggleActiveRelay: vi.fn(),
    });

    vi.spyOn(AlertContextModule, 'useAlerts').mockReturnValue({
      activeAlerts: [mockOpenAlert],
      unreadCount: 1,
      toasts: [],
      announcement: null,
      dismissToast: vi.fn(),
      markAlertsAsRead: mockMarkAlertsAsRead,
      refreshActiveAlerts: mockRefreshActiveAlerts,
    });
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <AlertsPage />
      </QueryClientProvider>
    );

  it('calls markAlertsAsRead on mount to clear unread badge', () => {
    vi.spyOn(rawApi.devices, 'getAlerts').mockResolvedValue({ alerts: [mockOpenAlert] });
    renderComponent();
    expect(mockMarkAlertsAsRead).toHaveBeenCalled();
  });

  it('renders alerts list with severity badge, plain language title, threshold, and peak value', async () => {
    vi.spyOn(rawApi.devices, 'getAlerts').mockResolvedValue({ alerts: [mockOpenAlert] });
    renderComponent();

    await waitFor(() => {
      expect(screen.getAllByText('Voltage Sag').length).toBeGreaterThan(0);
      expect(screen.getAllByText('critical').length).toBeGreaterThan(0);
      expect(screen.getByText('198.40 V')).toBeInTheDocument();
      expect(screen.getAllByText('< 207.00 V').length).toBeGreaterThan(0);
      expect(screen.getByText('Open Excursion')).toBeInTheDocument();
      expect(screen.getByText('Acknowledge')).toBeInTheDocument();
    });
  });

  it('filters between open, closed, and all tabs', async () => {
    const getAlertsSpy = vi.spyOn(rawApi.devices, 'getAlerts').mockResolvedValue({ alerts: [] });
    renderComponent();

    expect(getAlertsSpy).toHaveBeenCalledWith('e83dc1941aa4', { status: 'open', limit: 100 });

    const closedTab = screen.getByRole('button', { name: /resolved \/ closed/i });
    fireEvent.click(closedTab);

    await waitFor(() => {
      expect(getAlertsSpy).toHaveBeenCalledWith('e83dc1941aa4', { status: 'closed', limit: 100 });
    });

    const allTab = screen.getByRole('button', { name: /all events/i });
    fireEvent.click(allTab);

    await waitFor(() => {
      expect(getAlertsSpy).toHaveBeenCalledWith('e83dc1941aa4', { status: 'all', limit: 100 });
    });
  });

  it('acknowledges an alert optimistically-free and updates only after server confirms', async () => {
    let resolveAck: (val: any) => void;
    const ackPromise = new Promise((resolve) => {
      resolveAck = resolve;
    });

    vi.spyOn(rawApi.devices, 'getAlerts').mockResolvedValue({ alerts: [mockOpenAlert] });
    const ackSpy = vi.spyOn(rawApi.devices, 'ackAlert').mockImplementation(() => ackPromise as any);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /acknowledge/i })).toBeInTheDocument();
    });

    const ackButton = screen.getByRole('button', { name: /acknowledge/i });
    fireEvent.click(ackButton);

    await waitFor(() => {
      expect(ackSpy).toHaveBeenCalledWith('e83dc1941aa4', mockOpenAlert.id);
    });

    // During in-flight request, spinner shows confirming state (optimistic-free)
    expect(screen.getByText(/confirming\.\.\./i)).toBeInTheDocument();

    // Resolve server response
    const updatedAlert: AlertEventItem = {
      ...mockOpenAlert,
      acknowledgedAt: new Date().toISOString(),
      acknowledgedBy: 'aedf08a9-57fa-47de-9c94-9ac0d0347df3',
    };
    vi.spyOn(rawApi.devices, 'getAlerts').mockResolvedValue({ alerts: [updatedAlert] });

    resolveAck!({ alert: updatedAlert, message: 'Alert acknowledged' });

    await waitFor(() => {
      expect(mockRefreshActiveAlerts).toHaveBeenCalled();
    });
  });

  it('renders empty state when no alerts exist for the filter', async () => {
    vi.spyOn(rawApi.devices, 'getAlerts').mockResolvedValue({ alerts: [] });
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('No Grid Alerts Found')).toBeInTheDocument();
    });
  });

  it('renders error state with retry button on failure', async () => {
    vi.spyOn(rawApi.devices, 'getAlerts').mockRejectedValue(new Error('Network connection dropped'));
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Network connection dropped')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    });
  });

  it('renders read-only CEB / LECO statutory compliance thresholds card', async () => {
    vi.spyOn(rawApi.devices, 'getAlerts').mockResolvedValue({ alerts: [] });
    renderComponent();

    await waitFor(() => {
      expect(
        screen.getByText('CEB / LECO Grid Compliance Thresholds (Statutory Limits)')
      ).toBeInTheDocument();
      expect(screen.getAllByText('Voltage Sag').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Voltage Surge').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Continuous Load Warning').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Critical Outlet Overload').length).toBeGreaterThan(0);
    });
  });
});
