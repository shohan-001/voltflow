# VoltFlow Cloud Backend API (`apps/api`)

High-performance, secure Fastify 5 REST API service for the **VoltFlow** smart energy meter platform (230 V / 50 Hz Sri Lanka CEB/LECO grid).

This service acts as the central cloud application server. It authenticates users against Supabase Auth, mediates physical device onboarding via cryptographic claim codes, enforces device membership access controls, and exposes moderation and administrative capabilities.

---

## 1. Architecture & Design Principles

```text
                           ┌───────────────────────────┐
                           │   Web / Mobile Clients    │
                           └─────────────┬─────────────┘
                                         │ Bearer JWT (Supabase Auth)
                                         ▼
                           ┌───────────────────────────┐
                           │ Fastify 5 Cloud API       │
                           │ (`apps/api`)              │
                           └──────┬─────────────┬──────┘
                                  │             │
                    Service-Role  │             │ Timing-Safe
                     Postgres RPC │             │ HMAC-SHA256
                                  ▼             ▼
                    ┌───────────────────┐ ┌───────────────────┐
                    │ Supabase Database │ │ In-Memory Caches  │
                    │ & RLS Schema      │ │ - Token Auth (30s)│
                    │ (PostgreSQL 16)   │ │ - Dual-Tier Limiter│
                    └───────────────────┘ └───────────────────┘
```

1. **Backend-Mediated Registration**: Direct public sign-ups are disabled in Supabase. New users must register through `POST /api/v1/auth/register` supplying a physical device ID and its 10-character claim code printed on the hardware label.
2. **Timing-Safe Cryptography**: Claim codes use an unambiguous 31-character alphabet (`23456789ABCDEFGHJKMNPQRSTUVWXYZ`, excluding `0`, `O`, `1`, `I`, `L`). Codes are normalized and hashed using HMAC-SHA256 with a server secret pepper (`CLAIM_CODE_PEPPER`). Verification uses `crypto.timingSafeEqual` with a constant-time execution profile to defeat side-channel timing attacks.
3. **No Plaintext Secrets in Storage**: Plaintext claim codes are returned strictly **once** upon creation or rotation. Only hashes are persisted to `device_secrets`.
4. **Structured Logging with Redaction**: Pino logs redact all sensitive fields (`authorization` headers, passwords, claim codes, tokens) at the serialization layer. Rollback errors only log user IDs, never emails or passwords.
5. **Fail-Closed CORS & Hardened Limits**: In production, CORS fails closed (empty origins or `*` wildcard throw at startup; disallowed origins are rejected without 500 errors). Request bodies are hard-capped at 10 KB.
6. **Zero External Dependencies for Testing**: Vitest test suites run completely against an in-memory mock Supabase client with zero external network calls or database credentials needed.

---

## 2. Environment Configuration

Copy `.env.example` to `.env` (note: `.env` is git-ignored and must never be committed):

```bash
cp apps/api/.env.example apps/api/.env
```

| Variable | Type | Default | Description |
|---|---|---|---|
| `PORT` | `number` | `4000` | Port for the Fastify HTTP server |
| `NODE_ENV` | `enum` | `development` | Environment mode: `development`, `test`, `production` |
| `SUPABASE_URL` | `string (url)` | *Required* | Supabase project URL (`https://<project-ref>.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | `string` | *Required* | Supabase `service_role` secret key (bypasses RLS for backend operations) |
| `CLAIM_CODE_PEPPER` | `string` | *Required* | Min 32-character secret pepper used for HMAC-SHA256 claim code hashing |
| `CORS_ORIGINS` | `string` | *Required in Prod* | Comma-separated list of allowed origins. Fails closed (empty or `*` disallowed in prod) |
| `TRUST_PROXY_HOPS` | `number` | `0` | Reverse proxy trust hops (0 for local dev, 1 for Northflank / Cloudflare). NEVER boolean `true`. |
| `REQUIRE_EMAIL_CONFIRMATION` | `boolean` | `false` | Whether user registration requires email verification before activation |
| `LOG_LEVEL` | `enum` | `info` | Pino log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`) |
| `MQTT_ENABLED` | `boolean` | `true` | Enable/disable MQTT broker ingestion (allows API to run standalone) |
| `MQTT_URL` | `string (url)` | *Conditional* | Broker URL (`mqtts://...` required in production; `mqtt://` in dev/test) |
| `MQTT_USERNAME` | `string` | *Conditional* | MQTT client username (required when `MQTT_ENABLED=true`) |
| `MQTT_PASSWORD` | `string` | *Conditional* | MQTT client password (redacted from all logs; required when `MQTT_ENABLED=true`) |
| `MQTT_CA_PATH` | `string` | *Optional* | Path to custom broker CA certificate PEM file (fails fast if unreadable) |
| `MQTT_CA_BASE64` | `string` | *Optional* | Base64-encoded broker CA certificate PEM (takes precedence over `MQTT_CA_PATH`). Must be stored as a secret, never committed. |
| `DB_FLUSH_INTERVAL_MS` | `number` | `5000` | Telemetry downsampling database flush cadence in milliseconds (min 1000) |
| `ROLLUP_ENABLED` | `boolean` | `true` | Enable periodic background rollup timer |
| `ROLLUP_INTERVAL_MS` | `number` | `60000` | Background rollup interval in milliseconds (min 10000) |
| `WS_MAX_UNAUTH` | `number` | `200` | Maximum concurrent unauthenticated WebSocket connections before rejecting with close code 1013 |
| `WS_MAX_PER_IP` | `number` | `20` | Maximum concurrent WebSocket connections per IP before rejecting with close code 4429 |

### Providing CA Certificate via `MQTT_CA_BASE64`
When deploying to cloud environments like Northflank where mounting local certificate files is inconvenient, encode the broker's CA certificate (`.crt` or `.pem`) to Base64 and supply it as `MQTT_CA_BASE64`.

Generate the Base64 value directly to clipboard in PowerShell without echoing secrets or certificate content:
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("apps\api\certs\emqx-ca.crt")) | Set-Clipboard
```
> [!IMPORTANT]
> `MQTT_CA_BASE64` takes precedence over `MQTT_CA_PATH`. Store this value strictly as a Northflank **Secret Group** secret or CI/CD secret, never commit it to source control. Startup will fail fast if the string is not valid Base64 or does not decode to a valid certificate containing `BEGIN CERTIFICATE`. Certificate validation stays strictly on (`rejectUnauthorized: true`).

### Reverse Proxy Configuration (`TRUST_PROXY_HOPS`)
When deployed behind reverse proxies or PaaS ingress controllers (such as Northflank, Railway, or AWS ALB), Fastify must inspect client IPs from the `X-Forwarded-For` chain according to exact hop count:
- `TRUST_PROXY_HOPS=0`: Direct connections (local development). Ignores `X-Forwarded-For` and uses socket remote address.
- `TRUST_PROXY_HOPS=1`: Single proxy hop (e.g. Northflank edge proxy).
- **Never set `trustProxy: true`**: Indiscriminately trusting all hops allows clients to spoof arbitrary source IPs by injecting forged `X-Forwarded-For` headers.

#### How to Verify Proxy Setup
To verify that `TRUST_PROXY_HOPS` matches your cloud infrastructure:
1. In a debug-only startup or staging health check, log the values:
   ```ts
   request.log.info({
     resolvedIp: request.ip,
     rawRemoteAddress: request.socket.remoteAddress,
     xForwardedFor: request.headers['x-forwarded-for'],
   }, 'Proxy IP verification probe');
   ```
2. Send a request from an external client through your ingress and confirm that `resolvedIp` equals your real external public IP address rather than the internal ingress router's private subnet address.

---

## 3. Implemented Endpoints

### Public & Health
| Method | Endpoint | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET` | `/healthz` | Public | Exempt | Health and liveness check. Exempt from global IP rate limit. |

### Authentication & Onboarding
| Method | Endpoint | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public | 5 req / min (IP)<br>10 failures / hr (Client+Device)<br>200 failures / hr (Device backstop) | Provisions user in Supabase Auth and claims meter or queues membership request. Rollback on failure. |

> **Anti-Enumeration Note:** An unknown `deviceId` and an incorrect `claimCode` return identical HTTP 401 `{"error":{"code":"INVALID_CREDENTIALS","message":"Invalid device ID or claim code"}}` responses.

### Device Membership & Moderation
| Method | Endpoint | Auth | Permissions | Description |
|---|---|---|---|---|
| `POST` | `/api/v1/devices/join` | Bearer JWT | Authenticated | Join an existing device using claim code. Rate-limited by `userId:deviceId`. |
| `GET` | `/api/v1/devices` | Bearer JWT | Authenticated | List all devices where caller is a member. **Approved members receive full details; pending/rejected receive only `{deviceId, memberRole, memberStatus}`.** |
| `GET` | `/api/v1/devices/:id/members` | Bearer JWT | Owner Only | View members and applicants. Emails resolved via `getUserById` (capped at 100). |
| `POST` | `/api/v1/devices/:id/members/:userId/approve` | Bearer JWT | Owner Only | Approve a pending member application. |
| `POST` | `/api/v1/devices/:id/members/:userId/reject` | Bearer JWT | Owner Only | Reject a pending member application. |
| `DELETE` | `/api/v1/devices/:id/members/:userId` | Bearer JWT | Owner Only | Remove an existing member from the device. |
| `POST` | `/api/v1/devices/:id/claim-code/rotate` | Bearer JWT | Owner Only | Generate a new claim code. Returns plaintext code **once**. |

### Admin Operations (`is_admin: true` required)
| Method | Endpoint | Auth | Permissions | Description |
|---|---|---|---|---|
| `POST` | `/api/v1/admin/devices` | Bearer JWT | Admin | Provision a new physical device (maxMembers up to 100). |
| `GET` | `/api/v1/admin/devices` | Bearer JWT | Admin | Inspect full device fleet with member counts. Emails resolved via `getUserById`. |
| `PATCH` | `/api/v1/admin/devices/:id` | Bearer JWT | Admin | Update metadata or adjust `max_members` (1-100). Validates existence (404) and fields before RPC. |
| `POST` | `/api/v1/admin/devices/:id/claim-code/rotate` | Bearer JWT | Admin | Force rotation of a device's claim code. |

---

## 4. Rate Limiting Architecture

The API employs a multi-tier rate limiting strategy:

1. **Route-Level IP Flood Protection**:
   - Managed via `@fastify/rate-limit` (5 requests per minute per client IP on `/api/v1/auth/register`).
   - `/healthz` is explicitly exempt from the global rate limit.
2. **Dual-Tier Claim Code Failure Budget (`InMemoryDeviceRateLimiter`)**:
   - **Primary Key (`ip:deviceId` or `userId:deviceId`)**: Max 10 failures per hour.
   - **Device Backstop (`device:deviceId`)**: Max 200 failures per hour across all IPs.
   - **Why a Dual-Tier Model?** If we enforced a low limit on `deviceId` alone (e.g. 10 attempts), an attacker could intentionally trigger 10 invalid attempts to lock the real hardware owner out of onboarding (Denial-of-Service). Tracking client failures separately protects the legitimate owner, while the 200-failure backstop defeats distributed brute-force attacks.
   - **Budget Consumption Rules**:
     - `isBlocked(key, deviceId)` is a read-only check prior to verification.
     - `recordFailure(key, deviceId)` is called only when claim code verification fails.
     - Successful operations never consume budget and clear the client's failure history.
   - **Memory Bounds**:
     - Hard limit of 10,000 keys (`maxKeys`) using LRU eviction of oldest entries.
     - Periodic background sweep every 60s using `unref()` to prune expired entries.

---

## 5. MQTT Ingestion & Rollup Service

```text
  ESP32 Meter (1 Hz) ──────> HiveMQ / Mosquitto Broker (Port 8883)
                                      │
                                      ▼
                      Fastify API Ingestion Pipeline
                      ┌──────────────────────────────────────────────┐
                      │ 1. Validate Topic & 2 KB Payload Limit       │
                      │ 2. Check payload.device_id === topicDeviceId │
                      │ 3. Check Device Existence Cache (60s/30s)    │
                      │ 4. Staging Buffer + Stale Tracker (15s)      │
                      └───────┬──────────────────────────────┬───────┘
                              │ 5s Batch Flush               │ 1 Hz Live
                              ▼                              ▼
                     Supabase Database                 WebSocket Feed
                     (`readings_raw`)                  (Web / Mobile)
                              ▲
                              │ 1m Interval
                     RollupService (`rollup_and_purge_readings`)
```

### Ingestion Engine (`src/ingest/`)
- **Authoritative Server Time**: CANONICAL timestamps use the server's receive time (`received_at`). Erroneous or drifting hardware RTC values are preserved in `device_ts` for analysis without causing message rejection.
- **5-Second Database Sampling**: 1 Hz wire telemetry is staged in memory and flushed to PostgreSQL `readings_raw` once every 5 seconds (`DB_FLUSH_INTERVAL_MS`).
- **Bounded Retry Queue**: Failed database batches are retained up to 500 rows per device (`maxPendingPerDevice`), preventing memory exhaustion if the database experiences a transient outage.
- **Drop Diagnostics**: Malformed, oversized, out-of-range, or unauthorized messages are dropped and counted under 7 distinct categories (`payload_device_id_mismatch`, `unknown_device`, `malformed_json`, `payload_too_large`, `out_of_range`, `invalid_topic`, `db_insert_error`). A summary is logged every 60 seconds if drops occur.
- **Stale Detection**: Device online status is tracked with a 15-second timeout. If no telemetry arrives within 15 seconds, the meter is automatically marked offline in the database.

### Rollup Service (`src/rollup/`)
- **Replaces `pg_cron`**: Rather than relying on PostgreSQL extensions (`pg_cron`) that may be restricted on cloud tiers, the Fastify API runs an application-level background rollup loop (`ROLLUP_INTERVAL_MS = 60000`).
- **Idempotent & Safe**: Executes `supabase.rpc('rollup_and_purge_readings')`. The SQL function uses `INSERT ... ON CONFLICT DO UPDATE` and can run concurrently without race conditions or duplicated energy stats.
- **Overlap Protection**: The service guards against overlapping executions with an `isRunning` lock; if a rollup cycle is already executing when the timer fires, the tick is safely skipped.

---

## 6. Real-Time WebSocket Gateway (`/api/v1/ws`) & Relay Control

### WebSocket Security & Connection Limits
- **First-Frame Authentication**: Must send `{ "type": "auth", "token": "..." }` within 5 seconds of opening. Tokens must contain a valid numeric `exp` claim. Subsequent token refresh frames must match the connection's initial `userId` (mismatches close with 4401 and purge state).
- **Global Rate Limiting & Lockout on Upgrade**:
  - The `@fastify/rate-limit` global limiter (120 req/min) protects the `/api/v1/ws` upgrade route on `onRequest`.
  - An IP incurring 10 authentication failures within 1 minute is blocked from opening new connections for 60 seconds (HTTP 429 on upgrade).
- **Socket & Frame Caps**:
  - Max `WS_MAX_UNAUTH` (default 200) unauthenticated sockets globally (rejected with code `1013`).
  - Max `WS_MAX_PER_IP` (default 20) concurrent sockets per IP (rejected with code `4429`).
  - Max 3 auth frames per connection (4th closes with `4429`).
  - Max 20 inbound messages per second per connection (flood guard closes with `4429`).
  - Max 5 concurrent connections per authenticated user UUID (close code `4429`).
  - Max 5 subscribed devices per connection (`SUBSCRIPTION_LIMIT_EXCEEDED` error).
- **Subscription Abuse & LRU Cache**:
  - Max 30 subscribe attempts per minute across all user connections (`RATE_LIMITED` error; connection remains open).
  - Membership cache holds up to 10,000 entries (LRU eviction). Positive lookups cached 30 s; negative lookups cached 5 s.
  - REST member approval (`/approve`), rejection (`/reject`), and removal (`/remove`) immediately invoke `wsGateway.invalidateMembership(userId, deviceId)`.
- **Backpressure Protection**: Sockets with `socket.bufferedAmount > 64 KB` drop outgoing telemetry, `device_status`, and `relay_state` control frames to prevent memory bloat, terminating after 30 consecutive seconds of backup.

### Relay Command Control & Audit Trail
- **Downlink Flow**: `POST /api/v1/devices/:id/relay` validates caller approved status, enforces 10/min rate limit per `(userId, deviceId)`, checks online status (409 if offline), enforces in-flight lock (409 if command pending), logs to `relay_commands` table, publishes ASCII `"ON"` or `"OFF"` to `meters/{id}/cmd/relay` at QoS 1, and waits up to 4000 ms for device confirmation via `meters/{id}/relay/state`.
- **Audit Log**: `GET /api/v1/devices/:id/relay-commands` exposes paginated history of requested, confirmed, and timed-out relay commands.

---

## 7. Device Simulator (`scripts/sim-live.ts` & `scripts/simulator.ts`)

A full-fidelity ESP32 + PZEM-004T hardware simulator is provided for end-to-end integration testing and frontend verification without physical hardware.

### Live EMQX Cloud Simulator (`sim:live`)
Loads `MQTT_URL` and `MQTT_CA_PATH`/`MQTT_CA_BASE64` from `apps/api/.env`, and credentials `SMOKE_SIM_MQTT_USERNAME`/`SMOKE_SIM_MQTT_PASSWORD` from `apps/api/.env.smoke` with certificate verification enforced:

```bash
# Run live simulator against real broker for target devices
npm run sim:live -- --ids aabbccddeeff --scenario heater

# Available scenarios
npm run sim:live -- --ids aabbccddeeff --scenario motor    # Low power factor induction load
npm run sim:live -- --ids aabbccddeeff --scenario heavy    # 3.5 kW high active load
npm run sim:live -- --ids aabbccddeeff --scenario sag      # Voltage sag (174.5 V)
npm run sim:live -- --ids aabbccddeeff --scenario surge    # Voltage surge (269.8 V)
npm run sim:live -- --ids aabbccddeeff --scenario mixed    # Alternating scenarios

# All supported simulator flags:
#   --ids <list>             Comma-separated 12-char hex device IDs
#   --scenario <type>        heater | motor | heavy | sag | surge | mixed (default: heater)
#   --count <n>              Number of simulated devices (default: 1)
#   --broker <url>           Override MQTT broker URL
#   --publish-interval <ms>  Publish interval in ms (default: 1000)
#   --relay-delay-ms <ms>    Relay command response delay in ms (default: 250)
#   --bad-clock              Simulate drifting/unsynchronized device RTC
#   --drop-commands          Simulate dropped relay control commands
#   --iterations <n>         Exit after N ticks (useful for automated testing)
#   --help                   Display help and usage
```

### Local / Embedded Broker Simulator (`sim:api`)
For local standalone simulation without external credentials:

```bash
# Run simulator with default heater profile (1 device, 1 Hz)
npm run sim:api

# Run simulator with 3 mixed load devices
npm run sim:api -- --devices 3 --scenario mixed
```

---

## 8. Development & Testing Commands

Execute commands from the monorepo root:

```bash
# Start API in development mode with hot reload (tsx)
npm run dev:api

# Run live EMQX cloud simulator for target device
npm run sim:live -- --ids aabbccddeeff --scenario heater

# Run local standalone simulator
npm run sim:api

# Run comprehensive test suite with Vitest (embedded Aedes broker + mock Supabase)
npm run test:api

# Run TypeScript type check on packages/shared and apps/api
npm --workspace=@smartmeter/api run typecheck
```

---

## 9. Known Gaps

- **Owner PATCH `/api/v1/devices/:id` (rename, tariff)**: Not implemented yet; currently only administrative metadata update is available.
- **Audit Log for Admin Actions**: Administrative mutations (device creation, capacity adjustments, forced claim code rotation) are not currently persisted to an audit log table.
- **Single-Instance In-Memory Rate Limiter**: The failure budget rate limiter (`InMemoryDeviceRateLimiter`) and token cache (`TokenAuthCache`) are currently maintained in process memory. Multi-instance horizontal scaling will require distributed backing by Redis or PostgreSQL.
