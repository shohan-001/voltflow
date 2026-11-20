import { AlertEventItem, AlertKind, AlertEventSeverity } from '@smartmeter/shared';

export interface AlertKindMeta {
  kind: AlertKind;
  title: string;
  defaultSeverity: AlertEventSeverity;
  thresholdDisplay: string;
  unit: string;
  description: string;
  standardReference: string;
}

export const ALERT_METADATA: Record<AlertKind, AlertKindMeta> = {
  voltage_sag: {
    kind: 'voltage_sag',
    title: 'Voltage Sag',
    defaultSeverity: 'critical',
    thresholdDisplay: '< 207.00 V',
    unit: 'V',
    description: 'Grid RMS voltage dropped below the statutory excursion limit (-10%).',
    standardReference: 'CEB / LECO Grid Code (Nominal 230 V ±6%, Sag Trip < 207 V)',
  },
  voltage_surge: {
    kind: 'voltage_surge',
    title: 'Voltage Surge',
    defaultSeverity: 'critical',
    thresholdDisplay: '> 253.00 V',
    unit: 'V',
    description: 'Grid RMS voltage exceeded the statutory excursion limit (+10%).',
    standardReference: 'CEB / LECO Grid Code (Nominal 230 V ±6%, Surge Trip > 253 V)',
  },
  frequency_low: {
    kind: 'frequency_low',
    title: 'Low Grid Frequency',
    defaultSeverity: 'warning',
    thresholdDisplay: '< 49.50 Hz',
    unit: 'Hz',
    description: 'Grid operating frequency dropped below statutory tolerance (-1%).',
    standardReference: 'Sri Lanka Statutory Limit (50.00 Hz ±1%: 49.50 Hz - 50.50 Hz)',
  },
  frequency_high: {
    kind: 'frequency_high',
    title: 'High Grid Frequency',
    defaultSeverity: 'warning',
    thresholdDisplay: '> 50.50 Hz',
    unit: 'Hz',
    description: 'Grid operating frequency exceeded statutory tolerance (+1%).',
    standardReference: 'Sri Lanka Statutory Limit (50.00 Hz ±1%: 49.50 Hz - 50.50 Hz)',
  },
  overload_warning: {
    kind: 'overload_warning',
    title: 'Continuous Load Warning',
    defaultSeverity: 'warning',
    thresholdDisplay: '≥ 3,600.00 W',
    unit: 'W',
    description: 'Connected load reached continuous socket duty ceiling (90% capacity).',
    standardReference: 'CEB Standard 16 A / 230 V Single-Phase Socket Outlet Warning',
  },
  overload_critical: {
    kind: 'overload_critical',
    title: 'Critical Outlet Overload',
    defaultSeverity: 'critical',
    thresholdDisplay: '≥ 4,000.00 W',
    unit: 'W',
    description: 'Connected load reached maximum breaker tripping capacity (4 kW / 16 A).',
    standardReference: 'CEB Safe Operating Bounds (Maximum 4,000 W Continuous Load)',
  },
  current_high: {
    kind: 'current_high',
    title: 'High Circuit Current',
    defaultSeverity: 'warning',
    thresholdDisplay: '≥ 16.000 A',
    unit: 'A',
    description: 'RMS circuit current reached or exceeded 16.0 A rated socket capacity.',
    standardReference: 'BS 1363 / CEB 16 A Power Circuit Breaker Limit',
  },
  device_offline: {
    kind: 'device_offline',
    title: 'Device Offline',
    defaultSeverity: 'critical',
    thresholdDisplay: 'LWT Offline',
    unit: '',
    description: 'Meter disconnected from cloud broker; telemetry stream interrupted.',
    standardReference: 'MQTT Last Will & Testament Heartbeat Monitoring (30s Keepalive)',
  },
};

/**
 * Returns user-facing title for an alert kind.
 */
export function getAlertTitle(kind: AlertKind): string {
  return ALERT_METADATA[kind]?.title || kind.replace(/_/g, ' ');
}

/**
 * Returns formatted peak value with its physical engineering units.
 */
export function formatAlertPeakValue(kind: AlertKind, peakValue: number | null | undefined): string {
  if (kind === 'device_offline' || peakValue === null || peakValue === undefined) {
    return 'N/A';
  }

  switch (kind) {
    case 'voltage_sag':
    case 'voltage_surge':
      return `${peakValue.toFixed(2)} V`;
    case 'frequency_low':
    case 'frequency_high':
      return `${peakValue.toFixed(2)} Hz`;
    case 'overload_warning':
    case 'overload_critical':
      return `${peakValue.toFixed(2)} W`;
    case 'current_high':
      return `${peakValue.toFixed(3)} A`;
    default:
      return `${peakValue}`;
  }
}

/**
 * Returns formatted threshold with units for an alert kind.
 */
export function formatAlertThreshold(kind: AlertKind, threshold?: number): string {
  if (threshold !== undefined && threshold !== null) {
    switch (kind) {
      case 'voltage_sag':
        return `< ${threshold.toFixed(2)} V`;
      case 'voltage_surge':
        return `> ${threshold.toFixed(2)} V`;
      case 'frequency_low':
        return `< ${threshold.toFixed(2)} Hz`;
      case 'frequency_high':
        return `> ${threshold.toFixed(2)} Hz`;
      case 'overload_warning':
      case 'overload_critical':
        return `≥ ${threshold.toFixed(2)} W`;
      case 'current_high':
        return `≥ ${threshold.toFixed(3)} A`;
      case 'device_offline':
        return 'LWT Offline';
    }
  }
  return ALERT_METADATA[kind]?.thresholdDisplay || '—';
}

/**
 * Calculates human-readable duration between start and end (or current time if still open).
 */
export function formatAlertDuration(startedAt: string, endedAt: string | null): string {
  const start = new Date(startedAt).getTime();
  const end = endedAt ? new Date(endedAt).getTime() : Date.now();

  if (isNaN(start)) return '—';

  const diffSeconds = Math.max(0, Math.floor((end - start) / 1000));

  if (!endedAt) {
    if (diffSeconds < 60) return `Ongoing (${diffSeconds}s)`;
    const mins = Math.floor(diffSeconds / 60);
    const secs = diffSeconds % 60;
    return `Ongoing (${mins}m ${secs}s)`;
  }

  if (diffSeconds < 60) {
    return `${diffSeconds}s`;
  }
  const mins = Math.floor(diffSeconds / 60);
  const secs = diffSeconds % 60;
  if (mins < 60) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

/**
 * Formats ISO timestamp in user's local timezone.
 */
export function formatAlertLocalTime(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return isoString;

  // Format as: 2026-11-16 00:30:15
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const seconds = String(d.getSeconds()).padStart(2, '0');

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}
