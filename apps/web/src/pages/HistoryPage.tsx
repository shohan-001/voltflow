import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { supabase } from '../lib/supabase';
import {
  fetchHistoryRpc,
  selectBucketForRange,
  formatBucketLabel,
  generateHistoryCsv,
  buildCsvFilename,
  triggerCsvDownload,
  HistoryBucket,
  HistoryRow,
} from '../lib/historyService';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import {
  HistoryTimeSeriesChart,
  MetricKey,
  METRIC_DEFINITIONS,
} from '../components/monitoring/HistoryTimeSeriesChart';
import {
  Calendar,
  Download,
  RefreshCw,
  Zap,
  Activity,
  AlertTriangle,
  Clock,
  Gauge,
  Sliders,
} from 'lucide-react';
import {
  formatActivePower,
  formatCurrent,
  formatFrequency,
  formatPowerFactor,
  formatVoltage,
} from '@smartmeter/shared';

type RangePreset = '1h' | '6h' | '24h' | '7d' | '30d' | 'custom';

export function HistoryPage() {
  const { activeDeviceId, activeDevice } = useDevice();

  // State
  const [preset, setPreset] = useState<RangePreset>('24h');
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('activePower');
  const [exportError, setExportError] = useState<string | null>(null);

  // Custom range datetime-local inputs (initialized to past 24 hours in local time)
  const [customFrom, setCustomFrom] = useState<string>(() => {
    const d = new Date(Date.now() - 24 * 3600 * 1000);
    const offset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offset).toISOString().slice(0, 16);
  });
  const [customTo, setCustomTo] = useState<string>(() => {
    const d = new Date();
    const offset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offset).toISOString().slice(0, 16);
  });

  // Calculate actual Date objects and safe automatic bucket
  const { fromDate, toDate, bucket, isCustomRangeValid } = useMemo(() => {
    const now = new Date();
    let f: Date;
    let t: Date = now;
    let isValid = true;

    if (preset === '1h') {
      f = new Date(now.getTime() - 1 * 3600 * 1000);
    } else if (preset === '6h') {
      f = new Date(now.getTime() - 6 * 3600 * 1000);
    } else if (preset === '24h') {
      f = new Date(now.getTime() - 24 * 3600 * 1000);
    } else if (preset === '7d') {
      f = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
    } else if (preset === '30d') {
      f = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
    } else {
      f = new Date(customFrom);
      t = new Date(customTo);
      if (isNaN(f.getTime()) || isNaN(t.getTime()) || f >= t) {
        isValid = false;
      }
    }

    const autoBucket = selectBucketForRange(f, t);

    return {
      fromDate: f,
      toDate: t,
      bucket: autoBucket,
      isCustomRangeValid: isValid,
    };
  }, [preset, customFrom, customTo]);

  // Query Supabase RPC `get_history`
  const {
    data: historyRows,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: [
      'history-rpc',
      activeDeviceId,
      fromDate.toISOString(),
      toDate.toISOString(),
      bucket,
    ],
    queryFn: () =>
      fetchHistoryRpc(supabase, {
        deviceId: activeDeviceId,
        from: fromDate,
        to: toDate,
        bucket,
        userStatus: activeDevice?.memberStatus,
      }),
    enabled: Boolean(activeDeviceId && isCustomRangeValid),
    staleTime: 10000,
  });

  // Summary statistics for selected metric
  const stats = useMemo(() => {
    if (!historyRows || historyRows.length === 0) return null;

    let sum = 0;
    let count = 0;
    let minVal = Infinity;
    let maxVal = -Infinity;

    for (const r of historyRows) {
      let val: number | null = null;
      let rMin: number | null = null;
      let rMax: number | null = null;

      if (selectedMetric === 'voltage') {
        val = r.voltage_avg;
        rMin = r.voltage_min ?? val;
        rMax = r.voltage_max ?? val;
      } else if (selectedMetric === 'current') {
        val = r.current_avg;
        rMin = r.current_min ?? val;
        rMax = r.current_max ?? val;
      } else if (selectedMetric === 'activePower') {
        val = r.active_power_avg;
        rMin = r.active_power_min ?? val;
        rMax = r.active_power_max ?? val;
      } else if (selectedMetric === 'reactivePower') {
        val = r.reactive_power_avg !== null ? Math.abs(r.reactive_power_avg) : null;
        rMin = val;
        rMax = val;
      } else if (selectedMetric === 'powerFactor') {
        val = r.power_factor_avg;
        rMin = val;
        rMax = val;
      } else if (selectedMetric === 'frequency') {
        val = r.frequency_avg;
        rMin = val;
        rMax = val;
      }

      if (val !== null) {
        sum += val;
        count++;
      }
      if (rMin !== null && rMin < minVal) minVal = rMin;
      if (rMax !== null && rMax > maxVal) maxVal = rMax;
    }

    if (count === 0) return null;

    return {
      avg: sum / count,
      min: minVal !== Infinity ? minVal : null,
      max: maxVal !== -Infinity ? maxVal : null,
      count,
    };
  }, [historyRows, selectedMetric]);

  const activeMeta = METRIC_DEFINITIONS[selectedMetric];

  // Handle client-side CSV download
  const handleExportCsv = () => {
    setExportError(null);
    if (!historyRows || historyRows.length === 0) {
      setExportError('No rows loaded to export.');
      return;
    }

    try {
      const csv = generateHistoryCsv(historyRows, 50000);
      const filename = buildCsvFilename(activeDeviceId, fromDate, toDate);
      triggerCsvDownload(csv, filename);
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'Failed to export CSV');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header & Device Status */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              Historical Telemetry & Rollup Inspector
            </h1>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 font-semibold tabular-nums">
              {activeDeviceId || 'No Device'}
            </span>
          </div>
          <p className="text-xs text-muted-foreground font-mono mt-1">
            Permanent 1-minute aggregated rollups via Supabase RPC (<span className="text-primary font-semibold">{formatBucketLabel(bucket)}</span>)
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isLoading || isFetching}
            className="font-mono text-xs gap-1.5"
            aria-label="Refresh telemetry history"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={isLoading || !historyRows || historyRows.length === 0}
            className="font-mono text-xs gap-1.5 border-border hover:border-primary"
            aria-label="Export history to CSV"
          >
            <Download className="h-3.5 w-3.5 text-primary" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* CSV Export Error Notification */}
      {exportError && (
        <div className="p-3 rounded-lg bg-crimson-alert/10 border border-crimson-alert/30 text-crimson-alert text-xs font-mono flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{exportError}</span>
        </div>
      )}

      {/* Control Toolbar: Presets & Metric Selector */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Preset Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-mono text-muted-foreground mr-1 flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-primary" />
              Range:
            </span>
            {(['1h', '6h', '24h', '7d', '30d', 'custom'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPreset(p)}
                aria-pressed={preset === p}
                className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-colors ${
                  preset === p
                    ? 'bg-primary text-white shadow-sm'
                    : 'bg-surface-elevated text-muted-foreground hover:text-foreground border border-border'
                }`}
              >
                {p === '1h'
                  ? '1 Hour'
                  : p === '6h'
                  ? '6 Hours'
                  : p === '24h'
                  ? '24 Hours'
                  : p === '7d'
                  ? '7 Days'
                  : p === '30d'
                  ? '30 Days'
                  : 'Custom'}
              </button>
            ))}
          </div>

          {/* Resolution Badge */}
          <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <span className="text-[11px] px-2 py-1 rounded bg-surface-elevated border border-border">
              Resolution: <strong className="text-foreground">{formatBucketLabel(bucket)}</strong> (Safe Auto-Guard)
            </span>
          </div>
        </div>

        {/* Custom Range Picker Drawer */}
        {preset === 'custom' && (
          <div className="p-3 rounded-lg bg-surface-elevated border border-border flex flex-wrap items-center gap-4 text-xs font-mono">
            <div className="flex items-center gap-2">
              <label htmlFor="custom-from" className="text-muted-foreground">
                From:
              </label>
              <input
                id="custom-from"
                type="datetime-local"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="bg-surface border border-border rounded px-2.5 py-1 text-foreground focus:outline-none focus:border-primary"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="custom-to" className="text-muted-foreground">
                To:
              </label>
              <input
                id="custom-to"
                type="datetime-local"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="bg-surface border border-border rounded px-2.5 py-1 text-foreground focus:outline-none focus:border-primary"
              />
            </div>
            {!isCustomRangeValid && (
              <span className="text-crimson-alert text-[11px] font-semibold">
                Start time must be strictly before end time.
              </span>
            )}
          </div>
        )}

        {/* Metric Selector Buttons */}
        <div className="pt-2 border-t border-border flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono text-muted-foreground mr-1 flex items-center gap-1">
            <Gauge className="h-3.5 w-3.5 text-primary" />
            Parameter:
          </span>
          {(Object.keys(METRIC_DEFINITIONS) as MetricKey[]).map((key) => {
            const meta = METRIC_DEFINITIONS[key];
            const isSelected = selectedMetric === key;
            return (
              <button
                key={key}
                onClick={() => setSelectedMetric(key)}
                aria-pressed={isSelected}
                className={`px-3 py-1.5 rounded-md text-xs font-mono flex items-center gap-1.5 transition-colors ${
                  isSelected
                    ? 'bg-surface-elevated border border-primary text-foreground font-semibold shadow-sm'
                    : 'bg-surface border border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: meta.color }}
                />
                <span>{meta.label}</span>
                <span className="text-[10px] opacity-75">({meta.symbol})</span>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Main Chart Card / States */}
      <Card className="p-5 space-y-4">
        {/* Metric KPI Summary Row */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4 border-b border-border">
            <div className="p-3 rounded-lg bg-surface-elevated border border-border">
              <span className="text-[11px] font-mono text-muted-foreground block">
                {activeMeta.label} (Average)
              </span>
              <span className="text-lg font-bold font-mono text-foreground tabular-nums">
                {stats.avg.toFixed(
                  selectedMetric === 'current' || selectedMetric === 'powerFactor' ? 3 : 2
                )}{' '}
                <span className="text-xs font-normal text-muted-foreground">{activeMeta.unit}</span>
              </span>
            </div>

            {stats.min !== null && (
              <div className="p-3 rounded-lg bg-surface-elevated border border-border">
                <span className="text-[11px] font-mono text-muted-foreground block">Minimum Recorded</span>
                <span className="text-lg font-bold font-mono text-foreground tabular-nums">
                  {stats.min.toFixed(
                    selectedMetric === 'current' || selectedMetric === 'powerFactor' ? 3 : 2
                  )}{' '}
                  <span className="text-xs font-normal text-muted-foreground">{activeMeta.unit}</span>
                </span>
              </div>
            )}

            {stats.max !== null && (
              <div className="p-3 rounded-lg bg-surface-elevated border border-border">
                <span className="text-[11px] font-mono text-muted-foreground block">Peak / Maximum</span>
                <span className="text-lg font-bold font-mono text-primary tabular-nums">
                  {stats.max.toFixed(
                    selectedMetric === 'current' || selectedMetric === 'powerFactor' ? 3 : 2
                  )}{' '}
                  <span className="text-xs font-normal text-muted-foreground">{activeMeta.unit}</span>
                </span>
              </div>
            )}

            <div className="p-3 rounded-lg bg-surface-elevated border border-border">
              <span className="text-[11px] font-mono text-muted-foreground block">Data Points Analyzed</span>
              <span className="text-lg font-bold font-mono text-muted-foreground tabular-nums">
                {stats.count.toLocaleString()}
              </span>
            </div>
          </div>
        )}

        {/* Dynamic Display based on Query State */}
        {isLoading ? (
          <div className="space-y-3 py-12">
            <Skeleton className="h-64 w-full" />
            <div className="flex justify-between">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-24" />
            </div>
          </div>
        ) : isError ? (
          <div className="py-12 px-6 flex flex-col items-center justify-center text-center">
            <div className="h-12 w-12 rounded-full bg-crimson-alert/10 border border-crimson-alert/30 flex items-center justify-center text-crimson-alert mb-3">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h3 className="text-base font-bold text-foreground">Failed to Load Telemetry History</h3>
            <p className="text-xs text-muted-foreground max-w-md font-mono mt-1">
              {error instanceof Error ? error.message : 'Unknown server or network error'}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              className="mt-4 font-mono text-xs gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Query
            </Button>
          </div>
        ) : !activeDeviceId ? (
          <div className="py-12">
            <EmptyState
              title="No Smart Meter Selected"
              description="Please select an active smart meter from the top navigation dropdown or register/claim an outlet on the Device Management page."
              icon={<Gauge className="h-8 w-8 text-muted-foreground" />}
            />
          </div>
        ) : !historyRows || historyRows.length === 0 ? (
          <div className="py-12">
            <EmptyState
              title="No Historical Data Found"
              description={`No telemetry rollups recorded for outlet ${activeDeviceId} between ${fromDate.toLocaleDateString()} and ${toDate.toLocaleDateString()}. Ensure your bench meter or simulator is online and publishing.`}
              icon={<Calendar className="h-8 w-8 text-muted-foreground" />}
            />
          </div>
        ) : (
          <HistoryTimeSeriesChart
            rows={historyRows}
            metricKey={selectedMetric}
            bucket={bucket}
          />
        )}
      </Card>
    </div>
  );
}
