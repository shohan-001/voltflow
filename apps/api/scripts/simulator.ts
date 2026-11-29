import crypto from 'node:crypto';
import mqtt, { MqttClient } from 'mqtt';
import { RelayState, WireMeterTelemetry } from '@smartmeter/shared';

export type SimulationScenario = 'heater' | 'motor' | 'heavy' | 'sag' | 'surge' | 'mixed';

export interface VirtualDeviceState {
  deviceId: string;
  scenario: SimulationScenario;
  relayState: RelayState;
  seq: number;
  activeEnergyKwh: number;
  reactiveEnergyKvarh: number;
  rssi: number;
}

export interface SimulatorCoreOptions {
  brokerUrl: string;
  username?: string;
  password?: string;
  ca?: Buffer;
  deviceIds: string[];
  scenario?: SimulationScenario;
  badClock?: boolean;
  dropCommands?: boolean;
  relayDelayMs?: number;
  publishIntervalMs?: number;
  iterations?: number; // If set, stops after N ticks (useful for automated testing)
  gapSeconds?: number;
  gapEverySeconds?: number;
  silentWhenRelayOff?: boolean;
  heartbeatMs?: number;
  resetWhenRelayOff?: boolean;
  bootRelayState?: RelayState;
  resetDelayMs?: number;
  onTick?: (deviceId: string, telemetry: WireMeterTelemetry) => void;
  onCommandReceived?: (deviceId: string, command: string) => void;
  log?: (msg: string) => void;
}

export class DeviceSimulator {
  private options: SimulatorCoreOptions;
  private clients: Map<string, MqttClient> = new Map();
  private deviceStates: Map<string, VirtualDeviceState> = new Map();
  private deviceTimers: Map<string, NodeJS.Timeout[]> = new Map();
  private timers: NodeJS.Timeout[] = [];
  private isRunning = false;

  constructor(options: SimulatorCoreOptions) {
    this.options = {
      scenario: 'heater',
      relayDelayMs: 250,
      publishIntervalMs: 1000,
      ...options,
    };

    // Initialize state for each virtual device
    for (let i = 0; i < this.options.deviceIds.length; i++) {
      const id = this.options.deviceIds[i].toLowerCase();
      let scenario = this.options.scenario || 'heater';
      if (scenario === 'mixed') {
        const scenarios: SimulationScenario[] = ['heater', 'motor', 'heavy', 'sag', 'surge'];
        scenario = scenarios[i % scenarios.length];
      }

      this.deviceStates.set(id, {
        deviceId: id,
        scenario,
        relayState: 'ON',
        seq: 1,
        activeEnergyKwh: 124.5000 + i * 10,
        reactiveEnergyKvarh: 32.1200 + i * 5,
        rssi: -65 - (i % 15),
      });
    }
  }

  public getDeviceState(deviceId: string): VirtualDeviceState | undefined {
    return this.deviceStates.get(deviceId.toLowerCase());
  }

  public getClient(deviceId: string): MqttClient | undefined {
    return this.clients.get(deviceId.toLowerCase());
  }

  public async start(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;

    for (const [deviceId, state] of this.deviceStates.entries()) {
      await this.connectDevice(deviceId, state);
    }
  }

  private addDeviceTimer(deviceId: string, timer: NodeJS.Timeout): void {
    if (timer.unref) {
      timer.unref();
    }
    this.timers.push(timer);
    const list = this.deviceTimers.get(deviceId) ?? [];
    list.push(timer);
    this.deviceTimers.set(deviceId, list);
  }

  private clearDeviceTimers(deviceId: string): void {
    const list = this.deviceTimers.get(deviceId);
    if (!list) return;
    for (const t of list) {
      clearInterval(t);
      clearTimeout(t);
    }
    this.deviceTimers.delete(deviceId);
  }

  private connectDevice(deviceId: string, state: VirtualDeviceState): Promise<void> {
    return new Promise((resolve) => {
      this.clearDeviceTimers(deviceId);

      const clientId = `sim-${deviceId}-${crypto.randomBytes(3).toString('hex')}`;
      const statusTopic = `meters/${deviceId}/status`;
      const relayStateTopic = `meters/${deviceId}/relay/state`;
      const cmdTopic = `meters/${deviceId}/cmd/relay`;
      const telemetryTopic = `meters/${deviceId}/telemetry`;

      const client = mqtt.connect(this.options.brokerUrl, {
        clientId,
        username: this.options.username,
        password: this.options.password,
        clean: true,
        keepalive: 30,
        reconnectPeriod: 0, // Simulator manages explicit reconnects cleanly
        rejectUnauthorized: true,
        ...(this.options.ca ? { ca: this.options.ca } : {}),
        // Retained QoS 1 Last Will: offline
        will: {
          topic: statusTopic,
          payload: Buffer.from('offline', 'utf8'),
          qos: 1,
          retain: true,
        },
      });

      this.clients.set(deviceId, client);

      client.on('connect', () => {
        if (!this.isRunning) return;
        this.options.log?.(`[SIM] Device ${deviceId} connected (${state.scenario} mode)`);

        // 1. Publish retained "online" status (QoS 1)
        client.publish(statusTopic, 'online', { qos: 1, retain: true });

        // 2. Publish retained initial relay state (QoS 0)
        client.publish(relayStateTopic, state.relayState, { qos: 0, retain: true });

        // 3. Subscribe to relay command topic (QoS 1)
        client.subscribe(cmdTopic, { qos: 1 }, (subErr) => {
          if (subErr) {
            this.options.log?.(`[SIM] Device ${deviceId} failed to subscribe to ${cmdTopic}`);
          }
        });

        // 3b. Optional periodic retained "online" heartbeat
        if (this.options.heartbeatMs && this.options.heartbeatMs > 0) {
          const hbTimer = setInterval(() => {
            if (!this.isRunning || !client.connected) return;
            client.publish(statusTopic, 'online', { qos: 1, retain: true });
          }, this.options.heartbeatMs);
          this.addDeviceTimer(deviceId, hbTimer);
        }

        // 4. Start 1 Hz telemetry loop (supporting --gap-seconds and --silent-when-relay-off)
        const connectedAtMs = Date.now();
        const gapMs = (this.options.gapSeconds ?? 0) * 1000;
        const cycleMs = Math.max(
          (this.options.gapEverySeconds ?? ((this.options.gapSeconds ?? 0) + 10)) * 1000,
          gapMs + 2000
        );
        // Start first gap after initial lead-in (default 5s) so device establishes online+telemetry first
        const initialLeadMs = Math.min(5000, Math.max(2000, cycleMs - gapMs));

        let currentIteration = 0;
        const timer = setInterval(() => {
          if (!this.isRunning || !client.connected) return;

          if (this.options.silentWhenRelayOff && state.relayState === 'OFF') {
            return;
          }

          if (gapMs > 0) {
            const elapsedMs = Date.now() - connectedAtMs;
            if (elapsedMs >= initialLeadMs) {
              const phaseMs = (elapsedMs - initialLeadMs) % cycleMs;
              if (phaseMs < gapMs) {
                return;
              }
            }
          }

          currentIteration++;
          const telemetry = this.generateTelemetry(state);
          const payload = JSON.stringify(telemetry);

          client.publish(telemetryTopic, payload, { qos: 0, retain: false });
          this.options.onTick?.(deviceId, telemetry);

          if (this.options.iterations && currentIteration >= this.options.iterations) {
            clearInterval(timer);
          }
        }, this.options.publishIntervalMs);

        this.addDeviceTimer(deviceId, timer);

        resolve();
      });

      client.on('error', (err) => {
        this.options.log?.(`[SIM] Device ${deviceId} MQTT error: ${err.message}`);
        resolve(); // resolve so batch loop doesn't block
      });

      // Handle command messages
      client.on('message', (topic, payloadBuf) => {
        if (topic === cmdTopic) {
          const command = payloadBuf.toString('utf8').trim().toUpperCase();
          this.options.onCommandReceived?.(deviceId, command);

          if (this.options.dropCommands) {
            this.options.log?.(`[SIM] Device ${deviceId} ignored command ${command} (--drop-commands active)`);
            return;
          }

          if (command === 'ON' || command === 'OFF') {
            if (command === 'OFF' && this.options.resetWhenRelayOff) {
              this.options.log?.(`[SIM] Device ${deviceId} simulating abrupt reset on OFF`);
              this.clearDeviceTimers(deviceId);
              const rawStream = (client as any).stream;
              if (rawStream && typeof rawStream.destroy === 'function') {
                rawStream.destroy();
              } else {
                client.end(true);
              }
              const resetDelay = this.options.resetDelayMs ?? 2000;
              const reconnectTimer = setTimeout(() => {
                if (!this.isRunning) return;
                state.relayState = this.options.bootRelayState ?? 'OFF';
                this.connectDevice(deviceId, state);
              }, resetDelay);
              this.addDeviceTimer(deviceId, reconnectTimer);
              return;
            }

            const delay = this.options.relayDelayMs ?? 250;
            setTimeout(() => {
              state.relayState = command as RelayState;
              client.publish(relayStateTopic, command, { qos: 0, retain: true });
              this.options.log?.(`[SIM] Device ${deviceId} relay transitioned to ${command}`);
            }, delay);
          }
        }
      });
    });
  }

  private generateTelemetry(state: VirtualDeviceState): WireMeterTelemetry {
    state.seq++;
    const noiseV = (Math.random() - 0.5) * 3.0; // +/- 1.5V jitter
    const noiseI = (Math.random() - 0.5) * 0.1;

    let voltage = 230.0 + noiseV;
    let current = 0.0;
    let powerFactor = 1.0;
    const frequency = 50.0 + (Math.random() - 0.5) * 0.1;

    // Apply Scenario
    switch (state.scenario) {
      case 'heater':
        current = 5.21 + noiseI;
        powerFactor = 0.995;
        break;
      case 'motor':
        current = 4.85 + noiseI;
        powerFactor = 0.720;
        break;
      case 'heavy':
        current = 15.22 + noiseI;
        powerFactor = 0.985;
        break;
      case 'sag':
        voltage = 180.0 + noiseV;
        current = 4.10 + noiseI;
        powerFactor = 0.950;
        break;
      case 'surge':
        voltage = 265.0 + noiseV;
        current = 5.80 + noiseI;
        powerFactor = 0.990;
        break;
      default:
        current = 4.50;
        powerFactor = 0.98;
    }

    // When physical relay is OFF: continuous power and current drops to zero
    if (state.relayState === 'OFF') {
      current = 0.0;
    }

    voltage = Math.round(voltage * 100) / 100;
    current = Math.round(current * 1000) / 1000;
    powerFactor = Math.round(powerFactor * 1000) / 1000;

    const apparentPower = Math.round(voltage * current * 100) / 100;
    const activePower = Math.round(apparentPower * powerFactor * 100) / 100;
    const reactivePower =
      apparentPower >= activePower
        ? Math.round(Math.sqrt(apparentPower * apparentPower - activePower * activePower) * 100) / 100
        : 0.0;

    // Energy integration (P * dt / 3600000)
    const dtSeconds = (this.options.publishIntervalMs ?? 1000) / 1000;
    const addedKwh = (activePower * dtSeconds) / 3600000;
    const addedKvarh = (reactivePower * dtSeconds) / 3600000;
    state.activeEnergyKwh = Math.round((state.activeEnergyKwh + addedKwh) * 10000) / 10000;
    state.reactiveEnergyKvarh = Math.round((state.reactiveEnergyKvarh + addedKvarh) * 10000) / 10000;

    // Device RTC timestamp (epoch seconds)
    let ts = Math.floor(Date.now() / 1000);
    if (this.options.badClock) {
      // Simulate drifting or un-synchronized RTC (e.g. year 2020)
      ts = 1577836800 + state.seq;
    }

    return {
      device_id: state.deviceId,
      ts,
      seq: state.seq,
      voltage,
      current,
      frequency: Math.round(frequency * 100) / 100,
      active_power: activePower,
      apparent_power: apparentPower,
      reactive_power: reactivePower,
      power_factor: powerFactor,
      active_energy: state.activeEnergyKwh,
      reactive_energy: state.reactiveEnergyKvarh,
      relay: state.relayState,
      rssi: state.rssi,
    };
  }

  public async stop(): Promise<void> {
    this.isRunning = false;
    for (const timer of this.timers) {
      clearInterval(timer);
    }
    this.timers = [];
    this.deviceTimers.clear();

    const closePromises = Array.from(this.clients.values()).map(
      (client) =>
        new Promise<void>((resolve) => {
          client.end(false, {}, () => resolve());
        })
    );
    await Promise.all(closePromises);
    this.clients.clear();
  }
}

// CLI runner when executed directly via tsx
async function runCli() {
  if (process.env.NODE_ENV === 'production') {
    console.error('[ERROR] The hardware simulator is strictly forbidden in production (NODE_ENV=production).');
    process.exit(1);
  }

  const args = process.argv.slice(2);
  let ids: string[] = [];
  let count = 1;
  let scenario: SimulationScenario = 'heater';
  let badClock = false;
  let dropCommands = false;
  let relayDelayMs = 250;
  let cliBrokerUrl: string | undefined;
  let iterations: number | undefined;
  let gapSeconds: number | undefined;
  let gapEverySeconds: number | undefined;
  let silentWhenRelayOff = false;
  let heartbeatMs: number | undefined;
  let resetWhenRelayOff = false;
  let bootRelayState: RelayState = 'OFF';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--ids' && args[i + 1]) {
      ids = args[i + 1].split(',').map((s) => s.trim().toLowerCase());
      i++;
    } else if ((arg === '--count' || arg === '--devices') && args[i + 1]) {
      count = parseInt(args[i + 1], 10) || 1;
      i++;
    } else if (arg === '--scenario' && args[i + 1]) {
      scenario = args[i + 1] as SimulationScenario;
      i++;
    } else if (arg === '--broker' && args[i + 1]) {
      cliBrokerUrl = args[i + 1];
      i++;
    } else if (arg === '--iterations' && args[i + 1]) {
      iterations = parseInt(args[i + 1], 10) || undefined;
      i++;
    } else if (arg === '--bad-clock') {
      badClock = true;
    } else if (arg === '--drop-commands') {
      dropCommands = true;
    } else if (arg === '--relay-delay-ms' && args[i + 1]) {
      relayDelayMs = parseInt(args[i + 1], 10) || 250;
      i++;
    } else if (arg === '--gap-seconds' && args[i + 1]) {
      gapSeconds = parseInt(args[i + 1], 10) || undefined;
      i++;
    } else if (arg === '--gap-every-seconds' && args[i + 1]) {
      gapEverySeconds = parseInt(args[i + 1], 10) || undefined;
      i++;
    } else if (arg === '--silent-when-relay-off') {
      silentWhenRelayOff = true;
    } else if (arg === '--heartbeat-ms' && args[i + 1]) {
      heartbeatMs = parseInt(args[i + 1], 10) || undefined;
      i++;
    } else if (arg === '--reset-when-relay-off') {
      resetWhenRelayOff = true;
    } else if (arg === '--boot-relay' && args[i + 1]) {
      bootRelayState = args[i + 1].trim().toUpperCase() === 'ON' ? 'ON' : 'OFF';
      i++;
    }
  }

  if (ids.length === 0) {
    for (let c = 0; c < count; c++) {
      const hex = crypto.randomBytes(6).toString('hex');
      ids.push(hex);
    }
  }

  const brokerUrl = cliBrokerUrl || process.env.SIM_MQTT_URL || process.env.MQTT_URL;
  const username = process.env.SIM_MQTT_USERNAME || process.env.MQTT_USERNAME;
  const password = process.env.SIM_MQTT_PASSWORD || process.env.MQTT_PASSWORD;

  if (!brokerUrl) {
    console.error('[ERROR] Missing SIM_MQTT_URL or MQTT_URL environment variable.');
    process.exit(1);
  }

  console.log('====================================================');
  console.log('      VoltFlow Hardware Telemetry Simulator        ');
  console.log('====================================================');
  console.log(`Broker URL: ${brokerUrl}`);
  console.log(`Scenario: ${scenario}`);
  console.log(`Virtual Meters (${ids.length}): ${ids.join(', ')}`);
  console.log('NOTE: Physical device IDs must first be created via POST /api/v1/admin/devices');
  console.log('Press Ctrl+C to terminate simulation.\n');

  const simulator = new DeviceSimulator({
    brokerUrl,
    username,
    password,
    deviceIds: ids,
    scenario,
    badClock,
    dropCommands,
    relayDelayMs,
    iterations,
    gapSeconds,
    gapEverySeconds,
    silentWhenRelayOff,
    heartbeatMs,
    resetWhenRelayOff,
    bootRelayState,
    log: (msg) => console.log(msg),
    onTick: (deviceId, t) => {
      console.log(`[TICK ${deviceId}] V=${t.voltage}V I=${t.current}A P=${t.active_power}W PF=${t.power_factor} Q=${t.reactive_power}var E=${t.active_energy}kWh`);
    },
  });

  process.on('SIGINT', async () => {
    console.log('\nStopping simulator...');
    await simulator.stop();
    process.exit(0);
  });

  await simulator.start();
}

if (process.argv[1]?.endsWith('simulator.ts')) {
  runCli().catch((err) => {
    console.error('[Simulator Error]', err);
    process.exit(1);
  });
}
