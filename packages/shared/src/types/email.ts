import { z } from 'zod';
import {
  AnnouncementAudienceSchema,
  AnnouncementCreatedResponseSchema,
  AnnouncementDryRunResponseSchema,
  AnnouncementItemSchema,
  CreateAnnouncementRequestSchema,
  ListAnnouncementsResponseSchema,
  NotificationPrefsSchema,
  UpdateNotificationPrefsSchema,
} from '../schemas/email.schema';

export type NotificationPrefs = z.infer<typeof NotificationPrefsSchema>;
export type UpdateNotificationPrefs = z.infer<typeof UpdateNotificationPrefsSchema>;
export type AnnouncementAudience = z.infer<typeof AnnouncementAudienceSchema>;
export type CreateAnnouncementRequest = z.infer<typeof CreateAnnouncementRequestSchema>;
export type AnnouncementDryRunResponse = z.infer<typeof AnnouncementDryRunResponseSchema>;
export type AnnouncementCreatedResponse = z.infer<typeof AnnouncementCreatedResponseSchema>;
export type AnnouncementItem = z.infer<typeof AnnouncementItemSchema>;
export type ListAnnouncementsResponse = z.infer<typeof ListAnnouncementsResponseSchema>;

export type EmailOutboxKind =
  | 'join_request_owner'
  | 'membership_approved'
  | 'membership_rejected'
  | 'membership_removed'
  | 'alert'
  | 'device_offline'
  | 'announcement';

export type EmailOutboxStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'skipped';

export interface EmailOutboxRow {
  id: string;
  userId: string;
  kind: EmailOutboxKind;
  payload: Record<string, any>;
  dedupeKey: string;
  status: EmailOutboxStatus;
  attempts: number;
  sendAfter: string;
  sentAt: string | null;
  errorCode: string | null;
  createdAt: string;
}
