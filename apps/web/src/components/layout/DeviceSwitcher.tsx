import React, { useId, useRef, useState } from 'react';
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { ConnectionText } from '../ui/LiveIndicator';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { JoinDeviceModal } from '../devices/JoinDeviceModal';
import { Popover } from '../ui/Popover';
import { StatusChip } from '../ui/StatusChip';
import { Button } from '../ui/Button';
import { cn } from '../../lib/utils';

export function DeviceSwitcher() {
  const { approvedDevices, pendingDevices, activeDevice, activeDeviceId, setActiveDeviceId, refetchDevices, isLoading, error } = useDevice();
  const { connectionStatus, reading, isDeviceOnline } = useWebSocket();
  const [isOpen, setIsOpen] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const name = activeDevice?.customName || (isLoading && approvedDevices.length === 0 ? 'Loading devices…' : approvedDevices.length > 0 ? 'Select a device' : 'No active device');

  return (
    <>
      <button ref={triggerRef} type="button" onClick={() => setIsOpen(!isOpen)} aria-expanded={isOpen} aria-controls={panelId}
        title={[name, activeDevice?.locationTag, activeDeviceId].filter(Boolean).join(' · ')}
        className="vf-device-trigger vf-raised flex min-h-touch w-full min-w-0 items-center gap-1 rounded-control border border-border-control bg-surface px-2 py-0.5 text-left text-foreground transition-colors hover:bg-surface-hover">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium leading-5"><span className="sr-only">Select device: </span>{name}</span>
          <span className="flex min-w-0 items-center gap-2 text-xs leading-4 text-muted-foreground">
            {activeDevice?.locationTag && <span className="hidden truncate sm:block">{activeDevice.locationTag}</span>}
            <ConnectionText status={connectionStatus} reading={reading} deviceId={activeDeviceId} isDeviceOnline={isDeviceOnline} />
          </span>
        </span>
        <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>

      <Popover open={isOpen} onClose={() => setIsOpen(false)} triggerRef={triggerRef} id={panelId} label="Device selector" align="start" width={384}>
        <p className="px-3 py-2 text-xs font-medium text-muted-foreground">Approved outlets</p>
        {error && <p role="status" className="px-3 py-2 text-sm text-danger-foreground">Could not load devices.</p>}
        {!error && approvedDevices.length === 0 && <p className="px-3 py-3 text-sm text-muted-foreground">{isLoading ? 'Loading devices…' : 'No approved outlets'}</p>}
        <div className="space-y-1">
          {approvedDevices.map((device) => {
            const isSelected = device.deviceId === activeDeviceId;
            return <button key={device.deviceId} type="button" aria-pressed={isSelected}
              onClick={() => { setActiveDeviceId(device.deviceId); setIsOpen(false); triggerRef.current?.focus(); }}
              className={cn('flex min-h-touch w-full items-center gap-3 rounded-control border px-3 py-3 text-left hover:bg-surface-hover', isSelected ? 'border-border-control bg-surface-hover' : 'border-transparent')}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{device.customName || 'Outlet'}</span>
                <span className="block truncate font-code text-xs text-muted-foreground">{device.deviceId}</span>
                {device.locationTag && <span className="block truncate text-xs text-muted-foreground">{device.locationTag}</span>}
              </span>
              <StatusChip tone={device.isOnline ? 'success' : 'neutral'}>{device.isOnline ? 'Online' : 'Offline'}</StatusChip>
              {isSelected && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-foreground" />}
            </button>;
          })}
        </div>
        {pendingDevices.length > 0 && <div className="mt-3 border-t border-border pt-2">
          <p className="px-3 py-2 text-xs font-medium text-muted-foreground">Waiting for approval</p>
          {pendingDevices.map((pending) => <div key={pending.deviceId} className="flex min-h-touch items-start gap-3 px-3 py-3">
            <div className="min-w-0 flex-1"><span className="block truncate font-code text-xs">{pending.deviceId}</span><span className="mt-1 block text-xs text-muted-foreground">Waiting for owner approval</span></div>
            <StatusChip tone="warning">Pending</StatusChip>
          </div>)}
        </div>}
        <div className="mt-2 border-t border-border pt-2">
          <Button type="button" variant="ghost" className="w-full justify-start" onClick={() => { setIsOpen(false); setShowJoinModal(true); }}>
            <Plus aria-hidden="true" className="h-4 w-4" />Join new outlet
          </Button>
        </div>
      </Popover>

      <JoinDeviceModal isOpen={showJoinModal} onClose={() => setShowJoinModal(false)} onSuccess={() => { refetchDevices(); }} />
    </>
  );
}
