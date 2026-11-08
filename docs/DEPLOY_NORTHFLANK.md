# Deploying VoltFlow API to Northflank

This guide outlines the deployment of the **VoltFlow Fastify API backend** (`apps/api`) as a combined service on [Northflank](https://northflank.com).

---

## 1. Service Architecture & Build Configuration

Because VoltFlow is a monorepo utilizing npm workspaces, the Docker build context must be set to the **repository root** so that the shared contract and validation library (`packages/shared`) is accessible during image compilation.

| Configuration Field | Value | Notes |
|---|---|---|
| **Service Type** | Combined Service (Build from Git) | Connect your GitHub repository. |
| **Branch** | `main` (or target release branch) | Automatic deployment on push recommended. |
| **Build Type** | Dockerfile | Uses multi-stage Node 22 Alpine build. |
| **Build Context** | `/` (Repository Root) | **Crucial**: Do not set to `apps/api`. Monorepo dependencies require root context. |
| **Dockerfile Path** | `Dockerfile` | Multi-stage Dockerfile located at repository root. |
| **Networking / Port** | `4000` (HTTP) | Publicly exposed port with TLS termination handled by Northflank edge proxy. |
| **Health Check Path** | `/healthz` | HTTP GET check with interval 30s, timeout 5s. |

---

## 2. Environment Variables & Secret Groups

Configure environment variables in Northflank. For sensitive credentials, create a **Northflank Secret Group** and link it to this service.

### 2.1 Sensitive Secrets (Store in Northflank Secret Group)
| Variable Name | Description | Example / Target Value |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Service Role JWT (bypasses RLS for API operations) | `eyJhbGciOi...` (From Supabase Project API Settings) |
| `CLAIM_CODE_PEPPER` | Cryptographic pepper for HMAC-SHA256 device claim code hashing | Minimum 32 random characters (e.g. generated via `openssl rand -hex 32`) |
| `MQTT_PASSWORD` | Password for managed MQTT broker (e.g. EMQX Cloud Serverless) | Secret generated in broker console for `voltflow-backend` |

### 2.2 Standard Environment Variables (Service Configuration)
| Variable Name | Required | Default | Recommended Northflank Value |
|---|---|---|---|
| `NODE_ENV` | Yes | `development` | `production` |
| `PORT` | Yes | `4000` | `4000` |
| `SUPABASE_URL` | Yes | - | `https://<your-project-ref>.supabase.co` |
| `CORS_ORIGINS` | Yes | `http://localhost:5173` | `https://voltflow.vercel.app,https://voltflow-*.vercel.app` (comma-separated Vercel production & preview domains) |
| `TRUST_PROXY_HOPS` | Yes | `0` | `1` (**Essential for Northflank reverse proxy**) |
| `REQUIRE_EMAIL_CONFIRMATION`| No | `false` | `true` (enforces email confirmation on signup) |
| `MQTT_ENABLED` | No | `true` | `true` |
| `MQTT_URL` | If MQTT on | - | `mqtts://<your-emqx-host>.emqx.cloud:8883` (must start with `mqtts://` in production) |
| `MQTT_USERNAME` | If MQTT on | - | `voltflow-backend` |
| `MQTT_CA_PATH` | No | - | Path to custom broker CA certificate PEM (optional) |
| `DB_FLUSH_INTERVAL_MS` | No | `5000` | `5000` (flush buffered 1 Hz telemetry to Postgres every 5 s) |
| `ROLLUP_ENABLED` | No | `true` | `true` |
| `ROLLUP_INTERVAL_MS` | No | `60000` | `60000` (generate 1-minute time-bucket rollups) |

---

## 3. Reverse Proxy & Rate Limiting (`TRUST_PROXY_HOPS=1`)

Northflank places an ingress reverse proxy in front of every container.
- When `TRUST_PROXY_HOPS=1`, Fastify strips exactly 1 upstream proxy hop from the `X-Forwarded-For` header chain to identify the true client IP (`request.ip`).
- **If `TRUST_PROXY_HOPS=0` (or omitted)**: Every incoming request appears to originate from Northflank's internal ingress IP (e.g., `10.x.x.x`). As a result, the global rate limiter (120 req/min) and auth failure rate limiters will group all legitimate users into a single bucket, causing rapid accidental 429 lockouts.
- **Verification**: In development or temporary debug builds, check server startup and request logs to ensure `request.ip` displays external public IPs (e.g., `175.157.x.x`) rather than internal container network addresses.

---

## 4. Single-Replica Requirement (CRITICAL)

> [!CAUTION]
> **VoltFlow API MUST run with EXACTLY ONE (1) replica.**
> Do NOT configure autoscaling or multiple container instances on Northflank until Redis-backed state coordination is implemented.

### Why Multiple Replicas Break System Invariants:
1. **MQTT Duplicate Writes & Message Drops**:
   - The managed MQTT broker delivers topic broadcasts to all active subscriber client connections.
   - If two replicas connect with distinct client IDs and subscribe to `meters/+/telemetry`, both replicas receive identical MQTT packets and execute duplicate upserts into `readings_raw`.
   - If two replicas share the same client ID, HiveMQ will constantly disconnect and kick the competing connection in a crash loop.
2. **Broken In-Flight Relay Locks**:
   - `inFlightRelayCommands` and device confirmation tracking (`waitForRelayState`) are managed in-process. If User A triggers a relay command handled by Pod 1, and the device publishes state confirmation received by Pod 2, Pod 1 will time out (504) and record a false timeout in `relay_commands`.
3. **Split Rate Limiter Budgets**:
   - The device claim limiter (`InMemoryDeviceRateLimiter`), relay rate limiter, and token cache reside in container memory. With $N$ replicas, an attacker receives $N \times$ the attempt budget.
4. **WebSocket Fan-Out Isolation**:
   - A client connected via WebSocket to Pod 1 will not receive telemetry packets ingested by Pod 2.

*Future Architecture*: Upgrading to multi-replica horizontal autoscaling will introduce Redis Pub/Sub for WebSocket fanout, Redis for distributed rate-limiting, and an external MQTT bridge or Kafka queue.

---

## 5. Health Checks & Graceful Termination

- **Health Probe**:
  - Path: `/healthz`
  - Method: `GET`
  - Port: `4000`
  - Returns `200 OK` `{ "status": "ok", "mqtt": { "connected": true, "devicesSeen": N } }`.
  - `/healthz` is exempted from global rate limiting.
- **Graceful Shutdown**:
  - When Northflank sends `SIGTERM`, the container:
    1. Stops accepting incoming HTTP/WebSocket connections.
    2. Flushes the in-memory telemetry buffer to Supabase `readings_raw` within a bounded 5-second window.
    3. Closes all active WebSocket connections with code `1001` ("Server shutting down").
    4. Disconnects from HiveMQ cleanly with an MQTT `DISCONNECT` packet (preventing false LWT disconnect triggers).
    5. Terminates cleanly with exit code 0.

---

## 6. Frontend Deployment Integration (Vercel)

When deploying the companion web frontend (`apps/web`) on Vercel to communicate with the Northflank API, set the following environment variables in your Vercel Project Settings:

```bash
# Enable production mode (disables in-browser MSW mock)
VITE_USE_MOCK=false

# Target Northflank API domain
VITE_API_URL=https://<your-northflank-service-id>.northflank.app

# Target Northflank WebSocket live stream
VITE_WS_URL=wss://<your-northflank-service-id>.northflank.app/api/v1/ws
```

Ensure the Northflank domain is added to `CORS_ORIGINS` on the backend, and that the Vercel domain is added to your Supabase project's **Authentication -> URL Configuration -> Redirect URLs**.
