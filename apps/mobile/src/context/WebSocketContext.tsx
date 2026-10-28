import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import {
  GridStatus,
  RelayState,
  SmartMeterWsClient,
  WsAlertEvent,
  WsReadingPayload,
  WsWaveformPayload,
} from '@smartmeter/shared';
import { useDevice } from './DeviceContext';
import { generateWaveform } from '../api/mobileMock';
import { isMobileMock } from '../api/mobileApi';

interface WebSocketContextValue {
  status: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';
  reading: WsReadingPayload | null;
  waveform: WsWaveformPayload | null;
  lastAlert: WsAlertEvent | null;
  requestWaveform: () => void;
  setScenario: (s: 'HEATER' | 'LOW_PF' | 'HEAVY_3_5KW' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE') => void;
}

const WebSocketContext = createContext<WebSocketContextValue | undefined>(undefined);

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const { activeDeviceId, activeDevice } = useDevice();
  const [status, setStatus] = useState<'CONNECTED' | 'CONNECTING' | 'DISCONNECTED'>('CONNECTING');
  const [reading, setReading] = useState<WsReadingPayload | null>(null);
  const [waveform, setWaveform] = useState<WsWaveformPayload | null>(null);
  const [lastAlert, setLastAlert] = useState<WsAlertEvent | null>(null);

  const scenarioRef = useRef<'HEATER' | 'LOW_PF' | 'HEAVY_3_5KW' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE'>('HEATER');
  const seqRef = useRef(10200);
  const energyKwhRef = useRef(15.421);
  const energyKvarhRef = useRef(0.2315);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  // Emit 1 Hz mock packet
  const emitMockReading = () => {
    seqRef.current++;
    const isRelayOn = activeDevice ? activeDevice.relayState === 'ON' : true;

    let vRms = 230.15 + (Math.random() - 0.5) * 0.4;
    let iRms = isRelayOn ? 5.22 + (Math.random() - 0.5) * 0.05 : 0;
    let pf = 0.999;
    let activeW = isRelayOn ? 1200.18 : 0;
    let reactiveVar = isRelayOn ? 18.25 : 0;
    let apparentVa = isRelayOn ? 1201.38 : 0;
    let freq = 50.0 + (Math.random() - 0.5) * 0.02;
    let gridStatus: GridStatus = 'NORMAL';

    switch (scenarioRef.current) {
      case 'HEAVY_3_5KW':
        vRms = 226.4;
        iRms = isRelayOn ? 15.52 : 0;
        pf = 0.996;
        activeW = isRelayOn ? 3501.2 : 0;
        reactiveVar = isRelayOn ? 175.5 : 0;
        apparentVa = isRelayOn ? 3513.73 : 0;
        break;
      case 'LOW_PF':
        vRms = 231.2;
        iRms = isRelayOn ? 2.105 : 0;
        pf = 0.381;
        activeW = isRelayOn ? 185.4 : 0;
        reactiveVar = isRelayOn ? 449.85 : 0;
        apparentVa = isRelayOn ? 486.68 : 0;
        break;
      case 'VOLTAGE_SAG':
        vRms = 174.5;
        iRms = isRelayOn ? 4.85 : 0;
        pf = 0.733;
        activeW = isRelayOn ? 620.5 : 0;
        reactiveVar = isRelayOn ? 574.1 : 0;
        apparentVa = isRelayOn ? 846.33 : 0;
        freq = 49.12;
        gridStatus = 'VOLTAGE_SAG';
        break;
      case 'VOLTAGE_SURGE':
        vRms = 269.8;
        iRms = isRelayOn ? 3.12 : 0;
        pf = 0.981;
        activeW = isRelayOn ? 825.4 : 0;
        reactiveVar = isRelayOn ? 160.2 : 0;
        apparentVa = isRelayOn ? 841.78 : 0;
        freq = 50.45;
        gridStatus = 'VOLTAGE_SURGE';
        break;
    }

    if (isRelayOn) {
      energyKwhRef.current += (activeW / 3600) / 1000;
      energyKvarhRef.current += (Math.abs(reactiveVar) / 3600) / 1000;
    }

    setReading({
      seq: seqRef.current,
      vRms: Number(vRms.toFixed(2)),
      iRms: Number(iRms.toFixed(3)),
      frequencyHz: Number(freq.toFixed(2)),
      activePowerW: Number(activeW.toFixed(2)),
      reactivePowerVar: Number(reactiveVar.toFixed(2)),
      apparentPowerVa: Number(apparentVa.toFixed(2)),
      powerFactor: Number(pf.toFixed(3)),
      activeEnergyKwh: Number(energyKwhRef.current.toFixed(4)),
      reactiveEnergyKvarh: Number(energyKvarhRef.current.toFixed(4)),
      relayState: isRelayOn ? 'ON' : 'OFF',
      gridStatus,
      wifiRssi: -58,
    });
  };

  const startStream = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setStatus('CONNECTED');
    emitMockReading();
    setWaveform(generateWaveform(activeDeviceId));

    timerRef.current = setInterval(() => {
      emitMockReading();
      // Waveform every 5s
      if (seqRef.current % 5 === 0) {
        setWaveform(generateWaveform(activeDeviceId));
      }
    }, 1000);
  };

  const stopStream = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  // AppState Background & Foreground Lifecycle Resumption
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (
        appStateRef.current.match(/inactive|background/) &&
        nextAppState === 'active'
      ) {
        // App returned to foreground: immediately resume and refresh live stream
        startStream();
      } else if (nextAppState.match(/inactive|background/)) {
        // App went to background: pause heavy interval rendering to save battery
        stopStream();
      }
      appStateRef.current = nextAppState;
    });

    return () => {
      subscription.remove();
    };
  }, [activeDeviceId, activeDevice]);

  // Active Device Change
  useEffect(() => {
    startStream();
    return () => stopStream();
  }, [activeDeviceId, activeDevice]);

  const requestWaveform = () => {
    setWaveform(generateWaveform(activeDeviceId));
  };

  const setScenario = (s: 'HEATER' | 'LOW_PF' | 'HEAVY_3_5KW' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE') => {
    scenarioRef.current = s;
    emitMockReading();
    setWaveform(generateWaveform(activeDeviceId));
  };

  return (
    <WebSocketContext.Provider
      value={{
        status,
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
