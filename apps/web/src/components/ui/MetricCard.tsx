import React from 'react';
import { Card, CardHeader, CardTitle } from './Card';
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

  const glowStyle = isAbnormal
    ? 'border-crimson-alert/60 shadow-glow-crimson ring-1 ring-crimson-alert/40'
    : '';

  return (
    <Card className={cn('relative overflow-hidden flex flex-col justify-between transition-all', glowStyle, className)}>
      <div>
        <CardHeader className="pb-1">
          <div className="flex items-center gap-2">
            <span className={cn(
              'font-mono text-xs px-1.5 py-0.5 rounded font-semibold border',
              isAbnormal
                ? 'bg-crimson-alert/15 text-crimson-alert border-crimson-alert/30'
                : 'bg-surface-elevated text-primary border-primary/20'
            )}>
              {symbol}
            </span>
            <CardTitle>{title}</CardTitle>
          </div>
          {icon && <div className="text-muted-foreground">{icon}</div>}
        </CardHeader>

        <div className="mt-2 flex items-baseline justify-between gap-1.5">
          <div className="flex items-baseline gap-1.5">
            <span
              className={cn(
                'font-mono text-2xl sm:text-3xl font-bold tracking-tight',
                variantStyles[statusVariant]
              )}
            >
              {value}
            </span>
            {unit && (
              <span className="font-mono text-xs font-semibold text-muted-foreground uppercase">
                {unit}
              </span>
            )}
          </div>

          {/* Trend Indicator */}
          {trend && (
            <div
              className={cn(
                'flex items-center gap-0.5 font-mono text-[11px] font-medium px-1.5 py-0.5 rounded',
                trend === 'UP'
                  ? 'text-primary bg-primary/10'
                  : trend === 'DOWN'
                    ? 'text-cyan-electric bg-cyan-electric/10'
                    : 'text-muted-foreground bg-surface-elevated'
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
          <p className="mt-1 text-xs text-muted-foreground font-mono truncate">
            {subValue}
          </p>
        )}
      </div>

      {progressPercent !== undefined && (
        <div className="mt-3">
          <div className="flex justify-between text-[10px] text-muted-foreground font-mono mb-1">
            <span>Capacity</span>
            <span>{Math.min(Math.max(progressPercent, 0), 100).toFixed(0)}%</span>
          </div>
          <div className="h-1.5 w-full bg-surface-elevated rounded-full overflow-hidden">
            <div
              className={cn('h-full transition-all duration-300', barStyles[statusVariant])}
              style={{ width: `${Math.min(Math.max(progressPercent, 0), 100)}%` }}
            />
          </div>
        </div>
      )}
    </Card>
  );
}
