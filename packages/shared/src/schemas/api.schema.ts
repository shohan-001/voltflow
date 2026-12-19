import { z } from 'zod';
import { RelayStateSchema } from './telemetry.schema';

// Unambiguous 31-character Crockford base32 alphabet (excludes 0, O, 1, I, L)
export const CLAIM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CLAIM_CODE_REGEX = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/;

export function normalizeClaimCode(input: string): string {
  return (input || '').trim().toUpperCase().replace(/[-\s]/g, '');
}

export function isValidClaimCodeFormat(input: string): boolean {
  if (typeof input !== 'string' || input.length > 16) return false;
  const normalized = normalizeClaimCode(input);
  return CLAIM_CODE_REGEX.test(normalized);
}

export const ClaimCodeSchema = z
  .string()
  .max(16, 'Claim code cannot exceed 16 characters')
  .refine((val) => isValidClaimCodeFormat(val), {
    message: 'Invalid claim code format',
  });

/**
 * @deprecated UNUSED: User authentication is handled directly by Supabase Auth / Supabase JS client.
 */
export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const RegisterRequestSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, 'Email cannot exceed 254 characters')
    .email('Invalid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .refine(
      (val) => {
        const bytes =
          typeof Buffer !== 'undefined'
            ? Buffer.byteLength(val, 'utf8')
            : new TextEncoder().encode(val).length;
        return bytes <= 72;
      },
      { message: 'Password cannot exceed 72 bytes' }
    ),
  fullName: z
    .string()
    .trim()
    .min(1, 'Full name is required')
    .max(100, 'Full name cannot exceed 100 characters'),
  deviceId: z
    .string()
    .regex(/^[0-9a-f]{12}$/i, 'Device ID must be 12 hex characters')
    .transform((val) => val.trim().toLowerCase()),
  claimCode: ClaimCodeSchema,
});

export const RegisterResponseSchema = z.object({
  userId: z.string().uuid(),
  status: z.enum(['owner', 'pending']),
});

export const JoinDeviceRequestSchema = z.object({
  deviceId: z
    .string()
    .regex(/^[0-9a-f]{12}$/i, 'Device ID must be 12 hex characters')
    .transform((val) => val.trim().toLowerCase()),
  claimCode: ClaimCodeSchema,
});

export const JoinDeviceResponseSchema = z.object({
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  role: z.enum(['owner', 'member']),
  status: z.enum(['approved', 'pending']),
  message: z.string(),
});

/**
 * @deprecated UNUSED: Device claiming is handled via JoinDeviceRequestSchema and RegisterRequestSchema.
 */
export const ClaimDeviceRequestSchema = z.object({
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  claimCode: z.string().min(4).max(20),
  customName: z.string().min(1).max(100),
  locationTag: z.string().max(50).optional(),
});

export const UpdateDeviceRequestSchema = z
  .object({
    customName: z
      .string()
      .min(1, 'customName must be between 1 and 100 characters')
      .max(100, 'customName must be between 1 and 100 characters')
      .optional(),
    locationTag: z
      .string()
      .max(50, 'locationTag cannot exceed 50 characters')
      .nullable()
      .optional(),
    tariffPerKwhLkr: z
      .number()
      .min(0, 'tariffPerKwhLkr must be between 0 and 1000')
      .max(1000, 'tariffPerKwhLkr must be between 0 and 1000')
      .refine(
        (val) => Math.round(val * 100) / 100 === val,
        'tariffPerKwhLkr must have at most two decimal places'
      )
      .optional(),
  })
  .strict('Unknown fields are not allowed')
  .refine(
    (data) =>
      data.customName !== undefined ||
      data.locationTag !== undefined ||
      data.tariffPerKwhLkr !== undefined,
    { message: 'At least one field must be provided for update' }
  );

export const AdminRegisterDeviceRequestSchema = z.object({
  deviceId: z
    .string()
    .regex(/^[0-9a-f]{12}$/i, 'Device ID must be 12 hex characters')
    .transform((val) => val.trim().toLowerCase()),
  customName: z.string().min(1, 'Device name is required').max(100),
  locationTag: z.string().max(50).optional(),
  tariffPerKwhLkr: z.number().min(0).optional().default(42.0),
  maxMembers: z.number().int().min(1).max(100).optional().default(5),
});

export const AdminRegisterDeviceResponseSchema = z.object({
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  claimCode: z.string(),
  customName: z.string(),
  locationTag: z.string().nullable().optional(),
  tariffPerKwhLkr: z.number().optional(),
  maxMembers: z.number().int(),
  createdAt: z.string(),
});

export const AdminUpdateDeviceRequestSchema = z.object({
  customName: z.string().min(1).max(100).optional(),
  locationTag: z.string().max(50).optional(),
  tariffPerKwhLkr: z.number().min(0).optional(),
  maxMembers: z.number().int().min(1).max(100).optional(),
});

export const AdminUpdateDeviceResponseSchema = z.object({
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  customName: z.string().optional(),
  locationTag: z.string().nullable().optional(),
  tariffPerKwhLkr: z.number().optional(),
  maxMembers: z.number().int().optional(),
  online: z.boolean().optional(),
  relayState: RelayStateSchema.optional(),
  updatedAt: z.string().optional(),
});

export const AdminDeviceSummarySchema = z.object({
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  customName: z.string(),
  locationTag: z.string().nullable().optional(),
  tariffPerKwhLkr: z.number(),
  maxMembers: z.number().int(),
  memberCount: z.number().int(),
  ownerId: z.string().uuid().nullable(),
  ownerEmail: z.string().email().nullable(),
  ownerName: z.string().nullable(),
  online: z.boolean(),
  relayState: RelayStateSchema,
  lastSeenAt: z.string().nullable().optional(),
  claimedAt: z.string().nullable().optional(),
});

export const AdminDeviceListResponseSchema = z.array(AdminDeviceSummarySchema);

export const RotateClaimCodeResponseSchema = z.object({
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  claimCode: z.string(),
  message: z.string(),
});

export const MemberActionResponseSchema = z.object({
  message: z.string(),
});

export const DeviceMemberSchema = z.object({
  userId: z.string().uuid(),
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  email: z.string().email(),
  fullName: z.string().optional().default(''),
  role: z.enum(['owner', 'member']),
  status: z.enum(['approved', 'pending', 'rejected']),
  joinedAt: z.string(),
  decidedAt: z.string().nullable().optional(),
  decidedBy: z.string().uuid().nullable().optional(),
});

export const DeviceMemberListResponseSchema = z.array(DeviceMemberSchema);

export const MinimalDeviceMembershipSchema = z.object({
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  memberRole: z.enum(['owner', 'member']).optional(),
  memberStatus: z.enum(['pending', 'rejected']),
});

export const DeviceSchema = z.object({
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  customName: z.string(),
  locationTag: z.string().nullable().optional(),
  isOnline: z.boolean(),
  relayState: RelayStateSchema,
  tariffPerKwhLkr: z.number().optional(),
  maxMembers: z.number().int().optional(),
  memberRole: z.enum(['owner', 'member']).optional(),
  memberStatus: z.enum(['approved', 'pending', 'rejected']).optional(),
  claimedAt: z.string().nullable().optional(),
  lastSeenAt: z.string().nullable().optional(),
  lastTelemetryAt: z.string().nullable().optional(),
  firmwareVersion: z.string().optional(),
  hardwareRevision: z.string().optional(),
});

export const UserDeviceSchema = z.union([
  DeviceSchema,
  MinimalDeviceMembershipSchema,
]);

export const UserDeviceListResponseSchema = z.array(UserDeviceSchema);

export const HealthCheckResponseSchema = z.object({
  status: z.string(),
  service: z.string().optional(),
  timestamp: z.string(),
  ingestHealthy: z.boolean(),
  mqtt: z.object({
    connected: z.boolean(),
    devicesSeen: z.number().int(),
  }),
  build: z.object({
    commit: z.string(),
    builtAt: z.string(),
  }),
});

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.any()).optional(),
  }),
});

export const RelayControlRequestSchema = z.object({
  relayState: RelayStateSchema,
});

export const RelayCommandRequestSchema = RelayControlRequestSchema;

export const RelayCommandResponseSchema = z.object({
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  relayState: RelayStateSchema,
  status: z.literal('confirmed'),
  latencyMs: z.number().int().min(0),
});

export const RelayCommandActorSchema = z.object({
  name: z.string().min(1),
  isYou: z.boolean(),
  role: z.enum(['owner', 'member']),
});

export const RelayCommandAuditItemSchema = z.object({
  id: z.string().uuid(),
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  actor: RelayCommandActorSchema,
  target: RelayStateSchema,
  status: z.enum(['requested', 'confirmed', 'timeout', 'failed']),
  createdAt: z.string(),
  resolvedAt: z.string().nullable().optional(),
});

export const RelayCommandAuditListResponseSchema = z.object({
  commands: z.array(RelayCommandAuditItemSchema),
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
