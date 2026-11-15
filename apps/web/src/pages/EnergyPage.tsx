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
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header and Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              Energy Consumption & Flat-Rate Cost
            </h1>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 font-semibold tabular-nums">
              {activeDeviceId || 'No Device'}
            </span>
          </div>
          <p className="text-xs text-muted-foreground font-mono mt-1">
            Calculated from consecutive energy counter rollups in Supabase
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Preset Buttons */}
          <div className="flex rounded-lg bg-surface-elevated border border-border p-1 text-xs font-mono">
            {(['today', '7d', '30d'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPreset(p)}
                className={`px-3 py-1.5 rounded-md capitalize transition-colors ${
                  preset === p
                    ? 'bg-primary text-white font-semibold shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {p === 'today' ? 'Today (24h)' : p === '7d' ? 'Past 7 Days' : 'Past 30 Days'}
              </button>
            ))}
          </div>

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
        <div className="p-3.5 rounded-lg bg-amber-warn/10 border border-amber-warn/30 text-amber-warn text-xs font-mono flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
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
            <div className="p-4 rounded-xl bg-surface border border-border space-y-2">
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
            </div>

            {/* Estimated Bill (Estimate, flat rate) */}
            <div className="p-4 rounded-xl bg-surface border border-border space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Coins className="h-4 w-4 text-emerald-neon" />
                  Estimated Cost
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-neon/15 text-emerald-neon text-[10px] font-bold">
                  Estimate, flat rate
                </span>
              </div>
              <div className="text-2xl font-bold font-mono text-emerald-neon tabular-nums">
                {formatCurrencyLkr(energyMetrics.estimatedCostLkr)}
              </div>
              <div className="text-[11px] font-mono text-muted-foreground">
                At flat rate: <strong className="text-foreground tabular-nums">Rs. {tariffPerKwhLkr.toFixed(2)}</strong> / kWh
              </div>
            </div>

            {/* Peak Active Power */}
            <div className="p-4 rounded-xl bg-surface border border-border space-y-2">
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
            </div>

            {/* Average Power Factor */}
            <div className="p-4 rounded-xl bg-surface border border-border space-y-2">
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
                  <span className="text-emerald-neon font-semibold">High Grid Efficiency</span>
                ) : (
                  <span className="text-amber-warn font-semibold">Inductive Reactance Overhead</span>
                )}
              </div>
            </div>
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
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono text-left">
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
                              <span className="px-1.5 py-0.5 rounded bg-amber-warn/15 text-amber-warn text-[10px] font-bold">
                                Counter Reset (0 kWh)
                              </span>
                            ) : (
                              <span className="text-[10px] text-muted-foreground">Normal</span>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="relative w-full max-w-md bg-surface border border-border rounded-xl shadow-2xl p-6 space-y-4">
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
                <div className="p-3 rounded-lg bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {formSuccess && (
                <div className="p-3 rounded-lg bg-emerald-neon/15 border border-emerald-neon/30 text-emerald-neon flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{formSuccess}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold block">
                  Outlet Custom Name:
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  maxLength={100}
                  required
                  placeholder="e.g. Lab Bench PZEM-01"
                  className="w-full bg-surface-elevated border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold block">
                  Location Tag (optional):
                </label>
                <input
                  type="text"
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  maxLength={50}
                  placeholder="e.g. Electrical Engineering Lab Room 204"
                  className="w-full bg-surface-elevated border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-muted-foreground font-semibold block">
                  Tariff Flat Rate (LKR / kWh):
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="1000"
                  value={formTariff}
                  onChange={(e) => setFormTariff(e.target.value)}
                  required
                  className="w-full bg-surface-elevated border border-border rounded-lg px-3 py-2 text-foreground font-bold focus:outline-none focus:border-primary tabular-nums"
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
