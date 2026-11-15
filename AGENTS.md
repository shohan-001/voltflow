# VoltFlow: Smart Energy Meter for Wall Outlets — AI Agent Guide (`agent.md`)

This document is the authoritative, compact context for any AI agent working on the **VoltFlow** codebase.

---

## 1. Project Overview & Hardware Reality

**VoltFlow** is an IoT smart energy meter for wall outlets (university group project G04), engineered for the **Sri Lanka National Grid (CEB / LECO)**.

### Hardware Reality
- **Microcontroller**: ESP32 / ESP32-C3. Bench board ID: `e83dc1941aa4` (MAC address as 12 lowercase hex characters).
- **Metering Frontend**: **PZEM-004T v3** dedicated energy monitor communicating via UART.
- **Relay**: Plain relay module switched via transistor (to be confirmed by hardware owner). **Safe state after boot is strictly OFF**. Auto relay-trip on overload is decided by firmware, not cloud.
- **NO Waveform Capture**: PZEM-004T does not sample or stream raw waveform point arrays. Waveform routes, viewers, and 3.2 kHz sampling claims are removed.

### The 9 Core Electrical Measurements
| # | Parameter Name | Symbol | Unit | Precision | Range |
|---|---|:---:|:---:|:---:|---|
| **1** | **RMS Voltage** | $V_{rms}$ | $\text{V}$ | 2 (`0.01 V`) | $0.00$ to $320.00\text{ V}$ |
| **2** | **RMS Current** | $I_{rms}$ | $\text{A}$ | 3 (`0.001 A`) | $0.000$ to $20.000\text{ A}$ |
| **3** | **Grid Frequency** | $f$ | $\text{Hz}$ | 2 (`0.01 Hz`) | $45.00$ to $65.00\text{ Hz}$ |
| **4** | **Active Power** | $P$ | $\text{W}$ | 2 (`0.01 W`) | $0.00$ to $4000.00\text{ W}$ |
| **5** | **Reactive Power** | $\|Q\|$ | $\text{var}$ | 2 (`0.01 var`) | $0.00$ to $4000.00\text{ var}$ (magnitude only) |
| **6** | **Apparent Power** | $S$ | $\text{VA}$ | 2 (`0.01 VA`) | $0.00$ to $5500.00\text{ VA}$ |
| **7** | **Power Factor** | $PF$ | — | 3 (`0.001`) | $0.000$ to $1.000$ (unsigned) |
| **8** | **Active Energy** | $E_{active}$ | $\text{kWh}$ | 4 (`0.0001 kWh`) | $0.0000$ to $999999.9999\text{ kWh}$ |
| **9** | **Reactive Energy** | $E_{reactive}$ | $\text{kVArh}$ | 4 (`0.0001 kVArh`) | $0.0000$ to $999999.9999\text{ kVArh}$ |

### Grid Safety & Statutory Limits
- **Grid Environment**: Single phase, 230 V AC, 50 Hz ($T = 20\text{ ms}$).
- **Statutory Limits**: Nominal 230 V $\pm 6\%$ ($216.2\text{ V}$ to $243.8\text{ V}$); Nominal Frequency $50.00\text{ Hz} \pm 1\%$ ($49.50\text{ Hz}$ to $50.50\text{ Hz}$).
- **Safety Excursion Bounds**: Sags $< 207\text{ V}$, Surges $> 253\text{ V}$ ($\pm 10\%$).
- **Outlet Capacity**: Continuous load up to $4,000\text{ W}$ / $16\text{ A}$ (warning: $\ge 3,600\text{ W}$, trip: $\ge 4,000\text{ W}$).

---

## 2. System Architecture

```mermaid
flowchart TD
    ESP["ESP32 Meter (e83dc1941aa4)<br/>PZEM-004T v3 + Relay"]
    EMQX["EMQX Cloud Serverless<br/>(TLS 8883, Topic ACLs)"]
    API["Fastify API (Single Replica)<br/>apps/api on Northflank"]
    SB[("Supabase (PostgreSQL + RLS)<br/>Auth + RPCs + Ingest Storage")]
    WEB["React Dashboard<br/>apps/web on Vercel"]

    ESP -- "MQTTS: meters/<id>/telemetry (1-2s)<br/>meters/<id>/status (LWT)<br/>meters/<id>/relay/state" --> EMQX
    EMQX -- "MQTTS: meters/<id>/cmd/relay (QoS 1)" --> ESP

    EMQX <-->|"MQTT Client (voltflow-backend)<br/>Ingest (5s flush) & Relay downlink"| API
    API -->|"Service Client: readings_raw, readings_1m<br/>relay_commands, device_secrets"| SB
    
    WEB -->|"Supabase Client: Login, Session,<br/>RPC get_history"| SB
    WEB <-->|"HTTPS: /api/v1/devices, /relay, /members<br/>WSS: /api/v1/ws (Live 1Hz feed)"| API
```

- **ESP32 to EMQX**: Dedicated broker user `meter-<id>` over TLS port 8883 with strict topic ACLs (deny rules last).
- **Fastify API**: Ingests telemetry, buffers to 5 s flush into `readings_raw`, performs 1m rollup, handles relay confirmation (4 s timeout), manages claim-code signups, and broadcasts 1 Hz live telemetry over authenticated WebSocket `/api/v1/ws`.
- **Supabase**: Auth handles user sessions; Postgres RLS protects tables; RPC functions (`join_device`, `approve_member`, `reject_member`, `remove_member`, `set_max_members`, `get_history`, `rollup_and_purge_readings`) manage membership and analytics.
- **Web App**: Direct Supabase client for authentication and history queries; REST API for device/member/relay operations; WebSocket client for live feeds.
- **Hosting Plan**: API on Northflank (single replica, in-memory state); Web on Vercel (SPA with rewrites); Mobile app frozen.

---

## 3. Real Repository Layout

```text
├── apps/
│   ├── api/                     # Fastify backend (MQTT ingest, rollup, relay, WS gateway, claim-code auth)
│   │   ├── src/                 # app, routes (auth, devices, admin, health), ingest, mqtt, ws, rollup
│   │   ├── scripts/             # register-device.ts, smoke-live.ts, smoke-remote.ts, sim-live.ts, smoke.ts, simulator.ts
│   │   └── tests/               # 14 test suites, 192 tests (vitest + aedes mock broker)
│   ├── web/                     # React 18 + Vite + Tailwind CSS Dashboard
│   │   ├── src/                 # components (monitoring, devices, layout), pages, context, hooks, lib
│   │   └── src/test/            # 8 test suites, 47 tests (vitest + testing-library)
│   └── mobile/                  # React Native + Expo (FROZEN / Out of scope)
├── packages/
│   └── shared/                  # Zod schemas, TypeScript types, electrical formatting helpers
├── contract/                    # OpenAPI 3.1 (openapi.yaml), WebSocket spec (ws.md), MQTT spec (mqtt.md)
├── supabase/
│   └── migrations/              # SQL schema, RLS policies, security hardening, RPC functions
├── docs/                        # Specifications, deployment guides, audit reports, UI backlog
└── firmware/                    # ESP32 C++ firmware, flash/monitor scripts, toolchain setup
```

---

## 4. Sources of Truth

Priority order:
1. `contract/openapi.yaml`, `contract/ws.md`, `contract/mqtt.md`
2. `packages/shared/src/types/` and `packages/shared/src/schemas/`
3. `apps/api/src/` and `supabase/migrations/`

*Rule: If any document, mock, comment, or prompt disagrees with these contracts and code, it is wrong.*

---

## 5. Real Commands

### Root Workspace Commands
```bash
npm run dev                  # Start web dashboard (vite)
npm run dev:api              # Start API server in watch mode (tsx watch src/index.ts)
npm run test:api             # Run API vitest test suite
npm run smoke:api            # Run API mock smoke suite
npm run smoke:live           # Run LIVE end-to-end smoke test against real Supabase + real EMQX
npm run smoke:remote         # Run remote end-to-end smoke test against deployed Northflank stack
npm run register-device --   # Provision device / rotate claim code (CLI only, run in your terminal)
npm run sim:api              # Run local simulated meter against in-process broker
npm run sim:live --          # Run live meter simulator against real EMQX broker
npm run build                # Build web frontend for production (tsc -b && vite build)
npm run typecheck            # Check TypeScript types across shared, api, and web
```

### Web Workspace (`apps/web`)
```bash
npm --workspace=@smartmeter/web run test     # Run web unit tests (47 tests via Vitest)
npm --workspace=@smartmeter/web run build    # Production build
npm --workspace=@smartmeter/web run lint     # tsc --noEmit
```

### Firmware Tools (`firmware/tools/`)
```powershell
& "firmware/tools/read-device-id.ps1"     # Derive 12-hex device ID from ESP32 MAC address
& "firmware/tools/make-secrets.ps1"       # Generate local secrets.h for bench sketch
& "firmware/tools/flash-bench.ps1"        # Compile and flash firmware to connected ESP32
& "firmware/tools/monitor.ps1"            # Open serial monitor on ESP32 COM port
& "firmware/tools/setup-toolchain.ps1"    # Install Arduino CLI & ESP32 core
```

---

## 6. STANDING RULES

- **SECRETS**:
  - Never print, log, echo, or ask for keys, passwords, tokens, claim codes, MQTT credentials, Wi-Fi passwords, or the contents of `.env` / `secrets.h` / certificate files.
  - Never run `register-device` yourself (its output contains plaintext claim codes); output the exact command for the user to run in their own terminal.
  - The Supabase service role key exists only in `apps/api` environment variables (`SUPABASE_SERVICE_ROLE_KEY`). The web app uses only the publishable anon key (`VITE_SUPABASE_ANON_KEY`).
- **HONESTY**: Run real checks (`test:api`, web `test`, `typecheck`, `build`), report real command output, explicitly list what was NOT verified, and never claim live verification that was not performed.
- **TRUTH**: Contract and code are the truth; do not invent endpoints, database tables, error codes, frame names, or fields.
- **SECURITY**: Never weaken a security rule (RLS, ACLs, rate limits, CORS, auth checks) without asking first and explaining why.
- **SCOPE**: Edit only the folders named in the prompt task; no new dependencies without justification; keep existing tests passing; do not commit unless instructed.

---

## 7. Design System Rules

VoltFlow adheres to a dark **Professional Industrial SaaS** aesthetic:
- **Palette**:
  - Background: `#0B0E14` (`rgb(var(--color-bg))`)
  - Surface: `#141923` (`rgb(var(--color-surface))`)
  - Elevated Cards: `#1C2333` (`rgb(var(--color-surface-elevated))`)
  - Borders: `#263044` (`rgb(var(--color-border))`)
  - Primary Text: `#F1F5F9`, Muted Text: `#9CA3AF`
  - Single Dominant Accent: **Electric Orange `#FF6600`** (primary buttons, active states, focus rings)
  - Operational Signals: Neon Emerald `#00E676` (online/normal), Crimson Alert `#FF1744` (trip/error/offline lock), Amber `#FFB300` (caution/pending)
- **Tabular Numerals**: Every live metric, counter, timestamp, and table figure **must** include the `tabular-nums` CSS class to eliminate layout shift on 1 Hz telemetry ticks.
- **No Rainbow Cards**: Maintain clean card surfaces with border highlighting; do not use colored card background gradients.

---

## 8. Known Gaps

The following capabilities are planned or in progress:
- **Alerts Engine**: Backend detection of statutory excursions (sags, surges, overcurrent) with notification dispatch.
- **History & Energy Pages**: Frontend charts and aggregates for historical kWh consumption from `readings_1m`.
- **Admin Panel & Label Generation**: Fleet administration view and printable QR/claim-code label generator.
- **Email Notifications**: Transactional emails (Resend) for password reset, approval notices, and critical alert trips.
- **Mobile Application**: The React Native application in `apps/mobile` is frozen and out of scope for the demo.
*(Note: Owner Device Settings endpoint `PATCH /api/v1/devices/:id`, Northflank API deployment, and Vercel web readiness are completed and verified).*
