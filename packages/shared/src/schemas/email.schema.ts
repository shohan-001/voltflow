import { z } from 'zod';

export const NotificationPrefsSchema = z.object({
  joinRequests: z.boolean().default(true),
  membershipDecisions: z.boolean().default(true),
  alertsCritical: z.boolean().default(true),
  alertsWarning: z.boolean().default(false),
  offlineAlerts: z.boolean().default(true),
  announcements: z.boolean().default(true),
  updatedAt: z.string().optional(),
});

export const UpdateNotificationPrefsSchema = z
  .object({
    joinRequests: z.boolean().optional(),
    membershipDecisions: z.boolean().optional(),
    alertsCritical: z.boolean().optional(),
    alertsWarning: z.boolean().optional(),
    offlineAlerts: z.boolean().optional(),
    announcements: z.boolean().optional(),
  })
  .strict('Unknown fields are not allowed')
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one preference must be provided for update',
  });

export const AnnouncementAudienceSchema = z.enum(['all', 'owners', 'device']);

export const CreateAnnouncementRequestSchema = z
  .object({
    subject: z
      .string()
      .trim()
      .min(1, 'Subject is required')
      .max(120, 'Subject cannot exceed 120 characters'),
    body: z
      .string()
      .trim()
      .min(1, 'Body is required')
      .max(2000, 'Body cannot exceed 2000 characters'),
    audience: AnnouncementAudienceSchema,
    deviceId: z
      .string()
      .regex(/^[0-9a-f]{12}$/i, 'Device ID must be 12 hex characters')
      .optional()
      .nullable(),
    important: z.boolean().default(false),
    confirm: z.boolean().default(false),
  })
  .refine(
    (data) => {
      if (data.audience === 'device' && !data.deviceId) {
        return false;
      }
      return true;
    },
    { message: 'deviceId is required when audience is "device"', path: ['deviceId'] }
  );

export const AnnouncementDryRunResponseSchema = z.object({
  dryRun: z.literal(true),
  recipientCount: z.number().int().min(0),
  estimatedDaysToDeliver: z.number().int().min(0),
});

export const AnnouncementCreatedResponseSchema = z.object({
  announcementId: z.string().uuid(),
  recipientCount: z.number().int().min(0),
  status: z.literal('queued'),
});

export const AnnouncementItemSchema = z.object({
  id: z.string().uuid(),
  createdBy: z.string().uuid(),
  subject: z.string(),
  body: z.string(),
  audience: AnnouncementAudienceSchema,
  deviceId: z.string().nullable().optional(),
  important: z.boolean(),
  createdAt: z.string(),
  recipientCount: z.number().int(),
  deliveredCount: z.number().int(),
  failedCount: z.number().int(),
  pendingCount: z.number().int(),
});

export const ListAnnouncementsResponseSchema = z.object({
  announcements: z.array(AnnouncementItemSchema),
});
