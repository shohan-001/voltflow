# VoltFlow Security Architecture, Threat Model & Operations Runbook

This document summarizes VoltFlow's security posture, threat model, implemented controls, database/MQTT isolation boundaries, residual risks, secret rotation procedures, and pre-demo verification checklist.

---

## 1. Threat Model

### 1.1 Critical Assets
| Asset | Sensitivity | Impact if Compromised |
|---|---|---|
| **Physical 16 A Wall Outlet Switch** | **Critical (Safety)** | Unauthorized power cutoff or energization of connected appliances. |
| **Supabase Service Role Key (`SUPABASE_SERVICE_ROLE_KEY`)** | **Critical** | Full Postgres bypass of Row Level Security (RLS) and Supabase Auth admin takeover. |
| **Claim Code Pepper (`CLAIM_CODE_PEPPER`)** | **High** | Weakens offline brute-force resistance of HMAC-SHA256 hashes in `device_secrets`. |
| **MQTT Broker Credentials (`voltflow-backend`, `meter-<id>`)** | **High** | Telemetry spoofing or unauthorized downlink switch commands (`cmd/relay`). |
| **User Accounts & Session JWTs** | **High** | Unauthorized viewing of household energy profiles or switch actuation on approved outlets. |
| **Device Telemetry (`readings_raw`, `readings_1m`)** | **Medium (Privacy)** | Occupancy and appliance usage inference. |
| **Email / Webhook Secrets (`RESEND_API_KEY`, `SUPABASE_SEND_EMAIL_HOOK_SECRET`)** | **Medium** | Phishing/spam abuse or spoofed auth email hook calls. |

### 1.2 Threat Actors
1. **Unauthenticated Internet Attacker**: Attempts credential stuffing, claim-code brute force, device-ID enumeration, XSS/CSRF, or API/WebSocket DoS.
2. **Authenticated Non-Member / Pending User**: Holds a valid Supabase account and attempts horizontal privilege escalation (reading telemetry or toggling switches on outlets they are not approved for) or direct PostgREST/RPC abuse.
3. **Approved Non-Owner Member**: Attempts owner-only actions (approving/removing members, changing `max_members`, rotating claim codes, changing tariff/settings).
4. **Compromised Physical Meter (`meter-<id>`)**: Attacker extracts Wi-Fi and MQTT credentials from a single bench/field ESP32 board.
5. **Compromised Backend Credential (`voltflow-backend`)**: Attacker obtains backend MQTT or cloud runtime credentials.

### 1.3 Entry Points
- **Web Dashboard (Vercel SPA)**: `apps/web` over HTTPS with strict CSP & security headers (`apps/web/vercel.json`).
- **Fastify API & WebSocket Gateway (Northflank)**: HTTPS REST (`/api/v1/*`, `/healthz`) and WSS (`/api/v1/ws`).
- **Supabase Auth & PostgREST**: Direct browser auth + `get_history` RPC under `authenticated` JWT + RLS.
- **EMQX Cloud Serverless MQTT**: TLS port `8883` (`mqtts://`) with username/password auth and per-user topic ACLs.

---

## 2. Implemented Security Controls

| Control Area | Mechanism | Implementation File(s) |
|---|---|---|
| **HTTP Security Headers** | `@fastify/helmet` on API; `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY`, strict `Content-Security-Policy` on Vercel SPA. | `apps/api/src/app.ts`, `apps/web/vercel.json` |
| **CORS Fail-Closed** | Production startup throws if `CORS_ORIGINS` is empty or contains `*`; exact allowlist check on HTTP and WebSocket `Origin`. | `apps/api/src/config/env.ts`, `apps/api/src/app.ts` |
| **Proxy IP Trust** | `TRUST_PROXY_HOPS` env var (set to `1` on Northflank) prevents rate-limit bucket collapse behind ingress proxy. | `apps/api/src/config/env.ts`, `apps/api/src/app.ts` |
| **Payload & Frame Limits** | HTTP `bodyLimit: 10 KB`; WebSocket `maxPayload: 4 KB`; MQTT telemetry payload max `2 KB`. | `apps/api/src/app.ts`, `apps/api/src/ingest/telemetryIngest.ts` |
| **Rate Limiting** | Global `120/min` (`/healthz` exempt); Register `5/min` per IP + `10 failures/hr` per IP+device (`200/hr` backstop); Join `10 failures/hr` per user+device; Relay `10/min` per `(user, device)` + single in-flight lock; `/readings/latest` `60/min`; WS caps (`WS_MAX_UNAUTH=200`, `WS_MAX_PER_IP=20`, auth-failure IP block, `30/min` subscribe limit). | `apps/api/src/app.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/routes/devices.ts`, `apps/api/src/utils/rateLimiter.ts`, `apps/api/src/utils/relayRateLimiter.ts`, `apps/api/src/ws/gateway.ts` |
| **Error & Enumeration Hardening** | Generic 500 error body, non-reflecting 404 (`Route not found`), identical `403 FORBIDDEN` for non-member vs unknown device on `/readings/latest`, constant-time claim code HMAC (`crypto.timingSafeEqual`). | `apps/api/src/app.ts`, `apps/api/src/routes/devices.ts`, `apps/api/src/utils/claimCode.ts` |
| **Structured Log Redaction** | Pino redacts `authorization`, `cookie`, `set-cookie`, `password`, `claimCode`, `claim_code`, `claimCodeHash`, `token`, `accessToken`, `refreshToken`, `mqttPassword`; custom `req` serializer strips query strings, headers, and bodies. | `apps/api/src/utils/logger.ts`, `apps/api/tests/logger.test.ts`, `apps/api/tests/security.test.ts` |
| **Web Storage & XSS / CSV Safety** | No service role key in `apps/web`; no custom token storage in `localStorage` (Supabase Auth session only; legacy keys purged on boot); zero `dangerouslySetInnerHTML`; open-redirect guard on `LoginPage`; CSV formula-injection neutralization (`sanitizeCsvCell`). | `apps/web/src/context/AuthContext.tsx`, `apps/web/src/pages/LoginPage.tsx`, `apps/web/src/lib/historyService.ts` |
| **Database RLS & Least-Privilege RPCs** | RLS enabled on all 11 tables; `device_secrets`, `email_outbox`, `announcements` fully revoked from client roles; client writes revoked except `profiles.full_name` (column-level `UPDATE`) and `notification_prefs` (own row); non-recursive helpers in `private` schema; all `SECURITY DEFINER` RPCs pin `SET search_path` and revoke `PUBLIC, anon, authenticated`. | `supabase/migrations/20261107000000_init_schema.sql` through `20261125000000_email_notifications.sql` |
| **Webhook Verification** | Supabase Send Email HTTP Hook verifies Standard Webhooks HMAC signature and fails closed (`503`) if secret is unset. | `apps/api/src/routes/webhooks.ts`, `apps/api/tests/supabaseSendEmailHook.test.ts` |
| **MQTT TLS & Topic ACLs** | TLS `8883` (`rejectUnauthorized: true`, explicit CA via `MQTT_CA_BASE64`); per-device ACLs (`meter-<id>`) and dedicated backend user (`voltflow-backend`) with deny-all wildcard last. | `contract/mqtt.md`, `apps/api/src/mqtt/client.ts`, `apps/api/tests/mqttIngest.test.ts` |

---

## 3. Database RLS Verification (Supabase SQL Editor)

Run these read-only checks in the Supabase SQL Editor to verify live database permissions match the migrations:

```sql
-- 1. Confirm RLS is enabled on EVERY public table
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Inspect every table privilege granted to anon or authenticated
SELECT grantee, table_schema, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated', 'PUBLIC')
ORDER BY table_name, grantee, privilege_type;

-- 3. Inspect every function executable by anon, authenticated, or PUBLIC in public/private
SELECT n.nspname AS schema,
       p.proname AS function_name,
       p.prosecdef AS security_definer,
       p.proconfig AS config,
       r.rolname AS grantee
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN (VALUES ('public'), ('anon'), ('authenticated')) AS roles(role_name)
LEFT JOIN pg_roles r ON r.rolname = roles.role_name
WHERE n.nspname IN ('public', 'private')
  AND has_function_privilege(roles.role_name, p.oid, 'EXECUTE')
ORDER BY n.nspname, p.proname, roles.role_name;
```

**Expected findings**:
- Every `public` table has `rowsecurity = true`.
- `anon` has zero table grants on `public.*` (note: `20261125000000_email_notifications.sql` did not explicitly `REVOKE ALL` from `anon` on `notification_prefs`, though RLS denies `anon` by default).
- `authenticated` has `SELECT` only on `devices`, `device_members`, `readings_raw`, `readings_1m`, `relay_commands`, `alert_events`, `profiles`; column-level `UPDATE(full_name)` on `profiles`; and `SELECT, INSERT, UPDATE` on own `notification_prefs`.
- `authenticated` can execute **only** `public.get_history` (`SECURITY INVOKER`, enforces `readings_1m` RLS), `private.is_approved_member`, and `private.is_device_owner`. All mutating `SECURITY DEFINER` RPCs (`join_device`, `approve_member`, `reject_member`, `remove_member`, `set_max_members`, `rollup_and_purge_readings`, `purge_old_alert_events`, `cleanup_email_outbox`) are restricted strictly to `service_role`.

---

## 4. MQTT Credential Blast Radius

### 4.1 Stolen Per-Device Credential (`meter-<deviceId>`)
- **CAN do**:
  - Publish fake telemetry to `meters/<deviceId>/telemetry`, fake presence to `meters/<deviceId>/status`, and fake relay feedback to `meters/<deviceId>/relay/state` **for that single device only** (could trigger false alerts or skew that device's history).
  - Subscribe to `meters/<deviceId>/cmd/relay` to observe downlink switch commands for that single device.
  - Kick the real ESP32 offline by connecting with the same MQTT client ID.
- **CANNOT do**:
  - Publish or subscribe to any other device's topics (`publish/subscribe DENY #` last rule in EMQX ACLs).
  - Send downlink `cmd/relay` commands to any meter (including its own).
  - Access Supabase, user accounts, emails, or other tenants' data.
- **Containment**: Delete or rotate `meter-<deviceId>` password in EMQX immediately; re-flash device `secrets.h`.

### 4.2 Stolen Backend Credential (`voltflow-backend`)
- **CAN do**:
  - Subscribe to `meters/+/telemetry`, `meters/+/status`, and `meters/+/relay/state` across **the entire fleet** (read all live power/occupancy telemetry).
  - Publish `"ON"` / `"OFF"` commands to `meters/+/cmd/relay` across **every online meter in the fleet** (high physical safety impact).
  - Disconnect the legitimate Northflank API if connecting with the same client ID.
- **CANNOT do**:
  - Access Supabase directly, read user PII/passwords, or bypass EMQX console admin controls.
- **Containment**: Rotate `voltflow-backend` password in EMQX and Northflank Secret Group immediately, then restart the Northflank API.

---

## 5. Residual Risks

1. **Single-Replica In-Memory State**: Rate limiters (`InMemoryDeviceRateLimiter`, `InMemoryRelayRateLimiter`), token cache, and in-flight relay locks live in API process memory. Running $> 1$ Northflank replica breaks these invariants (`docs/DEPLOY_NORTHFLANK.md` §4).
2. **Deferred Major Dependency Upgrades**: Active production workspaces have 3 advisories requiring breaking majors (`zod` v3 -> v4 `GHSA-mrhx-c7xc-m3w5` mitigated by 10 KB/4 KB/2 KB payload caps; `react-router-dom` v6 -> v7 `GHSA-wrjc-x8rr-h8h6` mitigated by `LoginPage` redirect regex and `GHSA-337j-9hxr-rhxg` unreachable in client-only SPA). Frozen `apps/mobile` carries Expo 51 advisories and is not deployed.
3. **Physical Hardware / Firmware Boundaries**: ESP32 firmware relay-OFF reset/silence, ~46 s telemetry gaps, and inverted relay wiring are physical/firmware responsibilities outside the cloud/web codebase.
4. **EMQX Free-Tier Quota**: Continuous 1 Hz telemetry across many meters can exhaust EMQX Serverless's 1 GB/month quota.

---

## 6. Secret Rotation Runbook (Order of Operations)

Never print secrets into shell history, chat, or logs. Rotate in this order when a compromise is suspected:

1. **EMQX `voltflow-backend` Password** *(highest physical safety priority)*:
   - Update password for `voltflow-backend` in EMQX Cloud Console -> Authentication.
   - Update `MQTT_PASSWORD` in Northflank Secret Group and trigger a rolling restart.
   - Verify `GET /healthz` returns `"mqtt": { "connected": true }`.
2. **Per-Device EMQX Password (`meter-<deviceId>`)**:
   - Update password for `meter-<deviceId>` in EMQX Cloud Console.
   - Regenerate local `firmware/.../secrets.h` using `firmware/tools/make-secrets.ps1` and re-flash the affected ESP32.
3. **Supabase Service Role Key (`SUPABASE_SERVICE_ROLE_KEY`)**:
   - Roll the `service_role` key in Supabase Dashboard -> Project Settings -> API.
   - Immediately update `SUPABASE_SERVICE_ROLE_KEY` in Northflank Secret Group and restart the API.
   - Verify authenticated `/api/v1/devices` and telemetry ingestion recover.
4. **Claim Code Pepper (`CLAIM_CODE_PEPPER`)**:
   - Generate a new $\ge 32$-character random secret and update `CLAIM_CODE_PEPPER` in Northflank Secret Group.
   - Restart API, then rotate claim codes for all devices via `npm run register-device -- --device-id <id> --rotate` (existing hashes become invalid once pepper changes).
5. **Per-Device Claim Code** *(routine / suspected label leak)*:
   - Owner clicks **Rotate Claim Code** in Devices -> Members (or operator runs `npm run register-device -- --device-id <id> --rotate` locally). Existing approved members remain unaffected.
6. **Email & Webhook Secrets (`RESEND_API_KEY`, `SUPABASE_SEND_EMAIL_HOOK_SECRET`)**:
   - Issue new key in Resend -> update Northflank Secret Group -> revoke old Resend key.
   - Roll hook secret in Supabase Auth -> Hooks -> Send Email -> update `SUPABASE_SEND_EMAIL_HOOK_SECRET` in Northflank -> restart API.

---

## 7. Pre-Demo Security Checklist

- [ ] `NODE_ENV=production`, `TRUST_PROXY_HOPS=1`, single replica (`replicas = 1`) confirmed on Northflank.
- [ ] `CORS_ORIGINS` on Northflank lists exact Vercel production domain (no `*`).
- [ ] `GET /healthz` returns `200 OK`, `mqtt.connected: true`, `ingestHealthy: true`, and expected `build.commit` (not `unknown`).
- [ ] Vercel env vars include `VITE_USE_MOCK=false`, `VITE_SITE_URL=https://...`, `VITE_API_URL=https://...`, `VITE_WS_URL=wss://...`, and **no** `SUPABASE_SERVICE_ROLE_KEY`.
- [ ] Supabase SQL verification queries (§3) confirm RLS is `true` on all 11 `public` tables and mutating RPCs are revoked from `authenticated`/`anon`.
- [ ] EMQX ACLs verified for every demo `meter-<deviceId>` (4 ALLOW + 2 DENY `#` last) and `voltflow-backend`.
- [ ] Orphaned `device_offline` rows checked via read-only `SELECT` in `docs/TROUBLESHOOTING.md` §2.
- [ ] Confirm no `.env`, `secrets.h`, or `.crt`/`.pem` files appear in `git status` or `git ls-files`.
