import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  SmartMeterWsClient,
  WsAlertEvent,
  WsConnectionStatus,
  WsReadingPayload,
  WsWaveformPayload,
} from '@smartmeter/shared';
import { useDevice } from './DeviceContext';
import { mockWsManager } from '../mocks/mockWebSocket';
import { IS_MOCK_MODE, WS_BASE_URL } from '../lib/config';

const isMock = IS_MOCK_MODE;

interface WebSocketContextValue {
  connectionStatus: WsConnectionStatus;
  reading: WsReadingPayload | null;
  waveform: WsWaveformPayload | null;
  lastAlert: WsAlertEvent | null;
  requestWaveform: () => void;
  setScenario: (scenario: 'HEATER' | 'LOW_PF' | 'HEAVY_3_5KW' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE') => void;
}

const WebSocketContext = createContext<WebSocketContextValue | undefined>(undefined);

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const { activeDeviceId } = useDevice();
  const [connectionStatus, setConnectionStatus] = useState<WsConnectionStatus>('CONNECTING');
  const [reading, setReading] = useState<WsReadingPayload | null>(null);
  const [waveform, setWaveform] = useState<WsWaveformPayload | null>(null);
  const [lastAlert, setLastAlert] = useState<WsAlertEvent | null>(null);

  useEffect(() => {
    if (!activeDeviceId) return;

    if (isMock) {
      setConnectionStatus('CONNECTED');
      // Subscribe to active device
      mockWsManager.send({
        type: 'subscribe',
        deviceId: activeDeviceId,
        channels: ['telemetry', 'waveform', 'device_status', 'alert'],
      });

      const unsubscribe = mockWsManager.subscribe((event) => {
        if (event.event === 'reading' && event.deviceId === activeDeviceId) {
          setReading(event.payload);
        } else if (event.event === 'waveform' && event.deviceId === activeDeviceId) {
          setWaveform(event.payload);
        } else if (event.event === 'alert' && event.deviceId === activeDeviceId) {
          setLastAlert(event);
        }
      });

      return () => {
        unsubscribe();
        mockWsManager.send({
          type: 'unsubscribe',
          deviceId: activeDeviceId,
        });
      };
    } else {
      const wsUrl = WS_BASE_URL || 'ws://localhost:4000/api/v1/ws';
      const client = new SmartMeterWsClient({
        url: wsUrl,
        getToken: () => localStorage.getItem('access_token'),
        onStatusChange: (s) => setConnectionStatus(s),
        onReading: (e) => {
          if (e.deviceId === activeDeviceId) setReading(e.payload);
        },
        onWaveform: (e) => {
          if (e.deviceId === activeDeviceId) setWaveform(e.payload);
        },
        onAlert: (e) => {
          if (e.deviceId === activeDeviceId) setLastAlert(e);
        },
      });

      client.connect();
      client.subscribe(activeDeviceId);

      return () => {
        client.disconnect();
      };
    }
  }, [activeDeviceId]);

  const requestWaveform = () => {
    if (isMock) {
      mockWsManager.send({
        type: 'request_waveform',
        deviceId: activeDeviceId,
      });
    }
  };

  const setScenario = (scenario: 'HEATER' | 'LOW_PF' | 'HEAVY_3_5KW' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE') => {
    if (isMock) {
      mockWsManager.setScenario(scenario);
    }
  };

  return (
    <WebSocketContext.Provider
      value={{
        connectionStatus,
        reading,
        waveform,
        lastAlert,
        requestWaveform,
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
