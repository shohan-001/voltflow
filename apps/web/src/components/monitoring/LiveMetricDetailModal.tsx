import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { SegmentedControl } from '../ui/SegmentedControl';
import {
  formatMetricValue,
  LIVE_METRIC_SPECS,
  LiveMetricKey,
  EnergyBarMetricKey,
  LineMetricKey,
  TIME_WINDOWS,
  TimeWindowMinutes,
} from '../../lib/liveChartConfig';
import {
  ENERGY_BAR_WINDOW_MINUTES,
  liveMetricsStore,
  LiveMetricsStore,
  WindowStats,
} from '../../lib/liveMetricsStore';
import { ChartVisualState } from '../../lib/liveChartCanvas';
import { LiveMetricChart } from './LiveMetricChart';

interface LiveMetricDetailModalProps {
  metricKey: LiveMetricKey | null;
  onClose: () => void;
  visualState: ChartVisualState;
  lastUpdateTimeText?: string | null;
  store?: LiveMetricsStore;
}

export function LiveMetricDetailModal({
  metricKey,
  onClose,
  visualState,
  lastUpdateTimeText,
  store = liveMetricsStore,
}: LiveMetricDetailModalProps) {
  const snapshot = useSyncExternalStore(store.subscribeMeta, store.getSnapshot, store.getSnapshot);
  const [stats, setStats] = useState<WindowStats>({
    count: 0,
    min: null,
    max: null,
    avg: null,
    latest: null,
    minSample: null,
    maxSample: null,
  });

  useEffect(() => {
    if (!metricKey) return;
    const spec = LIVE_METRIC_SPECS[metricKey];
    const compute = () => {
      if (spec.kind === 'bar') {
        setStats(store.getEnergyBarStats(metricKey as EnergyBarMetricKey));
      } else {
        const now = Date.now();
        setStats(
          store
            .getLineBuffer(metricKey as LineMetricKey)
            .getWindowStats(now - snapshot.windowMinutes * 60_000, now)
        );
      }
    };
    compute();
    const unsub = store.subscribeData(compute);
    const timer = setInterval(compute, 1000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [metricKey, snapshot.windowMinutes, store]);

  if (!metricKey) return null;

  const spec = LIVE_METRIC_SPECS[metricKey];
  const isBar = spec.kind === 'bar';
  const fmt = (v: number | null) => (v === null ? '--' : formatMetricValue(spec, v, isBar));

  return (
    <Dialog
      open={Boolean(metricKey)}
      onClose={onClose}
      closeOnBackdropClick
      className="max-w-3xl"
      title={
        <span className="flex items-baseline gap-2">
          <span>{spec.label}</span>
          <span className="text-sm font-normal text-muted-foreground">({spec.symbol})</span>
        </span>
      }
      description={spec.limitDescription}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <Link
            to="/history"
            onClick={onClose}
            className="inline-flex min-h-touch items-center gap-1.5 text-sm font-medium text-accent-foreground underline"
          >
            <span>Open full History page</span>
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
          </Link>
          <span className="text-xs text-muted-foreground tabular-nums">
            {isBar
              ? `${stats.count} × 1-min buckets (last ${ENERGY_BAR_WINDOW_MINUTES} min)`
              : `${stats.count.toLocaleString()} samples in last ${snapshot.windowMinutes} min`}
          </span>
        </div>
      }
    >
      <div className="space-y-4">
        {!isBar && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Time window</span>
            <SegmentedControl
              label="Chart time window"
              value={String(snapshot.windowMinutes)}
              onChange={(val) => store.setWindowMinutes(Number(val) as TimeWindowMinutes)}
              options={TIME_WINDOWS.map((m) => ({ value: String(m), label: `${m} min` }))}
            />
          </div>
        )}

        <LiveMetricChart
          metricKey={metricKey}
          visualState={visualState}
          lastUpdateTimeText={lastUpdateTimeText}
          height={260}
          compact={false}
          store={store}
        />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-control border border-border bg-background p-3">
            <div className="text-xs text-muted-foreground">Latest</div>
            <div className="mt-1 text-base font-medium text-foreground tabular-nums">
              {fmt(stats.latest?.v ?? null)}
            </div>
          </div>
          <div className="rounded-control border border-border bg-background p-3">
            <div className="text-xs text-muted-foreground">Minimum</div>
            <div className="mt-1 text-base font-medium text-foreground tabular-nums">
              {fmt(stats.min)}
            </div>
          </div>
          <div className="rounded-control border border-border bg-background p-3">
            <div className="text-xs text-muted-foreground">Average</div>
            <div className="mt-1 text-base font-medium text-foreground tabular-nums">
              {fmt(stats.avg)}
            </div>
          </div>
          <div className="rounded-control border border-border bg-background p-3">
            <div className="text-xs text-muted-foreground">Maximum</div>
            <div className="mt-1 text-base font-medium text-foreground tabular-nums">
              {fmt(stats.max)}
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
