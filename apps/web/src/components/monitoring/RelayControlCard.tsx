import { Banner } from '../ui/Banner';
import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, RelayControlResult } from '../../lib/api';
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { formatRelayError } from '../../lib/relayErrors';
import { RelayConfirmationModal } from './RelayConfirmationModal';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';


interface RelayControlCardProps {
  className?: string;
}

export function RelayControlCard({ className = '' }: RelayControlCardProps) {
  const { activeDevice, activeDeviceId, hasApprovedDevice } = useDevice();
  const { relayState: wsRelayState, reading, isDeviceOnline, connectionStatus } = useWebSocket();
  const queryClient = useQueryClient();

  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [targetAction, setTargetAction] = useState<'ON' | 'OFF'>('ON');
  const [latencyNotice, setLatencyNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // STATE SOURCE OF TRUTH:
  // Strictly from the device's own telemetry / relay_state reports, NEVER from click!
  const matchingReading = reading?.deviceId.toLowerCase() === activeDeviceId.toLowerCase() ? reading : null;
  const previousDeviceFrame = reading && !matchingReading;
  const reportedState = activeDevice ? (previousDeviceFrame ? activeDevice.relayState : wsRelayState ?? matchingReading?.relayState ?? activeDevice.relayState) : null;
  const currentDisplayState = reportedState === 'ON' ? 'ON' : reportedState === 'OFF' ? 'OFF' : null;

  // Disabled checks
  const isOffline = !isDeviceOnline || connectionStatus === 'DEVICE_OFFLINE';
  const hasNoData = !matchingReading || connectionStatus === 'NO_DATA';
  const isApproved = hasApprovedDevice && (!activeDevice?.memberStatus || activeDevice.memberStatus === 'approved');

  const mutation = useMutation({
    mutationFn: async (nextState: 'ON' | 'OFF'): Promise<RelayControlResult> => {
      setErrorMessage(null);
      setLatencyNotice(null);
      // Fastify returns { deviceId, relayState, status: 'confirmed', latencyMs }
      const res = await api.devices.setRelay(activeDeviceId, { relayState: nextState });
      return res as unknown as RelayControlResult;
    },
    onSuccess: (data) => {
      const ms = data?.latencyMs !== undefined ? `${data.latencyMs} ms` : 'device confirmation received';
      setLatencyNotice(`Confirmed in ${ms}`);
      setErrorMessage(null);
      // Refresh relay command audit list
      queryClient.invalidateQueries({ queryKey: ['relay-commands', activeDeviceId] });
      // Auto-clear latency notice after 6 seconds
      setTimeout(() => setLatencyNotice(null), 6000);
    },
    onError: (err: unknown) => {
      const mapped = formatRelayError(err);
      setErrorMessage(mapped);
      setLatencyNotice(null);
      // Refresh relay command audit list to show timeout/failure row if created
      queryClient.invalidateQueries({ queryKey: ['relay-commands', activeDeviceId] });
    },
    onSettled: () => {
      setConfirmModalOpen(false);
    },
  });

  const isPending = mutation.isPending;
  const isControlDisabled = isPending || isOffline || hasNoData || !isApproved;

  const handleRequestToggle = (target: 'ON' | 'OFF') => {
    if (isControlDisabled) return;
    setTargetAction(target);
    setConfirmModalOpen(true);
  };

  const handleConfirm = () => {
    mutation.mutate(targetAction);
  };

  const handleCancel = () => {
    if (isPending) return;
    setConfirmModalOpen(false);
  };

  // Determine why control is disabled to explain cleanly to user
  let disabledReason = '';
  if (!isApproved) {
    disabledReason = 'Approved membership required to actuate relay';
  } else if (isOffline) {
    disabledReason = 'The meter is currently offline';
  } else if (hasNoData) {
    disabledReason = 'Awaiting live telemetry stream';
  } else if (isPending) {
    disabledReason = 'A relay command is currently in flight';
  }

  return <>

    <Card className={`${className} ${currentDisplayState === 'ON' ? 'vf-relay-active' : ''}`}>

      <div className="space-y-5">
        <div>
          <h2 className="text-headline-md">Outlet relay</h2>
          <p className="mt-1 text-xs text-muted-foreground">State reported by the device</p>
        </div>

        <div className="flex items-center justify-between gap-4 border-y border-border py-5">

          <div className="flex items-center gap-4">
            {/* Single-Line Breaker Contact Diagram */}
            <svg width="44" height="24" viewBox="0 0 44 24" className="shrink-0 select-none overflow-visible" aria-hidden="true">
              {/* Left Terminal Bus */}
              <line x1="2" y1="12" x2="14" y2="12" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
              <circle cx="14" cy="12" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />

              {/* Right Terminal Bus */}
              <circle cx="30" cy="12" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" className={isPending ? 'text-amber-400' : currentDisplayState === 'ON' ? 'text-accent' : 'text-muted-foreground'} />
              <line x1="30" y1="12" x2="42" y2="12" stroke="currentColor" strokeWidth="1.5" className={isPending ? 'text-amber-400' : currentDisplayState === 'ON' ? 'text-accent' : 'text-muted-foreground'} />

              {/* Mechanical Contact Arm (Strictly device-reported; neutral intermediate state during in-flight command) */}
              <line
                x1="14"
                y1="12"
                x2="30"
                y2={isPending ? 7.5 : currentDisplayState === 'ON' ? 12 : 3}
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className={`transition-all duration-150 ease-out motion-reduce:transition-none ${
                  isPending ? 'text-amber-400 animate-pulse' : currentDisplayState === 'ON' ? 'text-accent' : 'text-muted-foreground'
                }`}
              />
            </svg>

            <div>
              <p className="text-2xl font-light">{isPending ? 'Switching…' : currentDisplayState === 'ON' ? 'On' : currentDisplayState === 'OFF' ? 'Off' : 'No data'}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{isPending ? 'Waiting for device confirmation…' : currentDisplayState === 'ON' ? 'Circuit closed · Energized' : 'Circuit isolated · Safe OFF'}</p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={currentDisplayState === 'ON'}
            aria-label="Outlet relay"
            aria-describedby="relay-control-reason"
            disabled={isControlDisabled}
            onClick={() => handleRequestToggle(currentDisplayState === 'ON' ? 'OFF' : 'ON')}
            className="flex min-h-touch min-w-touch shrink-0 items-center rounded px-1 disabled:cursor-not-allowed">

            <span
              aria-hidden="true"
              className={`vf-switch-track relative flex h-7 w-14 items-center rounded border p-0.5 transition-colors duration-150 motion-reduce:transition-none ${
                isPending
                  ? 'border-amber-500/50 bg-amber-500/20'
                  : currentDisplayState === 'ON'
                  ? 'border-accent bg-accent'
                  : 'border-border-control bg-surface-hover'
              }`}>
              <span
                className={`vf-switch-thumb h-5 w-5 rounded-sm transition-transform duration-150 ease-out motion-reduce:transition-none ${
                  isPending
                    ? 'translate-x-[14px] bg-amber-400'
                    : currentDisplayState === 'ON'
                    ? 'translate-x-7 bg-white'
                    : 'translate-x-0.5 bg-muted-foreground'
                }`}
              />
            </span>

          </button>

        </div>

        <p id="relay-control-reason" className="text-sm leading-relaxed text-muted-foreground">{disabledReason ? 'Control unavailable: ' + disabledReason : 'Changing the relay requires confirmation. The switch updates only after the device reports its state.'}</p>

        <div aria-live="polite" aria-atomic="true">{isPending && <p className="text-sm text-muted-foreground">Waiting for device confirmation…</p>}{latencyNotice && <Banner tone="success">
          <p>Relay actuation confirmed by device:
            <span className="tabular-nums">{latencyNotice}</span>
          </p>
          <Button variant="ghost" onClick={() => setLatencyNotice(null)}>Dismiss</Button>
        </Banner>}</div>
        {errorMessage && <Banner tone="danger" role="alert">
          <p>{errorMessage}</p>
          <Button variant="ghost" onClick={() => setErrorMessage(null)}>Dismiss</Button>
        </Banner>}

      </div>

    </Card>

    <RelayConfirmationModal
      isOpen={confirmModalOpen}
      targetState={targetAction}
      deviceName={activeDevice?.customName}
      deviceId={activeDeviceId}
      isLoading={isPending}
      onConfirm={handleConfirm}
      onCancel={handleCancel} />

  </>;
}
