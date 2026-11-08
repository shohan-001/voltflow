import { GridStatus, RelayState, SRI_LANKA_GRID_LIMITS } from './common';

export interface MeterTelemetry {
  /** Unique 12-character lowercase hex MAC address (e.g. 'a0b7651234ab') */
  deviceId: string;
  /** ISO 8601 UTC timestamp of measurement reading */
  timestamp: string;
  /** Monotonically increasing sequence number from firmware */
  seq: number;
  /** RMS Voltage in Volts (V) from PZEM-004T v3 */
  vRms: number;
  /** RMS Current in Amperes (A) from PZEM-004T v3 */
  iRms: number;
  /** Mains grid frequency in Hertz (Hz) from PZEM-004T v3 */
  frequencyHz: number;
  /** Active real power in Watts (W) from PZEM-004T v3 */
  activePowerW: number;
  /** Apparent power in Volt-Amperes (VA), derived as S = V_rms * I_rms */
  apparentPowerVa: number;
  /**
   * Reactive power in var.
   * NOTE: Magnitude-only (|Q| = sqrt(max(0, S^2 - P^2))).
   * PZEM-004T v3 does not report phase angle direction (leading vs lagging).
   */
  reactivePowerVar: number;
  /** Unsigned power factor magnitude (0.000 to 1.000) from PZEM-004T v3 */
  powerFactor: number;
  /** Cumulative active energy in kilowatt-hours (kWh) from PZEM-004T v3 */
  activeEnergyKwh: number;
  /** Cumulative reactive energy in kilovolt-ampere reactive hours (kVARh) integrated over time */
  reactiveEnergyKvarh: number;
  /** Physical 16A outlet latching relay state */
  relayState: RelayState;
  /** Evaluated electrical health status against CEB limits */
  gridStatus: GridStatus;
  /** Wi-Fi signal strength in dBm */
  wifiRssi?: number;
  /** Optional / nullable internal enclosure temperature in Celsius */
  internalTempC?: number | null;
}

/**
 * Firmware Wire Telemetry format.
 * Matches the exact snake_case JSON payload published by ESP32 firmware
 * once per second over MQTT to `meters/{deviceId}/telemetry`.
 */
export interface WireMeterTelemetry {
  device_id: string;
  ts: number; // UTC Unix epoch seconds from DS3231 RTC
  seq: number; // uint32 counter
  voltage: number;
  current: number;
  frequency: number;
  active_power: number;
  apparent_power: number;
  reactive_power: number; // magnitude-only: |Q| = sqrt(S^2 - P^2)
  power_factor: number; // unsigned 0..1
  active_energy: number; // kWh
  reactive_energy: number; // kVARh
  relay: RelayState;
  rssi?: number;
  internal_temp_c?: number | null;
}

/**
 * Maps the firmware's 1 Hz snake_case MQTT wire payload into the canonical
 * camelCase `MeterTelemetry` representation used by the backend, database, and client apps.
 * Server receive time should be passed as `serverReceivedAt` when available since device RTC
 * timestamps may be uncalibrated or drifting.
 */
export function mapWireToMeterTelemetry(wire: WireMeterTelemetry, serverReceivedAt?: Date | string): MeterTelemetry {
  const isSag = wire.voltage < SRI_LANKA_GRID_LIMITS.minVoltageToleranceV;
  const isSurge = wire.voltage > SRI_LANKA_GRID_LIMITS.maxVoltageToleranceV;
  const isUnderFreq = wire.frequency < SRI_LANKA_GRID_LIMITS.minFrequencyHz;
  const isOverFreq = wire.frequency > SRI_LANKA_GRID_LIMITS.maxFrequencyHz;
  const isOverCurrent = wire.current >= SRI_LANKA_GRID_LIMITS.maxOutletCurrentA;
  const isOverload = wire.active_power >= SRI_LANKA_GRID_LIMITS.maxOutletContinuousPowerW;

  let gridStatus: GridStatus = 'NORMAL';
  if (isOverload) gridStatus = 'OVERLOAD';
  else if (isOverCurrent) gridStatus = 'OVERCURRENT';
  else if (isSag) gridStatus = 'VOLTAGE_SAG';
  else if (isSurge) gridStatus = 'VOLTAGE_SURGE';
  else if (isUnderFreq) gridStatus = 'UNDER_FREQUENCY';
  else if (isOverFreq) gridStatus = 'OVER_FREQUENCY';

  const canonicalTimestamp = serverReceivedAt
    ? (serverReceivedAt instanceof Date ? serverReceivedAt.toISOString() : serverReceivedAt)
    : new Date(wire.ts * 1000).toISOString();

  return {
    deviceId: wire.device_id.toLowerCase(),
    timestamp: canonicalTimestamp,
    seq: wire.seq,
    vRms: wire.voltage,
    iRms: wire.current,
    frequencyHz: wire.frequency,
    activePowerW: wire.active_power,
    apparentPowerVa: wire.apparent_power,
    reactivePowerVar: Math.abs(wire.reactive_power), // magnitude-only; no sign or direction
    powerFactor: Math.min(Math.max(wire.power_factor, 0), 1), // unsigned 0..1
    activeEnergyKwh: wire.active_energy,
    reactiveEnergyKvarh: wire.reactive_energy,
    relayState: wire.relay,
    gridStatus,
    wifiRssi: wire.rssi,
    internalTempC: wire.internal_temp_c ?? undefined,
  };
}

// REMOVED: MeterWaveform interface removed because PZEM-004T v3 communicates over
// 9600-baud UART Modbus-RTU and does not support instantaneous ADC waveform point sampling.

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
  ts: number;
  voltage: number;
  current: number;
  frequency: number;
  active_power: number;
  apparent_power: number;
  reactive_power: number;
  power_factor: number;
  active_energy: number;
  reactive_energy: number;
  relay: RelayState;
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
    // REMOVED: 'REQUEST_WAVEFORM' action removed (no ADC waveform capture capability in PZEM)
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
