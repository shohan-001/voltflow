import { Logger } from 'pino';
import { VoltFlowSupabaseClient } from '../lib/supabase';

export interface RollupServiceOptions {
  supabase: VoltFlowSupabaseClient;
  intervalMs?: number;
  enabled?: boolean;
  logger?: any;
}

export class RollupService {
  private readonly supabase: VoltFlowSupabaseClient;
  private readonly intervalMs: number;
  private readonly enabled: boolean;
  private readonly logger?: any;

  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(options: RollupServiceOptions) {
    this.supabase = options.supabase;
    this.intervalMs = options.intervalMs ?? 60000;
    this.enabled = options.enabled ?? true;
    this.logger = options.logger;

    if (this.enabled) {
      this.startTimer();
    }
  }

  private startTimer(): void {
    this.timer = setInterval(() => {
      this.triggerRollup().catch(() => {});
    }, this.intervalMs);

    if (this.timer.unref) {
      this.timer.unref();
    }
  }

  public async triggerRollup(): Promise<void> {
    if (this.isRunning) {
      this.logger?.warn('Previous rollup RPC execution is still in progress; skipping tick');
      return;
    }

    this.isRunning = true;
    try {
      const { error } = await this.supabase.rpc('rollup_and_purge_readings');
      if (error) {
        this.logger?.error({ err: error }, 'Failed to execute rollup_and_purge_readings RPC');
      } else {
        this.logger?.debug('Telemetry rollup and 72-hour raw purge executed successfully');
      }

      // Purge alert events older than 90 days
      const { error: alertPurgeError } = await this.supabase.rpc('purge_old_alert_events');
      if (alertPurgeError) {
        this.logger?.debug({ err: alertPurgeError }, 'Optional purge_old_alert_events RPC not found or failed');
      }
    } catch (err) {
      this.logger?.error({ err }, 'Unexpected exception while running rollup RPC');
    } finally {
      this.isRunning = false;
    }
  }

  public close(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
