# WebSocket Real-Time Gateway Specification

## 1. Overview & Connection Architecture

The VoltFlow API provides a secure, full-duplex WebSocket stream at `/api/v1/ws` for streaming low-latency 1 Hz telemetry, device availability changes (`online`/`offline`), and live relay state transitions (`ON`/`OFF`) directly to the **React Web Dashboard** and **Expo Mobile App**.

### Connection Endpoint
```text
wss://api.smartmeter.ceb.lk/api/v1/ws
```

> [!IMPORTANT]
> **Authentication via First Frame**:
> Unlike older implementations that passed tokens in query strings, VoltFlow strictly requires authentication via the **first inbound frame** (`{ "type": "auth", "token": "..." }`) sent within 5 seconds of connection.
> **Tokens MUST NEVER appear in URLs, query strings, or WebSocket subprotocols** to prevent token leakage into reverse-proxy access logs, browser history, or edge telemetry.

---

## 2. Handshake, Capacity & Security Rules

### 2.1 HTTP Upgrade & Origin Validation
- **CORS Allow-List**: On the initial HTTP upgrade request, the server validates the `Origin` header against configured `CORS_ORIGINS`.
  - Disallowed origins are rejected immediately with HTTP `403 Forbidden` during upgrade before the WebSocket handshake completes.
  - Missing `Origin` headers are permitted **only** in development/test environments (`NODE_ENV=development` or `NODE_ENV=test`) to allow CLI tools (`wscat`, `curl`).
- **Global HTTP Rate Limiting on Upgrade**: The server-wide `@fastify/rate-limit` (120 requests/minute per IP) wraps the `/api/v1/ws` upgrade route on the `onRequest` hook. Excess HTTP upgrade attempts receive HTTP `429 Too Many Requests` (`TOO_MANY_REQUESTS`) before any WebSocket handshake can proceed.
- **Failed-Auth IP Lockout on Upgrade**: If an IP incurs 10 authentication failures within a 60-second sliding window, all subsequent HTTP upgrade requests from that IP are immediately rejected with HTTP `429 Too Many Requests` for 60 seconds without creating a socket.
- **Maximum Payload Size**: Configured at **4 KB (4,096 bytes)** (`maxPayload: 4096`). Oversized frames immediately terminate the socket with close code `1009 (Message Too Big)`.

### 2.2 Connection & Subscription Capacity Limits
- **Global Unauthenticated Sockets Cap**: Max `WS_MAX_UNAUTH` (default **200**) concurrent unauthenticated sockets across the entire cluster. Sockets beyond this capacity are terminated immediately before consuming parsing or auth resources with close code `1013 (Try Again Later)`.
- **Per-IP Concurrent Connection Cap**: Max `WS_MAX_PER_IP` (default **20**) concurrent sockets per client IP (honouring `trustProxy` via Fastify's `request.ip`). Sockets exceeding this limit are closed immediately with close code `4429 (Too Many Requests)`. Per-IP counters are pruned promptly on socket disconnect.
- **Max Connections Per User**: At most **5 concurrent WebSocket connections** per user UUID. A 6th connection attempt is rejected with close code `4429 (Too Many Requests)`.
- **Max Subscribed Devices**: At most **5 devices subscribed per connection**. Attempting to subscribe to a 6th device returns an in-band error `{ "type": "error", "code": "SUBSCRIPTION_LIMIT_EXCEEDED" }`.
- **Max Auth Frames Per Connection**: At most **3 auth frames** per connection lifetime (initial auth + up to 2 token refreshes). A 4th auth frame immediately terminates the socket with close code `4429 (Too Many Requests)`.
- **Per-User Subscribe Abuse Limiter**: At most **30 subscribe attempts per minute** across all of a user's concurrent connections. Excess attempts return `{ "type": "error", "code": "RATE_LIMITED", "deviceId": "..." }`, while leaving the WebSocket connection open and responsive to pings/telemetry.
- **Inbound Message Rate Limiter**: 20 inbound messages per second per connection. Exceeding this rate immediately closes the socket with close code `4429 (Rate Limit Exceeded)`.
- **Serialized Inbound Processing**: Inbound frames are processed strictly sequentially one-at-a-time per connection via a FIFO promise queue to prevent race conditions during rapid message bursts. The 5-device subscription limit is re-verified atomically *after* the asynchronous membership lookup, immediately prior to registering the subscription.
- **Heartbeat & Keepalive**:
  - The server pings clients every 30 seconds (`ws.ping()`).
  - Missing pong on the subsequent cycle marks the client inactive and terminates the socket with close code `1006` or `1000`.

### 2.3 Membership Checks & In-Process Dynamic Revocation
- **Approved Members Only**: Only users with `status === 'approved'` (owner or approved member) may subscribe to a device feed.
- **Privacy Preservation**: If a non-member or rejected member attempts to subscribe, the server replies with:
  ```json
  {
    "type": "error",
    "code": "FORBIDDEN",
    "deviceId": "a0b7651234ab",
    "message": "Access denied"
  }
  ```
  This is returned without revealing whether the device ID exists in the system.
- **LRU Membership Cache (10,000 entries max)**: Device membership status is cached in an in-memory LRU cache capped at 10,000 entries (oldest evicted when full).
  - Positive results (`approved`) are cached for **30 seconds**.
  - Negative results (`rejected`, `pending`, non-member) are cached for only **5 seconds**, allowing newly approved applicants to retry subscribing without an extended 30-second wait.
- **Immediate In-Process Cache Invalidation & Revocation**:
  - When an owner approves a pending member (`POST /devices/:id/members/:userId/approve`), the API immediately invokes `wsGateway.invalidateMembership(userId, deviceId)`, clearing negative cache entries so the user can subscribe immediately.
  - When an owner removes or rejects a member (`DELETE /devices/:id/members/:userId` or `POST /devices/:id/members/:userId/reject`), the API invokes `wsGateway.invalidateMembership(userId, deviceId)` and `wsGateway.revokeDeviceAccess(userId, deviceId)`, tearing down active subscriptions across all user sockets immediately.
- **60-Second Periodic Re-verification**: All active subscriptions are re-validated against the database every 60 seconds to catch out-of-band role changes.

### 2.4 Token Expiry & Refresh
- **Mandatory Numeric `exp` Claim**: Every token must carry a valid numeric JWT `exp` expiration claim. Tokens missing or having a non-numeric `exp` claim are immediately rejected with close code `4401 (Unauthorized)`.
- **Automatic Expiry Disconnect**: If the token expires during an active session, a timer terminates the socket with close code `4401 (Token Expired)`.
- **In-Session Refresh**: The client may refresh authentication before expiry by sending a new `{ "type": "auth", "token": "<new-jwt>" }` frame over the open socket.
- **Refresh Identity Lock**: A refresh frame on an already-authenticated connection MUST decode to the **SAME `userId`** as the initial connection. Attempting to swap user identity causes immediate termination with close code `4401 (Unauthorized)` and purges all connection state from `userClients`.

### 2.5 Backpressure Management
- If a slow client's `socket.bufferedAmount` exceeds **64 KB**, the server skips sending telemetry frames (`telemetry`), device status updates (`device_status`), and relay state transitions (`relay_state`) to prevent unbounded buffer growth.
- If the buffer remains backed up continuously for more than **30 seconds**, the server terminates the socket to reclaim resources.

---

## 3. Client-to-Server Messages (Inbound)

All client frames are JSON objects with a mandatory `type` property.

### 3.1 Initial Authentication (`auth`)
**Must be sent within 5 seconds of establishing the WebSocket connection.**
```json
{
  "type": "auth",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

### 3.2 Subscribe to Device (`subscribe`)
```json
{
  "type": "subscribe",
  "deviceId": "aabbccddeeff"
}
```

### 3.3 Unsubscribe from Device (`unsubscribe`)
```json
{
  "type": "unsubscribe",
  "deviceId": "aabbccddeeff"
}
```

### 3.4 Ping (`ping`)
```json
{
  "type": "ping",
  "timestamp": "2026-11-08T08:30:00.000Z"
}
```

---

## 4. Server-to-Client Messages (Outbound)

### 4.1 Authentication Acknowledgment (`auth_ack`)
Sent immediately after a valid `auth` frame is accepted:
```json
{
  "type": "auth_ack",
  "userId": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "email": "user@example.com"
}
```

### 4.2 Live Telemetry (`telemetry`)
Emitted at most 1 frame per second per device per connection. When subscribing, the latest cached reading is sent immediately if it is younger than 5 seconds.
```json
{
  "type": "telemetry",
  "deviceId": "aabbccddeeff",
  "telemetry": {
    "deviceId": "aabbccddeeff",
    "timestamp": "2026-11-08T08:30:01.000Z",
    "voltageRms": 230.45,
    "currentRms": 5.218,
    "activePower": 1201.5,
    "reactivePower": -145.2,
    "apparentPower": 1210.24,
    "powerFactor": 0.993,
    "frequency": 49.98,
    "energyActive": 14.2853,
    "energyReactive": 1.4521,
    "relayState": "ON"
  },
  "serverTime": "2026-11-08T08:30:01.020Z"
}
```

### 4.3 Device Status Change (`device_status`)
Emitted when a meter connects or disconnects (e.g. MQTT Last Will & Testament or stale timeout):
```json
{
  "type": "device_status",
  "deviceId": "aabbccddeeff",
  "isOnline": true,
  "timestamp": "2026-11-08T08:30:00.000Z",
  "lastSeenAt": "2026-11-08T08:30:00.000Z",
  "lastTelemetryAt": "2026-11-08T08:30:00.000Z"
}
```

### 4.4 Relay State Transition (`relay_state`)
Emitted when the device confirms a relay toggle:
```json
{
  "type": "relay_state",
  "deviceId": "aabbccddeeff",
  "relayState": "OFF",
  "timestamp": "2026-11-08T08:30:02.150Z"
}
```

### 4.5 Error Notification (`error`)
```json
{
  "type": "error",
  "code": "FORBIDDEN",
  "deviceId": "aabbccddeeff",
  "message": "Access denied"
}
```

### 4.6 Heartbeat Pong (`pong`)
```json
{
  "type": "pong",
  "timestamp": "2026-11-08T08:30:00.000Z"
}
```

### 4.7 Alert Notification (`alert`)
Emitted immediately to subscribed members when an electrical excursion or connectivity event opens or closes:
```json
{
  "type": "alert",
  "deviceId": "aabbccddeeff",
  "event": {
    "id": "c1f7601d-5c8e-4a62-85b2-3b7c4d5e6f7a",
    "deviceId": "aabbccddeeff",
    "kind": "voltage_sag",
    "severity": "critical",
    "startedAt": "2026-11-15T18:00:00.000Z",
    "endedAt": null,
    "peakValue": 198.45,
    "threshold": 207.0,
    "message": "RMS Voltage 198.45 V dropped below 207.00 V statutory sag threshold",
    "acknowledgedAt": null,
    "acknowledgedBy": null
  },
  "serverTime": "2026-11-15T18:00:00.020Z"
}
```

---

## 5. WebSocket Close Codes Reference

| Code | Name | Trigger Condition |
|:---:|---|---|
| `1000` | Normal Closure | Client disconnected normally. |
| `1001` | Going Away | Server graceful shutdown (`SIGTERM`/`SIGINT`). |
| `1009` | Message Too Big | Client frame exceeded `maxPayload: 4096` bytes. |
| `1013` | Try Again Later | Global unauthenticated socket limit (`WS_MAX_UNAUTH`, default 200) exceeded. |
| `4401` | Unauthorized | Unauthenticated within 5s, invalid token, missing numeric `exp`, refresh user mismatch, or expired token. |
| `4429` | Too Many Requests | Exceeded 5 connections/user, 20 concurrent connections/IP (`WS_MAX_PER_IP`), 20 msgs/sec inbound rate limit, 3 auth frames/connection, or 10 failed auths/minute (IP locked out). |

---

## 6. Differences from Previous Query-Param Spec

| Aspect | Previous Spec | Current Hardened Architecture | Rationale |
|---|---|---|---|
| **Auth Transport** | `wss://...?token=<JWT>` in URL query param | Inbound `{ "type": "auth", "token": "..." }` first frame within 5 s | URL tokens leak into access logs, web proxies, and browser histories. First-frame auth keeps credentials inside the encrypted payload. |
| **Origin Check** | Implicit or unrestricted | Explicit Origin verification during HTTP upgrade against `CORS_ORIGINS` (403 on forbidden) | Protects against Cross-Site WebSocket Hijacking (CSWSH) from malicious browser contexts. |
| **Max Payload** | Unbounded | Strictly limited to 4 KB (`maxPayload: 4096`) | Prevents memory allocation DoS attacks on the Node process. |
| **Connection Limits**| Uncapped | Max 5 connections/user, max 5 devices/socket | Prevents rogue client sessions or tab leaks from exhausting server file descriptors. |
| **Rate Limiting** | None | 20 messages/second per connection (disconnect with 4429) | Prevents socket flooding and CPU starvation. |
| **Token Expiry** | Validated only at connection time | Active expiry tracking via JWT `exp`; automatic 4401 close unless refreshed | Prevents revoked or expired tokens from maintaining indefinitely open streams. |
| **Revocation** | Passive / delayed | Immediate in-process subscription drop upon membership change | Removed members lose access instantly rather than waiting for next reconnect. |
| **Backpressure** | None | 64 KB buffered amount threshold; drop telemetry frame, terminate after 30 s | Protects API server memory when clients experience network stall or high lag. |
