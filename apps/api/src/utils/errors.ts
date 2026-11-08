export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export interface RpcMapping {
  status: number;
  code: string;
  message: string;
}

export const RPC_RESULT_MAP: Record<string, RpcMapping> = {
  // join_device
  OWNER_CREATED: {
    status: 201,
    code: 'OWNER_CREATED',
    message: 'Device successfully claimed as owner',
  },
  PENDING: {
    status: 201,
    code: 'PENDING',
    message: 'Join request submitted and pending owner approval',
  },
  ALREADY_MEMBER: {
    status: 409,
    code: 'ALREADY_MEMBER',
    message: 'User is already a member or applicant for this device',
  },
  REJECTED: {
    status: 403,
    code: 'MEMBERSHIP_REJECTED',
    message: 'User membership application was rejected by the owner',
  },
  PENDING_LIMIT_REACHED: {
    status: 409,
    code: 'PENDING_LIMIT_REACHED',
    message: 'Device has reached its limit of 10 pending requests',
  },
  DEVICE_UNKNOWN: {
    status: 404,
    code: 'DEVICE_NOT_FOUND',
    message: 'Specified device does not exist',
  },

  // approve_member
  APPROVED: {
    status: 200,
    code: 'APPROVED',
    message: 'Member request approved successfully',
  },
  CAP_REACHED: {
    status: 409,
    code: 'CAP_REACHED',
    message: 'Device approved member capacity has been reached',
  },
  NOT_OWNER: {
    status: 403,
    code: 'NOT_OWNER',
    message: 'Only the approved device owner can perform this action',
  },
  NOT_FOUND: {
    status: 404,
    code: 'NOT_FOUND',
    message: 'Target member or device request was not found',
  },

  // reject_member
  CANNOT_REJECT_OWNER: {
    status: 400,
    code: 'CANNOT_REJECT_OWNER',
    message: 'The device owner cannot reject their own ownership',
  },

  // remove_member
  REMOVED: {
    status: 200,
    code: 'REMOVED',
    message: 'Member was successfully removed from the device',
  },
  CANNOT_REMOVE_OWNER: {
    status: 400,
    code: 'CANNOT_REMOVE_OWNER',
    message: 'The device owner cannot be removed from the device',
  },

  // set_max_members
  UPDATED: {
    status: 200,
    code: 'UPDATED',
    message: 'Device member limit updated successfully',
  },
  BELOW_CURRENT_MEMBERS: {
    status: 409,
    code: 'BELOW_CURRENT_MEMBERS',
    message: 'Cannot set member capacity below current approved member count',
  },
  INVALID_MAX: {
    status: 400,
    code: 'INVALID_MAX',
    message: 'Maximum member capacity must be at least 1',
  },
};

export function mapRpcResult(resultCode: string): RpcMapping {
  const mapping = RPC_RESULT_MAP[resultCode];
  if (!mapping) {
    return {
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal database code occurred',
    };
  }
  return mapping;
}

export function formatError(code: string, message: string, details?: unknown): ApiErrorBody {
  return {
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  };
}
