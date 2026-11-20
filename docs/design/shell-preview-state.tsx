import React, { createContext, useContext, useEffect, useState } from 'react';
import type { AlertEvent, Device, MeterTelemetry } from '@smartmeter/shared';
import type { WsConnectionStatus } from '../../apps/web/src/lib/wsClient';

// This module is aliased only by the standalone preview build, never by the app.
const sampleDevices: Device[] = [
  { deviceId: 'aabbccddee01', customName: 'Lab bench outlet', locationTag: 'Electrical engineering lab', isOnline: true, relayState: 'ON', memberRole: 'owner' },
  { deviceId: 'aabbccddee02', customName: 'Library outlet', locationTag: 'Study area', isOnline: false, relayState: 'OFF', memberRole: 'member' },
];
let sampleAlerts: AlertEvent[] = [];
const PreviewContext = createContext<any>(null);

export function ShellPreviewProvider({ children }: { children: React.ReactNode }) {
  const [activeDeviceId, setActiveDeviceId] = useState(sampleDevices[0].deviceId);
  const [status, setStatus] = useState<WsConnectionStatus>('LIVE');
  const [voltage, setVoltage] = useState(230.4);
  const [scenario, setScenario] = useState('HEATER');
  const [signedOut, setSignedOut] = useState(false);
  const [admin, setAdmin] = useState(false);
  const activeDevice = sampleDevices.find(device => device.deviceId === activeDeviceId)!;
  const reading: MeterTelemetry = {
    deviceId: activeDeviceId, timestamp: '2026-11-15T08:00:00Z', seq: 1,
    vRms: voltage, iRms: 1.1, frequencyHz: 50.02, activePowerW: 253.44,
    apparentPowerVa: 253.44, reactivePowerVar: 0, powerFactor: 1,
    activeEnergyKwh: 1.23, reactiveEnergyKvarh: 0, relayState: activeDevice.relayState, gridStatus: 'NORMAL',
  };
  useEffect(() => {
    const updateReading = () => setVoltage(value => value + 1);
    window.addEventListener('vf-preview-reading', updateReading);
    return () => window.removeEventListener('vf-preview-reading', updateReading);
  }, []);
  const value = {
    auth: { isAdmin: admin, isAuthenticated: true, user: { email: 'preview@example.com', user_metadata: { full_name: 'Preview member' } }, logout: () => setSignedOut(true) },
    device: { devices: sampleDevices, approvedDevices: sampleDevices, pendingDevices: [{ deviceId: 'aabbccddee03', memberStatus: 'pending' }], activeDeviceId, activeDevice, setActiveDeviceId, isLoading: false, error: null, refetchDevices: async () => {}, hasApprovedDevice: true },
    ws: { connectionStatus: status, reading, relayState: activeDevice.relayState, isDeviceOnline: activeDevice.isOnline, setScenario, rollingBuffer: [] },
    controls: { status, setStatus, scenario, signedOut, admin, setAdmin, addAlert: () => {
      sampleAlerts = [{ eventId: 'preview-event', deviceId: activeDeviceId, ruleId: 'preview-rule', metric: 'VOLTAGE', triggerValue: 204, threshold: 207, message: 'Sample voltage event for the selected outlet.', status: 'ACTIVE', severity: 'WARNING', triggeredAt: reading.timestamp }];
    } },
  };
  return <PreviewContext.Provider value={value}>{children}</PreviewContext.Provider>;
}

export const useAuth = () => useContext(PreviewContext).auth;
export const useDevice = () => useContext(PreviewContext).device;
export const useWebSocket = () => useContext(PreviewContext).ws;
export const usePreviewControls = () => useContext(PreviewContext).controls;
export const usePendingOwnerRequests = () => 2;
export const api = { alerts: {
  listEvents: async ({ deviceId }: { deviceId: string }) => sampleAlerts.filter(event => event.deviceId === deviceId),
  acknowledgeEvent: async (eventId: string) => { sampleAlerts = sampleAlerts.map(event => event.eventId === eventId ? { ...event, status: 'ACKNOWLEDGED' } : event); },
} };
