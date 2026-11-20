import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@smartmeter/shared';
import {
  createAuthRetryProxy,
  getApiErrorCode,
  isAuthUnavailableError,
  isUnauthorizedError,
} from '../api';

describe('API Client Auth Retry Proxy', () => {
  it('correctly identifies ApiError codes and UNAUTHORIZED vs INVALID_CREDENTIALS', () => {
    const invalidCredsError = new ApiError(
      401,
      { code: 'INVALID_CREDENTIALS', message: 'Invalid device ID or claim code' } as any,
      'Invalid device ID or claim code'
    );
    expect(getApiErrorCode(invalidCredsError)).toBe('INVALID_CREDENTIALS');
    expect(isUnauthorizedError(invalidCredsError)).toBe(false);

    const unauthorizedError = new ApiError(
      401,
      { code: 'UNAUTHORIZED', message: 'Invalid or expired session token' } as any,
      'Invalid or expired session token'
    );
    expect(getApiErrorCode(unauthorizedError)).toBe('UNAUTHORIZED');
    expect(isUnauthorizedError(unauthorizedError)).toBe(true);

    const stringCodeError = new ApiError(401, 'UNAUTHORIZED', 'Session expired');
    expect(getApiErrorCode(stringCodeError)).toBe('UNAUTHORIZED');
    expect(isUnauthorizedError(stringCodeError)).toBe(true);

    const rateLimitError = new ApiError(
      429,
      { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many attempts' } as any,
      'Too many attempts'
    );
    expect(getApiErrorCode(rateLimitError)).toBe('RATE_LIMIT_EXCEEDED');
    expect(isUnauthorizedError(rateLimitError)).toBe(false);
  });

  it('wrong claim code (401 INVALID_CREDENTIALS) on join causes exactly one request, no refresh, no sign-out', async () => {
    const joinMock = vi.fn().mockRejectedValue(
      new ApiError(
        401,
        { code: 'INVALID_CREDENTIALS', message: 'Invalid device ID or claim code' } as any,
        'Invalid device ID or claim code'
      )
    );

    const refreshMock = vi.fn().mockResolvedValue('new-token');
    const signOutMock = vi.fn().mockResolvedValue(undefined);

    const fakeClient = {
      devices: {
        join: joinMock,
      },
    };

    const proxied = createAuthRetryProxy(fakeClient, {
      refreshSession: refreshMock,
      signOut: signOutMock,
    });

    await expect(proxied.devices.join({ deviceId: 'aabbccddeeff', claimCode: 'WRONG' })).rejects.toThrow();

    expect(joinMock).toHaveBeenCalledTimes(1);
    expect(refreshMock).not.toHaveBeenCalled();
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it('401 UNAUTHORIZED causes one refresh and exactly one retry', async () => {
    let callCount = 0;
    const listMock = vi.fn().mockImplementation(async () => {
      callCount++;
      if (callCount === 1) {
        throw new ApiError(
          401,
          { code: 'UNAUTHORIZED', message: 'Token expired' } as any,
          'Token expired'
        );
      }
      return [{ deviceId: 'aabbccddeeff' }];
    });

    const refreshMock = vi.fn().mockResolvedValue('fresh-access-token');
    const signOutMock = vi.fn().mockResolvedValue(undefined);

    const fakeClient = {
      devices: {
        list: listMock,
      },
    };

    const proxied = createAuthRetryProxy(fakeClient, {
      refreshSession: refreshMock,
      signOut: signOutMock,
    });

    const result = await proxied.devices.list();

    expect(result).toEqual([{ deviceId: 'aabbccddeeff' }]);
    expect(listMock).toHaveBeenCalledTimes(2);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it('5 concurrent UNAUTHORIZED requests share exactly one refresh call', async () => {
    let callCounts = [0, 0, 0, 0, 0];
    const refreshMock = vi.fn().mockImplementation(async () => {
      // Simulate slight network latency on refresh
      await new Promise((r) => setTimeout(r, 15));
      return 'refreshed-token';
    });
    const signOutMock = vi.fn().mockResolvedValue(undefined);

    const makeMethod = (idx: number) => {
      return vi.fn().mockImplementation(async () => {
        callCounts[idx]++;
        if (callCounts[idx] === 1) {
          throw new ApiError(
            401,
            { code: 'UNAUTHORIZED', message: 'Token expired' } as any,
            'Token expired'
          );
        }
        return `success-${idx}`;
      });
    };

    const methods = [0, 1, 2, 3, 4].map((i) => makeMethod(i));

    const fakeClient = {
      m0: methods[0],
      m1: methods[1],
      m2: methods[2],
      m3: methods[3],
      m4: methods[4],
    };

    const proxied = createAuthRetryProxy(fakeClient, {
      refreshSession: refreshMock,
      signOut: signOutMock,
    });

    const results = await Promise.all([
      proxied.m0(),
      proxied.m1(),
      proxied.m2(),
      proxied.m3(),
      proxied.m4(),
    ]);

    expect(results).toEqual([
      'success-0',
      'success-1',
      'success-2',
      'success-3',
      'success-4',
    ]);

    // Exactly 1 refresh session call despite 5 concurrent requests
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).not.toHaveBeenCalled();
    // Each method called twice (1 failure + 1 retry)
    methods.forEach((m) => expect(m).toHaveBeenCalledTimes(2));
  });

  it('refresh failure signs out once and rethrows original error', async () => {
    const listMock = vi.fn().mockRejectedValue(
      new ApiError(
        401,
        { code: 'UNAUTHORIZED', message: 'Session expired' } as any,
        'Session expired'
      )
    );

    const refreshMock = vi.fn().mockResolvedValue(null); // Refresh failed
    const signOutMock = vi.fn().mockResolvedValue(undefined);

    const fakeClient = {
      devices: {
        list: listMock,
      },
    };

    const proxied = createAuthRetryProxy(fakeClient, {
      refreshSession: refreshMock,
      signOut: signOutMock,
    });

    await expect(proxied.devices.list()).rejects.toThrow();

    expect(listMock).toHaveBeenCalledTimes(1);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalledTimes(1);
  });

  it('api.auth.register calls raw unauthenticated client without retry proxy', async () => {
    const registerMock = vi.fn().mockRejectedValue(
      new ApiError(
        401,
        { code: 'UNAUTHORIZED', message: 'Should not refresh' } as any,
        'Should not refresh'
      )
    );

    const refreshMock = vi.fn().mockResolvedValue('token');
    const signOutMock = vi.fn().mockResolvedValue(undefined);

    const fakeClient = {
      auth: {
        register: registerMock,
      },
    };

    const proxied = createAuthRetryProxy(fakeClient, {
      refreshSession: refreshMock,
      signOut: signOutMock,
    });

    await expect(
      proxied.auth.register({
        email: 'test@example.com',
        password: 'pass',
        fullName: 'Test',
        deviceId: 'aabbccddeeff',
        claimCode: 'CODE',
      } as any)
    ).rejects.toThrow();

    expect(registerMock).toHaveBeenCalledTimes(1);
    expect(refreshMock).not.toHaveBeenCalled();
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it('correctly identifies 503 AUTH_UNAVAILABLE', () => {
    const authUnavailableError = new ApiError(
      503,
      { code: 'AUTH_UNAVAILABLE', message: 'Authentication service temporarily unavailable' } as any,
      'Authentication service temporarily unavailable'
    );
    expect(isAuthUnavailableError(authUnavailableError)).toBe(true);

    const generic503 = new ApiError(
      503,
      { code: 'GATEWAY_TIMEOUT', message: 'Gateway timeout' } as any,
      'Gateway timeout'
    );
    expect(isAuthUnavailableError(generic503)).toBe(false);

    const stringCode503 = new ApiError(503, 'AUTH_UNAVAILABLE', 'Temporarily unavailable');
    expect(isAuthUnavailableError(stringCode503)).toBe(true);
  });

  it('503 AUTH_UNAVAILABLE retries with backoff, does NOT refresh session, and does NOT sign out', async () => {
    let callCount = 0;
    const listMock = vi.fn().mockImplementation(async () => {
      callCount++;
      throw new ApiError(
        503,
        { code: 'AUTH_UNAVAILABLE', message: 'Service unavailable' } as any,
        'Service unavailable'
      );
    });

    const refreshMock = vi.fn().mockResolvedValue('token');
    const signOutMock = vi.fn().mockResolvedValue(undefined);
    const authUnavailableMock = vi.fn();

    const fakeClient = {
      devices: {
        list: listMock,
      },
    };

    const proxied = createAuthRetryProxy(fakeClient, {
      refreshSession: refreshMock,
      signOut: signOutMock,
      onAuthUnavailable: authUnavailableMock,
      maxUnavailableRetries: 2,
      initialBackoffMs: 10,
    });

    await expect(proxied.devices.list()).rejects.toThrow();

    // 1 initial call + 2 retries = 3 calls
    expect(callCount).toBe(3);
    expect(refreshMock).not.toHaveBeenCalled();
    expect(signOutMock).not.toHaveBeenCalled();
    expect(authUnavailableMock).toHaveBeenCalledWith(true);
  });
});
