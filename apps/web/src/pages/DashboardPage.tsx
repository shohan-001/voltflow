import React from 'react';
import { useDevice } from '../context/DeviceContext';
import { useWebSocketStream } from '../hooks/useWebSocketStream';
import { MetricCard } from '../components/ui/MetricCard';
import { OutletIcon } from '../components/ui/OutletIcon';
import { PowerTriangle } from '../components/monitoring/PowerTriangle';
import { EnergyConsumptionCard } from '../components/monitoring/EnergyConsumptionCard';
import { GridEfficiencyCard } from '../components/monitoring/GridEfficiencyCard';
import {
  formatActivePower,
  formatApparentPower,
  formatCurrent,
  formatFrequency,
  formatReactivePower,
  formatVoltage,
} from '@smartmeter/shared';
import {
  Activity,
  AlertOctagon,
  Clock,
  MapPin,
  Power,
  Signal,
  WifiOff,
  Zap,
} from 'lucide-react';

export function DashboardPage() {
  const { activeDevice, activeDeviceId, toggleActiveRelay } = useDevice();
  const {
    reading,
    lastAlert,
    lastUpdatedSecondsAgo,
    isStale,
    trends,
  } = useWebSocketStream(activeDeviceId);

  const isRelayOn = activeDevice?.relayState === 'ON';

  // 10 Core Measurements extraction
  const vRms = reading?.vRms ?? 229.95;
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
  const isVoltageAbnormal = vRms < 207.0 || vRms > 253.0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-8">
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
              {activeDevice?.customName || 'Workshop Wall Socket (Low PF Motor)'}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#9CA3AF]">
              <span className="flex items-center gap-1.5 text-[#00E676] font-medium">
                <span className="h-2 w-2 rounded-full bg-[#00E676] animate-pulse" />
                Device Online
              </span>
              <span className="text-[#263044]">|</span>
              <span className="flex items-center gap-1">
                <MapPin className="h-3 w-3 text-[#9CA3AF]" />
                Location: {activeDevice?.locationTag || 'Workshop'} - Sri Lanka Grid 230V / 50Hz
              </span>
            </div>
          </div>
        </div>

        {/* Right: Connected pill, Updated ticker, Outlet Relay button */}
        <div className="flex flex-wrap items-center gap-3 z-10">
          {/* Connected Badge */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#00E676]/10 text-[#00E676] border border-[#00E676]/25 text-xs font-semibold font-mono">
            <Signal className="h-3.5 w-3.5" />
            <span>Connected</span>
          </div>

          {/* Last Updated Ticker */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1C2333] border border-[#263044] text-xs font-mono text-[#9CA3AF]">
            <Clock className="h-3.5 w-3.5 text-primary" />
            <span>
              Updated <strong className="text-[#F1F5F9] tabular-nums font-semibold">{lastUpdatedSecondsAgo}</strong>s ago
            </span>
          </div>

          {/* 16A Outlet Latching Relay Toggle */}
          <button
            onClick={toggleActiveRelay}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold font-mono transition-all border ${
              isRelayOn
                ? 'bg-primary text-white border-primary shadow-[0_0_12px_rgba(255,102,0,0.35)]'
                : 'bg-[#1C2333] text-[#F1F5F9] border-[#263044] hover:bg-[#263044]'
            }`}
          >
            <Power className="h-4 w-4" />
            <span>Outlet: {isRelayOn ? 'ACTIVE' : 'OFF'}</span>
          </button>
        </div>
      </div>

      {/* Stale Data Warning Banner (only shown if disconnected > 3s) */}
      {isStale && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[#FFB300] flex items-center justify-between animate-pulse">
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
          {/* 1. RMS Voltage (Highlighted Orange Badge) */}
          <MetricCard
            title="RMS Voltage"
            symbol="V"
            value={formatVoltage(vRms).replace(' V', '')}
            unit="V"
            subValue="Limits: 207 – 253 V"
            isAbnormal={isVoltageAbnormal}
            statusVariant="primary"
            trend={trends.vRms.direction || 'DOWN'}
            deltaText={trends.vRms.delta !== 0 ? `${trends.vRms.delta > 0 ? '+' : ''}${trends.vRms.delta.toFixed(2)} V` : '-0.86 V'}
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
            subValue="Nominal CEB: 50.00 Hz (49.5–50.5)"
            isAbnormal={freq < 49.5 || freq > 50.5}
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
            subValue="Wall Outlet Rating: 4000 W"
            isAbnormal={pActive >= 4000.0}
            trend={trends.activePowerW.direction}
            deltaText={trends.activePowerW.delta !== 0 ? `${trends.activePowerW.delta > 0 ? '+' : ''}${trends.activePowerW.delta.toFixed(1)} W` : undefined}
            icon={<span className="font-mono text-sm font-bold">P</span>}
          />

          {/* 5. Reactive Power */}
          <MetricCard
            title="Reactive Power"
            symbol="Q"
            value={formatReactivePower(qReactive).replace(' var', '')}
            unit="var"
            subValue={qReactive >= 0 ? '+Q Inductive (Lagging)' : '-Q Capacitive (Leading)'}
            trend={trends.reactivePowerVar.direction}
            deltaText={trends.reactivePowerVar.delta !== 0 ? `${trends.reactivePowerVar.delta > 0 ? '+' : ''}${trends.reactivePowerVar.delta.toFixed(1)} var` : undefined}
            icon={<span className="font-mono text-sm font-bold">Q</span>}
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
    </div>
  );
}
