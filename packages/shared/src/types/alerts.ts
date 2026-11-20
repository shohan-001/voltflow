export type AlertKind =
  | 'voltage_sag'
  | 'voltage_surge'
  | 'frequency_low'
  | 'frequency_high'
  | 'overload_warning'
  | 'overload_critical'
  | 'current_high'
  | 'device_offline';

export type AlertEventSeverity = 'warning' | 'critical';

export interface AlertEventItem {
  id: string;
  deviceId: string;
  kind: AlertKind;
  severity: AlertEventSeverity;
  startedAt: string;
  endedAt: string | null;
  peakValue: number;
  threshold: number;
  message: string;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
}

export type AlertStatusFilter = 'open' | 'closed' | 'all';

export interface ListAlertsQuery {
  status?: AlertStatusFilter;
  limit?: number;
}

export interface ListAlertsResponse {
  alerts: AlertEventItem[];
}

export interface AckAlertResponse {
  alert: AlertEventItem;
  message: string;
}
