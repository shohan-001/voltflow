import { z } from 'zod';

export const AlertKindSchema = z.enum([
  'voltage_sag',
  'voltage_surge',
  'frequency_low',
  'frequency_high',
  'overload_warning',
  'overload_critical',
  'current_high',
  'device_offline',
]);

export const AlertEventSeveritySchema = z.enum(['warning', 'critical']);

export const AlertEventItemSchema = z.object({
  id: z.string().uuid(),
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  kind: AlertKindSchema,
  severity: AlertEventSeveritySchema,
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().nullable(),
  peakValue: z.number(),
  threshold: z.number(),
  message: z.string(),
  acknowledgedBy: z.string().uuid().nullable(),
  acknowledgedAt: z.string().datetime().nullable(),
});

export const ListAlertsQuerySchema = z.object({
  status: z.enum(['open', 'closed', 'all']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
