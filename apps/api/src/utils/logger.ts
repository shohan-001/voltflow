import pino, { DestinationStream, Logger } from 'pino';

export const SENSITIVE_REDACT_PATHS = [
  'req.headers.authorization',
  'headers.authorization',
  'req.headers.cookie',
  'headers.cookie',
  'res.headers["set-cookie"]',
  'headers["set-cookie"]',
  'authorization',
  '*.authorization',
  '*.password',
  'body.password',
  'password',
  '*.claimCode',
  'body.claimCode',
  'claimCode',
  '*.claim_code',
  'body.claim_code',
  'claim_code',
  '*.claimCodeHash',
  'claimCodeHash',
  '*.claim_code_hash',
  'claim_code_hash',
  '*.token',
  'body.token',
  'token',
  '*.accessToken',
  'body.accessToken',
  'accessToken',
  '*.refreshToken',
  'body.refreshToken',
  'refreshToken',
  '*.mqttPassword',
  'mqttPassword',
  '*.MQTT_PASSWORD',
  'MQTT_PASSWORD',
  '*.mqtt_password',
  'mqtt_password',
];

export function createPinoLogger(destination?: DestinationStream, level?: string): Logger {
  const envLevel = process.env.NODE_ENV === 'test' ? 'silent' : 'info';
  return pino(
    {
      level: level || process.env.LOG_LEVEL || envLevel,
      redact: {
        paths: SENSITIVE_REDACT_PATHS,
        censor: '[REDACTED]',
      },
      formatters: {
        level(label) {
          return { level: label };
        },
      },
      serializers: {
        req(req) {
          return {
            id: req.id,
            method: req.method,
            url: req.url?.split('?', 1)[0],
            remoteAddress: req.ip || req.socket?.remoteAddress,
          };
        },
        res(res) {
          return {
            statusCode: res.statusCode,
          };
        },
      },
    },
    destination
  );
}
