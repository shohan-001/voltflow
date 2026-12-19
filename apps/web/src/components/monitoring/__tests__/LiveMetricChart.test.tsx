import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../../../context/ThemeContext';
import { LiveMetricChart, buildChartSummaryText } from '../LiveMetricChart';
import { LiveMetricDetailModal } from '../LiveMetricDetailModal';
import { LiveMetricsStore } from '../../../lib/liveMetricsStore';
import { SharedChartAnimationLoop } from '../../../lib/liveChartLoop';

function createMockCanvasContext() {
  return {
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    closePath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    lineCap: 'round',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  } as unknown as CanvasRenderingContext2D;
}

let mockCtx: CanvasRenderingContext2D;
let reducedMotion = false;

beforeEach(() => {
  reducedMotion = false;
  mockCtx = createMockCanvasContext();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx);
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? reducedMotion : false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('LiveMetricChart states, accessibility, reduced motion, and layout stability', () => {
  it('renders loading skeleton, prefill failed calm notice, stale timestamp, offline badge, and no-data state', async () => {
    const store = new LiveMetricsStore();
    const loop = new SharedChartAnimationLoop(33);
    store.setDevice('e83dc1941aa4');

    // 1. Loading state (prefill in progress, buffer empty)
    const view = render(
      <ThemeProvider>
        <LiveMetricChart metricKey="vRms" visualState="live" store={store} loop={loop} />
      </ThemeProvider>
    );
    expect(screen.getByRole('status', { name: /Loading RMS voltage chart/i })).toBeInTheDocument();

    // 2. Prefill failed — calm notice shown, live samples still render
    const failingClient = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: null, error: { message: 'timeout' } }),
      })),
    };
    await act(async () => {
      await store.prefillFromReadingsRaw('e83dc1941aa4', failingClient);
    });
    expect(screen.getByText(/History prefill unavailable/i)).toBeInTheDocument();

    act(() => {
      store.pushTelemetry({
        deviceId: 'e83dc1941aa4',
        timestamp: new Date().toISOString(),
        seq: 1,
        vRms: 230.4,
        iRms: 1.5,
        frequencyHz: 50.0,
        activePowerW: 345,
        apparentPowerVa: 345,
        reactivePowerVar: 0,
        powerFactor: 1,
        activeEnergyKwh: 1.0,
        reactiveEnergyKvarh: 0.1,
        relayState: 'ON',
        gridStatus: 'NORMAL',
      });
    });

    // 3. Stale state shows "Last update hh:mm:ss"
    view.rerender(
      <ThemeProvider>
        <LiveMetricChart
          metricKey="vRms"
          visualState="stale"
          lastUpdateTimeText="14:32:10"
          store={store}
          loop={loop}
        />
      </ThemeProvider>
    );
    expect(screen.getByText('Last update 14:32:10')).toBeInTheDocument();

    // 4. Offline state shows "Meter offline" badge
    view.rerender(
      <ThemeProvider>
        <LiveMetricChart metricKey="vRms" visualState="offline" store={store} loop={loop} />
      </ThemeProvider>
    );
    expect(screen.getByText('Meter offline')).toBeInTheDocument();

    // 5. No-data state draws "Waiting for readings" on empty axes
    (mockCtx.fillText as any).mockClear();
    view.rerender(
      <ThemeProvider>
        <LiveMetricChart metricKey="vRms" visualState="no_data" store={store} loop={loop} />
      </ThemeProvider>
    );
    expect((mockCtx.fillText as any).mock.calls.some((c: any[]) => c[0] === 'Waiting for readings')).toBe(true);
  });

  it('produces screen-reader summary and throttles updates to at most once every 10 seconds', () => {
    vi.useFakeTimers();
    const baseNow = new Date('2026-12-19T12:00:00.000Z').getTime();
    vi.setSystemTime(baseNow);

    const store = new LiveMetricsStore();
    const loop = new SharedChartAnimationLoop(33);
    store.setDevice('e83dc1941aa4');
    store.mergeReadingsRawRows('e83dc1941aa4', [
      { received_at: new Date(baseNow - 20_000).toISOString(), voltage: 229.8, current: 1, frequency: 50, active_power: 230, apparent_power: 230, reactive_power: 0, power_factor: 1 },
      { received_at: new Date(baseNow - 10_000).toISOString(), voltage: 231.0, current: 1, frequency: 50, active_power: 230, apparent_power: 230, reactive_power: 0, power_factor: 1 },
      { received_at: new Date(baseNow - 1_000).toISOString(), voltage: 230.4, current: 1, frequency: 50, active_power: 230, apparent_power: 230, reactive_power: 0, power_factor: 1 },
    ]);

    render(
      <ThemeProvider>
        <LiveMetricChart metricKey="vRms" visualState="live" store={store} loop={loop} />
      </ThemeProvider>
    );

    const sr = screen.getByTestId('live-chart-sr-vRms');
    expect(sr.textContent).toBe(
      'RMS voltage over the last 2 minutes: minimum 229.80 V, maximum 231.00 V, now 230.40 V.'
    );

    // Push a new sample 2 seconds later — SR summary must NOT update yet (10s throttle)
    act(() => {
      vi.advanceTimersByTime(2000);
      store.pushTelemetry({
        deviceId: 'e83dc1941aa4',
        timestamp: new Date(baseNow + 2000).toISOString(),
        seq: 10,
        vRms: 233.5,
        iRms: 1,
        frequencyHz: 50,
        activePowerW: 230,
        apparentPowerVa: 230,
        reactivePowerVar: 0,
        powerFactor: 1,
        activeEnergyKwh: 1,
        reactiveEnergyKvarh: 0,
        relayState: 'ON',
        gridStatus: 'NORMAL',
      });
    });
    expect(sr.textContent).toContain('now 230.40 V');

    // After 10 seconds total, SR summary refreshes with the new value
    act(() => {
      vi.advanceTimersByTime(8500);
    });
    expect(sr.textContent).toContain('now 233.50 V');
    expect(sr.textContent).toContain('maximum 233.50 V');

    vi.useRealTimers();
  });

  it('supports keyboard arrow stepping and Enter to open detail modal with min/avg/max and History link', () => {
    const store = new LiveMetricsStore();
    const loop = new SharedChartAnimationLoop(33);
    const now = Date.now();
    store.setDevice('e83dc1941aa4');
    store.mergeReadingsRawRows('e83dc1941aa4', [
      { received_at: new Date(now - 20_000).toISOString(), voltage: 229.0, current: 1, frequency: 50, active_power: 200, apparent_power: 200, reactive_power: 0, power_factor: 1 },
      { received_at: new Date(now - 10_000).toISOString(), voltage: 231.0, current: 1, frequency: 50, active_power: 200, apparent_power: 200, reactive_power: 0, power_factor: 1 },
    ]);

    const onOpen = vi.fn();
    render(
      <MemoryRouter>
        <ThemeProvider>
          <LiveMetricChart metricKey="vRms" visualState="live" onOpenDetail={onOpen} store={store} loop={loop} />
          <LiveMetricDetailModal metricKey="vRms" onClose={vi.fn()} visualState="live" store={store} />
        </ThemeProvider>
      </MemoryRouter>
    );

    const chart = screen.getAllByTestId('live-chart-vRms')[0];
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(within(chart).getByText('229.00 V')).toBeInTheDocument();

    fireEvent.keyDown(chart, { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledWith('vRms');

    // Detail modal shows min, avg, max and link to History
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('229.00 V')).toBeInTheDocument(); // min
    expect(within(dialog).getByText('230.00 V')).toBeInTheDocument(); // avg
    expect(within(dialog).getAllByText('231.00 V').length).toBeGreaterThanOrEqual(2); // latest & max
    const historyLink = within(dialog).getByRole('link', { name: /Open full History page/i });
    expect(historyLink).toHaveAttribute('href', '/history');
  });

  it('keeps fixed chart height across large value changes (no layout shift) and honours reduced motion', () => {
    reducedMotion = true;
    const rafSpy = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', rafSpy);

    const store = new LiveMetricsStore();
    const loop = new SharedChartAnimationLoop(33);
    store.setDevice('e83dc1941aa4');
    store.seedMockPrefill('e83dc1941aa4');

    render(
      <ThemeProvider>
        <LiveMetricChart metricKey="activePowerW" visualState="live" height={96} store={store} loop={loop} />
      </ThemeProvider>
    );

    const chartEl = screen.getByTestId('live-chart-activePowerW');
    expect(chartEl.style.height).toBe('96px');
    expect(rafSpy).not.toHaveBeenCalled();

    const beforeDraws = (mockCtx.clearRect as any).mock.calls.length;
    act(() => {
      store.pushTelemetry({
        deviceId: 'e83dc1941aa4',
        timestamp: new Date().toISOString(),
        seq: 99,
        vRms: 230.0,
        iRms: 15.5,
        frequencyHz: 50.0,
        activePowerW: 3565.0,
        apparentPowerVa: 3565.0,
        reactivePowerVar: 0,
        powerFactor: 1,
        activeEnergyKwh: 15.5,
        reactiveEnergyKvarh: 0.2,
        relayState: 'ON',
        gridStatus: 'NORMAL',
      });
    });

    // Redrew once for the new sample without starting rAF, and height never shifted
    expect((mockCtx.clearRect as any).mock.calls.length).toBe(beforeDraws + 1);
    expect(rafSpy).not.toHaveBeenCalled();
    expect(chartEl.style.height).toBe('96px');
    expect(buildChartSummaryText('vRms', 2, 'no_data', { count: 0, min: null, max: null, latest: null })).toBe(
      'RMS voltage: waiting for readings.'
    );
  });
});
