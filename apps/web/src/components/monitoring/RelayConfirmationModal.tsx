import React, { useRef } from 'react';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Banner } from '../ui/Banner';
interface RelayConfirmationModalProps {
  isOpen: boolean;
  targetState: 'ON' | 'OFF';
  deviceName?: string;
  deviceId?: string;
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}


export function RelayConfirmationModal({ isOpen, targetState, deviceName, deviceId, isLoading = false, onConfirm, onCancel }: RelayConfirmationModalProps) {
  // Default focus remains on Cancel. The shared native dialog handles Escape.
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const isSwitchingOn = targetState === 'ON';
  return <Dialog
    open={isOpen}
    onClose={onCancel}
    title={isSwitchingOn ? 'Switch outlet on' : 'Switch outlet off'}
    initialFocusRef={cancelBtnRef}
    dismissible={!isLoading}
    description={<>{deviceName || 'Selected outlet'}{deviceId && <span className="mt-1 block font-code text-xs">{deviceId}</span>}</>}
    footer={<>
      <Button ref={cancelBtnRef} variant="outline" onClick={onCancel} disabled={isLoading}>Cancel</Button>
      <Button variant={isSwitchingOn ? 'primary' : 'danger'} onClick={onConfirm} disabled={isLoading}>{isLoading ? 'Waiting for confirmation…' : isSwitchingOn ? 'Confirm switch on' : 'Confirm switch off'}</Button>
    </>}>

    <Banner tone="warning" title="Safety notice">{isSwitchingOn ? 'Switch ON: make sure whatever is plugged in is safe to power' : 'Switch OFF: connected equipment will lose power'}</Banner>

    <p role="status" className="mt-4 text-sm text-muted-foreground">{isLoading ? 'Waiting for the device to confirm. The reported state has not been changed by this request.' : 'The switch will continue to show the device-reported state.'}</p>

  </Dialog>;
}
