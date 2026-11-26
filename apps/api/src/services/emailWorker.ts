import { VoltFlowSupabaseClient } from '../lib/supabase';
import {
  renderAlert,
  renderAnnouncement,
  renderDeviceOffline,
  renderJoinRequestDigest,
  renderMembershipApproved,
  renderMembershipRejected,
  renderMembershipRemoved,
  EmailContent,
} from './emailTemplates';

export interface EmailWorkerOptions {
  supabase: VoltFlowSupabaseClient;
  logger?: any;
  emailEnabled?: boolean;
  resendApiKey?: string;
  emailFrom?: string;
  appBaseUrl?: string;
  dailyCap?: number;
  userDailyCap?: number;
  pollIntervalMs?: number;
  fetchFn?: typeof fetch;
  now?: () => Date;
  config?: {
    enabled?: boolean;
    resendApiKey?: string;
    emailFrom?: string;
    appBaseUrl?: string;
    emailDailyCap?: number;
    emailPerUserDailyCap?: number;
  };
}

export class EmailWorker {
  private readonly supabase: VoltFlowSupabaseClient;
  private readonly logger?: any;
  private readonly emailEnabled: boolean;
  private readonly resendApiKey?: string;
  private readonly emailFrom: string;
  private readonly appBaseUrl: string;
  private readonly dailyCap: number;
  private readonly userDailyCap: number;
  private readonly pollIntervalMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly now: () => Date;

  private timer?: NodeJS.Timeout;
  private isRunning = false;
  private isProcessing = false;

  // In-memory counters for UTC daily tracking (flushed/reset each UTC day)
  private currentUtcDay = '';
  private totalDailySent = 0;
  private userDailySent = new Map<string, number>();

  constructor(options: EmailWorkerOptions) {
    this.supabase = options.supabase;
    this.logger = options.logger;
    this.emailEnabled = options.emailEnabled ?? options.config?.enabled ?? false;
    this.resendApiKey = options.resendApiKey ?? options.config?.resendApiKey;
    this.emailFrom = options.emailFrom ?? options.config?.emailFrom ?? 'VoltFlow <notifications@voltflow.isharaka.tech>';
    this.appBaseUrl = options.appBaseUrl ?? options.config?.appBaseUrl ?? 'http://localhost:5173';
    this.dailyCap = options.dailyCap ?? options.config?.emailDailyCap ?? 80;
    this.userDailyCap = options.userDailyCap ?? options.config?.emailPerUserDailyCap ?? 10;
    this.pollIntervalMs = options.pollIntervalMs ?? 5000;
    this.fetchFn = options.fetchFn ?? globalThis.fetch;
    this.now = options.now ?? (() => new Date());
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;

    if (!this.emailEnabled) {
      this.logger?.info('Email worker initialized with email disabled (EMAIL_ENABLED=false)');
      return;
    }

    this.timer = setInterval(() => {
      this.processQueue().catch((err) => {
        this.logger?.error({ err: err?.message || String(err) }, 'Error in email worker processQueue');
      });
    }, this.pollIntervalMs);

    if (this.timer.unref) {
      this.timer.unref();
    }
  }

  public close(): void {
    this.isRunning = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  public stop(): void {
    this.close();
  }

  public async processOutboxBatch(): Promise<number> {
    return this.processQueue();
  }

  /**
   * Resets UTC day counters when the day changes.
   */
  private checkDayRollover(now: Date): void {
    const utcDay = now.toISOString().slice(0, 10);
    if (utcDay !== this.currentUtcDay) {
      this.currentUtcDay = utcDay;
      this.totalDailySent = 0;
      this.userDailySent.clear();
    }
  }

  /**
   * Main work loop: processes queued outbox rows.
   */
  public async processQueue(): Promise<number> {
    if (!this.emailEnabled) {
      return 0;
    }

    if (this.isProcessing) {
      return 0;
    }

    this.isProcessing = true;
    let processedCount = 0;

    try {
      const now = this.now();
      this.checkDayRollover(now);

      // Fetch queued rows whose send_after <= now()
      const { data: rows, error } = await this.supabase
        .from('email_outbox')
        .select('*')
        .eq('status', 'queued')
        .lte('send_after', now.toISOString())
        .order('created_at', { ascending: true })
        .limit(20);

      if (error) {
        this.logger?.error({ code: error.code, message: error.message }, 'Failed to query email_outbox');
        return 0;
      }

      if (!rows || rows.length === 0) {
        return 0;
      }

      // Sort rows so critical items take priority in queue
      const sortedRows = [...rows].sort((a, b) => {
        const isCriticalA = this.isCriticalItem(a);
        const isCriticalB = this.isCriticalItem(b);
        if (isCriticalA && !isCriticalB) return -1;
        if (!isCriticalA && isCriticalB) return 1;
        return 0;
      });

      for (const row of sortedRows) {
        const sent = await this.processRow(row);
        if (sent) {
          processedCount++;
          // Rate-limiting: at most 2 requests/sec -> delay 500ms between sends
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    } finally {
      this.isProcessing = false;
    }

    return processedCount;
  }

  private isCriticalItem(row: any): boolean {
    if (row.kind === 'alert' && row.payload?.severity === 'critical') {
      return true;
    }
    if (row.kind === 'announcement' && row.payload?.important === true) {
      return true;
    }
    return false;
  }

  /**
   * Processes a single outbox row.
   */
  private async processRow(row: any): Promise<boolean> {
    const isCritical = this.isCriticalItem(row);
    const userId = row.user_id;

    // 1. Check user notification preferences
    const prefAllowed = await this.checkUserPreference(userId, row.kind, row.payload);
    if (!prefAllowed) {
      await this.markSkipped(row.id, 'PREF_DISABLED');
      return false;
    }

    // 2. Check Daily Cap (unless critical alert)
    if (!isCritical && this.totalDailySent >= this.dailyCap) {
      this.logger?.warn(
        { outboxId: row.id, dailyCap: this.dailyCap },
        'Daily email quota cap reached; skipping non-critical email'
      );
      await this.markSkipped(row.id, 'DAILY_CAP_EXCEEDED');
      return false;
    }

    // 3. Check Per-User Daily Cap (unless critical alert)
    const userCount = this.userDailySent.get(userId) || 0;
    if (!isCritical && userCount >= this.userDailyCap) {
      this.logger?.warn(
        { outboxId: row.id, userId, userDailyCap: this.userDailyCap },
        'Per-user daily email cap reached; skipping email'
      );
      await this.markSkipped(row.id, 'USER_DAILY_CAP_EXCEEDED');
      return false;
    }

    // 4. Resolve recipient email via Supabase Admin API
    const recipientEmail = await this.resolveUserEmail(userId);
    if (!recipientEmail) {
      this.logger?.warn({ outboxId: row.id, userId }, 'Recipient user email not found; marking failed');
      await this.markFailed(row.id, 'USER_NOT_FOUND', row.attempts + 1);
      return false;
    }

    // 5. Render Template Content
    const content = this.renderContent(row.kind, row.payload, row.created_at);
    if (!content) {
      await this.markFailed(row.id, 'UNKNOWN_TEMPLATE_KIND', row.attempts + 1);
      return false;
    }

    // 6. Send via Resend HTTP API
    const result = await this.sendViaResend(recipientEmail, content);

    if (result.success) {
      await this.markSent(row.id);
      this.totalDailySent++;
      this.userDailySent.set(userId, userCount + 1);
      this.logger?.info({ kind: row.kind, result: 'sent' }, 'Email delivered');
      return true;
    }

    this.logger?.warn({ kind: row.kind, result: result.errorCode || 'failed' }, 'Email delivery attempt failed');

    // 7. Handle Failure / Retry
    const nextAttempts = (row.attempts || 0) + 1;
    if (result.permanent || nextAttempts >= 5) {
      await this.markFailed(row.id, result.errorCode, nextAttempts);
    } else {
      // Exponential backoff: 60s, 120s, 240s, 480s
      const backoffSec = 60 * Math.pow(2, row.attempts || 0);
      const nextSend = new Date(this.now().getTime() + backoffSec * 1000);
      await this.scheduleRetry(row.id, nextSend, nextAttempts, result.errorCode);
    }

    return false;
  }

  /**
   * Checks whether the user's preferences permit this email kind.
   */
  private async checkUserPreference(
    userId: string,
    kind: string,
    payload: Record<string, any>
  ): Promise<boolean> {
    // Important announcements always deliver regardless of preference
    if (kind === 'announcement' && payload?.important === true) {
      return true;
    }

    const { data: prefs, error } = await this.supabase
      .from('notification_prefs')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      // If error querying prefs, default to permitted
      return true;
    }

    // If no row exists, defaults apply (all true except alerts_warning is false)
    if (!prefs) {
      if (kind === 'alert' && payload?.severity === 'warning') {
        return false;
      }
      return true;
    }

    switch (kind) {
      case 'join_request_owner':
        return prefs.join_requests ?? true;
      case 'membership_approved':
      case 'membership_rejected':
      case 'membership_removed':
        return prefs.membership_decisions ?? true;
      case 'alert':
        if (payload?.severity === 'critical') {
          return prefs.alerts_critical ?? true;
        }
        return prefs.alerts_warning ?? false;
      case 'device_offline':
        return prefs.offline_alerts ?? true;
      case 'announcement':
        return prefs.announcements ?? true;
      default:
        return true;
    }
  }

  /**
   * Resolves recipient email from Supabase Admin.
   */
  private async resolveUserEmail(userId: string): Promise<string | null> {
    try {
      const { data, error } = await this.supabase.auth.admin.getUserById(userId);
      if (error || !data?.user?.email) {
        return null;
      }
      return data.user.email;
    } catch {
      return null;
    }
  }

  /**
   * Renders the email content for a given kind and payload.
   */
  private renderContent(kind: string, p: Record<string, any>, createdAt?: string): EmailContent | null {
    switch (kind) {
      case 'join_request_owner':
        return renderJoinRequestDigest({
          deviceName: p.deviceName || p.deviceId,
          waitingCount: p.waitingCount || 1,
          appBaseUrl: this.appBaseUrl,
        });
      case 'membership_approved':
        return renderMembershipApproved({
          deviceName: p.deviceName || p.deviceId,
          appBaseUrl: this.appBaseUrl,
        });
      case 'membership_rejected':
        return renderMembershipRejected({
          deviceName: p.deviceName || p.deviceId,
          appBaseUrl: this.appBaseUrl,
        });
      case 'membership_removed':
        return renderMembershipRemoved({
          deviceName: p.deviceName || p.deviceId,
          appBaseUrl: this.appBaseUrl,
        });
      case 'alert':
        return renderAlert({
          deviceName: p.deviceName || p.deviceId,
          kindTitle: (p.kind || 'Excursion').replace(/_/g, ' '),
          severity: p.severity || 'warning',
          message: p.message || 'Statutory excursion detected',
          startedAt: p.startedAt || createdAt || new Date().toISOString(),
          valueWithUnit: p.valueWithUnit,
          thresholdWithUnit: p.thresholdWithUnit,
          timeZone: p.timeZone,
          appBaseUrl: this.appBaseUrl,
        });
      case 'device_offline':
        return renderDeviceOffline({
          deviceName: p.deviceName || p.deviceId,
          detectedAt: p.detectedAt || createdAt,
          timeZone: p.timeZone,
          appBaseUrl: this.appBaseUrl,
        });
      case 'announcement':
        return renderAnnouncement({
          subject: p.subject || 'Announcement',
          body: p.body || '',
          important: p.important === true,
          sentAt: p.sentAt || createdAt,
          timeZone: p.timeZone,
          appBaseUrl: this.appBaseUrl,
        });
      default:
        return null;
    }
  }

  /**
   * Calls the Resend HTTP API.
   * Never logs recipient email in bulk or API key.
   */
  private async sendViaResend(
    toEmail: string,
    content: EmailContent
  ): Promise<{ success: boolean; permanent?: boolean; errorCode?: string }> {
    if (!this.resendApiKey) {
      return { success: false, permanent: true, errorCode: 'MISSING_API_KEY' };
    }

    try {
      const response = await this.fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.emailFrom,
          to: [toEmail],
          subject: content.subject,
          text: content.text,
          html: content.html,
          ...(content.headers ? { headers: content.headers } : {}),
        }),
        signal: AbortSignal.timeout(10000), // 10 s timeout
      });

      if (response.ok) {
        return { success: true };
      }

      const status = response.status;
      // 4xx errors other than 429 are permanent client errors (e.g. invalid sender, domain not verified)
      const permanent = status >= 400 && status < 500 && status !== 429;
      return { success: false, permanent, errorCode: `HTTP_${status}` };
    } catch (err: any) {
      const isTimeout = err?.name === 'TimeoutError' || err?.message?.includes('timeout');
      return {
        success: false,
        permanent: false,
        errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
      };
    }
  }

  private async markSent(id: string): Promise<void> {
    await this.supabase
      .from('email_outbox')
      .update({
        status: 'sent',
        sent_at: this.now().toISOString(),
        error_code: null,
      })
      .eq('id', id);
  }

  private async markSkipped(id: string, reason: string): Promise<void> {
    await this.supabase
      .from('email_outbox')
      .update({
        status: 'skipped',
        error_code: reason,
      })
      .eq('id', id);
  }

  private async markFailed(id: string, errorCode?: string, attempts = 1): Promise<void> {
    await this.supabase
      .from('email_outbox')
      .update({
        status: 'failed',
        attempts,
        error_code: errorCode || 'FAILED',
      })
      .eq('id', id);
  }

  private async scheduleRetry(
    id: string,
    nextSend: Date,
    attempts: number,
    errorCode?: string
  ): Promise<void> {
    await this.supabase
      .from('email_outbox')
      .update({
        status: 'queued',
        send_after: nextSend.toISOString(),
        attempts,
        error_code: errorCode,
      })
      .eq('id', id);
  }
}
