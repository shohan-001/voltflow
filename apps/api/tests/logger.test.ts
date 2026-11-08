import { describe, expect, it } from 'vitest';
import { createPinoLogger } from '../src/utils/logger';

describe('Logger Redaction (Pino)', () => {
  it('redacts sensitive authorization headers, passwords, tokens, and claim codes', () => {
    const logs: string[] = [];
    const destination = {
      write(msg: string) {
        logs.push(msg);
      },
    };

    const logger = createPinoLogger(destination as any, 'info');

    // Log objects containing sensitive fields
    logger.info(
      {
        headers: {
          authorization: 'Bearer super-secret-bearer-jwt',
          contentType: 'application/json',
        },
        body: {
          password: 'superSecretPassword123!',
          claimCode: '4M6K8-9PQ2Z',
          token: 'sensitive-refresh-token',
          safeField: 'harmless-data',
        },
      },
      'Test audit event'
    );

    expect(logs.length).toBeGreaterThan(0);
    const loggedJson = JSON.parse(logs[0]);

    // Redacted fields should equal '[REDACTED]'
    expect(loggedJson.headers.authorization).toBe('[REDACTED]');
    expect(loggedJson.body.password).toBe('[REDACTED]');
    expect(loggedJson.body.claimCode).toBe('[REDACTED]');
    expect(loggedJson.body.token).toBe('[REDACTED]');

    // Safe field remains intact
    expect(loggedJson.body.safeField).toBe('harmless-data');

    // Plaintext values must NOT appear anywhere in the stringified output
    const rawOutput = logs[0];
    expect(rawOutput).not.toContain('super-secret-bearer-jwt');
    expect(rawOutput).not.toContain('superSecretPassword123!');
    expect(rawOutput).not.toContain('4M6K8-9PQ2Z');
    expect(rawOutput).not.toContain('sensitive-refresh-token');
  });
});
