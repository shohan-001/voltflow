/**
 * VoltFlow Telemetry History & RPC Service
 * Handles Supabase RPC `get_history` querying, bucket resolution selection,
 * interval energy delta calculations, CSV export with formula injection defense,
 * and grid quality compliance analysis.
 */

export type HistoryBucket = '1m' | '5m' | '1h' | '1d';

export interface HistoryRow {
  bucket: string;
  voltage_avg: number | null;
  voltage_min: number | null;
  voltage_max: number | null;
  current_avg: number | null;
  current_min: number | null;
  current_max: number | null;
  active_power_avg: number | null;
  active_power_min: number | null;
  active_power_max: number | null;
  apparent_power_avg: number | null;
  reactive_power_avg: number | null;
  power_factor_avg: number | null;
  frequency_avg: number | null;
  active_energy_last: number | null;
  reactive_energy_last: number | null;
  sample_count: number;
}

/**
 * Exact server-enforced limits for `get_history` in PostgreSQL.
 * Exceeding these limits causes the stored function to raise an EXCEPTION.
 */
export const BUCKET_LIMITS_MS: Record<HistoryBucket, number> = {
  '1m': 3 * 24 * 3600 * 1000, // 3 days
  '5m': 14 * 24 * 3600 * 1000, // 14 days
  '1h': 90 * 24 * 3600 * 1000, // 90 days
  '1d': Infinity,
};

export const BUCKET_INTERVAL_SEC: Record<HistoryBucket, number> = {
  '1m': 60,
  '5m': 300,
  '1h': 3600,
  '1d': 86400,
};

/**
 * Automatically chooses the optimal bucket based on the requested date range
 * so that server limits are never exceeded:
 * - Up to 3 hours: '1m'
 * - Up to 24 hours & 7 days: '5m'
 * - 30 days & 90 days: '1h'
 * - Longer: '1d'
 */
export function selectBucketForRange(from: Date, to: Date): HistoryBucket {
  const durationMs = Math.max(0, to.getTime() - from.getTime());
  const durationHours = durationMs / (3600 * 1000);
  const durationDays = durationHours / 24;

  if (durationHours <= 3) {
    return '1m';
  }
  if (durationDays <= 7) {
    return '5m';
  }
  if (durationDays <= 90) {
    return '1h';
  }
  return '1d';
}

/**
 * Validates and ensures the requested bucket does not exceed the server limits.
 * If 'auto' or invalid for range, downgrades to a safe bucket.
 */
export function getSafeBucket(
  requestedBucket: HistoryBucket | 'auto',
  from: Date,
  to: Date
): HistoryBucket {
  if (requestedBucket === 'auto') {
    return selectBucketForRange(from, to);
  }

  const durationMs = Math.max(0, to.getTime() - from.getTime());
  const maxAllowed = BUCKET_LIMITS_MS[requestedBucket];

  if (durationMs > maxAllowed) {
    // Downgrade to finest bucket that accommodates this range
    if (durationMs <= BUCKET_LIMITS_MS['5m']) return '5m';
    if (durationMs <= BUCKET_LIMITS_MS['1h']) return '1h';
    return '1d';
  }

  return requestedBucket;
}

/**
 * Formats a user-facing resolution label.
 */
export function formatBucketLabel(bucket: HistoryBucket): string {
  switch (bucket) {
    case '1m':
      return '1-minute rollup';
    case '5m':
      return '5-minute rollup';
    case '1h':
      return '1-hour rollup';
    case '1d':
      return '1-day rollup';
  }
}

/**
 * Maps PostgreSQL and Supabase errors to human-readable strings.
 */
export function mapHistoryError(err: unknown, userStatus?: string): string {
  if (userStatus === 'pending') {
    return 'Your device membership is pending approval from the owner.';
  }
  if (userStatus === 'rejected') {
    return 'You are not an approved member of this device. Please request access or contact the device owner.';
  }
  if (!err) return 'An unknown error occurred while retrieving history.';
  const msg = (err as any)?.message || (err as any)?.error_description || String(err);

  if (/range too large/i.test(msg)) {
    return 'The requested time range is too large for the selected resolution. Please choose a coarser resolution or narrower range.';
  }
  if (/invalid time range/i.test(msg) || /must be strictly before/i.test(msg)) {
    return 'Start time must be strictly before end time.';
  }
  if (/invalid bucket/i.test(msg)) {
    return 'Invalid bucket resolution requested. Supported values are 1m, 5m, 1h, and 1d.';
  }
  if (/permission denied|not authorized|jwt|401|403|rls/i.test(msg)) {
    return 'You are not an approved member of this device. Please request access or contact the device owner.';
  }
  return msg;
}

/**
 * Executes the `get_history` RPC call on Supabase with the active session.
 */
export async function fetchHistoryRpc(
  supabaseClient: any,
  params: {
    deviceId: string;
    from: Date;
    to: Date;
    bucket: HistoryBucket;
    userStatus?: string;
  }
): Promise<HistoryRow[]> {
  const { data, error } = await supabaseClient.rpc('get_history', {
    p_device: params.deviceId,
    p_from: params.from.toISOString(),
    p_to: params.to.toISOString(),
    p_bucket: params.bucket,
  });

  if (error) {
    throw new Error(mapHistoryError(error, params.userStatus));
  }

  if (!Array.isArray(data)) {
    return [];
  }

  return data.map((item: any): HistoryRow => ({
    bucket: item.bucket,
    voltage_avg: item.voltage_avg !== null ? Number(item.voltage_avg) : null,
    voltage_min: item.voltage_min !== null ? Number(item.voltage_min) : null,
    voltage_max: item.voltage_max !== null ? Number(item.voltage_max) : null,
    current_avg: item.current_avg !== null ? Number(item.current_avg) : null,
    current_min: item.current_min !== null ? Number(item.current_min) : null,
    current_max: item.current_max !== null ? Number(item.current_max) : null,
    active_power_avg: item.active_power_avg !== null ? Number(item.active_power_avg) : null,
    active_power_min: item.active_power_min !== null ? Number(item.active_power_min) : null,
    active_power_max: item.active_power_max !== null ? Number(item.active_power_max) : null,
    apparent_power_avg: item.apparent_power_avg !== null ? Number(item.apparent_power_avg) : null,
    // PZEM-004T measures reactive power magnitude only (never signed)
    reactive_power_avg:
      item.reactive_power_avg !== null ? Math.abs(Number(item.reactive_power_avg)) : null,
    power_factor_avg: item.power_factor_avg !== null ? Number(item.power_factor_avg) : null,
    frequency_avg: item.frequency_avg !== null ? Number(item.frequency_avg) : null,
    active_energy_last: item.active_energy_last !== null ? Number(item.active_energy_last) : null,
    reactive_energy_last:
      item.reactive_energy_last !== null ? Number(item.reactive_energy_last) : null,
    sample_count: Number(item.sample_count) || 0,
  }));
}

/**
 * Downsamples data if rows exceed maxPoints (default 1500),
 * preserving min and max extremes so voltage sags/surges or power spikes are never lost.
 */
export function downsampleHistory(rows: HistoryRow[], maxPoints = 1500): HistoryRow[] {
  if (rows.length <= maxPoints || maxPoints <= 0) return rows;

  const result: HistoryRow[] = [];
  const chunkSize = rows.length / maxPoints;

  for (let i = 0; i < maxPoints; i++) {
    const start = Math.floor(i * chunkSize);
    const end = Math.min(rows.length, Math.floor((i + 1) * chunkSize));
    if (start >= end) continue;

    const chunk = rows.slice(start, end);
    const midRow = chunk[Math.floor(chunk.length / 2)];

    const voltAvgs = chunk.map((r) => r.voltage_avg).filter((v): v is number => v !== null);
    const voltMins = chunk.map((r) => r.voltage_min).filter((v): v is number => v !== null);
    const voltMaxs = chunk.map((r) => r.voltage_max).filter((v): v is number => v !== null);

    const currAvgs = chunk.map((r) => r.current_avg).filter((v): v is number => v !== null);
    const currMins = chunk.map((r) => r.current_min).filter((v): v is number => v !== null);
    const currMaxs = chunk.map((r) => r.current_max).filter((v): v is number => v !== null);

    const pwrAvgs = chunk.map((r) => r.active_power_avg).filter((v): v is number => v !== null);
    const pwrMins = chunk.map((r) => r.active_power_min).filter((v): v is number => v !== null);
    const pwrMaxs = chunk.map((r) => r.active_power_max).filter((v): v is number => v !== null);

    const appAvgs = chunk.map((r) => r.apparent_power_avg).filter((v): v is number => v !== null);
    const reactAvgs = chunk.map((r) => r.reactive_power_avg).filter((v): v is number => v !== null);
    const pfAvgs = chunk.map((r) => r.power_factor_avg).filter((v): v is number => v !== null);
    const freqAvgs = chunk.map((r) => r.frequency_avg).filter((v): v is number => v !== null);

    const lastActiveEnergy =
      [...chunk].reverse().find((r) => r.active_energy_last !== null)?.active_energy_last ?? null;
    const lastReactiveEnergy =
      [...chunk].reverse().find((r) => r.reactive_energy_last !== null)?.reactive_energy_last ?? null;

    const totalSamples = chunk.reduce((sum, r) => sum + (Number(r.sample_count) || 0), 0);
    const avgOf = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

    result.push({
      bucket: midRow.bucket,
      voltage_avg: avgOf(voltAvgs),
      voltage_min: voltMins.length ? Math.min(...voltMins) : null,
      voltage_max: voltMaxs.length ? Math.max(...voltMaxs) : null,
      current_avg: avgOf(currAvgs),
      current_min: currMins.length ? Math.min(...currMins) : null,
      current_max: currMaxs.length ? Math.max(...currMaxs) : null,
      active_power_avg: avgOf(pwrAvgs),
      active_power_min: pwrMins.length ? Math.min(...pwrMins) : null,
      active_power_max: pwrMaxs.length ? Math.max(...pwrMaxs) : null,
      apparent_power_avg: avgOf(appAvgs),
      reactive_power_avg: avgOf(reactAvgs),
      power_factor_avg: avgOf(pfAvgs),
      frequency_avg: avgOf(freqAvgs),
      active_energy_last: lastActiveEnergy,
      reactive_energy_last: lastReactiveEnergy,
      sample_count: totalSamples,
    });
  }

  return result;
}

/**
 * Inserts explicit null records whenever consecutive timestamps indicate missing telemetry
 * (> 1.75 * bucket interval). In uPlot, series with null values render as gaps without
 * interpolating across offline intervals.
 */
export function insertGapsIntoHistory(rows: HistoryRow[], bucket: HistoryBucket): HistoryRow[] {
  if (rows.length < 2) return rows;
  const intervalSec = BUCKET_INTERVAL_SEC[bucket];
  const thresholdSec = intervalSec * 1.75;
  const out: HistoryRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    const current = rows[i];
    out.push(current);

    if (i < rows.length - 1) {
      const next = rows[i + 1];
      const tCurr = Math.floor(new Date(current.bucket).getTime() / 1000);
      const tNext = Math.floor(new Date(next.bucket).getTime() / 1000);
      const diff = tNext - tCurr;

      if (diff > thresholdSec) {
        // Insert a null record to break the line in uPlot
        const gapIso = new Date((tCurr + intervalSec) * 1000).toISOString();
        out.push({
          bucket: gapIso,
          voltage_avg: null,
          voltage_min: null,
          voltage_max: null,
          current_avg: null,
          current_min: null,
          current_max: null,
          active_power_avg: null,
          active_power_min: null,
          active_power_max: null,
          apparent_power_avg: null,
          reactive_power_avg: null,
          power_factor_avg: null,
          frequency_avg: null,
          active_energy_last: null,
          reactive_energy_last: null,
          sample_count: 0,
        });
      }
    }
  }
  return out;
}

export interface EnergyInterval {
  bucket: string;
  activeEnergyDeltaKwh: number;
  reactiveEnergyDeltaKvarh: number;
  peakActivePowerW: number;
  avgPowerFactor: number;
  sampleCount: number;
  wasReset: boolean;
}

export interface EnergyMetricsResult {
  intervals: EnergyInterval[];
  totalActiveEnergyKwh: number;
  totalReactiveEnergyKvarh: number;
  peakActivePowerW: number;
  peakActivePowerTime: string | null;
  avgPowerFactor: number;
  estimatedCostLkr: number;
  tariffPerKwhLkr: number;
  counterResetCount: number;
  hasCounterReset: boolean;
}

/**
 * Computes energy deltas from consecutive energy counters (`active_energy_last`).
 * If a negative difference is detected, it represents a counter reset (PZEM or firmware reset):
 * treated strictly as 0 kWh for that interval with a notification flag.
 */
export function calculateEnergyMetrics(
  rows: HistoryRow[],
  tariffPerKwhLkr = 0
): EnergyMetricsResult {
  let totalActiveEnergyKwh = 0;
  let totalReactiveEnergyKvarh = 0;
  let peakActivePowerW = 0;
  let peakActivePowerTime: string | null = null;
  let counterResetCount = 0;

  let pfSum = 0;
  let pfCount = 0;

  const intervals: EnergyInterval[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const pPeak = row.active_power_max ?? row.active_power_avg ?? 0;
    if (pPeak > peakActivePowerW) {
      peakActivePowerW = pPeak;
      peakActivePowerTime = row.bucket;
    }

    if (row.power_factor_avg !== null && row.power_factor_avg > 0) {
      pfSum += row.power_factor_avg;
      pfCount++;
    }

    if (i > 0) {
      const prev = rows[i - 1];
      let activeDelta = 0;
      let reactiveDelta = 0;
      let wasReset = false;

      if (row.active_energy_last !== null && prev.active_energy_last !== null) {
        const rawActiveDiff = row.active_energy_last - prev.active_energy_last;
        if (rawActiveDiff < 0) {
          wasReset = true;
          counterResetCount++;
          activeDelta = 0;
        } else {
          activeDelta = rawActiveDiff;
        }
      }

      if (row.reactive_energy_last !== null && prev.reactive_energy_last !== null) {
        const rawReactiveDiff = row.reactive_energy_last - prev.reactive_energy_last;
        if (rawReactiveDiff < 0) {
          reactiveDelta = 0;
        } else {
          reactiveDelta = rawReactiveDiff;
        }
      }

      totalActiveEnergyKwh += activeDelta;
      totalReactiveEnergyKvarh += reactiveDelta;

      intervals.push({
        bucket: row.bucket,
        activeEnergyDeltaKwh: activeDelta,
        reactiveEnergyDeltaKvarh: reactiveDelta,
        peakActivePowerW: pPeak,
        avgPowerFactor: row.power_factor_avg ?? 0,
        sampleCount: Number(row.sample_count) || 0,
        wasReset,
      });
    }
  }

  const avgPowerFactor = pfCount > 0 ? pfSum / pfCount : 1.0;
  const estimatedCostLkr = totalActiveEnergyKwh * tariffPerKwhLkr;

  return {
    intervals,
    totalActiveEnergyKwh,
    totalReactiveEnergyKvarh,
    peakActivePowerW,
    peakActivePowerTime,
    avgPowerFactor,
    estimatedCostLkr,
    tariffPerKwhLkr,
    counterResetCount,
    hasCounterReset: counterResetCount > 0,
  };
}

/**
 * Escapes a cell value for CSV output.
 * Crucially protects against CSV Formula Injection: prefixes any cell starting
 * with `=`, `+`, `-`, or `@` with a single quote (`'`).
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = String(value);

  // Protect against CSV injection
  if (/^[\t\r\n]|^\s*[=+\-@]/.test(s)) {
    s = "'" + s;
  }

  // Quote if contains comma, quote, or newline
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Generates a full CSV string with units and local time column.
 * Enforces a strict row limit of 50,000.
 */
export function generateHistoryCsv(rows: HistoryRow[], maxLimit = 50000): string {
  if (rows.length > maxLimit) {
    throw new Error(
      `CSV export limit exceeded: loaded dataset contains ${rows.length.toLocaleString()} rows, which exceeds the maximum allowable limit of ${maxLimit.toLocaleString()} rows. Please choose a coarser resolution or narrower date range.`
    );
  }

  const headers = [
    'Timestamp (UTC)',
    'Timestamp (Local)',
    'Voltage Avg (V)',
    'Voltage Min (V)',
    'Voltage Max (V)',
    'Current Avg (A)',
    'Current Min (A)',
    'Current Max (A)',
    'Active Power Avg (W)',
    'Active Power Min (W)',
    'Active Power Max (W)',
    'Apparent Power Avg (VA)',
    'Reactive Power Avg (var)',
    'Power Factor Avg',
    'Frequency Avg (Hz)',
    'Active Energy Last (kWh)',
    'Reactive Energy Last (kVArh)',
    'Sample Count',
  ];

  const lines: string[] = [headers.join(',')];

  for (const r of rows) {
    const utc = r.bucket;
    const local = new Date(r.bucket).toLocaleString();

    const rowCells = [
      sanitizeCsvCell(utc),
      sanitizeCsvCell(local),
      sanitizeCsvCell(r.voltage_avg !== null ? r.voltage_avg.toFixed(2) : ''),
      sanitizeCsvCell(r.voltage_min !== null ? r.voltage_min.toFixed(2) : ''),
      sanitizeCsvCell(r.voltage_max !== null ? r.voltage_max.toFixed(2) : ''),
      sanitizeCsvCell(r.current_avg !== null ? r.current_avg.toFixed(3) : ''),
      sanitizeCsvCell(r.current_min !== null ? r.current_min.toFixed(3) : ''),
      sanitizeCsvCell(r.current_max !== null ? r.current_max.toFixed(3) : ''),
      sanitizeCsvCell(r.active_power_avg !== null ? r.active_power_avg.toFixed(2) : ''),
      sanitizeCsvCell(r.active_power_min !== null ? r.active_power_min.toFixed(2) : ''),
      sanitizeCsvCell(r.active_power_max !== null ? r.active_power_max.toFixed(2) : ''),
      sanitizeCsvCell(r.apparent_power_avg !== null ? r.apparent_power_avg.toFixed(2) : ''),
      // Reactive power magnitude only, never signed
      sanitizeCsvCell(r.reactive_power_avg !== null ? Math.abs(r.reactive_power_avg).toFixed(2) : ''),
      sanitizeCsvCell(r.power_factor_avg !== null ? r.power_factor_avg.toFixed(3) : ''),
      sanitizeCsvCell(r.frequency_avg !== null ? r.frequency_avg.toFixed(2) : ''),
      sanitizeCsvCell(r.active_energy_last !== null ? r.active_energy_last.toFixed(4) : ''),
      sanitizeCsvCell(r.reactive_energy_last !== null ? r.reactive_energy_last.toFixed(4) : ''),
      sanitizeCsvCell(r.sample_count),
    ];
    lines.push(rowCells.join(','));
  }

  return lines.join('\r\n');
}

/**
 * Generates an export filename following the contract: `voltflow_<deviceId>_<from>_<to>.csv`
 */
export function buildCsvFilename(deviceId: string, fromDate: Date, toDate: Date): string {
  const sanitizeDate = (d: Date) => d.toISOString().replace(/[:.]/g, '-');
  return `voltflow_${deviceId}_${sanitizeDate(fromDate)}_${sanitizeDate(toDate)}.csv`;
}

/**
 * Triggers a browser download of the CSV data.
 */
export function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface GridQualitySummary {
  totalRollups: number;
  voltageOutOfBandMinutes: number;
  voltageSagMinutes: number;
  voltageSurgeMinutes: number;
  frequencyOutOfBandMinutes: number;
  compliancePercentage: number;
}

/**
 * Analyzes statutory grid limits derived from 1-minute rollups:
 * - Voltage Statutory Band: 216.2 V to 243.8 V (230 V +- 6%)
 * - Voltage Sag Excursion: < 207.0 V (-10%)
 * - Voltage Surge Excursion: > 253.0 V (+10%)
 * - Frequency Statutory Band: 49.50 Hz to 50.50 Hz (50 Hz +- 1%)
 */
export function calculateGridQuality(rows: HistoryRow[]): GridQualitySummary {
  let voltageOutOfBandMinutes = 0;
  let voltageSagMinutes = 0;
  let voltageSurgeMinutes = 0;
  let frequencyOutOfBandMinutes = 0;

  for (const r of rows) {
    const vMin = r.voltage_min ?? r.voltage_avg;
    const vMax = r.voltage_max ?? r.voltage_avg;
    const fAvg = r.frequency_avg;

    if (vMin !== null && vMax !== null) {
      if (vMin < 216.2 || vMax > 243.8) {
        voltageOutOfBandMinutes++;
      }
      if (vMin < 207.0) {
        voltageSagMinutes++;
      }
      if (vMax > 253.0) {
        voltageSurgeMinutes++;
      }
    }

    if (fAvg !== null) {
      if (fAvg < 49.5 || fAvg > 50.5) {
        frequencyOutOfBandMinutes++;
      }
    }
  }

  const totalRollups = rows.length;
  const nonCompliantMinutes = Math.max(voltageOutOfBandMinutes, frequencyOutOfBandMinutes);
  const compliancePercentage =
    totalRollups > 0
      ? Math.max(0, ((totalRollups - nonCompliantMinutes) / totalRollups) * 100)
      : 100;

  return {
    totalRollups,
    voltageOutOfBandMinutes,
    voltageSagMinutes,
    voltageSurgeMinutes,
    frequencyOutOfBandMinutes,
    compliancePercentage,
  };
}
