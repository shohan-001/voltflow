import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { WebSocketProvider, useWebSocket } from '../context/WebSocketContext';

const authState = vi.hoisted(() => ({
  isAuthenticated: true,
  logout: vi.fn(),
}));

const deviceState = vi.hoisted(() => ({
  activeDeviceId: '',
  hasApprovedDevice: false,
}));

const clientInstances = vi.hoisted(() => [] as Array<{
  options: any;
  connect: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  unsubscribe: ReturnType<typeof vi.fn>;
  updateToken: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
  getRollingBuffer: ReturnType<typeof vi.fn>;
}>);

vi.mock('../context/AuthContext', () => ({
  useAuth: () => authState,
}));

vi.mock('../context/DeviceContext', () => ({
  useDevice: () => deviceState,
}));

vi.mock('../lib/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/config')>();
  return {
    ...actual,
    IS_MOCK_MODE: false,
    WS_BASE_URL: 'wss://api.test/api/v1/ws',
  };
});

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok-1' } } })),
      refreshSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

vi.mock('../lib/wsClient', () => ({
  VoltFlowWsClient: class MockVoltFlowWsClient {
    options: any;
    connect = vi.fn();
    subscribe = vi.fn();
    unsubscribe = vi.fn();
    updateToken = vi.fn();
    disconnect = vi.fn();
    dispose = vi.fn();
    getRollingBuffer = vi.fn(() => []);
    constructor(options: any) {
      this.options = options;
      clientInstances.push(this);
    }
  },
}));

function Probe() {
  const { reading, relayState, isDeviceOnline } = useWebSocket();
  return (
    <div>
      <span data-testid="device">{reading?.deviceId ?? 'none'}</span>
      <span data-testid="voltage">{reading?.vRms ?? 'none'}</span>
      <span data-testid="relay">{relayState ?? 'none'}</span>
      <span data-testid="online">{String(isDeviceOnline)}</span>
    </div>
  );
}

describe('WebSocketContext device selection lifecycle', () => {
  beforeEach(() => {
    clientInstances.length = 0;
    authState.isAuthenticated = true;
    deviceState.activeDeviceId = '';
    deviceState.hasApprovedDevice = false;
  });

  afterEach(cleanup);

  it('accepts telemetry and relay updates when activeDeviceId resolves asynchronously after login', () => {
    const { rerender } = render(
      <WebSocketProvider>
        <Probe />
      </WebSocketProvider>
    );

    expect(clientInstances).toHaveLength(1);
    const client = clientInstances[0];
    expect(screen.getByTestId('voltage')).toHaveTextContent('none');

    // DeviceContext finishes fetching approved devices after WebSocketProvider already mounted
    deviceState.activeDeviceId = 'e83dc1941aa4';
    deviceState.hasApprovedDevice = true;
    rerender(
      <WebSocketProvider>
        <Probe />
      </WebSocketProvider>
    );

    expect(client.subscribe).toHaveBeenCalledWith('e83dc1941aa4');

    act(() => {
      client.options.onTelemetry(
        'e83dc1941aa4',
        {
          deviceId: 'e83dc1941aa4',
          timestamp: new Date().toISOString(),
          seq: 1,
          vRms: 219.6,
          iRms: 0.035,
          frequencyHz: 50.0,
          activePowerW: 0.7,
          apparentPowerVa: 7.7,
          reactivePowerVar: 7.7,
          powerFactor: 0.09,
          activeEnergyKwh: 0.0002,
          reactiveEnergyKvarh: 0.0027,
          relayState: 'OFF',
          gridStatus: 'NORMAL',
        },
        new Date().toISOString()
      );
      client.options.onRelayState('e83dc1941aa4', 'ON', new Date().toISOString());
    });

    expect(screen.getByTestId('device')).toHaveTextContent('e83dc1941aa4');
    expect(screen.getByTestId('voltage')).toHaveTextContent('219.6');
    expect(screen.getByTestId('relay')).toHaveTextContent('ON');

    // Switch to another device: old device telemetry must be ignored, new device accepted
    deviceState.activeDeviceId = 'aabbccddeeff';
    rerender(
      <WebSocketProvider>
        <Probe />
      </WebSocketProvider>
    );

    act(() => {
      client.options.onTelemetry(
        'e83dc1941aa4',
        {
          deviceId: 'e83dc1941aa4',
          timestamp: new Date().toISOString(),
          seq: 2,
          vRms: 230.0,
          iRms: 1.0,
          frequencyHz: 50.0,
          activePowerW: 230,
          apparentPowerVa: 230,
          reactivePowerVar: 0,
          powerFactor: 1,
          activeEnergyKwh: 1,
          reactiveEnergyKvarh: 0,
          relayState: 'ON',
          gridStatus: 'NORMAL',
        },
        new Date().toISOString()
      );
    });
    expect(screen.getByTestId('device')).toHaveTextContent('none');

    act(() => {
      client.options.onTelemetry(
        'aabbccddeeff',
        {
          deviceId: 'aabbccddeeff',
          timestamp: new Date().toISOString(),
          seq: 3,
          vRms: 228.5,
          iRms: 2.0,
          frequencyHz: 50.01,
          activePowerW: 457,
          apparentPowerVa: 457,
          reactivePowerVar: 0,
          powerFactor: 1,
          activeEnergyKwh: 2,
          reactiveEnergyKvarh: 0,
          relayState: 'ON',
          gridStatus: 'NORMAL',
        },
        new Date().toISOString()
      );
    });
    expect(screen.getByTestId('device')).toHaveTextContent('aabbccddeeff');
    expect(screen.getByTestId('voltage')).toHaveTextContent('228.5');
  });

  it('clears DEVICE_OFFLINE state when telemetry resumes after offline status', () => {
    deviceState.activeDeviceId = 'e83dc1941aa4';
    deviceState.hasApprovedDevice = true;

    render(
      <WebSocketProvider>
        <Probe />
      </WebSocketProvider>
    );

    const client = clientInstances[0];
    act(() => {
      client.options.onDeviceStatus('e83dc1941aa4', false, new Date().toISOString());
    });
    expect(screen.getByTestId('online')).toHaveTextContent('false');

    act(() => {
      client.options.onTelemetry(
        'e83dc1941aa4',
        {
          deviceId: 'e83dc1941aa4',
          timestamp: new Date().toISOString(),
          seq: 10,
          vRms: 229.1,
          iRms: 0.03,
          frequencyHz: 50.0,
          activePowerW: 0.7,
          apparentPowerVa: 7.0,
          reactivePowerVar: 7.0,
          powerFactor: 0.1,
          activeEnergyKwh: 0.001,
          reactiveEnergyKvarh: 0.002,
          relayState: 'OFF',
          gridStatus: 'NORMAL',
        },
        new Date().toISOString()
      );
    });
    expect(screen.getByTestId('online')).toHaveTextContent('true');
  });
});
