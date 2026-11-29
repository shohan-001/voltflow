import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mqtt from 'mqtt';
import { DeviceSimulator, SimulationScenario } from './simulator';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiDir = path.resolve(__dirname, '..');

function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf-8');
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    // Correctly preserves '=' within passwords or base64 values
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function printHelp(): void {
  console.log(`VoltFlow Live Telemetry Simulator
Usage:
  npm run sim:live -- --ids <12-hex> [options]

Options:
  --ids <list>             Comma-separated 12-char hex device IDs (e.g. aabbccddeeff)
  --scenario <type>        Simulation scenario: heater | motor | heavy | sag | surge | mixed (default: heater)
  --count <n>              Number of simulated devices (default: 1, ignored if --ids provided)
  --broker <url>           Override MQTT broker URL (default: loaded from apps/api/.env MQTT_URL)
  --publish-interval <ms>  Publish interval in milliseconds (default: 1000)
  --relay-delay-ms <ms>    Relay command response delay in ms (default: 250)
  --bad-clock              Simulate drifting/unsynchronized device RTC
  --drop-commands          Simulate dropped relay control commands
  --gap-seconds <n>        Stay connected but publish no telemetry for N seconds
  --gap-every-seconds <m>  Repeat telemetry gap every M seconds
  --silent-when-relay-off  Publish NO telemetry while relay is OFF (keep status online)
  --heartbeat-ms <n>       Publish retained "online" to status topic every N ms
  --reset-when-relay-off   Disconnect abruptly on OFF command and return with boot relay
  --boot-relay <ON|OFF>    Boot-default relay state after abrupt reset (default: OFF)
  --iterations <n>         Exit after N ticks (useful for automated testing)
  -h, --help               Display this help message

Environment:
  Loads broker connection settings from apps/api/.env:
    - MQTT_URL
    - MQTT_CA_PATH or MQTT_CA_BASE64 (certificate verification is always enforced)
  Loads credentials from apps/api/.env.smoke:
    - SMOKE_SIM_MQTT_USERNAME
    - SMOKE_SIM_MQTT_PASSWORD
`);
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('-h') || args.includes('--help')) {
    printHelp();
    process.exit(0);
  }

  // 1. Environment Guard
  const envApi = parseEnvFile(path.join(apiDir, '.env'));
  const envSmoke = parseEnvFile(path.join(apiDir, '.env.smoke'));
  const nodeEnv = process.env.NODE_ENV || envApi.NODE_ENV || 'development';

  if (nodeEnv === 'production') {
    console.error('ERROR: Refusing to run simulator in production environment (NODE_ENV=production).');
    process.exit(1);
  }

  // 2. Parse CLI arguments
  let deviceIds: string[] = [];
  let scenario: SimulationScenario = 'heater';
  let count = 1;
  let cliBrokerUrl: string | undefined;
  let publishIntervalMs = 1000;
  let relayDelayMs = 250;
  let badClock = false;
  let dropCommands = false;
  let iterations: number | undefined;
  let gapSeconds: number | undefined;
  let gapEverySeconds: number | undefined;
  let silentWhenRelayOff = false;
  let heartbeatMs: number | undefined;
  let resetWhenRelayOff = false;
  let bootRelayState: 'ON' | 'OFF' = 'OFF';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--ids' && args[i + 1]) {
      deviceIds = args[i + 1]
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^[0-9a-f]{12}$/i.test(s));
      i++;
    } else if (arg === '--scenario' && args[i + 1]) {
      scenario = args[i + 1] as SimulationScenario;
      i++;
    } else if (arg === '--count' && args[i + 1]) {
      count = parseInt(args[i + 1], 10) || 1;
      i++;
    } else if (arg === '--broker' && args[i + 1]) {
      cliBrokerUrl = args[i + 1];
      i++;
    } else if ((arg === '--publish-interval' || arg === '--interval') && args[i + 1]) {
      publishIntervalMs = parseInt(args[i + 1], 10) || 1000;
      i++;
    } else if (arg === '--relay-delay-ms' && args[i + 1]) {
      relayDelayMs = parseInt(args[i + 1], 10) || 250;
      i++;
    } else if (arg === '--iterations' && args[i + 1]) {
      iterations = parseInt(args[i + 1], 10) || undefined;
      i++;
    } else if (arg === '--bad-clock') {
      badClock = true;
    } else if (arg === '--drop-commands') {
      dropCommands = true;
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

  if (deviceIds.length === 0) {
    console.error('ERROR: Missing required --ids argument. Provide one or more 12-hex device IDs.');
    console.error('Example: npm run sim:live -- --ids aabbccddeeff --scenario heater');
    process.exit(1);
  }

  // 3. Broker Configuration
  const brokerUrl = cliBrokerUrl || envApi.MQTT_URL || process.env.MQTT_URL;
  if (!brokerUrl) {
    console.error('ERROR: Missing MQTT_URL in apps/api/.env');
    process.exit(1);
  }

  const username = envSmoke.SMOKE_SIM_MQTT_USERNAME || process.env.SMOKE_SIM_MQTT_USERNAME;
  const password = envSmoke.SMOKE_SIM_MQTT_PASSWORD || process.env.SMOKE_SIM_MQTT_PASSWORD;

  if (!username || !password) {
    console.error('ERROR: Missing SMOKE_SIM_MQTT_USERNAME or SMOKE_SIM_MQTT_PASSWORD in apps/api/.env.smoke');
    process.exit(1);
  }

  // 4. Resolve CA Certificate
  let caBuffer: Buffer | undefined;
  const caBase64 = envApi.MQTT_CA_BASE64 || process.env.MQTT_CA_BASE64;
  const caPath = envApi.MQTT_CA_PATH || process.env.MQTT_CA_PATH;

  if (caBase64) {
    try {
      const decoded = Buffer.from(caBase64, 'base64');
      const text = decoded.toString('utf-8');
      if (!text.includes('BEGIN CERTIFICATE')) {
        throw new Error('Decoded base64 CA does not contain a PEM certificate');
      }
      caBuffer = decoded;
    } catch {
      console.error('ERROR: Invalid MQTT_CA_BASE64. Must be valid base64-encoded PEM certificate.');
      process.exit(1);
    }
  } else if (caPath) {
    const resolvedPath = path.isAbsolute(caPath) ? caPath : path.resolve(apiDir, caPath);
    if (!fs.existsSync(resolvedPath)) {
      console.error('ERROR: CA certificate file not found at MQTT_CA_PATH.');
      process.exit(1);
    }
    const fileContent = fs.readFileSync(resolvedPath);
    if (!fileContent.toString('utf-8').includes('BEGIN CERTIFICATE')) {
      console.error('ERROR: CA file does not contain a valid PEM certificate.');
      process.exit(1);
    }
    caBuffer = fileContent;
  }

  // 5. Log non-secret startup banner
  console.log('VoltFlow Live Telemetry Simulator');
  console.log(`Device IDs: ${deviceIds.join(', ')}`);
  console.log(`Scenario: ${scenario}`);

  let tickCount = 0;
  let heartbeatTimer: NodeJS.Timeout | null = null;

  const simulator = new DeviceSimulator({
    brokerUrl,
    username,
    password,
    ca: caBuffer,
    deviceIds,
    scenario,
    badClock,
    dropCommands,
    relayDelayMs,
    publishIntervalMs,
    iterations,
    gapSeconds,
    gapEverySeconds,
    silentWhenRelayOff,
    heartbeatMs,
    resetWhenRelayOff,
    bootRelayState,
    log: () => {}, // suppress verbose individual connection logs
    onTick: () => {
      tickCount++;
    },
  });

  // Once-per-10-seconds publishing heartbeat
  heartbeatTimer = setInterval(() => {
    console.log(`[Heartbeat] Publishing active (ticks: ${tickCount}, devices: ${deviceIds.length}, scenario: ${scenario})`);
  }, 10000);

  // 7. Last Will-friendly clean disconnect on SIGINT
  let isShuttingDown = false;
  const handleShutdown = async () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    if (heartbeatTimer) clearInterval(heartbeatTimer);

    // Publish explicit retained 'offline' status before closing sockets
    try {
      const shutdownClients = (simulator as any).clients as Map<string, mqtt.MqttClient> | undefined;
      if (shutdownClients) {
        const promises: Promise<void>[] = [];
        for (const [id, client] of shutdownClients.entries()) {
          if (client.connected) {
            promises.push(
              new Promise((resolve) => {
                client.publish(`meters/${id}/status`, 'offline', { qos: 1, retain: true }, () => {
                  resolve();
                });
              })
            );
          }
        }
        await Promise.all(promises);
      }
    } catch {}

    await simulator.stop();
    process.exit(0);
  };

  process.on('SIGINT', handleShutdown);
  process.on('SIGTERM', handleShutdown);

  await simulator.start();
}

main().catch((err) => {
  // Redact any possible credentials from fatal error messages
  const msg = err instanceof Error ? err.message : String(err);
  console.error('Simulator runtime error:', msg.replace(/(password|token|key)=[^&]+/gi, '$1=REDACTED'));
  process.exit(1);
});
