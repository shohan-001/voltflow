import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { MeterTelemetry, RelayState } from '@smartmeter/shared';
import { useAuth } from './AuthContext';
import { useDevice } from './DeviceContext';
import { IS_MOCK_MODE, WS_BASE_URL } from '../lib/config';
import { defaultRefreshSession, markSessionExpiredNotice } from '../lib/api';
import { supabase } from '../lib/supabase';
import { mockWsManager } from '../mocks/mockWebSocket';
import { RollingTelemetryPoint, VoltFlowWsClient, WsConnectionStatus } from '../lib/wsClient';

export interface WebSocketContextValue {
  connectionStatus: WsConnectionStatus;
  reading: MeterTelemetry | null;
  serverTime: string | null;
  relayState: RelayState | null;
  isDeviceOnline: boolean;
  lastSeenAt: string | null;
  lastTelemetryAt: string | null;
  rollingBuffer: RollingTelemetryPoint[];
  accessRevokedDeviceId: string | null;
  latestAlert: { deviceId: string; alert: import('@smartmeter/shared').AlertEventItem } | null;
  clearAccessRevoked: () => void;
  setScenario: (scenario: 'HEATER' | 'LOW_PF' | 'HEAVY_3_5KW' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE') => void;
}

const WebSocketContext = createContext<WebSocketContextValue | undefined>(undefined);

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, logout } = useAuth();
  const { activeDeviceId, hasApprovedDevice } = useDevice();

  const [connectionStatus, setConnectionStatus] = useState<WsConnectionStatus>('CONNECTING');
  const [reading, setReading] = useState<MeterTelemetry | null>(null);
  const [serverTime, setServerTime] = useState<string | null>(null);
  const [relayState, setRelayState] = useState<RelayState | null>(null);
  const [isDeviceOnline, setIsDeviceOnline] = useState<boolean>(true);
  const [lastSeenAt, setLastSeenAt] = useState<string | null>(null);
  const [lastTelemetryAt, setLastTelemetryAt] = useState<string | null>(null);
  const [accessRevokedDeviceId, setAccessRevokedDeviceId] = useState<string | null>(null);
  const [latestAlert, setLatestAlert] = useState<{
    deviceId: string;
    alert: import('@smartmeter/shared').AlertEventItem;
  } | null>(null);

  const clientRef = useRef<VoltFlowWsClient | null>(null);
  const activeDeviceIdRef = useRef<string>(activeDeviceId);
  activeDeviceIdRef.current = activeDeviceId;

  // Clear reading when switching devices
  useEffect(() => {
    activeDeviceIdRef.current = activeDeviceId;
    setReading(null);
    setServerTime(null);
    setRelayState(null);
    setIsDeviceOnline(true);
    setLastSeenAt(null);
    setLastTelemetryAt(null);
    setAccessRevokedDeviceId(null);
  }, [activeDeviceId]);

  // Mock Mode subscription
  useEffect(() => {
    if (!IS_MOCK_MODE || !isAuthenticated || !activeDeviceId) return;

    setConnectionStatus('LIVE');

    const unsubscribe = mockWsManager.subscribe((event) => {
      if (event.event === 'reading' && event.deviceId.toLowerCase() === activeDeviceId.toLowerCase()) {
        const p = event.payload;
        const mockTelemetry: MeterTelemetry = {
          deviceId: event.deviceId,
          timestamp: (event as any).timestamp || new Date().toISOString(),
          seq: p.seq ?? 0,
          vRms: p.vRms,
          iRms: p.iRms,
          frequencyHz: p.frequencyHz,
          activePowerW: p.activePowerW,
          apparentPowerVa: p.apparentPowerVa,
          reactivePowerVar: Math.abs(p.reactivePowerVar),
          powerFactor: Math.abs(p.powerFactor),
          activeEnergyKwh: p.activeEnergyKwh,
          reactiveEnergyKvarh: p.reactiveEnergyKvarh,
          relayState: p.relayState || 'ON',
          gridStatus: p.gridStatus || 'NORMAL',
        };
        setReading(mockTelemetry);
        setServerTime(new Date().toISOString());
        setRelayState(p.relayState || 'ON');
      }
    });

    mockWsManager.send({
      type: 'subscribe',
      deviceId: activeDeviceId,
      channels: ['telemetry', 'device_status', 'alert'],
    });

    return () => {
      unsubscribe();
      mockWsManager.send({
        type: 'unsubscribe',
        deviceId: activeDeviceId,
      });
    };
  }, [isAuthenticated, activeDeviceId]);

  // Main client lifecycle (Real Mode)
  useEffect(() => {
    if (IS_MOCK_MODE) return;

    if (!isAuthenticated) {
      if (clientRef.current) {
        clientRef.current.dispose();
        clientRef.current = null;
      }
      setConnectionStatus('DISCONNECTED');
      setReading(null);
      return;
    }

    // Real Mode: single VoltFlowWsClient
    const wsUrl = WS_BASE_URL || 'ws://localhost:4000/api/v1/ws';

    const client = new VoltFlowWsClient({
      url: wsUrl,
      getToken: async () => {
        const { data } = await supabase.auth.getSession();
        return data.session?.access_token ?? null;
      },
      onTelemetry: (devId, telemetry, sTime) => {
        if (devId.toLowerCase() === activeDeviceIdRef.current.toLowerCase()) {
          setReading(telemetry);
          setServerTime(sTime);
          setRelayState(telemetry.relayState);
          setIsDeviceOnline(true);
          setLastSeenAt(sTime);
          setLastTelemetryAt(telemetry.timestamp || sTime);
        }
      },
      onDeviceStatus: (devId, online, _ts, meta) => {
        if (devId.toLowerCase() === activeDeviceIdRef.current.toLowerCase()) {
          setIsDeviceOnline(online);
          if (meta?.lastSeenAt !== undefined) setLastSeenAt(meta.lastSeenAt ?? null);
          if (meta?.lastTelemetryAt !== undefined) setLastTelemetryAt(meta.lastTelemetryAt ?? null);
        }
      },
      onRelayState: (devId, rState) => {
        if (devId.toLowerCase() === activeDeviceIdRef.current.toLowerCase()) {
          setRelayState(rState);
        }
      },
      onAlert: (devId, alertItem) => {
        setLatestAlert({ deviceId: devId, alert: alertItem });
      },
      onStatusChange: (status) => {
        setConnectionStatus(status);
      },
      onAccessRevoked: (devId) => {
        if (devId.toLowerCase() === activeDeviceIdRef.current.toLowerCase()) {
          setAccessRevokedDeviceId(devId);
          setReading(null);
        }
      },
      onAuthError: async () => {
        return defaultRefreshSession();
      },
      onSignOut: () => {
        markSessionExpiredNotice();
        logout();
      },
    });

    clientRef.current = client;
    client.connect();

    if (activeDeviceIdRef.current && hasApprovedDevice) {
      client.subscribe(activeDeviceIdRef.current);
    }

    // Supabase auth subscription for TOKEN_REFRESHED & SIGNED_OUT
    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED' && session?.access_token) {
        client.updateToken(session.access_token);
      } else if (event === 'SIGNED_OUT') {
        client.disconnect();
        setConnectionStatus('DISCONNECTED');
        setReading(null);
      }
    });

    return () => {
      authSub.subscription.unsubscribe();
      client.dispose();
      clientRef.current = null;
    };
  }, [isAuthenticated, logout]);

  // Subscribe / unsubscribe when activeDeviceId changes
  useEffect(() => {
    if (IS_MOCK_MODE || !clientRef.current || !activeDeviceId || !hasApprovedDevice) return;
    clientRef.current.subscribe(activeDeviceId);
  }, [activeDeviceId, hasApprovedDevice]);

  const setScenario = (scenario: 'HEATER' | 'LOW_PF' | 'HEAVY_3_5KW' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE') => {
    if (IS_MOCK_MODE) {
      mockWsManager.setScenario(scenario);
    }
  };

  const rollingBuffer = activeDeviceId && clientRef.current
    ? clientRef.current.getRollingBuffer(activeDeviceId)
    : [];

  return (
    <WebSocketContext.Provider
      value={{
        connectionStatus,
        reading,
        serverTime,
        relayState,
        isDeviceOnline,
        lastSeenAt,
        lastTelemetryAt,
        rollingBuffer,
        accessRevokedDeviceId,
        latestAlert,
        clearAccessRevoked: () => setAccessRevokedDeviceId(null),
        setScenario,
      }}
    >
      {children}
    </WebSocketContext.Provider>
  );
}

export function useWebSocket() {
  const context = useContext(WebSocketContext);
  if (!context) {
    throw new Error('useWebSocket must be used within a WebSocketProvider');
  }
  return context;
}

export function useOptionalWebSocket(): WebSocketContextValue | null {
  return useContext(WebSocketContext) ?? null;
}
