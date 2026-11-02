import React, { useState } from 'react';
import { BarChart3, ChevronDown, Leaf, Zap } from 'lucide-react';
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

  // Compute energy distribution ratio
  const total = eActive + eReactive;
  const activePercent = total > 0 ? Math.min(100, Math.max(0, (eActive / total) * 100)) : 100;

  return (
    <div
      className={cn(
        'rounded-2xl bg-[#141923] border border-[#263044] p-5 flex flex-col justify-between transition-all duration-200 hover:border-[#36435c] shadow-sm',
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold tracking-tight text-[#F1F5F9]">
            Energy Consumption
          </h3>
        </div>

        {/* Period Selector Dropdown */}
        <div className="relative">
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1C2333] border border-[#263044] text-xs font-mono text-[#F1F5F9] hover:bg-[#263044] transition-colors"
          >
            <span>{period}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[#9CA3AF]" />
          </button>

          {dropdownOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setDropdownOpen(false)}
              />
              <div className="absolute right-0 mt-1.5 w-32 rounded-xl bg-[#141923] border border-[#263044] shadow-xl z-50 p-1 text-xs font-mono">
                {(['Today', 'This Week', 'This Month'] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => {
                      setPeriod(p);
                      setDropdownOpen(false);
                    }}
                    className={cn(
                      'w-full text-left px-2.5 py-1.5 rounded-lg transition-colors',
                      period === p
                        ? 'bg-primary/10 text-primary font-semibold'
                        : 'text-[#9CA3AF] hover:text-[#F1F5F9] hover:bg-[#1C2333]'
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
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Active Energy */}
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0 mt-0.5">
            <Zap className="h-4 w-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-[#9CA3AF]">Active Energy</div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="font-mono text-xl font-bold tracking-tight text-[#F1F5F9] tabular-nums">
                {formatActiveEnergy(eActive).replace(' kWh', '')}
              </span>
              <span className="font-mono text-xs text-[#9CA3AF]">kWh</span>
            </div>
          </div>
        </div>

        {/* Reactive Energy */}
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-xl bg-[#00E676]/10 border border-[#00E676]/20 flex items-center justify-center text-[#00E676] shrink-0 mt-0.5">
            <Leaf className="h-4 w-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-[#9CA3AF]">Reactive Energy</div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="font-mono text-xl font-bold tracking-tight text-[#00E676] tabular-nums">
                {formatReactiveEnergy(eReactive).replace(' kVArh', '')}
              </span>
              <span className="font-mono text-xs text-[#9CA3AF]">kVArh</span>
            </div>
          </div>
        </div>
      </div>

      {/* Energy split progress bar */}
      <div className="mt-5 pt-3 border-t border-[#263044]/60">
        <div className="h-2 w-full rounded-full bg-[#1C2333] overflow-hidden flex">
          <div
            className="h-full bg-primary transition-all duration-500 rounded-l-full"
            style={{ width: `${activePercent}%` }}
          />
          <div
            className="h-full bg-[#00E676]/70 transition-all duration-500 rounded-r-full"
            style={{ width: `${100 - activePercent}%` }}
          />
        </div>
      </div>
    </div>
  );
}
