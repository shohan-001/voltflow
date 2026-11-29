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

## 2. Environment Variables & Secret Configuration

Configure environment variables in Northflank. For sensitive credentials, create a **Northflank Secret Group** and link it to this service.

### 2.1 Complete Production Environment Variable Table

| Variable Name | Secret? | Example Non-Secret Value / Recommendation | Purpose |
|---|:---:|---|---|
| `PORT` | No | `4000` | Port listened by Fastify in container |
| `NODE_ENV` | No | `production` | Enforces production security checks and disables dev mocks |
| `SUPABASE_URL` | No | `https://your-project-id.supabase.co` | Target Supabase Postgres REST endpoint |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | *(Secret JWT from Supabase settings)* | Supabase Service Role key (bypasses RLS for backend operations) |
| `CLAIM_CODE_PEPPER` | **Yes** | *(Secret min 32-character hex/random string)* | Cryptographic pepper for HMAC-SHA256 device claim code hashing |
| `CORS_ORIGINS` | No | `https://voltflow.vercel.app,https://voltflow-*.vercel.app` | Allowed frontend web domains. Empty or `*` disallowed in production |
| `REQUIRE_EMAIL_CONFIRMATION` | No | `false` | Whether user signup requires prior email confirmation |
| `TRUST_PROXY_HOPS` | No | `1` | Strips 1 upstream hop from Northflank edge proxy to get real client IP |
| `MQTT_ENABLED` | No | `true` | Enables background MQTT broker ingestion and command dispatch |
| `MQTT_URL` | No | `mqtts://u188a222.ala.asia-southeast1.emqxsl.com:8883` | Managed broker URL (must begin with `mqtts://` in production) |
| `MQTT_USERNAME` | No | `voltflow-backend` | Dedicated broker username for API backend |
| `MQTT_PASSWORD` | **Yes** | *(Secret broker user password)* | Dedicated broker password for API backend |
| `MQTT_CA_BASE64` | **Yes** | *(Base64 string of broker CA PEM)* | Base64-encoded broker CA certificate (overrides `MQTT_CA_PATH`) |
| `DB_FLUSH_INTERVAL_MS` | No | `5000` | Telemetry downsampling buffer flush cadence to Postgres (ms) |
| `STALE_TIMEOUT_MS` | No | `20000` | Silence duration (no heartbeat/status/telemetry) before marking a meter offline (ms) |
| `ROLLUP_ENABLED` | No | `true` | Enables automated 1-minute historical rollups in database |
| `ROLLUP_INTERVAL_MS` | No | `60000` | Rollup RPC trigger cadence (ms) |
| `WS_MAX_UNAUTH` | No | `200` | Global concurrent unauthenticated WebSocket socket limit |
| `WS_MAX_PER_IP` | No | `20` | Concurrent WebSocket socket limit per client IP |

### 2.2 Providing Broker CA Certificate via `MQTT_CA_BASE64`

In cloud environments such as Northflank, avoid file mounting by supplying the broker's CA certificate via `MQTT_CA_BASE64`.

Generate the Base64 value directly to your clipboard in PowerShell without echoing secrets or certificates into console history:
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("apps\api\certs\emqx-ca.crt")) | Set-Clipboard
```

> [!IMPORTANT]
> `MQTT_CA_BASE64` takes precedence over `MQTT_CA_PATH`. Store this value strictly as a Northflank **Secret Group** secret, and **never commit it** to git.
> Startup fails fast with an unrevealing error message if the value is not valid Base64 or does not decode to a valid PEM certificate containing `BEGIN CERTIFICATE`. Certificate verification remains strictly enforced (`rejectUnauthorized: true`).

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
  - Returns `200 OK` `{ "status": "ok", "service": "voltflow-cloud-api", "timestamp": "...", "ingestHealthy": true, "mqtt": { "connected": true, "devicesSeen": N }, "build": { "commit": "<sha>", "builtAt": "<iso8601>" } }`.
  - `/healthz` is exempted from global rate limiting.

### 5.1 Build Identity (`GIT_COMMIT` & `BUILD_TIME`)

The root `Dockerfile` accepts two build arguments in the runtime stage so `/healthz` exposes the exact deployed build:
- `GIT_COMMIT` (defaults to `unknown` if omitted)
- `BUILD_TIME` (defaults to `unknown` if omitted)

In Northflank (**Service Settings -> Build -> Build Arguments**), pass your CI/Git commit SHA and ISO-8601 build timestamp (or set `GIT_COMMIT` / `BUILD_TIME` runtime env vars if Northflank exposes the revision SHA only at runtime). If neither build args nor runtime env vars are supplied, `/healthz` reports `"unknown"` instead of guessing.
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
