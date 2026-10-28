import {
  GridStatus,
  RelayState,
  WsAlertEvent,
  WsDeviceStatusEvent,
  WsInboundMessage,
  WsOutboundEvent,
  WsReadingEvent,
  WsWaveformEvent,
} from '@smartmeter/shared';
import { generateWaveform, mockDevices, mockReadings } from './mockData';

export type MockWsListener = (event: WsOutboundEvent) => void;

class MockWebSocketManager {
  private listeners = new Set<MockWsListener>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private waveformTimer: ReturnType<typeof setInterval> | null = null;
  private activeSubscriptions = new Map<string, Set<string>>();
  private simulatedScenario: 'HEATER' | 'LOW_PF' | 'HEAVY_3_5KW' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE' = 'HEATER';
  private seq = 10000;
  private currentVRms = 230.15;
  private currentIRms = 5.22;
  private currentFreq = 50.01;
  private activeEnergy = 15.421;
  private reactiveEnergy = 0.2315;

  constructor() {
    this.startStreaming();
  }

  public subscribe(listener: MockWsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public send(msg: WsInboundMessage): void {
    if (msg.type === 'subscribe') {
      const channels = new Set(msg.channels || ['telemetry', 'device_status', 'alert', 'waveform']);
      this.activeSubscriptions.set(msg.deviceId, channels);

      // Ack
      this.broadcast({
        event: 'subscription_ack',
        deviceId: msg.deviceId,
        timestamp: new Date().toISOString(),
        payload: {
          subscribedChannels: Array.from(channels),
        },
      });

      // Immediate first reading
      this.emitTelemetryForDevice(msg.deviceId);
    } else if (msg.type === 'unsubscribe') {
      this.activeSubscriptions.delete(msg.deviceId);
    } else if (msg.type === 'request_waveform') {
      this.emitWaveformForDevice(msg.deviceId, 'ON_DEMAND');
    } else if (msg.type === 'ping') {
      this.broadcast({
        event: 'pong',
        timestamp: new Date().toISOString(),
      });
    }
  }

  public setScenario(scenario: 'HEATER' | 'LOW_PF' | 'HEAVY_3_5KW' | 'VOLTAGE_SAG' | 'VOLTAGE_SURGE'): void {
    this.simulatedScenario = scenario;
  }

  public toggleRelay(deviceId: string, state: RelayState): void {
    const dev = mockDevices.find((d) => d.deviceId === deviceId);
    if (dev) dev.relayState = state;
    if (mockReadings[deviceId]) {
      mockReadings[deviceId].relayState = state;
      if (state === 'OFF') {
        mockReadings[deviceId].iRms = 0;
        mockReadings[deviceId].activePowerW = 0;
        mockReadings[deviceId].apparentPowerVa = 0;
        mockReadings[deviceId].reactivePowerVar = 0;
      }
    }
  }

  private startStreaming(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.waveformTimer) clearInterval(this.waveformTimer);

    // 1 Hz telemetry stream
    this.timer = setInterval(() => {
      for (const [deviceId, channels] of this.activeSubscriptions.entries()) {
        if (channels.has('telemetry')) {
          this.emitTelemetryForDevice(deviceId);
        }
      }
    }, 1000);

    // Every 5 seconds: periodic waveform capture
    this.waveformTimer = setInterval(() => {
      for (const [deviceId, channels] of this.activeSubscriptions.entries()) {
        if (channels.has('waveform')) {
          this.emitWaveformForDevice(deviceId, 'PERIODIC');
        }
      }
    }, 5000);
  }

  private emitTelemetryForDevice(deviceId: string): void {
    this.seq++;
    const dev = mockDevices.find((d) => d.deviceId === deviceId);
    const isRelayOn = dev ? dev.relayState === 'ON' : true;

    // Small jitter for realism
    const vJitter = (Math.random() - 0.5) * 0.4;
    const iJitter = (Math.random() - 0.5) * 0.05;
    const fJitter = (Math.random() - 0.5) * 0.02;

    let vRms = 230.15 + vJitter;
    let iRms = isRelayOn ? 5.22 + iJitter : 0;
    let pf = 0.999;
    let activeW = isRelayOn ? 1200.18 : 0;
    let reactiveVar = isRelayOn ? 18.25 : 0;
    let apparentVa = isRelayOn ? 1201.38 : 0;
    let freq = 50.0 + fJitter;
    let gridStatus: GridStatus = 'NORMAL';

    switch (this.simulatedScenario) {
      case 'HEAVY_3_5KW':
        vRms = 226.4 + vJitter; // wiring line drop
        iRms = isRelayOn ? 15.52 + iJitter : 0;
        pf = 0.996;
        activeW = isRelayOn ? 3501.2 : 0;
        reactiveVar = isRelayOn ? 175.5 : 0;
        apparentVa = isRelayOn ? 3513.73 : 0;
        gridStatus = 'NORMAL';
        break;
      case 'LOW_PF':
        vRms = 231.2 + vJitter;
        iRms = isRelayOn ? 2.105 + iJitter : 0;
        pf = 0.381;
        activeW = isRelayOn ? 185.4 : 0;
        reactiveVar = isRelayOn ? 449.85 : 0;
        apparentVa = isRelayOn ? 486.68 : 0;
        gridStatus = 'NORMAL';
        break;
      case 'VOLTAGE_SAG':
        vRms = 174.5 + vJitter;
        iRms = isRelayOn ? 4.85 : 0;
        pf = 0.733;
        activeW = isRelayOn ? 620.5 : 0;
        reactiveVar = isRelayOn ? 574.1 : 0;
        apparentVa = isRelayOn ? 846.33 : 0;
        freq = 49.12;
        gridStatus = 'VOLTAGE_SAG';
        break;
      case 'VOLTAGE_SURGE':
        vRms = 269.8 + vJitter;
        iRms = isRelayOn ? 3.12 : 0;
        pf = 0.981;
        activeW = isRelayOn ? 825.4 : 0;
        reactiveVar = isRelayOn ? 160.2 : 0;
        apparentVa = isRelayOn ? 841.78 : 0;
        freq = 50.45;
        gridStatus = 'VOLTAGE_SURGE';
        break;
      case 'HEATER':
      default:
        // Already initialized
        break;
    }

    if (isRelayOn) {
      this.activeEnergy += (activeW / 3600) / 1000;
      this.reactiveEnergy += (Math.abs(reactiveVar) / 3600) / 1000;
    }

    this.currentVRms = vRms;
    this.currentIRms = iRms;
    this.currentFreq = freq;

    const event: WsReadingEvent = {
      event: 'reading',
      deviceId,
      timestamp: new Date().toISOString(),
      payload: {
        seq: this.seq,
        vRms: Number(vRms.toFixed(2)),
        iRms: Number(iRms.toFixed(3)),
        frequencyHz: Number(freq.toFixed(2)),
        activePowerW: Number(activeW.toFixed(2)),
        reactivePowerVar: Number(reactiveVar.toFixed(2)),
        apparentPowerVa: Number(apparentVa.toFixed(2)),
        powerFactor: Number(pf.toFixed(3)),
        activeEnergyKwh: Number(this.activeEnergy.toFixed(4)),
        reactiveEnergyKvarh: Number(this.reactiveEnergy.toFixed(4)),
        relayState: isRelayOn ? 'ON' : 'OFF',
        gridStatus,
        wifiRssi: -58,
      },
    };

    this.broadcast(event);

    // If sag or surge, emit alert event
    if (gridStatus === 'VOLTAGE_SAG' || gridStatus === 'VOLTAGE_SURGE') {
      const alertEv: WsAlertEvent = {
        event: 'alert',
        deviceId,
        timestamp: new Date().toISOString(),
        payload: {
          eventId: crypto.randomUUID(),
          ruleId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
          metric: 'VOLTAGE_RMS',
          condition: gridStatus === 'VOLTAGE_SAG' ? 'LESS_THAN' : 'GREATER_THAN',
          triggerValue: Number(vRms.toFixed(2)),
          threshold: gridStatus === 'VOLTAGE_SAG' ? 216.0 : 244.0,
          severity: 'CRITICAL',
          message:
            gridStatus === 'VOLTAGE_SAG'
              ? `Voltage Sag Detected: ${vRms.toFixed(2)} V dropped below 216.00 V`
              : `Voltage Surge Detected: ${vRms.toFixed(2)} V exceeded 244.00 V`,
          relayTripped: false,
        },
      };
      this.broadcast(alertEv);
    }
  }

  private emitWaveformForDevice(
    deviceId: string,
    triggerSource: 'PERIODIC' | 'ON_DEMAND' = 'PERIODIC'
  ): void {
    const capture = generateWaveform(
      deviceId,
      this.currentVRms,
      this.currentIRms,
      this.simulatedScenario === 'LOW_PF' ? 0.381 : 0.999
    );
    capture.triggerSource = triggerSource;

    const event: WsWaveformEvent = {
      event: 'waveform',
      deviceId,
      timestamp: new Date().toISOString(),
      payload: {
        sampleRateHz: capture.sampleRateHz,
        samplesCount: capture.samplesCount,
        cyclesCaptured: capture.cyclesCaptured,
        triggerSource: capture.triggerSource,
        voltage: capture.voltage,
        current: capture.current,
      },
    };

    this.broadcast(event);
  }

  private broadcast(event: WsOutboundEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.error('Error in mock WS listener:', err);
      }
    }
  }
}

export const mockWsManager = new MockWebSocketManager();
