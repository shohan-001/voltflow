import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Power, X } from 'lucide-react';
import { Button } from '../ui/Button';

interface RelayConfirmationModalProps {
  isOpen: boolean;
  targetState: 'ON' | 'OFF';
  deviceName?: string;
  deviceId?: string;
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function RelayConfirmationModal({
  isOpen,
  targetState,
  deviceName,
  deviceId,
  isLoading = false,
  onConfirm,
  onCancel,
}: RelayConfirmationModalProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  // Default focus on Cancel button whenever the modal opens
  useEffect(() => {
    if (isOpen) {
      // Use setTimeout to ensure DOM is ready
      const timer = setTimeout(() => {
        cancelBtnRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Handle ESC key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const isSwitchingOn = targetState === 'ON';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="relay-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-[#141923] border border-[#263044] shadow-2xl p-6 text-foreground font-sans space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#263044]">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-xl border ${
                isSwitchingOn
                  ? 'bg-primary/10 border-primary/30 text-primary'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-500'
              }`}
            >
              <Power className="h-5 w-5" />
            </div>
            <div>
              <h2 id="relay-modal-title" className="text-base font-bold text-[#F1F5F9] font-sans">
                {isSwitchingOn ? 'Switch Outlet ON' : 'Switch Outlet OFF'}
              </h2>
              <span className="font-mono text-[11px] text-[#9CA3AF]">
                {deviceName || 'Smart Outlet'} ({deviceId || 'e83dc1941aa4'})
              </span>
            </div>
          </div>
          <button
            onClick={onCancel}
            disabled={isLoading}
            className="p-1 rounded-lg text-[#9CA3AF] hover:text-foreground hover:bg-[#1C2333] transition-colors"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Warning Body */}
        <div className="p-4 rounded-xl bg-[#1C2333]/80 border border-[#263044] space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Safety Notice</span>
          </div>
          <p className="text-xs font-mono text-[#F1F5F9] leading-relaxed">
            {isSwitchingOn
              ? 'Switch ON: make sure whatever is plugged in is safe to power'
              : 'Switch OFF: connected equipment will lose power'}
          </p>
        </div>

        {/* Action Buttons: Cancel has default focus */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button
            ref={cancelBtnRef}
            variant="outline"
            onClick={onCancel}
            disabled={isLoading}
            className="font-mono text-xs px-4 py-2 border-[#263044] hover:bg-[#1C2333]"
          >
            Cancel
          </Button>
          <Button
            variant={isSwitchingOn ? 'primary' : 'outline'}
            onClick={onConfirm}
            disabled={isLoading}
            className={`font-mono text-xs px-4 py-2 font-semibold ${
              !isSwitchingOn
                ? 'bg-crimson-alert/20 text-crimson-alert border-crimson-alert/40 hover:bg-crimson-alert/30'
                : ''
            }`}
          >
            {isLoading ? (
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Dispatching...
              </span>
            ) : isSwitchingOn ? (
              'Confirm Switch ON'
            ) : (
              'Confirm Switch OFF'
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
