import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EnergyPage } from '../EnergyPage';
import * as DeviceContextModule from '../../context/DeviceContext';
import { supabase } from '../../lib/supabase';
import { api, rawApi } from '../../lib/api';

describe('EnergyPage (/energy)', () => {
  let queryClient: QueryClient;
  const mockRpc = vi.fn();
  const mockRefetchDevices = vi.fn();
  const mockUpdateDevice = vi.fn();

  const mockDevice = {
    deviceId: 'e83dc1941aa4',
    customName: 'Bench Lab Meter',
    locationTag: 'Room 204',
    isOnline: true,
    relayState: 'ON' as const,
    memberStatus: 'approved' as const,
    memberRole: 'owner' as const,
    tariffPerKwhLkr: 60.0,
  };

  beforeEach(() => {
    vi.setSystemTime(new Date('2026-11-15T12:00:00Z'));
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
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
      refetchDevices: mockRefetchDevices,
      toggleActiveRelay: vi.fn(),
    });

    vi.spyOn(supabase, 'rpc').mockImplementation(mockRpc);
    mockUpdateDevice.mockResolvedValue(mockDevice as any);
    vi.spyOn(rawApi.devices, 'update').mockImplementation(mockUpdateDevice);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <EnergyPage />
      </QueryClientProvider>
    );

  it('renders energy calculations and flat rate cost estimate', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          bucket: '2026-11-15T09:00:00Z',
          active_energy_last: '10.0',
          reactive_energy_last: '2.0',
          voltage_avg: '230.0',
          voltage_min: '228.0',
          voltage_max: '232.0',
          current_avg: '5.0',
          current_min: '5.0',
          current_max: '5.0',
          active_power_avg: '1150.0',
          active_power_min: '1000.0',
          active_power_max: '1200.0',
          apparent_power_avg: '1150.0',
          reactive_power_avg: '0',
          power_factor_avg: '0.98',
          frequency_avg: '50.0',
          sample_count: '60',
        },
        {
          bucket: '2026-11-15T10:00:00Z',
          active_energy_last: '12.5', // delta = 2.5 kWh
          reactive_energy_last: '2.5', // delta = 0.5 kVArh
          voltage_avg: '230.0',
          voltage_min: '228.0',
          voltage_max: '232.0',
          current_avg: '5.0',
          current_min: '5.0',
          current_max: '5.0',
          active_power_avg: '1150.0',
          active_power_min: '1000.0',
          active_power_max: '2400.0', // peak demand
          apparent_power_avg: '1150.0',
          reactive_power_avg: '0',
          power_factor_avg: '0.98',
          frequency_avg: '50.0',
          sample_count: '60',
        },
      ],
      error: null,
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Estimate, flat rate')).toBeInTheDocument();
      // Total active energy delta = 2.5000 kWh (4 decimals per formatActiveEnergy)
      expect(screen.getByText('2.5000 kWh')).toBeInTheDocument();
      // Cost at flat rate: 2.5 kWh * 60 = 150 LKR (found in card and table)
      expect(screen.getAllByText('Rs. 150.00').length).toBeGreaterThan(0);
      // Peak demand = 2400 W
      expect(screen.getByText('2400 W')).toBeInTheDocument();
    });
  });

  it('detects negative delta as counter reset, sets interval to 0 kWh, and displays warning note', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          bucket: '2026-11-15T09:00:00Z',
          active_energy_last: '50.0',
          reactive_energy_last: '10.0',
          voltage_avg: '230.0',
          active_power_avg: '1000.0',
          active_power_max: '1000.0',
          power_factor_avg: '1.0',
          sample_count: '60',
        },
        {
          bucket: '2026-11-15T10:00:00Z',
          active_energy_last: '0.2', // Reset occurred!
          reactive_energy_last: '0.1',
          voltage_avg: '230.0',
          active_power_avg: '1000.0',
          active_power_max: '1000.0',
          power_factor_avg: '1.0',
          sample_count: '60',
        },
      ],
      error: null,
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/Hardware Counter Reset Detected/i)).toBeInTheDocument();
      // Negative interval treated strictly as 0 kWh (4 decimals)
      expect(screen.getByText('0.0000 kWh')).toBeInTheDocument();
      expect(screen.getByText('Counter Reset (0 kWh)')).toBeInTheDocument();
    });
  });

  it('allows owner to edit tariff via PATCH /api/v1/devices/:id', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    renderComponent();

    const editBtn = await screen.findByRole('button', { name: /Edit Tariff/i });
    fireEvent.click(editBtn);

    expect(screen.getByText('Device & Tariff Settings')).toBeInTheDocument();

    const tariffInput = screen.getByDisplayValue('60');
    fireEvent.change(tariffInput, { target: { value: '75.50' } });

    const form = tariffInput.closest('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(mockUpdateDevice).toHaveBeenCalledWith('e83dc1941aa4', {
        customName: 'Bench Lab Meter',
        locationTag: 'Room 204',
        tariffPerKwhLkr: 75.5,
      });
      expect(mockRefetchDevices).toHaveBeenCalled();
    });
  });
});
