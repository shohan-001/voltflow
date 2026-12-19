import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { useDevice } from '../context/DeviceContext';
import { useAlerts } from '../context/AlertContext';
import { useWebSocketStream, TrendDirection } from '../hooks/useWebSocketStream';
import { getAlertTitle, formatAlertPeakValue, formatAlertDuration } from '../lib/alertUtils';
import { IS_MOCK_MODE } from '../lib/config';
import { supabase } from '../lib/supabase';
import {
  ENERGY_BAR_REFRESH_MS,
  liveMetricsStore,
} from '../lib/liveMetricsStore';
import {
  LiveMetricKey,
  TIME_WINDOWS,
  TimeWindowMinutes,
} from '../lib/liveChartConfig';
import { ChartVisualState } from '../lib/liveChartCanvas';
import { OutletIcon } from '../components/ui/OutletIcon';
import { PowerTriangle } from '../components/monitoring/PowerTriangle';
import { EnergyConsumptionCard } from '../components/monitoring/EnergyConsumptionCard';
import { GridEfficiencyCard } from '../components/monitoring/GridEfficiencyCard';
import { RelayControlCard } from '../components/monitoring/RelayControlCard';
import { RelayActivityPanel } from '../components/monitoring/RelayActivityPanel';
import { LiveMetricChart } from '../components/monitoring/LiveMetricChart';
import { LiveMetricDetailModal } from '../components/monitoring/LiveMetricDetailModal';
import { JoinDeviceModal } from '../components/devices/JoinDeviceModal';
import {
  formatActivePower,
  formatApparentPower,
  formatCurrent,
  formatFrequency,
  formatPowerFactor,
  formatReactivePower,
  formatVoltage,
} from '@smartmeter/shared';
import {
  Activity,
  AlertOctagon,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Cpu,
  Power,
  Radio,
  RefreshCw,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Banner } from '../components/ui/Banner';
import { Card } from '../components/ui/Card';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusChip } from '../components/ui/StatusChip';
import { cn } from '../lib/utils';

interface LiveReadingRowProps {
  metricKey: LiveMetricKey;
  title: string;
  symbol: string;
  value: string;
  unit?: string;
  subValue?: string;
  deltaText?: string;
  trend?: TrendDirection;
  isAbnormal?: boolean;
  icon?: React.ReactNode;
  visualState: ChartVisualState;
  lastUpdateTimeText?: string | null;
  onOpenDetail: (key: LiveMetricKey) => void;
}

function LiveReadingRow({
  metricKey,
  title,
  symbol,
  value,
  unit,
  subValue,
  deltaText,
  trend,
  isAbnormal = false,
  icon,
  visualState,
  lastUpdateTimeText,
  onOpenDetail,
}: LiveReadingRowProps) {
  return (
    <div className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-[minmax(12rem,14.5rem)_minmax(0,1fr)] sm:items-center sm:gap-5">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span aria-hidden="true" className="shrink-0 [&>svg]:h-4 [&>svg]:w-4">
            {icon ?? symbol}
          </span>
          <span className="truncate">{title}</span>
        </div>
        <div className="mt-1.5 flex min-h-9 items-baseline gap-x-2">
          <span
            className={cn(
              'text-2xl font-light leading-tight tracking-tight tabular-nums',
              isAbnormal ? 'text-danger-foreground' : 'text-foreground'
            )}
          >
            {value}
          </span>
          {unit && <span className="text-sm font-normal text-muted-foreground">{unit}</span>}
        </div>
        {(deltaText || subValue) && (
          <div
            className={cn(
              'mt-1 flex items-center gap-x-2 text-xs leading-5 tabular-nums whitespace-nowrap overflow-hidden',
              isAbnormal ? 'text-danger-foreground' : 'text-muted-foreground'
            )}
          >
            {subValue && <span className="truncate">{subValue}</span>}
            {subValue && deltaText && <span aria-hidden="true" className="shrink-0">·</span>}
            {deltaText && (
              <span className="inline-flex shrink-0 items-center gap-0.5">
                {trend === 'UP' && <ArrowUp aria-hidden="true" className="h-3 w-3" />}
                {trend === 'DOWN' && <ArrowDown aria-hidden="true" className="h-3 w-3" />}
                {deltaText}
              </span>
            )}
          </div>
        )}
      </div>

      <LiveMetricChart
        metricKey={metricKey}
        visualState={visualState}
        lastUpdateTimeText={lastUpdateTimeText}
        height={84}
        onOpenDetail={onOpenDetail}
      />
    </div>
  );
}

export function DashboardPage() {
  const {
    activeDevice,
    activeDeviceId,
    hasApprovedDevice,
    isLoading: isDeviceLoading,
    error: deviceError,
    refetchDevices,
    pendingNotice,
    clearPendingNotice,
  } = useDevice();
  const { activeAlerts } = useAlerts();

  const {
    reading,
    serverTime,
    relayState,
    isDeviceOnline,
    lastSeenAt,
    lastTelemetryAt,
    connectionStatus,
    rollingBuffer,
    lastUpdatedSecondsAgo,
    isStale,
    trends,
    accessRevokedDeviceId,
    clearAccessRevoked,
  } = useWebSocketStream(activeDeviceId);

  const [showJoinModal, setShowJoinModal] = useState(false);
  const [detailMetric, setDetailMetric] = useState<LiveMetricKey | null>(null);
  const storeSnapshot = useSyncExternalStore(
    liveMetricsStore.subscribeMeta,
    liveMetricsStore.getSnapshot,
    liveMetricsStore.getSnapshot
  );

  // Sync active device, prefill last 10m from readings_raw, and refresh 30m 1-min energy bars every minute.
  // Cleans up timers and buffers on device switch and unmount (no stale device data).
  useEffect(() => {
    if (!activeDeviceId || !hasApprovedDevice) {
      liveMetricsStore.reset();
      return;
    }

    liveMetricsStore.setDevice(activeDeviceId);
    if (rollingBuffer.length > 0) {
      liveMetricsStore.mergeRollingBuffer(activeDeviceId, rollingBuffer);
    }

    if (IS_MOCK_MODE) {
      liveMetricsStore.seedMockPrefill(activeDeviceId, reading);
    } else {
      void liveMetricsStore.prefillFromReadingsRaw(activeDeviceId, supabase);
      void liveMetricsStore.refreshEnergyBars(activeDeviceId, supabase);
    }

    const energyTimer = setInterval(() => {
      if (IS_MOCK_MODE) {
        liveMetricsStore.seedMockPrefill(activeDeviceId, reading);
      } else {
        void liveMetricsStore.refreshEnergyBars(activeDeviceId, supabase);
      }
    }, ENERGY_BAR_REFRESH_MS);

    return () => {
      clearInterval(energyTimer);
      liveMetricsStore.reset();
    };
    // Intentionally scoped to device lifecycle (not re-run on every 1Hz reading)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDeviceId, hasApprovedDevice]);

  // Append each live WebSocket reading into the shared bounded ring buffers (zero chart React re-renders)
  useEffect(() => {
    if (!reading || !activeDeviceId) return;
    const serverMs = serverTime ? new Date(serverTime).getTime() : undefined;
    liveMetricsStore.pushTelemetry(reading, Number.isFinite(serverMs) ? serverMs : Date.now());
  }, [reading, serverTime, activeDeviceId]);

  // -------------------------------------------------------------
  // LOADING STATE
  // -------------------------------------------------------------
  if (isDeviceLoading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 pb-8" role="status" aria-label="Loading outlet configuration">
        <Card className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="space-y-2">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex items-center gap-3">
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-8 w-32" />
          </div>
        </Card>
        <Card className="space-y-3 p-6 sm:p-8">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-14 w-52" />
          <Skeleton className="h-3 w-64" />
        </Card>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <Card className="space-y-4">
            <Skeleton className="h-6 w-36" />
            <div className="space-y-4">
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="grid gap-3 border-t border-border pt-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-8 w-32" />
                  </div>
                  <Skeleton className="h-[84px] w-full" />
                </div>
              ))}
            </div>
          </Card>
          <div className="grid gap-4">
            <Card className="space-y-4">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-24 w-full" />
            </Card>
            <Card className="space-y-4">
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-24 w-full" />
            </Card>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // EMPTY STATE 1: No Approved Device
  // -------------------------------------------------------------
  if (deviceError && !hasApprovedDevice) {
    return (
      <div className="mx-auto max-w-xl pt-2 pb-6 sm:py-10">
        <Card className="space-y-4 sm:p-8">
          <h1 className="font-display text-xl font-semibold">Could not load your outlets</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            VoltFlow could not reach the outlet service. Try loading your outlets again.
          </p>
          <Button variant="outline" onClick={() => refetchDevices()}>Retry</Button>
        </Card>
      </div>
    );
  }

  if (!hasApprovedDevice) {
    return (
      <>
        <div className="mx-auto max-w-xl pt-2 pb-6 sm:py-10">
          <Card className="flex flex-col items-center space-y-4 text-center sm:p-8">
            <Cpu aria-hidden="true" className="h-9 w-9 text-muted-foreground" />
            <div className="space-y-2">
              <h1 className="font-display text-xl font-semibold tracking-tight text-foreground">
                No approved outlet yet
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                You do not currently have an approved smart energy meter linked to your account.
                Join an outlet using its Device ID and Claim Code, or wait for an owner to approve your request.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button variant="primary" onClick={() => setShowJoinModal(true)}>
                <Cpu aria-hidden="true" className="h-4 w-4" />
                Join outlet
              </Button>
              <Button variant="outline" onClick={() => refetchDevices()}>
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
                Check for approval
              </Button>
            </div>
          </Card>
        </div>

        <JoinDeviceModal
          isOpen={showJoinModal}
          onClose={() => setShowJoinModal(false)}
          onSuccess={() => refetchDevices()}
        />
      </>
    );
  }

  // -------------------------------------------------------------
  // EMPTY STATE 2: Meter Offline (when no live readings are loaded)
  // -------------------------------------------------------------
  const isOffline = connectionStatus === 'DEVICE_OFFLINE' || !isDeviceOnline;
  if (hasApprovedDevice && isOffline && !reading) {
    const effectiveLastSeen = lastSeenAt || activeDevice?.lastSeenAt;
    const effectiveLastTelemetry = lastTelemetryAt || activeDevice?.lastTelemetryAt;
    return (
      <div className="mx-auto max-w-xl pt-2 pb-6 sm:py-10">
        <Card className="flex flex-col items-center space-y-4 text-center sm:p-8">
          <div className="space-y-2">
            <h1 className="font-display text-xl font-semibold tracking-tight text-foreground">
              Meter offline
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Meter <strong className="text-foreground">{activeDevice?.customName || activeDeviceId}</strong> (<span className="font-mono text-xs">{activeDeviceId}</span>) is not sending a heartbeat or readings.{' '}
              Check mains power and Wi-Fi connectivity at the wall outlet.
            </p>
          </div>
          <div className="w-full space-y-1 rounded-control border border-border bg-surface-hover/50 px-4 py-3 text-xs text-muted-foreground">
            {effectiveLastSeen ? (
              <p>Last seen at <strong className="text-foreground tabular-nums">{new Date(effectiveLastSeen).toLocaleString()}</strong></p>
            ) : (
              <p>No recent presence recorded.</p>
            )}
            {effectiveLastTelemetry && (
              <p>Last reading at <strong className="text-foreground tabular-nums">{new Date(effectiveLastTelemetry).toLocaleString()}</strong></p>
            )}
          </div>
          <Button variant="outline" onClick={() => refetchDevices()}>
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
            Refresh status
          </Button>
        </Card>
      </div>
    );
  }

  // -------------------------------------------------------------
  // EMPTY STATE 3: Connection Lost / Reconnecting
  // -------------------------------------------------------------
  if (hasApprovedDevice && (connectionStatus === 'DISCONNECTED' || connectionStatus === 'RECONNECTING') && !reading) {
    return (
      <div className="mx-auto max-w-xl pt-2 pb-6 sm:py-10">
        <Card className="flex flex-col items-center space-y-4 text-center sm:p-8">
          <Radio aria-hidden="true" className="h-9 w-9 text-warning-foreground" />
          <StatusChip tone="warning">
            {connectionStatus === 'RECONNECTING' ? 'Reconnecting' : 'Disconnected'}
          </StatusChip>
          <div className="space-y-2">
            <h1 className="font-display text-xl font-semibold tracking-tight text-foreground">
              {connectionStatus === 'RECONNECTING' ? 'Reconnecting' : 'Connection lost'}
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Live telemetry stream disconnected. The dashboard will automatically reconnect with exponential backoff once the gateway is reachable.
            </p>
          </div>
          <Button variant="outline" onClick={() => refetchDevices()}>
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
            Retry Connection
          </Button>
        </Card>
      </div>
    );
  }

  // -------------------------------------------------------------
  // EMPTY STATE 4: Meter Online, No Readings Yet
  // -------------------------------------------------------------
  if (!reading) {
    const effectiveLastSeen = lastSeenAt || activeDevice?.lastSeenAt;
    const effectiveLastTelemetry = lastTelemetryAt || activeDevice?.lastTelemetryAt;
    const isConnecting = connectionStatus === 'CONNECTING';
    return (
      <div className="mx-auto max-w-xl pt-2 pb-6 sm:py-10">
        <Card className="flex flex-col items-center space-y-4 text-center sm:p-8">
          <Activity aria-hidden="true" className="h-9 w-9 text-accent-foreground" />
          <div className="space-y-2">
            <h1 className="font-display text-xl font-semibold tracking-tight text-foreground">
              {isConnecting ? 'Connecting' : 'Meter online, no readings'}
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {isConnecting
                ? <>Connecting to the live stream for outlet <strong className="text-foreground">{activeDevice?.customName || activeDeviceId}</strong>.</>
                : <>Outlet <strong className="text-foreground">{activeDevice?.customName || activeDeviceId}</strong> is online, but no electrical readings have arrived yet.</>}
            </p>
          </div>
          {(effectiveLastSeen || effectiveLastTelemetry) && (
            <div className="w-full space-y-1 rounded-control border border-border bg-surface-hover/50 px-4 py-3 text-xs text-muted-foreground">
              {effectiveLastSeen && (
                <p>Last seen at <strong className="text-foreground tabular-nums">{new Date(effectiveLastSeen).toLocaleString()}</strong></p>
              )}
              {effectiveLastTelemetry && (
                <p>Last reading at <strong className="text-foreground tabular-nums">{new Date(effectiveLastTelemetry).toLocaleString()}</strong></p>
              )}
            </div>
          )}
          <StatusChip tone={isConnecting ? 'neutral' : 'success'}>
            {isConnecting ? 'Connecting to gateway' : 'Meter online, awaiting readings'}
          </StatusChip>
        </Card>
      </div>
    );
  }

  // -------------------------------------------------------------
  // REAL DATA PRESENTATION
  // -------------------------------------------------------------
  const reportedRelay = relayState || reading.relayState || activeDevice?.relayState;
  const isRelayOn = reportedRelay === 'ON';

  const chartVisualState: ChartVisualState = isOffline
    ? 'offline'
    : isStale
    ? 'stale'
    : 'live';

  const lastUpdateSource = serverTime || lastTelemetryAt || reading.timestamp;
  const lastUpdateTimeText = lastUpdateSource
    ? new Date(lastUpdateSource).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : null;

  // Keep chart props referentially stable while Live so React.memo(LiveMetricChart)
  // performs zero React re-renders per 1 Hz telemetry sample.
  const chartLastUpdateText = chartVisualState === 'live' ? null : lastUpdateTimeText;

  // 9 Core Measurements (strictly from real reading)
  const vRms = reading.vRms;
  const iRms = reading.iRms;
  const freq = reading.frequencyHz;
  const pActive = reading.activePowerW;
  const qReactive = Math.abs(reading.reactivePowerVar);
  const sApparent = reading.apparentPowerVa;
  const pf = Math.abs(reading.powerFactor);
  const eActive = reading.activeEnergyKwh;
  const eReactive = reading.reactiveEnergyKvarh;

  // Strict Statutory Grid Thresholds:
  const isVoltageCritical = vRms < 207.0 || vRms > 253.0;
  const isFreqCritical = freq < 49.50 || freq > 50.50;
  const isPowerCritical = pActive >= 4000.0;
  const isPowerWarning = !isPowerCritical && pActive >= 3600.0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-8">
      {/* Newly Approved Outlet Notification */}
      {pendingNotice && (
        <Banner tone="success" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Check className="h-5 w-5 shrink-0" />
            <span className="font-medium">{pendingNotice}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={clearPendingNotice}
            className="shrink-0"
          >
            Dismiss
          </Button>
        </Banner>
      )}

      {/* Access Revoked Warning Banner */}
      {accessRevokedDeviceId && accessRevokedDeviceId.toLowerCase() === activeDeviceId.toLowerCase() && (
        <Banner tone="danger" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <div>
              <p className="font-medium text-danger-foreground">Access revoked</p>
              <p className="text-sm text-foreground">
                Your membership for outlet {activeDeviceId} was removed or rejected by the owner.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={clearAccessRevoked}
            className="text-xs font-mono"
          >
            Dismiss
          </Button>
        </Banner>
      )}

      {/* Active Grid Alerts Strip */}
      {activeAlerts.length > 0 && (
        <div
          role="region"
          aria-label="Active Grid Excursion Alerts"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2"
        >
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
              <span className={activeAlerts[0].severity === 'critical' ? 'text-danger' : 'text-warning'}>
                {activeAlerts[0].severity === 'critical' ? 'Critical' : 'Warning'}
              </span>
              {getAlertTitle(activeAlerts[0].kind)}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              Peak {formatAlertPeakValue(activeAlerts[0].kind, activeAlerts[0].peakValue)}
              <span className="ml-2">{formatAlertDuration(activeAlerts[0].startedAt, activeAlerts[0].endedAt)}</span>
              {activeAlerts.length > 1 && <> (+{activeAlerts.length - 1} more)</>}
            </p>
            <p className="sr-only">{activeAlerts[0].message}</p>
          </div>
          <Link to="/alerts" className="inline-flex min-h-touch items-center text-sm underline">View alert</Link>
        </div>
      )}

      {/* 1. Hero Device Information Panel */}
      <section className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4">
          <OutletIcon className="h-8 w-8 shrink-0 text-muted-foreground" />
          <div className="space-y-1">
            <h1 className="font-display text-headline-lg-mobile font-medium tracking-tight text-foreground sm:text-headline-lg">
              {activeDevice?.customName || `Outlet ${activeDeviceId}`}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {activeDevice?.locationTag}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="vf-inset flex items-center gap-1.5 rounded-control border border-border-control bg-surface px-3 py-2 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5 text-primary" />
            <span>
              Updated{' '}
              {serverTime ? (
                <strong className="font-semibold text-foreground tabular-nums">
                  {new Date(serverTime).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </strong>
              ) : (
                <strong className="font-semibold text-foreground tabular-nums">{lastUpdatedSecondsAgo}s ago</strong>
              )}
            </span>
          </div>

          <StatusChip
            tone={isRelayOn ? 'success' : 'neutral'}
            title="Physical 16A Outlet Switch Status (Read-only)"
          >
            <Power aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Switch: {isRelayOn ? 'On' : reportedRelay === 'OFF' ? 'Off' : 'No data'}</span>
          </StatusChip>
        </div>
      </section>

      {/* Offline Banner when meter drops while charts are visible (charts freeze cleanly) */}
      {isOffline && (
        <Banner tone="danger" role="alert" className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-danger-foreground">Meter offline</p>
            <p className="text-xs text-foreground">
              Charts are frozen at the last recorded sample{lastUpdateTimeText ? ` (${lastUpdateTimeText})` : ''}. Check mains power and Wi-Fi at the outlet.
            </p>
          </div>
          <StatusChip tone="danger">Offline</StatusChip>
        </Banner>
      )}

      {/* Stale Data Warning Banner (Meter online, no recent readings) */}
      {!isOffline && isStale && (
        <Banner tone="warning" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Activity aria-hidden="true" className="h-5 w-5 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold">Meter online, no readings</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                Last update {lastUpdateTimeText || `${lastUpdatedSecondsAgo}s ago`}. Showing the last reported values.
              </p>
            </div>
          </div>
          <StatusChip tone="warning">Stale</StatusChip>
        </Banner>
      )}

      {/* Grid Voltage Excursion Alert */}
      {isVoltageCritical && (
        <Banner tone="danger" role="alert" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertOctagon aria-hidden="true" className="h-5 w-5 flex-shrink-0 text-danger-foreground" />
            <div>
              <p className="text-sm font-semibold text-danger-foreground">Grid Voltage Safety Excursion (&lt;207 V or &gt;253 V)</p>
              <p className="text-xs text-foreground">
                Active RMS voltage is <strong className="tabular-nums">{vRms.toFixed(2)} V</strong>. Standard CEB nominal range is 216.2–243.8 V. Voltage is outside the excursion limits.
              </p>
            </div>
          </div>
          <StatusChip tone="danger">Critical</StatusChip>
        </Banner>
      )}

      {/* 2. Power Hero (with live scrolling chart) + Outlet Switch */}
      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <section
          aria-label="Power now"
          className={cn(
            'vf-power-hero rounded-panel border bg-surface text-foreground',
            isPowerCritical ? 'border-danger' : 'border-border'
          )}
        >
          <div className="grid h-full grid-cols-1 gap-4 sm:grid-cols-[minmax(12.5rem,15.5rem)_minmax(0,1fr)] sm:items-center">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span aria-hidden="true" className="font-mono text-sm font-bold">P</span>
                <span>Power now</span>
              </div>
              <div className="vf-reading-value mt-2 flex min-h-12 items-baseline gap-x-2">
                <span className="tabular-nums">{formatActivePower(pActive).replace(' W', '')}</span>
                <span className="text-sm font-normal text-muted-foreground">W</span>
              </div>
              <div
                className={cn(
                  'mt-2 space-y-0.5 text-xs leading-5 tabular-nums',
                  isPowerCritical ? 'text-danger-foreground' : 'text-muted-foreground'
                )}
              >
                <div className="min-h-[1.25rem] truncate">
                  {trends.activePowerW.delta !== 0 ? (
                    <span className="inline-flex items-center gap-0.5">
                      {trends.activePowerW.direction === 'UP' && <ArrowUp aria-hidden="true" className="h-3 w-3" />}
                      {trends.activePowerW.direction === 'DOWN' && <ArrowDown aria-hidden="true" className="h-3 w-3" />}
                      {`${trends.activePowerW.delta > 0 ? '+' : ''}${trends.activePowerW.delta.toFixed(1)} W vs previous`}
                    </span>
                  ) : (
                    <span>Steady load</span>
                  )}
                </div>
                <div className="truncate">
                  {isPowerCritical
                    ? 'Critical · at or above 4,000 W'
                    : isPowerWarning
                    ? 'Warning · at or above 3,600 W'
                    : 'Warning at 3,600 W · trip at 4,000 W'}
                </div>
              </div>
            </div>

            <LiveMetricChart
              metricKey="activePowerW"
              visualState={chartVisualState}
              lastUpdateTimeText={chartLastUpdateText}
              height={116}
              onOpenDetail={setDetailMetric}
            />
          </div>
        </section>

        <RelayControlCard />
      </div>

      {/* 3. Meter Readings (6 live scrolling rows + window selector) & Lifetime Energy (2 bar charts) */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className="rounded-panel border border-border bg-surface p-4 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-headline-md">Meter readings</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Live telemetry · Click any graph to inspect
              </p>
            </div>
            <SegmentedControl
              label="Live chart window"
              value={String(storeSnapshot.windowMinutes)}
              onChange={(val) => liveMetricsStore.setWindowMinutes(Number(val) as TimeWindowMinutes)}
              options={TIME_WINDOWS.map((m) => ({ value: String(m), label: `${m} min` }))}
            />
          </div>

          {storeSnapshot.prefillStatus === 'error' && storeSnapshot.prefillError && (
            <p role="status" className="mb-3 rounded-control border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
              {storeSnapshot.prefillError}
            </p>
          )}

          <div className="divide-y divide-border border-t border-border">
            <LiveReadingRow
              metricKey="vRms"
              title="RMS voltage"
              symbol="V"
              value={formatVoltage(vRms).replace(' V', '')}
              unit="V"
              subValue="Nominal: 216.2 – 243.8 V"
              isAbnormal={isVoltageCritical}
              trend={trends.vRms.direction}
              deltaText={trends.vRms.delta !== 0 ? `${trends.vRms.delta > 0 ? '+' : ''}${trends.vRms.delta.toFixed(2)} V` : undefined}
              icon={<Zap className="h-4 w-4 text-foreground" />}
              visualState={chartVisualState}
              lastUpdateTimeText={chartLastUpdateText}
              onOpenDetail={setDetailMetric}
            />

            <LiveReadingRow
              metricKey="iRms"
              title="RMS current"
              symbol="A"
              value={formatCurrent(iRms).replace(' A', '')}
              unit="A"
              subValue="Max continuous: 16.0 A"
              isAbnormal={iRms >= 16.0}
              trend={trends.iRms.direction}
              deltaText={trends.iRms.delta !== 0 ? `${trends.iRms.delta > 0 ? '+' : ''}${trends.iRms.delta.toFixed(3)} A` : undefined}
              icon={<span className="font-mono text-sm font-bold">A</span>}
              visualState={chartVisualState}
              lastUpdateTimeText={chartLastUpdateText}
              onOpenDetail={setDetailMetric}
            />

            <LiveReadingRow
              metricKey="frequencyHz"
              title="Grid frequency"
              symbol="f"
              value={formatFrequency(freq).replace(' Hz', '')}
              unit="Hz"
              subValue="Nominal CEB: 49.50 – 50.50 Hz"
              isAbnormal={isFreqCritical}
              trend={trends.frequencyHz.direction}
              deltaText={trends.frequencyHz.delta !== 0 ? `${trends.frequencyHz.delta > 0 ? '+' : ''}${trends.frequencyHz.delta.toFixed(2)} Hz` : undefined}
              icon={<Activity className="h-4 w-4" />}
              visualState={chartVisualState}
              lastUpdateTimeText={chartLastUpdateText}
              onOpenDetail={setDetailMetric}
            />

            <LiveReadingRow
              metricKey="powerFactor"
              title="Power factor"
              symbol="PF"
              value={formatPowerFactor(pf)}
              subValue="Unsigned cos φ"
              trend={trends.powerFactor.direction}
              deltaText={trends.powerFactor.delta !== 0 ? `${trends.powerFactor.delta > 0 ? '+' : ''}${trends.powerFactor.delta.toFixed(3)}` : undefined}
              visualState={chartVisualState}
              lastUpdateTimeText={chartLastUpdateText}
              onOpenDetail={setDetailMetric}
            />
          </div>

          <div className="mt-4 border-t border-border pt-4">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Power vector</p>
            <div className="divide-y divide-border">
              <LiveReadingRow
                metricKey="apparentPowerVa"
                title="Apparent power"
                symbol="S"
                value={formatApparentPower(sApparent).replace(' VA', '')}
                unit="VA"
                subValue="Vector magnitude √(P² + Q²)"
                trend={trends.apparentPowerVa.direction}
                deltaText={trends.apparentPowerVa.delta !== 0 ? `${trends.apparentPowerVa.delta > 0 ? '+' : ''}${trends.apparentPowerVa.delta.toFixed(1)} VA` : undefined}
                icon={<span className="font-mono text-sm font-bold">S</span>}
                visualState={chartVisualState}
                lastUpdateTimeText={chartLastUpdateText}
                onOpenDetail={setDetailMetric}
              />

              <LiveReadingRow
                metricKey="reactivePowerVar"
                title="Reactive power magnitude"
                symbol="|Q|"
                value={formatReactivePower(qReactive).replace(' var', '')}
                unit="var"
                subValue="Unsigned magnitude |Q|"
                trend={trends.reactivePowerVar.direction}
                deltaText={trends.reactivePowerVar.delta !== 0 ? `${trends.reactivePowerVar.delta > 0 ? '+' : ''}${trends.reactivePowerVar.delta.toFixed(1)} var` : undefined}
                icon={<span className="font-mono text-sm font-bold">|Q|</span>}
                visualState={chartVisualState}
                lastUpdateTimeText={chartLastUpdateText}
                onOpenDetail={setDetailMetric}
              />
            </div>
          </div>
        </section>

        <aside className="grid gap-4">
          <EnergyConsumptionCard
            eActive={eActive}
            eReactive={eReactive}
            visualState={chartVisualState}
            lastUpdateTimeText={chartLastUpdateText}
            onOpenMetricDetail={setDetailMetric}
          />
        </aside>
      </div>

      {/* Electrical relationships and grid checks */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PowerTriangle
          pActive={pActive}
          qReactive={qReactive}
          sApparent={sApparent}
          powerFactor={pf}
          className="h-full"
        />
        <GridEfficiencyCard
          vRms={vRms}
          freq={freq}
          powerFactor={pf}
          className="h-full"
        />
      </section>

      {/* Switch Actuation & Audit Section */}
      <section aria-label="Switch activity">
        <RelayActivityPanel deviceId={activeDeviceId} />
      </section>

      {/* Enlarged Metric Chart Modal */}
      <LiveMetricDetailModal
        metricKey={detailMetric}
        onClose={() => setDetailMetric(null)}
        visualState={chartVisualState}
        lastUpdateTimeText={lastUpdateTimeText}
      />
    </div>
  );
}
