import React from 'react';
import { CardHeader, CardTitle } from './Card';
import { GlowCard, GlowAccent } from './GlowCard';
import { cn } from '../../lib/utils';
import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react';
import { TrendDirection } from '../../hooks/useWebSocketStream';

interface MetricCardProps {
  title: string;
  symbol: string;
  value: string;
  unit?: string;
  subValue?: string;
  progressPercent?: number;
  statusVariant?: 'default' | 'primary' | 'cyan' | 'crimson' | 'emerald' | 'amber';
  isAbnormal?: boolean;
  trend?: TrendDirection;
  deltaText?: string;
  icon?: React.ReactNode;
  className?: string;
}

export function MetricCard({
  title,
  symbol,
  value,
  unit,
  subValue,
  progressPercent,
  statusVariant = 'default',
  isAbnormal = false,
  trend,
  deltaText,
  icon,
  className,
}: MetricCardProps) {
  const variantStyles = {
    default: 'text-foreground',
    primary: 'text-primary',
    cyan: 'text-cyan-electric',
    crimson: 'text-crimson-alert',
    emerald: 'text-emerald-neon',
    amber: 'text-[#FFB300]',
  };

  const barStyles = {
    default: 'bg-muted-foreground',
    primary: 'bg-primary',
    cyan: 'bg-cyan-electric',
    crimson: 'bg-crimson-alert',
    emerald: 'bg-emerald-neon',
    amber: 'bg-[#FFB300]',
  };

  const accentMap: Record<string, GlowAccent> = {
    default: 'indigo',
    primary: 'orange',
    cyan: 'cyan',
    crimson: 'crimson',
    emerald: 'emerald',
    amber: 'amber',
  };

  return (
    <GlowCard
      accent={accentMap[statusVariant] || 'orange'}
      className={cn(
        'p-5 flex flex-col justify-between transition-all duration-200',
        isAbnormal && 'border-crimson-alert/60 ring-1 ring-crimson-alert/40 shadow-[0_4px_24px_-4px_rgba(255,23,68,0.25)]',
        className
      )}
    >
      <div>
        <CardHeader className="pb-1.5">
          <div className="flex items-center gap-2">
            <span className={cn(
              'font-mono text-[11px] px-1.5 py-0.5 rounded font-bold border tracking-wider',
              isAbnormal
                ? 'bg-crimson-alert/15 text-crimson-alert border-crimson-alert/30'
                : 'bg-surface-elevated text-primary border-primary/20'
            )}>
              {symbol}
            </span>
            <CardTitle>{title}</CardTitle>
          </div>
          {icon && <div className="text-muted-foreground/80">{icon}</div>}
        </CardHeader>

        <div className="mt-2.5 flex items-baseline justify-between gap-1.5">
          <div className="flex items-baseline gap-1.5">
            <span
              className={cn(
                'font-mono tabular-nums text-2xl sm:text-3xl font-bold tracking-tight',
                variantStyles[statusVariant]
              )}
            >
              {value}
            </span>
            {unit && (
              <span className="font-mono text-xs font-semibold text-muted-foreground/80 uppercase">
                {unit}
              </span>
            )}
          </div>

          {/* Trend Indicator */}
          {trend && (
            <div
              className={cn(
                'flex items-center gap-1 font-mono tabular-nums text-[11px] font-semibold px-2 py-0.5 rounded-md border',
                trend === 'UP'
                  ? 'text-primary bg-primary/10 border-primary/20'
                  : trend === 'DOWN'
                    ? 'text-cyan-electric bg-cyan-electric/10 border-cyan-electric/20'
                    : 'text-muted-foreground bg-surface-elevated border-border'
              )}
              title={deltaText ? `Delta: ${deltaText}` : undefined}
            >
              {trend === 'UP' && <ArrowUp className="h-3 w-3 stroke-[2.5]" />}
              {trend === 'DOWN' && <ArrowDown className="h-3 w-3 stroke-[2.5]" />}
              {trend === 'FLAT' && <ArrowRight className="h-3 w-3 stroke-[2]" />}
              {deltaText && <span className="text-[10px] hidden sm:inline">{deltaText}</span>}
            </div>
          )}
        </div>

        {subValue && (
          <p className="mt-1.5 text-xs text-muted-foreground font-mono truncate">
            {subValue}
          </p>
        )}
      </div>

      {progressPercent !== undefined && (
        <div className="mt-3.5 pt-2 border-t border-border/50">
          <div className="flex justify-between text-[11px] text-muted-foreground font-mono mb-1.5">
            <span>Capacity</span>
            <span className="tabular-nums font-semibold">{Math.min(Math.max(progressPercent, 0), 100).toFixed(0)}%</span>
          </div>
          <div className="h-1.5 w-full bg-surface-elevated rounded-full overflow-hidden">
            <div
              className={cn('h-full transition-all duration-300', barStyles[statusVariant])}
              style={{ width: `${Math.min(Math.max(progressPercent, 0), 100)}%` }}
            />
          </div>
        </div>
      )}
    </GlowCard>
  );
}
