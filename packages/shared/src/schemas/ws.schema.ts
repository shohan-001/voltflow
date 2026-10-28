import { z } from 'zod';

export const WsChannelSchema = z.enum(['telemetry', 'waveform', 'device_status', 'alert']);

export const WsSubscribeMessageSchema = z.object({
  type: z.literal('subscribe'),
  deviceId: z.string().regex(/^[0-9A-Fa-f]{12}$/),
  channels: z.array(WsChannelSchema).optional(),
});

export const WsUnsubscribeMessageSchema = z.object({
  type: z.literal('unsubscribe'),
  deviceId: z.string().regex(/^[0-9A-Fa-f]{12}$/),
  channels: z.array(WsChannelSchema).optional(),
});

export const WsRequestWaveformMessageSchema = z.object({
  type: z.literal('request_waveform'),
  deviceId: z.string().regex(/^[0-9A-Fa-f]{12}$/),
});

export const WsPingMessageSchema = z.object({
  type: z.literal('ping'),
  timestamp: z.string().optional(),
});

export const WsInboundMessageSchema = z.discriminatedUnion('type', [
  WsSubscribeMessageSchema,
  WsUnsubscribeMessageSchema,
  WsRequestWaveformMessageSchema,
  WsPingMessageSchema,
]);
