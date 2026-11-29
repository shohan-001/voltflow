# VoltFlow Troubleshooting & Operations Runbook

Practical triage guide for common telemetry, connectivity, session, and deployment issues on the VoltFlow stack (ESP32 + EMQX + Fastify API on Northflank + Supabase + React Dashboard on Vercel).

---

## 1. Connectivity States: "Meter offline" vs "Meter online, no readings"

VoltFlow separates transport presence (`lastSeenAt`) from electrical measurement arrival (`lastTelemetryAt`):

| Dashboard Status | Backend State | What It Means | Switch Control |
|---|---|---|---|
| **Live** | `isDeviceOnline: true`, fresh telemetry | MQTT status/telemetry arrived within `STALE_TIMEOUT_MS` and telemetry arrived within the fresh window (`15 s`). | Enabled (confirmed via `relay/state`) |
| **Meter online, no readings** | `isDeviceOnline: true`, `lastTelemetryAt` null or $> 15\text{ s}$ old | The ESP32 is connected and publishing `"online"` on `meters/<id>/status` (birth / 10 s heartbeat), **or** just came online before sending a PZEM telemetry frame. Often indicates PZEM-004T UART wiring/power issue or telemetry halted while relay is OFF. | Disabled (`Meter is online, waiting for readings`) |
| **Meter offline** | `isDeviceOnline: false` | Either MQTT Last Will (`"offline"`) fired, or neither status heartbeat nor telemetry arrived for longer than `STALE_TIMEOUT_MS` (default `20000 ms`). | Disabled (`Meter offline`) |

### Triage Steps
1. Check API logs for structured transition events:
   - `"Device transitioned online (telemetry)"`
   - `"Device transitioned online (status_online)"`
   - `"Device transitioned offline (last_will_or_status_offline)"`
   - `"Device transitioned offline (stale_timeout)"`
   Note: Rapid flapping is rate-limited to one log per device every 5 seconds; suppressed transitions are counted in `suppressedCount`.
2. Verify firmware publishes the **10 s retained `"online"` heartbeat** to `meters/<id>/status` (documented in [contract/mqtt.md](file:///d:/Projects/Creative%20Design/contract/mqtt.md) and [docs/firmware-spec.md](file:///d:/Projects/Creative%20Design/docs/firmware-spec.md)).
3. If your field connection experiences $> 20\text{ s}$ MQTT gaps (e.g. cellular tethering), temporarily adjust `STALE_TIMEOUT_MS` on Northflank (default `20000`, minimum `1000` ms) while diagnosing firmware stability.

---

## 2. Recovery Timers, Flapping Protection & Stale `device_offline` Alerts

### Exact Production Recovery & Presence Timer Values

| Parameter | Production Value | Source | Behavior |
|---|---|---|---|
| **Offline open hold (`minDurationMs`)** | **`0 ms`** (`0 s`) | `apps/api/src/alerts/alertEngine.ts` (`processStatus`) | Opens `device_offline` immediately on LWT `"offline"` or stale timeout. |
| **Offline recovery hysteresis (`hysteresisMs`)** | **`5000 ms`** (`5 s`) | `apps/api/src/alerts/alertEngine.ts` (`processStatus` & `processTelemetry`) | Closes `device_offline` after `5 s` of online presence via a primary non-restarting recovery timer (`clearStartedAt` is never reset by repeated `"online"` heartbeats or telemetry). |
| **Offline re-trigger cooldown (`cooldownMs`)** | **`60000 ms`** (`60 s`) | `apps/api/src/alerts/alertEngine.ts` (`closeAlert` & `reconcileOfflineAlerts`) | Suppresses re-opening `device_offline` for `60 s` after closure, preventing dozens of events when flapping every `5 s` (`<= 2` events per `120 s`). |
| **Backup reconciler period (`sweepTimer`)** | **`60000 ms`** (`60 s`, plus API startup `init()`) | `apps/api/src/alerts/alertEngine.ts` (`reconcileOfflineAlerts`) | Closes any orphaned `device_offline` DB row (`ended_at IS NULL`) whose `devices.last_seen_at > alert_events.started_at`. |
| **Stale presence timeout (`STALE_TIMEOUT_MS`)** | **`20000 ms`** (`20 s` default; checked every `2500 ms`) | `apps/api/src/config/env.ts` & `telemetryIngest.ts` | Marks device offline in memory & DB if neither `"online"` status heartbeat nor telemetry arrives within `STALE_TIMEOUT_MS`. |
| **Transition log cooldown (`transitionLogCooldownMs`)** | **`5000 ms`** (`5 s` per device) | `apps/api/src/ingest/telemetryIngest.ts` | Rate-limits rapid online/offline log lines per device and reports skipped transitions in `suppressedCount`. |

### Symptom
The Alerts view shows an open `Device offline` alert (e.g. `Ongoing (10081m 56s)`) even though the meter is currently streaming live telemetry.

### Root Cause (Fixed in API `AlertEngine`)
Previously, closing `device_offline` depended on a hysteresis recovery edge that required repeated calls without a primary timer or telemetry clearing hook, and any crash/redeploy during an outage could leave orphaned open rows.

Currently:
- `AlertEngine.processStatus(deviceId, true)` schedules a primary recovery timer (`5 s` hysteresis) that closes open `device_offline` alerts automatically after a single recovery without restarting on subsequent `"online"` heartbeats or waiting for the `60 s` reconciler.
- `AlertEngine.processTelemetry(...)` also advances `device_offline` recovery.
- A startup (`init()`) and `60 s` background reconciler acts as a backup safety net.

### Cleaning Up Pre-Existing Historical Orphaned Rows in Production Supabase

> [!WARNING]
> **Read before running**: Always execute the read-only `SELECT` query first and review the returned rows in Supabase SQL Editor before running the `UPDATE` statement. `alert_events` tracks open state via `ended_at IS NULL` (not a `status` column).

```sql
-- 1. READ-ONLY CHECK FIRST: Inspect orphaned open device_offline alerts where
--    the device's last_seen_at is already newer than the alert's started_at.
SELECT
  a.id AS event_id,
  a.device_id,
  d.name AS device_name,
  a.kind,
  a.started_at,
  d.online AS device_online,
  d.last_seen_at,
  ROUND((EXTRACT(EPOCH FROM (now() - a.started_at)) / 60.0)::numeric, 1) AS open_minutes
FROM public.alert_events a
JOIN public.devices d ON d.id = a.device_id
WHERE a.kind = 'device_offline'
  AND a.ended_at IS NULL
  AND d.last_seen_at IS NOT NULL
  AND d.last_seen_at > a.started_at
ORDER BY a.started_at DESC;

-- 2. MANUAL CLEANUP (run ONLY after reviewing the SELECT results above):
--    Sets ended_at using GREATEST(...) to satisfy chk_alert_events_ended_at (ended_at >= started_at).
UPDATE public.alert_events a
SET ended_at = GREATEST(d.last_seen_at, a.started_at)
FROM public.devices d
WHERE d.id = a.device_id
  AND a.kind = 'device_offline'
  AND a.ended_at IS NULL
  AND d.last_seen_at IS NOT NULL
  AND d.last_seen_at > a.started_at;
```

---

## 3. Session Expiry (`400` from `/token?grant_type=refresh_token` / `401`)

### Symptom
Browser network tab shows a `400 Bad Request` on Supabase refresh token exchange followed by repeated `401` API retries or flickering redirect loops.

### Expected Behavior
- When `supabase.auth.refreshSession()` returns an error or no session, `apps/web/src/lib/api.ts` shares the failed refresh outcome across concurrent API/WebSocket callers during a `10 s` cooldown window (`FAILED_REFRESH_COOLDOWN_MS`).
- All auth retry proxies read this shared state, avoid retry storms, perform **one** local sign-out (`scope: 'local'`), and redirect cleanly to `/login` displaying:
  `Your session expired, please sign in`.

### Operator Check
If a user still appears stuck:
1. Clear site storage (`localStorage` key `sb-*-auth-token`) or use **Sign out**.
2. Confirm Vercel's `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` point to the same Supabase project as the Fastify API's `SUPABASE_URL`.

---

## 4. `GET /api/v1/devices/:id/readings/latest` Behaviour

- Approved members receive `200 OK` with the latest reading (`MeterReadingResponse`), or **`404 NO_READING`** when the device has no rows in `readings_raw` (normal for offline/brand-new meters; the Devices page displays `No data` rather than an error).
- Non-members and unknown device IDs both receive **`403 FORBIDDEN`** (`{ error: { code: 'FORBIDDEN', message: 'Approved device membership required' } }`) via the same `device_members` lookup path to prevent device-ID enumeration or timing differences.
- Protected by a per-route rate limit (**`60 req/min`**) and backed by the active WebSocket reading on the UI plus visibility-aware bounded polling (`30 s` base interval = `2 cycles/min`, `concurrency 3`, backoff up to `120 s`). With **10 approved devices**, the Devices page makes at most **`20 req/min`** (`9–10` devices/cycle × `2` cycles/min) while visible and `0 req/min` while hidden — safely under the `60 req/min` limit.

---

## 5. Verifying Deployed Commits (Northflank & Vercel)

### API (Northflank)
Query `GET https://<your-api-domain>/healthz`:
```json
{
  "status": "ok",
  "service": "voltflow-cloud-api",
  "timestamp": "...",
  "ingestHealthy": true,
  "mqtt": { "connected": true, "devicesSeen": 1 },
  "build": { "commit": "<sha-or-unknown>", "builtAt": "<iso8601-or-unknown>" }
}
```
If `build.commit` reports `"unknown"`:
- Pass `GIT_COMMIT` and `BUILD_TIME` as Docker **Build Arguments** (or runtime environment variables) in Northflank Service Settings.

### Web Dashboard (Vercel)
Check the **footer** of any authenticated dashboard page:
- Shows `Build <short-sha>` (hover title shows the full SHA).
- Reads `VITE_GIT_COMMIT` if manually set, otherwise automatically captures Vercel's system variable `VERCEL_GIT_COMMIT_SHA` at Vite build time.
