import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { api } from '../lib/api';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import {
  Calendar,
  Download,
  Filter,
  Maximize2,
  Minimize2,
  RefreshCw,
  TrendingUp,
  Zap,
  Activity,
  AlertCircle,
  BarChart3,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import {
  formatActiveEnergy,
  formatActivePower,
  formatCurrencyLkr,
  formatCurrent,
  formatFrequency,
  formatPowerFactor,
  formatVoltage,
  HistoryBucketItem,
  SRI_LANKA_GRID_LIMITS,
} from '@smartmeter/shared';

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
    label: 'Active Power',
    symbol: 'P',
    unit: 'W',
    color: '#FF6600',
    formatter: (v) => formatActivePower(v),
  },
  {
    key: 'vRmsAvg',
    label: 'RMS Voltage',
    symbol: 'Vrms',
    unit: 'V',
    color: '#00E5FF',
    formatter: (v) => formatVoltage(v),
  },
  {
    key: 'iRmsAvg',
    label: 'RMS Current',
    symbol: 'Irms',
    unit: 'A',
    color: '#00E676',
    formatter: (v) => formatCurrent(v),
  },
  {
    key: 'reactivePowerVarAvg',
    label: 'Reactive Power',
    symbol: 'Q',
    unit: 'var',
    color: '#FFD600',
    formatter: (v) => `${v.toFixed(2)} var`,
  },
  {
    key: 'apparentPowerVaAvg',
    label: 'Apparent Power',
    symbol: 'S',
    unit: 'VA',
    color: '#E040FB',
    formatter: (v) => `${v.toFixed(2)} VA`,
  },
  {
    key: 'powerFactorAvg',
    label: 'Power Factor',
    symbol: 'PF',
    unit: '',
    color: '#B0BEC5',
    formatter: (v) => formatPowerFactor(v),
  },
  {
    key: 'frequencyHzAvg',
    label: 'Frequency',
    symbol: 'f',
    unit: 'Hz',
    color: '#76FF03',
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
      .map((p) => (p[selectedMetric] as number | undefined) ?? 0)
      .filter((v) => !isNaN(v));

    const min = Math.min(...values);
    const max = Math.max(...values);
    const sum = values.reduce((a, b) => a + b, 0);
    const avg = sum / (values.length || 1);
    const totalKwh = visiblePoints.reduce((acc, p) => acc + (p.energyConsumedKwh || 0), 0);

    return { min, avg, max, totalKwh };
  }, [visiblePoints, selectedMetric]);

  // Chart coordinate mapping
  const chartWidth = 900;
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
      const val = (pt[selectedMetric] as number | undefined) ?? stats.avg;
      const x = getX(i);
      const y = getY(val);
      return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
    }, '');
  }, [visiblePoints, selectedMetric, yMin, yRange]);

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

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Activity className="h-5 w-5 text-primary" />
            Historical Telemetry & Demand Profiling
          </h1>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">
            TimescaleDB Continuous Aggregates · Rollups & Energy Profiles (Sri Lanka CEB Grid)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            className="font-mono text-xs gap-1.5"
            title="Refresh interval data"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync
          </Button>
          <a href={csvDownloadUrl} download>
            <Button variant="primary" size="sm" className="font-mono text-xs gap-1.5">
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </a>
        </div>
      </div>

      {/* Control Bar: Date Range Picker, Bucket Resolution & Metrics */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Preset range tabs */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-muted-foreground uppercase mr-1">Range:</span>
            {(['6h', '24h', '7d', '30d', 'custom'] as PresetRange[]).map((r) => (
              <button
                key={r}
                onClick={() => setPreset(r)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors ${
                  preset === r
                    ? 'bg-primary text-white shadow-sm'
                    : 'bg-surface-elevated text-muted-foreground hover:text-foreground border border-border'
                }`}
              >
                {r === 'custom' ? 'Custom...' : r.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Bucket Resolution */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-muted-foreground uppercase">Bucket:</span>
            <div className="flex rounded-lg bg-surface-elevated border border-border p-0.5 text-xs font-mono">
              {(['auto', '1m', '5m', '1h', '1d'] as BucketResolution[]).map((b) => (
                <button
                  key={b}
                  onClick={() => setBucketSetting(b)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    bucketSetting === b
                      ? 'bg-primary text-white font-semibold shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {b.toUpperCase()} {b === 'auto' ? `(${computedBucket})` : ''}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Custom Date Pickers when 'custom' is active */}
        {preset === 'custom' && (
          <div className="pt-2 border-t border-border flex flex-wrap items-center gap-4 text-xs font-mono">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">From:</span>
              <input
                type="datetime-local"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="bg-surface border border-border rounded px-2.5 py-1 text-foreground"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">To:</span>
              <input
                type="datetime-local"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="bg-surface border border-border rounded px-2.5 py-1 text-foreground"
              />
            </div>
          </div>
        )}

        {/* Metric Selector Chips */}
        <div className="pt-2 border-t border-border flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono text-muted-foreground uppercase mr-1">Parameter:</span>
          {METRICS.map((m) => {
            const isSelected = selectedMetric === m.key;
            return (
              <button
                key={m.key}
                onClick={() => setSelectedMetric(m.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-all ${
                  isSelected
                    ? 'border font-bold shadow-sm'
                    : 'bg-surface-elevated border border-border text-muted-foreground hover:text-foreground'
                }`}
                style={
                  isSelected
                    ? {
                        backgroundColor: `${m.color}15`,
                        borderColor: m.color,
                        color: m.color,
                      }
                    : {}
                }
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: m.color }}
                />
                <span>{m.label}</span>
                <span className="text-[10px] opacity-75">({m.symbol})</span>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Main Interactive Zoomable Chart Section */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2 font-mono">
              <span style={{ color: activeMetricMeta.color }}>●</span>
              {activeMetricMeta.label} ({activeMetricMeta.unit}) Time-Series
            </CardTitle>
            <p className="text-xs font-mono text-muted-foreground mt-0.5">
              Resolution: {computedBucket} · Points displayed: {visiblePoints.length} of {rawPoints.length}
            </p>
          </div>

          {/* Zoom & Inspection Controls */}
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="text-muted-foreground mr-1">Zoom: {Math.pow(2, zoomLevel)}x</span>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setZoomLevel((z) => Math.min(z + 1, 3))}
              disabled={zoomLevel >= 3}
              title="Zoom in time axis"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                setZoomLevel((z) => Math.max(z - 1, 0));
                if (zoomLevel <= 1) setPanOffset(0);
              }}
              disabled={zoomLevel === 0}
              title="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                setZoomLevel(0);
                setPanOffset(0);
              }}
              disabled={zoomLevel === 0 && panOffset === 0}
              title="Reset Zoom"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Statistical Summary Ribbon */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-surface-elevated/40 p-3 rounded-lg border border-border font-mono text-xs">
          <div>
            <div className="text-[10px] uppercase text-muted-foreground">Minimum</div>
            <div className="text-sm font-bold text-foreground">
              {activeMetricMeta.formatter(stats.min)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-muted-foreground">Average</div>
            <div className="text-sm font-bold" style={{ color: activeMetricMeta.color }}>
              {activeMetricMeta.formatter(stats.avg)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-muted-foreground">Maximum</div>
            <div className="text-sm font-bold text-foreground">
              {activeMetricMeta.formatter(stats.max)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-muted-foreground">Energy in Window</div>
            <div className="text-sm font-bold text-emerald-neon">
              {formatActiveEnergy(stats.totalKwh)}
            </div>
          </div>
        </div>

        {/* SVG Time-Series Chart */}
        {isLoading ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : isError || visiblePoints.length === 0 ? (
          <EmptyState
            icon={<TrendingUp className="h-8 w-8 text-primary" />}
            title="No Interval Data Points"
            description="No telemetry readings recorded for this device in the requested timeframe."
          />
        ) : (
          <div className="relative overflow-hidden select-none bg-[#070A0F] rounded-xl border border-border p-2">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-64 overflow-visible"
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
              <defs>
                <linearGradient id="metricGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={activeMetricMeta.color} stopOpacity="0.3" />
                  <stop offset="100%" stopColor={activeMetricMeta.color} stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Grid Lines */}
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
                      stroke="#1E293B"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={padding.left - 8}
                      y={y + 3}
                      fill="#64748B"
                      fontSize="9"
                      fontFamily="monospace"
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
                    stroke="#00E5FF"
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
                      stroke="#FF1744"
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
                      stroke="#FF1744"
                      strokeWidth="1"
                      strokeDasharray="4 2"
                    />
                  )}
                </>
              )}

              {/* Area fill */}
              {areaD && <path d={areaD} fill="url(#metricGradient)" />}

              {/* Trend Polyline */}
              {pathD && (
                <path
                  d={pathD}
                  fill="none"
                  stroke={activeMetricMeta.color}
                  strokeWidth="2.5"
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
                    stroke="#FFFFFF"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity="0.6"
                  />
                  <circle
                    cx={getX(hoverIndex)}
                    cy={getY((visiblePoints[hoverIndex][selectedMetric] as number) ?? stats.avg)}
                    r="5"
                    fill={activeMetricMeta.color}
                    stroke="#FFFFFF"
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
                    fill="#64748B"
                    fontSize="9"
                    fontFamily="monospace"
                    textAnchor="middle"
                  >
                    {timeStr}
                  </text>
                );
              })}
            </svg>

            {/* Hover Floating Details */}
            {hoverIndex !== null && visiblePoints[hoverIndex] && (
              <div
                className="absolute top-4 right-4 bg-surface-elevated/95 border border-border p-2.5 rounded-lg shadow-xl font-mono text-xs pointer-events-none z-10"
              >
                <div className="text-[10px] text-muted-foreground">
                  {new Date(visiblePoints[hoverIndex].bucketTime).toLocaleString()}
                </div>
                <div className="text-sm font-bold mt-1" style={{ color: activeMetricMeta.color }}>
                  {activeMetricMeta.formatter(
                    (visiblePoints[hoverIndex][selectedMetric] as number) ?? 0
                  )}
                </div>
                <div className="text-[10px] text-muted-foreground mt-0.5 flex gap-2">
                  <span>P: {visiblePoints[hoverIndex].activePowerWAvg?.toFixed(0) ?? '--'} W</span>
                  <span>V: {visiblePoints[hoverIndex].vRmsAvg?.toFixed(1) ?? '--'} V</span>
                  <span>PF: {visiblePoints[hoverIndex].powerFactorAvg?.toFixed(2) ?? '--'}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Energy Summary & Dual Bar Charts Section */}
      <Card className="p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-emerald-neon" />
              Energy Consumption & Billing Profile (CEB)
            </CardTitle>
            <p className="text-xs font-mono text-muted-foreground mt-0.5">
              Active Energy (kWh) vs Reactive Surcharge (kVArh) with tariff estimations
            </p>
          </div>

          {/* Period Selector: Day / Week / Month */}
          <div className="flex rounded-lg bg-surface-elevated border border-border p-0.5 text-xs font-mono">
            {(['day', 'week', 'month'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setSummaryPeriod(p)}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                  summaryPeriod === p
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {p === 'day' ? 'DAILY' : p === 'week' ? 'WEEKLY' : 'MONTHLY'}
              </button>
            ))}
          </div>
        </div>

        {/* 4 Summary Stat Cards */}
        {loadingSummary ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-3.5 rounded-xl bg-surface-elevated/40 border border-border font-mono">
              <div className="text-[10px] text-muted-foreground uppercase font-bold">
                Active Energy Consumed
              </div>
              <div className="text-xl font-black text-primary mt-1">
                {formatActiveEnergy(energySummary?.activeEnergyKwh || 0)}
              </div>
              <div className="text-[10px] text-muted-foreground mt-1">
                Measured via cumulative Riemann integral
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-elevated/40 border border-border font-mono">
              <div className="text-[10px] text-muted-foreground uppercase font-bold">
                Reactive Energy
              </div>
              <div className="text-xl font-black text-amber-400 mt-1">
                {(energySummary?.reactiveEnergyKvarh || 0).toFixed(4)} kVArh
              </div>
              <div className="text-[10px] text-muted-foreground mt-1">
                Quadrature inductive power integral
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-elevated/40 border border-border font-mono">
              <div className="text-[10px] text-muted-foreground uppercase font-bold">
                Peak Demand
              </div>
              <div className="text-xl font-black text-crimson-alert mt-1">
                {formatActivePower(energySummary?.peakPowerW || 0)}
              </div>
              <div className="text-[10px] text-muted-foreground mt-1">
                Max ceiling: {SRI_LANKA_GRID_LIMITS.maxOutletContinuousPowerW} W
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-elevated/40 border border-border font-mono">
              <div className="text-[10px] text-muted-foreground uppercase font-bold">
                Estimated CEB Bill
              </div>
              <div className="text-xl font-black text-emerald-neon mt-1">
                {formatCurrencyLkr(energySummary?.estimatedCostLkr || 0)}
              </div>
              <div className="text-[10px] text-muted-foreground mt-1">
                Based on Rs 50.00 / kWh tariff
              </div>
            </div>
          </div>
        )}

        {/* Dual Energy Bar Charts Comparison */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="font-bold text-foreground">Interval Energy Distribution</span>
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5 text-primary">
                <span className="w-2.5 h-2.5 rounded bg-primary" /> Active Energy (kWh)
              </span>
              <span className="flex items-center gap-1.5 text-amber-400">
                <span className="w-2.5 h-2.5 rounded bg-amber-400" /> Reactive Energy (kVArh)
              </span>
            </div>
          </div>

          {/* Bar Chart Visualization */}
          <div className="grid grid-cols-7 sm:grid-cols-12 gap-2 h-44 bg-[#070A0F] rounded-xl border border-border p-4 items-end">
            {visiblePoints.slice(-12).map((pt, i) => {
              const activeKwh = pt.energyConsumedKwh || 0.05;
              const reactiveKvarh = pt.reactiveEnergyKvarh || 0.01;
              const maxVal = Math.max(
                ...visiblePoints.slice(-12).map((p) => p.energyConsumedKwh || 0.1),
                0.2
              );

              const activeHeightPct = Math.min(100, Math.max(10, (activeKwh / maxVal) * 100));
              const reactiveHeightPct = Math.min(100, Math.max(6, (reactiveKvarh / maxVal) * 100));
              const time = new Date(pt.bucketTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end group">
                  <div className="w-full flex items-end justify-center gap-1 h-32">
                    {/* Active Bar */}
                    <div
                      style={{ height: `${activeHeightPct}%` }}
                      className="w-1/2 max-w-[14px] bg-primary rounded-t transition-all group-hover:brightness-125"
                      title={`Active: ${activeKwh.toFixed(3)} kWh`}
                    />
                    {/* Reactive Bar */}
                    <div
                      style={{ height: `${reactiveHeightPct}%` }}
                      className="w-1/2 max-w-[14px] bg-amber-400/80 rounded-t transition-all group-hover:brightness-125"
                      title={`Reactive: ${reactiveKvarh.toFixed(3)} kVArh`}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-muted-foreground truncate w-full text-center">
                    {time}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Interval Table View */}
      <Card className="p-0 overflow-hidden">
        <CardHeader className="p-5 border-b border-border flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-mono">Interval Telemetry Log Records</CardTitle>
            <p className="text-xs text-muted-foreground font-mono mt-0.5">
              Showing {rawPoints.length} aggregate intervals recorded in TimescaleDB
            </p>
          </div>
          <a href={csvDownloadUrl} download>
            <Button variant="outline" size="sm" className="font-mono text-xs gap-1">
              <Download className="h-3.5 w-3.5" />
              Download Table
            </Button>
          </a>
        </CardHeader>

        <div className="overflow-x-auto max-h-[380px]">
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-surface-elevated text-muted-foreground uppercase text-[10px] sticky top-0 border-b border-border">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Vrms Avg (V)</th>
                <th className="py-3 px-4">Irms Max (A)</th>
                <th className="py-3 px-4">Active Power (W)</th>
                <th className="py-3 px-4">Reactive (var)</th>
                <th className="py-3 px-4">PF Avg</th>
                <th className="py-3 px-4">Energy (kWh)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rawPoints.slice(0, 100).map((pt, idx) => {
                const isSag = (pt.vRmsAvg || 230) < 207;
                const isSurge = (pt.vRmsAvg || 230) > 253;

                return (
                  <tr key={idx} className="hover:bg-surface-elevated/40 transition-colors">
                    <td className="py-2 px-4 text-muted-foreground">
                      {new Date(pt.bucketTime).toLocaleString()}
                    </td>
                    <td
                      className={`py-2 px-4 font-bold ${
                        isSag || isSurge ? 'text-crimson-alert' : 'text-cyan-electric'
                      }`}
                    >
                      {pt.vRmsAvg?.toFixed(2) ?? '--'}
                    </td>
                    <td className="py-2 px-4 text-emerald-neon">
                      {pt.iRmsMax?.toFixed(3) ?? pt.iRmsAvg?.toFixed(3) ?? '--'}
                    </td>
                    <td className="py-2 px-4 font-bold text-foreground">
                      {pt.activePowerWAvg?.toFixed(1) ?? '--'}
                    </td>
                    <td className="py-2 px-4 text-amber-400">
                      {pt.reactivePowerVarAvg?.toFixed(1) ?? '--'}
                    </td>
                    <td className="py-2 px-4 text-muted-foreground">
                      {pt.powerFactorAvg?.toFixed(3) ?? '--'}
                    </td>
                    <td className="py-2 px-4 text-primary font-semibold">
                      {pt.energyConsumedKwh?.toFixed(4) ?? '--'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
