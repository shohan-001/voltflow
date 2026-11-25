import React, { useState } from 'react';
import { BarChart3, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';
import { formatActiveEnergy, formatReactiveEnergy } from '@smartmeter/shared';
import { Card } from '../ui/Card';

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
    <Card className={cn('flex flex-col justify-between', className)}>
      {/* Header */}
      <div className="flex items-center justify-between gap-3 pb-3">
        <div className="flex items-center gap-2">
          <BarChart3 aria-hidden="true" className="h-4 w-4 text-primary" />
          <h2 className="text-headline-md">
            Energy counters
          </h2>
        </div>

        {/* Period Selector Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setDropdownOpen(!dropdownOpen)}
            aria-expanded={dropdownOpen}
            className="flex min-h-touch items-center gap-1.5 rounded-control border border-border-control bg-surface-hover px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground"
          >
            <span>{period}</span>
            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground" />
          </button>

          {dropdownOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setDropdownOpen(false)}
              />
              <div className="vf-overlay absolute right-0 z-50 mt-1.5 w-36 rounded-panel border border-border-control bg-surface p-1 text-xs">
                {(['Today', 'This Week', 'This Month'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setPeriod(p);
                      setDropdownOpen(false);
                    }}
                    className={cn(
                      'min-h-touch w-full rounded-control px-3 py-1.5 text-left transition-colors',
                      period === p
                        ? 'bg-surface-hover font-semibold text-foreground'
                        : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground'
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
      <div className="mt-2 grid grid-cols-1 gap-4 border-t border-border pt-4 xl:grid-cols-2">
        {/* Active Energy */}
        <div>
          <div className="text-xs font-medium text-muted-foreground">Total active energy</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-medium tracking-tight text-foreground tabular-nums">
              {formatActiveEnergy(eActive).replace(' kWh', '')}
            </span>
            <span className="text-xs text-muted-foreground">kWh</span>
          </div>
        </div>

        {/* Reactive Energy */}
        <div>
          <div className="text-xs font-medium text-muted-foreground">Total reactive energy</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-medium tracking-tight text-foreground tabular-nums">
              {formatReactiveEnergy(eReactive).replace(' kVArh', '')}
            </span>
            <span className="text-xs text-muted-foreground">kVArh</span>
          </div>
        </div>
      </div>

    </Card>
  );
}
