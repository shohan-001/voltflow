import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { api } from '../lib/api';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { MetricCard } from '../components/ui/MetricCard';
import { Skeleton } from '../components/ui/Skeleton';
import {
  formatActiveEnergy,
  formatCurrencyLkr,
  formatReactiveEnergy,
} from '@smartmeter/shared';
import { BatteryCharging, Coins, Flame, Zap } from 'lucide-react';

export function EnergyPage() {
  const { activeDeviceId } = useDevice();
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day');

  const { data, isLoading } = useQuery({
    queryKey: ['energy-summary', activeDeviceId, period],
    queryFn: () => api.energy.getSummary(activeDeviceId, period),
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Energy Analytics & CEB Tariff Estimator
          </h1>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">
            Sri Lanka Domestic / General Purpose Tariff Rate (Rs. 50.00 / kWh)
          </p>
        </div>

        {/* Period Selector Tabs */}
        <div className="flex rounded-lg bg-surface-elevated border border-border p-1 text-xs font-mono">
          {(['day', 'week', 'month'] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-4 py-1.5 rounded-md capitalize transition-colors ${
                period === p
                  ? 'bg-primary text-white font-semibold shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {p === 'day' ? 'Today' : p === 'week' ? 'This Week' : 'This Month'}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              title="Active Energy Consumed"
              symbol="Eactive"
              value={data.activeEnergyKwh.toFixed(3)}
              unit="kWh"
              subValue={`${period.toUpperCase()} Cumulative Usage`}
              statusVariant="primary"
              icon={<Zap className="h-4 w-4 text-primary" />}
            />

            <MetricCard
              title="Estimated Electricity Bill"
              symbol="LKR"
              value={formatCurrencyLkr(data.estimatedCostLkr).replace('Rs. ', '')}
              unit="LKR"
              subValue="Calculated at Rs. 50/kWh"
              statusVariant="emerald"
              icon={<Coins className="h-4 w-4 text-emerald-neon" />}
            />

            <MetricCard
              title="Peak Outlet Power"
              symbol="Ppeak"
              value={data.peakPowerW.toFixed(0)}
              unit="W"
              subValue={`Logged at ${new Date(data.peakPowerTime).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}`}
              statusVariant={data.peakPowerW > 3500 ? 'crimson' : 'default'}
              icon={<Flame className="h-4 w-4 text-primary" />}
            />

            <MetricCard
              title="Average Power Factor"
              symbol="PFavg"
              value={data.avgPowerFactor.toFixed(3)}
              subValue="Energy Efficiency Index"
              statusVariant={data.avgPowerFactor >= 0.95 ? 'emerald' : 'primary'}
              icon={<BatteryCharging className="h-4 w-4" />}
            />
          </div>

          <Card className="space-y-4">
            <CardHeader>
              <CardTitle>Tariff & Surcharge Breakdown (CEB / LECO)</CardTitle>
            </CardHeader>
            <div className="space-y-3 font-mono text-xs">
              <div className="flex justify-between p-3 rounded-lg bg-surface-elevated border border-border">
                <span className="text-muted-foreground">Base Energy Units (kWh):</span>
                <span className="font-bold text-foreground">
                  {formatActiveEnergy(data.activeEnergyKwh)}
                </span>
              </div>
              <div className="flex justify-between p-3 rounded-lg bg-surface-elevated border border-border">
                <span className="text-muted-foreground">Reactive Overhead (kVArh):</span>
                <span className="font-bold text-muted-foreground">
                  {formatReactiveEnergy(data.reactiveEnergyKvarh)}
                </span>
              </div>
              <div className="flex justify-between p-3 rounded-lg bg-surface-elevated border border-border">
                <span className="text-muted-foreground">Fixed Service Charge:</span>
                <span className="font-bold text-foreground">Rs. 400.00</span>
              </div>
              <div className="flex justify-between p-3 rounded-lg bg-primary/10 border border-primary/30 text-primary font-bold text-sm">
                <span>Total Estimated Outlet Cost:</span>
                <span>{formatCurrencyLkr(data.estimatedCostLkr + 400)}</span>
              </div>
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}
