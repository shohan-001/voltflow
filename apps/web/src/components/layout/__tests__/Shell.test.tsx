import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MeterTelemetry } from '@smartmeter/shared';
import type { WsConnectionStatus } from '../../../lib/wsClient';
import { ThemeProvider } from '../../../context/ThemeContext';
import { AlertProvider } from '../../../context/AlertContext';
import { LiveIndicator } from '../../ui/LiveIndicator';
import { Sidebar } from '../Sidebar';
import { TopBar } from '../TopBar';
import { DeviceSwitcher } from '../DeviceSwitcher';
import { AppShell } from '../AppShell';

const mocks = vi.hoisted(() => ({
  device: {} as any,
  ws: {} as any,
  getAlerts: vi.fn(), ackAlert: vi.fn(), select: vi.fn(), refetch: vi.fn(), logout: vi.fn(), scenario: vi.fn(),
}));
vi.mock('../../../context/DeviceContext', () => ({ useDevice: () => mocks.device }));
vi.mock('../../../context/WebSocketContext', () => ({ useWebSocket: () => mocks.ws }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ isAdmin: false, user: { email: 'preview@example.com', user_metadata: { full_name: 'Preview member' } }, logout: mocks.logout }) }));
vi.mock('../../../hooks/usePendingOwnerRequests', () => ({ usePendingOwnerRequests: () => 3 }));
vi.mock('../../../lib/config', () => ({ IS_MOCK_MODE: true, APP_BUILD_COMMIT: 'abcdef1234567890' }));
vi.mock('../../../lib/api', () => ({ api: { devices: { getAlerts: mocks.getAlerts, ackAlert: mocks.ackAlert } } }));
vi.mock('../../devices/JoinDeviceModal', () => ({ JoinDeviceModal: ({ isOpen, onClose, onSuccess }: any) => isOpen ? <div role="dialog" aria-label="Join preview"><button onClick={onSuccess}>Complete join preview</button><button onClick={onClose}>Close join preview</button></div> : null }));

const reading: MeterTelemetry = {
  deviceId: 'aabbccddee01', timestamp: '2026-11-15T08:00:00Z', seq: 1,
  vRms: 230.4, iRms: 1.1, frequencyHz: 50.02, activePowerW: 253.44,
  apparentPowerVa: 253.44, reactivePowerVar: 0, powerFactor: 1,
  activeEnergyKwh: 1.23, reactiveEnergyKvarh: 0, relayState: 'ON', gridStatus: 'NORMAL',
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.removeItem('smart_meter_theme');
  mocks.getAlerts.mockResolvedValue({ alerts: [] });
  mocks.ackAlert.mockResolvedValue({});
  const approvedDevices = [
    { deviceId: 'aabbccddee01', customName: 'Lab bench outlet', locationTag: 'Lab', isOnline: true, relayState: 'ON' },
    { deviceId: 'aabbccddee02', customName: 'Library outlet', isOnline: false, relayState: 'OFF' },
  ];
  mocks.device = { approvedDevices, pendingDevices: [{ deviceId: 'aabbccddee03' }], hasApprovedDevice: true, activeDevice: approvedDevices[0], activeDeviceId: approvedDevices[0].deviceId, setActiveDeviceId: mocks.select, refetchDevices: mocks.refetch, isLoading: false, error: null };
  mocks.ws = { connectionStatus: 'LIVE', reading, relayState: 'ON', isDeviceOnline: true, latestAlert: null, setScenario: mocks.scenario };
});
afterEach(cleanup);

function mount(element: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><ThemeProvider><AlertProvider><MemoryRouter>{element}</MemoryRouter></AlertProvider></ThemeProvider></QueryClientProvider>);
}

describe('Shell truth and interaction contracts', () => {
  it('shows matching live values and announces connection state separately from numbers', () => {
    render(<LiveIndicator status="LIVE" reading={reading} deviceId={reading.deviceId} isDeviceOnline />);
    expect(screen.getByTitle('Live, 230.4 V, 50.02 Hz')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/^Live$/);
  });

  it.each<[WsConnectionStatus, string]>([
    ['CONNECTING', 'Connecting'], ['RECONNECTING', 'Reconnecting'], ['DEVICE_OFFLINE', 'Meter offline'], ['NO_DATA', 'Meter online, no readings'], ['DISCONNECTED', 'Disconnected'],
  ])('hides old values when the stream is %s', (status, label) => {
    const { container } = render(<LiveIndicator status={status} reading={reading} deviceId={reading.deviceId} isDeviceOnline />);
    expect(screen.getByRole('status')).toHaveTextContent(label);
    expect(container).not.toHaveTextContent('230.4');
  });

  it('does not show a previous device frame or nonfinite values as live data', () => {
    const view = render(<LiveIndicator status="LIVE" reading={reading} deviceId="aabbccddee02" isDeviceOnline />);
    expect(screen.getByRole('status')).toHaveTextContent('Meter online, no readings');
    view.rerender(<LiveIndicator status="LIVE" reading={{ ...reading, vRms: NaN }} deviceId={reading.deviceId} isDeviceOnline />);
    expect(screen.getByRole('status')).toHaveTextContent('Meter online, no readings');
    view.rerender(<LiveIndicator status="LIVE" reading={reading} deviceId={reading.deviceId} isDeviceOnline={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('Meter offline');
  });

  it('keeps sidebar destinations and uses only the real pending-request badge', () => {
    mount(<Sidebar />);
    expect(screen.getByRole('link', { name: 'Alerts' })).toHaveAttribute('href', '/alerts');
    expect(screen.getByRole('link', { name: /Devices/ })).toHaveAttribute('href', '/devices');
    expect(screen.getByLabelText('3 pending requests')).toBeInTheDocument();
    expect(screen.queryByText('2')).not.toBeInTheDocument();
  });

  it('shows a real empty alert list instead of the invented sag event/count', async () => {
    mount(<TopBar onToggleMobileNav={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Alerts' }));
    expect(await screen.findByText('Grid metrics are currently within statutory limits.')).toBeInTheDocument();
    expect(screen.getByText('0 active')).toBeInTheDocument();
    expect(screen.queryByText(/204.2/)).not.toBeInTheDocument();
    expect(mocks.getAlerts).toHaveBeenCalledWith(reading.deviceId, { status: 'open', limit: 20 });
  });

  it('acknowledges the supplied event ID and refetches the same alert query', async () => {
    mocks.getAlerts.mockResolvedValue({
      alerts: [
        {
          id: 'sample-event',
          deviceId: reading.deviceId,
          kind: 'VOLTAGE_SAG',
          metric: 'VOLTAGE',
          triggerValue: 204,
          threshold: 207,
          status: 'open',
          severity: 'warning',
          message: 'Sample voltage event',
          startedAt: reading.timestamp,
          acknowledgedAt: null,
        },
      ],
    });
    mount(<TopBar onToggleMobileNav={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts, 1 active' }));
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    await waitFor(() => expect(mocks.ackAlert).toHaveBeenCalledWith(reading.deviceId, 'sample-event'));
    await waitFor(() => expect(mocks.getAlerts).toHaveBeenCalledTimes(2));
  });

  it('shows no relay data when there is no selected device, even with an old stream report', () => {
    mocks.device.activeDevice = null;
    mocks.device.activeDeviceId = '';
    mount(<TopBar onToggleMobileNav={vi.fn()} />);
    expect(screen.getByText('Switch no data')).toBeInTheDocument();
    expect(screen.queryByText('Switch On')).not.toBeInTheDocument();
  });

  it('does not display the previous device relay state during a device change', () => {
    mocks.device.activeDevice = mocks.device.approvedDevices[1];
    mocks.device.activeDeviceId = mocks.device.activeDevice.deviceId;
    mount(<TopBar onToggleMobileNav={vi.fn()} />);
    expect(screen.getByText('Switch Off')).toBeInTheDocument();
    expect(screen.queryByText('Switch On')).not.toBeInTheDocument();
  });

  it('selects only approved devices through the existing callback', () => {
    mount(<DeviceSwitcher />);
    fireEvent.click(screen.getByRole('button', { name: /Select device:/ }));
    expect(screen.queryByRole('button', { name: /aabbccddee03/ })).not.toBeInTheDocument();
    expect(screen.getByText('Waiting for owner approval')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Library outlet/ }));
    expect(mocks.select).toHaveBeenCalledWith('aabbccddee02');
    expect(screen.queryByRole('region', { name: 'Device selector' })).not.toBeInTheDocument();
  });

  it('opens the existing join component and retains its success/refetch callback', () => {
    mount(<DeviceSwitcher />);
    fireEvent.click(screen.getByRole('button', { name: /Select device:/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Join new outlet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Complete join preview' }));
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
  });

  it('retains mock scenario actions and sign-out', () => {
    mount(<TopBar onToggleMobileNav={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Test scenario' }));
    fireEvent.click(screen.getByRole('button', { name: 'Heavy load (3.5 kW)' }));
    expect(mocks.scenario).toHaveBeenCalledWith('HEAVY_3_5KW');
    fireEvent.click(screen.getByRole('button', { name: /^User menu/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(mocks.logout).toHaveBeenCalledTimes(1);
  });

  it('displays the build commit in the AppShell footer', () => {
    mount(<AppShell />);
    const buildEl = screen.getByText('Build abcdef1');
    expect(buildEl).toBeInTheDocument();
    expect(buildEl).toHaveAttribute('title', 'abcdef1234567890');
  });

  it('persists Light, Dark and System choices from the TopBar theme menu', () => {
    mount(<TopBar onToggleMobileNav={vi.fn()} />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    fireEvent.click(screen.getByRole('button', { name: 'Theme: Light' }));
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(localStorage.getItem('smart_meter_theme')).toBe('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.documentElement).toHaveClass('dark');

    fireEvent.click(screen.getByRole('button', { name: 'Theme: Dark' }));
    fireEvent.click(screen.getByRole('button', { name: 'System' }));
    expect(localStorage.getItem('smart_meter_theme')).toBe('system');
    expect(document.documentElement).toHaveAttribute('data-theme-preference', 'system');

    fireEvent.click(screen.getByRole('button', { name: 'Theme: System' }));
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(localStorage.getItem('smart_meter_theme')).toBe('light');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });
});
