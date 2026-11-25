import React, { useState } from 'react';
import { BarChart3, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';
import { formatActiveEnergy, formatReactiveEnergy } from '@smartmeter/shared';

interface EnergyConsumptionCardProps {
  eActive: number;   // kWh
  eReactive: number; // kVArh
  className?: string;
}

export function EnergyConsumptionCard({
  eActive,
  eReactive,
  className,
}: EnergyConsumptionCardProps) {
  const [period, setPeriod] = useState<'Today' | 'This Week' | 'This Month'>('Today');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  return (
    <div
      className={cn(
        'rounded-panel border border-border bg-surface p-5 flex flex-col justify-between',
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold tracking-tight text-foreground">
            Energy counters
          </h3>
        </div>

        {/* Period Selector Dropdown */}
        <div className="relative">
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-1.5 px-2.5 py-1 min-h-touch rounded-control bg-surface-hover border border-border-control text-xs font-mono text-foreground hover:bg-surface-hover transition-colors"
          >
            <span>{period}</span>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          </button>

          {dropdownOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setDropdownOpen(false)}
              />
              <div className="absolute right-0 mt-1.5 w-32 rounded-xl bg-surface border border-border-control shadow-xl z-50 p-1 text-xs font-mono">
                {(['Today', 'This Week', 'This Month'] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => {
                      setPeriod(p);
                      setDropdownOpen(false);
                    }}
                    className={cn(
                      'w-full text-left px-2.5 py-1.5 min-h-touch rounded-control transition-colors',
                      period === p
                        ? 'bg-surface-hover text-primary font-semibold'
                        : 'text-muted-foreground hover:text-foreground hover:bg-surface-hover'
                    )}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Energy Metrics Grid */}
      <div className="mt-3 grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Active Energy */}
        <div className="flex items-start gap-3">
          <div>
            <div className="text-xs font-medium text-muted-foreground">Total active energy</div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="font-mono text-xl font-bold tracking-tight text-foreground tabular-nums">
                {formatActiveEnergy(eActive).replace(' kWh', '')}
              </span>
              <span className="font-mono text-xs text-muted-foreground">kWh</span>
            </div>
          </div>
        </div>

        {/* Reactive Energy */}
        <div className="flex items-start gap-3">
          <div>
            <div className="text-xs font-medium text-muted-foreground">Total reactive energy</div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="font-mono text-xl font-bold tracking-tight text-foreground tabular-nums">
                {formatReactiveEnergy(eReactive).replace(' kVArh', '')}
              </span>
              <span className="font-mono text-xs text-muted-foreground">kVArh</span>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
