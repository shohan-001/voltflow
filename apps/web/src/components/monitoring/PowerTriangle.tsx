import React from 'react';
import { GlowCard } from '../ui/GlowCard';
import { AlertTriangle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { formatActivePower, formatApparentPower, formatReactivePower } from '@smartmeter/shared';

interface PowerTriangleProps {
  pActive: number;      // Watts
  qReactive: number;    // var
  sApparent: number;    // VA
  powerFactor: number;  // -1.0 to 1.0
  className?: string;
}

export function PowerTriangle({
  pActive,
  qReactive,
  sApparent,
  powerFactor,
  className,
}: PowerTriangleProps) {
  // Clamped power factor and angle calculation
  const clampedPf = Math.min(Math.max(Math.abs(powerFactor), 0), 1);
  const thetaRad = Math.acos(clampedPf);
  const thetaDeg = (thetaRad * 180) / Math.PI;

  return (
    <GlowCard className={cn('p-5 flex flex-col justify-between', className)}>
      {/* Card Header */}
      <div className="flex items-center gap-2 mb-2">
        <AlertTriangle className="h-4 w-4 text-primary" />
        <h3 className="text-xs font-semibold tracking-tight text-foreground">
          Power Triangle
        </h3>
      </div>

      {/* Engineering Triangle Visualization */}
      <div className="relative w-full flex items-center justify-center my-auto py-2">
        <div className="relative w-full max-w-[280px] h-[130px] flex items-center justify-center">
          {/* SVG Diagram */}
          <svg
            viewBox="0 0 280 130"
            className="w-full h-full overflow-visible select-none"
          >
            {/* Triangle Coordinates:
                Bottom-Left (P): (60, 100)
                Bottom-Right (Q): (210, 100)
                Apex / Top (S): (135, 25)
            */}
            
            {/* Base Line (P to Q) */}
            <line
              x1="65"
              y1="95"
              x2="215"
              y2="95"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />

            {/* Hypotenuse Left (P to S) */}
            <line
              x1="65"
              y1="95"
              x2="140"
              y2="25"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />

            {/* Right Side (S to Q) */}
            <line
              x1="140"
              y1="25"
              x2="215"
              y2="95"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />

            {/* Subtle center arc for phase angle */}
            <path
              d="M 90 95 A 25 25 0 0 0 102 75"
              fill="none"
              stroke="rgb(var(--color-fg-muted))"
              strokeWidth="1.25"
              strokeDasharray="2 2"
            />
          </svg>

          {/* Apex S Label (Top) */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-2 flex flex-col items-center pointer-events-none">
            <span className="text-xs font-bold text-foreground">S</span>
            <span className="text-[11px] font-mono text-foreground font-semibold tabular-nums leading-tight">
              {formatApparentPower(sApparent)}
            </span>
          </div>

          {/* Base Left P Label (Bottom Left) */}
          <div className="absolute bottom-0 left-4 translate-y-1 flex flex-col items-center pointer-events-none">
            <span className="text-xs font-bold text-foreground">P</span>
            <span className="text-[11px] font-mono text-foreground font-semibold tabular-nums leading-tight">
              {formatActivePower(pActive)}
            </span>
          </div>

          {/* Base Right |Q| Label (Bottom Right) */}
          <div className="absolute bottom-0 right-4 translate-y-1 flex flex-col items-center pointer-events-none">
            <span className="text-xs font-bold text-foreground">|Q|</span>
            <span className="text-[11px] font-mono text-foreground font-semibold tabular-nums leading-tight">
              {formatReactivePower(Math.abs(qReactive))}
            </span>
          </div>

          {/* Center Angle ϕ Label */}
          <div className="absolute top-[52px] left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none">
            <span className="text-[11px] font-serif italic text-muted-foreground">ϕ</span>
            <span className="text-[11px] font-mono font-medium text-muted-foreground tabular-nums leading-tight">
              {thetaDeg.toFixed(1)}°
            </span>
          </div>
        </div>
      </div>
    </GlowCard>
  );
}
