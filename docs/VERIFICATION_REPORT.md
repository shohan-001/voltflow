# VoltFlow Independent Verification Report (Phases 1, 2 & 3)

**Date**: 2026-11-27  
**Base Branch Verified (Phases 1–2)**: `ui/premium` (`d42db54`)  
**Phase 3 Fix Branch**: `fix/verification-phase3` (`ui/premium` left untouched)  
**Scope**: Phase 1 (reproduction tests & simulator fault-injection), Phase 2 audit report, and Phase 3 fixes + clean-clone verification.

---

## 1. Preconditions & Commit Mapping

### Git State (at start of verification)
- **Branch**: `ui/premium`
- **`git status -sb`**:
  - `## ui/premium...origin/ui/premium`
  - Pre-existing dirty files outside verification scope (untouched): modified/untracked files under `.agents/skills/impeccable/`, untracked `.codex/`, and untracked `apps/web/src/components/ui/VoltFlowMark.tsx`.
  - Files added/edited by Phase 1 (tests and simulator scripts only):
    - `apps/web/src/test/WebSocketVerification.test.tsx`
    - `apps/web/src/test/DeviceStatusVerification.test.tsx`
    - `apps/web/src/test/SwitchTerminology.test.tsx`
    - `apps/web/src/test/AuthAndLatestReadingVerification.test.tsx`
    - `apps/api/tests/deviceStatusContract.test.ts`
    - `apps/api/tests/emailTemplatesVerification.test.ts`
    - `apps/api/tests/deviceOfflineRecovery.test.ts`
    - `apps/api/tests/readingsLatest.test.ts`
    - `apps/api/scripts/simulator.ts` (extended with Phase 1b flags)
    - `apps/api/scripts/sim-live.ts` (extended with Phase 1b flags)
    - `apps/api/scripts/phase1b-scenarios.ts` (local embedded-broker runner)
- **`git log --oneline -20`**:
  ```text
  d42db54 fix(web,api): align ws device_status online state and rename Relay UI labels to Switch
  96a0968 docs(brand): add VoltFlow product launch flyers and Chrome render script
  2497884 fix(web,api): fix stale activeDeviceId closure and align telemetry freshness window
  5ef4e01 fix(api,email): accept GoTrue empty fields, align sender default, and polish mobile/dark rendering
  640c60e feat(api,auth): add verified Supabase Send Email hook using shared templates
  b902fb7 docs(brand): add Supabase Auth email templates, README, and preview script
  902ec75 feat(api,email): redesign VoltFlow emails and add preview/send-test CLI
  fa15ece feat(brand,web): add VoltFlow brand assets, Logo component, and VITE_SITE_URL metadata
  da88a18 style(web): refine desktop hierarchy, mobile ergonomics, and accessibility contracts
  af19c92 fix(web): log resetPasswordForEmail errors and support token_hash recovery OTP
  2c63b58 feat(web): add forgot password, notification settings, and announcements pages with tests
  6675ff8 fix(db): correct devices foreign key reference in email migration
  298fa15 fix(api,web): resolve 400 error on bodyless POST requests and unmask API errors
  6d7ffdb feat(web): support prefilling claim code from URL search params
  92eb17c docs: add PM firmware handoff guide and burned board recovery procedure
  c7817f6 Merge pull request #1 from shohan-001/ui/premium
  46c44dc api: email notifications with resend, outbox, prefs, announcements
  e8a4dd0 feat(web): finalize ui redesign on ui/premium with alert parity and production safety verification
  271ca35 build: ignore presentation directory and add motion-design skill
  c256b2b feat(web): enforce IBM Plex Sans on display headings and IBM Plex Mono on code
  ```

### Mapping Reported Problems to Commits
| Problem # | Reported Issue | Fixing Commit | Status on `HEAD` (`d42db54`) |
|---|---|---|---|
| **1** | Stale `activeDeviceId` closure; tight 5 s stale & 950 ms throttle windows | `2497884` (parent `5ef4e01`) | **Mostly fixed**; React StrictMode async `getToken()` socket leak & `AuthContext.logout` unstable identity remain |
| **2** | `device_status` `online` vs `isOnline` mismatch; telemetry didn't clear offline | `d42db54` (parent `96a0968`) | **Partially fixed**; outbound `device_status` schema missing from `@smartmeter/shared` and subscribe-time `isOnline: true` / `relay_state` snapshot missing |
| **3** | UI labels said "Relay" instead of "Switch" | `d42db54` (parent `96a0968`) | **UI fixed**; API email templates (`emailTemplates.ts`) and dead `HardwareTerminalCard.tsx` still say "relay" |
| **6** | Stale `device_offline` alert stayed open while streaming | **None** (`alertEngine.ts` untouched since `f441fa3`) | **NOT FIXED** (reproduced on `HEAD`) |
| **7** | `GET /api/v1/devices/:id/readings/latest` 404; expired session 400 + 401 | **None** | **NOT FIXED** (reproduced on `HEAD`) |

### Deployed Commits on Northflank and Vercel
- **Unknowable from code or endpoints**:
  - `apps/api/src/routes/health.ts` (`/healthz`) returns only `{ status, service, timestamp, ingestHealthy, mqtt }` — no commit SHA or build timestamp.
  - `Dockerfile` defines no `GIT_COMMIT` or `BUILD_TIME` build args.
  - `apps/web/src/` contains no embedded commit SHA or version footer/about dialog.

---

## 2. Per-Item Root Cause, Proof & Remaining Risks

### Item 1 — Stale `activeDeviceId` Closure, Throttle/Stale Windows, Reconnects & StrictMode
- **Root Cause**:
  1. Before `2497884`, `WebSocketContext.tsx` mounted `VoltFlowWsClient` inside `useEffect(..., [isAuthenticated, logout])` and captured `activeDeviceId` directly inside `onTelemetry`, `onDeviceStatus`, `onRelayState`, `onAccessRevoked`, and the initial `subscribe` call. When `activeDeviceId` resolved asynchronously after login (`"" -> "e83dc1941aa4"`) or switched devices (`A -> B`), the callbacks kept comparing against `""` or `A`, dropping live frames on the dashboard while DB ingest (`History`) kept saving rows.
  2. Before `2497884`, `apps/api/src/ws/gateway.ts` throttled frames `< 950 ms` (dropping jittered 1 Hz packets arriving at 800–949 ms) and only sent cached subscribe-time telemetry `< 5000 ms` old; `apps/web/src/lib/wsClient.ts` throttled UI callbacks `< 950 ms` and marked `NO_DATA` at `> 5000 ms`; `apps/web/src/hooks/useWebSocketStream.ts` marked `isStale` at `>= 5 s`. Commit `2497884` relaxed these to `750 ms` / `15000 ms` (API), `250 ms` / `12000 ms` (`wsClient.ts`), and `12 s` (`useWebSocketStream.ts`), and added `activeDeviceIdRef`.
  3. **Remaining bug found on `HEAD` (`d42db54`)**: `VoltFlowWsClient.connect()` (`apps/web/src/lib/wsClient.ts:92-110`) checks `if (this.isDisposed) return;` at line 93, then `await this.options.getToken()` at line 101, and creates `new this.WebSocketImpl(wsUrl)` at line 109 **without re-checking `this.isDisposed`**. Under React 18 StrictMode double-mount, mount 1 is disposed synchronously while `getToken()` is pending, then resolves and opens a leaked zombie WebSocket (`FakeWebSocket.instances` length = 2 instead of 1).
- **Fixing Commit**: `2497884` (`fix(web,api): fix stale activeDeviceId closure and align telemetry freshness window`).
- **Regression Test File**: `apps/web/src/test/WebSocketVerification.test.tsx` (fake timers + `FakeWebSocket` + real `WebSocketProvider` + `VoltFlowWsClient` + `useWebSocketStream`):
  - `switches devices while connected: ignores previous device frames and updates subscription`
  - `delivers all 1 Hz frames with 0.8s to 1.3s jitter without dropping any or marking stale`
  - `keeps stream LIVE and non-stale for frames arriving every 2 seconds`
  - `survives a 7-second telemetry gap without flipping to NO_DATA or stale, then resumes cleanly`
  - `recovers immediately to LIVE and non-stale after a backgrounded tab (>12s hidden) when telemetry resumes`
  - `handles reconnects for close codes 1011, 4401 (refresh once then sign out), and 4429 (>=30s backoff)`
  - `React StrictMode double mount does not leak an extra WebSocket after dispose during async getToken()`
- **Failing-then-Passing Proof**:
  - **Parent commit `5ef4e01` (`2497884~1`) in temp worktree**: **4 failed, 3 passed** (failed on device switch stale closure, 0.8 s jitter drop, 7 s gap flipping `NO_DATA`, and StrictMode double-mount zombie socket).
  - **Current `HEAD` (`d42db54`)**: **6 passed, 1 failed** (all fixed scenarios pass; StrictMode double-mount zombie socket test fails `expected length 1, got 2` — Phase 3a fix target).

#### Exhaustive `useEffect` / `useCallback` Dependency Audit
*(There are zero `useCallback` hooks in these 4 files; all 12 `useEffect` hooks are audited below.)*

| File & Lines | Hook & Deps | Stale-Closure / Lifecycle Risk |
|---|---|---|
| `apps/web/src/context/WebSocketContext.tsx:45-52` | `useEffect([activeDeviceId])` | Low: keeps `activeDeviceIdRef.current` in sync and resets state. |
| `apps/web/src/context/WebSocketContext.tsx:55-98` | `useEffect([isAuthenticated, activeDeviceId])` | Low (Mock mode only). |
| `apps/web/src/context/WebSocketContext.tsx:101-186` | `useEffect([isAuthenticated, logout])` | **HIGH**: `AuthContext.tsx:268` defines `const logout = () => { signOut().catch(() => {}); }` without `useCallback`. Any `AuthProvider` re-render (e.g. `setIsAdmin` completing or `TOKEN_REFRESHED` updating `session`) changes `logout` identity, forcing `WebSocketContext` to dispose and recreate the entire WebSocket instead of keeping the open socket via `client.updateToken()`. Also reads `hasApprovedDevice` (line 166) outside deps (mitigated by effect #4). |
| `apps/web/src/context/WebSocketContext.tsx:189-192` | `useEffect([activeDeviceId, hasApprovedDevice])` | Medium: if `hasApprovedDevice` flips `true -> false`, does not unsubscribe. |
| `apps/web/src/hooks/useWebSocketStream.ts:61-82` | `useEffect([ws.reading])` | **MEDIUM**: When switching devices, `ws.reading` resets to `null`. `lastPacketTimeRef.current` and `prevReadingRef.current` are NOT cleared on `null`, so `lastUpdatedSecondsAgo` continues counting up from the previous device's timestamp (and can mark `isStale = true` if the new device hasn't sent a reading within 12 s of the old device's last packet). Switching `A -> B -> A` can also compare a new `A` reading to stale `prevReadingRef` from before `B`. |
| `apps/web/src/hooks/useWebSocketStream.ts:85-94` | `useEffect([])` | Low: reads `lastPacketTimeRef.current` via ref. |
| `apps/web/src/context/DeviceContext.tsx:105-107` | `useEffect([isAuthenticated])` | **MEDIUM**: Calls non-memoized `fetchDevices()` without cancellation guard; if a slow `api.devices.list()` resolves after sign-out or user switch, it can overwrite state. |
| `apps/web/src/context/DeviceContext.tsx:120-130` | `useEffect([isAuthenticated, pendingDevices.length])` | Low/Medium: 30 s polling calls `fetchDevices()` (closes over current `isAuthenticated` because `isAuthenticated` is in deps, though `refetchDevices` context prop changes every render). |
| `apps/web/src/context/AlertContext.tsx:61-63` | `useEffect([activeDeviceId, hasApprovedDevice])` | **MEDIUM**: `fetchActiveAlerts()` lacks an abort/staleness guard on `activeDeviceId` — rapid `A -> B` switching can let `A`'s slower response overwrite `B`'s `activeAlerts` and `unreadCount`. |
| `apps/web/src/context/AlertContext.tsx:66-115` | `useEffect([latestAlert, activeDeviceId])` | Low/Medium: line 71 `if (activeDeviceId && ...)` skips filtering if `activeDeviceId === ""`; re-runs on `activeDeviceId` switch against the last `latestAlert` (mitigated by `seenEventKeysRef`). |
| `apps/web/src/context/AlertContext.tsx:118-124` | `useEffect([toasts])` | Low (perf): `prev.filter(...)` returns a new array every 1 s while any toast exists, re-scheduling the timer every second until dismissed. |
| `apps/web/src/context/AlertContext.tsx:127-133` | `useEffect([announcement])` | Low: clears `announcement` after 6 s. |

---

### Item 2 — `device_status` `online` vs `isOnline` Mismatch & Subscribe Snapshot
- **Root Cause**:
  1. **Source of truth mismatch**: `contract/ws.md` (§4.3, lines 150–158) specifies `{ type: "device_status", deviceId, isOnline, timestamp }`, and `packages/shared/src/types/ws.ts:62` uses `isOnline`, whereas `packages/shared/src/schemas/ws.schema.ts` only defines **inbound** schemas (no outbound `WsDeviceStatusFrameSchema`). Before `d42db54`, `apps/api/src/ws/gateway.ts` emitted `{ type: 'device_status', deviceId, online, serverTime }` (using `online`, omitting `isOnline` and `timestamp`), while `apps/web/src/lib/wsClient.ts` read `msg.isOnline ?? false`. Consequently every `device_status` frame resolved to `false`, and `telemetry` frames did not restore `deviceOnlineStatus` / `isDeviceOnline`.
  2. **Remaining gaps on `HEAD` (`d42db54`)**:
     - `packages/shared/src/schemas/ws.schema.ts` still lacks an outbound `device_status` schema (so `apps/api` and `apps/web` do not share a single Zod-validated outbound contract).
     - `apps/api/src/ws/gateway.ts:631-657` (`handleSubscribe`) sends cached `telemetry` only if `< 15 s` old and sends `device_status` **only when `deviceState && !deviceState.online`**. If a client subscribes AFTER the device is already `online: true` (and `relay_state` changed, e.g. `OFF`, with no fresh `< 15 s` telemetry), `handleSubscribe` sends **neither** `device_status` (`isOnline: true`) **nor** `relay_state`. Worse, `VoltFlowWsClient.deviceOnlineStatus` retains `false` across device switches in the same session, so switching away from an offline device and switching back after it came online (without fresh telemetry) leaves the client stuck on `DEVICE_OFFLINE`.
- **Fixing Commit**: `d42db54` (partial).
- **Regression Tests**:
  - API: `apps/api/tests/deviceStatusContract.test.ts`:
    - `produces device_status frames matching contract/ws.md (isOnline & timestamp) across transitions and flapping`
    - `sends current online=true AND relay_state snapshot to a client subscribing AFTER transition even without fresh telemetry`
  - Web: `apps/web/src/test/DeviceStatusVerification.test.tsx`:
    - `handles offline->online via status (isOnline/online), via telemetry alone, stale timeout, and 3s flapping`
- **Failing-then-Passing Proof**:
  - **Parent commit `96a0968` (`d42db54~1`) in temp worktree**:
    - API `deviceStatusContract.test.ts`: **2 failed** (`isOnline` and `timestamp` undefined on `device_status`; subscribe snapshot missing).
    - Web `DeviceStatusVerification.test.tsx`: **1 failed** (`online: true` flipped `isDeviceOnline` to `false`).
  - **Current `HEAD` (`d42db54`)**:
    - API `deviceStatusContract.test.ts`: **1 passed, 1 failed** (frame contract & transitions pass; subscribe-time `isOnline: true` & `relay_state` snapshot still fails — Phase 3a fix target).
    - Web `DeviceStatusVerification.test.tsx`: **1 passed**.

---

### Item 3 — "Relay" vs "Switch" Terminology Audit
- **Root Cause**: UI components (`TopBar.tsx`, `DashboardPage.tsx`, `RelayControlCard.tsx`, `RelayConfirmationModal.tsx`, `RelayActivityPanel.tsx`, `DevicesPage.tsx`, `AdminFleetPage.tsx`, `relayErrors.ts`) used "Relay" instead of "Switch". Commit `d42db54` updated those UI components, but missed **API email templates** (`apps/api/src/services/emailTemplates.ts`) and dead component `HardwareTerminalCard.tsx`.
- **Fixing Commit**: `d42db54` (UI only).
- **Regression Tests**:
  - Web: `apps/web/src/test/SwitchTerminology.test.tsx` (2 tests) — **2 failed** on `96a0968` (`d42db54~1`), **2 passed** on `HEAD` (`d42db54`).
  - API: `apps/api/tests/emailTemplatesVerification.test.ts` (1 test) — **1 failed** on `HEAD` (`d42db54`) because `emailTemplates.ts:406` and `:531` still contain `"relay control"`.
- **Complete Occurrence Audit (`git grep -ni "relay"`)**:
  - **`apps/web/src` (user-facing strings)**:
    - `apps/web/src/components/layout/TopBar.tsx:42,78,96`: `"Switch On" / "Switch Off" / "Switch no data"` (consistent).
    - `apps/web/src/pages/DashboardPage.tsx:415,418,578`: `title="Physical 16A Outlet Switch Status (Read-only)"`, `"Switch: On/Off/No data"`, `aria-label="Switch activity"` (consistent).
    - `apps/web/src/components/monitoring/RelayControlCard.tsx:104,119,136,139`: heading `"Outlet switch"`, `aria-label="Outlet switch"`, `"Changing the switch requires confirmation..."`, `"Switch actuation confirmed by device:..."` (consistent; minor missing space before `Confirmed in ...`).
    - `apps/web/src/components/monitoring/RelayConfirmationModal.tsx:23,29,32`: dialog `title`: `"Switch outlet on"` / `"Switch outlet off"`, buttons `"Confirm switch on"` / `"Confirm switch off"`, banner `"Switch ON:..."` / `"Switch OFF:..."` (accessible and consistent).
    - `apps/web/src/components/monitoring/RelayActivityPanel.tsx:55,60,62`: heading `"Switch activity"`, `"No switch commands recorded."`, `aria-label="Switch command history"`, `<caption>Last 20 switch commands</caption>` (consistent).
    - `apps/web/src/pages/DevicesPage.tsx:290,524`: column `"Switch"`, `title="Toggle 16A physical switch"` (consistent).
    - `apps/web/src/pages/AdminFleetPage.tsx:237`: column `"Switch"` (consistent).
    - `apps/web/src/lib/relayErrors.ts:15,20,40,51`: all user-facing messages say `"switch"` (consistent).
    - `apps/web/src/lib/adminUtils.ts:103,109`: MQTT ACL helper descriptions say `"relay state confirmations"` / `"relay actuation commands"` (technical MQTT topic `meters/<id>/relay/state` & `cmd/relay` descriptions).
    - `apps/web/src/components/monitoring/HardwareTerminalCard.tsx:45`: `"16A Bistable Latching Relay: ..."` — **dead/unused file** (zero imports anywhere in `apps/web/src`), though worth noting.
    - *(Internal code identifiers/routes such as `relayState`, `setRelay`, `RelayControlCard`, `/relay` API routes remain unchanged per API contract.)*
  - **`apps/api/src/services/emailTemplates.ts` (STILL BROKEN)**:
    - `apps/api/src/services/emailTemplates.ts:406` (`renderMembershipRemoved`): `"Live telemetry and relay control for this outlet are no longer available on your account."`
    - `apps/api/src/services/emailTemplates.ts:531` (`renderDeviceOffline`): `"Remote relay control is paused until the meter reconnects."`
  - **`contract/` & `docs/`**:
    - `contract/openapi.yaml` (32 matches), `contract/mqtt.md` (24), `contract/ws.md` (7), `contract/schemas/*` (7), `contract/examples/*` (7): protocol/API schema fields (`relay`, `relayState`, `/relay`, `cmd/relay`).
    - `docs/firmware-spec.md` (42), `docs/FRONTEND_AUDIT.md` (17), `docs/PM_FIRMWARE_GUIDE.md` (9), `docs/PM_HANDOFF_INSTRUCTIONS.md` (8), `docs/PM_HANDOFF.md` (7), `docs/AUDIT.md` (5), `docs/CONTEXT.md` (5), `docs/REMOTE_TEST.md` (5), `docs/DEPLOY_NORTHFLANK.md` (3), `docs/UI_MERGE_REVIEW.md` (3), `docs/DEPLOY_VERCEL.md` (1), `docs/security-audit.md` (1), plus `docs/design/*` & `docs/brand/*`: hardware/protocol docs refer to the physical relay & MQTT/API names; UI design notes predate the rename.

---

### Item 6 — Stale `"Device offline"` Alert Stayed Open (`"Ongoing (10081m 56s)"`)
- **Root Cause (Code Evidence)**:
  1. `AlertEngine.processStatus(deviceId, true)` (`apps/api/src/alerts/alertEngine.ts:260-296`) passes `hysteresisMs = 5000` (`5 s` online before closing) into `updateKindState()` (`alertEngine.ts:378-387`).
  2. In `updateKindState`, the **first** call with `conditionMet === false` (`online === true`) only sets `kState.clearStartedAt = now` and returns **without closing** — it requires a **second** `processStatus(id, true)` call `>= 5000 ms` later!
  3. However, `TelemetryIngestService` (`apps/api/src/ingest/telemetryIngest.ts`) is strictly **edge-triggered**:
     - `handleTelemetry` (`lines 325-338`) calls `emitStatus(id, true)` **only when `wasOffline` is true** (Packet #1 only; Packet #2+ have `wasOffline === false`).
     - `handleStatus` (`lines 425-438`) calls `emitStatus(id, true)` **only when `stateChanged` is true** (birth `"online"` only; subsequent `"online"` heartbeats have `stateChanged === false`).
  4. `AlertEngine.processTelemetry()` (`lines 221-254`) only evaluates the 7 electrical `ALERT_RULES` and never advances `device_offline` hysteresis; `AlertEngine`'s 60 s `sweepTimer` (`lines 164-166`) only calls `purgeStaleDeviceStates()` and never evaluates `clearStartedAt` or reconciles against `devices.last_seen_at`.
  5. **Why existing tests missed it**: `apps/api/tests/alerts.test.ts:323-330` bypassed `TelemetryIngestService` and manually called `engine.processStatus(TEST_DEVICE, true)` twice 5.5 s apart.
  6. Consequently, **every real-world recovery path** (single birth `"online"`, telemetry-only recovery, or API restart while already back online) leaves `device_offline` stuck open (`ended_at IS NULL`) indefinitely.
- **Fixing Commit**: None (`HEAD` `d42db54` is broken).
- **Regression Test**: `apps/api/tests/deviceOfflineRecovery.test.ts` (4 tests with fake clock + `TelemetryIngestService` + `AlertEngine`):
  - `(a) closes device_offline after engine restart when device returns via a single status "online" message` — **FAILED on `HEAD`** (`ended_at` remained `null`).
  - `(b) closes device_offline after engine restart when device returns via telemetry ONLY (no status topic)` — **FAILED on `HEAD`** (`ended_at` remained `null`).
  - `(c) reconciler closes orphaned device_offline on API startup when device last_seen_at > started_at` — **FAILED on `HEAD`** (`ended_at` remained `null`).
  - `periodic reconciler closes open device_offline when DB last_seen_at advances past started_at, and ignores truly offline devices` — **FAILED on `HEAD`** (`ended_at` remained `null`).
- **Production Database SQL (for manual inspection & cleanup by user)**:
  1. **Read-only `SELECT` first** (inspect orphaned open `device_offline` events where `devices.last_seen_at > alert_events.started_at`, plus a diagnostic check of all open `device_offline` events):
     ```sql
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
     ```
  2. **Manual `UPDATE`** (run only after reviewing the `SELECT` output above; `GREATEST(d.last_seen_at, a.started_at)` satisfies `chk_alert_events_ended_at` `ended_at >= started_at`):
     ```sql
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

### Item 7 — `GET /api/v1/devices/:id/readings/latest` 404 & Expired Session `400` / `401`
- **Root Cause**:
  - **7(a) Missing route & fabricated fallback**:
    - `GET /api/v1/devices/{deviceId}/readings/latest` **IS** documented in `contract/openapi.yaml:485-500`, generated in `packages/shared/src/client/apiClient.ts:236-237` (`api.telemetry.getLatest`), mocked in `apps/web/src/mocks/handlers.ts:179`, and polled every 5 s by `apps/web/src/pages/DevicesPage.tsx:91`.
    - However, `apps/api/src/routes/devices.ts` **does NOT implement** `/api/v1/devices/:id/readings/latest` at all — every call hits Fastify's `404` catch-all (`Route GET /api/v1/devices/.../readings/latest not found`).
    - Furthermore, `apps/web/src/pages/DevicesPage.tsx:97-99` catches any error (including 404 or no readings) and fabricates `{ vRms: 230, iRms: 0, activePowerW: 0 }`, displaying `230.00 V` for offline/empty devices instead of `"No data"` / `"—"` (which the JSX at lines 458, 465, 469 already supports when null/undefined!).
  - **7(b) Expired session `400` + `401` retry/refresh loop**:
    - When the JWT access token expires, API calls return `401 UNAUTHORIZED`. `createAuthRetryProxy` (`apps/web/src/lib/api.ts:134`) calls `defaultRefreshSession()` -> `supabase.auth.refreshSession()`. When the refresh token is also invalid/expired, Supabase GoTrue `/auth/v1/token?grant_type=refresh_token` returns **HTTP 400** (`Invalid Refresh Token`).
    - In `apps/web/src/lib/api.ts:67-85` and `158-171`, `inFlightRefresh` / `sharedRefreshPromise` is cleared in `finally` even after returning `null` (refresh failure). When `DevicesPage` loops sequentially over devices (`for (const d of approvedDevices) await api.telemetry.getLatest(d.deviceId)`), or React Query (`retry: 1` in `App.tsx:46`) retries, or `WebSocketContext.tsx:154` calls `supabase.auth.refreshSession()` independently on `4401`, **every subsequent call triggers another `refreshSession()` HTTP 400 and another `signOut()`** instead of coalescing into one clean sign-out + redirect to `/login`.
- **Fixing Commit**: None (`HEAD` `d42db54` is broken).
- **Regression Tests**:
  - API: `apps/api/tests/readingsLatest.test.ts` (2 tests) — **2 failed on `HEAD`** (`404 NOT_FOUND` instead of `200` / handled `404 NO_READING`).
  - Web: `apps/web/src/test/AuthAndLatestReadingVerification.test.tsx` (3 tests):
    - `7(a): offline device with 404 from readings/latest must NOT fabricate 230 V or show an error banner` — **FAILED on `HEAD`** (rendered `230.00 V`).
    - `7(b): expired session where refreshSession returns HTTP 400 signs out cleanly ONCE and redirects to /login without loops; 401 still refreshes once` — **FAILED on `HEAD`** (`refreshSessionMock` called 2 times instead of 1).
    - `7(b): 401 UNAUTHORIZED with valid refresh token still refreshes once and retries cleanly` — **PASSED on `HEAD`**.

---

## 3. Phase 1b: Software Reproduction of Firmware Symptoms

Extended `apps/api/scripts/simulator.ts` and `apps/api/scripts/sim-live.ts` with:
- `--gap-seconds N` (and `--gap-every-seconds M`)
- `--silent-when-relay-off`
- `--heartbeat-ms N`
- `--reset-when-relay-off` (and `--boot-relay ON|OFF`)

Executed `npx tsx apps/api/scripts/phase1b-scenarios.ts` against an embedded Aedes MQTT broker + `buildApp` (`TelemetryIngestService` `staleTimeoutMs=15000`, `AlertEngine`, `WebSocketGateway`) + `VoltFlowWsClient` (`NO_DATA` threshold `12000 ms`) + plain in-memory Supabase mock:

| Scenario | Flags | Time to `NO_DATA` (from gap/OFF start) | Time to `DEVICE_OFFLINE` (from gap/OFF start) | Alerts Opened / Closed | History (`readings_raw`) |
|---|---|---|---|---|---|
| **1. Telemetry gap (no heartbeat)** | `--gap-seconds 20 --gap-every-seconds 40` | **~11.8 s** (`t=17.2 s` after gap at `~5.4 s`) | **~14.6 s** (`t=20.0 s`) | `device_offline` opened at `t=20.0 s`; **remained OPEN** (`endedAt: null`) after telemetry resumed at `t=25.7 s` | **7 rows** (resumed after gap) |
| **2. Telemetry gap + 10 s heartbeat** | `--gap-seconds 20 --gap-every-seconds 40 --heartbeat-ms 10000` | **~11.8 s** (`t=17.2 s`) | **Never** (`device.online` stayed `true` because 10 s `"online"` resets `lastTelemetryAt`) | **None** (no false offline alert) | **7 rows** (resumed after gap) |
| **3a. Silent when relay OFF (no heartbeat)** | `--silent-when-relay-off` | **~12.3 s** (`t=16.2 s` after `OFF` at `3.9 s`) | **~16.2 s** (`t=20.1 s`) | `device_offline` opened at `t=20.1 s`; stays open while OFF | **2 rows** (stops while relay OFF) |
| **3b. Silent when relay OFF + 10 s heartbeat** | `--silent-when-relay-off --heartbeat-ms 10000` | **~12.2 s** (`t=16.1 s` after `OFF` at `3.9 s`) | **Never** (`device.online: true`, `relay_state: OFF`) | **None** (no false offline alert) | **2 rows** (stops while relay OFF) |
| **4. Abrupt reset on relay OFF** | `--reset-when-relay-off --boot-relay OFF` | Skipped directly to `DEVICE_OFFLINE` | **0.0 s** (`t=3.9 s` via MQTT LWT `"offline"` on TCP socket destroy) | `device_offline` opened at `t=3.9 s`; **remained OPEN** (`endedAt: null`) after reconnect at `t=6.4 s` | **4 rows** (resumed at `t=6.4 s` with `relay_state: OFF`) |

**Key takeaway from Phase 1b**:
- The 46 s telemetry gap reported in production explains why History kept updating while the Dashboard alternated between `No data` (~12 s), `Device offline` (~15 s), and `Live`, AND why every recovery left an orphaned `device_offline` alert open.
- Adding a 10 s retained `"online"` heartbeat (`--heartbeat-ms 10000`) completely eliminates false `Device offline` transitions and false `device_offline` alerts during telemetry pauses (`NO_DATA` still accurately reflects missing readings until Phase 3c adds distinct `"Meter online, no readings"` UX).

---

## 4. Claims NOT Proven

1. **Deployed commit parity on Northflank & Vercel**: Neither `/healthz` nor `apps/web` exposes git commit/build metadata, so we cannot prove which commit is currently running in production.
2. **Live production Supabase / EMQX / Northflank / Vercel behavior**: All Phase 1 and Phase 1b verification runs used local Vitest + mocked Supabase + embedded Aedes MQTT broker (plus temporary git worktrees for `5ef4e01` and `96a0968`). We did **not** run against production Supabase, EMQX Cloud, Northflank, or Vercel.
3. **Production database orphaned alerts**: We did **not** query or mutate the production Supabase database; exact read-only `SELECT` and manual `UPDATE` SQL are provided above for the operator.
4. **Hardware / Firmware Items 4 & 5**: ESP32 crash/reset on relay OFF, intermittent ~46 s hardware/Wi-Fi gaps, PZEM-004T downstream power-loss behavior, and inverted relay polarity wiring are hardware/firmware issues outside this repository's cloud/web scope and were reproduced only in software simulation.
5. **Phase 3 fixes**: No production code changes were made in Phases 1–2. The 6 remaining failure areas proven on `HEAD` (`d42db54`) are queued for Phase 3 pending user approval:
   - StrictMode `isDisposed` re-check after `await getToken()` in `wsClient.ts` + memoized `logout` in `AuthContext.tsx` + clearing `useWebSocketStream` refs on device switch + cancellation guard in `AlertContext.tsx` / `DeviceContext.tsx`
   - Shared outbound `WsDeviceStatusFrameSchema` + subscribe-time `device_status` (`isOnline: true/false`) & `relay_state` snapshot in `gateway.ts`
   - Remaining `"relay control"` copy in `apps/api/src/services/emailTemplates.ts`
   - `AlertEngine` `device_offline` recovery across single `"online"` / telemetry-only / restarts + startup & 1-minute reconciler
   - `GET /api/v1/devices/:id/readings/latest` route in `apps/api/src/routes/devices.ts` + removing fake `230 V` fallback in `DevicesPage.tsx` + single clean sign-out without retry/refresh loops on 400 invalid refresh token
   - Phase 3b–f deliverables (`/healthz` build metadata, web commit footer/about, `"Meter offline"` vs `"Meter online, no readings"` UI, `STALE_TIMEOUT_MS` + rate-limited transition logs, heartbeat docs in `contract/mqtt.md` & `docs/firmware-spec.md`, and `docs/TROUBLESHOOTING.md`).

---

## 5. Phase 3 Fixes, Before-and-After Verification & Clean-Clone Proof

All Phase 3 changes were implemented on branch `fix/verification-phase3` (cut from `d42db54`, keeping `ui/premium` untouched) using a red-then-green workflow against the Phase 1 regression tests.

### 5.1 Logical Commits on `fix/verification-phase3`
| Commit | Scope | Summary |
|---|---|---|
| `2e4353e` | Item 1 (`AlertEngine`) | Primary recovery timer (`5 s` hysteresis, `60 s` cooldown) for `device_offline` on single `"online"` status, `processTelemetry` recovery support, plus startup & 60 s backup reconciler. Verified no-reconciler single-recovery, non-restarting timer under 10 s heartbeats, and 5 s flapping protection in `apps/api/tests/deviceOfflineRecovery.test.ts` (7 tests). Also reviewed electrical rule hysteresis (all other alert kinds clear inside continuous 1 Hz `processTelemetry()`). |
| `c3df3a3` | Item 2 (WS contract & snapshot) | Added `WsDeviceStatusFrameSchema` & `WsRelayStateFrameSchema` to `packages/shared`; `gateway.ts` always emits `device_status` + `relay_state` (with DB fallback on cold start) plus `< 15 s` telemetry on subscribe; `wsClient.ts` resets per-device status/throttle on device switch and validates inbound frames via shared schemas. |
| `f4e2494` | Item 3 (Web lifecycle) | Re-checks `this.isDisposed` after `await getToken()` in `wsClient.ts` (fixes React StrictMode zombie socket); memoized `signOut` & `logout` with `useCallback` in `AuthContext.tsx`; clears `prevReadingRef` & `lastPacketTimeRef` on `activeDeviceId` change/`null` in `useWebSocketStream.ts`; added sequence/cancellation guards in `DeviceContext.tsx` & `AlertContext.tsx`. |
| `3c13828` | Item 4 (`readings/latest` & Devices) | Implemented `GET /api/v1/devices/:id/readings/latest` in `apps/api/src/routes/devices.ts` (`403 FORBIDDEN` identically for non-members & unknown IDs, `404 NO_READING` when absent, `60 req/min` rate limit); removed fabricated `230 V` fallback on `DevicesPage.tsx` (shows `"No data"` / `"—"`); reuses live WS reading for active device and polls remaining devices only while tab is visible, capped at concurrency 3 with 30 s base interval and exponential backoff up to 120 s. |
| `68d1310` | Item 5 (Session expiry) | Added shared `10 s` failed-refresh cooldown (`FAILED_REFRESH_COOLDOWN_MS`), `scope: 'local'` single sign-out, and `"Your session expired, please sign in"` notice across `api.ts`, `WebSocketContext.tsx`, `AuthContext.tsx`, and `LoginPage.tsx`; fixed `createAuthRetryProxy` to share retry/refresh state across all API namespaces. |
| `a25b4b2` | Item 6 (Terminology) | Replaced `"relay control"` with `"switch control"` in `apps/api/src/services/emailTemplates.ts` (`renderMembershipRemoved` & `renderDeviceOffline`); deleted dead `apps/web/src/components/monitoring/HardwareTerminalCard.tsx`. |
| `612d1b2` | Item 7 (Status UX split) | Exposed `lastSeenAt` and `lastTelemetryAt` separately in `TelemetryIngestService`, `device_status` frames, and `GET`/`PATCH /api/v1/devices`; separated `"Meter offline"` from `"Meter online, no readings"` in `LiveIndicator.tsx`, `DashboardPage.tsx`, and `RelayControlCard.tsx` (calm wording, switch disabled with clear reason in both). |
| `973d32e` | Item 8 (Observability & build info) | Added `STALE_TIMEOUT_MS` env var (default `20000` ms) wired to `TelemetryIngestService`; rate-limited connectivity transition logs per device (5 s cooldown) with explicit reason (`telemetry`, `status_online`, `last_will_or_status_offline`, `stale_timeout`) & `suppressedCount`; added `GIT_COMMIT` & `BUILD_TIME` Docker args returning `build: { commit, builtAt }` on `/healthz`; wired `VITE_GIT_COMMIT` / `VERCEL_GIT_COMMIT_SHA` into `vite.config.ts` & `AppShell.tsx` footer. |
| `1159cc4` | Item 9 (Docs & runbook) | Documented 10 s retained `"online"` heartbeat on `meters/{deviceId}/status` in `contract/mqtt.md` & `docs/firmware-spec.md`; added `docs/TROUBLESHOOTING.md`. |
| `483a3f4` | Simulators | Committed Phase 1b fault-injection simulator flags (`simulator.ts`, `sim-live.ts`, `phase1b-scenarios.ts`). |
| `4060e51` & `9c23917` | Tests & Contracts | Updated `devices.test.ts` `PATCH` expectations for `lastTelemetryAt`, aligned `contract/openapi.yaml` & `contract/ws.md`, and updated `wsClient.test.ts` `device_status` metadata assertion. |

### 5.2 Before-and-After Verification Matrix
| Check / Suite | Before Phase 3 (`HEAD` `d42db54`) | After Phase 3 (`9c23917` & Clean Clone) |
|---|---|---|
| `npm run typecheck` (`shared` + `api` + `web`) | Not run on dirty Phase 1 tree | **PASS** (0 errors across all 3 workspaces) |
| `apps/api` full test suite (`npm run test:api`) | Existing tests + Phase 1 red failures (`deviceOfflineRecovery` 4 failed, `readingsLatest` 2 failed, `emailTemplatesVerification` 1 failed, `deviceStatusContract` 1 failed) | **PASS — 22 test files, 269/269 tests passed** |
| `apps/web` full test suite (`npm --workspace=@smartmeter/web run test`) | Existing tests + Phase 1 red failures (`WebSocketVerification` 1 failed StrictMode, `AuthAndLatestReadingVerification` 2 failed) | **PASS — 27 test files, 171/171 tests passed** |
| Production build (`npm run build` / `tsc -b && vite build`) | Failed without `VITE_SITE_URL` if unset in `.env` | **PASS** when required public `VITE_*` vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL`, `VITE_WS_URL`, `VITE_SITE_URL`) are set (`dist/index.html` + bundles built in 5.17 s local / 5.43 s clean clone) |
| Clean clone verification (`git clone` -> `npm ci` -> shared/api/web build -> `typecheck` -> `test:api` -> web `test`) | N/A | **PASS (`CLEAN_CLONE_SUCCESS`)** — `1484` packages installed; `22/22` API files (`267/267` tests); `27/27` Web files (`170/170` tests); prod build succeeded |

### 5.3 Deployment Settings Required Before Pushing / Deploying
- **Northflank (`apps/api`, single replica)**:
  - Ensure `STALE_TIMEOUT_MS=20000` (or rely on default `20000`).
  - Pass Docker build arguments (or runtime env vars) **`GIT_COMMIT`** and **`BUILD_TIME`** so `GET /healthz` reports `build: { commit, builtAt }` instead of `"unknown"`.
- **Vercel (`apps/web`)**:
  - Confirm **Environment Variables** include `VITE_SITE_URL` (`https://<your-vercel-domain>`), alongside `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL`, `VITE_WS_URL`, and `VITE_USE_MOCK=false`.
  - No extra env var is strictly required for the footer commit: `vite.config.ts` automatically embeds Vercel's system `VERCEL_GIT_COMMIT_SHA` (or `VITE_GIT_COMMIT` if manually overridden).

### 5.4 Remaining Claims Still NOT Proven Against Live Infrastructure
- Live deployed behavior against **production Northflank, Vercel, EMQX Cloud, and Supabase** (no deploy or push performed; local & clean-clone suites run against mocked Supabase, fake WebSocket, and embedded Aedes broker).
- Historical orphaned `device_offline` alert rows already present in production Postgres prior to deploying `2e4353e` (must be inspected/cleaned via the SQL in `docs/TROUBLESHOOTING.md` §2).
- Physical ESP32 hardware issues (Items 4 & 5: relay-OFF reset/silence, ~46 s hardware gaps, inverted relay wiring).
