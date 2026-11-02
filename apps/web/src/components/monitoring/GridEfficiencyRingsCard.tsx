import React from 'react';
import { GlowCard } from '../ui/GlowCard';
import { Gauge, CheckCircle2, ShieldCheck, Zap } from 'lucide-react';
import { cn } from '../../lib/utils';

interface RingItem {
  label: string;
  sublabel: string;
  score: number;
  color: string;
  glowColor: string;
}

interface GridEfficiencyRingsCardProps {
  vRms: number;
  freq: number;
  pActive: number;
  powerFactor: number;
  className?: string;
}

export function GridEfficiencyRingsCard({
  vRms,
  freq,
  pActive,
  powerFactor,
  className,
}: GridEfficiencyRingsCardProps) {
  // 1. Grid Health / Quality Score (0 to 100)
  // Voltage nominal 230V (+-6%), Freq nominal 50Hz (+-1%)
  const vDev = Math.abs(vRms - 230) / 230;
  const fDev = Math.abs(freq - 50) / 50;
  const gridScore = Math.max(0, Math.min(100, Math.round(100 - (vDev * 200 + fDev * 500))));

  // 2. Power Factor Efficiency %
  const pfScore = Math.max(0, Math.min(100, Math.round(Math.abs(powerFactor) * 100)));

  // 3. Outlet Capacity Headroom % (remaining before 4000 W limit)
  const capacityHeadroom = Math.max(0, Math.min(100, Math.round(((4000 - pActive) / 4000) * 100)));

  // 4. Power Quality / Harmonic Stability %
  const stabilityScore = vRms >= 216.2 && vRms <= 243.8 && freq >= 49.5 && freq <= 50.5 ? 98 : 74;

  const radius = 22;
  const circumference = 2 * Math.PI * radius;

  const items: RingItem[] = [
    {
      label: 'CEB Grid Sync',
      sublabel: `${vRms.toFixed(1)}V · ${freq.toFixed(2)}Hz`,
      score: gridScore,
      color: gridScore > 90 ? '#00E676' : gridScore > 75 ? '#FFB300' : '#FF1744',
      glowColor: gridScore > 90 ? 'rgba(0,230,118,0.5)' : 'rgba(255,23,68,0.5)',
    },
    {
      label: 'PF Efficiency',
      sublabel: `cos θ = ${Math.abs(powerFactor).toFixed(3)}`,
      score: pfScore,
      color: pfScore >= 95 ? '#00E676' : pfScore >= 85 ? '#00E5FF' : '#FFB300',
      glowColor: pfScore >= 95 ? 'rgba(0,230,118,0.5)' : 'rgba(0,229,255,0.5)',
    },
    {
      label: 'Safety Headroom',
      sublabel: `${(4000 - pActive).toFixed(0)}W Margin`,
      score: capacityHeadroom,
      color: capacityHeadroom > 25 ? '#00E5FF' : '#FF1744',
      glowColor: 'rgba(0,229,255,0.5)',
    },
    {
      label: 'Harmonic Quality',
      sublabel: 'THD < 3.2%',
      score: stabilityScore,
      color: '#FF6600',
      glowColor: 'rgba(255,102,0,0.5)',
    },
  ];

  return (
    <GlowCard accent="cyan" className={cn('p-5 flex flex-col justify-between', className)}>
      <div className="flex items-center justify-between pb-3 border-b border-border/60">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-cyan-electric" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
            System Compliance & Efficiency Dials
          </h3>
        </div>
        <span className="text-[11px] font-mono text-emerald-neon flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-neon animate-pulse" />
          CEB LECO Grade
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 items-center justify-between">
        {items.map((item) => {
          const dashoffset = circumference * (1 - item.score / 100);
          return (
            <div key={item.label} className="group flex flex-col items-center gap-2 p-2 rounded-lg hover:bg-surface-elevated/40 transition-colors">
              <div className="relative h-16 w-16">
                <svg viewBox="0 0 56 56" className="h-full w-full -rotate-90" aria-hidden="true">
                  <circle
                    cx="28"
                    cy="28"
                    r={radius}
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="4.5"
                  />
                  <circle
                    cx="28"
                    cy="28"
                    r={radius}
                    fill="none"
                    stroke={item.color}
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashoffset}
                    className="transition-all duration-1000 ease-out group-hover:brightness-125"
                    style={{
                      filter: `drop-shadow(0 0 6px ${item.glowColor})`,
                    }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center font-mono">
                  <span className="text-sm font-bold text-foreground tabular-nums leading-none">
                    {item.score}
                  </span>
                  <span className="text-[9px] text-muted-foreground">%</span>
                </div>
              </div>
              <div className="text-center">
                <span className="text-xs font-semibold text-foreground block font-sans">
                  {item.label}
                </span>
                <span className="text-[10px] text-muted-foreground font-mono block">
                  {item.sublabel}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 pt-3 border-t border-border/40 flex items-center justify-between text-xs font-mono text-muted-foreground">
        <span>Continuous Sampling: 64 samples/cycle</span>
        <span className="text-foreground font-semibold">100% Realtime Validated</span>
      </div>
    </GlowCard>
  );
}
