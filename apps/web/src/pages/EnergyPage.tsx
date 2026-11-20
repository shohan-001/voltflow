



import { Banner } from '../components/ui/Banner';

import { SegmentedControl } from '../components/ui/SegmentedControl';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { api } from '../lib/api';
import { Card } from '../components/ui/Card';

import { Skeleton } from '../components/ui/Skeleton';
import { formatActiveEnergy, formatCurrencyLkr, formatReactiveEnergy } from '@smartmeter/shared';


export function EnergyPage() {
  const { activeDeviceId } = useDevice();
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day');

  const { data, isLoading } = useQuery({
    queryKey: ['energy-summary', activeDeviceId, period],
    queryFn: () => api.energy.getSummary(activeDeviceId, period),
  });

  return <div className="space-y-6">

    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-headline-lg-mobile sm:text-headline-lg">Energy and billing</h1>
        <p className="mt-2 text-sm text-muted-foreground">Consumption and estimated electricity costs.</p>
      </div>
      <SegmentedControl
        label="Energy period"
        value={period}
        onChange={setPeriod}
        options={[{ value: 'day', label: 'Today' }, { value: 'week', label: 'This week' }, { value: 'month', label: 'This month' }]} />
    </div>
    {isLoading ? <div role="status" aria-label="Loading energy summary">
      <Skeleton className="h-48" />
    </div> : data ? <>

      <Card>
        <dl className="grid gap-6 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted-foreground">Active energy consumed</dt>
            <dd className="mt-3 text-display-hero-mobile font-light tabular-nums">{data.activeEnergyKwh.toFixed(3)}
              <span className="ml-1 text-base text-muted-foreground">kWh</span>
            </dd>
          </div>
          <div className="border-t border-border pt-6 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
            <dt className="text-sm text-muted-foreground">Estimated energy cost</dt>
            <dd className="mt-3 text-display-hero-mobile font-light tabular-nums">{formatCurrencyLkr(data.estimatedCostLkr).replace('Rs. ', '')}
              <span className="ml-1 text-base text-muted-foreground">LKR</span>
            </dd>
            <p className="mt-2 text-xs text-muted-foreground">LKR 50 / kWh · Fixed charges excluded</p>
          </div>
        </dl>
      </Card>

      <dl className="grid gap-6 border-y border-border py-5 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted-foreground">Peak outlet power</dt>
          <dd className="mt-2 text-2xl font-light tabular-nums">{data.peakPowerW.toFixed(0)} W</dd>
          <p className="mt-1 text-xs text-muted-foreground">Recorded at {new Date(data.peakPowerTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Average power factor</dt>
          <dd className="mt-2 text-2xl font-light tabular-nums">{data.avgPowerFactor.toFixed(3)}</dd>
        </div>
      </dl>

      <Card>
        <h2 className="mb-4 text-headline-md">Estimated charges</h2>
        <dl className="divide-y divide-border">{[['Active energy', formatActiveEnergy(data.activeEnergyKwh)], ['Reactive energy', formatReactiveEnergy(data.reactiveEnergyKvarh)], ['Fixed service charge', 'LKR 400.00'], ['Total estimated outlet cost', formatCurrencyLkr(data.estimatedCostLkr + 400)]].map(([label, value]) => <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 py-4">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="text-right tabular-nums">{value}</dd>
        </div>)}</dl>
        <p className="mt-4 text-xs text-muted-foreground">Estimates use the app's existing flat rate and fixed charge.</p>
      </Card>

    </> : <Banner role="status">Energy summary unavailable.</Banner>}

  </div>;
}
