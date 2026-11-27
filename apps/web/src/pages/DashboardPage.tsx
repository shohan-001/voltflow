import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDevice } from '../context/DeviceContext';
import { useAlerts } from '../context/AlertContext';
import { useWebSocketStream } from '../hooks/useWebSocketStream';
import { getAlertTitle, formatAlertPeakValue, formatAlertDuration } from '../lib/alertUtils';
import { MetricCard } from '../components/ui/MetricCard';
import { BrandSchematic } from '../components/ui/BrandSchematic';
import { OutletIcon } from '../components/ui/OutletIcon';
import { PowerTriangle } from '../components/monitoring/PowerTriangle';
import { EnergyConsumptionCard } from '../components/monitoring/EnergyConsumptionCard';
import { GridEfficiencyCard } from '../components/monitoring/GridEfficiencyCard';
import { RelayControlCard } from '../components/monitoring/RelayControlCard';
import { RelayActivityPanel } from '../components/monitoring/RelayActivityPanel';
import { JoinDeviceModal } from '../components/devices/JoinDeviceModal';
import {
  formatActiveEnergy,
  formatActivePower,
  formatApparentPower,
  formatCurrent,
  formatFrequency,
  formatPowerFactor,
  formatReactiveEnergy,
  formatReactivePower,
  formatVoltage,
} from '@smartmeter/shared';
import {
  Activity,
  AlertOctagon,
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  MapPin,
  Power,
  Radio,
  RefreshCw,
  ShieldAlert,
  Signal,
  WifiOff,
  Zap,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Banner } from '../components/ui/Banner';
import { Card } from '../components/ui/Card';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusChip } from '../components/ui/StatusChip';

export function DashboardPage() {
  const {
    activeDevice,
    activeDeviceId,
    hasApprovedDevice,
    isLoading: isDeviceLoading,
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
    lastUpdatedSecondsAgo,
    isStale,
    trends,
    accessRevokedDeviceId,
    clearAccessRevoked,
  } = useWebSocketStream(activeDeviceId);

  const [showJoinModal, setShowJoinModal] = useState(false);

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
            <div className="grid gap-4 sm:grid-cols-2">
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="space-y-2 border-t border-border pt-4">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-8 w-32" />
                </div>
              ))}
            </div>
          </Card>
          <div className="grid gap-4">
            <Card className="space-y-4">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-12 w-full" />
            </Card>
            <Card className="space-y-4">
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-12 w-full" />
            </Card>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // EMPTY STATE 1: No Approved Device
  // -------------------------------------------------------------
  if (!hasApprovedDevice) {
    return (
      <>
        <div className="mx-auto max-w-xl py-10">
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
                Join Smart Outlet
              </Button>
              <Button variant="outline" onClick={() => refetchDevices()}>
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
                Check for Approvals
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
  // EMPTY STATE 2: Meter Offline (no heartbeat and no telemetry)
  // -------------------------------------------------------------
  if (hasApprovedDevice && (connectionStatus === 'DEVICE_OFFLINE' || !isDeviceOnline)) {
    const effectiveLastSeen = lastSeenAt || activeDevice?.lastSeenAt;
    const effectiveLastTelemetry = lastTelemetryAt || activeDevice?.lastTelemetryAt;
    return (
      <div className="mx-auto max-w-xl py-10">
        <Card className="flex flex-col items-center space-y-4 text-center sm:p-8">
          <WifiOff aria-hidden="true" className="h-9 w-9 text-danger-foreground" />
          <StatusChip tone="danger">Offline</StatusChip>
          <div className="space-y-2">
            <h1 className="font-display text-xl font-semibold tracking-tight text-foreground">
              Meter offline
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Meter <strong className="text-foreground">{activeDevice?.customName || activeDeviceId}</strong> (<span className="font-mono text-xs">{activeDeviceId}</span>) is not sending a heartbeat or readings.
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
            Refresh Device Status
          </Button>
        </Card>
      </div>
    );
  }

  // -------------------------------------------------------------
  // EMPTY STATE 3: Connection Lost / Reconnecting
  // -------------------------------------------------------------
  if (hasApprovedDevice && (connectionStatus === 'DISCONNECTED' || connectionStatus === 'RECONNECTING')) {
    return (
      <div className="mx-auto max-w-xl py-10">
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
      <div className="mx-auto max-w-xl py-10">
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
  const reportedRelay = relayState || reading?.relayState || activeDevice?.relayState;
  const isRelayOn = reportedRelay === 'ON';

  // 9 Core Measurements (strictly from real reading)
  const vRms = reading!.vRms;
  const iRms = reading!.iRms;
  const freq = reading!.frequencyHz;
  const pActive = reading!.activePowerW;
  const qReactive = Math.abs(reading!.reactivePowerVar);
  const sApparent = reading!.apparentPowerVa;
  const pf = Math.abs(reading!.powerFactor);
  const eActive = reading!.activeEnergyKwh;
  const eReactive = reading!.reactiveEnergyKvarh;

  // Strict Statutory Grid Thresholds:
  // 1. Voltage: Normal 216.2–243.8V, Amber outside (207.0–216.2 or 243.8–253.0), Red <207V or >253V
  const isVoltageCritical = vRms < 207.0 || vRms > 253.0;
  const isVoltageWarning = !isVoltageCritical && (vRms < 216.2 || vRms > 243.8);
  const voltageStatusVariant = isVoltageCritical ? 'crimson' : isVoltageWarning ? 'amber' : 'primary';

  // 2. Frequency: Normal 49.50–50.50Hz, Red outside
  const isFreqCritical = freq < 49.50 || freq > 50.50;
  const freqStatusVariant = isFreqCritical ? 'crimson' : 'default';

  // 3. Active Power: Warning (Amber) >= 3600W, Critical (Red) >= 4000W
  const isPowerCritical = pActive >= 4000.0;
  const isPowerWarning = !isPowerCritical && pActive >= 3600.0;
  const powerStatusVariant = isPowerCritical ? 'crimson' : isPowerWarning ? 'amber' : 'default';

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
          className="vf-panel flex flex-col justify-between gap-4 rounded-panel border border-danger bg-surface p-4 md:flex-row md:items-center"
        >
          <div className="flex items-start md:items-center gap-3">
            <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-danger-foreground md:mt-0" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-danger-foreground">
                  {activeAlerts.length === 1 ? '1 Active Excursion Alert' : `${activeAlerts.length} Active Excursion Alerts`}
                </span>
                <span className="text-muted-foreground text-[11px]">|</span>
                <span className="text-xs text-foreground font-sans font-medium">
                  {getAlertTitle(activeAlerts[0].kind)}: {activeAlerts[0].message}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-muted-foreground">
                <span>Peak: <strong className="text-foreground tabular-nums">{formatAlertPeakValue(activeAlerts[0].kind, activeAlerts[0].peakValue)}</strong></span>
                <span>•</span>
                <span className="tabular-nums">{formatAlertDuration(activeAlerts[0].startedAt, activeAlerts[0].endedAt)}</span>
                {activeAlerts.length > 1 && (
                  <span className="px-1.5 py-0.5 rounded bg-surface-elevated text-foreground text-[10px] font-bold">
                    +{activeAlerts.length - 1} more
                  </span>
                )}
              </div>
            </div>
          </div>

          <Link
            to="/alerts"
            className="inline-flex min-h-touch shrink-0 items-center justify-center gap-1.5 rounded-md border border-danger px-3 py-2 text-sm font-medium text-danger-foreground transition-colors hover:bg-surface-hover"
          >
            <span>View in Alert Monitor</span>
            <span>→</span>
          </Link>
        </div>
      )}

      {/* 1. Hero Device Information Panel */}
      <Card className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
        {/* Left: Socket Icon, Device Name, Subtitle */}
        <div className="flex items-center gap-4">
          <OutletIcon className="h-8 w-8 shrink-0 text-muted-foreground" />

          <div className="space-y-1">
            <h1 className="font-display text-headline-lg-mobile font-medium tracking-tight text-foreground sm:text-headline-lg">
              {activeDevice?.customName || `Outlet ${activeDeviceId}`}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <StatusChip tone="success">Device online</StatusChip>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                Location: {activeDevice?.locationTag || 'Wall Socket'} · Grid 230V / 50Hz
              </span>
            </div>
          </div>
        </div>

        {/* Right: Connected pill, Updated ticker, Read-only Relay badge */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Connected Badge */}
          <StatusChip tone="success"><Signal className="h-3.5 w-3.5" />Connected</StatusChip>

          {/* Last Updated Ticker (using server timestamp) */}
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

          {/* Read-only Physical Switch Badge */}
          <StatusChip
            tone={isRelayOn ? 'success' : 'neutral'}
            title="Physical 16A Outlet Switch Status (Read-only)"
          >
            <Power aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Switch: {isRelayOn ? 'On' : reportedRelay === 'OFF' ? 'Off' : 'No data'}</span>
          </StatusChip>
        </div>
      </Card>

      {/* Stale Data Warning Banner (Meter online, no recent readings) */}
      {isStale && (
        <Banner tone="warning" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Activity aria-hidden="true" className="h-5 w-5 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold">Meter online, no readings</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                The meter is online, but no reading has arrived for {lastUpdatedSecondsAgo} seconds. Showing the last reported values.
              </p>
            </div>
          </div>
          <StatusChip tone="warning">No recent readings</StatusChip>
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

      <section aria-label="Power now" className="relative">
        <MetricCard
          className="vf-power-hero"
          title="Power now"
          symbol="P"
          value={formatActivePower(pActive).replace(' W', '')}
          unit="W"
          subValue={isPowerCritical ? "Critical · at or above 4,000 W" : isPowerWarning ? "Warning · at or above 3,600 W" : "Warning at 3,600 W · trip at 4,000 W"}
          isAbnormal={isPowerCritical}
          statusVariant={powerStatusVariant}
          trend={trends.activePowerW.direction}
          deltaText={trends.activePowerW.delta !== 0 ? `${trends.activePowerW.delta > 0 ? '+' : ''}${trends.activePowerW.delta.toFixed(1)} W` : undefined}
          icon={<span className="font-mono text-sm font-bold">P</span>}
        />
        <div className="pointer-events-none absolute inset-y-4 right-8 hidden w-1/4 sm:block"><BrandSchematic /></div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className="vf-readings rounded-panel border border-border bg-surface p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-headline-md">Meter readings</h2>
            <span className="text-xs text-muted-foreground">Instantaneous grid</span>
          </div>
          <div className="grid gap-x-6 sm:grid-cols-2">
            {/* RMS voltage */}
            <MetricCard
              title="RMS voltage"
              symbol="V"
              value={formatVoltage(vRms).replace(' V', '')}
              unit="V"
              subValue="Nominal: 216.2 – 243.8 V"
              isAbnormal={isVoltageCritical}
              statusVariant={voltageStatusVariant}
              trend={trends.vRms.direction}
              deltaText={trends.vRms.delta !== 0 ? `${trends.vRms.delta > 0 ? '+' : ''}${trends.vRms.delta.toFixed(2)} V` : undefined}
              icon={<Zap className="h-4 w-4 text-foreground" />}
            />

            {/* 2. RMS Current */}
            <MetricCard
              title="RMS current"
              symbol="A"
              value={formatCurrent(iRms).replace(' A', '')}
              unit="A"
              subValue="Max Continuous: 16.0 A"
              isAbnormal={iRms >= 16.0}
              trend={trends.iRms.direction}
              deltaText={trends.iRms.delta !== 0 ? `${trends.iRms.delta > 0 ? '+' : ''}${trends.iRms.delta.toFixed(3)} A` : undefined}
              icon={<span className="font-mono text-sm font-bold">A</span>}
            />

            {/* 3. Grid Frequency */}
            <MetricCard
              title="Grid frequency"
              symbol="f"
              value={formatFrequency(freq).replace(' Hz', '')}
              unit="Hz"
              subValue="Nominal CEB: 49.50 – 50.50 Hz"
              isAbnormal={isFreqCritical}
              statusVariant={freqStatusVariant}
              trend={trends.frequencyHz.direction}
              deltaText={trends.frequencyHz.delta !== 0 ? `${trends.frequencyHz.delta > 0 ? '+' : ''}${trends.frequencyHz.delta.toFixed(2)} Hz` : undefined}
              icon={<Activity className="h-4 w-4" />}
            />

            {/* 4. Power factor */}
            <MetricCard title="Power factor" symbol="PF" value={formatPowerFactor(pf)} />
          </div>

          <div className="mt-4 border-t border-border pt-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Power vector</p>
            <div className="grid gap-x-6 sm:grid-cols-2">
              {/* 5. Apparent Power */}
              <MetricCard
                title="Apparent power"
                symbol="S"
                value={formatApparentPower(sApparent).replace(' VA', '')}
                unit="VA"
                subValue="Vector Magnitude √(P² + Q²)"
                trend={trends.apparentPowerVa.direction}
                deltaText={trends.apparentPowerVa.delta !== 0 ? `${trends.apparentPowerVa.delta > 0 ? '+' : ''}${trends.apparentPowerVa.delta.toFixed(1)} VA` : undefined}
                icon={<span className="font-mono text-sm font-bold">S</span>}
              />

              {/* 6. Reactive Power Magnitude (|Q|) */}
              <MetricCard
                title="Reactive power magnitude"
                symbol="|Q|"
                value={formatReactivePower(qReactive).replace(' var', '')}
                unit="var"
                subValue="Unsigned Magnitude |Q|"
                trend={trends.reactivePowerVar.direction}
                deltaText={trends.reactivePowerVar.delta !== 0 ? `${trends.reactivePowerVar.delta > 0 ? '+' : ''}${trends.reactivePowerVar.delta.toFixed(1)} var` : undefined}
                icon={<span className="font-mono text-sm font-bold">|Q|</span>}
              />
            </div>
          </div>
        </section>

          <aside className="grid gap-4">
          <RelayControlCard />
          <EnergyConsumptionCard eActive={eActive} eReactive={eReactive} />
        </aside>
      </div>

      {/* Electrical relationships and grid checks */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card 1: Power Triangle */}
        <PowerTriangle
          pActive={pActive}
          qReactive={qReactive}
          sApparent={sApparent}
          powerFactor={pf}
          className="h-full"
        />

        {/* Card 3: Grid Efficiency */}
        <GridEfficiencyCard
          vRms={vRms}
          freq={freq}
          powerFactor={pf}
          className="h-full"
        />
      </section>

      {/* 4. Switch Actuation & Audit Section */}
      <section aria-label="Switch activity">
        <RelayActivityPanel deviceId={activeDeviceId} />
      </section>
    </div>
  );
}
