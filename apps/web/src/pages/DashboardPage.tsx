import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDevice } from '../context/DeviceContext';
import { useAlerts } from '../context/AlertContext';
import { useWebSocketStream } from '../hooks/useWebSocketStream';
import { getAlertTitle, formatAlertPeakValue, formatAlertDuration } from '../lib/alertUtils';
import { MetricCard } from '../components/ui/MetricCard';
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
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6 space-y-4 max-w-lg mx-auto">
        <RefreshCw className="h-8 w-8 text-primary animate-spin" />
        <p className="text-xs text-muted-foreground font-mono">Loading outlet configuration...</p>
      </div>
    );
  }

  // -------------------------------------------------------------
  // EMPTY STATE 1: No Approved Device
  // -------------------------------------------------------------
  if (!hasApprovedDevice) {
    return (
      <>
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6 space-y-4 max-w-lg mx-auto">
          <div className="h-16 w-16 rounded-2xl bg-surface-elevated border border-border flex items-center justify-center text-primary shadow-glow">
            <Cpu className="h-8 w-8 text-primary" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-foreground font-sans tracking-tight">
              No approved outlet yet
            </h2>
            <p className="text-xs text-muted-foreground font-mono leading-relaxed">
              You do not currently have an approved smart energy meter linked to your account.
              Join an outlet using its Device ID and Claim Code, or wait for an owner to approve your request.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <Button
              variant="primary"
              onClick={() => setShowJoinModal(true)}
              className="font-mono text-xs gap-2 py-2"
            >
              <Cpu className="h-3.5 w-3.5" />
              Join Smart Outlet
            </Button>
            <Button
              variant="outline"
              onClick={() => refetchDevices()}
              className="font-mono text-xs gap-2 py-2"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Check for Approvals
            </Button>
          </div>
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
  // EMPTY STATE 2: Device Offline
  // -------------------------------------------------------------
  if (hasApprovedDevice && (connectionStatus === 'DEVICE_OFFLINE' || !isDeviceOnline)) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6 space-y-4 max-w-lg mx-auto">
        <div className="h-16 w-16 rounded-2xl bg-crimson-alert/15 border border-crimson-alert/30 flex items-center justify-center text-crimson-alert shadow-[0_0_15px_rgba(255,23,68,0.25)]">
          <WifiOff className="h-8 w-8 text-crimson-alert" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-foreground font-sans tracking-tight">
            Smart Outlet Offline
          </h2>
          <p className="text-xs text-muted-foreground font-mono leading-relaxed">
            Meter <strong className="text-foreground">{activeDevice?.customName || activeDeviceId}</strong> ({activeDeviceId}) is currently offline or unreachable.
            Please ensure the wall outlet has mains power and the ESP32 Wi-Fi module is connected.
          </p>
        </div>
        <div className="p-3.5 rounded-xl bg-surface-elevated/60 border border-border text-xs font-mono text-muted-foreground w-full">
          {activeDevice?.lastSeenAt ? (
            <span>Last seen at <strong className="text-foreground tabular-nums">{new Date(activeDevice.lastSeenAt).toLocaleString()}</strong></span>
          ) : (
            <span>No telemetry recorded recently.</span>
          )}
        </div>
        <Button
          variant="outline"
          onClick={() => refetchDevices()}
          className="font-mono text-xs gap-2 py-2"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Device Status
        </Button>
      </div>
    );
  }

  // -------------------------------------------------------------
  // EMPTY STATE 3: Connection Lost / Reconnecting
  // -------------------------------------------------------------
  if (hasApprovedDevice && (connectionStatus === 'DISCONNECTED' || connectionStatus === 'RECONNECTING')) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6 space-y-4 max-w-lg mx-auto">
        <div className="h-16 w-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shadow-[0_0_15px_rgba(255,179,0,0.25)]">
          <Radio className="h-8 w-8 text-amber-500 animate-pulse" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-foreground font-sans tracking-tight">
            {connectionStatus === 'RECONNECTING' ? 'Reconnecting to Gateway...' : 'Connection Lost'}
          </h2>
          <p className="text-xs text-muted-foreground font-mono leading-relaxed">
            Live telemetry stream disconnected. The dashboard will automatically reconnect with exponential backoff once the gateway is reachable.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => refetchDevices()}
          className="font-mono text-xs gap-2 py-2"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry Connection
        </Button>
      </div>
    );
  }

  // -------------------------------------------------------------
  // EMPTY STATE 4: Waiting for First Data
  // -------------------------------------------------------------
  if (!reading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6 space-y-4 max-w-lg mx-auto">
        <div className="h-16 w-16 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary shadow-[0_0_15px_rgba(255,102,0,0.25)]">
          <Activity className="h-8 w-8 text-primary animate-pulse" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-foreground font-sans tracking-tight">
            Waiting for Telemetry...
          </h2>
          <p className="text-xs text-muted-foreground font-mono leading-relaxed">
            Connected to real-time gateway and subscribed to outlet <strong className="text-foreground">{activeDevice?.customName || activeDeviceId}</strong>.
            Awaiting first 1 Hz measurement frame.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-emerald-neon animate-pulse" />
          <span>WebSocket Connected · Status: {connectionStatus}</span>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // REAL DATA PRESENTATION
  // -------------------------------------------------------------
  const isRelayOn = (relayState || reading?.relayState || activeDevice?.relayState) === 'ON';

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
    <div className="space-y-6 max-w-7xl mx-auto pb-8">
      {/* Newly Approved Outlet Notification */}
      {pendingNotice && (
        <div className="p-4 rounded-xl bg-emerald-neon/15 border border-emerald-neon/40 text-emerald-neon flex items-center justify-between animate-fade-in font-mono text-xs">
          <div className="flex items-center gap-3">
            <Check className="h-5 w-5 shrink-0" />
            <span className="font-semibold">{pendingNotice}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={clearPendingNotice}
            className="text-xs font-mono border-emerald-neon/30 text-emerald-neon hover:bg-emerald-neon/10"
          >
            Dismiss
          </Button>
        </div>
      )}

      {/* Access Revoked Warning Banner */}
      {accessRevokedDeviceId && accessRevokedDeviceId.toLowerCase() === activeDeviceId.toLowerCase() && (
        <div className="p-4 rounded-xl bg-crimson-alert/15 border border-crimson-alert/40 text-crimson-alert flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-semibold">Access Revoked</p>
              <p className="text-xs font-mono opacity-90">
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
        </div>
      )}

      {/* Active Grid Alerts Strip */}
      {activeAlerts.length > 0 && (
        <div
          role="region"
          aria-label="Active Grid Excursion Alerts"
          aria-live="polite"
          className="p-4 rounded-2xl bg-surface border border-crimson-alert/50 shadow-[0_4px_24px_-4px_rgba(255,23,68,0.22)] ring-1 ring-crimson-alert/30 flex flex-col md:flex-row md:items-center justify-between gap-4 font-mono animate-fade-in"
        >
          <div className="flex items-start md:items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-crimson-alert/20 text-crimson-alert flex items-center justify-center shrink-0">
              <AlertOctagon className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-crimson-alert uppercase tracking-wider">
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
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert hover:bg-crimson-alert/25 transition-all text-xs font-semibold shrink-0"
          >
            <span>View in Alert Monitor</span>
            <span>→</span>
          </Link>
        </div>
      )}

      {/* 1. Hero Device Information Panel */}
      <div className="relative rounded-2xl bg-[#141923] border border-[#263044] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 overflow-hidden shadow-sm">
        {/* Subtle diagonal orange gradient beam in background */}
        <div
          className="absolute -right-16 -top-24 w-96 h-96 opacity-10 pointer-events-none"
          style={{
            background: 'radial-gradient(circle, #FF6600 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute inset-0 pointer-events-none opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(135deg, transparent 40%, rgba(255,102,0,0.12) 50%, transparent 60%)',
          }}
        />

        {/* Left: Socket Icon, Device Name, Subtitle */}
        <div className="flex items-center gap-4 z-10">
          <div className="h-14 w-14 rounded-2xl bg-[#1C2333] border border-[#263044] flex items-center justify-center text-slate-300 shrink-0 shadow-inner">
            <OutletIcon className="h-7 w-7 text-slate-200" />
          </div>

          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#F1F5F9]">
              {activeDevice?.customName || `Outlet ${activeDeviceId}`}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#9CA3AF]">
              <span className="flex items-center gap-1.5 text-[#00E676] font-medium">
                <span className="h-2 w-2 rounded-full bg-[#00E676] animate-pulse" />
                Device Online
              </span>
              <span className="text-[#263044]">|</span>
              <span className="flex items-center gap-1">
                <MapPin className="h-3 w-3 text-[#9CA3AF]" />
                Location: {activeDevice?.locationTag || 'Wall Socket'} · Grid 230V / 50Hz
              </span>
            </div>
          </div>
        </div>

        {/* Right: Connected pill, Updated ticker, Read-only Relay badge */}
        <div className="flex flex-wrap items-center gap-3 z-10">
          {/* Connected Badge */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#00E676]/10 text-[#00E676] border border-[#00E676]/25 text-xs font-semibold font-mono">
            <Signal className="h-3.5 w-3.5" />
            <span>Connected</span>
          </div>

          {/* Last Updated Ticker (using server timestamp) */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1C2333] border border-[#263044] text-xs font-mono text-[#9CA3AF]">
            <Clock className="h-3.5 w-3.5 text-primary" />
            <span>
              Updated{' '}
              {serverTime ? (
                <strong className="text-[#F1F5F9] tabular-nums font-semibold">
                  {new Date(serverTime).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </strong>
              ) : (
                <strong className="text-[#F1F5F9] tabular-nums font-semibold">{lastUpdatedSecondsAgo}s ago</strong>
              )}
            </span>
          </div>

          {/* Read-only Physical Relay Badge */}
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold font-mono border ${
              isRelayOn
                ? 'bg-primary/10 text-primary border-primary/30'
                : 'bg-[#1C2333] text-muted-foreground border-[#263044]'
            }`}
            title="Physical 16A Outlet Relay Status (Read-only)"
          >
            <Power className={`h-3.5 w-3.5 ${isRelayOn ? 'text-primary' : 'text-muted-foreground'}`} />
            <span>Relay: {isRelayOn ? 'ACTIVE' : 'OFF'}</span>
          </div>
        </div>
      </div>

      {/* Stale Data Warning Banner */}
      {isStale && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[#FFB300] flex items-center justify-between animate-pulse">
          <div className="flex items-center gap-3">
            <WifiOff className="h-5 w-5 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold">Stale Telemetry Data Warning</p>
              <p className="text-xs font-mono opacity-90">
                No packet received for {lastUpdatedSecondsAgo} seconds. Outlet connection may be lagging.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold uppercase px-2 py-0.5 rounded bg-amber-500 text-black">
            STALE
          </span>
        </div>
      )}

      {/* Grid Voltage Excursion Alert */}
      {isVoltageCritical && (
        <div className="p-4 rounded-xl bg-crimson-alert/15 border border-crimson-alert/40 text-crimson-alert flex items-center justify-between animate-pulse">
          <div className="flex items-center gap-3">
            <AlertOctagon className="h-5 w-5 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold">Grid Voltage Safety Excursion (&lt;207 V or &gt;253 V)</p>
              <p className="text-xs font-mono opacity-90">
                Active RMS voltage is <strong className="tabular-nums">{vRms.toFixed(2)} V</strong>. Standard CEB nominal range is 216.2–243.8 V. Safety trip envelope engaged.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold uppercase px-2.5 py-1 rounded bg-crimson-alert text-white">
            CRITICAL
          </span>
        </div>
      )}

      {/* 2. Live Electrical Measurements Section Header */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-[#F1F5F9] flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary animate-pulse" />
            <span>Live Electrical Measurements</span>
          </h2>
          <div className="flex items-center gap-1.5 text-xs text-[#9CA3AF] font-mono">
            <span className="h-2 w-2 rounded-full bg-[#00E676] animate-pulse" />
            <span>1 Hz Continuous Stream</span>
          </div>
        </div>

        {/* 6 Primary Metric Cards (2 rows of 3) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* 1. RMS Voltage */}
          <MetricCard
            title="RMS Voltage"
            symbol="V"
            value={formatVoltage(vRms).replace(' V', '')}
            unit="V"
            subValue="Nominal: 216.2 – 243.8 V"
            isAbnormal={isVoltageCritical}
            statusVariant={voltageStatusVariant}
            trend={trends.vRms.direction}
            deltaText={trends.vRms.delta !== 0 ? `${trends.vRms.delta > 0 ? '+' : ''}${trends.vRms.delta.toFixed(2)} V` : undefined}
            icon={<Zap className="h-4 w-4 text-primary fill-primary" />}
          />

          {/* 2. RMS Current */}
          <MetricCard
            title="RMS Current"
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
            title="Grid Frequency"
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

          {/* 4. Active Power */}
          <MetricCard
            title="Active Power"
            symbol="P"
            value={formatActivePower(pActive).replace(' W', '')}
            unit="W"
            subValue="Rating: 4000 W (Warning: ≥3600 W)"
            isAbnormal={isPowerCritical}
            statusVariant={powerStatusVariant}
            trend={trends.activePowerW.direction}
            deltaText={trends.activePowerW.delta !== 0 ? `${trends.activePowerW.delta > 0 ? '+' : ''}${trends.activePowerW.delta.toFixed(1)} W` : undefined}
            icon={<span className="font-mono text-sm font-bold">P</span>}
          />

          {/* 5. Reactive Power Magnitude (|Q|) */}
          <MetricCard
            title="Reactive Power"
            symbol="|Q|"
            value={formatReactivePower(qReactive).replace(' var', '')}
            unit="var"
            subValue="Unsigned Magnitude |Q|"
            trend={trends.reactivePowerVar.direction}
            deltaText={trends.reactivePowerVar.delta !== 0 ? `${trends.reactivePowerVar.delta > 0 ? '+' : ''}${trends.reactivePowerVar.delta.toFixed(1)} var` : undefined}
            icon={<span className="font-mono text-sm font-bold">|Q|</span>}
          />

          {/* 6. Apparent Power */}
          <MetricCard
            title="Apparent Power"
            symbol="S"
            value={formatApparentPower(sApparent).replace(' VA', '')}
            unit="VA"
            subValue="Vector Magnitude √(P² + Q²)"
            trend={trends.apparentPowerVa.direction}
            deltaText={trends.apparentPowerVa.delta !== 0 ? `${trends.apparentPowerVa.delta > 0 ? '+' : ''}${trends.apparentPowerVa.delta.toFixed(1)} VA` : undefined}
            icon={<span className="font-mono text-sm font-bold">S</span>}
          />
        </div>
      </section>

      {/* 3. Bottom Row: 3 Analytical Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card 1: Power Triangle */}
        <PowerTriangle
          pActive={pActive}
          qReactive={qReactive}
          sApparent={sApparent}
          powerFactor={pf}
          className="h-full"
        />

        {/* Card 2: Energy Consumption */}
        <EnergyConsumptionCard
          eActive={eActive}
          eReactive={eReactive}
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

      {/* 4. Relay Actuation & Audit Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-[#F1F5F9] flex items-center gap-2">
            <Power className="h-4 w-4 text-primary" />
            <span>Outlet Relay Control & Audit Trail</span>
          </h2>
          <span className="text-xs text-[#9CA3AF] font-mono">
            16A Bistable Latching Relay
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <RelayControlCard />
          <RelayActivityPanel deviceId={activeDeviceId} />
        </div>
      </section>
    </div>
  );
}
