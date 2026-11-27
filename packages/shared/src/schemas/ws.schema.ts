import { z } from 'zod';
import { RelayStateSchema } from './telemetry.schema';

export const WsChannelSchema = z.enum(['telemetry', 'device_status', 'alert']);

export const WsSubscribeMessageSchema = z.object({
  type: z.literal('subscribe'),
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  channels: z.array(WsChannelSchema).optional(),
});

export const WsUnsubscribeMessageSchema = z.object({
  type: z.literal('unsubscribe'),
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  channels: z.array(WsChannelSchema).optional(),
});

// REMOVED: WsRequestWaveformMessageSchema removed because PZEM hardware does not stream waveforms.

export const WsPingMessageSchema = z.object({
  type: z.literal('ping'),
  timestamp: z.string().optional(),
});

export const WsAuthMessageSchema = z.object({
  type: z.literal('auth'),
  token: z.string().min(1),
});

export const WsInboundMessageSchema = z.discriminatedUnion('type', [
  WsAuthMessageSchema,
  WsSubscribeMessageSchema,
  WsUnsubscribeMessageSchema,
  WsPingMessageSchema,
]);

export const WsDeviceStatusFrameSchema = z.object({
  type: z.literal('device_status'),
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  isOnline: z.boolean(),
  online: z.boolean().optional(),
  timestamp: z.string().datetime(),
  lastSeenAt: z.string().datetime().nullable().optional(),
  lastTelemetryAt: z.string().datetime().nullable().optional(),
  serverTime: z.string().datetime().optional(),
});

export type WsDeviceStatusFrame = z.infer<typeof WsDeviceStatusFrameSchema>;

export const WsRelayStateFrameSchema = z.object({
  type: z.literal('relay_state'),
  deviceId: z.string().regex(/^[0-9a-f]{12}$/i),
  relayState: RelayStateSchema,
  timestamp: z.string().datetime(),
  serverTime: z.string().datetime().optional(),
});

export type WsRelayStateFrame = z.infer<typeof WsRelayStateFrameSchema>;
