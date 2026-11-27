import {
  AlertEventItem,
  MeterTelemetry,
  RelayState,
  WsDeviceStatusFrameSchema,
  WsRelayStateFrameSchema,
} from '@smartmeter/shared';

export type WsConnectionStatus =
  | 'LIVE'
  | 'CONNECTING'
  | 'RECONNECTING'
  | 'DEVICE_OFFLINE'
  | 'NO_DATA'
  | 'DISCONNECTED';

export interface RollingTelemetryPoint {
  timestamp: number; // Unix seconds
  vRms: number;
  iRms: number;
  activePowerW: number;
  reactivePowerVar: number;
  apparentPowerVa: number;
  powerFactor: number;
  frequencyHz: number;
}

export interface DeviceStatusMeta {
  lastSeenAt?: string | null;
  lastTelemetryAt?: string | null;
}

export interface WsClientOptions {
  url: string;
  getToken: () => Promise<string | null> | string | null;
  onTelemetry?: (deviceId: string, telemetry: MeterTelemetry, serverTime: string) => void;
  onDeviceStatus?: (deviceId: string, isOnline: boolean, timestamp: string, meta?: DeviceStatusMeta) => void;
  onRelayState?: (deviceId: string, relayState: RelayState, timestamp: string) => void;
  onAlert?: (deviceId: string, alert: AlertEventItem, serverTime: string) => void;
  onStatusChange?: (status: WsConnectionStatus) => void;
  onError?: (err: { code: string; deviceId?: string; message?: string }) => void;
  onAccessRevoked?: (deviceId: string) => void;
  onAuthError?: () => Promise<string | null>; // Returns fresh token on 4401
  onSignOut?: () => void;
  WebSocketClass?: typeof WebSocket;
}

export class VoltFlowWsClient {
  private ws: WebSocket | null = null;
  private options: WsClientOptions;
  private WebSocketImpl: typeof WebSocket;

  private isDisposed = false;
  private isAuthenticated = false;
  private currentSubscribedDevice: string | null = null;
  private pendingSubscribedDevice: string | null = null;

  // Reconnection & Backoff state
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private stableConnectionTimer: ReturnType<typeof setTimeout> | null = null;
  private isRefreshingToken = false;
  private auth4401RetryCount = 0;

  // Keepalive ping timer
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  // Telemetry buffer & staleness detection
  private rollingBuffers = new Map<string, RollingTelemetryPoint[]>();
  private lastTelemetryReceivedAt = new Map<string, number>(); // ms timestamp
  private deviceOnlineStatus = new Map<string, boolean>();
  private stalenessCheckerTimer: ReturnType<typeof setInterval> | null = null;

  // Throttling for UI updates (at most once per second per device)
  private lastUiNotifyTime = new Map<string, number>();

  private connectionStatus: WsConnectionStatus = 'DISCONNECTED';

  constructor(options: WsClientOptions) {
    this.options = options;
    this.WebSocketImpl = options.WebSocketClass || (typeof WebSocket !== 'undefined' ? WebSocket : (null as any));
  }

  public get status(): WsConnectionStatus {
    return this.connectionStatus;
  }

  public getRollingBuffer(deviceId: string): RollingTelemetryPoint[] {
    return this.rollingBuffers.get(deviceId.toLowerCase()) || [];
  }

  public isDeviceOnline(deviceId: string): boolean {
    return this.deviceOnlineStatus.get(deviceId.toLowerCase()) ?? true;
  }

  private setStatus(newStatus: WsConnectionStatus): void {
    if (this.connectionStatus !== newStatus) {
      this.connectionStatus = newStatus;
      this.options.onStatusChange?.(newStatus);
    }
  }

  public async connect(): Promise<void> {
    if (this.isDisposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.setStatus(this.reconnectAttempt > 0 ? 'RECONNECTING' : 'CONNECTING');

    try {
      const token = await this.options.getToken();
      if (this.isDisposed) {
        return;
      }
      if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
        return;
      }
      if (!token) {
        this.setStatus('DISCONNECTED');
        return;
      }

      // STRICT SECURITY: Never append the token to the URL!
      const wsUrl = this.options.url;
      this.ws = new this.WebSocketImpl(wsUrl);

      this.ws.onopen = () => {
        if (this.isDisposed || !this.ws) return;

        // 1. Immediately send first-frame auth
        try {
          this.ws.send(JSON.stringify({ type: 'auth', token }));
        } catch {
          // Socket write error
        }

        // 2. Start keepalive ping every 30s
        this.startKeepalivePing();

        // 3. Start staleness ticker
        this.startStalenessChecker();
      };

      this.ws.onmessage = (event: MessageEvent) => {
        this.handleMessage(event.data);
      };

      this.ws.onclose = (event: CloseEvent) => {
        this.handleClose(event.code);
      };

      this.ws.onerror = () => {
        // ws error event
      };
    } catch {
      this.scheduleReconnect(1006);
    }
  }

  public subscribe(deviceId: string): void {
    const normalized = deviceId.toLowerCase();
    this.pendingSubscribedDevice = normalized;

    if (this.currentSubscribedDevice === normalized) {
      return;
    }

    // Reset per-device cached status/throttle state before subscribing to the target device
    if (this.currentSubscribedDevice) {
      this.deviceOnlineStatus.delete(this.currentSubscribedDevice);
      this.lastUiNotifyTime.delete(this.currentSubscribedDevice);
    }
    this.deviceOnlineStatus.delete(normalized);
    this.lastUiNotifyTime.delete(normalized);

    if (this.isAuthenticated && this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (this.currentSubscribedDevice) {
        // Unsubscribe from previous device
        try {
          this.ws.send(JSON.stringify({ type: 'unsubscribe', deviceId: this.currentSubscribedDevice }));
        } catch {}
      }
      // Subscribe to new device
      try {
        this.ws.send(JSON.stringify({ type: 'subscribe', deviceId: normalized }));
      } catch {}
      this.currentSubscribedDevice = normalized;
    }
  }

  public unsubscribe(deviceId: string): void {
    const normalized = deviceId.toLowerCase();
    if (this.currentSubscribedDevice === normalized) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(JSON.stringify({ type: 'unsubscribe', deviceId: normalized }));
        } catch {}
      }
      this.currentSubscribedDevice = null;
    }
    if (this.pendingSubscribedDevice === normalized) {
      this.pendingSubscribedDevice = null;
    }
  }

  public updateToken(newToken: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isAuthenticated) {
      try {
        // Send fresh auth frame on the SAME open socket
        this.ws.send(JSON.stringify({ type: 'auth', token: newToken }));
      } catch {}
    }
  }

  private handleMessage(rawData: any): void {
    let msg: any;
    try {
      msg = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
    } catch {
      return;
    }

    if (!msg || typeof msg !== 'object' || !msg.type) {
      return;
    }

    switch (msg.type) {
      case 'auth_ack': {
        this.isAuthenticated = true;
        this.auth4401RetryCount = 0;

        // Reset reconnect attempts after stable 60s
        if (this.stableConnectionTimer) clearTimeout(this.stableConnectionTimer);
        this.stableConnectionTimer = setTimeout(() => {
          this.reconnectAttempt = 0;
        }, 60000);

        // Flush pending subscription if any
        if (this.pendingSubscribedDevice) {
          const dev = this.pendingSubscribedDevice;
          this.currentSubscribedDevice = dev;
          try {
            this.ws?.send(JSON.stringify({ type: 'subscribe', deviceId: dev }));
          } catch {}
        }
        this.evaluateStatus();
        break;
      }

      case 'subscription_ack': {
        this.evaluateStatus();
        break;
      }

      case 'telemetry': {
        const devId = (msg.deviceId || '').toLowerCase();
        const t = msg.telemetry;
        if (!t || !devId) return;

        const serverTime = msg.serverTime || new Date().toISOString();
        const now = Date.now();
        this.lastTelemetryReceivedAt.set(devId, now);

        const wasMarkedOffline = this.deviceOnlineStatus.get(devId) === false;
        this.deviceOnlineStatus.set(devId, true);
        if (wasMarkedOffline) {
          this.options.onDeviceStatus?.(devId, true, serverTime);
        }

        // Normalize telemetry field names (supports both PZEM & wire conventions)
        const vRms = t.vRms ?? t.voltageRms ?? t.voltage ?? 0;
        const iRms = t.iRms ?? t.currentRms ?? t.current ?? 0;
        const activePowerW = t.activePowerW ?? t.activePower ?? t.active_power ?? 0;
        const reactivePowerVar = Math.abs(t.reactivePowerVar ?? t.reactivePower ?? t.reactive_power ?? 0);
        const apparentPowerVa = t.apparentPowerVa ?? t.apparentPower ?? t.apparent_power ?? 0;
        const powerFactor = Math.abs(t.powerFactor ?? t.power_factor ?? 1);
        const frequencyHz = t.frequencyHz ?? t.frequency ?? 50.0;
        const activeEnergyKwh = t.activeEnergyKwh ?? t.energyActive ?? t.active_energy ?? 0;
        const reactiveEnergyKvarh = t.reactiveEnergyKvarh ?? t.energyReactive ?? t.reactive_energy ?? 0;
        const relayState: RelayState = t.relayState || t.relay || 'ON';
        const gridStatus = t.gridStatus || 'NORMAL';

        const normalizedTelemetry: MeterTelemetry = {
          deviceId: devId,
          timestamp: t.timestamp || serverTime,
          seq: t.seq ?? 0,
          vRms,
          iRms,
          frequencyHz,
          activePowerW,
          apparentPowerVa,
          reactivePowerVar,
          powerFactor,
          activeEnergyKwh,
          reactiveEnergyKvarh,
          relayState,
          gridStatus,
          wifiRssi: t.wifiRssi,
          internalTempC: t.internalTempC,
        };

        // Append to bounded rolling buffer (max 120 points)
        let buffer = this.rollingBuffers.get(devId);
        if (!buffer) {
          buffer = [];
          this.rollingBuffers.set(devId, buffer);
        }
        const point: RollingTelemetryPoint = {
          timestamp: Math.floor(now / 1000),
          vRms,
          iRms,
          activePowerW,
          reactivePowerVar,
          apparentPowerVa,
          powerFactor,
          frequencyHz,
        };
        buffer.push(point);
        if (buffer.length > 120) {
          buffer.shift();
        }

        // Throttle UI notification cleanly without dropping 1-2 Hz jittered packets
        const lastNotify = this.lastUiNotifyTime.get(devId) || 0;
        if (now - lastNotify >= 250) {
          this.lastUiNotifyTime.set(devId, now);
          this.options.onTelemetry?.(devId, normalizedTelemetry, serverTime);
        }

        this.evaluateStatus();
        break;
      }

      case 'device_status': {
        const parsed = WsDeviceStatusFrameSchema.safeParse(msg);
        const devId = (parsed.success ? parsed.data.deviceId : msg.deviceId || '').toLowerCase();
        if (!devId) return;
        const online = parsed.success
          ? parsed.data.isOnline
          : typeof msg.isOnline === 'boolean'
            ? msg.isOnline
            : typeof msg.online === 'boolean'
              ? msg.online
              : false;
        const ts = parsed.success
          ? parsed.data.timestamp
          : msg.timestamp || msg.serverTime || new Date().toISOString();
        const meta: DeviceStatusMeta = {
          lastSeenAt: parsed.success ? (parsed.data.lastSeenAt ?? null) : (msg.lastSeenAt ?? null),
          lastTelemetryAt: parsed.success ? (parsed.data.lastTelemetryAt ?? null) : (msg.lastTelemetryAt ?? null),
        };
        this.deviceOnlineStatus.set(devId, online);
        this.options.onDeviceStatus?.(devId, online, ts, meta);
        this.evaluateStatus();
        break;
      }

      case 'relay_state': {
        const parsed = WsRelayStateFrameSchema.safeParse(msg);
        const devId = (parsed.success ? parsed.data.deviceId : msg.deviceId || '').toLowerCase();
        if (!devId) return;
        const state: RelayState = parsed.success
          ? parsed.data.relayState
          : msg.relayState === 'OFF'
            ? 'OFF'
            : 'ON';
        const ts = parsed.success
          ? parsed.data.timestamp
          : msg.timestamp || msg.serverTime || new Date().toISOString();
        this.options.onRelayState?.(devId, state, ts);
        break;
      }

      case 'alert': {
        const devId = (msg.deviceId || '').toLowerCase();
        const alertItem = msg.event;
        if (!devId || !alertItem) return;
        this.options.onAlert?.(devId, alertItem, msg.serverTime || new Date().toISOString());
        break;
      }

      case 'error': {
        const code = msg.code || 'UNKNOWN';
        const devId = msg.deviceId ? msg.deviceId.toLowerCase() : undefined;

        if (code === 'AUTH_UNAVAILABLE') {
          this.setStatus('RECONNECTING');
          this.options.onError?.({ code, deviceId: devId, message: msg.message });
          return;
        }

        if (code === 'FORBIDDEN' && devId) {
          if (this.currentSubscribedDevice === devId) {
            this.currentSubscribedDevice = null;
          }
          if (this.pendingSubscribedDevice === devId) {
            this.pendingSubscribedDevice = null;
          }
          this.options.onAccessRevoked?.(devId);
        }

        this.options.onError?.({ code, deviceId: devId, message: msg.message });
        break;
      }

      case 'pong':
      case 'ping': {
        if (msg.type === 'ping' && this.ws && this.ws.readyState === WebSocket.OPEN) {
          try {
            this.ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
          } catch {}
        }
        break;
      }
    }
  }

  private evaluateStatus(): void {
    if (!this.isAuthenticated || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (this.reconnectAttempt > 0) {
        this.setStatus('RECONNECTING');
      } else {
        this.setStatus('CONNECTING');
      }
      return;
    }

    const currentDev = this.currentSubscribedDevice;
    if (!currentDev) {
      this.setStatus('LIVE');
      return;
    }

    const isOnline = this.deviceOnlineStatus.get(currentDev) ?? true;
    if (!isOnline) {
      this.setStatus('DEVICE_OFFLINE');
      return;
    }

    const lastTime = this.lastTelemetryReceivedAt.get(currentDev);
    if (!lastTime || Date.now() - lastTime > 12000) {
      this.setStatus('NO_DATA');
      return;
    }

    this.setStatus('LIVE');
  }

  private handleClose(code: number): void {
    this.isAuthenticated = false;
    this.currentSubscribedDevice = null;
    this.stopKeepalivePing();

    if (this.stableConnectionTimer) {
      clearTimeout(this.stableConnectionTimer);
      this.stableConnectionTimer = null;
    }

    if (this.isDisposed) {
      this.setStatus('DISCONNECTED');
      return;
    }

    // 4401: Unauthorized / Token Expired
    if (code === 4401) {
      this.handle4401();
      return;
    }

    // 1011: Auth service / server temporarily unavailable -> Reconnect with backoff, NO refresh, NO sign out
    if (code === 1011) {
      this.setStatus('RECONNECTING');
      this.scheduleReconnect(code);
      return;
    }

    // 1000: Normal Closure
    if (code === 1000) {
      this.setStatus('DISCONNECTED');
      return;
    }

    // Reconnect with specific backoff rules
    this.scheduleReconnect(code);
  }

  private async handle4401(): Promise<void> {
    if (this.auth4401RetryCount >= 1) {
      // Already tried refreshing once; sign out
      this.setStatus('DISCONNECTED');
      this.options.onSignOut?.();
      return;
    }

    this.auth4401RetryCount++;
    this.setStatus('RECONNECTING');

    if (this.options.onAuthError) {
      this.isRefreshingToken = true;
      try {
        const newToken = await this.options.onAuthError();
        if (newToken) {
          // Reconnect immediately with fresh token
          this.reconnectAttempt = 0;
          this.connect();
          return;
        }
      } catch {
        // Refresh failed
      } finally {
        this.isRefreshingToken = false;
      }
    }

    // If refresh failed or not provided, sign out
    this.setStatus('DISCONNECTED');
    this.options.onSignOut?.();
  }

  private scheduleReconnect(code: number): void {
    if (this.isDisposed || this.reconnectTimer) return;

    this.setStatus('RECONNECTING');

    let delayMs = 1000;

    if (code === 4429) {
      // 4429: Too Many Requests -> wait at least 30s
      delayMs = 30000;
    } else if (code === 1013) {
      // 1013: Try Again Later -> retry after random 5 to 15 s
      delayMs = 5000 + Math.random() * 10000;
    } else {
      // Exponential backoff with jitter: starts at 1s, doubles up to 30s max
      const base = Math.min(30000, 1000 * Math.pow(2, this.reconnectAttempt));
      const jitter = Math.random() * 1000;
      delayMs = Math.min(30000, base + jitter);
      this.reconnectAttempt++;
    }

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private startKeepalivePing(): void {
    this.stopKeepalivePing();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(JSON.stringify({ type: 'ping', timestamp: new Date().toISOString() }));
        } catch {}
      }
    }, 30000);
  }

  private stopKeepalivePing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private startStalenessChecker(): void {
    if (this.stalenessCheckerTimer) return;
    this.stalenessCheckerTimer = setInterval(() => {
      this.evaluateStatus();
    }, 1000);
  }

  public disconnect(): void {
    this.isDisposed = true;
    this.stopKeepalivePing();
    if (this.stalenessCheckerTimer) {
      clearInterval(this.stalenessCheckerTimer);
      this.stalenessCheckerTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.stableConnectionTimer) {
      clearTimeout(this.stableConnectionTimer);
      this.stableConnectionTimer = null;
    }
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      try {
        this.ws.close(1000, 'Client disconnected');
      } catch {}
      this.ws = null;
    }
    this.setStatus('DISCONNECTED');
  }

  public dispose(): void {
    this.disconnect();
  }
}
