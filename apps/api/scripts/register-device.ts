import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { VoltFlowSupabaseClient } from '../src/lib/supabase';
import { provisionDevice, rotateDeviceClaimCode } from '../src/services/provisionDevice';
import { AppError } from '../src/utils/errors';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiRoot = path.resolve(__dirname, '..');

export interface CliOptions {
  supabase?: VoltFlowSupabaseClient;
  env?: Record<string, string>;
  out?: (msg: string) => void;
  errOut?: (msg: string) => void;
}

function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) {
    return {};
  }
  const content = fs.readFileSync(filePath, 'utf-8');
  const result: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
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

export function printClaimCodeBox(claimCode: string, printFn: (msg: string) => void = console.log): void {
  const codeLine = `| CLAIM CODE: ${claimCode}`.padEnd(63, ' ') + '|';
  printFn('+--------------------------------------------------------------+');
  printFn(codeLine);
  printFn('| Give this to the resident/student who will claim this device. |');
  printFn('| It is hashed in the database and WILL NEVER BE SHOWN AGAIN.  |');
  printFn('+--------------------------------------------------------------+');
}

export function printEmqxChecklist(deviceId: string, printFn: (msg: string) => void = console.log): void {
  printFn(`Next step: in EMQX Cloud Console -> Access Control -> Authentication:
 1. Add user: meter-${deviceId}
 2. Set a strong password (at least 16 chars; save to the device's NVS flash or firmware config)
 3. In Authorization -> Data (Topic Metrics/ACL), add rules for meter-${deviceId}:
    - Allow Publish   meters/${deviceId}/telemetry
    - Allow Publish   meters/${deviceId}/status
    - Allow Publish   meters/${deviceId}/relay/state
    - Allow Subscribe meters/${deviceId}/cmd/relay
    - Allow Subscribe meters/${deviceId}/cmd/ping
    - Deny  All       #
 (The device will fail to connect or its messages will be dropped until this is done.)`);
}

export async function runRegisterDevice(args: string[], options: CliOptions = {}): Promise<number> {
  const out = options.out || console.log;
  const errOut = options.errOut || console.error;

  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args,
      options: {
        id: { type: 'string' },
        name: { type: 'string' },
        location: { type: 'string' },
        'max-members': { type: 'string' },
        tariff: { type: 'string' },
        'confirm-project': { type: 'string' },
        'rotate-code': { type: 'boolean', default: false },
        'i-know-this-is-production': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
      strict: true,
      allowPositionals: false,
    });
  } catch (err: any) {
    errOut(`Argument error: ${err.message}`);
    return 1;
  }

  const { values } = parsed;

  if (values.help) {
    out(`VoltFlow Device Registration CLI
Usage:
  npm run register-device -- --id <12-hex> --name <str> --confirm-project <ref> [options]
  npm run register-device -- --id <12-hex> --rotate-code --confirm-project <ref>

Options:
  --id <12-hex>                  Device ID (e.g. 700414436564)
  --name <str>                   Friendly name (1-100 characters)
  --location <str>               Optional location tag
  --max-members <int>            Max approved members (default 5, 1..50)
  --tariff <float>               Tariff LKR/kWh (default 42.0)
  --confirm-project <ref>        Required: target Supabase project reference
  --rotate-code                  Rotate claim code for existing device
  --i-know-this-is-production    Bypass production environment guard
`);
    return 0;
  }

  // 1. Load config
  const fileEnv = parseEnvFile(path.join(apiRoot, '.env'));
  const effectiveEnv = { ...fileEnv, ...process.env, ...(options.env || {}) };

  const nodeEnv = effectiveEnv.NODE_ENV || 'development';
  if (nodeEnv === 'production' && !values['i-know-this-is-production']) {
    errOut('ERROR: Running in production environment without explicit confirmation. Pass --i-know-this-is-production to proceed.');
    return 1;
  }

  const supabaseUrl = effectiveEnv.SUPABASE_URL;
  const serviceRoleKey = effectiveEnv.SUPABASE_SERVICE_ROLE_KEY;
  const claimCodePepper = effectiveEnv.CLAIM_CODE_PEPPER;

  if (!supabaseUrl || !serviceRoleKey || !claimCodePepper) {
    errOut('ERROR: Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or CLAIM_CODE_PEPPER in apps/api/.env');
    return 1;
  }

  // 2. Validate --confirm-project
  const confirmProject = values['confirm-project']?.trim();
  if (!confirmProject) {
    errOut('ERROR: --confirm-project <project-ref> is REQUIRED. You must explicitly specify which database project you are targeting.');
    return 1;
  }

  if (!supabaseUrl.toLowerCase().includes(confirmProject.toLowerCase())) {
    errOut(`ERROR: Refusing to run. Target database does not match --confirm-project '${confirmProject}'.`);
    return 1;
  }

  // 3. Validate --id
  const rawId = values.id?.trim();
  if (!rawId) {
    errOut('ERROR: Missing required --id parameter.');
    return 1;
  }

  const isHex12 = /^[0-9a-fA-F]{12}$/.test(rawId);
  if (!isHex12) {
    errOut(`ERROR: Invalid device ID '${rawId}'. Device ID must be exactly 12 hexadecimal characters.
How to derive it from your ESP32 MAC address:
  In Arduino/ESP-IDF: Run Serial.println(WiFi.macAddress());
  Strip colons/hyphens and convert to lowercase:
  Example: 'AA:BB:CC:DD:EE:FF' -> 'aabbccddeeff'`);
    return 1;
  }

  const deviceId = rawId.toLowerCase();

  // 4. Initialize Supabase client
  const supabase = options.supabase || (createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) as unknown as VoltFlowSupabaseClient);

  // 5. Handle --rotate-code branch
  if (values['rotate-code']) {
    try {
      const result = await rotateDeviceClaimCode({
        supabase,
        claimCodePepper,
        deviceId,
      });

      out(`\nSuccessfully rotated claim code for device: ${deviceId}\n`);
      printClaimCodeBox(result.claimCode, out);
      out('');
      return 0;
    } catch (err: any) {
      if (err instanceof AppError) {
        errOut(`ERROR (${err.code}): ${err.message}`);
      } else {
        errOut(`ERROR: ${err.message || 'Failed to rotate claim code'}`);
      }
      return 1;
    }
  }

  // 6. Handle provision device branch
  const rawName = values.name?.trim();
  if (!rawName || rawName.length === 0 || rawName.length > 100) {
    errOut('ERROR: --name <string> is required (1 to 100 characters).');
    return 1;
  }

  let maxMembers = 5;
  if (values['max-members'] !== undefined) {
    const parsedMax = parseInt(values['max-members'], 10);
    if (isNaN(parsedMax) || parsedMax < 1 || parsedMax > 50) {
      errOut('ERROR: --max-members must be an integer between 1 and 50.');
      return 1;
    }
    maxMembers = parsedMax;
  }

  let tariff = 42.0;
  if (values.tariff !== undefined) {
    const parsedTariff = parseFloat(values.tariff);
    if (isNaN(parsedTariff) || parsedTariff < 0) {
      errOut('ERROR: --tariff must be a positive number.');
      return 1;
    }
    tariff = parsedTariff;
  }

  const locationTag = values.location?.trim() || null;

  try {
    const result = await provisionDevice({
      supabase,
      claimCodePepper,
      deviceId,
      customName: rawName,
      locationTag,
      tariffPerKwhLkr: tariff,
      maxMembers,
    });

    out('\nDevice successfully registered in database:');
    out('--------------------------------------------------');
    out(`Device ID:       ${result.deviceId}`);
    out(`Name:            ${result.customName}`);
    out(`Location:        ${result.locationTag || '(none)'}`);
    out(`Max Members:     ${result.maxMembers}`);
    out(`Tariff:          ${result.tariffPerKwhLkr} LKR/kWh`);
    out(`Created At:      ${result.createdAt}`);
    out('--------------------------------------------------\n');

    printClaimCodeBox(result.claimCode, out);
    out('');
    printEmqxChecklist(result.deviceId, out);
    out('');

    return 0;
  } catch (err: any) {
    if (err instanceof AppError) {
      errOut(`ERROR (${err.code}): ${err.message}`);
    } else {
      errOut(`ERROR: ${err.message || 'Failed to register device'}`);
    }
    return 1;
  }
}

// Direct invocation CLI runner
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runRegisterDevice(process.argv.slice(2)).then((code) => {
    process.exit(code);
  });
}
