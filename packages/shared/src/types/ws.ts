import { GridStatus, RelayState } from './common';

export interface WsSubscribeMessage {
  type: 'subscribe';
  deviceId: string;
  channels?: ('telemetry' | 'device_status' | 'alert')[];
}

export interface WsUnsubscribeMessage {
  type: 'unsubscribe';
  deviceId: string;
  channels?: ('telemetry' | 'device_status' | 'alert')[];
}

// REMOVED: WsRequestWaveformMessage removed because PZEM-004T v3 cannot capture raw ADC waveforms.

export interface WsPingMessage {
  type: 'ping';
  timestamp?: string;
}

export interface WsAuthMessage {
  type: 'auth';
  token: string;
}

export type WsInboundMessage =
  | WsAuthMessage
  | WsSubscribeMessage
  | WsUnsubscribeMessage
  | WsPingMessage;

export interface WsReadingPayload {
  seq: number;
  vRms: number;
  iRms: number;
  frequencyHz: number;
  activePowerW: number;
  /** Magnitude-only reactive power in var (|Q| = sqrt(max(0, S^2 - P^2))) */
  reactivePowerVar: number;
  apparentPowerVa: number;
  /** Unsigned power factor magnitude (0.000 to 1.000) */
  powerFactor: number;
  activeEnergyKwh: number;
  reactiveEnergyKvarh: number;
  relayState: RelayState;
  gridStatus: GridStatus;
  wifiRssi?: number;
  internalTempC?: number | null;
}

export interface WsReadingEvent {
  event: 'reading';
  deviceId: string;
  timestamp: string;
  payload: WsReadingPayload;
}

// REMOVED: WsWaveformPayload and WsWaveformEvent removed because PZEM hardware does not stream waveforms.

export interface WsDeviceStatusPayload {
  isOnline: boolean;
  reason: string;
  lastSeenAt: string;
}

export interface WsDeviceStatusEvent {
  event: 'device_status';
  deviceId: string;
  timestamp: string;
  payload: WsDeviceStatusPayload;
}

export interface WsAlertPayload {
  eventId: string;
  ruleId: string;
  metric: string;
  condition: string;
  triggerValue: number;
  threshold: number;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  message: string;
  relayTripped: boolean;
}

export interface WsAlertEvent {
  event: 'alert';
  deviceId: string;
  timestamp: string;
  payload: WsAlertPayload;
}

export interface WsAlertFrame {
  type: 'alert';
  deviceId: string;
  event: import('./alerts').AlertEventItem;
  serverTime: string;
}

export type WsOutboundEvent =
  | WsReadingEvent
  | WsDeviceStatusEvent
  | WsAlertEvent
  | WsAlertFrame
  | { event: 'pong'; timestamp: string }
  | { event: 'subscription_ack'; deviceId: string; timestamp: string; payload: { subscribedChannels: string[] } }
  | { event: 'error'; message: string };
