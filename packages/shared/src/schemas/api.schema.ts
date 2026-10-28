import { z } from 'zod';
import { RelayStateSchema } from './telemetry.schema';

export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const RegisterRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(1),
});

export const ClaimDeviceRequestSchema = z.object({
  deviceId: z.string().regex(/^[0-9A-Fa-f]{12}$/),
  claimCode: z.string().min(4).max(10),
  customName: z.string().min(1).max(100),
  locationTag: z.string().max(50).optional(),
});

export const UpdateDeviceRequestSchema = z.object({
  customName: z.string().min(1).max(100).optional(),
  locationTag: z.string().max(50).optional(),
  tariffPerKwhLkr: z.number().min(0).optional(),
});

export const RelayControlRequestSchema = z.object({
  relayState: RelayStateSchema,
});

export const AlertMetricSchema = z.enum([
  'VOLTAGE_RMS',
  'CURRENT_RMS',
  'ACTIVE_POWER',
  'POWER_FACTOR',
  'FREQUENCY',
]);

export const AlertConditionSchema = z.enum(['GREATER_THAN', 'LESS_THAN']);

export const AlertSeveritySchema = z.enum(['INFO', 'WARNING', 'CRITICAL']);

export const CreateAlertRuleRequestSchema = z.object({
  metric: AlertMetricSchema,
  condition: AlertConditionSchema,
  threshold: z.number(),
  durationSeconds: z.number().int().min(1).default(1),
  severity: AlertSeveritySchema.default('WARNING'),
  actionAutoTripRelay: z.boolean().default(false),
});

export const UpdateAlertRuleRequestSchema = z.object({
  threshold: z.number().optional(),
  durationSeconds: z.number().int().min(1).optional(),
  isEnabled: z.boolean().optional(),
  severity: AlertSeveritySchema.optional(),
  actionAutoTripRelay: z.boolean().optional(),
});

export const ReportRequestSchema = z.object({
  format: z.enum(['PDF', 'XLSX']),
  from: z.string().datetime(),
  to: z.string().datetime(),
  title: z.string().optional(),
});
