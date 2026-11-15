import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReportsPage } from '../ReportsPage';
import * as DeviceContextModule from '../../context/DeviceContext';
import { supabase } from '../../lib/supabase';

describe('ReportsPage (/reports)', () => {
  let queryClient: QueryClient;
  const mockRpc = vi.fn();

  const mockDevice = {
    deviceId: 'e83dc1941aa4',
    customName: 'Bench Lab Meter',
    locationTag: 'Room 204',
    isOnline: true,
    relayState: 'ON' as const,
    memberStatus: 'approved' as const,
    memberRole: 'owner' as const,
    tariffPerKwhLkr: 50.0,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.spyOn(DeviceContextModule, 'useDevice').mockReturnValue({
      devices: [mockDevice as any],
      approvedDevices: [mockDevice as any],
      pendingDevices: [],
      hasApprovedDevice: true,
      activeDevice: mockDevice as any,
      activeDeviceId: 'e83dc1941aa4',
      setActiveDeviceId: vi.fn(),
      isLoading: false,
      error: null,
      pendingNotice: null,
      clearPendingNotice: vi.fn(),
      refetchDevices: vi.fn(),
      toggleActiveRelay: vi.fn(),
    });

    vi.spyOn(supabase, 'rpc').mockImplementation(mockRpc);
    vi.spyOn(window, 'print').mockImplementation(() => {});
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <ReportsPage />
      </QueryClientProvider>
    );

  it('renders printable summary with grid quality table derived from 1-minute rollups', async () => {
    mockRpc.mockResolvedValue({
      data: [
        // Normal rollup
        {
          bucket: '2026-11-15T10:00:00Z',
          voltage_avg: '230.0',
          voltage_min: '228.0',
          voltage_max: '232.0',
          current_avg: '5.0',
          active_power_avg: '1150.0',
          active_power_max: '1200.0',
          apparent_power_avg: '1150.0',
          reactive_power_avg: '0',
          power_factor_avg: '0.98',
          frequency_avg: '50.0',
          active_energy_last: '10.0',
          reactive_energy_last: '2.0',
          sample_count: '60',
        },
        // Rollup with severe voltage sag (< 207 V)
        {
          bucket: '2026-11-15T10:01:00Z',
          voltage_avg: '204.0',
          voltage_min: '202.0', // < 207 V
          voltage_max: '206.0',
          current_avg: '5.0',
          active_power_avg: '1000.0',
          active_power_max: '1100.0',
          apparent_power_avg: '1000.0',
          reactive_power_avg: '0',
          power_factor_avg: '0.98',
          frequency_avg: '50.0',
          active_energy_last: '10.2',
          reactive_energy_last: '2.0',
          sample_count: '60',
        },
      ],
      error: null,
    });

    renderComponent();

    await waitFor(() => {
      // Check Document Title and Subtitle
      expect(screen.getByText('Electrical & Grid Quality Audit Report')).toBeInTheDocument();
      // Check 1-minute derivation statement
      expect(screen.getAllByText(/Derived from 1-minute rollups/i).length).toBeGreaterThan(0);
      // Check Grid Quality Table parameters
      expect(screen.getByText('Statutory Voltage Band Excursions')).toBeInTheDocument();
      expect(screen.getByText('Severe Voltage Sags (Brownouts)')).toBeInTheDocument();
      expect(screen.getByText('Severe Voltage Surges (Overvoltage)')).toBeInTheDocument();
      expect(screen.getByText('Grid Frequency Stability Band')).toBeInTheDocument();
      // Check that sag was detected
      expect(screen.getByText('CRITICAL SAG')).toBeInTheDocument();
    });
  });

  it('triggers window.print() when Print / Save as PDF button is clicked', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          bucket: '2026-11-15T10:00:00Z',
          voltage_avg: '230.0',
          voltage_min: '228.0',
          voltage_max: '232.0',
          current_avg: '5.0',
          active_power_avg: '1150.0',
          active_power_max: '1200.0',
          apparent_power_avg: '1150.0',
          reactive_power_avg: '0',
          power_factor_avg: '0.98',
          frequency_avg: '50.0',
          active_energy_last: '10.0',
          reactive_energy_last: '2.0',
          sample_count: '60',
        },
      ],
      error: null,
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Print \/ Save as PDF/i })).not.toBeDisabled();
    });

    const printBtn = screen.getByRole('button', { name: /Print \/ Save as PDF/i });
    fireEvent.click(printBtn);

    expect(window.print).toHaveBeenCalledTimes(1);
  });
});
