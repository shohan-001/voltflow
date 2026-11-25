import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { supabase } from '../lib/supabase';
import { api } from '../lib/api';
import {
  fetchHistoryRpc,
  calculateEnergyMetrics,
  BUCKET_INTERVAL_SEC,
  HistoryBucket,
} from '../lib/historyService';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { Banner } from '../components/ui/Banner';
import { Input } from '../components/ui/Input';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { StatusChip } from '../components/ui/StatusChip';
import {
  Zap,
  Coins,
  Flame,
  BatteryCharging,
  Settings,
  Calendar,
  AlertTriangle,
  RefreshCw,
  Clock,
  CheckCircle2,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import {
  formatActiveEnergy,
  formatActivePower,
  formatCurrencyLkr,
  formatPowerFactor,
  formatReactiveEnergy,
} from '@smartmeter/shared';

type EnergyPreset = 'today' | '7d' | '30d';

export function EnergyPage() {
  const { activeDeviceId, activeDevice, refetchDevices } = useDevice();
  const queryClient = useQueryClient();

  // Range and interval settings
  const [preset, setPreset] = useState<EnergyPreset>('today');
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // Edit Tariff Form State
  const [formName, setFormName] = useState(activeDevice?.customName || '');
  const [formLocation, setFormLocation] = useState(activeDevice?.locationTag || '');
  const [formTariff, setFormTariff] = useState<string>(
    activeDevice?.tariffPerKwhLkr !== undefined ? String(activeDevice.tariffPerKwhLkr) : '50'
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Sync edit form with activeDevice changes
  React.useEffect(() => {
    if (activeDevice) {
      setFormName(activeDevice.customName || '');
      setFormLocation(activeDevice.locationTag || '');
      setFormTariff(
        activeDevice.tariffPerKwhLkr !== undefined ? String(activeDevice.tariffPerKwhLkr) : '50'
      );
    }
  }, [activeDevice]);

  // Compute time range and bucket
  const { fromDate, toDate, fetchFromDate, bucket, breakdownLabel } = useMemo(() => {
    const now = new Date();
    let f: Date;
    let t: Date = now;
    let b: HistoryBucket = '1h';
    let label = 'Hourly Breakdown';

    if (preset === 'today') {
      f = new Date(now.getTime() - 24 * 3600 * 1000);
      b = '1h';
      label = 'Hourly Breakdown (Past 24 Hours)';
    } else if (preset === '7d') {
      f = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
      b = '1h';
      label = 'Hourly Breakdown (Past 7 Days)';
    } else {
      f = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
      b = '1d';
      label = 'Daily Breakdown (Past 30 Days)';
    }

    // Crucial: fetch starting 1 interval before `fromDate` so that the first bucket
    // has a predecessor to compute its delta!
    const intervalMs = BUCKET_INTERVAL_SEC[b] * 1000;
    const fetchFrom = new Date(f.getTime() - intervalMs);

    return {
      fromDate: f,
      toDate: t,
      fetchFromDate: fetchFrom,
      bucket: b,
      breakdownLabel: label,
    };
  }, [preset]);

  // Fetch telemetry from Supabase RPC `get_history`
  const {
    data: rawRows,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: [
      'energy-history-rpc',
      activeDeviceId,
      fetchFromDate.toISOString(),
      toDate.toISOString(),
      bucket,
    ],
    queryFn: () =>
      fetchHistoryRpc(supabase, {
        deviceId: activeDeviceId,
        from: fetchFromDate,
        to: toDate,
        bucket,
        userStatus: activeDevice?.memberStatus,
      }),
    enabled: Boolean(activeDeviceId),
    staleTime: 10000,
  });

  const tariffPerKwhLkr = activeDevice?.tariffPerKwhLkr ?? 50.0;
  const isOwner = activeDevice?.memberRole === 'owner';

  // Compute energy metrics & interval deltas from consecutive cumulative counters
  const energyMetrics = useMemo(() => {
    if (!rawRows || rawRows.length === 0) return null;
    return calculateEnergyMetrics(rawRows, tariffPerKwhLkr);
  }, [rawRows, tariffPerKwhLkr]);

  // Filter intervals to only show those that fall within the requested period [fromDate, toDate]
  const visibleIntervals = useMemo(() => {
    if (!energyMetrics) return [];
    const fromMs = fromDate.getTime();
    return energyMetrics.intervals.filter((i) => new Date(i.bucket).getTime() >= fromMs);
  }, [energyMetrics, fromDate]);

  // Mutation for updating device settings / tariff via PATCH /api/v1/devices/:id
  const updateDeviceMutation = useMutation({
    mutationFn: async (payload: {
      customName: string;
      locationTag?: string | null;
      tariffPerKwhLkr: number;
    }) => {
      return api.devices.update(activeDeviceId, payload);
    },
    onSuccess: async () => {
      setFormSuccess('Device settings and tariff updated successfully.');
      setFormError(null);
      await refetchDevices();
      queryClient.invalidateQueries({ queryKey: ['energy-history-rpc'] });
      setTimeout(() => {
        setIsEditModalOpen(false);
        setFormSuccess(null);
      }, 1200);
    },
    onError: (err: unknown) => {
      const msg = (err as any)?.message || String(err);
      if (/403|forbidden/i.test(msg)) {
        setFormError('Only the device owner can update device and tariff settings.');
      } else {
        setFormError(msg || 'Failed to update settings. Please try again.');
      }
    },
  });

  const handleSaveTariff = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const trimmedName = formName.trim();
    if (!trimmedName || trimmedName.length < 1 || trimmedName.length > 100) {
      setFormError('Device name must be between 1 and 100 characters.');
      return;
    }

    const trimmedLoc = formLocation.trim();
    if (trimmedLoc.length > 50) {
      setFormError('Location tag cannot exceed 50 characters.');
      return;
    }

    const parsedTariff = parseFloat(formTariff);
    if (isNaN(parsedTariff) || parsedTariff < 0 || parsedTariff > 1000) {
      setFormError('Tariff must be a valid number between 0 and 1,000 LKR per kWh.');
      return;
    }

    updateDeviceMutation.mutate({
      customName: trimmedName,
      locationTag: trimmedLoc || null,
      tariffPerKwhLkr: parsedTariff,
    });
  };

  return (
    <div className="vf-work-page mx-auto max-w-6xl space-y-6">
      {/* Header and Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-headline-lg-mobile font-medium tracking-tight text-foreground sm:text-headline-lg">
              Energy and estimated cost
            </h1>
            <span className="rounded border border-border-control bg-surface px-2 py-1 font-mono text-xs font-medium text-muted-foreground tabular-nums">
              {activeDeviceId || 'No Device'}
            </span>
          </div>
          <p className="text-xs text-muted-foreground font-mono mt-1">
            Consumption for the selected period and estimated cost at the outlet’s flat rate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Preset Buttons */}
          <SegmentedControl
            label="Energy period"
            value={preset}
            onChange={setPreset}
            options={[
              { value: 'today', label: 'Today (24h)' },
              { value: '7d', label: 'Past 7 days' },
              { value: '30d', label: 'Past 30 days' },
            ]}
          />

          {/* Edit Tariff (Owner Only) */}
          {isOwner && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsEditModalOpen(true)}
              className="font-mono text-xs gap-1.5 border-border hover:border-primary"
            >
              <Settings className="h-3.5 w-3.5 text-primary" />
              Edit Tariff
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isLoading || isFetching}
            className="font-mono text-xs gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Reset Notification Note (if firmware/PZEM reset occurred) */}
      {energyMetrics?.hasCounterReset && (
        <div className="p-3.5 rounded-lg bg-surface-hover border border-border text-warning-foreground text-xs font-mono flex items-start gap-2.5">
          <div>
            <span className="font-bold">Hardware Counter Reset Detected:</span> A negative difference
            was recorded across {energyMetrics.counterResetCount} interval(s) (likely due to a bench
            meter restart or counter clear). Negative intervals are strictly treated as 0 kWh to
            prevent erroneous negative consumption.
          </div>
        </div>
      )}

      {/* KPI Cards */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : isError ? (
        <Card className="p-6 text-center text-xs font-mono text-crimson-alert">
          Failed to load energy data: {error instanceof Error ? error.message : 'Unknown error'}
        </Card>
      ) : !activeDeviceId ? (
        <Card className="p-8">
          <EmptyState
            title="No Smart Meter Selected"
            description="Please select an active smart meter from the top navigation dropdown or register/claim an outlet on the Device Management page."
            icon={<Zap className="h-8 w-8 text-muted-foreground" />}
          />
        </Card>
      ) : !rawRows || rawRows.length === 0 ? (
        <Card className="p-8">
          <EmptyState
            title="No Energy Telemetry Found"
            description={`No historical energy counter rollups recorded for outlet ${activeDeviceId} during this period.`}
            icon={<Zap className="h-8 w-8 text-muted-foreground" />}
          />
        </Card>
      ) : energyMetrics ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Active Energy Consumed */}
            <Card className="space-y-2 p-4">
              <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Zap className="h-4 w-4 text-primary" />
                  Active Energy
                </span>
                <span className="font-semibold text-primary">Eactive</span>
              </div>
              <div className="text-2xl font-bold font-mono text-foreground tabular-nums">
                {formatActiveEnergy(energyMetrics.totalActiveEnergyKwh)}
              </div>
              <div className="text-[11px] font-mono text-muted-foreground flex justify-between">
                <span>Period Sum</span>
                <span className="tabular-nums">
                  {formatReactiveEnergy(energyMetrics.totalReactiveEnergyKvarh)} react.
                </span>
              </div>
            </Card>

            {/* Estimated Bill (Estimate, flat rate) */}
            <Card className="space-y-2 p-4">
              <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Coins className="h-4 w-4 text-emerald-neon" />
                  Estimated Cost
                </span>
                <StatusChip tone="success">Estimate, flat rate</StatusChip>
              </div>
              <div className="font-display text-2xl font-medium text-success-foreground tabular-nums">
                {formatCurrencyLkr(energyMetrics.estimatedCostLkr)}
              </div>
              <div className="text-[11px] font-mono text-muted-foreground">
                At flat rate: <strong className="text-foreground tabular-nums">Rs. {tariffPerKwhLkr.toFixed(2)}</strong> / kWh
              </div>
            </Card>

            {/* Peak Active Power */}
            <Card className="space-y-2 p-4">
              <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-primary" />
                  Peak Active Demand
                </span>
                <span className="font-semibold text-muted-foreground">Ppeak</span>
              </div>
              <div className="text-2xl font-bold font-mono text-foreground tabular-nums">
                {formatActivePower(energyMetrics.peakActivePowerW)}
              </div>
              <div className="text-[11px] font-mono text-muted-foreground truncate">
                {energyMetrics.peakActivePowerTime
                  ? `At ${new Date(energyMetrics.peakActivePowerTime).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : 'No peak recorded'}
              </div>
            </Card>

            {/* Average Power Factor */}
            <Card className="space-y-2 p-4">
              <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <BatteryCharging className="h-4 w-4 text-cyan-electric" />
                  Average Power Factor
                </span>
                <span className="font-semibold text-muted-foreground">PFavg</span>
              </div>
              <div className="text-2xl font-bold font-mono text-foreground tabular-nums">
                {formatPowerFactor(energyMetrics.avgPowerFactor)}
              </div>
              <div className="text-[11px] font-mono text-muted-foreground">
                {energyMetrics.avgPowerFactor >= 0.95 ? (
                  <span className="font-semibold text-success-foreground">High grid efficiency</span>
                ) : (
                  <span className="font-semibold text-warning-foreground">Reactive power overhead</span>
                )}
              </div>
            </Card>
          </div>

          {/* Breakdown Table & Interval Analysis */}
          <Card className="space-y-4">
            <CardHeader className="flex flex-row items-center justify-between pb-2 border-b border-border">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                {breakdownLabel}
              </CardTitle>
              <span className="text-xs font-mono text-muted-foreground tabular-nums">
                {visibleIntervals.length} interval(s)
              </span>
            </CardHeader>

            {visibleIntervals.length === 0 ? (
              <div className="py-8 text-center text-xs font-mono text-muted-foreground">
                No telemetry intervals recorded in this range.
              </div>
            ) : (
              <div className="overflow-x-auto" role="region" aria-label="Energy by interval" tabIndex={0}>
                <table className="vf-table w-full text-left text-xs">
                  <thead className="bg-surface-elevated text-muted-foreground border-b border-border">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Interval (Local Time)</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Active Energy (kWh)</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Reactive Overhead (kVArh)</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Interval Peak (W)</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Cost Estimate</th>
                      <th className="py-2.5 px-4 font-semibold text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visibleIntervals.map((interval, idx) => {
                      const cost = interval.activeEnergyDeltaKwh * tariffPerKwhLkr;
                      const d = new Date(interval.bucket);
                      const timeStr =
                        bucket === '1d'
                          ? d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
                          : d.toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: false,
                            });

                      return (
                        <tr key={idx} className="hover:bg-surface-elevated/50 transition-colors">
                          <td className="py-2.5 px-4 text-foreground font-medium tabular-nums">
                            {timeStr}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-foreground tabular-nums">
                            {interval.activeEnergyDeltaKwh.toFixed(4)}
                          </td>
                          <td className="py-2.5 px-4 text-right text-muted-foreground tabular-nums">
                            {interval.reactiveEnergyDeltaKvarh.toFixed(4)}
                          </td>
                          <td className="py-2.5 px-4 text-right text-muted-foreground tabular-nums">
                            {interval.peakActivePowerW.toFixed(0)} W
                          </td>
                          <td className="py-2.5 px-4 text-right text-emerald-neon font-semibold tabular-nums">
                            Rs. {cost.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            {interval.wasReset ? (
                              <span className="px-1.5 py-0.5 rounded bg-surface-hover text-warning-foreground text-xs font-bold">
                                Counter Reset (0 kWh)
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">Normal</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}

      {/* Edit Tariff & Device Settings Modal */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 ">
          <div className="vf-panel relative w-full max-w-md space-y-4 rounded-dialog border border-border bg-surface p-6">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <Settings className="h-4 w-4 text-primary" />
                Device & Tariff Settings
              </h2>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="text-muted-foreground hover:text-foreground text-sm font-mono"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveTariff} className="space-y-4 text-xs font-mono">
              {formError && (
                <Banner tone="danger" className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </Banner>
              )}

              {formSuccess && (
                <Banner tone="success" className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{formSuccess}</span>
                </Banner>
              )}

              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold block">
                  Outlet Custom Name:
                </label>
                <Input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  maxLength={100}
                  required
                  placeholder="e.g. Lab Bench PZEM-01"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold block">
                  Location Tag (optional):
                </label>
                <Input
                  type="text"
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  maxLength={50}
                  placeholder="e.g. Electrical Engineering Lab Room 204"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold block">
                  Tariff Flat Rate (LKR / kWh):
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  max="1000"
                  value={formTariff}
                  onChange={(e) => setFormTariff(e.target.value)}
                  required
                  className="font-semibold tabular-nums"
                />
                <p className="text-[11px] text-muted-foreground">
                  Used strictly as an estimated flat rate (e.g. Rs. 50.00 / kWh).
                </p>
              </div>

              <div className="pt-3 border-t border-border flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={updateDeviceMutation.isPending}
                >
                  {updateDeviceMutation.isPending ? 'Saving...' : 'Save Settings'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
