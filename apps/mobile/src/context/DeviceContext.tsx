import React, { createContext, useContext, useEffect, useState } from 'react';
import { Device, RelayState } from '@smartmeter/shared';
import { mobileApi } from '../api/mobileApi';

interface DeviceContextValue {
  devices: Device[];
  activeDevice: Device | null;
  activeDeviceId: string;
  setActiveDeviceId: (id: string) => void;
  isLoading: boolean;
  refetchDevices: () => Promise<void>;
  toggleActiveRelay: () => Promise<void>;
}

const DeviceContext = createContext<DeviceContextValue | undefined>(undefined);

export function DeviceProvider({ children }: { children: React.ReactNode }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string>('A0B7651234AB');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchDevices = async () => {
    setIsLoading(true);
    try {
      const data = await mobileApi.devices.list();
      setDevices(data);
      if (data.length > 0 && !data.some((d) => d.deviceId === activeDeviceId)) {
        setActiveDeviceId(data[0].deviceId);
      }
    } catch (e) {
      console.warn('Failed to fetch devices:', e);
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

    // Optimistic UI update
    setDevices((prev) =>
      prev.map((d) =>
        d.deviceId === activeDevice.deviceId ? { ...d, relayState: nextState } : d
      )
    );

    try {
      await mobileApi.devices.setRelay(activeDevice.deviceId, { relayState: nextState });
    } catch {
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
