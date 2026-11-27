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

## 2. Stale Open `device_offline` Alerts

### Symptom
The Alerts view shows an open `Device offline` alert (e.g. `Ongoing (10081m 56s)`) even though the meter is currently streaming live telemetry.

### Root Cause (Fixed in API `AlertEngine`)
Previously, closing `device_offline` depended on a hysteresis recovery edge that required repeated calls without a primary timer or telemetry clearing hook, and any crash/redeploy during an outage could leave orphaned open rows.

Currently:
- `AlertEngine.processStatus(deviceId, true)` schedules a primary recovery timer (`30 s` hysteresis) that closes open `device_offline` alerts automatically after a single recovery without waiting for another event or the 60 s reconciler.
- `AlertEngine.processTelemetry(...)` also marks `device_offline` as online/closing.
- A startup and 60-second background reconciler acts as a safety backup.

### Cleaning Up Pre-Existing Historical Orphaned Rows in Production Supabase
If historical orphaned `device_offline` rows existed in Supabase **before** deploying the fixed API, run this read-first verification and cleanup SQL in the Supabase SQL Editor:

```sql
-- 1. Inspect open device_offline alerts where the device is currently online in Postgres
SELECT a.id, a.device_id, a.started_at, d.online, d.last_seen_at
FROM public.alert_events a
JOIN public.devices d ON d.id = a.device_id
WHERE a.kind = 'device_offline'
  AND a.status = 'open';

-- 2. Close only orphaned open device_offline rows whose device is already online
--    (or adjust interval threshold if cleaning ancient pre-fix bench incidents)
UPDATE public.alert_events a
SET status = 'closed',
    resolved_at = COALESCE(d.last_seen_at, now())
FROM public.devices d
WHERE a.device_id = d.id
  AND a.kind = 'device_offline'
  AND a.status = 'open'
  AND d.online = true;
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
- Non-members and unknown device IDs both receive **`403 FORBIDDEN`** (`{ error: { code: 'FORBIDDEN', ... } }`) to prevent device-ID enumeration.
- Protected by a per-route rate limit (`60 req/min`) and backed by the active WebSocket reading on the UI plus visibility-aware bounded polling (`30 s` base interval, backoff up to `120 s`).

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
