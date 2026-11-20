import { Field } from '../components/ui/Field';
import { Input } from '../components/ui/Input';

import { SegmentedControl } from '../components/ui/SegmentedControl';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { api } from '../lib/api';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { formatActiveEnergy, formatActivePower, formatCurrencyLkr, formatCurrent, formatFrequency, formatPowerFactor, formatVoltage } from '@smartmeter/shared';

type MetricKey =
  | 'vRmsAvg'
  | 'iRmsAvg'
  | 'activePowerWAvg'
  | 'reactivePowerVarAvg'
  | 'apparentPowerVaAvg'
  | 'powerFactorAvg'
  | 'frequencyHzAvg';

interface MetricMeta {
  key: MetricKey;
  label: string;
  symbol: string;
  unit: string;
  color: string;
  formatter: (v: number) => string;
}

const METRICS: MetricMeta[] = [
  {
    key: 'activePowerWAvg',
    label: 'Active power',
    symbol: 'P',
    unit: 'W',
    color: 'rgb(var(--color-accent-fg))',
    formatter: (v) => formatActivePower(v),
  },
  {
    key: 'vRmsAvg',
    label: 'RMS voltage',
    symbol: 'Vrms',
    unit: 'V',
    color: 'rgb(var(--color-accent-fg))',
    formatter: (v) => formatVoltage(v),
  },
  {
    key: 'iRmsAvg',
    label: 'RMS current',
    symbol: 'Irms',
    unit: 'A',
    color: 'rgb(var(--color-accent-fg))',
    formatter: (v) => formatCurrent(v),
  },
  {
    key: 'reactivePowerVarAvg',
    label: 'Reactive power magnitude',
    symbol: 'Q',
    unit: 'var',
    color: 'rgb(var(--color-accent-fg))',
    formatter: (v) => `${Math.abs(v).toFixed(2)} var`,
  },
  {
    key: 'apparentPowerVaAvg',
    label: 'Apparent power',
    symbol: 'S',
    unit: 'VA',
    color: 'rgb(var(--color-accent-fg))',
    formatter: (v) => `${v.toFixed(2)} VA`,
  },
  {
    key: 'powerFactorAvg',
    label: 'Power factor',
    symbol: 'PF',
    unit: '',
    color: 'rgb(var(--color-accent-fg))',
    formatter: (v) => formatPowerFactor(v),
  },
  {
    key: 'frequencyHzAvg',
    label: 'Frequency',
    symbol: 'f',
    unit: 'Hz',
    color: 'rgb(var(--color-accent-fg))',
    formatter: (v) => formatFrequency(v),
  },
];

type PresetRange = '6h' | '24h' | '7d' | '30d' | 'custom';
type BucketResolution = 'auto' | 'raw' | '1m' | '5m' | '1h' | '1d';

export function HistoryPage() {
  const { activeDeviceId } = useDevice();

  // Filters state
  const [preset, setPreset] = useState<PresetRange>('24h');
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('activePowerWAvg');
  const [bucketSetting, setBucketSetting] = useState<BucketResolution>('auto');
  const [customFrom, setCustomFrom] = useState<string>(
    new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 16)
  );
  const [customTo, setCustomTo] = useState<string>(
    new Date().toISOString().slice(0, 16)
  );

  // Zoom level state (0: normal, 1: 2x zoom, 2: 4x zoom)
  const [zoomLevel, setZoomLevel] = useState<number>(0);
  const [panOffset, setPanOffset] = useState<number>(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  // Energy summary period
  const [summaryPeriod, setSummaryPeriod] = useState<'day' | 'week' | 'month'>('day');

  // Compute actual date range
  const { fromIso, toIso, computedBucket } = useMemo(() => {
    const now = new Date();
    let fromDate: Date;
    let toDate = now;

    if (preset === '6h') {
      fromDate = new Date(now.getTime() - 6 * 3600 * 1000);
    } else if (preset === '24h') {
      fromDate = new Date(now.getTime() - 24 * 3600 * 1000);
    } else if (preset === '7d') {
      fromDate = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
    } else if (preset === '30d') {
      fromDate = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
    } else {
      fromDate = new Date(customFrom);
      toDate = new Date(customTo);
    }

    const spanHours = (toDate.getTime() - fromDate.getTime()) / (1000 * 3600);

    let effectiveBucket: 'raw' | '1m' | '5m' | '1h' | '1d' = '1h';
    if (bucketSetting === 'auto') {
      if (spanHours <= 6) effectiveBucket = '1m';
      else if (spanHours <= 24) effectiveBucket = '5m';
      else if (spanHours <= 168) effectiveBucket = '1h';
      else effectiveBucket = '1d';
    } else {
      effectiveBucket = bucketSetting;
    }

    return {
      fromIso: fromDate.toISOString(),
      toIso: toDate.toISOString(),
      computedBucket: effectiveBucket,
    };
  }, [preset, bucketSetting, customFrom, customTo]);

  // Query historical time series
  const { data: historyData, isLoading, refetch, isError } = useQuery({
    queryKey: ['history', activeDeviceId, fromIso, toIso, computedBucket],
    queryFn: () =>
      api.telemetry.getHistory(activeDeviceId, {
        from: fromIso,
        to: toIso,
        bucket: computedBucket,
      }),
  });

  // Query energy summary for active period
  const { data: energySummary, isLoading: loadingSummary } = useQuery({
    queryKey: ['energy-summary', activeDeviceId, summaryPeriod],
    queryFn: () => api.energy.getSummary(activeDeviceId, summaryPeriod),
  });

  const rawPoints = historyData?.dataPoints || [];
  const activeMetricMeta = METRICS.find((m) => m.key === selectedMetric) || METRICS[0];

  // Apply zoom and panning window to points
  const visiblePoints = useMemo(() => {
    if (rawPoints.length === 0) return [];
    if (zoomLevel === 0) return rawPoints;

    const sliceFraction = 1 / Math.pow(2, zoomLevel);
    const windowSize = Math.max(10, Math.floor(rawPoints.length * sliceFraction));
    const maxOffset = rawPoints.length - windowSize;
    const clampedOffset = Math.max(0, Math.min(panOffset, maxOffset));

    return rawPoints.slice(clampedOffset, clampedOffset + windowSize);
  }, [rawPoints, zoomLevel, panOffset]);

  // Compute statistics for visible series
  const stats = useMemo(() => {
    if (visiblePoints.length === 0) return { min: 0, avg: 0, max: 0, totalKwh: 0 };
    const values = visiblePoints
      .map((p) => selectedMetric === 'reactivePowerVarAvg' ? Math.abs(p[selectedMetric] ?? 0) : (p[selectedMetric] as number | undefined) ?? 0)
      .filter((v) => !isNaN(v));

    const min = Math.min(...values);
    const max = Math.max(...values);
    const sum = values.reduce((a, b) => a + b, 0);
    const avg = sum / (values.length || 1);
    const totalKwh = visiblePoints.reduce((acc, p) => acc + (p.energyConsumedKwh || 0), 0);

    return { min, avg, max, totalKwh };
  }, [visiblePoints, selectedMetric]);

  // Chart coordinate mapping
  const chartRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(600);
  useEffect(() => {
    if (!chartRef.current) return;
    const observer = new ResizeObserver(entries => setChartWidth(Math.max(260, entries[0].contentRect.width)));
    observer.observe(chartRef.current);
    return () => observer.disconnect();
  }, [isLoading, visiblePoints.length]);
  const chartHeight = 240;
  const padding = { top: 20, right: 30, bottom: 30, left: 60 };
  const innerWidth = chartWidth - padding.left - padding.right;
  const innerHeight = chartHeight - padding.top - padding.bottom;

  const yMin = Math.min(stats.min * 0.95, stats.min - 1);
  const yMax = Math.max(stats.max * 1.05, stats.max + 1);
  const yRange = yMax - yMin || 1;

  const getX = (index: number) =>
    padding.left + (visiblePoints.length > 1 ? (index / (visiblePoints.length - 1)) * innerWidth : 0);

  const getY = (val: number) =>
    padding.top + innerHeight - ((val - yMin) / yRange) * innerHeight;

  // Build SVG path
  const pathD = useMemo(() => {
    if (visiblePoints.length === 0) return '';
    return visiblePoints.reduce((acc, pt, i) => {
      const raw = (pt[selectedMetric] as number | undefined) ?? stats.avg;
      const val = selectedMetric === 'reactivePowerVarAvg' ? Math.abs(raw) : raw;
      const x = getX(i);
      const y = getY(val);
      return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
    }, '');
  }, [visiblePoints, selectedMetric, yMin, yRange, chartWidth]);

  // Area fill under path
  const areaD = useMemo(() => {
    if (visiblePoints.length === 0) return '';
    const firstX = getX(0);
    const lastX = getX(visiblePoints.length - 1);
    const bottomY = padding.top + innerHeight;
    return `${pathD} L ${lastX} ${bottomY} L ${firstX} ${bottomY} Z`;
  }, [pathD, visiblePoints, innerHeight]);

  const csvDownloadUrl = api.reports.getCsvExportUrl(activeDeviceId, {
    from: fromIso,
    to: toIso,
    resolution: computedBucket,
  });

  return <div className="space-y-6">

    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-headline-lg-mobile sm:text-headline-lg">History</h1>
        <p className="mt-2 text-sm text-muted-foreground">Explore recorded measurements and energy use.</p>
      </div>
      <div className="flex gap-3">
        <Button variant="outline" onClick={() => refetch()}>Refresh</Button>
        <a
          href={csvDownloadUrl}
          download
          className="inline-flex min-h-touch items-center rounded border border-border-control px-4 py-2 text-sm hover:bg-surface-hover">Export CSV</a>
      </div>
    </div>

    <Card className="space-y-5">
      <div className="flex flex-wrap gap-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Range</legend>
          <SegmentedControl
            label="History range"
            value={preset}
            onChange={setPreset}
            options={(['6h', '24h', '7d', '30d', 'custom'] as PresetRange[]).map(value => ({ value, label: value === 'custom' ? 'Custom' : value }))} />
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Resolution</legend>
          <SegmentedControl
            label="History resolution"
            value={bucketSetting}
            onChange={setBucketSetting}
            options={(['auto', '1m', '5m', '1h', '1d'] as BucketResolution[]).map(value => ({ value, label: value === 'auto' ? 'Auto (' + computedBucket + ')' : value }))} />
        </fieldset>
      </div>
      {preset === 'custom' && <div className="grid gap-4 sm:grid-cols-2">
        <Field label="From">{props => <Input {...props} type="datetime-local" value={customFrom} onChange={e => setCustomFrom(e.target.value)} />}</Field>
        <Field label="To">{props => <Input {...props} type="datetime-local" value={customTo} onChange={e => setCustomTo(e.target.value)} />}</Field>
      </div>}

      <fieldset className="border-t border-border pt-4">
        <legend className="text-sm font-medium">Measurement</legend>
        <div className="mt-2 flex flex-wrap gap-2">{METRICS.map(m => <Button
          key={m.key}
          variant="outline"
          aria-pressed={selectedMetric === m.key}
          onClick={() => setSelectedMetric(m.key)}
          className={selectedMetric === m.key ? 'border-foreground bg-surface-hover' : ''}>{m.label}</Button>)}</div>
      </fieldset>

    </Card>

    <Card className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-headline-md">{activeMetricMeta.label}</h2>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">Resolution: {computedBucket} · {visiblePoints.length} of {rawPoints.length} points</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs text-muted-foreground">Zoom: {Math.pow(2, zoomLevel)}×</span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Zoom in time axis"
            onClick={() => setZoomLevel(z => Math.min(z + 1, 3))}
            disabled={zoomLevel >= 3}>
            <ZoomIn aria-hidden="true" className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Zoom out"
            onClick={() => { setZoomLevel(z => Math.max(z - 1, 0)); if (zoomLevel <= 1) setPanOffset(0); }}
            disabled={zoomLevel === 0}>
            <ZoomOut aria-hidden="true" className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Reset zoom"
            onClick={() => { setZoomLevel(0); setPanOffset(0); }}
            disabled={zoomLevel === 0 && panOffset === 0}>
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-4 border-y border-border py-4 sm:grid-cols-4">{[['Minimum', activeMetricMeta.formatter(stats.min)], ['Average', activeMetricMeta.formatter(stats.avg)], ['Maximum', activeMetricMeta.formatter(stats.max)], ['Energy in window', formatActiveEnergy(stats.totalKwh)]].map(([label, value]) => <div key={label}>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-2 text-sm tabular-nums">{visiblePoints.length ? value : '—'}</dd>
      </div>)}</dl>
      {isLoading ? <Skeleton className="h-60" /> : isError || visiblePoints.length === 0 ? <EmptyState
        title={isError ? 'History unavailable' : 'No interval data'}
        description={isError ? 'Could not load measurements. Try refreshing.' : 'No readings were recorded in the selected period.'} /> : <div ref={chartRef} className="min-w-0">

        <svg
          role="img"
          aria-label={activeMetricMeta.label + " history in " + activeMetricMeta.unit}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-60 overflow-visible"
          onMouseLeave={() => setHoverIndex(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const mouseX = ((e.clientX - rect.left) / rect.width) * chartWidth;
            const relX = mouseX - padding.left;
            if (relX >= 0 && relX <= innerWidth && visiblePoints.length > 1) {
              const idx = Math.round((relX / innerWidth) * (visiblePoints.length - 1));
              setHoverIndex(Math.max(0, Math.min(idx, visiblePoints.length - 1)));
            }
          }}
        >



          <text x={padding.left} y={12} fill="rgb(var(--color-fg-muted))" fontSize="12">{activeMetricMeta.unit}</text>{/* Grid Lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
            const y = padding.top + innerHeight * pct;
            const labelVal = yMax - pct * yRange;
            return (
              <g key={pct}>

                <line
                  x1={padding.left}
                  y1={y}
                  x2={padding.left + innerWidth}
                  y2={y}
                  stroke="rgb(var(--color-border))"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />

                <text
                  x={padding.left - 8}
                  y={y + 3}
                  fill="rgb(var(--color-fg-muted))"
                  fontSize="12"
                  fontFamily="Inter, sans-serif"
                  textAnchor="end"
                >
                  {labelVal.toFixed(selectedMetric === 'powerFactorAvg' ? 2 : 1)}
                </text>

              </g>
            );
          })}

          {/* CEB Statutory Reference Lines for Voltage */}
          {selectedMetric === 'vRmsAvg' && (
            <>
              {/* Nominal 230 V */}

              <line
                x1={padding.left}
                y1={getY(230)}
                x2={padding.left + innerWidth}
                y2={getY(230)}
                stroke="rgb(var(--color-fg-muted))"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              {/* 216.2 V Sag Limit */}
              {216.2 >= yMin && 216.2 <= yMax && (
                <line
                  x1={padding.left}
                  y1={getY(216.2)}
                  x2={padding.left + innerWidth}
                  y2={getY(216.2)}
                  stroke="rgb(var(--color-danger))"
                  strokeWidth="1"
                  strokeDasharray="4 2"
                />
              )}
              {/* 243.8 V Surge Limit */}
              {243.8 >= yMin && 243.8 <= yMax && (
                <line
                  x1={padding.left}
                  y1={getY(243.8)}
                  x2={padding.left + innerWidth}
                  y2={getY(243.8)}
                  stroke="rgb(var(--color-danger))"
                  strokeWidth="1"
                  strokeDasharray="4 2"
                />
              )}

            </>
          )}

          {/* Area fill */}


          {/* Trend Polyline */}
          {pathD && (
            <path
              d={pathD}
              fill="none"
              stroke={activeMetricMeta.color}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Hover Crosshair & Tooltip */}
          {hoverIndex !== null && visiblePoints[hoverIndex] && (
            <g>

              <line
                x1={getX(hoverIndex)}
                y1={padding.top}
                x2={getX(hoverIndex)}
                y2={padding.top + innerHeight}
                stroke="rgb(var(--color-fg))"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.6"
              />

              <circle
                cx={getX(hoverIndex)}
                cy={getY(selectedMetric === 'reactivePowerVarAvg' ? Math.abs(visiblePoints[hoverIndex][selectedMetric] ?? stats.avg) : (visiblePoints[hoverIndex][selectedMetric] as number) ?? stats.avg)}
                r="5"
                fill={activeMetricMeta.color}
                stroke="rgb(var(--color-fg))"
                strokeWidth="2"
              />

            </g>
          )}

          {/* Time axis labels */}
          {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
            const idx = Math.floor(pct * (visiblePoints.length - 1));
            const pt = visiblePoints[idx];
            if (!pt) return null;
            const d = new Date(pt.bucketTime);
            const timeStr = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
            return (
              <text
                key={pct}
                x={getX(idx)}
                y={chartHeight - 8}
                fill="rgb(var(--color-fg-muted))"
                fontSize="12"
                fontFamily="Inter, sans-serif"
                textAnchor="middle"
              >
                {timeStr}
              </text>
            );
          })}

        </svg>

        <div className="mt-4 min-h-12 border-t border-border pt-3 text-xs text-muted-foreground tabular-nums">{hoverIndex !== null && visiblePoints[hoverIndex] ? <>
          <time>{new Date(visiblePoints[hoverIndex].bucketTime).toLocaleString()}</time>
          <span className="ml-3 text-foreground">{activeMetricMeta.formatter((visiblePoints[hoverIndex][selectedMetric] as number) ?? 0)}</span>
        </> : 'Point details appear here when you inspect the chart. All values are also in the table below.'}</div>

      </div>}

    </Card>

    <Card>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-headline-md">Energy summary</h2>
        <SegmentedControl
          label="Summary period"
          value={summaryPeriod}
          onChange={setSummaryPeriod}
          options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
      </div>{loadingSummary ? <Skeleton className="h-24" /> : <dl className="grid grid-cols-2 gap-5 lg:grid-cols-4">{[['Active energy', energySummary ? formatActiveEnergy(energySummary.activeEnergyKwh) : '—'], ['Reactive energy', energySummary ? energySummary.reactiveEnergyKvarh.toFixed(4) + ' kvarh' : '—'], ['Peak demand', energySummary ? formatActivePower(energySummary.peakPowerW) : '—'], ['Estimated cost', energySummary ? formatCurrencyLkr(energySummary.estimatedCostLkr) : '—']].map(([label, value]) => <div key={label}>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-2 text-lg font-light tabular-nums">{value}</dd>
      </div>)}</dl>}

      <div className="mt-6 border-t border-border pt-5">
        <h3 className="mb-3 text-sm font-medium">Energy per interval</h3>
        <div className="overflow-x-auto" role="region" aria-label="Recent interval energy" tabIndex={0}>
          <table className="vf-table">
            <caption className="sr-only">Last 12 displayed intervals</caption>
            <thead>
              <tr>
                <th scope="col">Interval</th>
                <th scope="col" className="text-right">Active (kWh)</th>
                <th scope="col" className="text-right">Reactive (kvarh)</th>
              </tr>
            </thead>
            <tbody>{visiblePoints.slice(-12).map((point, index) => <tr key={index}>
              <td>{new Date(point.bucketTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
              <td className="text-right">{point.energyConsumedKwh?.toFixed(4) ?? '—'}</td>
              <td className="text-right">{point.reactiveEnergyKvarh?.toFixed(4) ?? '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </div>

    </Card>

    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-headline-md">Interval readings</h2>
          <p className="mt-1 text-xs text-muted-foreground">{rawPoints.length} aggregate intervals · First 100 shown</p>
        </div>
        <a href={csvDownloadUrl} download className="inline-flex min-h-touch items-center text-accent-foreground underline">Download table</a>
      </div>
      <div className="max-h-[380px] overflow-auto" role="region" aria-label="Interval readings" tabIndex={0}>
        <table className="vf-table">
          <caption className="sr-only">Recorded interval readings</caption>
          <thead>
            <tr>{['Timestamp', 'Voltage (V)', 'Max current (A)', 'Active power (W)', 'Reactive magnitude (var)', 'Power factor', 'Energy (kWh)'].map((label, index) => <th key={label} scope="col" className={index ? 'text-right' : ''}>{label}</th>)}</tr>
          </thead>
          <tbody>{rawPoints.slice(0, 100).map((point, index) => <tr key={index}>
            <td className="whitespace-nowrap">{new Date(point.bucketTime).toLocaleString()}</td>
            <td className="text-right">{point.vRmsAvg?.toFixed(2) ?? '—'}</td>
            <td className="text-right">{point.iRmsMax?.toFixed(3) ?? point.iRmsAvg?.toFixed(3) ?? '—'}</td>
            <td className="text-right">{point.activePowerWAvg?.toFixed(1) ?? '—'}</td>
            <td className="text-right">{point.reactivePowerVarAvg != null ? Math.abs(point.reactivePowerVarAvg).toFixed(1) : '—'}</td>
            <td className="text-right">{point.powerFactorAvg?.toFixed(3) ?? '—'}</td>
            <td className="text-right">{point.energyConsumedKwh?.toFixed(4) ?? '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </Card>

  </div>;
}
