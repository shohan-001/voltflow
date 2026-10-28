import React, { createContext, useContext, useEffect, useState } from 'react';
import { Device, RelayState } from '@smartmeter/shared';
import { api } from '../lib/api';

const STORAGE_KEY = 'smart_meter_active_device_id';

interface DeviceContextValue {
  devices: Device[];
  activeDevice: Device | null;
  activeDeviceId: string;
  setActiveDeviceId: (id: string) => void;
  isLoading: boolean;
  error: string | null;
  refetchDevices: () => Promise<void>;
  toggleActiveRelay: () => Promise<void>;
}

const DeviceContext = createContext<DeviceContextValue | undefined>(undefined);

export function DeviceProvider({ children }: { children: React.ReactNode }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [activeDeviceId, setActiveDeviceIdState] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY) || 'A0B7651234AB';
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const setActiveDeviceId = (id: string) => {
    setActiveDeviceIdState(id);
    localStorage.setItem(STORAGE_KEY, id);
  };

  const fetchDevices = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await api.devices.list();
      setDevices(data);

      const savedId = localStorage.getItem(STORAGE_KEY);
      if (savedId && data.some((d) => d.deviceId === savedId)) {
        setActiveDeviceIdState(savedId);
      } else if (data.length > 0) {
        setActiveDeviceId(data[0].deviceId);
      }
    } catch (err: unknown) {
      console.error('Failed to fetch devices:', err);
      setError(err instanceof Error ? err.message : 'Failed to load device list');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDevices();
  }, []);

  const activeDevice = devices.find((d) => d.deviceId === activeDeviceId) || null;

  const toggleActiveRelay = async () => {
    if (!activeDevice) return;
    const nextState: RelayState = activeDevice.relayState === 'ON' ? 'OFF' : 'ON';

    // Optimistic update
    setDevices((prev) =>
      prev.map((d) =>
        d.deviceId === activeDevice.deviceId ? { ...d, relayState: nextState } : d
      )
    );

    try {
      await api.devices.setRelay(activeDevice.deviceId, { relayState: nextState });
    } catch (err) {
      console.error('Failed to toggle relay:', err);
      // Revert on failure
      fetchDevices();
    }
  };

  return (
    <DeviceContext.Provider
      value={{
        devices,
        activeDevice,
        activeDeviceId,
        setActiveDeviceId,
        isLoading,
        error,
        refetchDevices: fetchDevices,
        toggleActiveRelay,
      }}
    >
      {children}
    </DeviceContext.Provider>
  );
}

export function useDevice() {
  const context = useContext(DeviceContext);
  if (!context) {
    throw new Error('useDevice must be used within a DeviceProvider');
  }
  return context;
}
