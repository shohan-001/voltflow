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

export const TriggerSourceSchema = z.enum([
  'PERIODIC',
  'ON_DEMAND',
  'SAG_EVENT',
  'SURGE_EVENT',
  'OVERCURRENT_EVENT',
]);

export const MeterTelemetrySchema = z.object({
  deviceId: z.string().regex(/^[0-9A-Fa-f]{12}$/),
  timestamp: z.string().datetime(),
  seq: z.number().int().min(0).max(4294967295),
  vRms: z.number().min(0).max(350),
  iRms: z.number().min(0).max(25),
  frequencyHz: z.number().min(40).max(70),
  activePowerW: z.number().min(-4500).max(4500),
  reactivePowerVar: z.number().min(-4500).max(4500),
  apparentPowerVa: z.number().min(0).max(5500),
  powerFactor: z.number().min(-1).max(1),
  activeEnergyKwh: z.number().min(0).max(999999.9999),
  reactiveEnergyKvarh: z.number().min(0).max(999999.9999),
  relayState: RelayStateSchema,
  gridStatus: GridStatusSchema,
  wifiRssi: z.number().int().min(-120).max(0).optional(),
  internalTempC: z.number().min(-20).max(125).optional(),
});

export const MeterWaveformSchema = z.object({
  deviceId: z.string().regex(/^[0-9A-Fa-f]{12}$/),
  timestamp: z.string().datetime(),
  sampleRateHz: z.number().int().min(1000).max(10000),
  samplesCount: z.number().int().min(32).max(512),
  cyclesCaptured: z.number().min(1).max(5),
  triggerSource: TriggerSourceSchema,
  voltage: z.array(z.number()),
  current: z.array(z.number()),
});
