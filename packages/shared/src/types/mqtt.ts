import { GridStatus, RelayState, TriggerSource } from './common';

export interface MeterTelemetry {
  deviceId: string;
  timestamp: string;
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
  internalTempC?: number;
}

export interface MeterWaveform {
  deviceId: string;
  timestamp: string;
  sampleRateHz: number;
  samplesCount: number;
  cyclesCaptured: number;
  triggerSource: TriggerSource;
  voltage: number[];
  current: number[];
}

export interface MeterStatus {
  deviceId: string;
  online: boolean;
  timestamp: string;
  reason?: 'BOOT' | 'LWT_DISCONNECT' | 'GRACEFUL_SHUTDOWN' | 'OTA_RESTART' | 'HEARTBEAT';
  firmwareVersion?: string;
  hardwareRevision?: string;
  ipAddress?: string;
  wifiSsid?: string;
  wifiRssi?: number;
  uptimeSeconds?: number;
  freeHeapBytes?: number;
  sdCardMounted?: boolean;
  backlogRecordsPending?: number;
}

export interface BacklogRecord {
  seq: number;
  rtcTimestamp: string;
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
}

export interface MeterBacklogBatch {
  deviceId: string;
  batchId: string;
  batchIndex: number;
  totalBatches: number;
  recordsCount: number;
  records: BacklogRecord[];
}

export interface MeterCommand {
  commandId: string;
  deviceId: string;
  timestamp: string;
  action:
    | 'SET_RELAY'
    | 'REQUEST_WAVEFORM'
    | 'SET_REPORT_INTERVAL'
    | 'SYNC_TIME'
    | 'TRIGGER_CALIBRATION'
    | 'REBOOT'
    | 'ACK_BACKLOG';
  params?: {
    relayState?: RelayState;
    reportIntervalMs?: number;
    syncEpochSeconds?: number;
    voltageCalOffset?: number;
    currentCalOffset?: number;
    ackBatchId?: string;
  };
}
