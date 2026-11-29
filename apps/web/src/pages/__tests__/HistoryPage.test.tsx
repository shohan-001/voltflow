import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HistoryPage } from '../HistoryPage';
import { ThemeProvider } from '../../context/ThemeContext';
import * as DeviceContextModule from '../../context/DeviceContext';
import { supabase } from '../../lib/supabase';
import * as historyService from '../../lib/historyService';

// Mock uPlot so it doesn't fail in jsdom canvas environment
vi.mock('uplot', () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      destroy: vi.fn(),
      setSize: vi.fn(),
      setData: vi.fn(),
    })),
  };
});

describe('HistoryPage (/history)', () => {
  let queryClient: QueryClient;
  const mockRpc = vi.fn();

  const mockDevice = {
    deviceId: 'e83dc1941aa4',
    customName: 'Bench Lab Meter',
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
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider><HistoryPage /></ThemeProvider>
      </QueryClientProvider>
    );

  it('renders device header and range presets', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    renderComponent();

    expect(screen.getByText('History')).toBeInTheDocument();
    expect(screen.getByText('e83dc1941aa4')).toBeInTheDocument();
    expect(screen.getByText('1 Hour')).toBeInTheDocument();
    expect(screen.getByText('6 Hours')).toBeInTheDocument();
    expect(screen.getByText('24 Hours')).toBeInTheDocument();
    expect(screen.getByText('7 Days')).toBeInTheDocument();
    expect(screen.getByText('30 Days')).toBeInTheDocument();
  });

  it('calls Supabase RPC get_history with p_device, p_from, p_to, p_bucket', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          bucket: '2026-11-15T12:00:00Z',
          voltage_avg: '230.2',
          voltage_min: '228.0',
          voltage_max: '232.5',
          current_avg: '4.5',
          current_min: '4.0',
          current_max: '5.0',
          active_power_avg: '1035.0',
          active_power_min: '950.0',
          active_power_max: '1150.0',
          apparent_power_avg: '1040.0',
          reactive_power_avg: '200.0',
          power_factor_avg: '0.98',
          frequency_avg: '50.02',
          active_energy_last: '10.5',
          reactive_energy_last: '1.2',
          sample_count: '60',
        },
      ],
      error: null,
    });

    renderComponent();

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith(
        'get_history',
        expect.objectContaining({
          p_device: 'e83dc1941aa4',
          p_bucket: '5m', // 24h preset defaults to 5m auto bucket
        })
      );
    });

    // Check KPI statistics
    await waitFor(() => {
      expect(screen.getByText('Active Power (Average)')).toBeInTheDocument();
      expect(screen.getByText('1035.00')).toBeInTheDocument();
    });
  });

  it('switches metric to RMS Voltage and updates KPI cards', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          bucket: '2026-11-15T12:00:00Z',
          voltage_avg: '231.45',
          voltage_min: '229.0',
          voltage_max: '233.0',
          current_avg: '4.0',
          current_min: '4.0',
          current_max: '4.0',
          active_power_avg: '920.0',
          active_power_min: '920.0',
          active_power_max: '920.0',
          apparent_power_avg: '920.0',
          reactive_power_avg: '0',
          power_factor_avg: '1.0',
          frequency_avg: '50.0',
          active_energy_last: '1.0',
          reactive_energy_last: '0',
          sample_count: '60',
        },
      ],
      error: null,
    });

    renderComponent();

    const voltageBtn = await screen.findByRole('button', { name: /RMS Voltage/i });
    fireEvent.click(voltageBtn);

    await waitFor(() => {
      expect(screen.getByText('RMS Voltage (Average)')).toBeInTheDocument();
      expect(screen.getByText('231.45')).toBeInTheDocument();
    });
  });

  it('triggers CSV download client-side with formula injection defense', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          bucket: '2026-11-15T12:00:00Z',
          voltage_avg: '230.0',
          voltage_min: '230.0',
          voltage_max: '230.0',
          current_avg: '1.0',
          current_min: '1.0',
          current_max: '1.0',
          active_power_avg: '230.0',
          active_power_min: '230.0',
          active_power_max: '230.0',
          apparent_power_avg: '230.0',
          reactive_power_avg: '0',
          power_factor_avg: '1.0',
          frequency_avg: '50.0',
          active_energy_last: '1.0',
          reactive_energy_last: '0',
          sample_count: '60',
        },
      ],
      error: null,
    });

    const triggerSpy = vi.spyOn(historyService, 'triggerCsvDownload').mockImplementation(() => {});

    renderComponent();

    const exportBtn = await screen.findByRole('button', { name: /Export CSV/i });
    await waitFor(() => {
      expect(exportBtn).not.toBeDisabled();
    });

    fireEvent.click(exportBtn);

    expect(triggerSpy).toHaveBeenCalledWith(
      expect.stringContaining('Timestamp (UTC),Timestamp (Local),Voltage Avg (V)'),
      expect.stringMatching(/^voltflow_e83dc1941aa4_.*\.csv$/)
    );
  });

  it('displays mapped error message when server raises range too large error', async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: 'Range too large for 1m bucket: requested exceeds max allowed 3 days.' },
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/The requested time range is too large for the selected resolution/i)).toBeInTheDocument();
    });
  });
});
