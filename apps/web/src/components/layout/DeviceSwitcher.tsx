import React, { useState } from 'react';
import { useDevice } from '../../context/DeviceContext';
import { ChevronDown, Clock, Plus } from 'lucide-react';
import { OutletIcon } from '../ui/OutletIcon';
import { JoinDeviceModal } from '../devices/JoinDeviceModal';

export function DeviceSwitcher() {
  const {
    approvedDevices,
    pendingDevices,
    activeDevice,
    activeDeviceId,
    setActiveDeviceId,
    refetchDevices,
  } = useDevice();
  const [isOpen, setIsOpen] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);

  return (
    <>
      <div className="relative">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-surface-elevated/70 hover:bg-surface-elevated border border-border text-left transition-colors"
        >
          <div className="h-7 w-7 rounded-lg bg-surface border border-border flex items-center justify-center text-slate-300">
            <OutletIcon className="h-4 w-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-foreground truncate max-w-[150px] sm:max-w-[210px] leading-tight">
              {activeDevice?.customName || (approvedDevices.length > 0 ? 'Select Meter' : 'No Active Meter')}
            </span>
            <span className="font-mono text-[10px] text-muted-foreground leading-tight">
              {activeDeviceId || 'No outlet'}
            </span>
          </div>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground ml-1" />
        </button>

        {isOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setIsOpen(false)}
            />
            <div className="absolute left-0 mt-2 w-72 rounded-xl bg-surface border border-border shadow-xl z-50 p-2 overflow-hidden">
              <div className="px-3 py-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Approved Outlets
              </div>
              <div className="space-y-1 mt-1 max-h-60 overflow-y-auto">
                {approvedDevices.length === 0 && (
                  <div className="px-3 py-2 text-xs text-muted-foreground italic">
                    No approved outlets
                  </div>
                )}
                {approvedDevices.map((device) => {
                  const isSelected = device.deviceId === activeDeviceId;
                  return (
                    <button
                      key={device.deviceId}
                      onClick={() => {
                        setActiveDeviceId(device.deviceId);
                        setIsOpen(false);
                      }}
                      className={`w-full flex items-center justify-between p-2.5 rounded-lg text-left transition-colors ${
                        isSelected
                          ? 'bg-primary/10 border border-primary/30 text-primary'
                          : 'hover:bg-surface-elevated text-foreground'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <OutletIcon className="h-4 w-4 text-muted-foreground shrink-0" />
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-medium truncate">{device.customName}</span>
                          <span className="font-mono text-[10px] text-muted-foreground truncate">
                            {device.deviceId} · {device.locationTag || 'Wall Outlet'}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ml-2 ${
                          device.isOnline ? 'bg-emerald-neon' : 'bg-muted-foreground'
                        }`}
                        title={device.isOnline ? 'Online' : 'Offline'}
                      />
                    </button>
                  );
                })}

                {pendingDevices.length > 0 && (
                  <>
                    <div className="px-3 pt-3 pb-1 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider border-t border-border mt-2">
                      Waiting for Approval
                    </div>
                    {pendingDevices.map((pending) => (
                      <div
                        key={pending.deviceId}
                        className="w-full flex items-center justify-between p-2.5 rounded-lg text-left opacity-60 cursor-not-allowed bg-surface-elevated/40"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                          <div className="flex flex-col min-w-0">
                            <span className="font-mono text-xs text-foreground truncate">
                              {pending.deviceId}
                            </span>
                            <span className="text-[10px] text-amber-500 font-medium">
                              Waiting for owner approval
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30 shrink-0">
                          Pending
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>

              <div className="mt-2 pt-2 border-t border-border">
                <button
                  onClick={() => {
                    setIsOpen(false);
                    setShowJoinModal(true);
                  }}
                  className="w-full flex items-center gap-2 p-2 rounded-lg text-xs font-medium text-primary hover:bg-primary/10 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Join New Outlet
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <JoinDeviceModal
        isOpen={showJoinModal}
        onClose={() => setShowJoinModal(false)}
        onSuccess={() => {
          refetchDevices();
        }}
      />
    </>
  );
}
