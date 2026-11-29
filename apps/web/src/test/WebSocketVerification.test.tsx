import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { WebSocketProvider } from '../context/WebSocketContext';
import { useWebSocketStream } from '../hooks/useWebSocketStream';

const authState = vi.hoisted(() => ({
  isAuthenticated: true,
  logout: vi.fn(),
}));

const deviceState = vi.hoisted(() => ({
  activeDeviceId: 'e83dc1941aa4',
  hasApprovedDevice: true,
}));

const supabaseMocks = vi.hoisted(() => ({
  accessToken: 'jwt-token-initial',
  getSession: vi.fn(),
  refreshSession: vi.fn(),
  onAuthStateChange: vi.fn(),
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
      getSession: supabaseMocks.getSession,
      refreshSession: supabaseMocks.refreshSession,
      onAuthStateChange: supabaseMocks.onAuthStateChange,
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

  public send(data: string): void {
    this.sentMessages.push(data);
  }

  public close(code = 1000, reason = ''): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason });
  }

  public simulateOpen(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.({});
  }

  public simulateMessage(payload: object): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  public simulateClose(code: number, reason = ''): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason });
  }
}

function StreamProbe() {
  const stream = useWebSocketStream(deviceState.activeDeviceId);
  return (
    <div>
      <span data-testid="status">{stream.connectionStatus}</span>
      <span data-testid="device">{stream.reading?.deviceId ?? 'none'}</span>
      <span data-testid="seq">{stream.reading?.seq ?? 'none'}</span>
      <span data-testid="voltage">{stream.reading?.vRms ?? 'none'}</span>
      <span data-testid="relay">{stream.relayState ?? 'none'}</span>
      <span data-testid="online">{String(stream.isDeviceOnline)}</span>
      <span data-testid="stale">{String(stream.isStale)}</span>
      <span data-testid="ago">{String(stream.lastUpdatedSecondsAgo)}</span>
    </div>
  );
}

function makeTelemetryPayload(deviceId: string, seq: number, vRms = 230.0) {
  return {
    type: 'telemetry',
    deviceId,
    serverTime: new Date().toISOString(),
    telemetry: {
      deviceId,
      timestamp: new Date().toISOString(),
      seq,
      vRms,
      iRms: 1.5,
      frequencyHz: 50.0,
      activePowerW: 345.0,
      apparentPowerVa: 345.0,
      reactivePowerVar: 0,
      powerFactor: 1.0,
      activeEnergyKwh: 1.0,
      reactiveEnergyKvarh: 0.0,
      relayState: 'ON',
      gridStatus: 'NORMAL',
    },
  };
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('Item 1 Verification: WebSocketContext + VoltFlowWsClient + useWebSocketStream', () => {
  const originalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-27T10:00:00.000Z'));
    FakeWebSocket.instances = [];
    (globalThis as any).WebSocket = FakeWebSocket;

    authState.isAuthenticated = true;
    authState.logout = vi.fn();
    deviceState.activeDeviceId = 'e83dc1941aa4';
    deviceState.hasApprovedDevice = true;

    supabaseMocks.accessToken = 'jwt-token-initial';
    supabaseMocks.getSession.mockImplementation(async () => ({
      data: { session: { access_token: supabaseMocks.accessToken } },
    }));
    supabaseMocks.refreshSession.mockResolvedValue({
      data: { session: { access_token: 'jwt-token-refreshed' } },
      error: null,
    });
    supabaseMocks.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
    (globalThis as any).WebSocket = originalWebSocket;
  });

  it('switches devices while connected: ignores previous device frames and updates subscription', async () => {
    const { rerender } = render(
      <WebSocketProvider>
        <StreamProbe />
      </WebSocketProvider>
    );

    await flushMicrotasks();
    expect(FakeWebSocket.instances).toHaveLength(1);
    const ws = FakeWebSocket.instances[0];

    act(() => {
      ws.simulateOpen();
      ws.simulateMessage({ type: 'auth_ack', userId: 'u-1' });
    });

    expect(ws.sentMessages.map((m) => JSON.parse(m))).toContainEqual({
      type: 'subscribe',
      deviceId: 'e83dc1941aa4',
    });

    act(() => {
      ws.simulateMessage(makeTelemetryPayload('e83dc1941aa4', 1, 229.4));
    });
    expect(screen.getByTestId('device')).toHaveTextContent('e83dc1941aa4');
    expect(screen.getByTestId('voltage')).toHaveTextContent('229.4');

    // Switch device while socket remains open
    deviceState.activeDeviceId = 'aabbccddeeff';
    rerender(
      <WebSocketProvider>
        <StreamProbe />
      </WebSocketProvider>
    );

    const sent = ws.sentMessages.map((m) => JSON.parse(m));
    expect(sent).toContainEqual({ type: 'unsubscribe', deviceId: 'e83dc1941aa4' });
    expect(sent).toContainEqual({ type: 'subscribe', deviceId: 'aabbccddeeff' });
    expect(screen.getByTestId('device')).toHaveTextContent('none');

    // Stale frame for previous device must be ignored
    act(() => {
      ws.simulateMessage(makeTelemetryPayload('e83dc1941aa4', 2, 231.0));
    });
    expect(screen.getByTestId('device')).toHaveTextContent('none');

    // Frame for new device must be accepted
    act(() => {
      ws.simulateMessage(makeTelemetryPayload('aabbccddeeff', 10, 227.8));
    });
    expect(screen.getByTestId('device')).toHaveTextContent('aabbccddeeff');
    expect(screen.getByTestId('voltage')).toHaveTextContent('227.8');
    expect(screen.getByTestId('seq')).toHaveTextContent('10');
  });

  it('delivers all 1 Hz frames with 0.8s to 1.3s jitter without dropping any or marking stale', async () => {
    render(
      <WebSocketProvider>
        <StreamProbe />
      </WebSocketProvider>
    );
    await flushMicrotasks();

    const ws = FakeWebSocket.instances[0];
    act(() => {
      ws.simulateOpen();
      ws.simulateMessage({ type: 'auth_ack', userId: 'u-1' });
    });

    const jitterIntervalsMs = [800, 1300, 820, 1250, 850, 1100];
    let seq = 1;

    act(() => {
      ws.simulateMessage(makeTelemetryPayload('e83dc1941aa4', seq, 230.1));
    });
    expect(screen.getByTestId('seq')).toHaveTextContent('1');

    for (const dt of jitterIntervalsMs) {
      seq++;
      act(() => {
        vi.advanceTimersByTime(dt);
        ws.simulateMessage(makeTelemetryPayload('e83dc1941aa4', seq, 230.0 + seq * 0.1));
      });
      expect(screen.getByTestId('seq')).toHaveTextContent(String(seq));
      expect(screen.getByTestId('status')).toHaveTextContent('LIVE');
      expect(screen.getByTestId('stale')).toHaveTextContent('false');
    }
  });

  it('keeps stream LIVE and non-stale for frames arriving every 2 seconds', async () => {
    render(
      <WebSocketProvider>
        <StreamProbe />
      </WebSocketProvider>
    );
    await flushMicrotasks();

    const ws = FakeWebSocket.instances[0];
    act(() => {
      ws.simulateOpen();
      ws.simulateMessage({ type: 'auth_ack', userId: 'u-1' });
    });

    for (let seq = 1; seq <= 5; seq++) {
      act(() => {
        ws.simulateMessage(makeTelemetryPayload('e83dc1941aa4', seq, 230 + seq));
      });
      expect(screen.getByTestId('seq')).toHaveTextContent(String(seq));
      expect(screen.getByTestId('status')).toHaveTextContent('LIVE');
      expect(screen.getByTestId('stale')).toHaveTextContent('false');
      act(() => {
        vi.advanceTimersByTime(2000);
      });
    }
  });

  it('survives a 7-second telemetry gap without flipping to NO_DATA or stale, then resumes cleanly', async () => {
    render(
      <WebSocketProvider>
        <StreamProbe />
      </WebSocketProvider>
    );
    await flushMicrotasks();

    const ws = FakeWebSocket.instances[0];
    act(() => {
      ws.simulateOpen();
      ws.simulateMessage({ type: 'auth_ack', userId: 'u-1' });
      ws.simulateMessage(makeTelemetryPayload('e83dc1941aa4', 1, 229.0));
    });
    expect(screen.getByTestId('status')).toHaveTextContent('LIVE');

    // 7-second gap: must NOT mark NO_DATA or isStale
    act(() => {
      vi.advanceTimersByTime(7000);
    });
    expect(screen.getByTestId('status')).toHaveTextContent('LIVE');
    expect(screen.getByTestId('stale')).toHaveTextContent('false');

    // Resume telemetry
    act(() => {
      ws.simulateMessage(makeTelemetryPayload('e83dc1941aa4', 2, 231.5));
    });
    expect(screen.getByTestId('seq')).toHaveTextContent('2');
    expect(screen.getByTestId('status')).toHaveTextContent('LIVE');
    expect(screen.getByTestId('stale')).toHaveTextContent('false');
  });

  it('recovers immediately to LIVE and non-stale after a backgrounded tab (>12s hidden) when telemetry resumes', async () => {
    render(
      <WebSocketProvider>
        <StreamProbe />
      </WebSocketProvider>
    );
    await flushMicrotasks();

    const ws = FakeWebSocket.instances[0];
    act(() => {
      ws.simulateOpen();
      ws.simulateMessage({ type: 'auth_ack', userId: 'u-1' });
      ws.simulateMessage(makeTelemetryPayload('e83dc1941aa4', 1, 230.0));
    });

    // Simulate browser tab backgrounded for 15 seconds (exceeds 12s stale window)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => {
      vi.advanceTimersByTime(15000);
    });
    expect(screen.getByTestId('status')).toHaveTextContent('NO_DATA');
    expect(screen.getByTestId('stale')).toHaveTextContent('true');

    // Foreground tab and receive fresh frame
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => {
      ws.simulateMessage(makeTelemetryPayload('e83dc1941aa4', 2, 230.8));
    });
    expect(screen.getByTestId('status')).toHaveTextContent('LIVE');
    expect(screen.getByTestId('stale')).toHaveTextContent('false');
    expect(screen.getByTestId('ago')).toHaveTextContent('0');
  });

  it('handles reconnects for close codes 1011, 4401 (refresh once then sign out), and 4429 (>=30s backoff)', async () => {
    render(
      <WebSocketProvider>
        <StreamProbe />
      </WebSocketProvider>
    );
    await flushMicrotasks();
    expect(FakeWebSocket.instances).toHaveLength(1);

    // 1. Close code 1011 -> RECONNECTING, no refreshSession, no logout, reconnects after backoff
    const ws1 = FakeWebSocket.instances[0];
    act(() => {
      ws1.simulateOpen();
      ws1.simulateClose(1011, 'Auth unavailable');
    });
    expect(screen.getByTestId('status')).toHaveTextContent('RECONNECTING');
    expect(supabaseMocks.refreshSession).not.toHaveBeenCalled();
    expect(authState.logout).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(2500);
    });
    await flushMicrotasks();
    expect(FakeWebSocket.instances).toHaveLength(2);

    // 2. Close code 4429 -> RECONNECTING for at least 30s
    const ws2 = FakeWebSocket.instances[1];
    act(() => {
      ws2.simulateOpen();
      ws2.simulateClose(4429, 'Too many requests');
    });
    expect(screen.getByTestId('status')).toHaveTextContent('RECONNECTING');
    act(() => {
      vi.advanceTimersByTime(29000);
    });
    await flushMicrotasks();
    expect(FakeWebSocket.instances).toHaveLength(2);

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    await flushMicrotasks();
    expect(FakeWebSocket.instances).toHaveLength(3);

    // 3. Close code 4401 -> refreshes once and reconnects, second 4401 calls logout
    const ws3 = FakeWebSocket.instances[2];
    act(() => {
      ws3.simulateOpen();
      ws3.simulateClose(4401, 'Expired');
    });
    await flushMicrotasks();
    expect(supabaseMocks.refreshSession).toHaveBeenCalledTimes(1);
    expect(FakeWebSocket.instances).toHaveLength(4);
    expect(authState.logout).not.toHaveBeenCalled();

    const ws4 = FakeWebSocket.instances[3];
    act(() => {
      ws4.simulateOpen();
      ws4.simulateClose(4401, 'Still unauthorized');
    });
    await flushMicrotasks();
    expect(authState.logout).toHaveBeenCalledTimes(1);
  });

  it('React StrictMode double mount does not leak an extra WebSocket after dispose during async getToken()', async () => {
    render(
      <React.StrictMode>
        <WebSocketProvider>
          <StreamProbe />
        </WebSocketProvider>
      </React.StrictMode>
    );

    await flushMicrotasks();

    // Only ONE active WebSocket should exist; the disposed first mount must NOT open a zombie socket
    expect(FakeWebSocket.instances).toHaveLength(1);
    const activeWs = FakeWebSocket.instances[0];
    act(() => {
      activeWs.simulateOpen();
      activeWs.simulateMessage({ type: 'auth_ack', userId: 'u-1' });
      activeWs.simulateMessage(makeTelemetryPayload('e83dc1941aa4', 42, 232.1));
    });
    expect(screen.getByTestId('seq')).toHaveTextContent('42');
    expect(screen.getByTestId('status')).toHaveTextContent('LIVE');
  });
});
