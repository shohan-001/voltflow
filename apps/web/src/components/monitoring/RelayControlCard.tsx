import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, RelayControlResult } from '../../lib/api';
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { formatRelayError } from '../../lib/relayErrors';
import { RelayConfirmationModal } from './RelayConfirmationModal';
import { Card, CardHeader, CardTitle } from '../ui/Card';
import { Button } from '../ui/Button';
import { AlertCircle, CheckCircle2, Clock, Loader2, Power, ShieldAlert, Zap } from 'lucide-react';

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
  const isRelayOn =
    wsRelayState === 'ON' ||
    reading?.relayState === 'ON' ||
    (wsRelayState === null && !reading && activeDevice?.relayState === 'ON');

  const currentDisplayState: 'ON' | 'OFF' = isRelayOn ? 'ON' : 'OFF';

  // Disabled checks
  const isOffline = !isDeviceOnline || connectionStatus === 'DEVICE_OFFLINE';
  const hasNoData = !reading || connectionStatus === 'NO_DATA';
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

  return (
    <>
      <Card className={`p-0 overflow-hidden border-[#263044] bg-[#141923] shadow-sm ${className}`}>
        <CardHeader className="p-5 border-b border-[#263044] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`p-3 rounded-xl border transition-colors ${
                currentDisplayState === 'ON'
                  ? 'bg-primary/10 border-primary/30 text-primary shadow-glow'
                  : 'bg-[#1C2333] border-[#263044] text-[#9CA3AF]'
              }`}
            >
              <Power className="h-6 w-6" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-[#F1F5F9]">
                16A Bistable Latching Relay
              </CardTitle>
              <p className="text-xs font-mono text-[#9CA3AF] mt-0.5">
                Physical wall outlet load cutoff & remote actuation
              </p>
            </div>
          </div>

          {/* Live Reported State Pill */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-[#9CA3AF] uppercase">Live Hardware State:</span>
            <span
              className={`px-3 py-1 rounded-xl text-xs font-bold font-mono border flex items-center gap-1.5 ${
                currentDisplayState === 'ON'
                  ? 'bg-emerald-neon/15 text-emerald-neon border-emerald-neon/30'
                  : 'bg-[#1C2333] text-[#9CA3AF] border-[#263044]'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  currentDisplayState === 'ON' ? 'bg-emerald-neon animate-pulse' : 'bg-[#9CA3AF]'
                }`}
              />
              {currentDisplayState === 'ON' ? 'ENERGIZED (ON)' : 'ISOLATED (OFF)'}
            </span>
          </div>
        </CardHeader>

        <div className="p-5 space-y-4">
          {/* Main Controls Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#1C2333]/60 border border-[#263044]">
            <div className="space-y-1">
              <span className="text-xs font-bold text-[#F1F5F9] font-sans">
                {currentDisplayState === 'ON'
                  ? 'Outlet is Energized (16A Circuit Closed)'
                  : 'Outlet is Powered Off (16A Circuit Open)'}
              </span>
              <p className="text-xs font-mono text-[#9CA3AF] leading-relaxed">
                {currentDisplayState === 'ON'
                  ? 'Mains power is actively delivered to the appliance. Cut power immediately if equipment is overheating.'
                  : 'Load circuit is safely cut off. Remote actuation requires safety confirmation before reconnecting power.'}
              </p>
              {disabledReason && (
                <p className="text-[11px] font-mono text-amber-400 flex items-center gap-1 pt-1">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span>Control locked: {disabledReason}</span>
                </p>
              )}
            </div>

            {/* Toggle Action Buttons */}
            <div className="flex items-center gap-2 shrink-0">
              {currentDisplayState === 'ON' ? (
                <Button
                  variant="outline"
                  onClick={() => handleRequestToggle('OFF')}
                  disabled={isControlDisabled}
                  className="font-mono text-xs px-4 py-2 bg-crimson-alert/15 text-crimson-alert border-crimson-alert/30 hover:bg-crimson-alert/25 transition-all gap-2"
                >
                  {isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Switching OFF...</span>
                    </>
                  ) : (
                    <>
                      <Power className="h-3.5 w-3.5" />
                      <span>Switch OFF</span>
                    </>
                  )}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  onClick={() => handleRequestToggle('ON')}
                  disabled={isControlDisabled}
                  className="font-mono text-xs px-4 py-2 transition-all gap-2"
                >
                  {isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Switching ON...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="h-3.5 w-3.5" />
                      <span>Switch ON</span>
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>

          {/* Success / Latency Confirmation Banner */}
          {latencyNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-neon/10 border border-emerald-neon/30 text-emerald-neon flex items-center justify-between animate-fade-in text-xs font-mono">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-neon" />
                <span>Relay actuation confirmed by device: <strong className="tabular-nums font-bold">{latencyNotice}</strong></span>
              </div>
              <button
                onClick={() => setLatencyNotice(null)}
                className="text-xs opacity-70 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Non-alarming Error Banner */}
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-crimson-alert/15 border border-crimson-alert/30 text-crimson-alert flex items-center justify-between animate-fade-in text-xs font-mono">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
              <button
                onClick={() => setErrorMessage(null)}
                className="text-xs opacity-70 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      </Card>

      {/* Safety Confirmation Modal */}
      <RelayConfirmationModal
        isOpen={confirmModalOpen}
        targetState={targetAction}
        deviceName={activeDevice?.customName}
        deviceId={activeDeviceId}
        isLoading={isPending}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    </>
  );
}
