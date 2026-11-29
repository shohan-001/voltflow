import React, { useEffect, useRef, useMemo } from 'react';
import uPlot from 'uplot';
import { useTheme } from '../../context/ThemeContext';
import 'uplot/dist/uPlot.min.css';
import { HistoryRow, HistoryBucket, downsampleHistory, insertGapsIntoHistory } from '../../lib/historyService';

export type MetricKey =
  | 'voltage'
  | 'current'
  | 'activePower'
  | 'powerFactor'
  | 'frequency'
  | 'reactivePower';

export interface MetricDefinition {
  key: MetricKey;
  label: string;
  symbol: string;
  unit: string;
  color: string;
  hasBand: boolean;
  minScale?: number;
  maxScale?: number;
}

export const METRIC_DEFINITIONS: Record<MetricKey, MetricDefinition> = {
  activePower: {
    key: 'activePower',
    label: 'Active Power',
    symbol: 'P',
    unit: 'W',
    color: '#505754',
    hasBand: true,
  },
  voltage: {
    key: 'voltage',
    label: 'RMS Voltage',
    symbol: 'Vrms',
    unit: 'V',
    color: '#505754',
    hasBand: true,
    minScale: 180,
    maxScale: 280,
  },
  current: {
    key: 'current',
    label: 'RMS Current',
    symbol: 'Irms',
    unit: 'A',
    color: '#505754',
    hasBand: true,
    minScale: 0,
    maxScale: 20,
  },
  reactivePower: {
    key: 'reactivePower',
    label: 'Reactive Power (Magnitude)',
    symbol: '|Q|',
    unit: 'var',
    color: '#505754',
    hasBand: false,
  },
  powerFactor: {
    key: 'powerFactor',
    label: 'Power Factor',
    symbol: 'PF',
    unit: '',
    color: '#505754',
    hasBand: false,
    minScale: 0,
    maxScale: 1.05,
  },
  frequency: {
    key: 'frequency',
    label: 'Grid Frequency',
    symbol: 'f',
    unit: 'Hz',
    color: '#505754',
    hasBand: false,
    minScale: 48.0,
    maxScale: 52.0,
  },
};

interface HistoryTimeSeriesChartProps {
  rows: HistoryRow[];
  metricKey: MetricKey;
  bucket: HistoryBucket;
  className?: string;
}

export function HistoryTimeSeriesChart({
  rows,
  metricKey,
  bucket,
  className = '',
}: HistoryTimeSeriesChartProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);

  const metricMeta = METRIC_DEFINITIONS[metricKey] || METRIC_DEFINITIONS.activePower;

  // 1. Downsample if rows exceed 1500 points (preserves min/max extremes)
  // 2. Insert null points at gaps (>1.75*interval) so uPlot doesn't interpolate
  const processedData = useMemo(() => {
    if (!rows || rows.length === 0) return null;

    const downsampled = downsampleHistory(rows, 1500);
    const withGaps = insertGapsIntoHistory(downsampled, bucket);

    const timestamps: number[] = [];
    const avgs: (number | null)[] = [];
    const mins: (number | null)[] = [];
    const maxs: (number | null)[] = [];

    for (const r of withGaps) {
      const t = Math.floor(new Date(r.bucket).getTime() / 1000);
      timestamps.push(t);

      if (metricKey === 'voltage') {
        avgs.push(r.voltage_avg);
        mins.push(r.voltage_min);
        maxs.push(r.voltage_max);
      } else if (metricKey === 'current') {
        avgs.push(r.current_avg);
        mins.push(r.current_min);
        maxs.push(r.current_max);
      } else if (metricKey === 'activePower') {
        avgs.push(r.active_power_avg);
        mins.push(r.active_power_min);
        maxs.push(r.active_power_max);
      } else if (metricKey === 'reactivePower') {
        // PZEM reactive power is magnitude only (never signed)
        avgs.push(r.reactive_power_avg !== null ? Math.abs(r.reactive_power_avg) : null);
      } else if (metricKey === 'powerFactor') {
        avgs.push(r.power_factor_avg);
      } else if (metricKey === 'frequency') {
        avgs.push(r.frequency_avg);
      }
    }

    return {
      timestamps,
      avgs,
      mins,
      maxs,
    };
  }, [rows, metricKey, bucket]);

  useEffect(() => {
    if (!containerRef.current || !processedData || processedData.timestamps.length === 0) {
      return;
    }

    const container = containerRef.current;
    const width = container.clientWidth || 800;
    const heightForWidth = (plotWidth: number) => plotWidth < 480 ? 240 : 340;
    const styles = getComputedStyle(container);
    const accent = styles.getPropertyValue('--color-accent').trim() || '184 68 25';
    const axisInk = styles.getPropertyValue('--color-fg-muted').trim() || '86 93 98';
    const gridInk = styles.getPropertyValue('--color-border').trim() || '217 221 224';
    const axisColor = `rgb(${axisInk})`;

    const firstTime = processedData.timestamps[0];
    const lastTime = processedData.timestamps[processedData.timestamps.length - 1];
    const spanHours = Math.max(1, (lastTime - firstTime) / 3600);

    const hasBand = metricMeta.hasBand && processedData.mins.length > 0;

    let chartData: uPlot.AlignedData;
    if (hasBand) {
      chartData = [
        processedData.timestamps,
        processedData.avgs,
        processedData.mins,
        processedData.maxs,
      ];
    } else {
      chartData = [processedData.timestamps, processedData.avgs];
    }

    const seriesConfig: uPlot.Series[] = [
      {
        label: 'Local time',
        value: (_u, v) =>
          v
            ? new Date(v * 1000).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
              })
            : '--',
      },
      {
        label: `${metricMeta.label} (Avg)`,
        stroke: `rgb(${accent})`,
        width: 2.5,
        spanGaps: false,
        points: { show: processedData.timestamps.length < 50, size: 4 },
        value: (_u, v) =>
          v !== null && v !== undefined
            ? `${v.toFixed(metricKey === 'current' || metricKey === 'powerFactor' ? 3 : 2)} ${metricMeta.unit}`
            : '--',
      },
    ];

    if (hasBand) {
      seriesConfig.push(
        {
          label: `${metricMeta.label} (Min)`,
          stroke: `rgb(${accent} / .58)`,
          width: 1,
          dash: [4, 4],
          spanGaps: false,
          points: { show: false },
          value: (_u, v) =>
            v !== null && v !== undefined
              ? `${v.toFixed(metricKey === 'current' ? 3 : 2)} ${metricMeta.unit}`
              : '--',
        },
        {
          label: `${metricMeta.label} (Max)`,
          stroke: `rgb(${accent} / .58)`,
          width: 1,
          dash: [4, 4],
          spanGaps: false,
          points: { show: false },
          value: (_u, v) =>
            v !== null && v !== undefined
              ? `${v.toFixed(metricKey === 'current' ? 3 : 2)} ${metricMeta.unit}`
              : '--',
        }
      );
    }

    const opts: uPlot.Options = {
      width,
      height: heightForWidth(width),
      cursor: {
        drag: { x: true, y: false },
        sync: { key: 'voltflow-history-sync' },
      },
      bands: hasBand
        ? [
            {
              series: [2, 3], // fill area between min and max
              fill: `rgb(${accent} / .13)`, // subtle transparent band
            },
          ]
        : [],
      scales: {
        x: { time: true },
        y: {
          auto: true,
          range: (u, min, max) => {
            if (metricMeta.minScale !== undefined && metricMeta.maxScale !== undefined) {
              return [
                Math.min(min, metricMeta.minScale),
                Math.max(max, metricMeta.maxScale),
              ];
            }
            const pad = (max - min) * 0.1 || 1;
            return [Math.max(0, min - pad), max + pad];
          },
        },
      },
      axes: [
        {
          scale: 'x',
          space: 88,
          stroke: axisColor,
          grid: { stroke: `rgb(${gridInk} / .72)`, width: 1 },
          ticks: { stroke: axisColor, width: 1 },
          values: (_self, ticks) =>
            ticks.map((t) => {
              const d = new Date(t * 1000);
              return spanHours <= 24
                ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
                : `${d.toLocaleDateString([], { month: 'numeric', day: 'numeric' })} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}`;
            }),
        },
        {
          scale: 'y',
          size: 72,
          stroke: axisColor,
          grid: { stroke: `rgb(${gridInk} / .72)`, width: 1 },
          ticks: { stroke: axisColor, width: 1 },
          values: (_self, ticks) =>
            ticks.map((v) =>
              `${v.toFixed(metricKey === 'current' || metricKey === 'powerFactor' ? 2 : 0)}${metricMeta.unit ? ` ${metricMeta.unit}` : ''}`
            ),
        },
      ],
      series: seriesConfig,
    };

    if (plotRef.current) {
      plotRef.current.destroy();
    }

    plotRef.current = new uPlot(opts, chartData, container);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.contentRect.width > 0 && plotRef.current) {
            plotRef.current.setSize({
              width: entry.contentRect.width,
              height: heightForWidth(entry.contentRect.width),
            });
          }
        }
      });
      resizeObserver.observe(container);
    }

    return () => {
      resizeObserver?.disconnect();
      plotRef.current?.destroy();
      plotRef.current = null;
    };
  }, [processedData, metricMeta, metricKey, theme]);

  if (!processedData || processedData.timestamps.length === 0) {
    return null;
  }

  return (
    <div className={`w-full overflow-hidden ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-2 border-b border-border text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <span
            className="inline-block h-0.5 w-4 rounded-full bg-accent"
            aria-hidden="true"
          />
          <span className="font-semibold text-foreground">{metricMeta.label}</span>
          <span className="text-[11px] text-muted-foreground">({metricMeta.symbol})</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] tabular-nums">
          {metricMeta.hasBand && (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="inline-block w-2.5 h-1.5 rounded-sm opacity-60"
                style={{ backgroundColor: 'currentColor' }}
              />
              Min–max range
            </span>
          )}
          <span>Points: {processedData.timestamps.length.toLocaleString()}</span>
        </div>
      </div>
      <div className="w-full overflow-x-auto select-none" role="region" aria-label="History chart" tabIndex={0}>
        <div ref={containerRef} className="vf-history-plot w-full min-w-0" />
      </div>
    </div>
  );
}
