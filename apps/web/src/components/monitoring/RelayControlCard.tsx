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
    disabledReason = 'Approved membership required to actuate switch';
  } else if (isOffline) {
    disabledReason = 'Meter offline: no heartbeat or readings are reaching the gateway';
  } else if (hasNoData) {
    disabledReason = 'Meter online, no readings: waiting for electrical measurements';
  } else if (isPending) {
    disabledReason = 'A switch command is currently in flight';
  }

  return <>

    <Card className={className}>

      <div className="space-y-5">
        <div>
          <h2 className="text-headline-md">Outlet switch</h2>
          <p className="mt-1 text-xs text-muted-foreground">State reported by the device</p>
        </div>

        <div className="flex items-center justify-between gap-4 border-y border-border py-5">

          <div>
            <p className={`text-2xl font-light ${isPending ? 'vf-switch-pending' : ''}`}>{isPending ? 'Switching…' : currentDisplayState === 'ON' ? 'On' : currentDisplayState === 'OFF' ? 'Off' : 'No data'}</p>
            <p className="mt-1 text-xs text-muted-foreground">{isPending ? 'Waiting for device confirmation…' : 'Remote outlet control'}</p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={currentDisplayState === 'ON'}
            aria-label="Outlet switch"
            aria-describedby="relay-control-reason"
            disabled={isControlDisabled}
            onClick={() => handleRequestToggle(currentDisplayState === 'ON' ? 'OFF' : 'ON')}
            className="flex min-h-touch min-w-touch shrink-0 items-center rounded px-1 disabled:cursor-not-allowed">

            <span
              aria-hidden="true"
              data-pending={isPending || undefined}
              className={`vf-switch-track flex h-7 w-14 items-center rounded-full border px-1 ${currentDisplayState === 'ON' ? 'border-border-control bg-foreground' : 'border-border-control bg-surface-hover'}`}>
              <span data-on={currentDisplayState === 'ON' || undefined} className={`vf-switch-thumb h-5 w-5 rounded-full ${currentDisplayState === 'ON' ? 'bg-surface' : 'bg-muted-foreground'}`} />
            </span>

          </button>

        </div>

        <p id="relay-control-reason" className="text-sm leading-relaxed text-muted-foreground">{disabledReason ? 'Control unavailable: ' + disabledReason : 'Changing the switch requires confirmation. The switch updates only after the device reports its state.'}</p>

        <div aria-live="polite" aria-atomic="true">{isPending && <p className="text-sm text-muted-foreground">Waiting for device confirmation…</p>}{latencyNotice && <Banner className="vf-result-toast" tone="success">
          <p>Switch actuation confirmed by device:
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
