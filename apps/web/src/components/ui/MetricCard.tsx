import React from 'react';
import { cn } from '../../lib/utils';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { TrendDirection } from '../../hooks/useWebSocketStream';

interface MetricCardProps {
  title: string;
  symbol: string;
  value: string;
  unit?: string;
  subValue?: string;
  isAbnormal?: boolean;
  statusVariant?: 'default' | 'primary' | 'cyan' | 'crimson' | 'emerald' | 'amber';
  trend?: TrendDirection;
  deltaText?: string;
  icon?: React.ReactNode;
  progressPercent?: number;
  className?: string;
}

export function MetricCard({
  title, symbol, value, unit, subValue, isAbnormal = false,
  statusVariant: _statusVariant = 'default', trend, deltaText, icon, className,
}: MetricCardProps) {
  return (
    <div className={cn('min-w-0 rounded-panel border border-border bg-surface p-4 text-foreground sm:p-6', isAbnormal && 'border-danger', className)}>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden="true" className="shrink-0 [&>svg]:h-4 [&>svg]:w-4">{icon ?? symbol}</span>
        <span>{title}</span>
      </div>
      <div className="vf-reading-value mt-3 flex min-h-10 flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-3xl font-light leading-tight tracking-tight tabular-nums">{value}</span>
        {unit && <span className="text-sm font-normal text-muted-foreground">{unit}</span>}
      </div>
      {/* Preserve supplied deltas/limits; never fabricate a chart from a value. */}
      {(deltaText || subValue) && (
        <div className={cn('vf-threshold mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed tabular-nums', isAbnormal ? 'text-danger-foreground' : 'text-muted-foreground')}>
          {deltaText && <span className="inline-flex items-center gap-1">
            {trend === 'UP' && <ArrowUp aria-hidden="true" className="h-3 w-3" />}
            {trend === 'DOWN' && <ArrowDown aria-hidden="true" className="h-3 w-3" />}
            {deltaText}
          </span>}
          {deltaText && subValue && <span aria-hidden="true">·</span>}
          {subValue && <span>{subValue}</span>}
        </div>
      )}
    </div>
  );
}
