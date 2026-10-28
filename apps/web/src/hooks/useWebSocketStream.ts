import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SmartMeterWsClient,
  WsAlertEvent,
  WsConnectionStatus,
  WsReadingPayload,
  WsWaveformPayload,
} from '@smartmeter/shared';
import { mockWsManager } from '../mocks/mockWebSocket';
import { IS_MOCK_MODE, WS_BASE_URL } from '../lib/config';

const isMock = IS_MOCK_MODE;

export type TrendDirection = 'UP' | 'DOWN' | 'FLAT';

export interface MetricTrend {
  direction: TrendDirection;
  delta: number;
}

export interface MetricTrends {
  vRms: MetricTrend;
  iRms: MetricTrend;
  frequencyHz: MetricTrend;
  activePowerW: MetricTrend;
  reactivePowerVar: MetricTrend;
  apparentPowerVa: MetricTrend;
  powerFactor: MetricTrend;
  activeEnergyKwh: MetricTrend;
  reactiveEnergyKvarh: MetricTrend;
}

const defaultTrend: MetricTrend = { direction: 'FLAT', delta: 0 };

export const defaultTrends: MetricTrends = {
  vRms: defaultTrend,
  iRms: defaultTrend,
  frequencyHz: defaultTrend,
  activePowerW: defaultTrend,
  reactivePowerVar: defaultTrend,
  apparentPowerVa: defaultTrend,
  powerFactor: defaultTrend,
  activeEnergyKwh: defaultTrend,
  reactiveEnergyKvarh: defaultTrend,
};

function computeTrend(current: number, previous?: number, threshold = 0.001): MetricTrend {
  if (previous === undefined || Number.isNaN(previous)) {
    return { direction: 'FLAT', delta: 0 };
  }
  const delta = current - previous;
  if (Math.abs(delta) < threshold) {
    return { direction: 'FLAT', delta: 0 };
  }
  return {
    direction: delta > 0 ? 'UP' : 'DOWN',
    delta,
  };
}

export function useWebSocketStream(activeDeviceId: string) {
  const [status, setStatus] = useState<WsConnectionStatus>('CONNECTING');
  const [reading, setReading] = useState<WsReadingPayload | null>(null);
  const [waveform, setWaveform] = useState<WsWaveformPayload | null>(null);
  const [lastAlert, setLastAlert] = useState<WsAlertEvent | null>(null);
  const [lastUpdatedSecondsAgo, setLastUpdatedSecondsAgo] = useState<number>(0);
  const [isStale, setIsStale] = useState<boolean>(false);
  const [trends, setTrends] = useState<MetricTrends>(defaultTrends);

  const prevReadingRef = useRef<WsReadingPayload | null>(null);
  const lastPacketTimeRef = useRef<number>(Date.now());
  const clientRef = useRef<SmartMeterWsClient | null>(null);

  // Ingest reading and compute trends
  const handleReading = useCallback((payload: WsReadingPayload) => {
    lastPacketTimeRef.current = Date.now();
    setLastUpdatedSecondsAgo(0);
    setIsStale(false);

    const prev = prevReadingRef.current;
    if (prev) {
      setTrends({
        vRms: computeTrend(payload.vRms, prev.vRms, 0.05),
        iRms: computeTrend(payload.iRms, prev.iRms, 0.01),
        frequencyHz: computeTrend(payload.frequencyHz, prev.frequencyHz, 0.01),
        activePowerW: computeTrend(payload.activePowerW, prev.activePowerW, 1.0),
        reactivePowerVar: computeTrend(payload.reactivePowerVar, prev.reactivePowerVar, 1.0),
        apparentPowerVa: computeTrend(payload.apparentPowerVa, prev.apparentPowerVa, 1.0),
        powerFactor: computeTrend(payload.powerFactor, prev.powerFactor, 0.005),
        activeEnergyKwh: computeTrend(payload.activeEnergyKwh, prev.activeEnergyKwh, 0.0001),
        reactiveEnergyKvarh: computeTrend(payload.reactiveEnergyKvarh, prev.reactiveEnergyKvarh, 0.0001),
      });
    }

    prevReadingRef.current = payload;
    setReading(payload);
  }, []);

  // Stale data check ticker (runs every 1 second)
  useEffect(() => {
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - lastPacketTimeRef.current) / 1000);
      setLastUpdatedSecondsAgo(elapsed);
      if (elapsed > 3) {
        setIsStale(true);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Subscription lifecycle
  useEffect(() => {
    if (!activeDeviceId) return;

    if (isMock) {
      setStatus('CONNECTED');
      mockWsManager.send({
        type: 'subscribe',
        deviceId: activeDeviceId,
        channels: ['telemetry', 'waveform', 'device_status', 'alert'],
      });

      const unsubscribe = mockWsManager.subscribe((event) => {
        if ('deviceId' in event && event.deviceId !== activeDeviceId) return;
        if (event.event === 'reading') {
          handleReading(event.payload);
        } else if (event.event === 'waveform') {
          setWaveform(event.payload);
        } else if (event.event === 'alert') {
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
        onStatusChange: (s) => setStatus(s),
        onReading: (e) => {
          if (e.deviceId === activeDeviceId) handleReading(e.payload);
        },
        onWaveform: (e) => {
          if (e.deviceId === activeDeviceId) setWaveform(e.payload);
        },
        onAlert: (e) => {
          if (e.deviceId === activeDeviceId) setLastAlert(e);
        },
      });

      clientRef.current = client;
      client.connect();
      client.subscribe(activeDeviceId);

      return () => {
        client.disconnect();
        clientRef.current = null;
      };
    }
  }, [activeDeviceId, handleReading]);

  const requestWaveform = useCallback(() => {
    if (isMock) {
      mockWsManager.send({
        type: 'request_waveform',
        deviceId: activeDeviceId,
      });
    } else {
      clientRef.current?.requestWaveform(activeDeviceId);
    }
  }, [activeDeviceId]);

  const setScenario = useCallback((scenario: 'HEATER' | 'LOW_PF' | 'HEAVY_3_5KW' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE') => {
    if (isMock) {
      mockWsManager.setScenario(scenario);
    }
  }, []);

  return {
    status,
    reading,
    waveform,
    lastAlert,
    lastUpdatedSecondsAgo,
    isStale,
    trends,
    requestWaveform,
    setScenario,
    isMock,
  };
}
