import { Logger } from 'pino';

export type DropReason =
  | 'bad_topic'
  | 'bad_json'
  | 'schema'
  | 'id_mismatch'
  | 'unknown_device'
  | 'out_of_range'
  | 'too_large'
  | 'handler_error'
  | 'schema_not_migrated'
  | 'alert_engine_error';

export class IngestionDropCounters {
  private counts: Record<DropReason, number> = {
    bad_topic: 0,
    bad_json: 0,
    schema: 0,
    id_mismatch: 0,
    unknown_device: 0,
    out_of_range: 0,
    too_large: 0,
    handler_error: 0,
    schema_not_migrated: 0,
    alert_engine_error: 0,
  };

  private previousReported: Record<DropReason, number> = {
    bad_topic: 0,
    bad_json: 0,
    schema: 0,
    id_mismatch: 0,
    unknown_device: 0,
    out_of_range: 0,
    too_large: 0,
    handler_error: 0,
    schema_not_migrated: 0,
    alert_engine_error: 0,
  };

  private reportTimer: NodeJS.Timeout | null = null;
  private readonly logger?: any;

  constructor(logger?: any, reportIntervalMs = 60000) {
    this.logger = logger;
    this.reportTimer = setInterval(() => {
      this.logSummary();
    }, reportIntervalMs);

    if (this.reportTimer.unref) {
      this.reportTimer.unref();
    }
  }

  public increment(reason: DropReason): void {
    this.counts[reason]++;
  }

  public get(reason: string): number {
    const snapshot = this.getSnapshot();
    return snapshot[reason] ?? (this.counts as any)[reason] ?? 0;
  }

  public getCounts(): Readonly<Record<DropReason, number>> {
    return { ...this.counts };
  }

  public getSnapshot(): Record<string, number> {
    return {
      ...this.counts,
      payload_device_id_mismatch: this.counts.id_mismatch,
      malformed_json: this.counts.bad_json,
      payload_too_large: this.counts.too_large,
      invalid_topic: this.counts.bad_topic,
    };
  }

  public getDeltaSinceLastReport(): Record<DropReason, number> {
    const delta: Record<DropReason, number> = {
      bad_topic: this.counts.bad_topic - this.previousReported.bad_topic,
      bad_json: this.counts.bad_json - this.previousReported.bad_json,
      schema: this.counts.schema - this.previousReported.schema,
      id_mismatch: this.counts.id_mismatch - this.previousReported.id_mismatch,
      unknown_device: this.counts.unknown_device - this.previousReported.unknown_device,
      out_of_range: this.counts.out_of_range - this.previousReported.out_of_range,
      too_large: this.counts.too_large - this.previousReported.too_large,
      handler_error: this.counts.handler_error - this.previousReported.handler_error,
      schema_not_migrated: this.counts.schema_not_migrated - this.previousReported.schema_not_migrated,
      alert_engine_error: this.counts.alert_engine_error - this.previousReported.alert_engine_error,
    };
    return delta;
  }

  public logSummary(): void {
    const delta = this.getDeltaSinceLastReport();
    const totalDropped = Object.values(delta).reduce((a, b) => a + b, 0);

    if (totalDropped > 0) {
      this.logger?.warn(
        { drops: delta, totalDroppedInWindow: totalDropped },
        'MQTT Ingestion drop summary (last 60s)'
      );
      this.previousReported = { ...this.counts };
    }
  }

  public close(): void {
    if (this.reportTimer) {
      clearInterval(this.reportTimer);
      this.reportTimer = null;
    }
  }
}
