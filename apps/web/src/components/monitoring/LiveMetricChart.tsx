import React, { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { cn } from '../../lib/utils';
import { Skeleton } from '../ui/Skeleton';
import {
  formatMetricValue,
  LIVE_METRIC_SPECS,
  LiveMetricKey,
  EnergyBarMetricKey,
  LineMetricKey,
  TimeWindowMinutes,
} from '../../lib/liveChartConfig';
import {
  ENERGY_BAR_WINDOW_MINUTES,
  liveMetricsStore,
  LiveMetricsStore,
} from '../../lib/liveMetricsStore';
import { sharedChartLoop, SharedChartAnimationLoop } from '../../lib/liveChartLoop';
import {
  ChartThemePalette,
  ChartVisualState,
  drawEnergyBarChart,
  drawLiveLineChart,
  findNearestRenderedPoint,
  readChartThemePalette,
  RenderedPoint,
} from '../../lib/liveChartCanvas';

export interface LiveMetricChartProps {
  metricKey: LiveMetricKey;
  /** Live / stale / offline / no_data visual state */
  visualState: ChartVisualState;
  /** Optional formatted timestamp shown when stale ("Last update hh:mm:ss") */
  lastUpdateTimeText?: string | null;
  /** Optional height in px (fixed to guarantee zero CLS) */
  height?: number;
  /** Compact mode for inline dashboard rows vs full detail modal */
  compact?: boolean;
  /** Clicking (or pressing Enter/Space) opens the enlarged detail view */
  onOpenDetail?: (metricKey: LiveMetricKey) => void;
  /** Injectable store & animation loop for deterministic unit testing */
  store?: LiveMetricsStore;
  loop?: SharedChartAnimationLoop;
  className?: string;
}

const SR_UPDATE_INTERVAL_MS = 10_000;
const DRAW_IN_DURATION_MS = 450;

export function buildChartSummaryText(
  metricKey: LiveMetricKey,
  windowMinutes: TimeWindowMinutes,
  visualState: ChartVisualState,
  stats: { count: number; min: number | null; max: number | null; latest: { v: number } | null }
): string {
  const spec = LIVE_METRIC_SPECS[metricKey];
  if (visualState === 'no_data' || stats.count === 0 || stats.min === null || stats.max === null || !stats.latest) {
    return `${spec.label}: waiting for readings.`;
  }

  const isBar = spec.kind === 'bar';
  const mins = isBar ? ENERGY_BAR_WINDOW_MINUTES : windowMinutes;
  const minText = formatMetricValue(spec, stats.min, isBar);
  const maxText = formatMetricValue(spec, stats.max, isBar);
  const nowText = formatMetricValue(spec, stats.latest.v, isBar);
  const statePrefix =
    visualState === 'stale' ? 'Stale. ' : visualState === 'offline' ? 'Meter offline. ' : '';

  return `${statePrefix}${spec.label} over the last ${mins} minutes: minimum ${minText}, maximum ${maxText}, now ${nowText}.`;
}

export const LiveMetricChart = React.memo(function LiveMetricChart({
  metricKey,
  visualState,
  lastUpdateTimeText,
  height = 84,
  compact = true,
  onOpenDetail,
  store = liveMetricsStore,
  loop = sharedChartLoop,
  className,
}: LiveMetricChartProps) {
  const spec = LIVE_METRIC_SPECS[metricKey];
  const { theme } = useTheme();
  const instanceId = useId();

  const snapshot = useSyncExternalStore(store.subscribeMeta, store.getSnapshot, store.getSnapshot);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 260, height });
  const paletteRef = useRef<ChartThemePalette | null>(null);
  const renderedPointsRef = useRef<RenderedPoint[]>([]);
  const activeIndexRef = useRef<number | null>(null);
  const revealStartRef = useRef<number | null>(null);
  const frozenAtMsRef = useRef<number | null>(null);

  const [hoveredPoint, setHoveredPoint] = useState<RenderedPoint | null>(null);
  const [srSummary, setSrSummary] = useState<string>(() =>
    buildChartSummaryText(metricKey, snapshot.windowMinutes, visualState, {
      count: 0,
      min: null,
      max: null,
      latest: null,
    })
  );
  const lastSrUpdateRef = useRef<number>(0);

  const isBar = spec.kind === 'bar';
  const isLoading = isBar
    ? snapshot.energyStatus === 'loading' && store.getEnergyBars(metricKey as EnergyBarMetricKey).length === 0
    : snapshot.prefillStatus === 'loading' && store.getLineBuffer(metricKey as LineMetricKey).length === 0;
  const prefillFailed = isBar
    ? snapshot.energyStatus === 'error'
    : snapshot.prefillStatus === 'error';

  // Freeze timestamp when entering offline/stale so axes stop scrolling cleanly
  useEffect(() => {
    if (visualState === 'offline' || visualState === 'stale') {
      if (frozenAtMsRef.current === null) {
        frozenAtMsRef.current = snapshot.lastSampleAtMs ?? Date.now();
      }
    } else {
      frozenAtMsRef.current = null;
    }
  }, [visualState, snapshot.lastSampleAtMs]);

  // Reset one-time draw-in when device switches
  useEffect(() => {
    revealStartRef.current = null;
    activeIndexRef.current = null;
    setHoveredPoint(null);
  }, [snapshot.deviceId]);

  // Refresh cached CSS theme palette only when theme changes (never inside rAF!)
  useEffect(() => {
    if (containerRef.current) {
      paletteRef.current = readChartThemePalette(containerRef.current, spec, theme === 'dark');
      loop.drawOneNow(instanceId);
    }
  }, [theme, spec, loop, instanceId]);

  const prefillStatus = isBar ? snapshot.energyStatus : snapshot.prefillStatus;

  // Throttled screen-reader summary (updated at most once every 10 seconds, or on window/state/prefill-ready change)
  const updateSrSummary = useCallback(
    (force = false) => {
      const now = Date.now();
      if (!force && now - lastSrUpdateRef.current < SR_UPDATE_INTERVAL_MS) {
        return;
      }
      lastSrUpdateRef.current = now;
      const stats = isBar
        ? store.getEnergyBarStats(metricKey as EnergyBarMetricKey)
        : store
            .getLineBuffer(metricKey as LineMetricKey)
            .getWindowStats(now - snapshot.windowMinutes * 60_000, now);
      setSrSummary(buildChartSummaryText(metricKey, snapshot.windowMinutes, visualState, stats));
    },
    [isBar, metricKey, snapshot.windowMinutes, store, visualState]
  );

  useEffect(() => {
    updateSrSummary(true);
    const timer = setInterval(() => updateSrSummary(false), SR_UPDATE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [updateSrSummary, prefillStatus]);

  // Core draw function invoked by the single shared rAF loop (zero React renders per tick!)
  const drawFrame = useCallback(
    (nowMs: number, reducedMotion: boolean) => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height: h } = sizeRef.current;
      if (width <= 0 || h <= 0) return;

      const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (!paletteRef.current) {
        paletteRef.current = readChartThemePalette(container, spec, theme === 'dark');
      }
      const palette = paletteRef.current;

      const effectiveEndMs =
        visualState === 'offline' || visualState === 'stale'
          ? frozenAtMsRef.current ?? store.getSnapshot().lastSampleAtMs ?? nowMs
          : nowMs;

      if (isBar) {
        const bars = store.getEnergyBars(metricKey as EnergyBarMetricKey);
        const windowStartMs = effectiveEndMs - ENERGY_BAR_WINDOW_MINUTES * 60_000;

        let reveal = 1;
        if (bars.length > 0 && !reducedMotion) {
          if (revealStartRef.current === null) revealStartRef.current = nowMs;
          const elapsed = (nowMs - revealStartRef.current) / DRAW_IN_DURATION_MS;
          reveal = elapsed >= 1 ? 1 : 1 - Math.pow(1 - Math.max(0, elapsed), 3);
        }
        // Once the one-time mount draw-in completes, energy bar charts stop continuous rAF redraws
        // and only redraw when new 1-minute buckets arrive, on hover/focus, resize, or theme change.
        if (reveal >= 1) {
          loop.setAnimated(instanceId, false);
        }

        const result = drawEnergyBarChart({
          ctx,
          width,
          height: h,
          spec,
          bars,
          windowStartMs,
          windowEndMs: effectiveEndMs,
          visualState,
          palette,
          compact,
          revealProgress: reveal,
          activeIndex: activeIndexRef.current,
        });
        renderedPointsRef.current = result.points;
      } else {
        const winMin = store.getSnapshot().windowMinutes;
        const windowStartMs = effectiveEndMs - winMin * 60_000;
        const samples = store
          .getLineBuffer(metricKey as LineMetricKey)
          .getVisibleSlice(windowStartMs, effectiveEndMs, true);

        let reveal = 1;
        if (samples.length > 0 && !reducedMotion) {
          if (revealStartRef.current === null) revealStartRef.current = nowMs;
          const elapsed = (nowMs - revealStartRef.current) / DRAW_IN_DURATION_MS;
          reveal = elapsed >= 1 ? 1 : 1 - Math.pow(1 - Math.max(0, elapsed), 3);
        }

        const result = drawLiveLineChart({
          ctx,
          width,
          height: h,
          spec,
          samples,
          windowStartMs,
          windowEndMs: effectiveEndMs,
          nowMs,
          visualState,
          palette,
          compact,
          reducedMotion,
          revealProgress: reveal,
          activeIndex: activeIndexRef.current,
        });
        renderedPointsRef.current = result.points;
      }

      ctx.restore();
    },
    [compact, isBar, metricKey, spec, store, theme, visualState]
  );

  // Measure container via ResizeObserver & register with the single shared animation loop
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(120, Math.floor(rect.width) || 260);
      sizeRef.current = { width: w, height };
    };
    updateSize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        updateSize();
        loop.drawOneNow(instanceId);
      });
      ro.observe(container);
    }

    const shouldAnimate = isBar ? revealStartRef.current === null : visualState === 'live';
    const unregisterLoop = loop.register(instanceId, drawFrame, { animated: shouldAnimate });
    // In reduced-motion mode (or for bar/stale/offline updates), redraw once per sample arrival
    const unsubData = store.subscribeData(() => {
      if (loop.isReducedMotion() || visualState !== 'live' || isBar) {
        loop.drawOneNow(instanceId);
      }
      updateSrSummary(false);
    });

    return () => {
      ro?.disconnect();
      unregisterLoop();
      unsubData();
    };
  }, [drawFrame, height, instanceId, isBar, loop, store, updateSrSummary, visualState]);

  const setActiveAtX = (clientX: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const xPx = clientX - rect.left;
    const idx = findNearestRenderedPoint(renderedPointsRef.current, xPx);
    if (idx !== activeIndexRef.current) {
      activeIndexRef.current = idx;
      setHoveredPoint(idx !== null ? renderedPointsRef.current[idx] ?? null : null);
      loop.drawOneNow(instanceId);
    }
  };

  const clearHover = () => {
    if (activeIndexRef.current !== null) {
      activeIndexRef.current = null;
      setHoveredPoint(null);
      loop.drawOneNow(instanceId);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const pts = renderedPointsRef.current;
    if (event.key === 'Enter' || event.key === ' ') {
      if (onOpenDetail) {
        event.preventDefault();
        onOpenDetail(metricKey);
      }
      return;
    }
    if (event.key === 'Escape') {
      clearHover();
      return;
    }
    if (pts.length === 0) return;

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      let nextIdx = activeIndexRef.current ?? pts.length - 1;
      if (event.key === 'ArrowLeft') nextIdx = Math.max(0, nextIdx - 1);
      else if (event.key === 'ArrowRight') nextIdx = Math.min(pts.length - 1, nextIdx + 1);
      else if (event.key === 'Home') nextIdx = 0;
      else if (event.key === 'End') nextIdx = pts.length - 1;

      activeIndexRef.current = nextIdx;
      setHoveredPoint(pts[nextIdx] ?? null);
      loop.drawOneNow(instanceId);
    }
  };

  const tooltipTime = hoveredPoint
    ? new Date(hoveredPoint.t).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : null;

  const tooltipValue = hoveredPoint ? formatMetricValue(spec, hoveredPoint.v, isBar) : null;
  const tooltipStatusLabel = hoveredPoint?.wasReset
    ? 'Counter reset'
    : hoveredPoint?.status === 'critical'
    ? 'Critical'
    : hoveredPoint?.status === 'warning'
    ? 'Warning'
    : null;

  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <div
        ref={containerRef}
        role={onOpenDetail ? 'button' : 'img'}
        tabIndex={0}
        aria-label={`${srSummary}${onOpenDetail ? ' Press Enter to expand.' : ''}`}
        data-testid={`live-chart-${metricKey}`}
        data-chart-state={visualState}
        style={{ height }}
        onClick={() => onOpenDetail?.(metricKey)}
        onPointerMove={(e) => setActiveAtX(e.clientX)}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') setActiveAtX(e.clientX);
        }}
        onPointerLeave={clearHover}
        onBlur={clearHover}
        onKeyDown={handleKeyDown}
        className={cn(
          'relative w-full select-none overflow-hidden rounded-control border border-border/70 bg-surface',
          onOpenDetail && 'cursor-pointer hover:border-border-control'
        )}
      >
        {isLoading ? (
          <div className="flex h-full w-full items-center p-2" role="status" aria-label={`Loading ${spec.label} chart`}>
            <Skeleton className="h-full w-full" />
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="block h-full w-full"
          />
        )}

        {/* Hover / touch / keyboard crosshair tooltip */}
        {hoveredPoint && tooltipValue && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute top-1.5 z-10 rounded border border-border-control bg-surface px-2 py-1 text-[11px] leading-tight text-foreground tabular-nums"
            style={{
              left:
                hoveredPoint.x > sizeRef.current.width * 0.58
                  ? undefined
                  : Math.max(6, Math.min(sizeRef.current.width - 130, hoveredPoint.x + 8)),
              right:
                hoveredPoint.x > sizeRef.current.width * 0.58
                  ? Math.max(6, sizeRef.current.width - hoveredPoint.x + 8)
                  : undefined,
            }}
          >
            <div className="font-medium text-foreground">{tooltipValue}</div>
            <div className="text-[10px] text-muted-foreground">
              {tooltipTime}
              {tooltipStatusLabel ? ` · ${tooltipStatusLabel}` : ''}
            </div>
          </div>
        )}

        {/* Stale / Offline calm state overlay badge (non-color signal) */}
        {!isLoading && visualState === 'stale' && (
          <div className="pointer-events-none absolute right-2 top-1.5 rounded border border-border-control bg-surface px-1.5 py-0.5 text-[10px] text-muted-foreground tabular-nums">
            Last update {lastUpdateTimeText || '--:--:--'}
          </div>
        )}
        {!isLoading && visualState === 'offline' && (
          <div className="pointer-events-none absolute right-2 top-1.5 rounded border border-border-control bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            Meter offline
          </div>
        )}
      </div>

      {/* Screen-reader live summary updated <= every 10s */}
      <span className="sr-only" data-testid={`live-chart-sr-${metricKey}`}>
        {srSummary}
      </span>

      {/* Calm inline prefill-failed message while live readings continue drawing */}
      {prefillFailed && (
        <p className="text-[11px] text-muted-foreground" role="status">
          {isBar
            ? '30-minute energy history unavailable.'
            : 'History prefill unavailable — live readings continue.'}
        </p>
      )}
    </div>
  );
});
