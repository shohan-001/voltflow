import { useEffect, useRef, useState } from 'react';
import { MeterTelemetry } from '@smartmeter/shared';
import { useWebSocket } from '../context/WebSocketContext';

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

export function useWebSocketStream(activeDeviceId?: string) {
  const ws = useWebSocket();
  const [trends, setTrends] = useState<MetricTrends>(defaultTrends);
  const [lastUpdatedSecondsAgo, setLastUpdatedSecondsAgo] = useState<number>(0);

  const prevReadingRef = useRef<MeterTelemetry | null>(null);
  const lastPacketTimeRef = useRef<number | null>(null);

  // Reset per-device timing and trend refs whenever the active device changes
  useEffect(() => {
    prevReadingRef.current = null;
    lastPacketTimeRef.current = null;
    setLastUpdatedSecondsAgo(0);
    setTrends(defaultTrends);
  }, [activeDeviceId]);

  // When reading updates, calculate trends and update packet timestamp
  useEffect(() => {
    if (ws.reading) {
      lastPacketTimeRef.current = Date.now();
      setLastUpdatedSecondsAgo(0);

      const prev = prevReadingRef.current;
      if (prev && prev.deviceId === ws.reading.deviceId) {
        setTrends({
          vRms: computeTrend(ws.reading.vRms, prev.vRms, 0.05),
          iRms: computeTrend(ws.reading.iRms, prev.iRms, 0.01),
          frequencyHz: computeTrend(ws.reading.frequencyHz, prev.frequencyHz, 0.01),
          activePowerW: computeTrend(ws.reading.activePowerW, prev.activePowerW, 1.0),
          reactivePowerVar: computeTrend(ws.reading.reactivePowerVar, prev.reactivePowerVar, 1.0),
          apparentPowerVa: computeTrend(ws.reading.apparentPowerVa, prev.apparentPowerVa, 1.0),
          powerFactor: computeTrend(ws.reading.powerFactor, prev.powerFactor, 0.005),
          activeEnergyKwh: computeTrend(ws.reading.activeEnergyKwh, prev.activeEnergyKwh, 0.0001),
          reactiveEnergyKvarh: computeTrend(ws.reading.reactiveEnergyKvarh, prev.reactiveEnergyKvarh, 0.0001),
        });
      }
      prevReadingRef.current = ws.reading;
    } else {
      prevReadingRef.current = null;
      lastPacketTimeRef.current = null;
      setLastUpdatedSecondsAgo(0);
      setTrends(defaultTrends);
    }
  }, [ws.reading]);

  // 1-second ticker to update lastUpdatedSecondsAgo
  useEffect(() => {
    const timer = setInterval(() => {
      if (lastPacketTimeRef.current) {
        const diffSec = Math.floor((Date.now() - lastPacketTimeRef.current) / 1000);
        setLastUpdatedSecondsAgo(diffSec);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const isStale = ws.connectionStatus === 'NO_DATA' || lastUpdatedSecondsAgo >= 12;

  return {
    connectionStatus: ws.connectionStatus,
    status: ws.connectionStatus,
    reading: ws.reading,
    serverTime: ws.serverTime,
    relayState: ws.relayState,
    isDeviceOnline: ws.isDeviceOnline,
    lastSeenAt: ws.lastSeenAt,
    lastTelemetryAt: ws.lastTelemetryAt,
    rollingBuffer: ws.rollingBuffer,
    lastUpdatedSecondsAgo,
    isStale,
    trends,
    accessRevokedDeviceId: ws.accessRevokedDeviceId,
    clearAccessRevoked: ws.clearAccessRevoked,
    setScenario: ws.setScenario,
  };
}
