import React, { useState } from 'react';
import { useDevice } from '../../context/DeviceContext';
import { ChevronDown, Plus } from 'lucide-react';
import { OutletIcon } from '../ui/OutletIcon';
import { useNavigate } from 'react-router-dom';

export function DeviceSwitcher() {
  const { devices, activeDevice, activeDeviceId, setActiveDeviceId } = useDevice();
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();

  return (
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
            {activeDevice?.customName || 'Select Meter'}
          </span>
          <span className="font-mono text-[10px] text-muted-foreground leading-tight">
            {activeDeviceId}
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
              Claimed Outlets
            </div>
            <div className="space-y-1 mt-1 max-h-60 overflow-y-auto">
              {devices.map((device) => {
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
                    <div className="flex items-center gap-2.5">
                      <OutletIcon className="h-4 w-4 text-muted-foreground" />
                      <div className="flex flex-col">
                        <span className="text-xs font-medium">{device.customName}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {device.deviceId} · {device.locationTag || 'Wall Outlet'}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`h-2 w-2 rounded-full ${
                        device.isOnline ? 'bg-emerald-neon' : 'bg-muted-foreground'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <div className="mt-2 pt-2 border-t border-border">
              <button
                onClick={() => {
                  setIsOpen(false);
                  navigate('/devices');
                }}
                className="w-full flex items-center gap-2 p-2 rounded-lg text-xs font-medium text-primary hover:bg-primary/10 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Claim New Meter
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
