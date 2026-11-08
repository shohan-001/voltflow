import { z } from 'zod';

export const RelayStateSchema = z.enum(['ON', 'OFF']);

export const GridStatusSchema = z.enum([
  'NORMAL',
  'VOLTAGE_SAG',
  'VOLTAGE_SURGE',
  'OVER_FREQUENCY',
  'UNDER_FREQUENCY',
  'OVERCURRENT',
  'OVERLOAD',
]);

// REMOVED: TriggerSourceSchema removed because PZEM hardware does not support event-triggered waveform captures.

export const MeterTelemetrySchema = z.object({
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  timestamp: z.string().datetime(),
  seq: z.number().int().min(0).max(4294967295),
  vRms: z.number().min(0).max(350),
  iRms: z.number().min(0).max(25),
  frequencyHz: z.number().min(40).max(70),
  activePowerW: z.number().min(-4500).max(4500),
  reactivePowerVar: z.number().min(0).max(4500), // magnitude-only: |Q| = sqrt(max(0, S^2 - P^2))
  apparentPowerVa: z.number().min(0).max(5500),
  powerFactor: z.number().min(0).max(1), // unsigned magnitude 0..1
  activeEnergyKwh: z.number().min(0).max(999999.9999),
  reactiveEnergyKvarh: z.number().min(0).max(999999.9999),
  relayState: RelayStateSchema,
  gridStatus: GridStatusSchema,
  wifiRssi: z.number().int().min(-120).max(0).optional(),
  internalTempC: z.number().min(-20).max(125).optional().nullable(),
});

/**
 * Zod validation schema for the exact snake_case MQTT wire payload
 * published by the ESP32 microcontroller at 1 Hz.
 */
export const WireMeterTelemetrySchema = z.object({
  device_id: z.string().regex(/^[0-9a-f]{12}$/i),
  ts: z.number().int(), // device-reported epoch seconds; server receive time is authoritative
  seq: z.number().int().min(0).max(4294967295),
  voltage: z.number().min(0).max(350),
  current: z.number().min(0).max(25),
  frequency: z.number().min(40).max(70),
  active_power: z.number().min(-4500).max(4500),
  apparent_power: z.number().min(0).max(5500),
  reactive_power: z.number().min(0).max(4500), // magnitude-only; no sign or direction
  power_factor: z.number().min(0).max(1),
  active_energy: z.number().min(0).max(999999.9999),
  reactive_energy: z.number().min(0).max(999999.9999),
  relay: RelayStateSchema,
  rssi: z.number().int().min(-120).max(0).optional(),
  internal_temp_c: z.number().min(-20).max(125).optional().nullable(),
});

// REMOVED: MeterWaveformSchema removed because PZEM-004T v3 communicates over 9600-baud UART Modbus-RTU
// and does not support instantaneous ADC waveform point sampling.
