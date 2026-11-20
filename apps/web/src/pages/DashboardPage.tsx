import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { useWebSocketStream } from '../hooks/useWebSocketStream';
import { api } from '../lib/api';
import { RelayControlCard } from '../components/monitoring/RelayControlCard';
import { RelayActivityPanel } from '../components/monitoring/RelayActivityPanel';
import { JoinDeviceModal } from '../components/devices/JoinDeviceModal';
import { Button } from '../components/ui/Button';
import { Banner } from '../components/ui/Banner';
import { Card } from '../components/ui/Card';
import { LiveIndicator } from '../components/ui/LiveIndicator';
import { TelemetryChart } from '../components/ui/TelemetryChart';
import { formatActiveEnergy, formatActivePower, formatApparentPower, formatCurrent, formatFrequency, formatPowerFactor, formatReactiveEnergy, formatReactivePower, formatVoltage, formatCurrencyLkr } from '@smartmeter/shared';

export function DashboardPage() {
  const { activeDevice, activeDeviceId, hasApprovedDevice, isLoading: isDeviceLoading, refetchDevices, pendingNotice, clearPendingNotice } = useDevice();
  const { reading, serverTime, isDeviceOnline, connectionStatus, lastUpdatedSecondsAgo, isStale, rollingBuffer, accessRevokedDeviceId, clearAccessRevoked } = useWebSocketStream(activeDeviceId);
  const [showJoinModal, setShowJoinModal] = useState(false);
  // Approved design exception: reuse the Energy page's existing daily summary.
  const { data: today, isLoading: todayLoading, isError: todayFailed } = useQuery({
    queryKey: ['energy-summary', activeDeviceId, 'day'],
    queryFn: () => api.energy.getSummary(activeDeviceId, 'day'),
    enabled: Boolean(activeDeviceId && hasApprovedDevice),
  });
  const refresh = <Button variant="outline" onClick={() => refetchDevices()}>Refresh device status</Button>;
  if (isDeviceLoading) return <div role="status" className="py-16 text-center text-muted-foreground">Loading outlet configuration…</div>;
  if (!hasApprovedDevice) return <>

    <div className="mx-auto max-w-lg space-y-5 py-16 text-center">
      <h1 className="text-headline-lg-mobile">No approved outlet yet</h1>
      <p className="text-muted-foreground">Join an outlet using its device ID and claim code, or wait for its owner to approve your request.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={() => setShowJoinModal(true)}>Join smart outlet</Button>
        <Button variant="outline" onClick={() => refetchDevices()}>Check for approvals</Button>
      </div>
    </div>

    <JoinDeviceModal isOpen={showJoinModal} onClose={() => setShowJoinModal(false)} onSuccess={() => refetchDevices()} />

  </>;
  if (hasApprovedDevice && (connectionStatus === 'DEVICE_OFFLINE' || !isDeviceOnline)) return <div className="mx-auto max-w-lg space-y-5 py-16 text-center">
    <h1 className="text-headline-lg-mobile">Outlet offline</h1>
    <p className="text-muted-foreground">{activeDevice?.customName || 'The selected outlet'} is currently unreachable. Check its power and network connection.</p>
    <p className="font-code text-xs">{activeDeviceId}</p>
    <p className="text-sm text-muted-foreground">{activeDevice?.lastSeenAt ? 'Last seen ' + new Date(activeDevice.lastSeenAt).toLocaleString() : 'No telemetry recorded recently.'}</p>{refresh}
    <RelayControlCard />
  </div>;
  if (hasApprovedDevice && (connectionStatus === 'DISCONNECTED' || connectionStatus === 'RECONNECTING')) return <div className="mx-auto max-w-lg space-y-5 py-16 text-center">
    <h1 className="text-headline-lg-mobile">{connectionStatus === 'RECONNECTING' ? 'Reconnecting…' : 'Connection lost'}</h1>
    <p className="text-muted-foreground">Live readings will resume when the connection is restored.</p>{refresh}
    <RelayControlCard />
  </div>;
  if (!reading || reading.deviceId.toLowerCase() !== activeDeviceId.toLowerCase()) return <div className="mx-auto max-w-lg space-y-5 py-16 text-center">
    <h1 className="text-headline-lg-mobile">Waiting for telemetry</h1>
    <p className="text-muted-foreground">Waiting for the first measurement from {activeDevice?.customName || 'this outlet'}.</p>
    <LiveIndicator status={connectionStatus} reading={null} deviceId={activeDeviceId} isDeviceOnline={isDeviceOnline} />
    <RelayControlCard />
  </div>;

  // Nine reported measurements; reactive power is a magnitude only.
  const vRms = reading.vRms, iRms = reading.iRms, freq = reading.frequencyHz;
  const pActive = reading.activePowerW, qReactive = Math.abs(reading.reactivePowerVar), sApparent = reading.apparentPowerVa;
  const pf = Math.abs(reading.powerFactor), eActive = reading.activeEnergyKwh, eReactive = reading.reactiveEnergyKvarh;
  // Preserve the existing grid and load thresholds.
  const isVoltageCritical = vRms < 207 || vRms > 253;
  const isVoltageWarning = !isVoltageCritical && (vRms < 216.2 || vRms > 243.8);
  const isFreqCritical = freq < 49.5 || freq > 50.5;
  const isPowerCritical = pActive >= 4000, isPowerWarning = !isPowerCritical && pActive >= 3600;
  const rows = [
    ['Current', formatCurrent(iRms)], ['Frequency', formatFrequency(freq)],
    ['Apparent power', formatApparentPower(sApparent)], ['Reactive power magnitude', formatReactivePower(qReactive)],
    ['Power factor', formatPowerFactor(pf)], ['Total active energy', formatActiveEnergy(eActive)],
    ['Total reactive energy', formatReactiveEnergy(eReactive)],
  ];
  return <div className="space-y-6 pb-4">
    {pendingNotice && <Banner tone="success" role="status">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{pendingNotice}</span>
        <Button variant="ghost" onClick={clearPendingNotice}>Dismiss</Button>
      </div>
    </Banner>}
    {accessRevokedDeviceId && accessRevokedDeviceId.toLowerCase() === activeDeviceId.toLowerCase() && <Banner tone="danger" title="Access revoked" role="alert">
      <p>Your membership for this outlet was removed or rejected by its owner.</p>
      <Button variant="ghost" onClick={clearAccessRevoked}>Dismiss</Button>
    </Banner>}

    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-headline-lg-mobile sm:text-headline-lg">{activeDevice?.customName || 'Dashboard'}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{activeDevice?.locationTag || 'Outlet readings'} ·{' '}
          <span className="font-code text-xs">{activeDeviceId}</span>
        </p>
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">Updated {serverTime ? new Date(serverTime).toLocaleTimeString() : lastUpdatedSecondsAgo + 's ago'}</p>
    </div>
    {isStale && <Banner tone="warning" role="status">Readings are delayed. Showing the last report received.</Banner>}

    <Card className="vf-panel-featured grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(220px,1fr)]">

      <div className="min-w-0">
        <p className="vf-eyebrow">Active power now</p>
        <p className="vf-metric mt-3 whitespace-nowrap text-display-hero-mobile tabular-nums sm:text-display-hero">
          <span className="inline-block w-[8ch]">{formatActivePower(pActive).replace(' W', '')}</span>
          <span className="ml-2 text-xl font-normal text-muted-foreground">W</span>
        </p>
        <div className="mt-6">
          <p className="mb-2 text-xs text-muted-foreground">Recent active power · Reported measurements</p>
          <TelemetryChart points={rollingBuffer.map(point => ({ timestamp: point.timestamp, value: point.activePowerW }))} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 border-t border-border pt-6 lg:block lg:space-y-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
        <div>
          <p className="text-sm text-muted-foreground">Today's energy</p>
          <p className="vf-metric mt-3 text-3xl font-light tabular-nums">{today ? today.activeEnergyKwh.toFixed(3) : '—'}
            <span className="ml-1 text-sm text-muted-foreground">kWh</span>
          </p>
        </div>
        <div className="border-l border-border pl-4 lg:border-l-0 lg:border-t lg:pl-0 lg:pt-6">
          <p className="text-sm text-muted-foreground">Estimated cost</p>
          <p className="vf-metric mt-3 text-3xl font-light tabular-nums">{today ? formatCurrencyLkr(today.estimatedCostLkr).replace('Rs. ', '') : '—'}
            <span className="ml-1 text-sm text-muted-foreground">LKR</span>
          </p>
          <p className="mt-3 text-xs text-muted-foreground">{todayLoading ? 'Loading daily summary…' : todayFailed || !today ? 'Daily summary unavailable.' : 'Daily energy estimate; fixed charges excluded.'}</p>
        </div>
        <Link to="/energy" className="col-span-2 inline-flex min-h-touch items-center text-sm text-accent-foreground underline">Energy and billing</Link>
      </div>

    </Card>

    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(300px,2fr)]">

      <section aria-labelledby="readings-title" className="min-w-0">
        <h2 id="readings-title" className="mb-2 text-headline-md">Readings</h2>
        <dl className="divide-y divide-border">

          <div className="py-4">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-sm text-muted-foreground">Voltage</dt>
              <dd className="min-w-[15ch] whitespace-nowrap text-right text-base tabular-nums">{formatVoltage(vRms)}</dd>
            </div>
            <div className="relative mt-4 h-1 bg-border" role="img" aria-label={'Voltage ' + formatVoltage(vRms) + '; normal range 216 to 244 V'}>
              <span className="absolute -top-1 h-3 w-0.5 bg-foreground" style={{ left: Math.max(0, Math.min(100, (vRms - 216) / 28 * 100)) + '%' }} />
            </div>
            <div className="mt-2 flex justify-between text-xs text-muted-foreground tabular-nums">
              <span>216 V</span>
              <span>Normal range</span>
              <span>244 V</span>
            </div>
          </div>
          {rows.map(([label, value]) => <div key={label} className="vf-reading-row grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 py-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="min-w-[15ch] whitespace-nowrap text-right text-base tabular-nums">{value}</dd>
          </div>)}

        </dl>
      </section>
      <RelayControlCard />

    </div>

    <p className="border-y border-border py-4 text-sm text-muted-foreground">Grid quality · {isVoltageCritical || isFreqCritical ? 'Voltage or frequency outside limits.' : isVoltageWarning ? 'Voltage outside the normal range.' : 'Voltage and frequency within limits.'}{isPowerCritical ? ' Critical load: at least 4,000 W.' : isPowerWarning ? ' High draw: at least 3,600 W.' : ''}</p>

    <RelayActivityPanel deviceId={activeDeviceId} />

  </div>;
}
