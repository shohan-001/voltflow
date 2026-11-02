import React from 'react';
import { useDevice } from '../context/DeviceContext';
import { useWebSocketStream } from '../hooks/useWebSocketStream';
import { MetricCard } from '../components/ui/MetricCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { WaveformViewer } from '../components/monitoring/WaveformViewer';
import { RollingHistoryChart } from '../components/monitoring/RollingHistoryChart';
import { PowerTriangle } from '../components/monitoring/PowerTriangle';
import { GridEfficiencyRingsCard } from '../components/monitoring/GridEfficiencyRingsCard';
import { HardwareTerminalCard } from '../components/monitoring/HardwareTerminalCard';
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
  SRI_LANKA_GRID_LIMITS,
} from '@smartmeter/shared';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  BatteryCharging,
  Clock,
  Cpu,
  Gauge,
  Power,
  Radio,
  WifiOff,
  Zap,
} from 'lucide-react';

export function DashboardPage() {
  const { activeDevice, activeDeviceId, toggleActiveRelay } = useDevice();
  const {
    status: wsStatus,
    reading,
    waveform,
    lastAlert,
    lastUpdatedSecondsAgo,
    isStale,
    trends,
    requestWaveform,
  } = useWebSocketStream(activeDeviceId);

  const isRelayOn = activeDevice?.relayState === 'ON';

  // 10 Core Measurements extraction
  const vRms = reading?.vRms ?? 230.0;
  const iRms = reading?.iRms ?? 0.0;
  const freq = reading?.frequencyHz ?? 50.0;
  const pActive = reading?.activePowerW ?? 0.0;
  const qReactive = reading?.reactivePowerVar ?? 0.0;
  const sApparent = reading?.apparentPowerVa ?? 0.0;
  const pf = reading?.powerFactor ?? 1.0;
  const eActive = reading?.activeEnergyKwh ?? 0.0;
  const eReactive = reading?.reactiveEnergyKvarh ?? 0.0;
  const gridStatus = reading?.gridStatus ?? 'NORMAL';

  // Abnormal checks according to specification
  // Voltage abnormal if outside 207 to 253 V (±10% safety envelope)
  const isVoltageAbnormal = vRms < 207.0 || vRms > 253.0;
  const isVoltageWarning = vRms < 216.2 || vRms > 243.8; // CEB ±6% statutory limit

  // Frequency abnormal outside 49.5 to 50.5 Hz
  const isFreqAbnormal = freq < 49.5 || freq > 50.5;

  // Load near 4000 W (Warning >= 3600 W, Critical >= 4000 W)
  const isPowerNearLimit = pActive >= 3600.0;
  const isPowerOverload = pActive >= 4000.0;

  // Capacity percentages
  const powerPercent = (pActive / SRI_LANKA_GRID_LIMITS.maxOutletContinuousPowerW) * 100;
  const currentPercent = (iRms / SRI_LANKA_GRID_LIMITS.maxOutletCurrentA) * 100;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Real-time Status Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-xl bg-surface border border-border shadow-sm">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              {activeDevice?.customName || 'Smart Meter Wall Outlet'}
            </h1>
            <StatusBadge type="online" status={activeDevice?.isOnline ? 'ONLINE' : 'OFFLINE'} />
            <StatusBadge type="grid" status={gridStatus} />
          </div>
          <p className="text-xs text-muted-foreground font-mono">
            Device ID: {activeDeviceId} · Location: {activeDevice?.locationTag || 'Wall Outlet'} · Sri Lanka Grid 230V / 50Hz
          </p>
        </div>

        {/* Live Stream Telemetry Health Bar */}
        <div className="flex flex-wrap items-center gap-3">
          {/* WebSocket Status Indicator */}
          <div
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono border ${
              wsStatus === 'CONNECTED'
                ? isStale
                  ? 'bg-amber-500/10 text-[#FFB300] border-[#FFB300]/30'
                  : 'bg-emerald-neon/10 text-emerald-neon border-emerald-neon/30'
                : 'bg-primary/10 text-primary border-primary/30'
            }`}
          >
            <Radio className={`h-3.5 w-3.5 ${wsStatus === 'CONNECTED' && !isStale ? 'animate-pulse' : ''}`} />
            <span className="font-semibold">{wsStatus}</span>
          </div>

          {/* Last Updated Ticker */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-elevated border border-border text-xs font-mono text-muted-foreground">
            <Clock className="h-3.5 w-3.5 text-primary" />
            <span>Updated <span className="tabular-nums font-semibold text-foreground">{lastUpdatedSecondsAgo}</span>s ago</span>
          </div>

          {/* 16A Relay Toggle Button */}
          <button
            onClick={toggleActiveRelay}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs font-semibold transition-all shadow-sm ${
              isRelayOn
                ? 'bg-primary text-white hover:bg-primary-hover shadow-glow'
                : 'bg-surface-elevated text-muted-foreground hover:text-foreground border border-border'
            }`}
          >
            <Power className="h-4 w-4" />
            OUTLET: {isRelayOn ? 'ACTIVE (16A)' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Stale Data Warning Banner (triggered when no reading received for > 3s) */}
      {isStale && (
        <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-500/40 text-[#FFB300] flex items-center justify-between animate-pulse">
          <div className="flex items-center gap-3">
            <WifiOff className="h-5 w-5 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold">Stale Telemetry Data Warning</p>
              <p className="text-xs font-mono opacity-90">
                No packet received for {lastUpdatedSecondsAgo} seconds. ESP32 Wi-Fi connection may be intermittent.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold uppercase px-2 py-0.5 rounded bg-amber-500 text-black">
            STALE
          </span>
        </div>
      )}

      {/* Grid Voltage Excursion Alert */}
      {(isVoltageAbnormal || gridStatus === 'VOLTAGE_SAG' || gridStatus === 'VOLTAGE_SURGE') && (
        <div className="p-4 rounded-xl bg-crimson-alert/15 border border-crimson-alert/40 text-crimson-alert flex items-center justify-between animate-pulse">
          <div className="flex items-center gap-3">
            <AlertOctagon className="h-5 w-5 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold">Abnormal Grid Voltage Excursion (&lt;207 V or &gt;253 V)</p>
              <p className="text-xs font-mono opacity-90">
                {lastAlert?.payload.message || `Active voltage is ${vRms.toFixed(2)} V. Safety trip thresholds engaged.`}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold uppercase px-2.5 py-1 rounded bg-crimson-alert text-white">
            CRITICAL
          </span>
        </div>
      )}

      {/* 9 SCALAR MEASUREMENTS HUD GRID */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-foreground flex items-center gap-2">
            <Zap className="h-4 w-4 text-primary" />
            Live Electrical Measurements
          </h2>
          <span className="text-xs text-muted-foreground font-mono tabular-nums">1 Hz Continuous Stream</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-4">
          {/* 1. RMS Voltage */}
          <MetricCard
            title="RMS Voltage"
            symbol="Vrms"
            value={formatVoltage(vRms).replace(' V', '')}
            unit="V"
            subValue="Limits: 207 – 253 V"
            isAbnormal={isVoltageAbnormal}
            statusVariant={
              isVoltageAbnormal ? 'crimson' : isVoltageWarning ? 'amber' : 'cyan'
            }
            trend={trends.vRms.direction}
            deltaText={trends.vRms.delta !== 0 ? `${trends.vRms.delta > 0 ? '+' : ''}${trends.vRms.delta.toFixed(2)}V` : undefined}
            icon={<Zap className="h-4 w-4" />}
          />

          {/* 2. RMS Current */}
          <MetricCard
            title="RMS Current"
            symbol="Irms"
            value={formatCurrent(iRms).replace(' A', '')}
            unit="A"
            subValue="Max Continuous: 16.0 A"
            progressPercent={currentPercent}
            isAbnormal={iRms >= 16.0}
            statusVariant={iRms >= 16.0 ? 'crimson' : iRms >= 13.0 ? 'amber' : 'emerald'}
            trend={trends.iRms.direction}
            deltaText={trends.iRms.delta !== 0 ? `${trends.iRms.delta > 0 ? '+' : ''}${trends.iRms.delta.toFixed(3)}A` : undefined}
            icon={<Activity className="h-4 w-4" />}
          />

          {/* 3. Grid Frequency */}
          <MetricCard
            title="Grid Frequency"
            symbol="f"
            value={formatFrequency(freq).replace(' Hz', '')}
            unit="Hz"
            subValue="Nominal CEB: 50.00 Hz (49.5–50.5)"
            isAbnormal={isFreqAbnormal}
            statusVariant={isFreqAbnormal ? 'crimson' : 'emerald'}
            trend={trends.frequencyHz.direction}
            deltaText={trends.frequencyHz.delta !== 0 ? `${trends.frequencyHz.delta > 0 ? '+' : ''}${trends.frequencyHz.delta.toFixed(2)}Hz` : undefined}
            icon={<Clock className="h-4 w-4" />}
          />

          {/* 4. Active Power */}
          <MetricCard
            title="Active Power"
            symbol="P"
            value={formatActivePower(pActive).replace(' W', '')}
            unit="W"
            subValue="Wall Outlet Rating: 4000 W"
            progressPercent={powerPercent}
            isAbnormal={isPowerOverload}
            statusVariant={isPowerOverload ? 'crimson' : isPowerNearLimit ? 'amber' : 'primary'}
            trend={trends.activePowerW.direction}
            deltaText={trends.activePowerW.delta !== 0 ? `${trends.activePowerW.delta > 0 ? '+' : ''}${trends.activePowerW.delta.toFixed(1)}W` : undefined}
            icon={<Gauge className="h-4 w-4 text-primary" />}
          />

          {/* 5. Reactive Power */}
          <MetricCard
            title="Reactive Power"
            symbol="Q"
            value={formatReactivePower(qReactive).replace(' var', '')}
            unit="var"
            subValue={qReactive >= 0 ? '+Q Inductive (Lagging)' : '-Q Capacitive (Leading)'}
            statusVariant="default"
            trend={trends.reactivePowerVar.direction}
            deltaText={trends.reactivePowerVar.delta !== 0 ? `${trends.reactivePowerVar.delta > 0 ? '+' : ''}${trends.reactivePowerVar.delta.toFixed(1)}var` : undefined}
          />

          {/* 6. Apparent Power */}
          <MetricCard
            title="Apparent Power"
            symbol="S"
            value={formatApparentPower(sApparent).replace(' VA', '')}
            unit="VA"
            subValue="Vector Magnitude √(P² + Q²)"
            statusVariant="default"
            trend={trends.apparentPowerVa.direction}
            deltaText={trends.apparentPowerVa.delta !== 0 ? `${trends.apparentPowerVa.delta > 0 ? '+' : ''}${trends.apparentPowerVa.delta.toFixed(1)}VA` : undefined}
          />

          {/* 7. Power Factor */}
          <MetricCard
            title="Power Factor"
            symbol="PF"
            value={formatPowerFactor(pf, false)}
            unit={formatPowerFactor(pf, true).split(' ')[1] || ''}
            subValue={pf >= 0.95 ? 'Optimal Efficiency' : 'Low Efficiency Penalty (<0.85)'}
            isAbnormal={Math.abs(pf) < 0.85}
            statusVariant={Math.abs(pf) < 0.85 ? 'amber' : 'emerald'}
            trend={trends.powerFactor.direction}
            icon={<BatteryCharging className="h-4 w-4" />}
          />

          {/* 8. Active Energy */}
          <MetricCard
            title="Active Energy"
            symbol="Eactive"
            value={formatActiveEnergy(eActive).replace(' kWh', '')}
            unit="kWh"
            subValue="Riemann Integral ∫ P(t) dt"
            statusVariant="primary"
            trend={trends.activeEnergyKwh.direction}
          />

          {/* 9. Reactive Energy */}
          <MetricCard
            title="Reactive Energy"
            symbol="Ereactive"
            value={formatReactiveEnergy(eReactive).replace(' kVArh', '')}
            unit="kVArh"
            subValue="Non-Volatile Quadrature Sum"
            statusVariant="default"
            trend={trends.reactiveEnergyKvarh.direction}
          />
        </div>
      </section>

      {/* SYSTEM EFFICIENCY DIALS & HARDWARE DIAGNOSTICS */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-foreground flex items-center gap-2">
            <Cpu className="h-4 w-4 text-emerald-neon" />
            Grid Compliance Dials & Live ESP32 Stream
          </h2>
          <span className="text-xs text-muted-foreground font-mono">Realtime Diagnostics</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <GridEfficiencyRingsCard
            vRms={vRms}
            freq={freq}
            pActive={pActive}
            powerFactor={pf}
          />
          <HardwareTerminalCard
            deviceId={activeDeviceId}
            vRms={vRms}
            iRms={iRms}
            pActive={pActive}
            isRelayOn={isRelayOn}
            isStale={isStale}
          />
        </div>
      </section>

      {/* POWER TRIANGLE & ROLLING 5-MIN DYNAMICS */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-foreground flex items-center gap-2">
            <Activity className="h-4 w-4 text-cyan-electric" />
            Vector & Demand Dynamics
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Power Triangle Visual */}
          <div className="lg:col-span-1">
            <PowerTriangle
              pActive={pActive}
              qReactive={qReactive}
              sApparent={sApparent}
              powerFactor={pf}
              className="h-full"
            />
          </div>

          {/* 5-Minute Rolling Dynamic Chart */}
          <div className="lg:col-span-2">
            <RollingHistoryChart
              currentReading={reading}
              className="h-full"
            />
          </div>
        </div>
      </section>

      {/* 10TH MEASUREMENT: LIVE WAVEFORM VIEWER (uPlot) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-foreground flex items-center gap-2">
            <Gauge className="h-4 w-4 text-emerald-neon" />
            Waveform Scope
          </h2>
          <span className="text-xs text-muted-foreground font-mono">3.2 kHz · 128 Points</span>
        </div>
        <WaveformViewer
          waveform={waveform}
          onRequestWaveform={requestWaveform}
        />
      </section>
    </div>
  );
}
