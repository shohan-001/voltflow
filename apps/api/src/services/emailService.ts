import { VoltFlowSupabaseClient } from '../lib/supabase';
import { EmailOutboxKind } from '@smartmeter/shared';

export interface EmailServiceOptions {
  supabase: VoltFlowSupabaseClient;
  logger?: any;
}

export class EmailService {
  private readonly supabase: VoltFlowSupabaseClient;
  private readonly logger?: any;

  constructor(options: EmailServiceOptions) {
    this.supabase = options.supabase;
    this.logger = options.logger;
  }

  /**
   * Safe helper to enqueue an email outbox row.
   * Catches errors so callers are never blocked if the outbox insert fails.
   */
  public async enqueueOutbox(params: {
    userId: string;
    kind: EmailOutboxKind;
    payload: Record<string, any>;
    dedupeKey: string;
    sendAfter?: Date;
  }): Promise<boolean> {
    try {
      const { error } = await this.supabase.from('email_outbox').insert({
        user_id: params.userId,
        kind: params.kind,
        payload: params.payload,
        dedupe_key: params.dedupeKey,
        status: 'queued',
        send_after: (params.sendAfter || new Date()).toISOString(),
      });

      if (error) {
        // Postgres unique violation error code 23505 indicates already enqueued (deduped)
        if (error.code === '23505') {
          this.logger?.debug(
            { dedupeKey: params.dedupeKey, kind: params.kind },
            'Email outbox item skipped due to dedupe_key'
          );
          return false;
        }
        this.logger?.error(
          { code: error.code, message: error.message, kind: params.kind },
          'Failed to insert email outbox row'
        );
        return false;
      }
      return true;
    } catch (err: any) {
      this.logger?.error(
        { err: err instanceof Error ? err.message : String(err), kind: params.kind },
        'Unexpected exception enqueuing email outbox row'
      );
      return false;
    }
  }

  /**
   * Enqueues a coalesced join request digest for an outlet owner.
   * At most one email per owner per device per 10-minute window.
   */
  public async enqueueJoinRequestDigest(params: {
    ownerId: string;
    deviceId: string;
    deviceName: string;
    waitingCount: number;
  }): Promise<boolean> {
    const bucket = Math.floor(Date.now() / (10 * 60 * 1000));
    const dedupeKey = `join_digest:${params.ownerId}:${params.deviceId.toLowerCase()}:${bucket}`;

    return this.enqueueOutbox({
      userId: params.ownerId,
      kind: 'join_request_owner',
      payload: {
        deviceId: params.deviceId.toLowerCase(),
        deviceName: params.deviceName,
        waitingCount: params.waitingCount,
      },
      dedupeKey,
    });
  }

  /**
   * Enqueues a membership decision notification (approved, rejected, or removed).
   */
  public async enqueueMembershipDecision(params: {
    userId: string;
    deviceId: string;
    deviceName: string;
    decision: 'approved' | 'rejected' | 'removed';
  }): Promise<boolean> {
    const kindMap = {
      approved: 'membership_approved' as const,
      rejected: 'membership_rejected' as const,
      removed: 'membership_removed' as const,
    };
    const kind = kindMap[params.decision];
    const dedupeKey = `member_${params.decision}:${params.userId}:${params.deviceId.toLowerCase()}:${Date.now()}`;

    return this.enqueueOutbox({
      userId: params.userId,
      kind,
      payload: {
        deviceId: params.deviceId.toLowerCase(),
        deviceName: params.deviceName,
      },
      dedupeKey,
    });
  }

  /**
   * Enqueues a grid excursion or safety alert notification.
   * Rate limited: at most one per kind per device per user per 30 minutes.
   */
  public async enqueueAlert(params: {
    userId: string;
    deviceId: string;
    deviceName: string;
    alert: {
      id: string;
      kind: string;
      severity: 'critical' | 'warning';
      message: string;
      startedAt: string;
    };
  }): Promise<boolean> {
    const bucket = Math.floor(Date.now() / (30 * 60 * 1000));
    const dedupeKey = `alert:${params.userId}:${params.deviceId.toLowerCase()}:${params.alert.kind}:${bucket}`;

    return this.enqueueOutbox({
      userId: params.userId,
      kind: 'alert',
      payload: {
        deviceId: params.deviceId.toLowerCase(),
        deviceName: params.deviceName,
        alertId: params.alert.id,
        kind: params.alert.kind,
        severity: params.alert.severity,
        message: params.alert.message,
        startedAt: params.alert.startedAt,
      },
      dedupeKey,
    });
  }

  /**
   * Enqueues a device offline notification (sent once per outage event).
   */
  public async enqueueDeviceOffline(params: {
    userId: string;
    deviceId: string;
    deviceName: string;
    eventId: string;
  }): Promise<boolean> {
    const dedupeKey = `device_offline:${params.userId}:${params.deviceId.toLowerCase()}:${params.eventId}`;

    return this.enqueueOutbox({
      userId: params.userId,
      kind: 'device_offline',
      payload: {
        deviceId: params.deviceId.toLowerCase(),
        deviceName: params.deviceName,
        eventId: params.eventId,
      },
      dedupeKey,
    });
  }

  /**
   * Enqueues an announcement notification.
   */
  public async enqueueAnnouncement(params: {
    announcementId: string;
    userId: string;
    subject: string;
    body: string;
    important: boolean;
  }): Promise<boolean> {
    const dedupeKey = `announcement:${params.announcementId}:${params.userId}`;

    return this.enqueueOutbox({
      userId: params.userId,
      kind: 'announcement',
      payload: {
        announcementId: params.announcementId,
        subject: params.subject,
        body: params.body,
        important: params.important,
      },
      dedupeKey,
    });
  }
}
