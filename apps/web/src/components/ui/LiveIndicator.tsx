import React from 'react';
import type { MeterTelemetry } from '@smartmeter/shared';
import type { WsConnectionStatus } from '../../lib/wsClient';
import { cn } from '../../lib/utils';
import { statusStyles, type StatusTone } from './statusStyles';

interface LiveIndicatorProps {
  status: WsConnectionStatus;
  reading: MeterTelemetry | null;
  deviceId: string;
  isDeviceOnline: boolean;
  className?: string;
}

const states: Record<WsConnectionStatus, { label: string; tone: StatusTone }> = {
  LIVE: { label: 'Live', tone: 'accent' },
  CONNECTING: { label: 'Connecting', tone: 'warning' },
  RECONNECTING: { label: 'Reconnecting', tone: 'warning' },
  DEVICE_OFFLINE: { label: 'Meter offline', tone: 'danger' },
  NO_DATA: { label: 'Meter online, no readings', tone: 'neutral' },
  DISCONNECTED: { label: 'Disconnected', tone: 'neutral' },
};

function visibleConnection({ status, reading, deviceId, isDeviceOnline }: LiveIndicatorProps) {
  const hasCurrentReading = Boolean(deviceId && reading
    && reading.deviceId.toLowerCase() === deviceId.toLowerCase()
    && Number.isFinite(reading.vRms) && Number.isFinite(reading.frequencyHz));
  const visibleStatus = !deviceId ? 'NO_DATA'
    : status === 'LIVE' && !isDeviceOnline ? 'DEVICE_OFFLINE'
    : status === 'LIVE' && !hasCurrentReading ? 'NO_DATA' : status;
  return visibleStatus;
}

export function ConnectionText(props: LiveIndicatorProps) {
  const status = visibleConnection(props);
  const label = status === 'DEVICE_OFFLINE' ? 'Meter offline'
    : status === 'NO_DATA' && props.deviceId && props.isDeviceOnline ? 'Meter online, no readings'
    : states[status].label;
  return <span className={cn('inline-flex min-w-0 items-center gap-1.5', props.className)} title={label}>
    <span aria-hidden="true" className={cn('h-1.5 w-1.5 shrink-0 rounded-full', statusStyles[states[status].tone].dot)} />
    <span className="truncate">{label}</span>
  </span>;
}

export function LiveIndicator({ status, reading, deviceId, isDeviceOnline, className }: LiveIndicatorProps) {
  const visibleStatus = visibleConnection({ status, reading, deviceId, isDeviceOnline });
  const state = states[visibleStatus];
  const showNumbers = visibleStatus === 'LIVE';
  const voltage = showNumbers ? reading!.vRms.toFixed(1) : '';
  const frequency = showNumbers ? reading!.frequencyHz.toFixed(2) : '';
  const summary = showNumbers ? `${state.label}, ${voltage} V, ${frequency} Hz` : state.label;

  return (
    <div title={summary} className={cn('inline-flex min-h-7 min-w-0 rounded-chip border border-border bg-surface px-3 items-center gap-2 whitespace-nowrap text-xs leading-5 text-muted-foreground tabular-nums', className)}>
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 shrink-0 rounded-full', statusStyles[state.tone].dot)} />
      <span className="min-w-0">
        {/* Announce connection changes, not every one-second numeric update. */}
        <span role="status" aria-live="polite" aria-atomic="true">{state.label}</span>
        {showNumbers && <span>, <span className="inline-block w-[5ch] text-right">{voltage}</span> V, <span className="inline-block w-[5ch] text-right">{frequency}</span> Hz</span>}
      </span>
    </div>
  );
}
