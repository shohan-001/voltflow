import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '../context/ThemeContext';
import { AlertProvider } from '../context/AlertContext';
import { TopBar } from '../components/layout/TopBar';
import { RelayControlCard } from '../components/monitoring/RelayControlCard';
import { RelayActivityPanel } from '../components/monitoring/RelayActivityPanel';
import { RelayConfirmationModal } from '../components/monitoring/RelayConfirmationModal';
import { formatRelayError } from '../lib/relayErrors';
import { ApiError } from '../lib/api';

const mocks = vi.hoisted(() => ({
  device: {} as any,
  ws: {} as any,
  getAlerts: vi.fn(),
  getRelayCommands: vi.fn(),
  listMembers: vi.fn(),
}));

vi.mock('../context/DeviceContext', () => ({ useDevice: () => mocks.device }));
vi.mock('../context/WebSocketContext', () => ({ useWebSocket: () => mocks.ws }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    isAdmin: false,
    user: { id: 'u1', email: 'user@example.com', user_metadata: { full_name: 'Test User' } },
    logout: vi.fn(),
  }),
}));
vi.mock('../lib/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/config')>();
  return { ...actual, IS_MOCK_MODE: false };
});
vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      devices: {
        ...actual.api.devices,
        getAlerts: mocks.getAlerts,
        getRelayCommands: mocks.getRelayCommands,
        listMembers: mocks.listMembers,
      },
    },
  };
});

describe('Item 3 Verification: Switch vs Relay user-facing UI terminology', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAlerts.mockResolvedValue({ alerts: [] });
    mocks.getRelayCommands.mockResolvedValue({ commands: [] });
    mocks.listMembers.mockResolvedValue([]);

    const activeDevice = {
      deviceId: 'e83dc1941aa4',
      customName: 'Bench outlet',
      locationTag: 'Lab',
      isOnline: true,
      relayState: 'ON' as const,
      memberStatus: 'approved' as const,
      memberRole: 'owner' as const,
    };

    mocks.device = {
      devices: [activeDevice],
      approvedDevices: [activeDevice],
      pendingDevices: [],
      hasApprovedDevice: true,
      activeDevice,
      activeDeviceId: 'e83dc1941aa4',
      setActiveDeviceId: vi.fn(),
      refetchDevices: vi.fn(),
      isLoading: false,
      error: null,
    };

    mocks.ws = {
      connectionStatus: 'LIVE',
      reading: {
        deviceId: 'e83dc1941aa4',
        seq: 1,
        timestamp: new Date().toISOString(),
        vRms: 230,
        iRms: 1.5,
        frequencyHz: 50,
        activePowerW: 345,
        apparentPowerVa: 345,
        reactivePowerVar: 0,
        powerFactor: 1,
        activeEnergyKwh: 1,
        reactiveEnergyKvarh: 0,
        relayState: 'ON',
        gridStatus: 'NORMAL',
      },
      relayState: 'ON',
      isDeviceOnline: true,
      latestAlert: null,
      setScenario: vi.fn(),
    };
  });

  afterEach(cleanup);

  function mount(ui: React.ReactElement) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <AlertProvider>
            <MemoryRouter>{ui}</MemoryRouter>
          </AlertProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );
  }

  it('TopBar, RelayControlCard, RelayActivityPanel, and RelayConfirmationModal use "Switch" terminology and accessible labels', async () => {
    const topBarView = mount(<TopBar onToggleMobileNav={vi.fn()} />);
    expect(screen.getByText('Switch On')).toBeInTheDocument();
    expect(topBarView.container.textContent).not.toMatch(/\brelay\b/i);
    topBarView.unmount();

    const controlView = mount(<RelayControlCard />);
    expect(screen.getByRole('heading', { name: 'Outlet switch' })).toBeInTheDocument();
    const switchBtn = screen.getByRole('switch', { name: 'Outlet switch' });
    expect(switchBtn).toBeInTheDocument();
    expect(controlView.container.textContent).not.toMatch(/\brelay\b/i);

    fireEvent.click(switchBtn);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Switch outlet off');
    expect(screen.getByRole('button', { name: 'Confirm switch off' })).toBeInTheDocument();
    controlView.unmount();

    const panelView = mount(<RelayActivityPanel deviceId="e83dc1941aa4" />);
    expect(screen.getByRole('heading', { name: 'Switch activity' })).toBeInTheDocument();
    expect(await screen.findByText('No switch commands recorded.')).toBeInTheDocument();
    expect(panelView.container.textContent).not.toMatch(/\brelay\b/i);
    panelView.unmount();

    const modalView = mount(
      <RelayConfirmationModal
        isOpen
        targetState="ON"
        deviceName="Bench outlet"
        deviceId="e83dc1941aa4"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Switch outlet on');
    expect(modalView.container.textContent).not.toMatch(/\brelay\b/i);
  });

  it('relayErrors uses "switch" instead of "relay" in user-facing error messages', () => {
    const inFlight = formatRelayError(new ApiError(409, 'COMMAND_IN_FLIGHT', 'In flight'));
    const tooMany = formatRelayError(new ApiError(429, 'TOO_MANY_REQUESTS', 'Rate limited'));
    const forbidden = formatRelayError(new ApiError(403, 'FORBIDDEN', 'Denied'));
    const fallback = formatRelayError({ message: '' });

    for (const msg of [inFlight, tooMany, forbidden, fallback]) {
      expect(msg.toLowerCase()).toContain('switch');
      expect(msg.toLowerCase()).not.toContain('relay');
    }
  });
});
