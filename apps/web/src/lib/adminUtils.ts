import { getApiErrorCode } from './api';

/**
 * Normalises a raw device ID by stripping all non-hex characters
 * (dashes, colons, spaces, dots) and converting to lowercase.
 * Forgiving user inputs like "E8:3D:C1:94:1A:A4" or "e8-3d-c1-94-1a-a4"
 * normalize to "e83dc1941aa4".
 */
export function normalizeDeviceId(raw: string): string {
  if (!raw) return '';
  return raw.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
}

/**
 * Validates that an ID is strictly 12 lowercase hexadecimal characters.
 */
export function isValidDeviceId(id: string): boolean {
  return /^[0-9a-f]{12}$/.test(id);
}

/**
 * Formats a 12-hex device ID as xxxx-xxxx-xxxx for human readability.
 */
export function formatDeviceId(deviceId: string): string {
  const norm = normalizeDeviceId(deviceId);
  if (norm.length !== 12) return deviceId;
  return `${norm.slice(0, 4)}-${norm.slice(4, 8)}-${norm.slice(8, 12)}`;
}

/**
 * Formats a 10-character claim code as XXXXX-XXXXX with uppercase letters.
 */
export function formatClaimCode(code: string): string {
  if (!code) return '';
  const clean = code.replace(/[^0-9a-zA-Z]/g, '').toUpperCase();
  if (clean.length === 10) {
    return `${clean.slice(0, 5)}-${clean.slice(5, 10)}`;
  }
  return code.toUpperCase();
}

/**
 * Maps admin API errors to user-friendly messages.
 * Specifically maps BELOW_CURRENT_MEMBERS (409) to:
 * "Cannot set the limit below the current number of approved members"
 */
export function mapAdminError(err: unknown): string {
  const code = getApiErrorCode(err);
  if (code === 'BELOW_CURRENT_MEMBERS') {
    return 'Cannot set the limit below the current number of approved members';
  }
  if (code === 'DEVICE_EXISTS' || code === 'DEVICE_ALREADY_EXISTS') {
    return 'A device with this physical 12-hex MAC ID is already registered';
  }
  if (code === 'DEVICE_NOT_FOUND') {
    return 'The requested device was not found';
  }
  if (code === 'FORBIDDEN' || code === 'UNAUTHORIZED') {
    return 'Administrative privileges are required for this action';
  }
  if (err instanceof Error) {
    // If message is generic HTTP failure, check if error body code was present
    if (err.message.includes('HTTP Request failed') && code) {
      return `Action failed: ${code}`;
    }
    return err.message;
  }
  return 'An unexpected error occurred while communicating with the server';
}

export interface EmqxRuleRow {
  type: 'publish' | 'subscribe';
  action: 'allow' | 'deny';
  topic: string;
  description: string;
}

/**
 * Returns the exact 6 EMQX ACL rules for a meter device.
 * Rules are ordered deny-first in the UI checklist instructions
 * so that when entered into EMQX Cloud, the deny-all rules end up
 * at the bottom (last) of the top-down evaluation chain.
 */
export function getEmqxRuleRows(deviceId: string): EmqxRuleRow[] {
  const id = normalizeDeviceId(deviceId);
  return [
    {
      type: 'publish',
      action: 'allow',
      topic: `meters/${id}/telemetry`,
      description: 'Permits meter 1-2s electrical telemetry ingest',
    },
    {
      type: 'publish',
      action: 'allow',
      topic: `meters/${id}/status`,
      description: 'Permits meter online/offline LWT presence status',
    },
    {
      type: 'publish',
      action: 'allow',
      topic: `meters/${id}/relay/state`,
      description: 'Permits meter relay state confirmations',
    },
    {
      type: 'subscribe',
      action: 'allow',
      topic: `meters/${id}/cmd/relay`,
      description: 'Permits meter to receive relay actuation commands (QoS 1)',
    },
    {
      type: 'publish',
      action: 'deny',
      topic: '#',
      description: 'Blocks meter from publishing to any other topic',
    },
    {
      type: 'subscribe',
      action: 'deny',
      topic: '#',
      description: 'Blocks meter from snooping on any other meter or system topic',
    },
  ];
}
