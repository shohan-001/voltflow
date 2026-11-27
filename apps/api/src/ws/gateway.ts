import { FastifyRequest } from 'fastify';
import WebSocket from 'ws';
import { MeterTelemetry, RelayState, WsInboundMessageSchema } from '@smartmeter/shared';
import { VoltFlowSupabaseClient } from '../lib/supabase';
import { TokenAuthCache } from '../lib/tokenCache';
import { TelemetryIngestService } from '../ingest/telemetryIngest';
import { isAuthServiceFailure, logAuthDiagnostic } from '../plugins/auth';

interface ConnectedClient {
  id: string;
  socket: WebSocket;
  ip: string;
  userId: string | null;
  email: string | null;
  subscribedDevices: Set<string>;
  isAlive: boolean;
  authAttemptsCount: number;
  messageTimestamps: number[];
  lastTelemetrySentAt: Map<string, number>; // deviceId -> ms timestamp (<= 1/s throttle)
  backlogStartedAt: number; // ms timestamp when bufferedAmount > 64KB started
  authTimeoutTimer: NodeJS.Timeout | null;
  tokenExpiryTimer: NodeJS.Timeout | null;
  messageQueue: Promise<void>;
}

export interface WebSocketGatewayOptions {
  supabase: VoltFlowSupabaseClient;
  tokenCache: TokenAuthCache;
  telemetryIngest: TelemetryIngestService;
  logger?: any;
  maxUnauthSockets?: number;
  maxPerIp?: number;
}

export class WebSocketGateway {
  private readonly supabase: VoltFlowSupabaseClient;
  private readonly tokenCache: TokenAuthCache;
  private readonly telemetryIngest: TelemetryIngestService;
  private readonly logger?: any;

  private readonly maxUnauthSockets: number;
  private readonly maxPerIp: number;

  // Global unauthenticated sockets count
  private unauthCount = 0;

  // Active connections indexed by socket & by user ID
  private clients = new Set<ConnectedClient>();
  private userClients = new Map<string, Set<ConnectedClient>>();

  // Per-IP concurrent connection counts
  private ipConnectionCounts = new Map<string, number>();

  // Failed-auth limiter per IP: { timestamps, blockedUntil }
  private ipAuthFailures = new Map<string, { timestamps: number[]; blockedUntil: number }>();

  // Per-user subscribe rate limit: 30 attempts / minute
  private userSubscribeAttempts = new Map<string, number[]>();

  // Membership cache (max 10,000 entries LRU): `${userId}:${deviceId}` -> { isApproved: boolean, cachedAt: number }
  private membershipCache = new Map<string, { isApproved: boolean; cachedAt: number }>();

  // Background sweep timers
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private reverifyInterval: NodeJS.Timeout | null = null;
  private membershipCacheTimer: NodeJS.Timeout | null = null;
  private limiterSweepTimer: NodeJS.Timeout | null = null;

  // Cleanup unsubscribers for telemetry ingest listeners
  private unsubs: Array<() => void> = [];

  constructor(options: WebSocketGatewayOptions) {
    this.supabase = options.supabase;
    this.tokenCache = options.tokenCache;
    this.telemetryIngest = options.telemetryIngest;
    this.logger = options.logger;

    this.maxUnauthSockets = options.maxUnauthSockets ?? 200;
    this.maxPerIp = options.maxPerIp ?? 20;

    this.startGlobalListeners();
    this.startTimers();
  }

  /**
   * Helper to decode JWT expiry (epoch seconds) without external libraries.
   * Returns numeric exp or null if missing/malformed.
   */
  private getJwtExpiry(token: string): number | null {
    try {
      const parts = token.split('.');
      if (parts.length < 2) return null;
      const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
      const payload = JSON.parse(payloadJson);
      return typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp : null;
    } catch {
      return null;
    }
  }

  /**
   * Checks whether an IP address is currently blocked due to repeated auth failures.
   */
  public isIpBlocked(ip: string): boolean {
    const record = this.ipAuthFailures.get(ip);
    if (!record) return false;
    const now = Date.now();
    if (record.blockedUntil > now) return true;
    if (record.blockedUntil > 0 && record.blockedUntil <= now) {
      record.blockedUntil = 0;
      record.timestamps = record.timestamps.filter((t) => t > now - 60000);
      if (record.timestamps.length === 0) {
        this.ipAuthFailures.delete(ip);
        return false;
      }
    }
    return false;
  }

  /**
   * Records an authentication failure for the given IP address.
   * Blocks the IP for 60 seconds if failures reach 10 within 1 minute.
   */
  private recordIpAuthFailure(ip: string): boolean {
    const now = Date.now();
    let record = this.ipAuthFailures.get(ip);
    if (!record) {
      record = { timestamps: [], blockedUntil: 0 };
      this.ipAuthFailures.set(ip, record);
    }
    record.timestamps = record.timestamps.filter((t) => t > now - 60000);
    record.timestamps.push(now);
    if (record.timestamps.length >= 10) {
      record.blockedUntil = now + 60000;
      this.logger?.warn({ ip }, 'IP blocked for 60s due to >=10 failed auth attempts in 1 min');
      return true;
    }
    return false;
  }

  /**
   * Caches membership result enforcing 10,000 maximum entries (LRU: oldest evicted).
   */
  private setCachedMembership(key: string, isApproved: boolean, now: number): void {
    if (this.membershipCache.has(key)) {
      this.membershipCache.delete(key);
    } else if (this.membershipCache.size >= 10000) {
      const oldestKey = this.membershipCache.keys().next().value;
      if (oldestKey) {
        this.membershipCache.delete(oldestKey);
      }
    }
    this.membershipCache.set(key, { isApproved, cachedAt: now });
  }

  /**
   * Checks whether the user is an approved member of the target device.
   * Caches positive results for 30 seconds and NEGATIVE results for only 5 seconds.
   */
  public async isApprovedMember(userId: string, deviceId: string): Promise<boolean> {
    const normDevId = deviceId.toLowerCase();
    const cacheKey = `${userId}:${normDevId}`;
    const now = Date.now();

    const cached = this.membershipCache.get(cacheKey);
    if (cached) {
      const ttl = cached.isApproved ? 30000 : 5000;
      if (now - cached.cachedAt < ttl) {
        return cached.isApproved;
      }
      this.membershipCache.delete(cacheKey);
    }

    const { data: member, error } = await this.supabase
      .from('device_members')
      .select('status')
      .eq('device_id', normDevId)
      .eq('user_id', userId)
      .single();

    const isApproved = !error && member?.status === 'approved';
    this.setCachedMembership(cacheKey, isApproved, now);
    return isApproved;
  }

  /**
   * Publicly drops a cached membership entry for (userId, deviceId).
   */
  public invalidateMembership(userId: string, deviceId: string): void {
    const normDevId = deviceId.toLowerCase();
    const cacheKey = `${userId}:${normDevId}`;
    this.membershipCache.delete(cacheKey);
  }

  /**
   * Drops a user's subscriptions to a device immediately when access is revoked
   * (e.g. member removed or rejected).
   */
  public revokeDeviceAccess(userId: string, deviceId: string): void {
    const normDevId = deviceId.toLowerCase();
    this.invalidateMembership(userId, normDevId);

    const userSockets = this.userClients.get(userId);
    if (!userSockets) return;

    for (const client of userSockets) {
      if (client.subscribedDevices.has(normDevId)) {
        client.subscribedDevices.delete(normDevId);
        client.lastTelemetrySentAt.delete(normDevId);
        this.safeSend(client, {
          type: 'error',
          code: 'FORBIDDEN',
          deviceId: normDevId,
          message: 'Subscription revoked',
        });
      }
    }
  }

  /**
   * Main entry point when Fastify receives a WebSocket connection at /api/v1/ws.
   */
  public handleConnection(socket: WebSocket, req: FastifyRequest): void {
    const clientIp = req.ip || req.socket.remoteAddress || '127.0.0.1';

    // 1. IP Lockout Check
    if (this.isIpBlocked(clientIp)) {
      this.logger?.warn({ ip: clientIp }, 'Closing socket: IP temporarily blocked due to repeated auth failures');
      socket.close(4429, 'IP temporarily blocked');
      return;
    }

    // 2. Global Unauthenticated Sockets Cap
    if (this.unauthCount >= this.maxUnauthSockets) {
      this.logger?.warn(
        { unauthCount: this.unauthCount, cap: this.maxUnauthSockets },
        'Refusing WebSocket connection: global unauth sockets cap reached'
      );
      socket.close(1013, 'Try again later: server unauthenticated connection limit reached');
      return;
    }

    // 3. Per-IP Concurrent Connection Cap
    const currentForIp = this.ipConnectionCounts.get(clientIp) || 0;
    if (currentForIp >= this.maxPerIp) {
      this.logger?.warn(
        { ip: clientIp, count: currentForIp, cap: this.maxPerIp },
        'Refusing WebSocket connection: max connections per IP reached'
      );
      socket.close(4429, 'Connection limit exceeded: max connections per IP');
      return;
    }

    this.unauthCount++;
    this.ipConnectionCounts.set(clientIp, currentForIp + 1);

    const client: ConnectedClient = {
      id: crypto.randomUUID(),
      socket,
      ip: clientIp,
      userId: null,
      email: null,
      subscribedDevices: new Set(),
      isAlive: true,
      authAttemptsCount: 0,
      messageTimestamps: [],
      lastTelemetrySentAt: new Map(),
      backlogStartedAt: 0,
      authTimeoutTimer: null,
      tokenExpiryTimer: null,
      messageQueue: Promise.resolve(),
    };

    this.clients.add(client);

    // Initial 5-second authentication window
    client.authTimeoutTimer = setTimeout(() => {
      if (!client.userId) {
        this.logger?.debug({ clientId: client.id }, 'WebSocket closed: unauthenticated after 5s');
        socket.close(4401, 'Authentication timeout');
      }
    }, 5000);
    if (client.authTimeoutTimer.unref) {
      client.authTimeoutTimer.unref();
    }

    // Socket Event Listeners
    socket.on('pong', () => {
      client.isAlive = true;
    });

    // Serialize inbound messages strictly one at a time via promise queue
    socket.on('message', (data: Buffer | string) => {
      client.messageQueue = client.messageQueue
        .then(() => this.handleClientMessage(client, data))
        .catch((err) => {
          this.logger?.error({ err, clientId: client.id }, 'Error processing queued client message');
        });
    });

    socket.on('close', () => {
      this.cleanupClient(client);
    });

    socket.on('error', (err) => {
      this.logger?.warn({ err, clientId: client.id }, 'WebSocket client connection error');
      this.cleanupClient(client);
    });
  }

  private async handleClientMessage(client: ConnectedClient, rawData: Buffer | string): Promise<void> {
    const now = Date.now();

    // Inbound rate limit: max 20 messages per second
    const oneSecAgo = now - 1000;
    client.messageTimestamps = client.messageTimestamps.filter((t) => t > oneSecAgo);
    if (client.messageTimestamps.length >= 20) {
      this.logger?.warn({ clientId: client.id }, 'WebSocket rate limit exceeded (>20 msg/s); closing 4429');
      client.socket.close(4429, 'Rate limit exceeded');
      return;
    }
    client.messageTimestamps.push(now);

    // Parse payload
    let json: any;
    try {
      const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
      json = JSON.parse(text);
    } catch {
      this.safeSend(client, { type: 'error', code: 'MALFORMED_JSON', message: 'Payload must be valid JSON' });
      return;
    }

    const parseResult = WsInboundMessageSchema.safeParse(json);
    if (!parseResult.success) {
      this.safeSend(client, { type: 'error', code: 'INVALID_FRAME', message: 'Unknown or invalid message format' });
      return;
    }

    const msg = parseResult.data;

    // Handle Auth Frame
    if (msg.type === 'auth') {
      client.authAttemptsCount++;
      if (client.authAttemptsCount > 3) {
        this.logger?.warn(
          { clientId: client.id, attempts: client.authAttemptsCount },
          'WebSocket auth rejected: maximum 3 auth frames exceeded'
        );
        client.socket.close(4429, 'Maximum authentication attempts exceeded');
        return;
      }

      await this.handleAuthMessage(client, msg.token);
      return;
    }

    // Ping Frame (supported even unauthenticated)
    if (msg.type === 'ping') {
      client.isAlive = true;
      this.safeSend(client, { type: 'pong', timestamp: new Date().toISOString() });
      return;
    }

    // All subsequent actions require authentication
    if (!client.userId) {
      client.socket.close(4401, 'Unauthorized');
      return;
    }

    // Handle Subscription Frames
    if (msg.type === 'subscribe') {
      await this.handleSubscribe(client, msg.deviceId);
      return;
    }

    if (msg.type === 'unsubscribe') {
      this.handleUnsubscribe(client, msg.deviceId);
      return;
    }
  }

  private async handleAuthMessage(client: ConnectedClient, token: string): Promise<void> {
    try {
      // 1. Inspect and REQUIRE numeric exp claim
      const exp = this.getJwtExpiry(token);
      if (exp === null || typeof exp !== 'number') {
        this.logger?.debug({ clientId: client.id }, 'WebSocket auth rejected: missing numeric exp claim');
        const blocked = this.recordIpAuthFailure(client.ip);
        client.socket.close(blocked ? 4429 : 4401, 'Token missing numeric exp claim');
        return;
      }

      const nowEpochSec = Math.floor(Date.now() / 1000);
      if (exp <= nowEpochSec) {
        this.logger?.debug({ clientId: client.id }, 'WebSocket auth rejected: token expired');
        const blocked = this.recordIpAuthFailure(client.ip);
        client.socket.close(blocked ? 4429 : 4401, 'Token expired');
        return;
      }

      // 2. Verify token with cache fallback / Supabase
      let user = this.tokenCache.get(token);
      if (!user) {
        let authResult: { data: any; error: any };
        try {
          authResult = await this.supabase.auth.getUser(token);
        } catch (fetchErr: any) {
          logAuthDiagnostic(this.logger, fetchErr, 'WebSocket auth network/timeout exception');
          this.safeSend(client, {
            type: 'error',
            code: 'AUTH_UNAVAILABLE',
            message: 'Authentication service temporarily unavailable',
          });
          client.socket.close(1011, 'Authentication service unavailable');
          return;
        }

        const { data, error } = authResult;
        if (error || !data?.user) {
          if (error && isAuthServiceFailure(error)) {
            logAuthDiagnostic(this.logger, error, 'WebSocket upstream auth service error');
            this.safeSend(client, {
              type: 'error',
              code: 'AUTH_UNAVAILABLE',
              message: 'Authentication service temporarily unavailable',
            });
            client.socket.close(1011, 'Authentication service unavailable');
            return;
          }

          this.logger?.debug({ clientId: client.id }, 'WebSocket auth rejected: invalid Supabase token');
          const blocked = this.recordIpAuthFailure(client.ip);
          client.socket.close(blocked ? 4429 : 4401, 'Unauthorized');
          return;
        }

        let profile: { is_admin?: boolean } | null = null;
        try {
          const { data: pData, error: pError } = await this.supabase
            .from('profiles')
            .select('is_admin')
            .eq('id', data.user.id)
            .single();

          if (pError && isAuthServiceFailure(pError)) {
            logAuthDiagnostic(this.logger, pError, 'Database error retrieving profile during WebSocket auth');
            this.safeSend(client, {
              type: 'error',
              code: 'AUTH_UNAVAILABLE',
              message: 'Authentication service temporarily unavailable',
            });
            client.socket.close(1011, 'Authentication service unavailable');
            return;
          }
          profile = pData;
        } catch (pErr: any) {
          if (isAuthServiceFailure(pErr)) {
            logAuthDiagnostic(this.logger, pErr, 'Database failure reading profile in WS auth');
            this.safeSend(client, {
              type: 'error',
              code: 'AUTH_UNAVAILABLE',
              message: 'Authentication service temporarily unavailable',
            });
            client.socket.close(1011, 'Authentication service unavailable');
            return;
          }
        }

        const userContext = {
          userId: data.user.id,
          email: data.user.email || '',
          isAdmin: Boolean(profile?.is_admin),
        };
        this.tokenCache.set(token, userContext);
        user = this.tokenCache.get(token);
      }

      if (!user) {
        const blocked = this.recordIpAuthFailure(client.ip);
        client.socket.close(blocked ? 4429 : 4401, 'Unauthorized');
        return;
      }

      const authUser = user;

      // 3. Token refresh check: If already authenticated, MUST belong to same userId
      if (client.userId !== null && client.userId !== authUser.userId) {
        this.logger?.warn(
          { clientId: client.id, origUser: client.userId, newUser: authUser.userId },
          'Token refresh rejected: user mismatch'
        );
        const blocked = this.recordIpAuthFailure(client.ip);
        this.cleanupClient(client);
        client.socket.close(blocked ? 4429 : 4401, 'User identity mismatch on refresh');
        return;
      }

      // 4. Concurrent connections per user check (max 5)
      const existingUserSockets = this.userClients.get(authUser.userId) || new Set();
      if (!client.userId && existingUserSockets.size >= 5) {
        this.logger?.warn({ userId: authUser.userId }, 'Refusing 6th concurrent WebSocket connection for user');
        client.socket.close(4429, 'Connection limit exceeded: max 5 concurrent connections per user');
        return;
      }

      // Clear initial auth timeout
      if (client.authTimeoutTimer) {
        clearTimeout(client.authTimeoutTimer);
        client.authTimeoutTimer = null;
      }

      // Clear existing expiry timer if refreshing token
      if (client.tokenExpiryTimer) {
        clearTimeout(client.tokenExpiryTimer);
        client.tokenExpiryTimer = null;
      }

      // Set schedule to close socket when token expires unless refreshed
      const msUntilExpiry = Math.max(0, (exp - nowEpochSec) * 1000);
      client.tokenExpiryTimer = setTimeout(() => {
        this.logger?.debug({ clientId: client.id, userId: client.userId }, 'WebSocket token expired; closing 4401');
        client.socket.close(4401, 'Token expired');
      }, msUntilExpiry);
      if (client.tokenExpiryTimer.unref) {
        client.tokenExpiryTimer.unref();
      }

      // Bind authenticated user identity
      const isInitialAuth = client.userId === null;
      if (isInitialAuth) {
        this.unauthCount = Math.max(0, this.unauthCount - 1);
      }

      client.userId = authUser.userId;
      client.email = authUser.email;

      if (!this.userClients.has(authUser.userId)) {
        this.userClients.set(authUser.userId, new Set());
      }
      this.userClients.get(authUser.userId)!.add(client);

      if (isInitialAuth) {
        this.safeSend(client, {
          type: 'auth_ack',
          userId: authUser.userId,
          serverTime: new Date().toISOString(),
        });
      }
    } catch (err: any) {
      if (isAuthServiceFailure(err)) {
        logAuthDiagnostic(this.logger, err, 'Unexpected service error during WebSocket auth');
        this.safeSend(client, {
          type: 'error',
          code: 'AUTH_UNAVAILABLE',
          message: 'Authentication service temporarily unavailable',
        });
        client.socket.close(1011, 'Authentication service unavailable');
        return;
      }
      this.logger?.error({ err, clientId: client.id }, 'Unexpected error during WebSocket auth');
      const blocked = this.recordIpAuthFailure(client.ip);
      client.socket.close(blocked ? 4429 : 4401, 'Authentication error');
    }
  }

  private async handleSubscribe(client: ConnectedClient, deviceId: string): Promise<void> {
    const normDevId = deviceId.toLowerCase();

    // 1. Per-user subscribe rate limit: 30 attempts / minute across all user connections
    const now = Date.now();
    const oneMinAgo = now - 60000;
    let attempts = this.userSubscribeAttempts.get(client.userId!) || [];
    attempts = attempts.filter((t) => t > oneMinAgo);
    if (attempts.length >= 30) {
      this.userSubscribeAttempts.set(client.userId!, attempts);
      this.safeSend(client, {
        type: 'error',
        code: 'RATE_LIMITED',
        message: 'Subscribe rate limit exceeded: max 30 subscribe attempts per minute',
        deviceId: normDevId,
      });
      return; // Connection stays open!
    }
    attempts.push(now);
    this.userSubscribeAttempts.set(client.userId!, attempts);

    // 2. Pre-check: connection limit: at most 5 subscribed devices per connection
    if (client.subscribedDevices.size >= 5 && !client.subscribedDevices.has(normDevId)) {
      this.safeSend(client, {
        type: 'error',
        code: 'SUBSCRIPTION_LIMIT_EXCEEDED',
        message: 'Maximum 5 subscribed devices per connection',
        deviceId: normDevId,
      });
      return;
    }

    // 3. Verify user is an approved member of this device
    const approved = await this.isApprovedMember(client.userId!, normDevId);
    if (!approved) {
      // Do not reveal whether device exists!
      this.safeSend(client, {
        type: 'error',
        code: 'FORBIDDEN',
        deviceId: normDevId,
      });
      return;
    }

    // 4. RE-CHECK 5-device cap after membership lookup, immediately before adding
    if (client.subscribedDevices.size >= 5 && !client.subscribedDevices.has(normDevId)) {
      this.safeSend(client, {
        type: 'error',
        code: 'SUBSCRIPTION_LIMIT_EXCEEDED',
        message: 'Maximum 5 subscribed devices per connection',
        deviceId: normDevId,
      });
      return;
    }

    client.subscribedDevices.add(normDevId);

    // Send subscription ack
    const nowIso = new Date().toISOString();
    this.safeSend(client, {
      type: 'subscription_ack',
      deviceId: normDevId,
      serverTime: nowIso,
    });

    // Resolve current device state from in-memory ingest, falling back to DB row on cold start
    const latest = this.telemetryIngest.getLatest(normDevId);
    const deviceState = this.telemetryIngest.getDeviceState(normDevId);
    let currentOnline = deviceState?.online;
    let currentRelayState: RelayState | undefined = deviceState?.relayState ?? latest?.relayState;
    let lastSeenAtIso: string | null = deviceState?.lastSeenAt ? deviceState.lastSeenAt.toISOString() : null;
    const lastTelemetryAtIso: string | null = deviceState?.lastTelemetryAt
      ? deviceState.lastTelemetryAt.toISOString()
      : latest?.timestamp ?? null;

    if (currentOnline === undefined || currentRelayState === undefined || lastSeenAtIso === null) {
      try {
        const { data: devRow } = await this.supabase
          .from('devices')
          .select('online, relay_state, last_seen_at')
          .eq('id', normDevId)
          .maybeSingle();
        if (devRow) {
          if (currentOnline === undefined) currentOnline = Boolean(devRow.online);
          if (currentRelayState === undefined && (devRow.relay_state === 'ON' || devRow.relay_state === 'OFF')) {
            currentRelayState = devRow.relay_state;
          }
          if (lastSeenAtIso === null && devRow.last_seen_at) {
            lastSeenAtIso = new Date(devRow.last_seen_at).toISOString();
          }
        }
      } catch {
        // Non-fatal fallback
      }
    }

    // Send latest cached reading immediately if fresh (< 15 s old, matching telemetry ingest offline window)
    if (latest) {
      const readingAgeMs = Date.now() - new Date(latest.timestamp).getTime();
      if (readingAgeMs < 15000) {
        client.lastTelemetrySentAt.set(normDevId, Date.now());
        this.safeSend(client, {
          type: 'telemetry',
          deviceId: normDevId,
          telemetry: latest,
          serverTime: nowIso,
        });
      }
    }

    // ALWAYS send current device_status AND current relay_state snapshot on subscribe
    const resolvedOnline = Boolean(currentOnline);
    const resolvedRelay: RelayState = currentRelayState === 'OFF' ? 'OFF' : 'ON';
    this.safeSend(client, {
      type: 'device_status',
      deviceId: normDevId,
      isOnline: resolvedOnline,
      online: resolvedOnline,
      timestamp: nowIso,
      lastSeenAt: lastSeenAtIso,
      lastTelemetryAt: lastTelemetryAtIso,
      serverTime: nowIso,
    });

    this.safeSend(client, {
      type: 'relay_state',
      deviceId: normDevId,
      relayState: resolvedRelay,
      timestamp: nowIso,
      serverTime: nowIso,
    });
  }

  private handleUnsubscribe(client: ConnectedClient, deviceId: string): void {
    const normDevId = deviceId.toLowerCase();
    client.subscribedDevices.delete(normDevId);
    client.lastTelemetrySentAt.delete(normDevId);

    this.safeSend(client, {
      type: 'unsubscribe_ack',
      deviceId: normDevId,
      serverTime: new Date().toISOString(),
    });
  }

  private startGlobalListeners(): void {
    // 1. Live 1 Hz Telemetry Broadcast
    const unsubTelemetry = this.telemetryIngest.subscribe('*', (telemetry: MeterTelemetry) => {
      this.broadcastTelemetry(telemetry);
    });
    this.unsubs.push(unsubTelemetry);

    // 2. Device Online/Offline Transitions
    const unsubStatus = this.telemetryIngest.onStatusChange((deviceId: string, online: boolean) => {
      this.broadcastDeviceStatus(deviceId, online);
    });
    this.unsubs.push(unsubStatus);

    // 3. Relay State Changes
    const unsubRelay = this.telemetryIngest.onRelayStateChange((deviceId: string, relayState: RelayState) => {
      this.broadcastRelayState(deviceId, relayState);
    });
    this.unsubs.push(unsubRelay);
  }

  private broadcastTelemetry(telemetry: MeterTelemetry): void {
    const normDevId = telemetry.deviceId.toLowerCase();
    const now = Date.now();

    for (const client of this.clients) {
      if (!client.userId || !client.subscribedDevices.has(normDevId)) {
        continue;
      }

      // Throttle: ~1 telemetry frame per second per device without dropping slightly early 1 Hz packets
      const lastSent = client.lastTelemetrySentAt.get(normDevId) || 0;
      if (now - lastSent < 750) {
        continue;
      }

      // Backpressure Check: bufferedAmount > 64 KB (65536 bytes)
      if (client.socket.bufferedAmount > 64 * 1024) {
        if (client.backlogStartedAt === 0) {
          client.backlogStartedAt = now;
        } else if (now - client.backlogStartedAt > 30000) {
          this.logger?.warn({ clientId: client.id }, 'Closing socket: persistent backlog > 64KB for 30s');
          client.socket.close(1008, 'Persistent backpressure timeout');
        }
        // Skip frame
        continue;
      } else {
        client.backlogStartedAt = 0;
      }

      client.lastTelemetrySentAt.set(normDevId, now);
      this.safeSend(client, {
        type: 'telemetry',
        deviceId: normDevId,
        telemetry,
        serverTime: new Date().toISOString(),
      });
    }
  }

  private broadcastDeviceStatus(deviceId: string, online: boolean): void {
    const normDevId = deviceId.toLowerCase();
    const nowIso = new Date().toISOString();
    const deviceState = this.telemetryIngest.getDeviceState(normDevId);
    const lastSeenAtIso = deviceState?.lastSeenAt ? deviceState.lastSeenAt.toISOString() : null;
    const lastTelemetryAtIso = deviceState?.lastTelemetryAt
      ? deviceState.lastTelemetryAt.toISOString()
      : null;
    for (const client of this.clients) {
      if (client.userId && client.subscribedDevices.has(normDevId)) {
        // Backpressure check: skip rather than send when backlogged
        if (client.socket.bufferedAmount > 64 * 1024) {
          continue;
        }

        this.safeSend(client, {
          type: 'device_status',
          deviceId: normDevId,
          isOnline: online,
          online,
          timestamp: nowIso,
          lastSeenAt: lastSeenAtIso,
          lastTelemetryAt: lastTelemetryAtIso,
          serverTime: nowIso,
        });
      }
    }
  }

  private broadcastRelayState(deviceId: string, relayState: RelayState): void {
    const normDevId = deviceId.toLowerCase();
    const nowIso = new Date().toISOString();
    for (const client of this.clients) {
      if (client.userId && client.subscribedDevices.has(normDevId)) {
        // Backpressure check: skip rather than send when backlogged
        if (client.socket.bufferedAmount > 64 * 1024) {
          continue;
        }

        this.safeSend(client, {
          type: 'relay_state',
          deviceId: normDevId,
          relayState,
          timestamp: nowIso,
          serverTime: nowIso,
        });
      }
    }
  }

  public broadcastAlert(deviceId: string, alert: import('@smartmeter/shared').AlertEventItem): void {
    const normDevId = deviceId.toLowerCase();
    for (const client of this.clients) {
      if (client.userId && client.subscribedDevices.has(normDevId)) {
        // Backpressure check: skip rather than buffer when client is backed up > 64 KB
        if (client.socket.bufferedAmount > 64 * 1024) {
          continue;
        }

        this.safeSend(client, {
          type: 'alert',
          deviceId: normDevId,
          event: alert,
          serverTime: new Date().toISOString(),
        });
      }
    }
  }

  private safeSend(client: ConnectedClient, payload: any): void {
    if (client.socket.readyState === 1) { // 1 = OPEN
      try {
        client.socket.send(JSON.stringify(payload));
      } catch (err) {
        this.logger?.debug({ err, clientId: client.id }, 'Failed to send WebSocket message');
      }
    }
  }

  private startTimers(): void {
    // 1. Heartbeat every 30s (ping / pong)
    this.heartbeatInterval = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          this.logger?.debug({ clientId: client.id }, 'Terminating dead WebSocket (missing pong)');
          client.socket.terminate();
          this.cleanupClient(client);
          continue;
        }

        client.isAlive = false;
        try {
          client.socket.ping();
          this.safeSend(client, { type: 'ping', timestamp: new Date().toISOString() });
        } catch {
          client.socket.terminate();
          this.cleanupClient(client);
        }
      }
    }, 30000);
    if (this.heartbeatInterval.unref) {
      this.heartbeatInterval.unref();
    }

    // 2. Active subscription re-verification every 60s
    this.reverifyInterval = setInterval(async () => {
      await this.reverifyAllActiveSubscriptions();
    }, 60000);
    if (this.reverifyInterval.unref) {
      this.reverifyInterval.unref();
    }

    // 3. Cleanup stale entries in membership cache
    this.membershipCacheTimer = setInterval(() => {
      const now = Date.now();
      for (const [key, val] of this.membershipCache.entries()) {
        const ttl = val.isApproved ? 30000 : 5000;
        if (now - val.cachedAt > ttl) {
          this.membershipCache.delete(key);
        }
      }
    }, 60000);
    if (this.membershipCacheTimer.unref) {
      this.membershipCacheTimer.unref();
    }

    // 4. Cleanup stale per-IP auth failure and subscribe limiter maps
    this.limiterSweepTimer = setInterval(() => {
      const now = Date.now();
      for (const [userId, timestamps] of this.userSubscribeAttempts.entries()) {
        const filtered = timestamps.filter((t) => t > now - 60000);
        if (filtered.length === 0) {
          this.userSubscribeAttempts.delete(userId);
        } else {
          this.userSubscribeAttempts.set(userId, filtered);
        }
      }

      for (const [ip, record] of this.ipAuthFailures.entries()) {
        if (record.blockedUntil <= now) {
          record.timestamps = record.timestamps.filter((t) => t > now - 60000);
          if (record.timestamps.length === 0) {
            this.ipAuthFailures.delete(ip);
          }
        }
      }
    }, 60000);
    if (this.limiterSweepTimer.unref) {
      this.limiterSweepTimer.unref();
    }
  }

  public async reverifyAllActiveSubscriptions(): Promise<void> {
    for (const client of this.clients) {
      if (!client.userId || client.subscribedDevices.size === 0) continue;

      for (const deviceId of Array.from(client.subscribedDevices)) {
        // Query DB directly (bypass cache)
        const { data: member, error } = await this.supabase
          .from('device_members')
          .select('status')
          .eq('device_id', deviceId)
          .eq('user_id', client.userId)
          .single();

        const stillApproved = !error && member?.status === 'approved';
        if (!stillApproved) {
          client.subscribedDevices.delete(deviceId);
          client.lastTelemetrySentAt.delete(deviceId);
          this.safeSend(client, {
            type: 'error',
            code: 'FORBIDDEN',
            deviceId,
            message: 'Membership revoked',
          });
        }
      }
    }
  }

  private cleanupClient(client: ConnectedClient): void {
    if (client.authTimeoutTimer) {
      clearTimeout(client.authTimeoutTimer);
      client.authTimeoutTimer = null;
    }
    if (client.tokenExpiryTimer) {
      clearTimeout(client.tokenExpiryTimer);
      client.tokenExpiryTimer = null;
    }

    this.clients.delete(client);

    if (client.userId === null) {
      this.unauthCount = Math.max(0, this.unauthCount - 1);
    }

    // Prune per-IP connection count
    const ipCount = (this.ipConnectionCounts.get(client.ip) || 1) - 1;
    if (ipCount <= 0) {
      this.ipConnectionCounts.delete(client.ip);
    } else {
      this.ipConnectionCounts.set(client.ip, ipCount);
    }

    // Clean client out of userClients for whichever userId it was registered under
    if (client.userId) {
      const userSockets = this.userClients.get(client.userId);
      if (userSockets) {
        userSockets.delete(client);
        if (userSockets.size === 0) {
          this.userClients.delete(client.userId);
        }
      }
    }
  }

  public async closeAll(code = 1001, reason = 'Server shutting down'): Promise<void> {
    const promises: Promise<void>[] = [];
    for (const client of this.clients) {
      if (client.socket.readyState === 1) {
        const p = new Promise<void>((resolve) => {
          const timeout = setTimeout(() => {
            try {
              client.socket.terminate();
            } catch {}
            resolve();
          }, 500);
          if (timeout.unref) timeout.unref();

          client.socket.once('close', () => {
            clearTimeout(timeout);
            resolve();
          });

          try {
            client.socket.close(code, reason);
          } catch {
            clearTimeout(timeout);
            resolve();
          }
        });
        promises.push(p);
      } else {
        try {
          client.socket.terminate();
        } catch {}
      }
    }

    await Promise.all(promises);
    this.clients.clear();
    this.userClients.clear();
  }

  public async close(): Promise<void> {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    if (this.reverifyInterval) clearInterval(this.reverifyInterval);
    if (this.membershipCacheTimer) clearInterval(this.membershipCacheTimer);
    if (this.limiterSweepTimer) clearInterval(this.limiterSweepTimer);

    for (const unsub of this.unsubs) {
      try {
        unsub();
      } catch {}
    }
    this.unsubs = [];

    await this.closeAll(1001, 'Gateway closed');
  }

  // --- Test & Inspection Accessors ---

  public getUserClientsCount(userId: string): number {
    return this.userClients.get(userId)?.size ?? 0;
  }

  public getUnauthCount(): number {
    return this.unauthCount;
  }

  public getIpConnectionCount(ip: string): number {
    return this.ipConnectionCounts.get(ip) ?? 0;
  }

  public getMembershipCacheSize(): number {
    return this.membershipCache.size;
  }
}
