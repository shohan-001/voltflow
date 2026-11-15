# Remote Deployed Stack Smoke Test (`docs/REMOTE_TEST.md`)

This guide explains how to run the end-to-end smoke test suite against the live, deployed VoltFlow stack (Northflank API + EMQX Cloud + Supabase) using:

```bash
npm run smoke:remote
```

---

## 1. Prerequisites & Environment Configuration

`smoke:remote` reads configuration from `apps/api/.env` and `apps/api/.env.smoke`.

### Required Variables in `apps/api/.env.smoke`:

| Variable | Description | Example / Note |
|---|---|---|
| `SMOKE_API_URL` | Deployed Northflank API URL | `https://voltflow--voltflow-api--68g6tt9h4h78.code.run` (must start with `https://`) |
| `SMOKE_WEB_ORIGIN` | Allowed Web Origin for CORS | `http://localhost:5173` or your production Vercel URL |
| `SUPABASE_ANON_KEY` | Public Supabase anon key | `eyJh...` |
| `SMOKE_ADMIN_EMAIL` | Admin account email | `admin@smartmeter.ceb.lk` (must have `is_admin = true` in `profiles`) |
| `SMOKE_ADMIN_PASSWORD` | Admin account password | Account password |
| `SMOKE_EXPECTED_PROJECT_REF` | Guard against wrong target DB | The project slug in `SUPABASE_URL` |
| `SMOKE_SIM_MQTT_USERNAME` | EMQX username for test device | `meter-0000000000ff` |
| `SMOKE_SIM_MQTT_PASSWORD` | Password for test meter user | Dedicated strong password |

*(Copy from `apps/api/.env.smoke.example` if you have not created `.env.smoke` yet).*

---

## 2. EMQX Cloud Test Device Setup

`smoke:remote` uses a dedicated test device ID: **`0000000000ff`**.

Before running the test, create a temporary device user in your **EMQX Cloud Console**:

1. **Authentication** &rarr; **Users** &rarr; **+ Add**:
   - **Username**: `meter-0000000000ff`
   - **Password**: (Set a strong password, then save it in `SMOKE_SIM_MQTT_PASSWORD` in `.env.smoke`)
2. **Authorization** &rarr; **Topic ACL** for `meter-0000000000ff` (in top-to-bottom order):
   - **Publish Allow**: `meters/0000000000ff/telemetry`
   - **Publish Allow**: `meters/0000000000ff/status`
   - **Publish Allow**: `meters/0000000000ff/relay/state`
   - **Subscribe Allow**: `meters/0000000000ff/cmd/relay`
   - **Publish Deny**: `#`
   - **Subscribe Deny**: `#`

---

## 3. Automated Test Pipeline

When you execute `npm run smoke:remote`, the script executes 9 automated test phases:

```text
Step 1: GET /healthz
        Verifies HTTP 200, mqtt.connected: true, ingestHealthy: true,
        valid TLS certificate, security headers (X-Content-Type-Options: nosniff),
        and no engine version leak in headers.

Step 2: CORS Preflight
        Validates OPTIONS preflight allows SMOKE_WEB_ORIGIN and rejects untrusted
        origins (e.g. https://evil.example).

Step 3: WebSocket Upgrade & First-Frame Auth
        Ensures WS upgrades without Origin or with untrusted Origin fail.
        Ensures unauthenticated connections time out after 5s with code 4401.
        Validates first-frame authentication sends auth_success.

Step 4: Provisioning & Membership Lifecycle
        Admin provisions device 0000000000ff via REST API and obtains claim code.
        Registers User A (becomes Owner) and User B (becomes pending Member).
        Owner approves User B via POST /api/v1/devices/:id/members/:userId/approve.

Step 5: Live Telemetry End-to-End
        In-process simulator connects to EMQX Cloud and publishes 1 Hz telemetry.
        API receives MQTT message and broadcasts frame over live WebSocket.
        Measures exact publish-to-WebSocket delivery latency.

Step 6: Relay Round-Trip Confirmation
        Owner issues POST /api/v1/devices/:id/relay with { state: "OFF" }.
        API dispatches MQTT command, simulator acknowledges on relay/state,
        API returns { status: "confirmed", latencyMs }.

Step 7: Rate-Limit Sanity Check
        Issues 6 rapid registration attempts with invalid claim codes.
        Verifies attempts 1-5 return 401, while attempt 6 triggers 429 RATE_LIMIT_EXCEEDED.

Step 8: Database Telemetry Persistence
        Polls Supabase service client to verify rows land in readings_raw (within 20s)
        and rollup aggregates land in readings_1m (within 90s).

Step 9: Teardown & Verification
        Finally block wipes test users, test device, secrets, and telemetry rows,
        verifying count = 0.
```

---

## 4. Manual Verification: `TRUST_PROXY_HOPS`

The deployed Fastify API runs on Northflank behind a layer-7 reverse proxy / ingress load balancer (1 network hop). 

When configured with `TRUST_PROXY_HOPS=1`, Fastify reads client IP addresses from the rightmost untrusted entry in `X-Forwarded-For`.

### Why This Verification Is Critical
If `TRUST_PROXY_HOPS` were improperly set to `0` or absent:
- Fastify would treat the Northflank ingress controller as the client IP for *every* incoming request.
- One abusive client could trigger a 429 rate-limit that locks out all users globally.

### Test Procedure (2 Minutes):

1. **Step 1: Exhaust Rate Limit on Network A (Your PC)**:
   In your terminal, execute 6 rapid registration requests with an invalid claim code against your deployed API:

   ```bash
   for i in {1..6}; do
     curl -i -X POST https://<your-api>.code.run/api/v1/auth/register \
       -H "Content-Type: application/json" \
       -d '{"email":"test'$i'@example.com","password":"ValidPassword123!","fullName":"Tester","deviceId":"0000000000ff","claimCode":"9999-9999"}'
   done
   ```

   **Expected Result**:
   - Requests 1 to 5 return **`HTTP/2 401 Unauthorized`** (`INVALID_CREDENTIALS`).
   - Request 6 returns **`HTTP/2 429 Too Many Requests`** (`RATE_LIMIT_EXCEEDED`).

2. **Step 2: Switch to Network B (Phone Mobile Hotspot)**:
   - Disconnect your computer from Wi-Fi and connect to your phone's cellular hotspot (or run `curl` from a terminal app like Termux/iSH on your phone).
   - Send the same curl request once:

   ```bash
   curl -i -X POST https://<your-api>.code.run/api/v1/auth/register \
     -H "Content-Type: application/json" \
     -d '{"email":"test-phone@example.com","password":"ValidPassword123!","fullName":"Tester","deviceId":"0000000000ff","claimCode":"9999-9999"}'
   ```

   **Expected Result**:
   - Returns **`HTTP/2 401 Unauthorized`** (`INVALID_CREDENTIALS`), **NOT 429**.

3. **Conclusion**:
   Because Network B receives a fresh budget of 5 attempts, Fastify is correctly discerning individual client IPs across the Northflank proxy hop.
