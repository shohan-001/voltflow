import React from 'react';
import { OutletIcon } from './OutletIcon';
import { Cpu, Zap } from 'lucide-react';

/**
 * Purely decorative single-line electrical metering schematic for public auth frames.
 * Displays static nominal reference specifications with aria-hidden.
 * No fabricated live measurements, dynamic drift, or interactive simulations.
 */
export function BrandSchematic() {
  return (
    <div
      aria-hidden="true"
      className="w-full max-w-lg rounded-xl border border-border bg-surface p-6 space-y-6 text-foreground select-none"
    >
      {/* Schematic Header: Grid Standard Specifications */}
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full bg-success" />
          <span className="font-mono text-xs font-semibold tracking-wider uppercase text-foreground">
            Sri Lanka Grid · Single-Phase
          </span>
        </div>
        <div className="font-mono text-xs text-muted-foreground tabular-nums">
          Nominal: <strong className="text-foreground">230 V</strong> / <strong className="text-foreground">50 Hz</strong>
        </div>
      </div>

      {/* Main Single-Line Electrical Diagram (Engineering CAD Style) */}
      <div className="relative rounded-lg border border-border/80 bg-background/50 p-4">
        {/* CAD Coordinate Markers */}
        <div className="absolute top-2 left-2 font-mono text-[9px] text-muted-foreground/50">NODE: CEB-LV-04</div>
        <div className="absolute top-2 right-2 font-mono text-[9px] text-muted-foreground/50">SPEC: PZEM-004T v3</div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-4">
          {/* Stage 1: Grid Inflow Bus */}
          <div className="space-y-2 text-left">
            <div className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground">
              <Zap className="h-3.5 w-3.5 text-accent" />
              <span className="font-semibold text-foreground">230V AC Inlet</span>
            </div>
            <div className="rounded border border-border bg-surface p-2 font-mono text-[11px] space-y-1 tabular-nums">
              <div className="flex justify-between text-muted-foreground">
                <span>Vrms (Nominal):</span>
                <span className="text-foreground font-semibold">230.0 V</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Frequency:</span>
                <span className="text-foreground">50.00 Hz</span>
              </div>
            </div>
          </div>

          {/* Flow Connector Line (Grid to Meter Core) */}
          <div className="flex flex-col items-center justify-center px-1">
            <svg width="32" height="20" viewBox="0 0 32 20" className="overflow-visible" aria-hidden="true">
              <line x1="0" y1="10" x2="32" y2="10" stroke="currentColor" strokeWidth="1.5" className="text-border-control" />
              <circle cx="16" cy="10" r="2.5" className="fill-accent" />
            </svg>
          </div>

          {/* Stage 2: PZEM-004T Metering & Relay Core */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground">
              <Cpu className="h-3.5 w-3.5 text-accent" />
              <span className="font-semibold text-foreground">Metering Core</span>
            </div>
            <div className="rounded border border-border bg-surface p-2 font-mono text-[11px] space-y-1 tabular-nums">
              <div className="flex justify-between text-muted-foreground">
                <span>Rating:</span>
                <span className="text-foreground font-semibold">16 A / 4.0 kW</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Sampling:</span>
                <span className="text-foreground">1.0 Hz UART</span>
              </div>
            </div>
          </div>
        </div>

        {/* Physical Breaker & Outlet Terminal Line */}
        <div className="mt-2 border-t border-border/60 pt-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* Single-Line Circuit Breaker Contact Diagram */}
            <svg width="40" height="20" viewBox="0 0 40 20" className="overflow-visible shrink-0" aria-hidden="true">
              <line x1="2" y1="10" x2="12" y2="10" stroke="currentColor" strokeWidth="1.5" className="text-border-control" />
              <circle cx="12" cy="10" r="2" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-border-control" />
              <circle cx="28" cy="10" r="2" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-accent" />
              <line x1="28" y1="10" x2="38" y2="10" stroke="currentColor" strokeWidth="1.5" className="text-accent" />

              {/* Static Contact Arm in closed / continuous bus state */}
              <line
                x1="12"
                y1="10"
                x2="28"
                y2="10"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className="text-accent"
              />
            </svg>

            <span className="font-mono text-[11px] text-muted-foreground">
              Relay Bus:{' '}
              <strong className="text-success font-semibold">
                BISTABLE 16A LATCH
              </strong>
            </span>
          </div>

          {/* Type G Wall Outlet Terminal Representation */}
          <div className="flex items-center gap-1.5 rounded border border-border bg-surface px-2 py-1 font-mono text-[11px]">
            <OutletIcon size={16} className="text-accent" />
            <span className="text-foreground font-semibold">Type G Socket</span>
          </div>
        </div>
      </div>
    </div>
  );
}
