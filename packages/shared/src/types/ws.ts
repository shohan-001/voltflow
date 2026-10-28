import { GridStatus, RelayState, TriggerSource } from './common';

export interface WsSubscribeMessage {
  type: 'subscribe';
  deviceId: string;
  channels?: ('telemetry' | 'waveform' | 'device_status' | 'alert')[];
}

export interface WsUnsubscribeMessage {
  type: 'unsubscribe';
  deviceId: string;
  channels?: ('telemetry' | 'waveform' | 'device_status' | 'alert')[];
}

export interface WsRequestWaveformMessage {
  type: 'request_waveform';
  deviceId: string;
}

export interface WsPingMessage {
  type: 'ping';
  timestamp?: string;
}

export type WsInboundMessage =
  | WsSubscribeMessage
  | WsUnsubscribeMessage
  | WsRequestWaveformMessage
  | WsPingMessage;

export interface WsReadingPayload {
  seq: number;
  vRms: number;
  iRms: number;
  frequencyHz: number;
  activePowerW: number;
  reactivePowerVar: number;
  apparentPowerVa: number;
  powerFactor: number;
  activeEnergyKwh: number;
  reactiveEnergyKvarh: number;
  relayState: RelayState;
  gridStatus: GridStatus;
  wifiRssi?: number;
}

export interface WsReadingEvent {
  event: 'reading';
  deviceId: string;
  timestamp: string;
  payload: WsReadingPayload;
}

export interface WsWaveformPayload {
  sampleRateHz: number;
  samplesCount: number;
  cyclesCaptured: number;
  triggerSource: TriggerSource;
  voltage: number[];
  current: number[];
}

export interface WsWaveformEvent {
  event: 'waveform';
  deviceId: string;
  timestamp: string;
  payload: WsWaveformPayload;
}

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

export interface WsSubscriptionAckEvent {
  event: 'subscription_ack';
  deviceId: string;
  timestamp: string;
  payload: {
    subscribedChannels: string[];
  };
}

export interface WsPongEvent {
  event: 'pong';
  timestamp: string;
}

export interface WsErrorEvent {
  event: 'error';
  timestamp: string;
  payload: {
    code: string;
    message: string;
  };
}

export type WsOutboundEvent =
  | WsReadingEvent
  | WsWaveformEvent
  | WsDeviceStatusEvent
  | WsAlertEvent
  | WsSubscriptionAckEvent
  | WsPongEvent
  | WsErrorEvent;
