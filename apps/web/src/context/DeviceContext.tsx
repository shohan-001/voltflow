import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Device, MinimalDeviceMembership, RelayState, UserDevice } from '@smartmeter/shared';
import { api, isAuthUnavailableError } from '../lib/api';
import { useAuth } from './AuthContext';

const STORAGE_KEY = 'smart_meter_active_device_id';

interface DeviceContextValue {
  devices: UserDevice[];
  approvedDevices: Device[];
  pendingDevices: MinimalDeviceMembership[];
  hasApprovedDevice: boolean;
  activeDevice: Device | null;
  activeDeviceId: string;
  setActiveDeviceId: (id: string) => void;
  isLoading: boolean;
  error: string | null;
  pendingNotice: string | null;
  clearPendingNotice: () => void;
  refetchDevices: () => Promise<void>;
  toggleActiveRelay: () => Promise<void>;
}

const DeviceContext = createContext<DeviceContextValue | undefined>(undefined);

export function DeviceProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [devices, setDevices] = useState<UserDevice[]>([]);
  const [activeDeviceId, setActiveDeviceIdState] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY) || '';
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);

  const prevPendingIdsRef = React.useRef<Set<string>>(new Set());
  const fetchSeqRef = useRef<number>(0);
  const isAuthenticatedRef = useRef<boolean>(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;

  const setActiveDeviceId = useCallback((id: string) => {
    setActiveDeviceIdState(id);
    if (id) {
      localStorage.setItem(STORAGE_KEY, id);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const fetchDevices = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    if (!isAuthenticated) {
      setDevices([]);
      setActiveDeviceId('');
      setIsLoading(false);
      prevPendingIdsRef.current.clear();
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const data = (await api.devices.list()) as UserDevice[];
      if (seq !== fetchSeqRef.current || !isAuthenticatedRef.current) {
        return;
      }
      setDevices(data);

      const approved = data.filter(
        (d): d is Device => !d.memberStatus || d.memberStatus === 'approved'
      );
      const pending = data.filter(
        (d): d is MinimalDeviceMembership => d.memberStatus === 'pending'
      );

      // Check if any previously pending device has now become approved
      if (prevPendingIdsRef.current.size > 0) {
        const newlyApproved = approved.filter((d) =>
          prevPendingIdsRef.current.has(d.deviceId.toLowerCase())
        );
        if (newlyApproved.length > 0) {
          const names = newlyApproved.map((d) => d.customName || d.deviceId).join(', ');
          setPendingNotice(`Your membership request for outlet ${names} has been approved!`);
        }
      }

      // Record current pending IDs
      prevPendingIdsRef.current = new Set(pending.map((p) => p.deviceId.toLowerCase()));

      const savedId = localStorage.getItem(STORAGE_KEY);

      if (savedId && approved.some((d) => d.deviceId.toLowerCase() === savedId.toLowerCase())) {
        const matched = approved.find((d) => d.deviceId.toLowerCase() === savedId.toLowerCase())!;
        setActiveDeviceId(matched.deviceId);
      } else if (approved.length > 0) {
        setActiveDeviceId(approved[0].deviceId);
      } else {
        setActiveDeviceId('');
      }
    } catch (err: unknown) {
      if (seq !== fetchSeqRef.current || !isAuthenticatedRef.current) {
        return;
      }
      console.error('Failed to fetch devices:', err);
      if (isAuthUnavailableError(err)) {
        setError('Service temporarily unavailable, retrying...');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load device list');
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [isAuthenticated, setActiveDeviceId]);

  useEffect(() => {
    fetchDevices();
    return () => {
      fetchSeqRef.current++;
    };
  }, [fetchDevices]);

  const approvedDevices = devices.filter(
    (d): d is Device => !d.memberStatus || d.memberStatus === 'approved'
  );
  const pendingDevices = devices.filter(
    (d): d is MinimalDeviceMembership => d.memberStatus === 'pending'
  );
  const hasApprovedDevice = approvedDevices.length > 0;
  const activeDevice =
    approvedDevices.find((d) => d.deviceId.toLowerCase() === activeDeviceId.toLowerCase()) || null;

  // Polling every 30s while user has pending devices and tab is visible
  useEffect(() => {
    if (!isAuthenticated || pendingDevices.length === 0) return;

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        fetchDevices();
      }
    }, 30000);

    return () => clearInterval(timer);
  }, [isAuthenticated, pendingDevices.length, fetchDevices]);

  const toggleActiveRelay = async () => {
    if (!activeDevice) return;
    const nextState: RelayState = activeDevice.relayState === 'ON' ? 'OFF' : 'ON';

    try {
      await api.devices.setRelay(activeDevice.deviceId, { relayState: nextState });
      await fetchDevices();
    } catch (err) {
      console.error('Failed to toggle relay:', err);
      await fetchDevices();
    }
  };

  return (
    <DeviceContext.Provider
      value={{
        devices,
        approvedDevices,
        pendingDevices,
        hasApprovedDevice,
        activeDevice,
        activeDeviceId,
        setActiveDeviceId,
        isLoading,
        error,
        pendingNotice,
        clearPendingNotice: () => setPendingNotice(null),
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
