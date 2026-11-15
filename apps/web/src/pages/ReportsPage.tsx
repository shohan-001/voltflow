import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { supabase } from '../lib/supabase';
import {
  fetchHistoryRpc,
  calculateEnergyMetrics,
  calculateGridQuality,
  generateHistoryCsv,
  buildCsvFilename,
  triggerCsvDownload,
  HistoryRow,
} from '../lib/historyService';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import {
  Printer,
  Download,
  Calendar,
  Zap,
  Activity,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Building,
  Coins,
  RefreshCw,
} from 'lucide-react';
import {
  formatActiveEnergy,
  formatActivePower,
  formatCurrencyLkr,
  formatPowerFactor,
  formatReactiveEnergy,
} from '@smartmeter/shared';

type ReportPeriod = '24h' | '48h' | '72h' | 'custom';

export function ReportsPage() {
  const { activeDeviceId, activeDevice } = useDevice();

  // Period state (default 24 hours)
  const [period, setPeriod] = useState<ReportPeriod>('24h');

  // Custom range datetime-local inputs (up to 3 days for 1-minute rollups)
  const [customFrom, setCustomFrom] = useState<string>(() => {
    const d = new Date(Date.now() - 24 * 3600 * 1000);
    const offset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offset).toISOString().slice(0, 16);
  });
  const [customTo, setCustomTo] = useState<string>(() => {
    const d = new Date();
    const offset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offset).toISOString().slice(0, 16);
  });

  // Calculate actual Date objects
  const { fromDate, toDate, periodLabel, isRangeValid, rangeError } = useMemo(() => {
    const now = new Date();
    let f: Date;
    let t: Date = now;
    let label = 'Last 24 Hours';
    let valid = true;
    let err: string | null = null;

    if (period === '24h') {
      f = new Date(now.getTime() - 24 * 3600 * 1000);
      label = 'Past 24 Hours';
    } else if (period === '48h') {
      f = new Date(now.getTime() - 48 * 3600 * 1000);
      label = 'Past 48 Hours';
    } else if (period === '72h') {
      f = new Date(now.getTime() - 72 * 3600 * 1000);
      label = 'Past 72 Hours (3 Days)';
    } else {
      f = new Date(customFrom);
      t = new Date(customTo);
      label = `${f.toLocaleDateString()} to ${t.toLocaleDateString()}`;

      if (isNaN(f.getTime()) || isNaN(t.getTime())) {
        valid = false;
        err = 'Please select a valid start and end date.';
      } else if (f >= t) {
        valid = false;
        err = 'Start time must be strictly before end time.';
      } else {
        const spanDays = (t.getTime() - f.getTime()) / (86400 * 1000);
        if (spanDays > 3.01) {
          valid = false;
          err =
            'For precise 1-minute statutory compliance analysis, custom range cannot exceed 3 days.';
        }
      }
    }

    return {
      fromDate: f,
      toDate: t,
      periodLabel: label,
      isRangeValid: valid,
      rangeError: err,
    };
  }, [period, customFrom, customTo]);

  // Fetch 1-minute rollups for the exact minute compliance calculation
  const {
    data: rows,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: [
      'reports-history-1m',
      activeDeviceId,
      fromDate.toISOString(),
      toDate.toISOString(),
    ],
    queryFn: () =>
      fetchHistoryRpc(supabase, {
        deviceId: activeDeviceId,
        from: fromDate,
        to: toDate,
        bucket: '1m',
        userStatus: activeDevice?.memberStatus,
      }),
    enabled: Boolean(activeDeviceId && isRangeValid),
    staleTime: 30000,
  });

  const tariffPerKwhLkr = activeDevice?.tariffPerKwhLkr ?? 50.0;

  // Compute energy totals and grid quality metrics
  const energyMetrics = useMemo(() => {
    if (!rows || rows.length === 0) return null;
    return calculateEnergyMetrics(rows, tariffPerKwhLkr);
  }, [rows, tariffPerKwhLkr]);

  const gridQuality = useMemo(() => {
    if (!rows || rows.length === 0) return null;
    return calculateGridQuality(rows);
  }, [rows]);

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    if (!rows || rows.length === 0) return;
    const csv = generateHistoryCsv(rows);
    const filename = buildCsvFilename(activeDeviceId, fromDate, toDate);
    triggerCsvDownload(csv, filename);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Top Action Toolbar (Hidden in Print) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Printable Compliance & Energy Audit Report
          </h1>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">
            Client-side printable audit summary derived from 1-minute rollups
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Preset Buttons */}
          <div className="flex rounded-lg bg-surface-elevated border border-border p-1 text-xs font-mono">
            {(['24h', '48h', '72h', 'custom'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 rounded-md capitalize transition-colors ${
                  period === p
                    ? 'bg-primary text-white font-semibold shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {p === '24h'
                  ? '24 Hours'
                  : p === '48h'
                  ? '48 Hours'
                  : p === '72h'
                  ? '3 Days'
                  : 'Custom'}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={isLoading || !rows || rows.length === 0}
            className="font-mono text-xs gap-1.5 border-border hover:border-primary"
          >
            <Download className="h-3.5 w-3.5 text-primary" />
            CSV
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={handlePrint}
            disabled={isLoading || !rows || rows.length === 0}
            className="font-mono text-xs gap-1.5 shadow-sm"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save as PDF
          </Button>
        </div>
      </div>

      {/* Custom Range Picker Drawer (Hidden in Print) */}
      {period === 'custom' && (
        <Card className="p-3 text-xs font-mono print:hidden">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label htmlFor="report-from" className="text-muted-foreground">
                From:
              </label>
              <input
                id="report-from"
                type="datetime-local"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="bg-surface border border-border rounded px-2.5 py-1 text-foreground focus:outline-none focus:border-primary"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="report-to" className="text-muted-foreground">
                To:
              </label>
              <input
                id="report-to"
                type="datetime-local"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="bg-surface border border-border rounded px-2.5 py-1 text-foreground focus:outline-none focus:border-primary"
              />
            </div>
            <span className="text-[11px] text-muted-foreground">
              (1-minute statutory rollup analysis supports up to 3 days)
            </span>
          </div>
          {rangeError && (
            <div className="mt-2 text-crimson-alert text-[11px] font-semibold">{rangeError}</div>
          )}
        </Card>
      )}

      {/* Loading & Error States */}
      {isLoading ? (
        <Card className="p-8 space-y-4 print:hidden">
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-48 w-full" />
        </Card>
      ) : isError ? (
        <Card className="p-6 text-center text-xs font-mono text-crimson-alert print:hidden">
          Failed to load report data: {error instanceof Error ? error.message : 'Unknown error'}
        </Card>
      ) : !activeDeviceId ? (
        <Card className="p-8 print:hidden">
          <EmptyState
            title="No Smart Meter Selected"
            description="Please select an active smart meter from the top navigation dropdown or register/claim an outlet on the Device Management page."
            icon={<Calendar className="h-8 w-8 text-muted-foreground" />}
          />
        </Card>
      ) : !rows || rows.length === 0 ? (
        <Card className="p-8 print:hidden">
          <EmptyState
            title="No Telemetry Available for Report"
            description={`No 1-minute rollups exist for outlet ${activeDeviceId} during ${periodLabel}. Connect your bench meter or start the simulator to collect historical telemetry.`}
            icon={<Calendar className="h-8 w-8 text-muted-foreground" />}
          />
        </Card>
      ) : (
        /* Printable Document Paper */
        <div className="printable-report bg-surface border border-border rounded-xl p-8 sm:p-10 space-y-8 print:p-0 print:border-none print:shadow-none print:bg-white print:text-slate-900">
          {/* Document Header */}
          <div className="border-b border-border print:border-slate-300 pb-6 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-primary print:bg-slate-800" />
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-primary print:text-slate-800">
                  VoltFlow Energy Instrument Systems
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground print:text-slate-900 mt-1">
                Electrical & Grid Quality Audit Report
              </h1>
              <p className="text-xs text-muted-foreground print:text-slate-600 font-mono mt-0.5">
                Sri Lanka National Grid Standard (CEB / LECO: 230 V ± 6%, 50 Hz ± 1%)
              </p>
            </div>

            <div className="text-right font-mono text-xs text-muted-foreground print:text-slate-600 space-y-1">
              <div>
                Outlet ID: <strong className="text-foreground print:text-slate-900 tabular-nums">{activeDeviceId}</strong>
              </div>
              <div>
                Location:{' '}
                <span className="text-foreground print:text-slate-900">
                  {activeDevice?.locationTag || 'Default Location'}
                </span>
              </div>
              <div>
                Generated on:{' '}
                <span className="tabular-nums">
                  {new Date().toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })}
                </span>
              </div>
            </div>
          </div>

          {/* Report Scope & Metadata Callout */}
          <div className="p-4 rounded-lg bg-surface-elevated print:bg-slate-100 border border-border print:border-slate-300 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
            <div>
              <span className="text-muted-foreground print:text-slate-600">Audit Period: </span>
              <strong className="text-foreground print:text-slate-900">
                {fromDate.toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                to{' '}
                {toDate.toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </strong>
            </div>
            <div>
              <span className="text-muted-foreground print:text-slate-600">Rollups Analyzed: </span>
              <strong className="text-foreground print:text-slate-900 tabular-nums">
                {rows.length.toLocaleString()} minutes
              </strong>{' '}
              <span className="text-[11px] text-muted-foreground print:text-slate-500">
                (Derived from 1-minute rollups)
              </span>
            </div>
          </div>

          {/* Section 1: Executive KPI Summary */}
          <div className="space-y-3 print-break-inside-avoid">
            <h2 className="text-sm font-bold font-mono uppercase tracking-wider text-foreground print:text-slate-900 flex items-center gap-2">
              <Zap className="h-4 w-4 text-primary print:text-slate-800" />
              1. Electrical Energy & Demand Summary
            </h2>

            {energyMetrics && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-lg bg-surface-elevated print:bg-slate-50 border border-border print:border-slate-300">
                  <span className="text-[11px] font-mono text-muted-foreground print:text-slate-600 block">
                    Total Active Energy
                  </span>
                  <span className="text-xl font-bold font-mono text-foreground print:text-slate-900 tabular-nums">
                    {formatActiveEnergy(energyMetrics.totalActiveEnergyKwh)}
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground print:text-slate-500 block mt-0.5">
                    {formatReactiveEnergy(energyMetrics.totalReactiveEnergyKvarh)} reactive
                  </span>
                </div>

                <div className="p-3.5 rounded-lg bg-surface-elevated print:bg-slate-50 border border-border print:border-slate-300">
                  <span className="text-[11px] font-mono text-muted-foreground print:text-slate-600 block">
                    Peak Demand Power
                  </span>
                  <span className="text-xl font-bold font-mono text-foreground print:text-slate-900 tabular-nums">
                    {formatActivePower(energyMetrics.peakActivePowerW)}
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground print:text-slate-500 block mt-0.5 truncate">
                    {energyMetrics.peakActivePowerTime
                      ? `At ${new Date(energyMetrics.peakActivePowerTime).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : '--'}
                  </span>
                </div>

                <div className="p-3.5 rounded-lg bg-surface-elevated print:bg-slate-50 border border-border print:border-slate-300">
                  <span className="text-[11px] font-mono text-muted-foreground print:text-slate-600 block">
                    Average Power Factor
                  </span>
                  <span className="text-xl font-bold font-mono text-foreground print:text-slate-900 tabular-nums">
                    {formatPowerFactor(energyMetrics.avgPowerFactor)}
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground print:text-slate-500 block mt-0.5">
                    {energyMetrics.avgPowerFactor >= 0.95 ? 'Normal Power Factor' : 'Poor Power Factor'}
                  </span>
                </div>

                <div className="p-3.5 rounded-lg bg-surface-elevated print:bg-slate-50 border border-border print:border-slate-300">
                  <span className="text-[11px] font-mono text-muted-foreground print:text-slate-600 block">
                    Estimated Cost (Flat Rate)
                  </span>
                  <span className="text-xl font-bold font-mono text-emerald-neon print:text-slate-900 tabular-nums">
                    {formatCurrencyLkr(energyMetrics.estimatedCostLkr)}
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground print:text-slate-500 block mt-0.5">
                    Estimate, flat rate @ Rs. {tariffPerKwhLkr.toFixed(2)}/kWh
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Statutory Grid Quality Compliance Table */}
          <div className="space-y-3 print-break-inside-avoid">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h2 className="text-sm font-bold font-mono uppercase tracking-wider text-foreground print:text-slate-900 flex items-center gap-2">
                <Activity className="h-4 w-4 text-cyan-electric print:text-slate-800" />
                2. Grid Quality & Statutory Compliance Table
              </h2>
              <span className="text-[11px] font-mono text-muted-foreground print:text-slate-600 italic">
                Derived from 1-minute rollups (readings_1m)
              </span>
            </div>

            {gridQuality && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono text-left border border-border print:border-slate-300">
                  <thead className="bg-surface-elevated print:bg-slate-100 text-muted-foreground print:text-slate-700 border-b border-border print:border-slate-300">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Grid Parameter & Statutory Limit</th>
                      <th className="py-2.5 px-4 font-semibold text-center">Allowed Threshold</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Non-Compliant Minutes</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Compliance Rate</th>
                      <th className="py-2.5 px-4 font-semibold text-center">Operational Verdict</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border print:divide-slate-300">
                    {/* Voltage Statutory Band */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-foreground print:text-slate-900">
                        <div>Statutory Voltage Band Excursions</div>
                        <div className="text-[10px] text-muted-foreground print:text-slate-500">
                          CEB/LECO statutory limit: 230 V ± 6%
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center tabular-nums">216.2 V – 243.8 V</td>
                      <td className="py-3 px-4 text-right font-bold text-foreground print:text-slate-900 tabular-nums">
                        {gridQuality.voltageOutOfBandMinutes} min
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums">
                        {(
                          ((gridQuality.totalRollups - gridQuality.voltageOutOfBandMinutes) /
                            gridQuality.totalRollups) *
                          100
                        ).toFixed(1)}
                        %
                      </td>
                      <td className="py-3 px-4 text-center">
                        {gridQuality.voltageOutOfBandMinutes === 0 ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-neon/15 text-emerald-neon print:text-slate-800 text-[10px] font-bold">
                            PASS
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-amber-warn/15 text-amber-warn print:text-slate-800 text-[10px] font-bold">
                            DEVIATION
                          </span>
                        )}
                      </td>
                    </tr>

                    {/* Voltage Sag Excursions */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-foreground print:text-slate-900">
                        <div>Severe Voltage Sags (Brownouts)</div>
                        <div className="text-[10px] text-muted-foreground print:text-slate-500">
                          Equipment protection bound: -10%
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center tabular-nums">&lt; 207.0 V</td>
                      <td className="py-3 px-4 text-right font-bold text-foreground print:text-slate-900 tabular-nums">
                        {gridQuality.voltageSagMinutes} min
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums">
                        {(
                          ((gridQuality.totalRollups - gridQuality.voltageSagMinutes) /
                            gridQuality.totalRollups) *
                          100
                        ).toFixed(1)}
                        %
                      </td>
                      <td className="py-3 px-4 text-center">
                        {gridQuality.voltageSagMinutes === 0 ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-neon/15 text-emerald-neon print:text-slate-800 text-[10px] font-bold">
                            CLEAN
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-crimson-alert/15 text-crimson-alert print:text-slate-800 text-[10px] font-bold">
                            CRITICAL SAG
                          </span>
                        )}
                      </td>
                    </tr>

                    {/* Voltage Surge Excursions */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-foreground print:text-slate-900">
                        <div>Severe Voltage Surges (Overvoltage)</div>
                        <div className="text-[10px] text-muted-foreground print:text-slate-500">
                          Equipment protection bound: +10%
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center tabular-nums">&gt; 253.0 V</td>
                      <td className="py-3 px-4 text-right font-bold text-foreground print:text-slate-900 tabular-nums">
                        {gridQuality.voltageSurgeMinutes} min
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums">
                        {(
                          ((gridQuality.totalRollups - gridQuality.voltageSurgeMinutes) /
                            gridQuality.totalRollups) *
                          100
                        ).toFixed(1)}
                        %
                      </td>
                      <td className="py-3 px-4 text-center">
                        {gridQuality.voltageSurgeMinutes === 0 ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-neon/15 text-emerald-neon print:text-slate-800 text-[10px] font-bold">
                            CLEAN
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-crimson-alert/15 text-crimson-alert print:text-slate-800 text-[10px] font-bold">
                            CRITICAL SURGE
                          </span>
                        )}
                      </td>
                    </tr>

                    {/* Grid Frequency */}
                    <tr>
                      <td className="py-3 px-4 font-medium text-foreground print:text-slate-900">
                        <div>Grid Frequency Stability Band</div>
                        <div className="text-[10px] text-muted-foreground print:text-slate-500">
                          Statutory limit: 50.00 Hz ± 1%
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center tabular-nums">49.50 Hz – 50.50 Hz</td>
                      <td className="py-3 px-4 text-right font-bold text-foreground print:text-slate-900 tabular-nums">
                        {gridQuality.frequencyOutOfBandMinutes} min
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums">
                        {(
                          ((gridQuality.totalRollups - gridQuality.frequencyOutOfBandMinutes) /
                            gridQuality.totalRollups) *
                          100
                        ).toFixed(1)}
                        %
                      </td>
                      <td className="py-3 px-4 text-center">
                        {gridQuality.frequencyOutOfBandMinutes === 0 ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-neon/15 text-emerald-neon print:text-slate-800 text-[10px] font-bold">
                            STABLE
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-amber-warn/15 text-amber-warn print:text-slate-800 text-[10px] font-bold">
                            UNSTABLE
                          </span>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Section 3: Statutory Compliance Disclaimer & Sign-off */}
          <div className="pt-4 border-t border-border print:border-slate-300 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-6 text-xs font-mono text-muted-foreground print:text-slate-600 print-break-inside-avoid">
            <div className="max-w-md space-y-1">
              <div className="font-semibold text-foreground print:text-slate-900">
                Notice & Statutory Guidance:
              </div>
              <p className="text-[11px] leading-relaxed">
                Cost estimates are calculated using the outlet flat rate of Rs.{' '}
                {tariffPerKwhLkr.toFixed(2)}/kWh (&quot;Estimate, flat rate&quot;) and do not model
                CEB/LECO tiered blocks or fixed monthly service charges. Grid compliance statistics are
                derived from 1-minute aggregated rollups recorded by the PZEM-004T v3 instrumentation
                frontend.
              </p>
            </div>

            <div className="w-48 text-right border-t border-border print:border-slate-400 pt-2 space-y-1">
              <div className="text-[11px]">Authorized Engineer</div>
              <div className="h-6" />
              <div className="text-[10px] text-muted-foreground print:text-slate-500">
                VoltFlow IoT Smart Meter
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
