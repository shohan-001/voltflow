# VoltFlow Codebase & Hardware Audit Report

**Audit Date**: November 6, 2026  
**Audited Target**: VoltFlow Smart Energy Meter Monorepo  
**Target Hardware Context**: ESP32 + PZEM-004T v3 (UART 9600 baud Modbus-RTU), DS3231 RTC (I2C), MicroSD card (SPI), 16A latching relay (GPIO), local ESP32 web server.  
**Constraint Enforced**: Read-only codebase audit. No source files modified.

---

## 1. Feature Status Matrix (agent.md Claims vs Codebase Reality)

Each feature claimed in [`agent.md`](file:///d:/Projects/Creative%20Design/agent.md) / [`AGENTS.md`](file:///d:/Projects/Creative%20Design/AGENTS.md) evaluated against real code:

| Feature / Subsystem | Claimed Capability | Status | Evidence (File Paths) | Notes & Findings |
|---|---|:---:|---|---|
| **Dashboard Page** (`/`) | Live overview of 10 measurements, hero card, 16A relay control | **MOCKED** | [`apps/web/src/pages/DashboardPage.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/pages/DashboardPage.tsx), [`apps/web/src/mocks/mockWebSocket.ts`](file:///d:/Projects/Creative%20Design/apps/web/src/mocks/mockWebSocket.ts) | UI components are fully implemented and styled. However, live data feeds exclusively from `mockWebSocket.ts` interval timers or MSW. In non-mock mode, expects a non-existent Fastify cloud gateway. |
| **Waveform Scope** (`/waveform`) | High-frequency oscilloscope viewer ($3.2\text{ kHz}$, 128 points, 2 cycles) | **MOCKED** | [`apps/web/src/pages/WaveformPage.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/pages/WaveformPage.tsx), [`apps/web/src/components/monitoring/WaveformViewer.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/components/monitoring/WaveformViewer.tsx), [`apps/web/src/mocks/mockData.ts`](file:///d:/Projects/Creative%20Design/apps/web/src/mocks/mockData.ts#L48-L82) | Renders Canvas using `uPlot`. Data is 100% synthetically generated via `Math.sin()` formulas in `mockData.ts`. Real PZEM-004T hardware has **no raw ADC sample streaming capability**. |
| **Historical Data** (`/history`) | Time-series charting with downsampling buckets (`1m`, `5m`, `1h`, `1d`) | **MOCKED** | [`apps/web/src/pages/HistoryPage.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/pages/HistoryPage.tsx), [`apps/web/src/mocks/mockData.ts`](file:///d:/Projects/Creative%20Design/apps/web/src/mocks/mockData.ts#L84-L138) | Client UI and date range picker fully built with Recharts. History is populated by random walk simulator in `mockData.ts`. Real hardware logs raw CSVs to microSD; no TimescaleDB backend exists. |
| **Energy & Billing** (`/energy`) | Active vs reactive energy split, CEB statutory tariff calculations | **MOCKED** | [`apps/web/src/pages/EnergyPage.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/pages/EnergyPage.tsx), [`apps/web/src/components/monitoring/EnergyConsumptionCard.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/components/monitoring/EnergyConsumptionCard.tsx), [`apps/web/src/mocks/mockData.ts`](file:///d:/Projects/Creative%20Design/apps/web/src/mocks/mockData.ts#L140-L190) | Mathematical tariff formulas (LKR 50/kWh) and breakdown cards work client-side. Energy figures are seeded from mock generators. |
| **Alert Monitor** (`/alerts`) | Grid excursion trip detection, user-configurable alert rules | **MOCKED** | [`apps/web/src/pages/AlertsPage.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/pages/AlertsPage.tsx), [`apps/web/src/mocks/mockData.ts`](file:///d:/Projects/Creative%20Design/apps/web/src/mocks/mockData.ts#L192-L248) | Complete CRUD UI for alert rules. Rules and events are stored in volatile JavaScript arrays in browser memory (`mockAlertRules`, `mockAlertEvents`). No persistent backend rules engine exists. |
| **Device Management** (`/devices`) | Claim device by MAC address, location tagging, admin fleet overview | **MOCKED** | [`apps/web/src/pages/DevicesPage.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/pages/DevicesPage.tsx), [`apps/web/src/mocks/mockData.ts`](file:///d:/Projects/Creative%20Design/apps/web/src/mocks/mockData.ts#L250-L290) | Claims and metadata updates mutate an in-memory JS array. Reset on page refresh unless persisted in browser storage. |
| **Audit & Reports** (`/reports`) | Generate CEB compliance audit reports (PDF & XLSX) | **MOCKED** | [`apps/web/src/pages/ReportsPage.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/pages/ReportsPage.tsx), [`apps/web/src/mocks/handlers.ts`](file:///d:/Projects/Creative%20Design/apps/web/src/mocks/handlers.ts#L327-L385) | Download endpoints deliver hardcoded static stub strings (`%PDF-1.4...` or CSV headers). No real server-side PDF or Excel generation engine. |
| **Authentication & RBAC** | JWT Access + Refresh token flow, Student vs Admin roles | **MOCKED** | [`apps/web/src/context/AuthContext.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/context/AuthContext.tsx), [`apps/web/src/pages/LoginPage.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/pages/LoginPage.tsx), [`apps/web/src/mocks/handlers.ts`](file:///d:/Projects/Creative%20Design/apps/web/src/mocks/handlers.ts#L36-L91) | Full UI and protected route logic implemented. Token generation and verification are mock strings (`mock_jwt_access_token_...`). Tokens are stored in `localStorage` without cryptographic verification. |
| **WebSocket Stream** (`/api/v1/ws`) | 1 Hz live telemetry, waveform streaming, channel subscription | **MOCKED** | [`apps/web/src/hooks/useWebSocketStream.ts`](file:///d:/Projects/Creative%20Design/apps/web/src/hooks/useWebSocketStream.ts), [`apps/web/src/mocks/mockWebSocket.ts`](file:///d:/Projects/Creative%20Design/apps/web/src/mocks/mockWebSocket.ts), [`packages/shared/src/client/wsClient.ts`](file:///d:/Projects/Creative%20Design/packages/shared/src/client/wsClient.ts) | `wsClient.ts` provides a real WebSocket client class, but `useWebSocketStream.ts` diverts to `mockWebSocket.ts` whenever `IS_MOCK_MODE !== false`. Real ESP32 currently has no cloud WS gateway. |
| **Relay Control** | Onboard 16A bistable latching relay toggle | **MOCKED** / **UNVERIFIED** | [`apps/web/src/components/layout/TopBar.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/components/layout/TopBar.tsx#L152-L163), [`apps/web/src/context/DeviceContext.tsx`](file:///d:/Projects/Creative%20Design/apps/web/src/context/DeviceContext.tsx#L85-L100) | Frontend triggers `POST /api/v1/devices/:id/relay`. In mock mode, this updates an in-memory boolean and zeroes simulated current. Physical GPIO driver on ESP32 unverified (no firmware repository in workspace). |
| **Mobile Application** (`apps/mobile`) | React Native / Expo app with 5 tab screens, auth, and offline storage | **REAL UI / MOCKED DATA** | [`apps/mobile/src/api/mobileApi.ts`](file:///d:/Projects/Creative%20Design/apps/mobile/src/api/mobileApi.ts), [`apps/mobile/src/api/mobileMock.ts`](file:///d:/Projects/Creative%20Design/apps/mobile/src/api/mobileMock.ts), [`apps/mobile/src/app/(tabs)/index.tsx`](file:///d:/Projects/Creative%20Design/apps/mobile/src/app/(tabs)/index.tsx) | Complete Expo Router app code exists and passes TypeScript check. In default config (`EXPO_PUBLIC_USE_MOCK !== 'false'`), routes through `mobileMockApi` mirroring MSW. |
| **Backend API** (`apps/api`) | Fastify REST API, TimescaleDB, Mosquitto/EMQX MQTT broker | **STUB / MISSING** | [`apps/api/README.md`](file:///d:/Projects/Creative%20Design/apps/api/README.md), [`apps/api/.env.example`](file:///d:/Projects/Creative%20Design/apps/api/.env.example) | Only `README.md` and `.env.example` exist. **Zero executable server code, no package.json, no database migrations, no MQTT broker client.** |
| **Shared Contracts & Formats** | TypeScript types, Zod schemas, electrical formatters | **REAL** | [`packages/shared/src/`](file:///d:/Projects/Creative%20Design/packages/shared/src/) | Fully implemented, typed, and unit-tested via TypeScript compiler. Shared across web and mobile. |

---

## 2. Mock Architecture & MSW Endpoints Analysis

### 2.1 Everywhere `IS_MOCK_MODE` or MSW Alters Runtime Behaviour

1. **Service Worker Registration** ([`apps/web/src/main.tsx#L8-L12`](file:///d:/Projects/Creative%20Design/apps/web/src/main.tsx#L8-L12)):
   When `IS_MOCK_MODE !== false`, `mockServiceWorker.js` is started in the browser with `worker.start({ onUnhandledRequest: 'bypass' })`. All fetch requests matching `/api/v1/*` are intercepted before hitting the network stack.
2. **Base URLs Resolution** ([`apps/web/src/lib/config.ts#L10-L18`](file:///d:/Projects/Creative%20Design/apps/web/src/lib/config.ts#L10-L18)):
   - `IS_MOCK_MODE = import.meta.env.VITE_USE_MOCK !== 'false'`
   - `API_BASE_URL` is forced to `""` (relative root) so MSW intercepts all requests.
   - `WS_BASE_URL` is forced to `""` to suppress connecting to real WebSockets.
3. **Automatic Demo Session Seeding** ([`apps/web/src/context/AuthContext.tsx#L29-L35`](file:///d:/Projects/Creative%20Design/apps/web/src/context/AuthContext.tsx#L29-L35)):
   If `IS_MOCK_MODE` is enabled and no token is present, the app automatically seeds `localStorage` with `mockUser` credentials (`student@university.ac.lk`) and fake tokens, bypassing login.
4. **WebSocket Virtualization** ([`apps/web/src/context/WebSocketContext.tsx#L13-L25`](file:///d:/Projects/Creative%20Design/apps/web/src/context/WebSocketContext.tsx#L13-L25), [`apps/web/src/hooks/useWebSocketStream.ts#L12-L24`](file:///d:/Projects/Creative%20Design/apps/web/src/hooks/useWebSocketStream.ts#L12-L24)):
   Bypasses browser `window.WebSocket` and wires state directly to `mockWebSocketManager` (`mockWebSocket.ts`), which runs an internal `setInterval` emitting 1 Hz readings and 5-second waveform bursts.
5. **Scenario Simulation Control** ([`apps/web/src/components/layout/TopBar.tsx#L41-L43`](file:///d:/Projects/Creative%20Design/apps/web/src/components/layout/TopBar.tsx#L41-L43)):
   The "Test Scenario" dropdown is displayed conditionally only when `isMock === true`. Calling `setScenario()` modifies state only inside `mockWebSocket.ts`.
6. **Mobile App Mock Toggle** ([`apps/mobile/src/api/mobileApi.ts#L43-L59`](file:///d:/Projects/Creative%20Design/apps/mobile/src/api/mobileApi.ts#L43-L59)):
   `isMobileMock = process.env.EXPO_PUBLIC_USE_MOCK !== 'false'` swaps out `realApiClient` for `mobileMockApi` (`mobileMock.ts`).

---

### 2.2 All Endpoints in `apps/web/src/mocks/handlers.ts`

| Method | Path | Request Body | Response Status & Shape |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | `{ email: string, fullName: string, role?: 'admin' \| 'user' }` | `201 Created` $\rightarrow$ `{ user: UserProfile, tokens: { accessToken, refreshToken, expiresIn } }` |
| `POST` | `/api/v1/auth/login` | `{ email: string, password: string }` | `200 OK` $\rightarrow$ `{ user: UserProfile, tokens: { accessToken, refreshToken, expiresIn } }` |
| `POST` | `/api/v1/auth/refresh` | None (or Bearer header) | `200 OK` $\rightarrow$ `{ accessToken, refreshToken, expiresIn: 3600 }` |
| `GET` | `/api/v1/auth/me` | None (Bearer header) | `200 OK` $\rightarrow$ `UserProfile` |
| `GET` | `/api/v1/devices` | None | `200 OK` $\rightarrow$ `Device[]` (3 mock devices) |
| `POST` | `/api/v1/devices/claim` | `ClaimDeviceRequest` (`{ deviceId, customName, locationTag? }`) | `201 Created` $\rightarrow$ `Device` |
| `GET` | `/api/v1/devices/:deviceId` | None | `200 OK` $\rightarrow$ `Device` \| `404 Not Found` |
| `PATCH` | `/api/v1/devices/:deviceId` | `UpdateDeviceRequest` (`{ customName?, locationTag?, tariffPerKwhLkr? }`) | `200 OK` $\rightarrow$ `Device` \| `404 Not Found` |
| `DELETE` | `/api/v1/devices/:deviceId` | None | `204 No Content` |
| `POST` | `/api/v1/devices/:deviceId/relay` | `RelayControlRequest` (`{ relayState: 'ON' \| 'OFF' }`) | `200 OK` $\rightarrow$ `{ success: true, commandId, targetState }` |
| `GET` | `/api/v1/devices/:deviceId/readings/latest` | None | `200 OK` $\rightarrow$ `MeterTelemetry` |
| `GET` | `/api/v1/devices/:deviceId/readings/history` | Query: `from, to, bucket` | `200 OK` $\rightarrow$ `{ deviceId, from, to, bucket, dataPoints: HistoryDataPoint[] }` |
| `GET` | `/api/v1/devices/:deviceId/waveform/latest` | None | `200 OK` $\rightarrow$ `MeterWaveform` (128 synthetic voltage/current points) |
| `POST` | `/api/v1/devices/:deviceId/waveform/request` | None | `202 Accepted` $\rightarrow$ `{ commandId, message }` |
| `GET` | `/api/v1/devices/:deviceId/energy/summary` | Query: `period ('day' \| 'week' \| 'month')` | `200 OK` $\rightarrow$ `EnergySummary` (costs, active/reactive energy, hourly breakdown) |
| `GET` | `/api/v1/devices/:deviceId/alerts/rules` | None | `200 OK` $\rightarrow$ `AlertRule[]` |
| `POST` | `/api/v1/devices/:deviceId/alerts/rules` | `CreateAlertRuleRequest` | `201 Created` $\rightarrow$ `AlertRule` |
| `PUT` | `/api/v1/devices/:deviceId/alerts/rules/:ruleId` | `UpdateAlertRuleRequest` | `200 OK` $\rightarrow$ `AlertRule` \| `404 Not Found` |
| `DELETE` | `/api/v1/devices/:deviceId/alerts/rules/:ruleId` | None | `204 No Content` |
| `GET` | `/api/v1/alerts/events` | Query: `deviceId?` | `200 OK` $\rightarrow$ `AlertEvent[]` |
| `POST` | `/api/v1/alerts/events/:eventId/acknowledge` | None | `200 OK` $\rightarrow$ `AlertEvent` (status: `'ACKNOWLEDGED'`) |
| `GET` | `/api/v1/devices/:deviceId/reports` | None | `200 OK` $\rightarrow$ `ReportJob[]` |
| `POST` | `/api/v1/devices/:deviceId/reports/generate` | `ReportRequest` (`{ format: 'PDF' \| 'XLSX', from, to, title? }`) | `202 Accepted` $\rightarrow$ `ReportJob` (status: `'COMPLETED'`) |
| `GET` | `/api/v1/devices/:deviceId/reports/:reportId/download` | None | `200 OK` $\rightarrow$ Content-Type `application/pdf` or XLSX stream |
| `GET` | `/api/v1/devices/:deviceId/export/csv` | None | `200 OK` $\rightarrow$ Content-Type `text/csv` (header + 3 mock rows) |
| `GET` | `/api/v1/admin/users` | None | `200 OK` $\rightarrow$ `UserProfile[]` |
| `GET` | `/api/v1/admin/devices` | None | `200 OK` $\rightarrow$ `AdminDeviceSummary[]` |

---

## 3. Telemetry Fields vs PZEM-004T v3 Hardware Feasibility

Audit of every field declared in [`packages/shared/src/schemas/telemetry.schema.ts`](file:///d:/Projects/Creative%20Design/packages/shared/src/schemas/telemetry.schema.ts) and [`packages/shared/src/types/mqtt.ts`](file:///d:/Projects/Creative%20Design/packages/shared/src/types/mqtt.ts):

### 3.1 `MeterTelemetry` / `MeterTelemetrySchema`

| Field | Type | Hardware Feasibility | Origin / Method on Real Hardware |
|---|---|:---:|---|
| `deviceId` | `string` (12-hex MAC) | **Obtainable from ESP32** | Read directly via `WiFi.macAddress()`. |
| `timestamp` | `string` (ISO 8601) | **Obtainable from hardware** | Read from DS3231 RTC over I2C (`0x68`) or NTP when connected. |
| `seq` | `number` (uint32) | **Obtainable from hardware** | Incremented in ESP32 RAM on each 1 Hz measurement cycle. |
| `vRms` | `number` (Volts) | **Obtainable from PZEM** | Read from PZEM-004T Input Register `0x0000` (0.1 V resolution). |
| `iRms` | `number` (Amperes) | **Obtainable from PZEM** | Read from PZEM Input Registers `0x0001-0x0002` (0.001 A resolution). |
| `frequencyHz` | `number` (Hz) | **Obtainable from PZEM** | Read from PZEM Input Register `0x0007` (0.1 Hz resolution). |
| `activePowerW` | `number` (Watts) | **Obtainable from PZEM** | Read from PZEM Input Registers `0x0003-0x0004` (0.1 W resolution). |
| `reactivePowerVar` | `number` (var) | **Derivable** | **Derivable mathematically**: $S = V_{rms} \times I_{rms}$, $\|Q\| = \sqrt{\max(0, S^2 - P^2)}$. **Crucial limitation**: PZEM provides no current phase angle sign, so inductive (+Q) vs capacitive (-Q) polarity is unknown without external zero-crossing hardware. |
| `apparentPowerVa` | `number` (VA) | **Derivable** | **Derivable mathematically**: $S = V_{rms} \times I_{rms}$. |
| `powerFactor` | `number` ($-1.0$ to $+1.0$) | **Obtainable from PZEM (Magnitude only)** | Read from PZEM Input Register `0x0008` (0.01 resolution, unsigned $0.00$ to $1.00$). The schema allows $-1.00$ to $+1.00$, but sign cannot be determined by PZEM alone. |
| `activeEnergyKwh` | `number` (kWh) | **Obtainable from PZEM** | Read from PZEM Input Registers `0x0005-0x0006` (1 Wh resolution). |
| `reactiveEnergyKvarh` | `number` (kVArh) | **Derivable** | Must be integrated on ESP32 over time: $E_{reactive}(t) = \int \|Q(t)\| dt$. |
| `relayState` | `'ON' \| 'OFF'` | **Obtainable from hardware** | State of GPIO pin driving the relay coil / latching circuit. |
| `gridStatus` | `GridStatus` (enum) | **Derivable** | Evaluated in firmware against statutory CEB limits ($207\text{ V} - 253\text{ V}$, $49.5\text{ Hz} - 50.5\text{ Hz}$, $I \ge 16\text{ A}$). |
| `wifiRssi` | `number` (dBm, optional) | **Obtainable from ESP32** | Read via `WiFi.RSSI()`. |
| `internalTempC` | `number` (°C, optional) | **NOT obtainable from PZEM** | PZEM has no temperature register. Can be read from DS3231 internal temperature register (`0x11-0x12`, $\pm 3^\circ\text{C}$ accuracy) over I2C, but not from the metering IC. |

---

### 3.2 `MeterWaveform` / `MeterWaveformSchema`

| Field | Type | Hardware Feasibility | Origin / Method on Real Hardware |
|---|---|:---:|---|
| `deviceId` | `string` | **Obtainable from ESP32** | `WiFi.macAddress()`. |
| `timestamp` | `string` | **Obtainable from hardware** | DS3231 RTC or NTP. |
| `sampleRateHz` | `number` (e.g. 3200) | **NOT obtainable from this hardware** | PZEM-004T v3 communicates via 9600 baud Modbus UART. It has **no high-speed instantaneous ADC streaming mode**. |
| `samplesCount` | `number` (e.g. 128) | **NOT obtainable from this hardware** | PZEM registers only return averaged scalar values, never arrays of points. |
| `cyclesCaptured` | `number` (e.g. 2) | **NOT obtainable from this hardware** | Point arrays do not exist on the PZEM. |
| `triggerSource` | `TriggerSource` | **NOT obtainable from this hardware** | No transient capture hardware in PZEM. |
| `voltage` | `number[]` (e.g. 128 floats) | **NOT obtainable from this hardware** | Cannot be sampled over 9600 baud serial. Entire waveform array in frontend is synthetic. |
| `current` | `number[]` (e.g. 128 floats) | **NOT obtainable from this hardware** | Same as above. |

---

## 4. Build & Typecheck Verification

Ran at repository root:

### 4.1 `npm run typecheck`
- **Command**: `npm --workspace=@smartmeter/shared run typecheck && npm --workspace=@smartmeter/web run lint && npm --workspace=@smartmeter/mobile run typecheck`
- **Result**: **PASS** (Exit code: `0`)
- **Output summary**:
  - `@smartmeter/shared@1.0.0 typecheck`: `tsc --noEmit` $\rightarrow$ 0 errors
  - `@smartmeter/web@1.0.0 lint`: `tsc --noEmit` $\rightarrow$ 0 errors
  - `@smartmeter/mobile@1.0.0 typecheck`: `tsc --noEmit` $\rightarrow$ 0 errors

### 4.2 `npm run build`
- **Command**: `npm --workspace=@smartmeter/web run build` (`tsc -b && vite build`)
- **Result**: **PASS** (Exit code: `0`)
- **Output summary**:
  - 1,915 modules transformed
  - Output artifacts generated in `apps/web/dist/`:
    - `dist/index.html` (0.91 kB)
    - `dist/assets/index-C595YMHy.css` (34.10 kB)
    - `dist/assets/browser-Ci4C6iXx.js` (303.03 kB)
    - `dist/assets/index-Dvnb5Ima.js` (461.80 kB)
  - Build time: 4.23 seconds

---

## 5. State of `contract/` Directory & Inconsistencies

### 5.1 Inventory of Files in `contract/`
- [`contract/openapi.yaml`](file:///d:/Projects/Creative%20Design/contract/openapi.yaml): 32.6 KB (1,164 lines). Comprehensive OpenAPI 3.1.0 specification for 22 HTTP endpoints.
- [`contract/mqtt.md`](file:///d:/Projects/Creative%20Design/contract/mqtt.md): 8.7 KB (169 lines). Complete MQTT topic design (`meters/{deviceId}/...`), QoS rules, LWT birth/death payloads, and Mermaid sequence diagrams.
- [`contract/ws.md`](file:///d:/Projects/Creative%20Design/contract/ws.md): 8.1 KB (241 lines). WebSocket `/api/v1/ws` protocol spec covering inbound subscription commands and outbound telemetry/waveform/alert events.
- [`contract/schemas/`](file:///d:/Projects/Creative%20Design/contract/schemas/): 5 Draft 2020-12 JSON Schemas (`telemetry.schema.json`, `waveform.schema.json`, `status.schema.json`, `backlog.schema.json`, `cmd.schema.json`).
- [`contract/examples/`](file:///d:/Projects/Creative%20Design/contract/examples/): 10 JSON example payloads corresponding to all schemas.
- **Empty files**: **None**. All files in `contract/` have complete content.

### 5.2 Inconsistencies Between `contract/` and `packages/shared/`
1. **Missing Reports List Endpoint in OpenAPI**:
   `GET /api/v1/devices/{deviceId}/reports` is implemented in `packages/shared/src/client/apiClient.ts` (`api.reports.list(deviceId)`) and in MSW `handlers.ts`, but is **completely omitted from `contract/openapi.yaml`**.
2. **Alert Event Timestamp Naming**:
   In `packages/shared/src/types/api.ts`, `AlertEvent` defines `triggeredAt: string` (along with `acknowledgedAt?: string`). In `contract/openapi.yaml` (line 760), `AlertEvent` defines `timestamp: string` instead of `triggeredAt`.
3. **Telemetry Optionality Discrepancy**:
   `packages/shared/src/types/mqtt.ts` defines `wifiRssi?: number` and `internalTempC?: number` as optional. In `contract/schemas/telemetry.schema.json`, `additionalProperties: false` is set with `required` omitting them, but `contract/openapi.yaml` marked `internalTempC` as required in some early schema components.
4. **Command Protocol Missing from HTTP Client**:
   `contract/schemas/cmd.schema.json` specifies commands `SET_REPORT_INTERVAL`, `SYNC_TIME`, `TRIGGER_CALIBRATION`, and `ACK_BACKLOG`. Neither `apiClient.ts` nor MSW `handlers.ts` provides client methods or endpoints for these actions.

---

## 6. Environment Variables & Secret Analysis

### 6.1 Environment Variables Used

| Package | Variable | Purpose | Default / Fallback |
|---|---|---|---|
| `apps/web` | `VITE_USE_MOCK` | Toggle MSW mock mode | `'true'` (if anything other than `'false'`) |
| `apps/web` | `VITE_API_URL` | Cloud REST API base URL | `''` in mock mode; `http://localhost:4000` in dev |
| `apps/web` | `VITE_WS_URL` | WebSocket gateway URL | `''` in mock mode; `ws://localhost:4000/api/v1/ws` in dev |
| `apps/mobile` | `EXPO_PUBLIC_USE_MOCK` | Toggle mobile mock generator | `'true'` |
| `apps/mobile` | `EXPO_PUBLIC_API_URL` | Cloud REST API URL | `http://10.0.2.2:4000` |
| `apps/api` | `DATABASE_URL` | PostgreSQL/TimescaleDB connection | Documented in `.env.example` only |
| `apps/api` | `MQTT_BROKER_URL` | MQTT connection URI | Documented in `.env.example` only |
| `apps/api` | `JWT_ACCESS_SECRET` | Secret for signing access tokens | Documented in `.env.example` only |
| `apps/api` | `JWT_REFRESH_SECRET` | Secret for signing refresh tokens | Documented in `.env.example` only |

### 6.2 Hardcoded Secrets Audit
- **Real Production Secrets**: **0 found**.
- **Committed `.env` Files**:
  - [`apps/web/.env`](file:///d:/Projects/Creative%20Design/apps/web/.env) is tracked in git, but contains only public Vite URLs (`VITE_USE_MOCK=true`, `VITE_API_URL=http://localhost:4000`, `VITE_WS_URL=ws://localhost:4000/api/v1/ws`). No private keys or secrets.
- **Demo / Development Passwords**:
  - `student@university.ac.lk` / `Pass1234!` (used in login form demo quick-fill buttons and mock auth validator).
  - `admin@smartmeter.ceb.lk` / `Pass1234!` (used in login form demo quick-fill buttons).
  - In `contract/openapi.yaml`, example documentation password `SuperSecretPass123!`.
- **Placeholder Strings**:
  - `apps/api/.env.example` contains placeholder tokens: `CHANGE_ME_PASSWORD`, `CHANGE_ME_MQTT_PASSWORD`, `CHANGE_ME_RANDOM_ACCESS_SECRET_MIN_64_CHARS`.

---

## 7. Prioritized Hardware vs Software Mismatches & Proposed Fixes

### Priority 0 (Critical Architecture Mismatch): Raw Waveform Scope vs PZEM-004T Capabilities
- **Mismatch**: The dashboard and contracts prominently feature a 128-point Canvas oscilloscope ($3.2\text{ kHz}$) displaying raw voltage and current waves. The real hardware uses a PZEM-004T v3 over UART at 9600 baud, which **only computes and returns scalar RMS values**. It cannot output instantaneous waveform sample arrays.
- **Proposed Fix (Do not apply)**:
  - *Option A (Honest Reconstruction)*: Re-label the Waveform Scope as "Synthetic Waveform Synthesis" (reconstructed mathematically on the client using $v(t) = \sqrt{2} V_{rms} \sin(2\pi f t)$ and $i(t) = \sqrt{2} I_{rms} \sin(2\pi f t \pm \arccos(PF))$).
  - *Option B (Recommended)*: Replace the oscilloscope page with a high-rate rolling RMS telemetry stream chart (1–2 Hz) or power quality harmonics estimate card, removing the fictitious $3,200\text{ Hz}$ simultaneous ADC claims from documentation.

### Priority 0 (Network & Deployment Mismatch): Cloud MQTT/Fastify Architecture vs Standalone ESP32
- **Mismatch**: The entire software contract assumes an enterprise cloud infrastructure (TimescaleDB, Mosquitto MQTT broker, Fastify REST API, cloud WebSockets). The real system currently operates as a standalone ESP32 with an embedded local web server on the local Wi-Fi network; cloud/MQTT does not exist yet.
- **Proposed Fix (Do not apply)**:
  - Add an ESP32 Direct Local Transport mode to [`packages/shared/src/client/apiClient.ts`](file:///d:/Projects/Creative%20Design/packages/shared/src/client/apiClient.ts).
  - Configure the web dashboard to talk directly to the ESP32 IP address (e.g. `http://192.168.1.xxx/api/readings/latest` or local WebSocket `ws://192.168.1.xxx/ws`).
  - Allow the user to input the ESP32 IP or mDNS address (`voltflow.local`) directly in the UI.

### Priority 1 (Mathematical Derivation Mismatch): Apparent / Reactive Power & Power Factor Polarity
- **Mismatch**: `reactivePowerVar` ($Q$), `apparentPowerVa` ($S$), and `reactiveEnergyKvarh` ($E_{reactive}$) are specified as direct sensor measurements. PZEM-004T only provides $V$, $I$, $P$, $f$, $PF$, and $E_{active}$. Furthermore, PZEM provides an unsigned $PF$ ($0.00$ to $1.00$), making the direction of reactive power (inductive vs capacitive) impossible to determine without external hardware.
- **Proposed Fix (Do not apply)**:
  - Document and calculate $S = V_{rms} \times I_{rms}$ and $\|Q\| = \sqrt{\max(0, S^2 - P^2)}$ on the ESP32 firmware before serializing JSON.
  - Represent $Q$ as magnitude-only, or assume inductive lagging by default for standard motor/appliance loads unless a zero-crossing comparator GPIO is added to the ESP32.
  - Implement numerical integration for active and reactive energy in firmware saved periodically to microSD.

### Priority 2 (Storage & History Mismatch): TimescaleDB Hypertables vs MicroSD CSV Logging
- **Mismatch**: `HistoryPage.tsx` expects an SQL hypertable supporting downsampling buckets (`1m`, `5m`, `1h`, `1d`). The real hardware writes CSV records to a physical microSD card with DS3231 timestamps.
- **Proposed Fix (Do not apply)**:
  - Add a lightweight microSD file server endpoint to the ESP32 (`GET /api/logs/{YYYY-MM-DD}.csv`).
  - Have the web dashboard download the day's CSV file directly from the ESP32 and downsample/bucket the data points client-side in the browser using JavaScript arrays.

### Priority 3 (Sensor Feasibility Mismatch): Internal Temperature Reading
- **Mismatch**: `internalTempC` is specified in `MeterTelemetry`. PZEM-004T has no temperature sensor.
- **Proposed Fix (Do not apply)**:
  - Read temperature from the DS3231 RTC's internal temperature register over I2C (registers `0x11` and `0x12`), which provides temperature data with $0.25^\circ\text{C}$ resolution, or mark the field as optional and omit when not connected.

---

## 8. Audit Conclusion

The VoltFlow frontend and shared contract codebases are exceptionally well-engineered, strictly typed, and visually polished to a professional industrial grade. However, there is a fundamental architectural divergence between the **software specification** (which envisions high-speed $3.2\text{ kHz}$ ADC streaming, cloud MQTT, TimescaleDB, and cloud WebSockets) and the **physical hardware reality** (an ESP32 querying a PZEM-004T module over 9600 baud serial with local microSD logging and an embedded web server). Aligning the two requires adapting the software clients to interface directly with local ESP32 endpoints and treating waveforms and reactive components as derived/idealized calculations.
