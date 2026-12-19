import {
  computeNiceYScale,
  formatTickValue,
  LiveMetricSpec,
  MetricPointStatus,
} from './liveChartConfig';
import { EnergyBarPoint, MetricSample } from './liveMetricsStore';

export type ChartVisualState = 'live' | 'stale' | 'offline' | 'no_data';

export interface ChartThemePalette {
  surface: string;
  foreground: string;
  muted: string;
  grid: string;
  warning: string;
  danger: string;
  series: string;
}

export interface PlotLayout {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  plotW: number;
  plotH: number;
}

export interface RenderedPoint {
  x: number;
  y: number;
  t: number;
  v: number;
  status: MetricPointStatus;
  wasReset?: boolean;
}

export interface DrawFrameResult {
  points: RenderedPoint[];
  layout: PlotLayout;
  yMin: number;
  yMax: number;
}

const GAP_BREAK_MS = 15_000; // Do not connect samples across >15s outages

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Fast zero-Intl clock formatter for Canvas axis labels (avoids constructing
 * Intl.DateTimeFormat on every animation frame across 9 charts).
 */
function formatAxisTime(ms: number, includeSeconds: boolean): string {
  const d = new Date(ms);
  const hh = pad2(d.getHours());
  const mm = pad2(d.getMinutes());
  return includeSeconds ? `${hh}:${mm}:${pad2(d.getSeconds())}` : `${hh}:${mm}`;
}

/**
 * Peak-preserving min/max decimation for dense windows (e.g. 10–30 min at 1 Hz).
 * Emits ONLY exact real samples from the input array (zero invented/interpolated points)
 * while capping Canvas bezier segments to ~plotW / 2 for low CPU cost.
 */
function decimateSamplesForWidth(samples: MetricSample[], maxPoints: number): MetricSample[] {
  const n = samples.length;
  if (n <= maxPoints || maxPoints < 6) return samples;

  const bucketCount = Math.max(2, Math.floor((maxPoints - 2) / 2));
  const innerCount = n - 2;
  const bucketSize = innerCount / bucketCount;
  const out: MetricSample[] = [samples[0]];

  for (let b = 0; b < bucketCount; b++) {
    const start = 1 + Math.floor(b * bucketSize);
    const end = Math.min(n - 1, 1 + Math.floor((b + 1) * bucketSize));
    if (start >= end) continue;

    let minIdx = start;
    let maxIdx = start;
    for (let i = start + 1; i < end; i++) {
      if (samples[i].v < samples[minIdx].v) minIdx = i;
      if (samples[i].v > samples[maxIdx].v) maxIdx = i;
    }

    if (minIdx === maxIdx) {
      out.push(samples[minIdx]);
    } else if (minIdx < maxIdx) {
      out.push(samples[minIdx], samples[maxIdx]);
    } else {
      out.push(samples[maxIdx], samples[minIdx]);
    }
  }

  out.push(samples[n - 1]);
  return out;
}

export function readChartThemePalette(
  element: HTMLElement,
  spec: LiveMetricSpec,
  isDark: boolean
): ChartThemePalette {
  const styles = getComputedStyle(element);
  const rgb = (varName: string, fallback: string) => {
    const val = styles.getPropertyValue(varName).trim();
    return val ? `rgb(${val})` : fallback;
  };
  const borderVal = styles.getPropertyValue('--color-border').trim();

  return {
    surface: rgb('--color-surface', isDark ? '#141923' : '#FFFFFF'),
    foreground: rgb('--color-fg', isDark ? '#F1F5F9' : '#1A1A18'),
    muted: rgb('--color-fg-muted', isDark ? '#B5BEC9' : '#565D62'),
    grid: borderVal ? `rgb(${borderVal} / 0.65)` : isDark ? 'rgba(38,48,68,0.65)' : 'rgba(217,221,224,0.65)',
    warning: rgb('--color-warning', isDark ? '#E3C58A' : '#785315'),
    danger: rgb('--color-danger', isDark ? '#E9A69F' : '#9E3636'),
    series: isDark ? spec.darkColor : spec.lightColor,
  };
}

function getLayout(width: number, height: number, compact: boolean): PlotLayout {
  const left = compact ? 40 : 52;
  const right = width - (compact ? 10 : 14);
  const top = compact ? 8 : 14;
  const bottom = height - (compact ? 18 : 24);
  return {
    width,
    height,
    left,
    right,
    top,
    bottom,
    plotW: Math.max(10, right - left),
    plotH: Math.max(10, bottom - top),
  };
}

/**
 * Computes Fritsch–Carlson monotone cubic Hermite tangents for a contiguous point run.
 * Guarantees smooth curves with zero vertical overshoot beyond real sample values.
 */
function computeMonotoneTangents(pts: RenderedPoint[]): number[] {
  const n = pts.length;
  const m = new Array<number>(n).fill(0);
  if (n < 2) return m;

  const d = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    d[i] = Math.abs(dx) < 1e-6 ? 0 : (pts[i + 1].y - pts[i].y) / dx;
  }

  m[0] = d[0];
  m[n - 1] = d[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (d[i - 1] + d[i]) * 0.5;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const tau = 3 / h;
        m[i] = tau * a * d[i];
        m[i + 1] = tau * b * d[i];
      }
    }
  }

  return m;
}

function worstStatus(a: MetricPointStatus, b: MetricPointStatus): MetricPointStatus {
  if (a === 'critical' || b === 'critical') return 'critical';
  if (a === 'warning' || b === 'warning') return 'warning';
  return 'normal';
}

function statusStrokeColor(
  status: MetricPointStatus,
  visualState: ChartVisualState,
  palette: ChartThemePalette
): string {
  if (visualState === 'stale') return palette.muted;
  if (status === 'critical') return palette.danger;
  if (status === 'warning') return palette.warning;
  return palette.series;
}

function drawGridAndAxes(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout,
  spec: LiveMetricSpec,
  ticks: number[],
  yMin: number,
  yMax: number,
  windowStartMs: number,
  windowEndMs: number,
  palette: ChartThemePalette,
  compact: boolean
): void {
  const { left, right, top, bottom, plotW, plotH } = layout;
  const ySpan = Math.max(1e-9, yMax - yMin);
  const toY = (v: number) => bottom - ((v - yMin) / ySpan) * plotH;

  ctx.save();
  ctx.font = compact
    ? '10px "IBM Plex Sans", system-ui, sans-serif'
    : '11px "IBM Plex Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';

  // Light horizontal grid + rounded Y ticks
  ctx.lineWidth = 1;
  for (let i = 0; i < ticks.length; i++) {
    const val = ticks[i];
    const y = Math.round(toY(val)) + 0.5;
    if (y < top - 1 || y > bottom + 1) continue;

    ctx.strokeStyle = palette.grid;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();

    ctx.fillStyle = palette.muted;
    ctx.fillText(formatTickValue(spec, val), left - 6, y);
  }

  // Guide lines — drawn ONLY when inside the visible Y scale
  for (const guide of spec.guides) {
    if (guide.value < yMin || guide.value > yMax) continue;
    const gy = Math.round(toY(guide.value)) + 0.5;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeStyle =
      guide.tone === 'critical'
        ? palette.danger
        : guide.tone === 'warning'
        ? palette.warning
        : palette.muted;
    ctx.globalAlpha = guide.tone === 'neutral' ? 0.55 : 0.78;
    ctx.beginPath();
    ctx.moveTo(left, gy);
    ctx.lineTo(right, gy);
    ctx.stroke();

    if (!compact || plotH >= 64) {
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.textAlign = 'right';
      ctx.textBaseline = gy - top < 14 ? 'top' : 'bottom';
      ctx.font = '9.5px "IBM Plex Sans", system-ui, sans-serif';
      ctx.fillText(guide.label, right - 2, gy - top < 14 ? gy + 2 : gy - 2);
    }
    ctx.restore();
  }

  // X-axis edge time labels (start & end of visible window)
  const includeSeconds = !compact;

  ctx.fillStyle = palette.muted;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(formatAxisTime(windowStartMs, includeSeconds), left, bottom + 4);

  if (!compact && plotW > 260) {
    ctx.textAlign = 'center';
    ctx.fillText(formatAxisTime((windowStartMs + windowEndMs) / 2, includeSeconds), left + plotW / 2, bottom + 4);
  }

  ctx.textAlign = 'right';
  ctx.fillText(formatAxisTime(windowEndMs, includeSeconds), right, bottom + 4);

  ctx.restore();
}

export interface DrawLineChartArgs {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  spec: LiveMetricSpec;
  samples: MetricSample[];
  windowStartMs: number;
  windowEndMs: number;
  nowMs: number;
  visualState: ChartVisualState;
  palette: ChartThemePalette;
  compact: boolean;
  reducedMotion: boolean;
  revealProgress: number; // 0..1 one-time draw-in
  activeIndex: number | null; // hover / touch / keyboard index
}

export function drawLiveLineChart(args: DrawLineChartArgs): DrawFrameResult {
  const {
    ctx,
    width,
    height,
    spec,
    samples,
    windowStartMs,
    windowEndMs,
    nowMs,
    visualState,
    palette,
    compact,
    reducedMotion,
    revealProgress,
    activeIndex,
  } = args;

  ctx.clearRect(0, 0, width, height);
  const layout = getLayout(width, height, compact);
  const { left, right, top, bottom, plotW, plotH } = layout;

  if (samples.length === 0 || visualState === 'no_data') {
    const emptyScale = computeNiceYScale(0, spec.minSpan, spec, compact ? 3 : 4);
    drawGridAndAxes(
      ctx,
      layout,
      spec,
      emptyScale.ticks,
      emptyScale.min,
      emptyScale.max,
      windowStartMs,
      windowEndMs,
      palette,
      compact
    );
    ctx.save();
    ctx.fillStyle = palette.muted;
    ctx.font = '12px "IBM Plex Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Waiting for readings', left + plotW / 2, top + plotH / 2);
    ctx.restore();
    return { points: [], layout, yMin: emptyScale.min, yMax: emptyScale.max };
  }

  let rawMin = Infinity;
  let rawMax = -Infinity;
  for (const s of samples) {
    if (s.v < rawMin) rawMin = s.v;
    if (s.v > rawMax) rawMax = s.v;
  }

  const scale = computeNiceYScale(rawMin, rawMax, spec, compact ? 3 : 4);
  const yMin = scale.min;
  const yMax = scale.max;
  const ySpan = Math.max(1e-9, yMax - yMin);
  const tSpan = Math.max(1, windowEndMs - windowStartMs);

  drawGridAndAxes(
    ctx,
    layout,
    spec,
    scale.ticks,
    yMin,
    yMax,
    windowStartMs,
    windowEndMs,
    palette,
    compact
  );

  // Cap rendered segments via peak-preserving min/max decimation for dense windows
  const maxDrawPoints = Math.max(96, Math.min(240, Math.floor(plotW / 2)));
  const drawSamples = decimateSamplesForWidth(samples, maxDrawPoints);

  // Project real samples to pixel coordinates (no invented values)
  const points: RenderedPoint[] = new Array(drawSamples.length);
  for (let i = 0; i < drawSamples.length; i++) {
    const s = drawSamples[i];
    points[i] = {
      x: left + ((s.t - windowStartMs) / tSpan) * plotW,
      y: bottom - ((s.v - yMin) / ySpan) * plotH,
      t: s.t,
      v: s.v,
      status: spec.classifyStatus(s.v),
    };
  }

  // Split into contiguous runs when gap > GAP_BREAK_MS (never fabricate bridges across outages)
  const runs: RenderedPoint[][] = [];
  let currentRun: RenderedPoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    if (points[i].t - points[i - 1].t > GAP_BREAK_MS) {
      runs.push(currentRun);
      currentRun = [points[i]];
    } else {
      currentRun.push(points[i]);
    }
  }
  runs.push(currentRun);

  // Clip plot region (and apply one-time draw-in reveal on first mount)
  const revealWidth = Math.max(0, Math.min(1, revealProgress)) * plotW;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top - 2, revealWidth + 1, plotH + 4);
  ctx.clip();

  const baseFillColor = visualState === 'stale' ? palette.muted : palette.series;

  for (const run of runs) {
    if (run.length < 2) continue;
    const tangents = computeMonotoneTangents(run);

    // 1. Flat 8% opacity area fill under the monotone curve (no gradients)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(run[0].x, bottom);
    ctx.lineTo(run[0].x, run[0].y);
    for (let i = 0; i < run.length - 1; i++) {
      const p0 = run[i];
      const p1 = run[i + 1];
      const dx = (p1.x - p0.x) / 3;
      ctx.bezierCurveTo(
        p0.x + dx,
        p0.y + tangents[i] * dx,
        p1.x - dx,
        p1.y - tangents[i + 1] * dx,
        p1.x,
        p1.y
      );
    }
    ctx.lineTo(run[run.length - 1].x, bottom);
    ctx.closePath();
    ctx.fillStyle = baseFillColor;
    ctx.globalAlpha = 0.08;
    ctx.fill();
    ctx.restore();

    // 2. Smooth 2px monotone curve with per-segment status color tinting (batched by color)
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    let batchColor = statusStrokeColor(worstStatus(run[0].status, run[1].status), visualState, palette);
    ctx.beginPath();
    ctx.moveTo(run[0].x, run[0].y);

    for (let i = 0; i < run.length - 1; i++) {
      const p0 = run[i];
      const p1 = run[i + 1];
      const segColor = statusStrokeColor(worstStatus(p0.status, p1.status), visualState, palette);
      if (segColor !== batchColor) {
        ctx.strokeStyle = batchColor;
        ctx.stroke();
        batchColor = segColor;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
      }
      const dx = (p1.x - p0.x) / 3;
      ctx.bezierCurveTo(
        p0.x + dx,
        p0.y + tangents[i] * dx,
        p1.x - dx,
        p1.y - tangents[i + 1] * dx,
        p1.x,
        p1.y
      );
    }
    ctx.strokeStyle = batchColor;
    ctx.stroke();
  }

  // 3. Min & Max markers inside the visible window (single pass, zero extra array allocation)
  let minPt: RenderedPoint | null = null;
  let maxPt: RenderedPoint | null = null;
  let visibleCount = 0;
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (pt.x < left || pt.x > right) continue;
    visibleCount++;
    if (!minPt || pt.v < minPt.v) minPt = pt;
    if (!maxPt || pt.v > maxPt.v) maxPt = pt;
  }
  if (visibleCount >= 2 && minPt && maxPt && maxPt.v > minPt.v) {
    const drawExtremaMarker = (pt: RenderedPoint, isMax: boolean) => {
      ctx.save();
      ctx.fillStyle = palette.surface;
      ctx.strokeStyle = statusStrokeColor(pt.status, visualState, palette);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (!compact) {
        ctx.fillStyle = palette.muted;
        ctx.font = '10px "IBM Plex Sans", system-ui, sans-serif';
        ctx.textAlign = pt.x > right - 54 ? 'right' : pt.x < left + 54 ? 'left' : 'center';
        ctx.textBaseline = isMax ? 'bottom' : 'top';
        const tag = isMax ? `Max ${formatTickValue(spec, pt.v)}` : `Min ${formatTickValue(spec, pt.v)}`;
        ctx.fillText(tag, pt.x, isMax ? Math.max(top + 10, pt.y - 6) : Math.min(bottom - 10, pt.y + 6));
      }
      ctx.restore();
    };
    drawExtremaMarker(maxPt, true);
    drawExtremaMarker(minPt, false);
  }

  ctx.restore();

  // 4. Latest point dot (+ subtle pulse ring ONLY while LIVE & reducedMotion=false)
  const latest = points[points.length - 1];
  if (latest && latest.x >= left && latest.x <= right + 2 && revealProgress >= 0.95) {
    const dotColor = statusStrokeColor(latest.status, visualState, palette);
    if (visualState === 'live' && !reducedMotion) {
      const phase = (nowMs % 1800) / 1800;
      const ringRadius = 4 + phase * 6.5;
      const ringAlpha = (1 - phase) * 0.34;
      ctx.save();
      ctx.beginPath();
      ctx.arc(latest.x, latest.y, ringRadius, 0, Math.PI * 2);
      ctx.strokeStyle = dotColor;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = ringAlpha;
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(latest.x, latest.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = palette.surface;
    ctx.stroke();
    ctx.restore();
  }

  // 5. Hover / touch / keyboard crosshair
  if (activeIndex !== null && activeIndex >= 0 && activeIndex < points.length) {
    const pt = points[activeIndex];
    if (pt.x >= left && pt.x <= right) {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = palette.muted;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(pt.x) + 0.5, top);
      ctx.lineTo(Math.round(pt.x) + 0.5, bottom);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = statusStrokeColor(pt.status, visualState, palette);
      ctx.stroke();
      ctx.restore();
    }
  }

  return { points, layout, yMin, yMax };
}

export interface DrawBarChartArgs {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  spec: LiveMetricSpec;
  bars: readonly EnergyBarPoint[];
  windowStartMs: number;
  windowEndMs: number;
  visualState: ChartVisualState;
  palette: ChartThemePalette;
  compact: boolean;
  revealProgress: number;
  activeIndex: number | null;
}

export function drawEnergyBarChart(args: DrawBarChartArgs): DrawFrameResult {
  const {
    ctx,
    width,
    height,
    spec,
    bars,
    windowStartMs,
    windowEndMs,
    visualState,
    palette,
    compact,
    revealProgress,
    activeIndex,
  } = args;

  ctx.clearRect(0, 0, width, height);
  const layout = getLayout(width, height, compact);
  const { left, top, bottom, plotW, plotH } = layout;

  if (bars.length === 0 || visualState === 'no_data') {
    const emptyScale = computeNiceYScale(0, spec.minSpan, spec, compact ? 3 : 4);
    drawGridAndAxes(
      ctx,
      layout,
      spec,
      emptyScale.ticks,
      emptyScale.min,
      emptyScale.max,
      windowStartMs,
      windowEndMs,
      palette,
      compact
    );
    ctx.save();
    ctx.fillStyle = palette.muted;
    ctx.font = '12px "IBM Plex Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Waiting for 1-min rollups', left + plotW / 2, top + plotH / 2);
    ctx.restore();
    return { points: [], layout, yMin: emptyScale.min, yMax: emptyScale.max };
  }

  let rawMax = 0;
  for (const b of bars) {
    if (b.v > rawMax) rawMax = b.v;
  }

  const scale = computeNiceYScale(0, rawMax, spec, compact ? 3 : 4);
  const yMin = 0;
  const yMax = scale.max;
  const ySpan = Math.max(1e-9, yMax - yMin);
  const tSpan = Math.max(60_000, windowEndMs - windowStartMs);

  drawGridAndAxes(
    ctx,
    layout,
    spec,
    scale.ticks,
    yMin,
    yMax,
    windowStartMs,
    windowEndMs,
    palette,
    compact
  );

  const slotW = plotW / Math.max(bars.length, 30);
  const barW = Math.max(2, Math.min(12, slotW * 0.68));
  const barColor = visualState === 'stale' ? palette.muted : palette.series;
  const points: RenderedPoint[] = [];

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, plotW * Math.max(0, Math.min(1, revealProgress)) + 1, plotH + 2);
  ctx.clip();

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const ratio = (b.t - windowStartMs) / tSpan;
    const cx = left + Math.max(barW / 2, Math.min(plotW - barW / 2, ratio * plotW));
    const barH = Math.max(b.v > 0 ? 1.5 : 0, ((b.v - yMin) / ySpan) * plotH);
    const y = bottom - barH;

    points.push({
      x: cx,
      y,
      t: b.t,
      v: b.v,
      status: b.wasReset ? 'warning' : 'normal',
      wasReset: b.wasReset,
    });

    const isFocused = activeIndex === i;
    if (barH > 0) {
      ctx.fillStyle = barColor;
      ctx.globalAlpha = isFocused ? 1 : 0.78;
      ctx.fillRect(cx - barW / 2, y, barW, barH);
    }

    if (b.wasReset) {
      // Non-color reset marker at baseline so counter resets are clearly signalled
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.warning;
      ctx.fillRect(cx - barW / 2, bottom - 2.5, barW, 2.5);
    }
  }
  ctx.restore();

  // Hover / touch / keyboard crosshair
  if (activeIndex !== null && activeIndex >= 0 && activeIndex < points.length) {
    const pt = points[activeIndex];
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = palette.muted;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(pt.x) + 0.5, top);
    ctx.lineTo(Math.round(pt.x) + 0.5, bottom);
    ctx.stroke();
    ctx.restore();
  }

  return { points, layout, yMin, yMax };
}

export function findNearestRenderedPoint(
  points: RenderedPoint[],
  xPx: number
): number | null {
  if (points.length === 0) return null;
  let bestIdx = 0;
  let bestDist = Math.abs(points[0].x - xPx);
  for (let i = 1; i < points.length; i++) {
    const d = Math.abs(points[i].x - xPx);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}
