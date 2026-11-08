import { VoltFlowSupabaseClient } from '../lib/supabase';
import { generateClaimCode, hashClaimCode, normalizeClaimCode } from '../utils/claimCode';
import { AppError } from '../utils/errors';

export interface ProvisionDeviceInput {
  supabase: VoltFlowSupabaseClient;
  claimCodePepper: string;
  deviceId: string;
  customName: string;
  locationTag?: string | null;
  tariffPerKwhLkr?: number;
  maxMembers?: number;
  logger?: any;
}

export interface ProvisionDeviceOutput {
  deviceId: string;
  claimCode: string;
  customName: string;
  locationTag?: string | null;
  tariffPerKwhLkr?: number;
  maxMembers: number;
  createdAt: string;
}

export interface RotateClaimCodeInput {
  supabase: VoltFlowSupabaseClient;
  claimCodePepper: string;
  deviceId: string;
  logger?: any;
}

export interface RotateClaimCodeOutput {
  deviceId: string;
  claimCode: string;
  message: string;
}

/**
 * Shared service function for provisioning a new physical device and its secret claim code.
 * Used by POST /api/v1/admin/devices and the CLI script register-device.ts.
 */
export async function provisionDevice(input: ProvisionDeviceInput): Promise<ProvisionDeviceOutput> {
  const {
    supabase,
    claimCodePepper,
    deviceId,
    customName,
    locationTag,
    tariffPerKwhLkr = 42.0,
    maxMembers = 5,
    logger,
  } = input;

  const normalizedDeviceId = deviceId.toLowerCase();

  // 1. Check if device already exists
  const { data: existing } = await supabase
    .from('devices')
    .select('id')
    .eq('id', normalizedDeviceId)
    .single();

  if (existing) {
    throw new AppError(409, 'DEVICE_EXISTS', 'A device with this ID already exists');
  }

  // 2. Generate and hash claim code
  const plaintextClaimCode = generateClaimCode();
  const normalizedCode = normalizeClaimCode(plaintextClaimCode);
  const claimCodeHash = hashClaimCode(normalizedCode, claimCodePepper);

  // 3. Insert device metadata into devices table
  const { error: insertDeviceError } = await supabase
    .from('devices')
    .insert({
      id: normalizedDeviceId,
      name: customName,
      location_tag: locationTag || null,
      tariff_per_kwh_lkr: tariffPerKwhLkr,
      max_members: maxMembers,
      online: false,
      relay_state: 'ON',
    });

  if (insertDeviceError) {
    logger?.error({ err: insertDeviceError }, 'Failed to insert device row');
    throw new AppError(500, 'CREATION_FAILED', 'Failed to create device');
  }

  // 4. Insert claim code hash into device_secrets
  const { error: insertSecretError } = await supabase
    .from('device_secrets')
    .insert({
      device_id: normalizedDeviceId,
      claim_code_hash: claimCodeHash,
    });

  if (insertSecretError) {
    logger?.error({ err: insertSecretError }, 'Failed to insert device secret hash');
    // Rollback device row
    await supabase.from('devices').delete().eq('id', normalizedDeviceId);
    throw new AppError(500, 'CREATION_FAILED', 'Failed to provision device secret');
  }

  return {
    deviceId: normalizedDeviceId,
    claimCode: plaintextClaimCode,
    customName,
    locationTag: locationTag || null,
    tariffPerKwhLkr,
    maxMembers,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Shared service function to rotate the claim code for an existing device.
 * Used by POST /api/v1/admin/devices/:id/claim-code/rotate and the CLI script with --rotate-code.
 */
export async function rotateDeviceClaimCode(input: RotateClaimCodeInput): Promise<RotateClaimCodeOutput> {
  const { supabase, claimCodePepper, deviceId, logger } = input;
  const normalizedDeviceId = deviceId.toLowerCase();

  // 1. Verify device exists
  const { data: dev } = await supabase
    .from('devices')
    .select('id')
    .eq('id', normalizedDeviceId)
    .single();

  if (!dev) {
    throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device does not exist');
  }

  // 2. Generate and hash new claim code
  const plaintextCode = generateClaimCode();
  const normalized = normalizeClaimCode(plaintextCode);
  const newHash = hashClaimCode(normalized, claimCodePepper);

  // 3. Upsert into device_secrets
  const { error: upsertError } = await supabase
    .from('device_secrets')
    .upsert({
      device_id: normalizedDeviceId,
      claim_code_hash: newHash,
    });

  if (upsertError) {
    logger?.error({ err: upsertError }, 'Failed to rotate claim code');
    throw new AppError(500, 'ROTATION_FAILED', 'Failed to rotate claim code');
  }

  return {
    deviceId: normalizedDeviceId,
    claimCode: plaintextCode,
    message: 'Claim code rotated by administrator. Store this code securely; it will not be displayed again.',
  };
}
