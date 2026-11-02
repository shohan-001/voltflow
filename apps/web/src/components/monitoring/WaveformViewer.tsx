import React, { useEffect, useRef, useState } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { CardHeader, CardTitle } from '../ui/Card';
import { GlowCard } from '../ui/GlowCard';
import { Button } from '../ui/Button';
import { cn } from '../../lib/utils';
import { Camera, Layers, Pause, Play, SplitSquareVertical } from 'lucide-react';
import { WsWaveformPayload } from '@smartmeter/shared';

interface WaveformViewerProps {
  waveform: WsWaveformPayload | null;
  onRequestWaveform: () => void;
  className?: string;
}

export function WaveformViewer({
  waveform,
  onRequestWaveform,
  className,
}: WaveformViewerProps) {
  const [isPaused, setIsPaused] = useState(false);
  const [viewMode, setViewMode] = useState<'overlay' | 'stacked'>('overlay');

  const overlayContainerRef = useRef<HTMLDivElement | null>(null);
  const stackedVContainerRef = useRef<HTMLDivElement | null>(null);
  const stackedIContainerRef = useRef<HTMLDivElement | null>(null);

  const overlayPlotRef = useRef<uPlot | null>(null);
  const stackedVPlotRef = useRef<uPlot | null>(null);
  const stackedIPlotRef = useRef<uPlot | null>(null);

  const pausedDataRef = useRef<WsWaveformPayload | null>(null);

  // Buffer holding active display data
  const currentWaveform = isPaused ? (pausedDataRef.current || waveform) : waveform;

  // Toggle Pause
  const togglePause = () => {
    if (!isPaused && waveform) {
      pausedDataRef.current = waveform;
    }
    setIsPaused((prev) => !prev);
  };

  // Prepare uPlot data format: [timeArray, series1Array, series2Array]
  // 128 points spanning 40 ms (from 0.0 to 40.0 ms)
  const prepareData = (w: WsWaveformPayload | null) => {
    const count = w?.samplesCount || 128;
    const sampleRate = w?.sampleRateHz || 3200;
    const times: number[] = new Array(count);
    for (let i = 0; i < count; i++) {
      times[i] = Number(((i / sampleRate) * 1000).toFixed(2)); // in milliseconds
    }

    const voltages = w?.voltage || new Array(count).fill(0);
    const currents = w?.current || new Array(count).fill(0);

    return { times, voltages, currents };
  };

  // Initialize or update OVERLAY chart
  useEffect(() => {
    if (viewMode !== 'overlay' || !overlayContainerRef.current) return;

    const container = overlayContainerRef.current;
    const width = container.clientWidth || 600;
    const height = 280;

    const { times, voltages, currents } = prepareData(currentWaveform);
    const data: uPlot.AlignedData = [times, voltages, currents];

    if (!overlayPlotRef.current) {
      const opts: uPlot.Options = {
        width,
        height,
        title: '',
        cursor: {
          drag: { x: false, y: false },
          sync: { key: 'waveform-sync' },
        },
        scales: {
          x: { time: false },
          v: { auto: false, range: [-400, 400] },
          i: { auto: false, range: [-25, 25] },
        },
        axes: [
          {
            scale: 'x',
            stroke: '#94A3B8',
            grid: { stroke: '#1E293B', width: 1 },
            ticks: { stroke: '#334155', width: 1 },
            values: (self, ticks) => ticks.map((t) => `${t.toFixed(0)} ms`),
          },
          {
            scale: 'v',
            stroke: '#00E5FF',
            grid: { stroke: '#1E293B', width: 1 },
            ticks: { stroke: '#00E5FF', width: 1 },
            values: (self, ticks) => ticks.map((t) => `${t.toFixed(0)}V`),
          },
          {
            scale: 'i',
            side: 1, // Right axis
            stroke: '#FF6600',
            grid: { show: false },
            ticks: { stroke: '#FF6600', width: 1 },
            values: (self, ticks) => ticks.map((t) => `${t.toFixed(1)}A`),
          },
        ],
        series: [
          {},
          {
            label: 'Voltage (v[n])',
            scale: 'v',
            stroke: '#00E5FF',
            width: 2,
          },
          {
            label: 'Current (i[n])',
            scale: 'i',
            stroke: '#FF6600',
            width: 2,
          },
        ],
      };

      overlayPlotRef.current = new uPlot(opts, data, container);
    } else {
      overlayPlotRef.current.setData(data);
    }

    return () => {
      // Only destroy if viewMode changed or component unmounted
    };
  }, [currentWaveform, viewMode]);

  // Clean overlay plot when switching mode
  useEffect(() => {
    if (viewMode !== 'overlay' && overlayPlotRef.current) {
      overlayPlotRef.current.destroy();
      overlayPlotRef.current = null;
    }
  }, [viewMode]);

  // Initialize or update STACKED charts
  useEffect(() => {
    if (viewMode !== 'stacked') return;
    const vContainer = stackedVContainerRef.current;
    const iContainer = stackedIContainerRef.current;
    if (!vContainer || !iContainer) return;

    const width = vContainer.clientWidth || 600;
    const height = 150;
    const { times, voltages, currents } = prepareData(currentWaveform);

    // Voltage Sub-Chart
    const vData: uPlot.AlignedData = [times, voltages];
    if (!stackedVPlotRef.current) {
      const vOpts: uPlot.Options = {
        width,
        height,
        cursor: {
          drag: { x: false, y: false },
          sync: { key: 'waveform-sync' },
        },
        scales: {
          x: { time: false },
          v: { auto: false, range: [-400, 400] },
        },
        axes: [
          {
            scale: 'x',
            stroke: '#94A3B8',
            grid: { stroke: '#1E293B', width: 1 },
            values: (self, ticks) => ticks.map((t) => `${t.toFixed(0)} ms`),
          },
          {
            scale: 'v',
            stroke: '#00E5FF',
            grid: { stroke: '#1E293B', width: 1 },
            values: (self, ticks) => ticks.map((t) => `${t.toFixed(0)}V`),
          },
        ],
        series: [
          {},
          {
            label: 'Voltage (v[n])',
            scale: 'v',
            stroke: '#00E5FF',
            width: 2,
          },
        ],
      };
      stackedVPlotRef.current = new uPlot(vOpts, vData, vContainer);
    } else {
      stackedVPlotRef.current.setData(vData);
    }

    // Current Sub-Chart
    const iData: uPlot.AlignedData = [times, currents];
    if (!stackedIPlotRef.current) {
      const iOpts: uPlot.Options = {
        width,
        height,
        cursor: {
          drag: { x: false, y: false },
          sync: { key: 'waveform-sync' },
        },
        scales: {
          x: { time: false },
          i: { auto: false, range: [-25, 25] },
        },
        axes: [
          {
            scale: 'x',
            stroke: '#94A3B8',
            grid: { stroke: '#1E293B', width: 1 },
            values: (self, ticks) => ticks.map((t) => `${t.toFixed(0)} ms`),
          },
          {
            scale: 'i',
            stroke: '#FF6600',
            grid: { stroke: '#1E293B', width: 1 },
            values: (self, ticks) => ticks.map((t) => `${t.toFixed(1)}A`),
          },
        ],
        series: [
          {},
          {
            label: 'Current (i[n])',
            scale: 'i',
            stroke: '#FF6600',
            width: 2,
          },
        ],
      };
      stackedIPlotRef.current = new uPlot(iOpts, iData, iContainer);
    } else {
      stackedIPlotRef.current.setData(iData);
    }
  }, [currentWaveform, viewMode]);

  // Clean stacked plots when switching mode
  useEffect(() => {
    if (viewMode !== 'stacked') {
      if (stackedVPlotRef.current) {
        stackedVPlotRef.current.destroy();
        stackedVPlotRef.current = null;
      }
      if (stackedIPlotRef.current) {
        stackedIPlotRef.current.destroy();
        stackedIPlotRef.current = null;
      }
    }
  }, [viewMode]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      overlayPlotRef.current?.destroy();
      stackedVPlotRef.current?.destroy();
      stackedIPlotRef.current?.destroy();
    };
  }, []);

  return (
    <GlowCard accent="cyan" className={cn('p-5 flex flex-col justify-between', className)}>
      <CardHeader className="flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-cyan-electric/10 text-cyan-electric border border-cyan-electric/30 font-bold">
            10. Waveform (uPlot)
          </span>
          <CardTitle>Physical 50 Hz Waveform (2 Cycles / 40 ms)</CardTitle>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 font-mono text-xs">
          {/* Overlay vs Stacked Toggle */}
          <div className="flex rounded-lg bg-surface-elevated border border-border p-0.5">
            <button
              onClick={() => setViewMode('overlay')}
              className={`p-1.5 rounded flex items-center gap-1 transition-colors ${
                viewMode === 'overlay'
                  ? 'bg-primary text-white font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title="Overlay View (Dual Y-Axis)"
            >
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Overlay</span>
            </button>
            <button
              onClick={() => setViewMode('stacked')}
              className={`p-1.5 rounded flex items-center gap-1 transition-colors ${
                viewMode === 'stacked'
                  ? 'bg-primary text-white font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title="Stacked View (Split Charts)"
            >
              <SplitSquareVertical className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Stacked</span>
            </button>
          </div>

          {/* Pause / Resume */}
          <Button
            variant={isPaused ? 'danger' : 'outline'}
            size="sm"
            onClick={togglePause}
            className="gap-1.5"
            title={isPaused ? 'Resume live streaming' : 'Freeze waveform for inspection'}
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span>{isPaused ? 'Resume' : 'Freeze'}</span>
          </Button>

          {/* Single Shot Request */}
          <Button
            variant="outline"
            size="sm"
            onClick={onRequestWaveform}
            className="gap-1.5 hidden sm:flex"
            title="Request on-demand capture from ESP32"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Single Shot</span>
          </Button>
        </div>
      </CardHeader>

      {/* Waveform Content */}
      <div className="w-full mt-3 overflow-x-auto select-none">
        {viewMode === 'overlay' ? (
          <div ref={overlayContainerRef} className="w-full min-w-[320px] flex justify-center" />
        ) : (
          <div className="space-y-2 w-full min-w-[320px]">
            <div ref={stackedVContainerRef} className="w-full" />
            <div ref={stackedIContainerRef} className="w-full" />
          </div>
        )}
      </div>

      {/* Legend & Parameters Footer */}
      <div className="mt-3 pt-3 border-t border-border flex flex-wrap items-center justify-between text-xs font-mono text-muted-foreground gap-2">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-cyan-electric font-semibold">
            <span className="h-2 w-2 rounded-full bg-cyan-electric" />
            V(t) Left Axis (±400 V)
          </span>
          <span className="flex items-center gap-1.5 text-primary font-semibold">
            <span className="h-2 w-2 rounded-full bg-primary" />
            I(t) Right Axis (±25 A)
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span>fs = 3200 Hz</span>
          <span>128 Samples</span>
          <span className={isPaused ? 'text-crimson-alert font-bold animate-pulse' : 'text-emerald-neon'}>
            ● {isPaused ? 'PAUSED' : 'LIVE 50 Hz'}
          </span>
        </div>
      </div>
    </GlowCard>
  );
}
