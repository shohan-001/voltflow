import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { VoltFlowWsClient } from '../wsClient';

// Mock WebSocket implementation
class MockWebSocket {
  public static instances: MockWebSocket[] = [];
  public url: string;
  public readyState: number = 0; // 0: CONNECTING, 1: OPEN, 2: CLOSING, 3: CLOSED
  public sentMessages: string[] = [];

  public onopen: ((ev: any) => void) | null = null;
  public onmessage: ((ev: any) => void) | null = null;
  public onclose: ((ev: any) => void) | null = null;
  public onerror: ((ev: any) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  public send(data: string) {
    this.sentMessages.push(data);
  }

  public close(code = 1000, reason = '') {
    this.readyState = 3;
    this.onclose?.({ code, reason } as any);
  }

  // Test helpers to simulate server actions
  public simulateOpen() {
    this.readyState = 1;
    this.onopen?.({} as any);
  }

  public simulateMessage(data: object) {
    this.onmessage?.({ data: JSON.stringify(data) } as any);
  }

  public simulateClose(code: number, reason = '') {
    this.readyState = 3;
    this.onclose?.({ code, reason } as any);
  }
}

describe('VoltFlowWsClient', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('connects to URL without token in query string and sends auth frame on open', async () => {
    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'mock-jwt-token-123',
      WebSocketClass: MockWebSocket as any,
    });

    await client.connect();

    expect(MockWebSocket.instances.length).toBe(1);
    const ws = MockWebSocket.instances[0];

    // Verify token is NOT in URL
    expect(ws.url).toBe('ws://localhost:4000/api/v1/ws');
    expect(ws.url).not.toContain('mock-jwt-token-123');

    // Simulate connection open
    ws.simulateOpen();

    // Verify first frame is { type: "auth", token: "..." }
    expect(ws.sentMessages.length).toBe(1);
    const firstFrame = JSON.parse(ws.sentMessages[0]);
    expect(firstFrame).toEqual({ type: 'auth', token: 'mock-jwt-token-123' });

    client.disconnect();
  });

  it('subscribes only after auth_ack', async () => {
    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'token',
      WebSocketClass: MockWebSocket as any,
    });

    // Subscribe called before connection is even open
    client.subscribe('aabbccddeeff');
    await client.connect();

    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();

    // Only auth frame sent so far
    expect(ws.sentMessages.length).toBe(1);
    expect(JSON.parse(ws.sentMessages[0]).type).toBe('auth');

    // Simulate server auth_ack
    ws.simulateMessage({ type: 'auth_ack', userId: 'user-1' });

    // Subscription frame sent now!
    expect(ws.sentMessages.length).toBe(2);
    const subFrame = JSON.parse(ws.sentMessages[1]);
    expect(subFrame).toEqual({ type: 'subscribe', deviceId: 'aabbccddeeff' });

    client.disconnect();
  });

  it('handles device switch: unsubscribes from old device and subscribes to new device', async () => {
    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'token',
      WebSocketClass: MockWebSocket as any,
    });

    await client.connect();
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();
    ws.simulateMessage({ type: 'auth_ack', userId: 'user-1' });

    client.subscribe('device-1');
    expect(JSON.parse(ws.sentMessages[ws.sentMessages.length - 1])).toEqual({
      type: 'subscribe',
      deviceId: 'device-1',
    });

    // Switch to device-2
    client.subscribe('device-2');
    const sent = ws.sentMessages.map((m) => JSON.parse(m));
    expect(sent).toContainEqual({ type: 'unsubscribe', deviceId: 'device-1' });
    expect(sent).toContainEqual({ type: 'subscribe', deviceId: 'device-2' });

    client.disconnect();
  });

  it('sends new auth frame on SAME socket when token refreshes', async () => {
    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'initial-token',
      WebSocketClass: MockWebSocket as any,
    });

    await client.connect();
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();
    ws.simulateMessage({ type: 'auth_ack', userId: 'user-1' });

    // Token refreshed by Supabase
    client.updateToken('fresh-token-456');

    // Verify auth frame was sent over the same socket
    const lastFrame = JSON.parse(ws.sentMessages[ws.sentMessages.length - 1]);
    expect(lastFrame).toEqual({ type: 'auth', token: 'fresh-token-456' });

    // Socket was NOT closed or replaced
    expect(MockWebSocket.instances.length).toBe(1);

    client.disconnect();
  });

  it('on 4401: tries one token refresh and reconnects, then signs out on second 4401', async () => {
    const onAuthError = vi.fn().mockResolvedValue('refreshed-token');
    const onSignOut = vi.fn();

    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'token',
      onAuthError,
      onSignOut,
      WebSocketClass: MockWebSocket as any,
    });

    await client.connect();
    const ws1 = MockWebSocket.instances[0];
    ws1.simulateOpen();

    // Server closes with 4401 (Unauthorized)
    ws1.simulateClose(4401, 'Unauthorized');

    // Wait for async auth refresh & reconnect
    await vi.waitFor(() => {
      expect(onAuthError).toHaveBeenCalledTimes(1);
      expect(MockWebSocket.instances.length).toBe(2);
    });

    const ws2 = MockWebSocket.instances[1];
    ws2.simulateOpen();

    // Second 4401 closes again
    ws2.simulateClose(4401, 'Unauthorized');

    await vi.waitFor(() => {
      expect(onSignOut).toHaveBeenCalledTimes(1);
    });
    expect(MockWebSocket.instances.length).toBe(2);

    client.disconnect();
  });

  it('on 4429: enforces at least 30s backoff delay before reconnecting', async () => {
    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'token',
      WebSocketClass: MockWebSocket as any,
    });

    await client.connect();
    const ws1 = MockWebSocket.instances[0];
    ws1.simulateOpen();

    // Close with 4429 (Too Many Requests)
    ws1.simulateClose(4429, 'Rate Limited');

    // Advance 25 seconds -> should NOT have reconnected yet
    await vi.advanceTimersByTimeAsync(25000);
    expect(MockWebSocket.instances.length).toBe(1);

    // Advance remaining 5+ seconds -> reconnects
    await vi.advanceTimersByTimeAsync(6000);
    expect(MockWebSocket.instances.length).toBe(2);

    client.disconnect();
  });

  it('handles FORBIDDEN error for device by dropping device and triggering onAccessRevoked', async () => {
    const onAccessRevoked = vi.fn();
    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'token',
      onAccessRevoked,
      WebSocketClass: MockWebSocket as any,
    });

    await client.connect();
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();
    ws.simulateMessage({ type: 'auth_ack', userId: 'user-1' });

    client.subscribe('device-forbidden');
    ws.simulateMessage({
      type: 'error',
      code: 'FORBIDDEN',
      deviceId: 'device-forbidden',
      message: 'Access denied',
    });

    expect(onAccessRevoked).toHaveBeenCalledWith('device-forbidden');

    client.disconnect();
  });

  it('handles alert frame and invokes onAlert callback with normalized event', async () => {
    const onAlert = vi.fn();
    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'token',
      onAlert,
      WebSocketClass: MockWebSocket as any,
    });

    await client.connect();
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();
    ws.simulateMessage({ type: 'auth_ack', userId: 'user-1' });

    client.subscribe('e83dc1941aa4');
    const mockAlertEvent = {
      id: 'alert-uuid-1',
      deviceId: 'e83dc1941aa4',
      kind: 'voltage_sag',
      severity: 'critical',
      startedAt: '2026-11-16T00:00:00.000Z',
      endedAt: null,
      peakValue: 198.5,
      threshold: 207.0,
      message: 'Voltage sag detected: 198.50 V dropped below 207.00 V statutory limit',
      acknowledgedBy: null,
      acknowledgedAt: null,
    };

    ws.simulateMessage({
      type: 'alert',
      deviceId: 'e83dc1941aa4',
      event: mockAlertEvent,
      serverTime: '2026-11-16T00:00:03.000Z',
    });

    expect(onAlert).toHaveBeenCalledTimes(1);
    expect(onAlert).toHaveBeenCalledWith('e83dc1941aa4', mockAlertEvent, '2026-11-16T00:00:03.000Z');

    client.disconnect();
  });

  it('on 1011 (Service Unavailable): reconnects with backoff, does NOT refresh token or sign out', async () => {
    const onAuthError = vi.fn().mockResolvedValue('refreshed-token');
    const onSignOut = vi.fn();
    const onStatusChange = vi.fn();

    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'token',
      onAuthError,
      onSignOut,
      onStatusChange,
      WebSocketClass: MockWebSocket as any,
    });

    await client.connect();
    const ws1 = MockWebSocket.instances[0];
    ws1.simulateOpen();

    // Server closes with 1011 (Internal/Auth Service Error)
    ws1.simulateClose(1011, 'Authentication service unavailable');

    expect(client.status).toBe('RECONNECTING');
    expect(onAuthError).not.toHaveBeenCalled();
    expect(onSignOut).not.toHaveBeenCalled();

    client.disconnect();
  });

  it('on error frame with code AUTH_UNAVAILABLE: marks status RECONNECTING without refreshing or signing out', async () => {
    const onAuthError = vi.fn().mockResolvedValue('refreshed-token');
    const onSignOut = vi.fn();
    const onError = vi.fn();

    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'token',
      onAuthError,
      onSignOut,
      onError,
      WebSocketClass: MockWebSocket as any,
    });

    await client.connect();
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();

    ws.simulateMessage({
      type: 'error',
      code: 'AUTH_UNAVAILABLE',
      message: 'Authentication service temporarily unavailable',
    });

    expect(client.status).toBe('RECONNECTING');
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'AUTH_UNAVAILABLE' })
    );
    expect(onAuthError).not.toHaveBeenCalled();
    expect(onSignOut).not.toHaveBeenCalled();

    client.disconnect();
  });

  it('handles device_status with either isOnline or online field and recovers on telemetry', async () => {
    const onDeviceStatus = vi.fn();
    const client = new VoltFlowWsClient({
      url: 'ws://localhost:4000/api/v1/ws',
      getToken: () => 'token',
      onDeviceStatus,
      WebSocketClass: MockWebSocket as any,
    });

    await client.connect();
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();
    ws.simulateMessage({ type: 'auth_ack', userId: 'user-1' });
    client.subscribe('e83dc1941aa4');

    // Legacy server shape using `online: true` must not falsely flip offline
    ws.simulateMessage({
      type: 'device_status',
      deviceId: 'e83dc1941aa4',
      online: true,
      serverTime: '2026-11-27T09:10:00.000Z',
    });
    expect(client.isDeviceOnline('e83dc1941aa4')).toBe(true);
    expect(onDeviceStatus).toHaveBeenLastCalledWith('e83dc1941aa4', true, '2026-11-27T09:10:00.000Z', {
      lastSeenAt: null,
      lastTelemetryAt: null,
    });

    // Spec shape `isOnline: false` marks offline
    ws.simulateMessage({
      type: 'device_status',
      deviceId: 'e83dc1941aa4',
      isOnline: false,
      timestamp: '2026-11-27T09:10:05.000Z',
    });
    expect(client.isDeviceOnline('e83dc1941aa4')).toBe(false);
    expect(client.status).toBe('DEVICE_OFFLINE');

    // Spec shape `isOnline: true` recovers, and telemetry also restores online
    ws.simulateMessage({
      type: 'telemetry',
      deviceId: 'e83dc1941aa4',
      serverTime: '2026-11-27T09:10:07.000Z',
      telemetry: { vRms: 230, iRms: 0.03, activePowerW: 0.7, relayState: 'OFF' },
    });
    expect(client.isDeviceOnline('e83dc1941aa4')).toBe(true);
    expect(client.status).toBe('LIVE');
    expect(onDeviceStatus).toHaveBeenLastCalledWith('e83dc1941aa4', true, '2026-11-27T09:10:07.000Z');

    client.disconnect();
  });
});
