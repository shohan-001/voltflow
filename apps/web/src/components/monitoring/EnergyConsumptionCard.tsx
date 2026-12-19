import React, { useState } from 'react';
import { BarChart3, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';
import { formatActiveEnergy, formatReactiveEnergy } from '@smartmeter/shared';
import { Card } from '../ui/Card';
import { LiveMetricChart } from './LiveMetricChart';
import { ChartVisualState } from '../../lib/liveChartCanvas';
import { LiveMetricKey } from '../../lib/liveChartConfig';

interface EnergyConsumptionCardProps {
  eActive: number;   // kWh
  eReactive: number; // kVArh
  visualState?: ChartVisualState;
  lastUpdateTimeText?: string | null;
  onOpenMetricDetail?: (key: LiveMetricKey) => void;
  className?: string;
}

export function EnergyConsumptionCard({
  eActive,
  eReactive,
  visualState = 'live',
  lastUpdateTimeText,
  onOpenMetricDetail,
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
          <div>
            <h2 className="text-headline-md">Lifetime energy</h2>
            <p className="text-xs text-muted-foreground">30-minute usage · 1-min bars</p>
          </div>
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

      {/* Energy Metrics with 30-min 1-minute usage bar charts */}
      <div className="mt-2 divide-y divide-border border-t border-border">
        {/* Active Energy */}
        <div className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-[minmax(10.5rem,12rem)_minmax(0,1fr)] sm:items-center lg:grid-cols-1">
          <div className="min-w-0">
            <div className="text-xs font-medium text-muted-foreground">Total active energy</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="vf-register text-foreground tabular-nums">
                {formatActiveEnergy(eActive).replace(' kWh', '')}
              </span>
              <span className="text-xs text-muted-foreground">kWh</span>
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">Per-minute kWh delta</div>
          </div>
          <LiveMetricChart
            metricKey="activeEnergyKwh"
            visualState={visualState}
            lastUpdateTimeText={lastUpdateTimeText}
            height={84}
            onOpenDetail={onOpenMetricDetail}
          />
        </div>

        {/* Reactive Energy */}
        <div className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-[minmax(10.5rem,12rem)_minmax(0,1fr)] sm:items-center lg:grid-cols-1">
          <div className="min-w-0">
            <div className="text-xs font-medium text-muted-foreground">Total reactive energy</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="vf-register text-foreground tabular-nums">
                {formatReactiveEnergy(eReactive).replace(' kVArh', '')}
              </span>
              <span className="text-xs text-muted-foreground">kVArh</span>
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">Per-minute kVArh delta</div>
          </div>
          <LiveMetricChart
            metricKey="reactiveEnergyKvarh"
            visualState={visualState}
            lastUpdateTimeText={lastUpdateTimeText}
            height={84}
            onOpenDetail={onOpenMetricDetail}
          />
        </div>
      </div>
    </Card>
  );
}
