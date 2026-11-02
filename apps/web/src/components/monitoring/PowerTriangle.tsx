import React from 'react';
import { CardHeader, CardTitle } from '../ui/Card';
import { GlowCard } from '../ui/GlowCard';
import { cn } from '../../lib/utils';
import { formatActivePower, formatApparentPower, formatPowerFactor, formatReactivePower } from '@smartmeter/shared';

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
  // Angle in degrees: theta = acos(|PF|) in rad * (180 / pi)
  const clampedPf = Math.min(Math.max(Math.abs(powerFactor), 0), 1);
  const thetaRad = Math.acos(clampedPf);
  const thetaDeg = (thetaRad * 180) / Math.PI;

  const isInductive = qReactive >= 0;
  const isPureResistive = Math.abs(qReactive) < 5 || clampedPf >= 0.998;

  // Responsive SVG Canvas Layout
  // ViewBox: 0 0 340 220
  // Origin (X0, Y0)
  const x0 = 40;
  const y0 = isInductive ? 175 : 45; // If inductive, Q goes up; if capacitive, Q goes down
  const maxVectorWidth = 200;
  const maxVectorHeight = 110;

  // Normalize scale based on max apparent power (e.g. up to 4000 W)
  const currentMagnitude = Math.max(sApparent, 100);
  const scale = Math.min(1.0, currentMagnitude / 3000);
  const visualP = Math.max(70, Math.min(maxVectorWidth, maxVectorWidth * Math.cos(thetaRad) * (0.6 + scale * 0.4)));
  const visualQ = Math.max(isPureResistive ? 0 : 25, Math.min(maxVectorHeight, visualP * Math.tan(thetaRad)));

  const cornerX = x0 + visualP;
  const cornerY = y0;
  const tipX = cornerX;
  const tipY = isInductive ? y0 - visualQ : y0 + visualQ;

  // Arc path for theta
  const arcRadius = 32;
  const arcEndX = x0 + arcRadius * Math.cos(thetaRad);
  const arcEndY = isInductive
    ? y0 - arcRadius * Math.sin(thetaRad)
    : y0 + arcRadius * Math.sin(thetaRad);

  const arcSweep = isInductive ? 0 : 1;
  const arcPath = !isPureResistive
    ? `M ${x0 + arcRadius} ${y0} A ${arcRadius} ${arcRadius} 0 0 ${arcSweep} ${arcEndX} ${arcEndY}`
    : '';

  return (
    <GlowCard accent="orange" className={cn('p-5 flex flex-col justify-between overflow-hidden', className)}>
      <CardHeader>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 font-bold">
            P · Q · S
          </span>
          <CardTitle>Live AC Power Triangle</CardTitle>
        </div>
        <span
          className={cn(
            'text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full border',
            isPureResistive
              ? 'bg-emerald-neon/10 text-emerald-neon border-emerald-neon/30'
              : isInductive
                ? 'bg-primary/10 text-primary border-primary/30'
                : 'bg-cyan-electric/10 text-cyan-electric border-cyan-electric/30'
          )}
        >
          {isPureResistive
            ? 'Resistive (Unity PF)'
            : isInductive
              ? 'Inductive (+Q Lagging)'
              : 'Capacitive (-Q Leading)'}
        </span>
      </CardHeader>

      {/* Interactive SVG Visualization */}
      <div className="w-full flex justify-center py-2">
        <svg
          viewBox="0 0 340 220"
          className="w-full max-w-[340px] h-auto overflow-visible select-none"
        >
          {/* Subtle grid ticks */}
          <line x1={x0 - 15} y1={y0} x2={x0 + maxVectorWidth + 40} y2={y0} stroke="#1E293B" strokeWidth="1" strokeDasharray="3 3" />
          <line x1={x0} y1={20} x2={x0} y2={200} stroke="#1E293B" strokeWidth="1" strokeDasharray="3 3" />

          {/* Theta Arc */}
          {!isPureResistive && arcPath && (
            <>
              <path d={arcPath} fill="none" stroke="#FFB300" strokeWidth="1.5" />
              <text
                x={x0 + arcRadius + 8}
                y={isInductive ? y0 - 8 : y0 + 16}
                fill="#FFB300"
                fontSize="10"
                fontFamily="monospace"
                fontWeight="bold"
              >
                θ={thetaDeg.toFixed(1)}°
              </text>
            </>
          )}

          {/* Active Power Vector P (Horizontal - Electric Orange) */}
          <line
            x1={x0}
            y1={y0}
            x2={cornerX}
            y2={cornerY}
            stroke="#FF6600"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          {/* Arrowhead P */}
          <polygon
            points={`${cornerX},${cornerY} ${cornerX - 6},${cornerY - 3.5} ${cornerX - 6},${cornerY + 3.5}`}
            fill="#FF6600"
          />

          {/* Reactive Power Vector Q (Vertical - Cyan) */}
          {!isPureResistive && (
            <>
              <line
                x1={cornerX}
                y1={cornerY}
                x2={tipX}
                y2={tipY}
                stroke="#00E5FF"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              {/* Arrowhead Q */}
              <polygon
                points={
                  isInductive
                    ? `${tipX},${tipY} ${tipX - 3.5},${tipY + 6} ${tipX + 3.5},${tipY + 6}`
                    : `${tipX},${tipY} ${tipX - 3.5},${tipY - 6} ${tipX + 3.5},${tipY - 6}`
                }
                fill="#00E5FF"
              />
            </>
          )}

          {/* Apparent Power Hypotenuse S (Emerald Glow) */}
          <line
            x1={x0}
            y1={y0}
            x2={tipX}
            y2={tipY}
            stroke="#00E676"
            strokeWidth="2.5"
            strokeDasharray={isPureResistive ? 'none' : '4 2'}
            strokeLinecap="round"
          />

          {/* Labels on SVG */}
          {/* P Label */}
          <text
            x={x0 + visualP / 2}
            y={isInductive ? y0 + 16 : y0 - 8}
            textAnchor="middle"
            fill="#FF6600"
            fontSize="10"
            fontFamily="monospace"
            fontWeight="bold"
          >
            P: {pActive.toFixed(1)} W
          </text>

          {/* Q Label */}
          {!isPureResistive && (
            <text
              x={cornerX + 8}
              y={(cornerY + tipY) / 2 + 3}
              textAnchor="start"
              fill="#00E5FF"
              fontSize="10"
              fontFamily="monospace"
              fontWeight="bold"
            >
              Q: {qReactive.toFixed(1)} var
            </text>
          )}

          {/* S Label */}
          <text
            x={(x0 + tipX) / 2 - 10}
            y={(y0 + tipY) / 2 + (isInductive ? -8 : 14)}
            textAnchor="middle"
            fill="#00E676"
            fontSize="10"
            fontFamily="monospace"
            fontWeight="bold"
          >
            S: {sApparent.toFixed(1)} VA
          </text>
        </svg>
      </div>

      {/* Bottom Summary Bar */}
      <div className="pt-3 border-t border-border grid grid-cols-3 gap-2 text-center font-mono text-xs">
        <div className="p-2 rounded bg-surface-elevated border border-border/60">
          <span className="text-[10px] text-muted-foreground block">Active (P)</span>
          <span className="font-bold text-primary">{formatActivePower(pActive)}</span>
        </div>
        <div className="p-2 rounded bg-surface-elevated border border-border/60">
          <span className="text-[10px] text-muted-foreground block">Reactive (Q)</span>
          <span className="font-bold text-cyan-electric">{formatReactivePower(qReactive)}</span>
        </div>
        <div className="p-2 rounded bg-surface-elevated border border-border/60">
          <span className="text-[10px] text-muted-foreground block">Power Factor</span>
          <span className="font-bold text-emerald-neon">{formatPowerFactor(powerFactor, false)}</span>
        </div>
      </div>
    </GlowCard>
  );
}
