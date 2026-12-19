export type LineMetricKey =
  | 'activePowerW'
  | 'vRms'
  | 'iRms'
  | 'frequencyHz'
  | 'powerFactor'
  | 'apparentPowerVa'
  | 'reactivePowerVar';

export type EnergyBarMetricKey = 'activeEnergyKwh' | 'reactiveEnergyKvarh';

export type LiveMetricKey = LineMetricKey | EnergyBarMetricKey;

export type TimeWindowMinutes = 2 | 10 | 30;

export type MetricPointStatus = 'normal' | 'warning' | 'critical';

export interface GuideLineSpec {
  value: number;
  label: string;
  tone: 'neutral' | 'warning' | 'critical';
}

export interface LiveMetricSpec {
  key: LiveMetricKey;
  kind: 'line' | 'bar';
  label: string;
  shortLabel: string;
  symbol: string;
  unit: string;
  barUnit?: string;
  decimals: number;
  barDecimals?: number;
  /** Muted per-measurement hues verified >= 5.4:1 on #FFFFFF (light) and >= 6.5:1 on #141923 (dark) */
  lightColor: string;
  darkColor: string;
  /** Optional minimum span so flat signals still read cleanly without jittery micro-scaling */
  minSpan: number;
  /** Hard lower bound if physical quantity is non-negative */
  floorZero?: boolean;
  /** Hard upper bound if bounded (e.g. PF <= 1) */
  ceilValue?: number;
  /** Statutory / safety guide lines (drawn only when inside visible Y scale) */
  guides: GuideLineSpec[];
  /** Statutory limit description for detail modal */
  limitDescription: string;
  /** Classifies a sample value into normal / warning / critical for segment tinting */
  classifyStatus: (value: number) => MetricPointStatus;
}

export const LINE_METRIC_KEYS: LineMetricKey[] = [
  'activePowerW',
  'vRms',
  'iRms',
  'frequencyHz',
  'powerFactor',
  'apparentPowerVa',
  'reactivePowerVar',
];

export const ENERGY_BAR_KEYS: EnergyBarMetricKey[] = [
  'activeEnergyKwh',
  'reactiveEnergyKvarh',
];

export const TIME_WINDOWS: TimeWindowMinutes[] = [2, 10, 30];

export const LIVE_METRIC_SPECS: Record<LiveMetricKey, LiveMetricSpec> = {
  activePowerW: {
    key: 'activePowerW',
    kind: 'line',
    label: 'Active power',
    shortLabel: 'Power',
    symbol: 'P',
    unit: 'W',
    decimals: 2,
    lightColor: '#B84419',
    darkColor: '#FF7A29',
    minSpan: 50,
    floorZero: true,
    guides: [
      { value: 3600, label: '3,600 W warn', tone: 'warning' },
      { value: 4000, label: '4,000 W trip', tone: 'critical' },
    ],
    limitDescription: 'Warning ≥ 3,600 W · Overload trip ≥ 4,000 W',
    classifyStatus: (v) => (v >= 4000 ? 'critical' : v >= 3600 ? 'warning' : 'normal'),
  },
  vRms: {
    key: 'vRms',
    kind: 'line',
    label: 'RMS voltage',
    shortLabel: 'Voltage',
    symbol: 'V',
    unit: 'V',
    decimals: 2,
    lightColor: '#0B6E8C',
    darkColor: '#52B7D8',
    minSpan: 6,
    floorZero: true,
    guides: [
      { value: 216.2, label: '216.2 V min', tone: 'neutral' },
      { value: 243.8, label: '243.8 V max', tone: 'neutral' },
    ],
    limitDescription: 'CEB/LECO statutory band: 216.2 – 243.8 V (230 V ± 6%); sag < 207 V, surge > 253 V',
    classifyStatus: (v) =>
      v < 207.0 || v > 253.0 ? 'critical' : v < 216.2 || v > 243.8 ? 'warning' : 'normal',
  },
  iRms: {
    key: 'iRms',
    kind: 'line',
    label: 'RMS current',
    shortLabel: 'Current',
    symbol: 'A',
    unit: 'A',
    decimals: 3,
    lightColor: '#5B4B9E',
    darkColor: '#A496E8',
    minSpan: 0.5,
    floorZero: true,
    guides: [{ value: 16, label: '16 A limit', tone: 'critical' }],
    limitDescription: 'Continuous outlet limit: 16.0 A',
    classifyStatus: (v) => (v >= 16.0 ? 'critical' : v >= 14.4 ? 'warning' : 'normal'),
  },
  frequencyHz: {
    key: 'frequencyHz',
    kind: 'line',
    label: 'Grid frequency',
    shortLabel: 'Frequency',
    symbol: 'f',
    unit: 'Hz',
    decimals: 2,
    lightColor: '#236245',
    darkColor: '#7EC49E',
    minSpan: 0.4,
    floorZero: false,
    guides: [
      { value: 49.5, label: '49.5 Hz', tone: 'neutral' },
      { value: 50.5, label: '50.5 Hz', tone: 'neutral' },
    ],
    limitDescription: 'CEB/LECO statutory band: 49.50 – 50.50 Hz (50 Hz ± 1%)',
    classifyStatus: (v) => (v < 49.5 || v > 50.5 ? 'critical' : 'normal'),
  },
  powerFactor: {
    key: 'powerFactor',
    kind: 'line',
    label: 'Power factor',
    shortLabel: 'PF',
    symbol: 'PF',
    unit: '',
    decimals: 3,
    lightColor: '#3E6373',
    darkColor: '#8CB6C7',
    minSpan: 0.1,
    floorZero: true,
    ceilValue: 1.0,
    guides: [],
    limitDescription: 'Unsigned power factor (0.000 – 1.000)',
    classifyStatus: (v) => (v < 0.7 ? 'warning' : 'normal'),
  },
  apparentPowerVa: {
    key: 'apparentPowerVa',
    kind: 'line',
    label: 'Apparent power',
    shortLabel: 'Apparent',
    symbol: 'S',
    unit: 'VA',
    decimals: 2,
    lightColor: '#8A4F2B',
    darkColor: '#D6986E',
    minSpan: 50,
    floorZero: true,
    guides: [],
    limitDescription: 'Vector magnitude S = √(P² + Q²)',
    classifyStatus: (v) => (v >= 4500 ? 'critical' : v >= 3800 ? 'warning' : 'normal'),
  },
  reactivePowerVar: {
    key: 'reactivePowerVar',
    kind: 'line',
    label: 'Reactive power',
    shortLabel: 'Reactive',
    symbol: '|Q|',
    unit: 'var',
    decimals: 2,
    lightColor: '#7D4468',
    darkColor: '#C98FB4',
    minSpan: 20,
    floorZero: true,
    guides: [],
    limitDescription: 'Unsigned magnitude |Q| (PZEM-004T v3)',
    classifyStatus: () => 'normal',
  },
  activeEnergyKwh: {
    key: 'activeEnergyKwh',
    kind: 'bar',
    label: 'Active energy',
    shortLabel: 'Active energy',
    symbol: 'E',
    unit: 'kWh',
    barUnit: 'kWh/min',
    decimals: 4,
    barDecimals: 4,
    lightColor: '#236245',
    darkColor: '#7EC49E',
    minSpan: 0.01,
    floorZero: true,
    guides: [],
    limitDescription: '1-minute energy deltas over the last 30 minutes (counter resets count as 0)',
    classifyStatus: () => 'normal',
  },
  reactiveEnergyKvarh: {
    key: 'reactiveEnergyKvarh',
    kind: 'bar',
    label: 'Reactive energy',
    shortLabel: 'Reactive energy',
    symbol: 'Eq',
    unit: 'kVArh',
    barUnit: 'kVArh/min',
    decimals: 4,
    barDecimals: 4,
    lightColor: '#5C5470',
    darkColor: '#A89EC2',
    minSpan: 0.005,
    floorZero: true,
    guides: [],
    limitDescription: '1-minute reactive energy deltas over the last 30 minutes (counter resets count as 0)',
    classifyStatus: () => 'normal',
  },
};

export function formatMetricValue(spec: LiveMetricSpec, value: number, forBar = false): string {
  const decimals = forBar && spec.barDecimals !== undefined ? spec.barDecimals : spec.decimals;
  const unit = forBar && spec.barUnit !== undefined ? spec.barUnit : spec.unit;
  const num = value.toFixed(decimals);
  return unit ? `${num} ${unit}` : num;
}

export function formatTickValue(spec: LiveMetricSpec, value: number): string {
  if (spec.kind === 'bar') {
    if (value === 0) return '0';
    if (value < 0.01) return value.toFixed(4);
    if (value < 0.1) return value.toFixed(3);
    return value.toFixed(2);
  }
  if (spec.key === 'powerFactor') return value.toFixed(2);
  if (spec.key === 'frequencyHz') return value.toFixed(2);
  if (spec.key === 'iRms') return value < 10 ? value.toFixed(2) : value.toFixed(1);
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)}k`;
  if (Math.abs(value) >= 100) return value.toFixed(0);
  if (Math.abs(value) >= 10) return value.toFixed(1);
  return value.toFixed(1);
}

/**
 * Computes nice rounded Y-axis bounds and 3–4 ticks with sensible padding.
 */
export function computeNiceYScale(
  rawMin: number,
  rawMax: number,
  spec: LiveMetricSpec,
  tickTarget = 3
): { min: number; max: number; ticks: number[] } {
  let lo = rawMin;
  let hi = rawMax;

  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0;
    hi = spec.minSpan;
  }

  let span = hi - lo;
  if (span < spec.minSpan) {
    const center = (lo + hi) / 2;
    lo = center - spec.minSpan / 2;
    hi = center + spec.minSpan / 2;
    span = spec.minSpan;
  }

  // Add ~14% vertical padding top & bottom (or top-only for bar charts anchored at 0)
  if (spec.kind === 'bar') {
    lo = 0;
    hi = Math.max(spec.minSpan, hi * 1.18);
  } else {
    const pad = span * 0.14;
    lo -= pad;
    hi += pad;
    if (spec.floorZero && lo < 0) {
      lo = 0;
    }
    if (spec.ceilValue !== undefined && hi > spec.ceilValue) {
      hi = spec.ceilValue;
    }
  }

  const range = Math.max(hi - lo, spec.minSpan * 0.1);
  const roughStep = range / Math.max(1, tickTarget - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  let niceNorm = 1;
  if (norm <= 1.2) niceNorm = 1;
  else if (norm <= 2.2) niceNorm = 2;
  else if (norm <= 5.5) niceNorm = 5;
  else niceNorm = 10;

  const step = niceNorm * mag;
  let niceMin = Math.floor(lo / step) * step;
  let niceMax = Math.ceil(hi / step) * step;

  if (spec.floorZero && niceMin < 0) niceMin = 0;
  if (spec.ceilValue !== undefined && niceMax > spec.ceilValue) niceMax = spec.ceilValue;
  if (niceMax <= niceMin) niceMax = niceMin + step;

  const ticks: number[] = [];
  const count = Math.min(6, Math.max(2, Math.round((niceMax - niceMin) / step) + 1));
  const actualStep = (niceMax - niceMin) / (count - 1);
  for (let i = 0; i < count; i++) {
    const t = niceMin + i * actualStep;
    ticks.push(Math.abs(t) < 1e-12 ? 0 : Number(t.toPrecision(10)));
  }

  return { min: niceMin, max: niceMax, ticks };
}
