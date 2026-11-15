# VoltFlow Frontend Audit: apps/web vs. Backend & Hardware Specification

**Document Version:** 2.0.0 (Corrected per Truth Rules)  
**Audit Date:** 2026-11-09  
**Target Application:** `apps/web` (React 18 + Vite + Tailwind CSS)  
**Authoritative Backend Reference:** `apps/api/src` (Fastify 5 + Supabase Auth / PostgreSQL + EMQX MQTT Ingestion + WebSocket Gateway)  
**Authoritative Contracts:** `contract/openapi.yaml`, `contract/ws.md`, `packages/shared`  
**Hardware Profile:** ESP32 + Peacefair PZEM-004T v3 (9600-baud Modbus-RTU UART) + Relay Module (Plain SPDT relay, pending hardware confirmation)  

---

## 1. Page, Route & Component Inventory

The following table catalogs every page, route, and major monitoring component in `apps/web`, identifying its current mock dependencies and the real backend data source required.

| Route / Component | Primary Purpose | Current Mock Dependency | Real Backend Data Source Needed | Migration Action |
|---|---|---|---|---|
| **`/login`**<br>`LoginPage.tsx` | User authentication via email and password | `api.auth.login` (MSW mock handler, `localStorage` tokens) | Direct Supabase Auth via `@supabase/supabase-js` (`supabase.auth.signInWithPassword`) | Switch from Fastify `api.auth.login` to `supabase-js`. Fastify backend has no login route. |
| **`/register`**<br>`RegisterPage.tsx` | User signup with device claim | `api.auth.register` (MSW mock handler expecting `{ name, email, password, role }`) | Fastify REST `POST /api/v1/auth/register` with body `{ email, password, fullName, deviceId, claimCode }`. Returns `{ userId, status: 'owner' \| 'pending' }` without tokens. | Redesign form: remove `role` dropdown; add `deviceId` (12 hex digits) and `claimCode` (10-char Base32). After registration, call `supabase.auth.signInWithPassword` with the same email and password. |
| **`/`**<br>`DashboardPage.tsx` | Main live operational dashboard for selected device | `DeviceContext` (MSW `GET /api/v1/devices`), `mockWebSocket.ts` (1 Hz telemetry generator), mock relay toggle | • Fastify REST `GET /api/v1/devices`<br>• Fastify WebSocket `/api/v1/ws` (`telemetry`, `device_status`, `relay_state`)<br>• Fastify REST `POST /api/v1/devices/:id/relay` | Connect to real WebSocket stream after sending `{ type: "auth", token }` and `{ type: "subscribe", deviceId }`. Handle relay actuation latency and error codes (409 `DEVICE_OFFLINE`, 409 `COMMAND_IN_FLIGHT`, 504 `DEVICE_NO_CONFIRMATION`). |
| **`/waveform`**<br>`WaveformPage.tsx` | High-speed 3.2 kHz oscilloscope and harmonic FFT display | `mockWebSocket.ts` synthetic sine wave generator (`WsWaveformEvent`) | **NONE (Hardware Invariant Contradiction)**: PZEM-004T v3 communicates over 9600-baud UART Modbus-RTU and outputs no raw ADC waveform samples. | **DELETE**: Remove page, component, route, and sidebar navigation link entirely. |
| **`/history`**<br>`HistoryPage.tsx` | Historical telemetry trend analysis (6h, 24h, 7d, 30d, custom date range) | MSW `GET /api/v1/devices/:id/readings/history` | Supabase RPC `get_history(p_device, p_from, p_to, p_bucket)` queried via `supabase-js` (buckets: `'1m'`, `'5m'`, `'1h'`, `'1d'`). Note: only `readings_raw` and `readings_1m` tables exist in DB. | Query Supabase RPC `get_history` directly via `supabase-js` client using user session JWT. Fastify backend has no history route. |
| **`/energy`**<br>`EnergyPage.tsx` | Energy consumption breakdown, active/reactive energy, tariff calculation (LKR) | MSW `GET /api/v1/devices/:id/energy/summary` | Supabase RPC `get_history(p_device, p_from, p_to, '1h')` queried via `supabase-js` to compute energy deltas. Note: there is no `readings_1h` table in the database. | Fastify backend has no energy summary route. Calculate energy metrics and tariff tiers from `get_history` RPC buckets. |
| **`/alerts`**<br>`AlertsPage.tsx` | View threshold excursion alerts and configure alert rules | MSW handlers for `GET /api/v1/devices/:id/alerts`, `POST /api/v1/devices/:id/alerts/rules` | Note: **There is NO `alerts` table in Supabase and NO alert endpoints in `apps/api`**. | Evaluate alert rules client-side from live WebSocket telemetry or open a decision for backend alert jobs. |
| **`/devices`**<br>`DevicesPage.tsx` | Device switcher, member approvals, claiming devices, admin device registry | MSW handlers for `/api/v1/devices/*` and `/api/v1/admin/devices` | • Fastify REST `GET /api/v1/devices`<br>• Fastify REST `POST /api/v1/devices/join` (handles both initial claim and joining)<br>• Fastify REST `GET /api/v1/devices/:id/members`<br>• Fastify REST `POST /api/v1/devices/:id/members/:userId/approve`<br>• Fastify REST `POST /api/v1/devices/:id/members/:userId/reject`<br>• Fastify REST `DELETE /api/v1/devices/:id/members/:userId`<br>• Fastify REST `GET /api/v1/admin/devices` (Admin only)<br>*(Note: `POST /devices/claim` and `GET /admin/users` do not exist)* | Fix field name mismatches (`online`, `memberCount`, `ownerId`, `customName`; no `currentPowerW`). Use `POST /api/v1/devices/join` for all claim/join flows. |
| **`/reports`**<br>`ReportsPage.tsx` | PDF and CSV statutory compliance audit exports | MSW `POST /api/v1/devices/:id/reports` and polling job status | Client-side CSV generator from Supabase `get_history` query results. | Fastify backend has no reporting queue or PDF generation service. Implement client-side export. |
| `WaveformViewer.tsx` | Canvas-based uPlot 128-point oscilloscope | Mock waveform packets | None (Hardware unsupported) | **DELETE**. |
| `PowerTriangle.tsx` | Vector visualization of $P, |Q|, S$, and phase angle $\phi$ | Telemetry stream | Real WebSocket `telemetry` frame | Show $|Q|$ strictly as an unsigned magnitude. Never display signs, "inductive/capacitive", or "leading/lagging". |
| `GridEfficiencyCard.tsx` | Statutory grid compliance gauge and PF rating | Telemetry stream | Real WebSocket `telemetry` frame | Show PF as magnitude $0.000$ to $1.000$. Compliance limits: $230\text{ V} \pm 6\%$, $50\text{ Hz} \pm 1\%$. |
| `EnergyConsumptionCard.tsx` | Displays active ($E_{active}$) and reactive ($E_{reactive}$) energy | Telemetry stream | Real WebSocket `telemetry` frame | Display cumulative kWh and kVArh directly from wire telemetry. |

---

## 2. Authoritative WebSocket Frame Specification

Per `contract/ws.md` and `apps/api/src/ws/gateway.ts`, the WebSocket frames are strictly defined as:

### Inbound Frames (Client -> Server)
1. **`auth`**: Initial authentication sent within 5 seconds of opening socket:
   ```json
   { "type": "auth", "token": "<supabase_access_token>" }
   ```
2. **`subscribe`**: Subscribe to a device's live feed (max 5 devices per connection):
   ```json
   { "type": "subscribe", "deviceId": "a0b765123456" }
   ```
3. **`unsubscribe`**: Unsubscribe from a device's live feed:
   ```json
   { "type": "unsubscribe", "deviceId": "a0b765123456" }
   ```
4. **`ping`**: Heartbeat ping from client:
   ```json
   { "type": "ping", "timestamp": "2026-11-09T04:30:00.000Z" }
   ```

### Outbound Frames (Server -> Client)
1. **`auth_ack`**: Confirms valid authentication:
   ```json
   { "type": "auth_ack", "userId": "<uuid>", "serverTime": "2026-11-09T04:30:00.000Z" }
   ```
2. **`subscription_ack`**: Confirms device subscription:
   ```json
   { "type": "subscription_ack", "deviceId": "a0b765123456", "serverTime": "2026-11-09T04:30:00.000Z" }
   ```
3. **`telemetry`**: Emitted at 1 Hz with the latest meter readings:
   ```json
   {
     "type": "telemetry",
     "deviceId": "a0b765123456",
     "telemetry": {
       "deviceId": "a0b765123456",
       "timestamp": "2026-11-09T04:30:01.000Z",
       "voltageRms": 230.45,
       "currentRms": 5.218,
       "activePower": 1201.50,
       "reactivePower": 145.20,
       "apparentPower": 1210.24,
       "powerFactor": 0.993,
       "frequency": 49.98,
       "energyActive": 14.2853,
       "energyReactive": 1.4521,
       "relayState": "ON"
     },
     "serverTime": "2026-11-09T04:30:01.020Z"
   }
   ```
4. **`device_status`**: Emitted when device connectivity changes (`isOnline: boolean`):
   ```json
   { "type": "device_status", "deviceId": "a0b765123456", "isOnline": true, "timestamp": "2026-11-09T04:30:00.000Z" }
   ```
5. **`relay_state`**: Emitted when device confirms relay actuation:
   ```json
   { "type": "relay_state", "deviceId": "a0b765123456", "relayState": "OFF", "timestamp": "2026-11-09T04:30:02.150Z" }
   ```
6. **`error`**: In-band error notification (e.g. `FORBIDDEN`, `SUBSCRIPTION_LIMIT_EXCEEDED`, `RATE_LIMITED`):
   ```json
   { "type": "error", "code": "FORBIDDEN", "deviceId": "a0b765123456" }
   ```
7. **`pong`**: Heartbeat response to client ping:
   ```json
   { "type": "pong", "timestamp": "2026-11-09T04:30:00.000Z" }
   ```

---

## 3. Authoritative Error Codes Reference

All error responses from Fastify adhere to `{ "error": { "code": string, "message": string, "details"?: unknown } }`. The authoritative codes from `apps/api/src/utils/errors.ts` and route implementations are:

| HTTP Status | Error Code | Description / Context |
|:---:|---|---|
| `400` | `VALIDATION_ERROR` | Request body or query parameters failed Zod schema validation |
| `400` | `CANNOT_REJECT_OWNER` | Device owner cannot reject their own ownership status |
| `400` | `CANNOT_REMOVE_OWNER` | Device owner cannot be removed from device members |
| `400` | `INVALID_MAX` | Member limit update must be at least 1 |
| `401` | `INVALID_CREDENTIALS` | Invalid device ID or claim code (identical message for unknown device and wrong code) |
| `401` | `UNAUTHORIZED` | Missing or invalid Bearer JWT, expired token, or token user not found |
| `403` | `FORBIDDEN` | Caller lacks permission or origin not allowed |
| `403` | `NOT_OWNER` | Action restricted to approved device owner |
| `403` | `MEMBERSHIP_REJECTED` | User application was previously rejected by device owner |
| `404` | `DEVICE_NOT_FOUND` | Device ID does not exist in registry |
| `404` | `NOT_FOUND` | Target member or route not found |
| `409` | `USER_ALREADY_EXISTS` | Email address already registered in Supabase Auth |
| `409` | `ALREADY_MEMBER` | User is already a member or applicant for this device |
| `409` | `PENDING_LIMIT_REACHED` | Device already has 10 pending membership requests |
| `409` | `CAP_REACHED` | Device approved member capacity limit reached |
| `409` | `BELOW_CURRENT_MEMBERS` | Cannot set max members below current approved member count |
| `409` | `DEVICE_OFFLINE` | Cannot actuate relay because meter is currently offline |
| `409` | `COMMAND_IN_FLIGHT` | Another relay command for this device is already in progress |
| `429` | `DEVICE_RATE_LIMIT_EXCEEDED`| Exceeded 10 failed registration attempts/hr for device |
| `429` | `RATE_LIMIT_EXCEEDED` | Exceeded route rate limit (e.g. 5 registrations/min per IP, 10 relay commands/min) |
| `429` | `TOO_MANY_REQUESTS` | IP temporarily blocked due to repeated auth failures |
| `500` | `INTERNAL_SERVER_ERROR` | Unhandled server or database exception |
| `500` | `REGISTRATION_FAILED` | Supabase Auth admin user creation failed |
| `500` | `JOIN_FAILED` | `join_device` database RPC failed |
| `503` | `MQTT_UNAVAILABLE` | MQTT broker disconnected or unavailable for relay publishing |
| `504` | `DEVICE_NO_CONFIRMATION` | Relay command timed out after 4,000 ms without device confirmation |

---

## 4. Hardware Realities & Clarifications

1. **Relay Architecture**:
   - The meter uses a **plain SPDT relay module** (not a bistable latching relay). *(Hardware owner must confirm exact PCB module model and drive circuitry).*
   - Relay actuation is controlled via Fastify `POST /api/v1/devices/:id/relay` `{ "relayState": "ON" | "OFF" }`.
   - Actuation involves MQTT roundtrip latency (up to 4,000 ms). Can fail with `409 DEVICE_OFFLINE`, `409 COMMAND_IN_FLIGHT`, or `504 DEVICE_NO_CONFIRMATION`.

2. **Waveform Removal**:
   - The PZEM-004T v3 communicates via 9600-baud UART Modbus-RTU.
   - It computes RMS values internally on a dedicated metering ASIC and outputs scalar registers at 1 Hz.
   - **It has NO raw ADC waveform sampling**. All UI references to "oscilloscope", "3.2 kHz", "64 samples/cycle", and waveform captures must be completely deleted.

3. **Reactive Power is Unsigned Magnitude Only**:
   - PZEM-004T v3 does not measure current phase angle sign.
   - Reactive power magnitude is calculated as $|Q| = \sqrt{\max(0, S^2 - P^2)}$.
   - The UI must **never** show signs ($\pm Q$), "inductive/capacitive", or "leading/lagging" text.

4. **Nine Core Measurements**:
   - The system standard consists of **exactly 9 scalar parameters**: $V_{rms}$, $I_{rms}$, $f$, $P$, $|Q|$, $S$, $PF$ ($0.000$ to $1.000$), $E_{active}$ (kWh), and $E_{reactive}$ (kVArh). Never refer to "10 core measurements".

---

## 5. Database Schema & Data Access Reality

1. **Existing Database Tables**:
   - `public.profiles` (`id`, `full_name`, `is_admin`, `created_at`, `updated_at`)
   - `public.devices` (`id`, `custom_name`, `location_tag`, `firmware_version`, `hardware_revision`, `max_members`, `is_active`, `created_at`, `updated_at`)
   - `public.device_secrets` (`device_id`, `claim_code_hash`, `updated_at`)
   - `public.device_members` (`device_id`, `user_id`, `role`, `status`, `created_at`, `updated_at`)
   - `public.readings_raw` (1 Hz telemetry buffer)
   - `public.readings_1m` (1-minute aggregated rollups)
   - `public.relay_commands` (audit log of relay toggles)
   - *Note: There are **NO `readings_1h`** and **NO `alerts`** tables.*

2. **History & Energy Consumption Queries**:
   - History must be queried using the Supabase RPC function:
     ```sql
     public.get_history(
       p_device text,
       p_from timestamptz,
       p_to timestamptz,
       p_bucket text DEFAULT '1m' -- supported: '1m', '5m', '1h', '1d'
     )
     ```
   - Energy calculations (day, week, month) must aggregate active energy deltas from `get_history` buckets.

3. **Supabase Realtime vs. API WebSocket**:
   - **Supabase Realtime is NOT used**.
   - All live 1 Hz telemetry, device availability status, and relay state transitions flow exclusively over the Fastify WebSocket gateway at `/api/v1/ws`.

---

## 6. Registration & Authentication Architecture

1. **Registration Flow**:
   - User submits `{ email, password, fullName, deviceId, claimCode }` to Fastify `POST /api/v1/auth/register`.
   - Response is `201 Created` with body:
     ```json
     { "userId": "<uuid>", "status": "owner" | "pending" }
     ```
   - No JWT tokens are returned in the register response.
   - Following registration, the frontend automatically signs in via `supabase.auth.signInWithPassword({ email, password })`.
   - If `status === 'owner'`, navigate to the dashboard.
   - If `status === 'pending'`, navigate to a "Waiting for owner approval" view.

2. **Session & Token Management**:
   - Managed completely via `@supabase/supabase-js`.
   - Access token attached as `Authorization: Bearer <session.access_token>` to Fastify REST calls.
   - On HTTP `401 Unauthorized`, execute one `supabase.auth.refreshSession()` and retry the request once. If the retry fails, sign out.
   - User admin status is verified by querying `profiles.is_admin` via `supabase-js` under RLS.

---

## 7. Open Decisions

1. **Alerts Engine Architecture**:
   - Since `apps/api` has no alerts engine and Supabase has no `alerts` table, should threshold excursion alerts (sags, surges, overload) be computed in-browser from live WebSocket telemetry, or will a backend worker/cron job be introduced later?
2. **Relay Module Hardware Confirmation**:
   - Confirm whether the installed PCB uses an active-high/low plain SPDT relay module or a specialized latching coil.

---
