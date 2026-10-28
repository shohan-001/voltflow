import {
  WsAlertEvent,
  WsDeviceStatusEvent,
  WsInboundMessage,
  WsOutboundEvent,
  WsReadingEvent,
  WsWaveformEvent,
} from '../types/ws';

export type WsConnectionStatus = 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'RECONNECTING';

export interface WsClientOptions {
  url: string;
  getToken?: () => string | null | Promise<string | null>;
  reconnectIntervalMs?: number;
  maxReconnectIntervalMs?: number;
  pingIntervalMs?: number;
  onStatusChange?: (status: WsConnectionStatus) => void;
  onReading?: (event: WsReadingEvent) => void;
  onWaveform?: (event: WsWaveformEvent) => void;
  onDeviceStatus?: (event: WsDeviceStatusEvent) => void;
  onAlert?: (event: WsAlertEvent) => void;
  onError?: (error: unknown) => void;
}

export class SmartMeterWsClient {
  private ws: WebSocket | null = null;
  private status: WsConnectionStatus = 'DISCONNECTED';
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private activeSubscriptions = new Map<string, Set<string>>();
  private isDisposed = false;

  constructor(private options: WsClientOptions) {}

  public get connectionStatus(): WsConnectionStatus {
    return this.status;
  }

  public async connect(): Promise<void> {
    if (this.isDisposed) return;
    this.setStatus('CONNECTING');

    try {
      let finalUrl = this.options.url;
      if (this.options.getToken) {
        const token = await this.options.getToken();
        if (token) {
          const delimiter = finalUrl.includes('?') ? '&' : '?';
          finalUrl = `${finalUrl}${delimiter}token=${encodeURIComponent(token)}`;
        }
      }

      this.ws = new WebSocket(finalUrl);

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.setStatus('CONNECTED');
        this.startPing();
        this.restoreSubscriptions();
      };

      this.ws.onmessage = (event) => {
        try {
          const data: WsOutboundEvent = JSON.parse(event.data);
          this.handleIncomingEvent(data);
        } catch (err) {
          this.options.onError?.(err);
        }
      };

      this.ws.onerror = (event) => {
        this.options.onError?.(event);
      };

      this.ws.onclose = () => {
        this.stopPing();
        this.ws = null;
        if (!this.isDisposed) {
          this.scheduleReconnect();
        } else {
          this.setStatus('DISCONNECTED');
        }
      };
    } catch (err) {
      this.options.onError?.(err);
      this.scheduleReconnect();
    }
  }

  public subscribe(
    deviceId: string,
    channels: ('telemetry' | 'waveform' | 'device_status' | 'alert')[] = [
      'telemetry',
      'device_status',
      'alert',
    ]
  ): void {
    if (!this.activeSubscriptions.has(deviceId)) {
      this.activeSubscriptions.set(deviceId, new Set(channels));
    } else {
      const set = this.activeSubscriptions.get(deviceId)!;
      channels.forEach((c) => set.add(c));
    }

    this.send({
      type: 'subscribe',
      deviceId,
      channels,
    });
  }

  public unsubscribe(
    deviceId: string,
    channels?: ('telemetry' | 'waveform' | 'device_status' | 'alert')[]
  ): void {
    if (channels) {
      const set = this.activeSubscriptions.get(deviceId);
      if (set) {
        channels.forEach((c) => set.delete(c));
        if (set.size === 0) this.activeSubscriptions.delete(deviceId);
      }
    } else {
      this.activeSubscriptions.delete(deviceId);
    }

    this.send({
      type: 'unsubscribe',
      deviceId,
      channels,
    });
  }

  public requestWaveform(deviceId: string): void {
    this.send({
      type: 'request_waveform',
      deviceId,
    });
  }

  public send(message: WsInboundMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  public disconnect(): void {
    this.isDisposed = true;
    this.stopPing();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('DISCONNECTED');
  }

  private setStatus(status: WsConnectionStatus): void {
    this.status = status;
    this.options.onStatusChange?.(status);
  }

  private startPing(): void {
    this.stopPing();
    const interval = this.options.pingIntervalMs || 30000;
    this.pingTimer = setInterval(() => {
      this.send({ type: 'ping', timestamp: new Date().toISOString() });
    }, interval);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    this.setStatus('RECONNECTING');
    const base = this.options.reconnectIntervalMs || 1000;
    const max = this.options.maxReconnectIntervalMs || 30000;
    const delay = Math.min(base * Math.pow(2, this.reconnectAttempts), max);
    const jitter = Math.random() * 500;
    this.reconnectAttempts++;

    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delay + jitter);
  }

  private restoreSubscriptions(): void {
    for (const [deviceId, channelSet] of this.activeSubscriptions.entries()) {
      this.send({
        type: 'subscribe',
        deviceId,
        channels: Array.from(channelSet) as (
          | 'telemetry'
          | 'waveform'
          | 'device_status'
          | 'alert'
        )[],
      });
    }
  }

  private handleIncomingEvent(data: WsOutboundEvent): void {
    switch (data.event) {
      case 'reading':
        this.options.onReading?.(data);
        break;
      case 'waveform':
        this.options.onWaveform?.(data);
        break;
      case 'device_status':
        this.options.onDeviceStatus?.(data);
        break;
      case 'alert':
        this.options.onAlert?.(data);
        break;
      default:
        break;
    }
  }
}
