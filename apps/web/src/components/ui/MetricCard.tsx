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
  title,
  symbol,
  value,
  unit,
  subValue,
  isAbnormal = false,
  statusVariant = 'default',
  trend,
  deltaText,
  icon,
  className,
}: MetricCardProps) {
  // Determine if this is the highlighted primary metric (e.g. RMS Voltage with orange bolt)
  const isPrimaryHighlight = statusVariant === 'primary';

  return (
    <div
      className={cn(
        'relative rounded-2xl bg-[#141923] border border-[#263044] p-5 flex items-center justify-between overflow-hidden transition-all duration-200 hover:border-[#36435c] shadow-sm',
        isAbnormal && 'border-crimson-alert/80 ring-1 ring-crimson-alert/40',
        className
      )}
    >
      {/* Left content: Icon, Title, Value, Delta/Limits */}
      <div className="flex items-start gap-3.5 z-10 min-w-0 flex-1">
        {/* Circle badge */}
        <div
          className={cn(
            'h-11 w-11 rounded-full flex items-center justify-center shrink-0 border transition-colors',
            isPrimaryHighlight
              ? 'bg-primary/20 border-primary/40 text-primary'
              : 'bg-[#1C2333] border-[#263044] text-[#F1F5F9]'
          )}
        >
          {icon ? (
            icon
          ) : (
            <span className="font-mono text-sm font-bold">{symbol}</span>
          )}
        </div>

        {/* Text information */}
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-[#9CA3AF] truncate">
            {title}
          </div>

          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-bold tracking-tight text-[#F1F5F9] tabular-nums">
              {value}
            </span>
            {unit && (
              <span className="font-mono text-xs font-semibold text-[#9CA3AF] uppercase">
                {unit}
              </span>
            )}
          </div>

          {/* Subtitle / Delta limits */}
          <div className="mt-1.5 flex items-center gap-1.5 text-xs font-mono text-[#9CA3AF] truncate">
            {deltaText && (
              <span
                className={cn(
                  'flex items-center gap-0.5 font-semibold',
                  trend === 'UP'
                    ? 'text-primary'
                    : trend === 'DOWN'
                    ? 'text-[#00E676]'
                    : 'text-[#9CA3AF]'
                )}
              >
                {trend === 'UP' && <ArrowUp className="h-3 w-3" />}
                {trend === 'DOWN' && <ArrowDown className="h-3 w-3" />}
                {deltaText}
              </span>
            )}
            {deltaText && subValue && <span className="text-[#263044]">|</span>}
            {subValue && <span className="truncate">{subValue}</span>}
          </div>
        </div>
      </div>

      {/* Right graphic: Subtle smooth engineering waveform sparkline */}
      <div className="w-24 h-12 shrink-0 opacity-40 ml-2 hidden sm:block pointer-events-none">
        <svg
          viewBox="0 0 100 40"
          className="w-full h-full overflow-visible"
          preserveAspectRatio="none"
        >
          <path
            d="M 0 20 Q 25 5, 50 20 T 100 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className={isPrimaryHighlight ? 'text-primary' : 'text-[#64748B]'}
          />
        </svg>
      </div>
    </div>
  );
}
