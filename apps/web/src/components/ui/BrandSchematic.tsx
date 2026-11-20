import React from 'react';
import { OutletIcon } from './OutletIcon';
import { Cpu, Zap, Activity } from 'lucide-react';

/**
 * Decorative industrial AC energy monitoring schematic for public auth frames.
 * Displays real-time AC 50 Hz harmonic waveform motion and circuit current pulse lines.
 * Conforms strictly to static nominal CEB statutory limits (aria-hidden, zero fake drifting numbers).
 */
export function BrandSchematic() {
  return (
    <div
      aria-hidden="true"
      className="w-full max-w-lg rounded-xl border border-border bg-surface p-5 space-y-4 text-foreground select-none"
    >
      {/* Schematic Header: Grid Standard Specifications */}
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
          </span>
          <span className="font-code text-xs font-semibold tracking-wider uppercase text-foreground">
            Sri Lanka Grid · 230V AC
          </span>
        </div>
        <div className="font-code text-xs text-muted-foreground tabular-nums flex items-center gap-2">
          <span className="text-[11px] text-accent">50.00 Hz</span>
          <span className="text-border">|</span>
          <span>T = 20.0 ms</span>
        </div>
      </div>

      {/* 50Hz AC Sinusoidal Oscilloscope Viewport */}
      <div className="relative overflow-hidden rounded-lg border border-border/80 bg-background/80 p-3">
        {/* CRT Engineering Graticule Lines */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2 opacity-15">
          <div className="w-full border-b border-dashed border-foreground" />
          <div className="w-full border-b border-foreground" />
          <div className="w-full border-b border-dashed border-foreground" />
        </div>

        {/* Viewport HUD Metadata */}
        <div className="relative z-10 flex items-center justify-between text-[10px] font-code text-muted-foreground mb-1">
          <span className="flex items-center gap-1 text-accent">
            <Activity className="h-3 w-3" />
            <span>GRID AC SINE WAVE</span>
          </span>
          <span className="tabular-nums text-foreground/80 font-medium">Nominal: 230.0 Vrms</span>
        </div>

        {/* Continuous Looping AC Waveform SVG */}
        <div className="relative h-14 w-full overflow-hidden">
          <svg
            viewBox="0 0 360 64"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
            aria-hidden="true"
          >
            {/* Zero-Voltage Center Baseline */}
            <line
              x1="0"
              y1="32"
              x2="360"
              y2="32"
              stroke="currentColor"
              strokeWidth="1"
              strokeDasharray="2 3"
              className="text-border-control/60"
            />

            {/* Seamless Infinite AC Sine Wave (Periodic over 360px) */}
            <g className="vf-wave-flow">
              {/* Secondary Reference Echo */}
              <path
                d="M 0 32 Q 45 12, 90 32 Q 135 52, 180 32 Q 225 12, 270 32 Q 315 52, 360 32 Q 405 12, 450 32 Q 495 52, 540 32 Q 585 12, 630 32 Q 675 52, 720 32"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                className="text-accent/30"
              />
              {/* Primary Electric Amber Sine Wave */}
              <path
                d="M 0 32 Q 45 12, 90 32 Q 135 52, 180 32 Q 225 12, 270 32 Q 315 52, 360 32 Q 405 12, 450 32 Q 495 52, 540 32 Q 585 12, 630 32 Q 675 52, 720 32"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className="text-accent"
              />
              {/* Periodic Phase Pulse Tracer Dots */}
              <circle cx="45" cy="12" r="2.5" className="fill-accent" />
              <circle cx="225" cy="12" r="2.5" className="fill-accent" />
              <circle cx="405" cy="12" r="2.5" className="fill-accent" />
              <circle cx="585" cy="12" r="2.5" className="fill-accent" />
            </g>
          </svg>
        </div>

        {/* Oscilloscope Sub-legend */}
        <div className="relative z-10 mt-1 flex items-center justify-between text-[9px] font-code text-muted-foreground/75">
          <span>STATUTORY: 216.2V - 243.8V (±6%)</span>
          <span>CYCLE: 50.00 Hz (±1%)</span>
        </div>
      </div>

      {/* Electrical Circuit Transmission Bus Diagram */}
      <div className="relative rounded-lg border border-border/80 bg-background/50 p-3.5 space-y-3">
        {/* CAD Coordinate Markers */}
        <div className="flex justify-between items-center text-[9px] font-code text-muted-foreground/60 border-b border-border/40 pb-1.5">
          <span>BUS: CEB-LV SINGLE-PHASE</span>
          <span>TELEMETRY: PZEM-004T v3</span>
        </div>

        {/* 3-Stage Power Flow Layout */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {/* Stage 1: Grid Inflow */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-code text-muted-foreground">
              <Zap className="h-3.5 w-3.5 text-accent" />
              <span className="font-semibold text-foreground">AC Inlet</span>
            </div>
            <div className="rounded border border-border bg-surface p-2 font-code text-[11px] space-y-1 tabular-nums">
              <div className="flex justify-between text-muted-foreground">
                <span>Vrms:</span>
                <span className="text-foreground font-semibold">230.0 V</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Freq:</span>
                <span className="text-foreground">50.00 Hz</span>
              </div>
            </div>
          </div>

          {/* Animated Energy Flow Connector (Grid to Meter Core) */}
          <div className="flex flex-col items-center justify-center px-1">
            <svg width="36" height="16" viewBox="0 0 36 16" className="overflow-visible" aria-hidden="true">
              <line
                x1="0"
                y1="8"
                x2="36"
                y2="8"
                stroke="currentColor"
                strokeWidth="2"
                className="text-border-control/40"
              />
              <line
                x1="0"
                y1="8"
                x2="36"
                y2="8"
                stroke="currentColor"
                strokeWidth="2"
                className="text-accent vf-circuit-flow"
              />
            </svg>
          </div>

          {/* Stage 2: PZEM-004T Meter Core */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-code text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-accent" />
                <span className="font-semibold text-foreground">Meter Core</span>
              </div>
              {/* Hardware UART Telemetry Heartbeat LED */}
              <span
                title="PZEM UART Telemetry 1.0 Hz"
                className="h-2 w-2 rounded-full bg-accent vf-uart-indicator"
              />
            </div>
            <div className="rounded border border-border bg-surface p-2 font-code text-[11px] space-y-1 tabular-nums">
              <div className="flex justify-between text-muted-foreground">
                <span>Rating:</span>
                <span className="text-foreground font-semibold">16A / 4kW</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Rate:</span>
                <span className="text-foreground">1.0 Hz UART</span>
              </div>
            </div>
          </div>
        </div>

        {/* Physical Breaker & Outlet Terminal Line */}
        <div className="border-t border-border/60 pt-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {/* Circuit Breaker Contact Diagram with Animated Current Flow */}
            <svg width="44" height="18" viewBox="0 0 44 18" className="overflow-visible shrink-0" aria-hidden="true">
              <line
                x1="2"
                y1="9"
                x2="14"
                y2="9"
                stroke="currentColor"
                strokeWidth="1.5"
                className="text-accent vf-circuit-flow"
              />
              <circle cx="14" cy="9" r="2" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-accent" />
              <circle cx="30" cy="9" r="2" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-accent" />
              <line
                x1="30"
                y1="9"
                x2="42"
                y2="9"
                stroke="currentColor"
                strokeWidth="1.5"
                className="text-accent vf-circuit-flow"
              />

              {/* Latch Contact Arm in closed continuous position */}
              <line
                x1="14"
                y1="9"
                x2="30"
                y2="9"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className="text-accent"
              />
            </svg>

            <span className="font-code text-[10px] text-muted-foreground">
              Relay Bus:{' '}
              <strong className="text-success font-semibold">
                BISTABLE 16A LATCH
              </strong>
            </span>
          </div>

          {/* Type G Wall Outlet Terminal with Power Glow */}
          <div className="flex items-center gap-1.5 rounded border border-border bg-surface px-2 py-1 font-code text-[11px]">
            <OutletIcon size={14} className="text-accent" />
            <span className="text-foreground font-semibold">Type G Socket</span>
          </div>
        </div>
      </div>
    </div>
  );
}
