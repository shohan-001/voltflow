import { getApiErrorCode } from './api';

export function formatRelayError(err: unknown): string {
  if (!err) return 'An unexpected error occurred';
  const status = (err as any)?.statusCode || (err as any)?.status;
  const code = getApiErrorCode(err);

  // 409 DEVICE_OFFLINE ("The meter is offline, nothing was sent")
  if (code === 'DEVICE_OFFLINE' || (status === 409 && /offline/i.test(String((err as any)?.message)))) {
    return 'The meter is offline, nothing was sent';
  }

  // 409 COMMAND_IN_FLIGHT
  if (code === 'COMMAND_IN_FLIGHT' || (status === 409 && /in flight/i.test(String((err as any)?.message)))) {
    return 'A switch command is already in flight, please wait';
  }

  // 429
  if (status === 429 || code === 'TOO_MANY_REQUESTS') {
    return 'Too many switch commands for this device. Please wait 1 minute.';
  }

  // 504 DEVICE_NO_CONFIRMATION ("No confirmation from the device: the outlet state is unknown, check the live state")
  if (status === 504 || code === 'DEVICE_NO_CONFIRMATION') {
    return 'No confirmation from the device: the outlet state is unknown, check the live state';
  }

  // 502 and 500 AUDIT_UNAVAILABLE ("Could not send, try again")
  if (
    status === 502 ||
    status === 500 ||
    code === 'AUDIT_UNAVAILABLE' ||
    code === 'BAD_GATEWAY'
  ) {
    return 'Could not send, try again';
  }

  // 403
  if (status === 403 || code === 'FORBIDDEN') {
    return 'You do not have permission to control this switch';
  }

  // Network failure
  if (
    err instanceof TypeError ||
    (err instanceof Error && /network|failed to fetch|connection/i.test(err.message))
  ) {
    return 'Network connection failure. Please check your connection and try again.';
  }

  return (err as any)?.message || 'Failed to actuate switch. Please try again.';
}

export function formatMemberError(err: unknown): string {
  if (!err) return 'An unexpected error occurred';
  const status = (err as any)?.statusCode || (err as any)?.status;
  const code = getApiErrorCode(err);

  if (status === 409 || code === 'CAP_REACHED') {
    return 'Member limit reached: ask an administrator to raise it';
  }

  if (status === 403 || code === 'FORBIDDEN' || code === 'NOT_OWNER') {
    return 'Only the approved device owner can perform this action';
  }

  if (status === 404 || code === 'NOT_FOUND' || code === 'DEVICE_NOT_FOUND') {
    return 'Target member or device request was not found';
  }

  return (err as any)?.message || 'Failed to complete member action. Please try again.';
}
