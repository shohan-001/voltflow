import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { WsDeviceStatusFrameSchema, WsRelayStateFrameSchema } from '@smartmeter/shared';
import { WebSocketProvider, useWebSocket } from '../context/WebSocketContext';

const authState = vi.hoisted(() => ({
  isAuthenticated: true,
  logout: vi.fn(),
}));

const deviceState = vi.hoisted(() => ({
  activeDeviceId: 'e83dc1941aa4',
  hasApprovedDevice: true,
}));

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

class FakeWebSocket {
  public static instances: FakeWebSocket[] = [];
  public static readonly CONNECTING = 0;
  public static readonly OPEN = 1;
  public static readonly CLOSING = 2;
  public static readonly CLOSED = 3;

  public url: string;
  public readyState = FakeWebSocket.CONNECTING;
  public sentMessages: string[] = [];
  public onopen: ((ev: any) => void) | null = null;
  public onmessage: ((ev: any) => void) | null = null;
  public onclose: ((ev: any) => void) | null = null;
  public onerror: ((ev: any) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
  public send(d: string) {
    this.sentMessages.push(d);
  }
  public close(code = 1000, reason = '') {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason });
  }
  public simulateOpen() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.({});
  }
  public simulateMessage(payload: object) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

function StatusProbe() {
  const ws = useWebSocket();
  return (
    <div>
      <span data-testid="ws-status">{ws.connectionStatus}</span>
      <span data-testid="online">{String(ws.isDeviceOnline)}</span>
      <span data-testid="relay">{ws.relayState ?? 'none'}</span>
    </div>
  );
}

describe('Item 2 Verification: Web device_status alignment & state transitions', () => {
  const originalWs = globalThis.WebSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
    (globalThis as any).WebSocket = FakeWebSocket;
    deviceState.activeDeviceId = 'e83dc1941aa4';
    deviceState.hasApprovedDevice = true;
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
    (globalThis as any).WebSocket = originalWs;
  });

  it('handles offline->online via status (isOnline/online), via telemetry alone, stale timeout, and 3s flapping', async () => {
    render(
      <WebSocketProvider>
        <StatusProbe />
      </WebSocketProvider>
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const ws = FakeWebSocket.instances[0];
    act(() => {
      ws.simulateOpen();
      ws.simulateMessage({ type: 'auth_ack', userId: 'u-1' });
    });

    // 1. Offline via canonical schema frame (isOnline: false)
    const offlineFrame = WsDeviceStatusFrameSchema.parse({
      type: 'device_status',
      deviceId: 'e83dc1941aa4',
      isOnline: false,
      timestamp: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    });
    const relayFrame = WsRelayStateFrameSchema.parse({
      type: 'relay_state',
      deviceId: 'e83dc1941aa4',
      relayState: 'OFF',
      timestamp: new Date().toISOString(),
    });
    act(() => {
      ws.simulateMessage(offlineFrame);
      ws.simulateMessage(relayFrame);
    });
    expect(screen.getByTestId('online')).toHaveTextContent('false');
    expect(screen.getByTestId('ws-status')).toHaveTextContent('DEVICE_OFFLINE');
    expect(screen.getByTestId('relay')).toHaveTextContent('OFF');

    // 2. Recover via legacy `online: true` frame (must NOT stay stuck offline!)
    act(() => {
      ws.simulateMessage({
        type: 'device_status',
        deviceId: 'e83dc1941aa4',
        online: true,
        serverTime: new Date().toISOString(),
      });
    });
    expect(screen.getByTestId('online')).toHaveTextContent('true');

    // 3. Offline again, then recover via telemetry frame alone
    act(() => {
      ws.simulateMessage({
        type: 'device_status',
        deviceId: 'e83dc1941aa4',
        isOnline: false,
        timestamp: new Date().toISOString(),
      });
    });
    expect(screen.getByTestId('online')).toHaveTextContent('false');

    act(() => {
      ws.simulateMessage({
        type: 'telemetry',
        deviceId: 'e83dc1941aa4',
        serverTime: new Date().toISOString(),
        telemetry: {
          deviceId: 'e83dc1941aa4',
          timestamp: new Date().toISOString(),
          seq: 5,
          vRms: 230.0,
          iRms: 1.2,
          frequencyHz: 50.0,
          activePowerW: 276.0,
          apparentPowerVa: 276.0,
          reactivePowerVar: 0,
          powerFactor: 1.0,
          activeEnergyKwh: 1.0,
          reactiveEnergyKvarh: 0,
          relayState: 'OFF',
          gridStatus: 'NORMAL',
        },
      });
    });
    expect(screen.getByTestId('online')).toHaveTextContent('true');
    expect(screen.getByTestId('ws-status')).toHaveTextContent('LIVE');
    expect(screen.getByTestId('relay')).toHaveTextContent('OFF');

    // 4. Stale timeout after >12s without telemetry -> NO_DATA
    act(() => {
      vi.advanceTimersByTime(13000);
    });
    expect(screen.getByTestId('ws-status')).toHaveTextContent('NO_DATA');

    // 5. Flapping every 3s
    for (const nextOnline of [false, true, false, true]) {
      act(() => {
        vi.advanceTimersByTime(3000);
        ws.simulateMessage({
          type: 'device_status',
          deviceId: 'e83dc1941aa4',
          isOnline: nextOnline,
          timestamp: new Date().toISOString(),
        });
      });
      expect(screen.getByTestId('online')).toHaveTextContent(String(nextOnline));
    }
  });
});
