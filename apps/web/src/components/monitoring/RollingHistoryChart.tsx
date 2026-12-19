import React, { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { CardHeader, CardTitle } from '../ui/Card';
import { GlowCard } from '../ui/GlowCard';
import { Clock } from 'lucide-react';
import { WsReadingPayload } from '@smartmeter/shared';
import { useTheme } from '../../context/ThemeContext';

interface RollingHistoryChartProps {
  currentReading: WsReadingPayload | null;
  className?: string;
}

const MAX_POINTS = 300; // 5 minutes at 1 Hz

export function RollingHistoryChart({
  currentReading,
  className,
}: RollingHistoryChartProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);

  // Fixed capacity buffers (strictly max 300 items to prevent memory growth)
  const timestampsRef = useRef<number[]>([]);
  const powerRef = useRef<number[]>([]);
  const voltageRef = useRef<number[]>([]);
  const currentRef = useRef<number[]>([]);

  // Append incoming 1 Hz reading into rolling buffer
  useEffect(() => {
    if (!currentReading) return;

    const t = Math.floor(Date.now() / 1000);
    const p = currentReading.activePowerW;
    const v = currentReading.vRms;
    const i = currentReading.iRms;

    timestampsRef.current.push(t);
    powerRef.current.push(p);
    voltageRef.current.push(v);
    currentRef.current.push(i);

    // Maintain fixed window of MAX_POINTS (300)
    if (timestampsRef.current.length > MAX_POINTS) {
      timestampsRef.current.shift();
      powerRef.current.shift();
      voltageRef.current.shift();
      currentRef.current.shift();
    }

    if (plotRef.current && timestampsRef.current.length >= 2) {
      plotRef.current.setData([
        [...timestampsRef.current],
        [...powerRef.current],
        [...voltageRef.current],
        [...currentRef.current],
      ]);
    }
  }, [currentReading]);

  // Initialize uPlot
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    const width = container.clientWidth || 600;
    const height = 240;

    // Seed initial 2 points if empty
    if (timestampsRef.current.length < 2) {
      const now = Math.floor(Date.now() / 1000);
      timestampsRef.current = [now - 1, now];
      powerRef.current = [currentReading?.activePowerW ?? 1200, currentReading?.activePowerW ?? 1200];
      voltageRef.current = [currentReading?.vRms ?? 230, currentReading?.vRms ?? 230];
      currentRef.current = [currentReading?.iRms ?? 5.2, currentReading?.iRms ?? 5.2];
    }

    const data: uPlot.AlignedData = [
      [...timestampsRef.current],
      [...powerRef.current],
      [...voltageRef.current],
      [...currentRef.current],
    ];

    const styles = getComputedStyle(container);
    const axisInk = styles.getPropertyValue('--color-fg-muted').trim() || '86 93 98';
    const gridInk = styles.getPropertyValue('--color-border').trim() || '217 221 224';
    const powerInk = styles.getPropertyValue('--color-accent').trim() || '184 68 25';
    const voltageInk = styles.getPropertyValue('--color-series-secondary').trim() || '11 110 140';
    const currentInk = styles.getPropertyValue('--color-success').trim() || '35 98 69';

    const axisColor = `rgb(${axisInk})`;
    const gridColor = `rgb(${gridInk} / 0.72)`;
    const powerColor = `rgb(${powerInk})`;
    const voltageColor = `rgb(${voltageInk})`;
    const currentColor = `rgb(${currentInk})`;

    const opts: uPlot.Options = {
      width,
      height,
      cursor: {
        drag: { x: false, y: false },
        sync: { key: 'rolling-sync' },
      },
      scales: {
        x: { time: true },
        power: { auto: true },
        voltage: { auto: false, range: [170, 280] },
        current: { auto: false, range: [0, 20] },
      },
      axes: [
        {
          scale: 'x',
          stroke: axisColor,
          grid: { stroke: gridColor, width: 1 },
          values: (_self, ticks) =>
            ticks.map((t) => {
              const d = new Date(t * 1000);
              return `${d.getHours().toString().padStart(2, '0')}:${d
                .getMinutes()
                .toString()
                .padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`;
            }),
        },
        {
          scale: 'power',
          stroke: powerColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: powerColor, width: 1 },
          values: (_self, ticks) => ticks.map((v) => `${v.toFixed(0)}W`),
        },
        {
          scale: 'voltage',
          side: 1, // Right axis
          stroke: voltageColor,
          grid: { show: false },
          ticks: { stroke: voltageColor, width: 1 },
          values: (_self, ticks) => ticks.map((v) => `${v.toFixed(0)}V`),
        },
      ],
      series: [
        {},
        {
          label: 'Power (W)',
          scale: 'power',
          stroke: powerColor,
          width: 2,
        },
        {
          label: 'Voltage (V)',
          scale: 'voltage',
          stroke: voltageColor,
          width: 1.5,
        },
        {
          label: 'Current (A)',
          scale: 'current',
          stroke: currentColor,
          width: 1.5,
        },
      ],
    };

    plotRef.current = new uPlot(opts, data, container);

    // Resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0 && plotRef.current) {
          plotRef.current.setSize({
            width: entry.contentRect.width,
            height: 240,
          });
        }
      }
    });

    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      plotRef.current?.destroy();
      plotRef.current = null;
    };
  }, [theme]);

  return (
    <GlowCard accent="cyan" className={className}>
      <CardHeader>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 font-bold">
            Live Rolling Trend
          </span>
          <CardTitle>5-Minute Rolling Dynamics (P, V, I)</CardTitle>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground">
          <Clock className="h-3.5 w-3.5 text-primary" />
          <span>Window: 300s (1 Hz Buffer)</span>
        </div>
      </CardHeader>

      <div className="w-full mt-3 overflow-x-auto select-none">
        <div ref={containerRef} className="w-full min-w-[320px] flex justify-center" />
      </div>

      <div className="mt-3 pt-3 border-t border-border flex flex-wrap items-center justify-between text-xs font-mono text-muted-foreground gap-2">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-primary font-semibold">
            <span className="h-2 w-2 rounded-full bg-primary" />
            Active Power (W)
          </span>
          <span className="flex items-center gap-1.5 text-foreground font-semibold">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'rgb(var(--color-series-secondary))' }} />
            RMS Voltage (V)
          </span>
          <span className="flex items-center gap-1.5 text-emerald-neon font-semibold">
            <span className="h-2 w-2 rounded-full bg-emerald-neon" />
            RMS Current (A)
          </span>
        </div>
        <div className="text-[11px]">
          Buffer: {timestampsRef.current.length} / {MAX_POINTS} s
        </div>
      </div>
    </GlowCard>
  );
}
