# VoltFlow: Smart Energy Meter for Wall Outlets — AI Agent Context & Architecture Guide (`agent.md`)

This document is the complete, self-contained reference for any AI agent working on the **VoltFlow** codebase. It outlines the domain specifications, technical architecture, monorepo layout, design system rules, data transport layers, and development workflows.

---

## 1. Project Overview & System Context

**VoltFlow** is an IoT-enabled smart energy meter designed for high-precision AC power monitoring at standard wall outlets. It specifically targets the **Sri Lanka National Grid (CEB / LECO)** standards.

### Electrical & Hardware Ratings
- **Grid Environment**: Single phase, 230 V AC, 50 Hz ($T = 20\text{ ms}$).
- **Statutory Limits**:
  - Nominal Voltage: $230\text{ V} \pm 6\%$ ($216.2\text{ V}$ to $243.8\text{ V}$).
  - Safety Envelope / Excursion Trips: Sags $< 207\text{ V}$, Surges $> 253\text{ V}$ ($\pm 10\%$).
  - Nominal Frequency: $50.00\text{ Hz} \pm 1\%$ ($49.50\text{ Hz}$ to $50.50\text{ Hz}$).
- **Outlet Capacity**:
  - Continuous Power Rating: Up to **$4,000\text{ W}$** (warning threshold: $\ge 3,600\text{ W}$, critical overload trip: $\ge 4,000\text{ W}$).
  - Continuous Current Rating: Up to **$16\text{ A}$** (standard $13\text{ A}$ BS 1363 / $15\text{ A}$ BS 546 socket installations).
  - Physical Relay: Onboard bistable latching relay ($16\text{ A}$ rated) for software/safety load cutoff.
- **Hardware Profile**:
  - Microcontroller: **ESP32** (Dual-core Xtensa 32-bit, Wi-Fi 802.11 b/g/n, hardware SPI, DS3231 RTC fallback, microSD buffer for offline telemetry).
  - Metering Frontend: High-speed simultaneous sampling ($f_s = 3,200\text{ Hz}$, $64\text{ samples/cycle}$).

---

## 2. The 10 Core Measurements (System Standard)

Every client (web, mobile, backend, firmware contracts) standardizes on these exact 10 parameters:

| # | Parameter Name | Symbol | Standard Unit | Decimal Precision | Formatting Helper | Valid Range |
|---|---|:---:|:---:|:---:|---|---|
| **1** | **RMS Voltage** | $V_{rms}$ | Volts ($\text{V}$) | 2 (`0.01 V`) | `formatVoltage()` | $0.00$ to $320.00\text{ V}$ |
| **2** | **RMS Current** | $I_{rms}$ | Amperes ($\text{A}$) | 3 (`0.001 A`) | `formatCurrent()` | $0.000$ to $20.000\text{ A}$ |
| **3** | **Waveform Samples** | $v[n], i[n]$ | $\text{V}, \text{A}$ | Float arrays | `prepareData()` | $\pm 450\text{ V}$, $\pm 30\text{ A}$ (128 points, 40 ms @ 3.2 kHz) |
| **4** | **Grid Frequency** | $f$ | Hertz ($\text{Hz}$) | 2 (`0.01 Hz`) | `formatFrequency()` | $45.00$ to $65.00\text{ Hz}$ |
| **5** | **Active Power** | $P$ | Watts ($\text{W}$) | 2 (`0.01 W`) | `formatActivePower()` | $-4000.00$ to $+4000.00\text{ W}$ |
| **6** | **Reactive Power** | $Q$ | Volt-Amperes Reactive ($\text{var}$) | 2 (`0.01 var`) | `formatReactivePower()` | $-4000.00$ to $+4000.00\text{ var}$ |
| **7** | **Apparent Power** | $S$ | Volt-Amperes ($\text{VA}$) | 2 (`0.01 VA`) | `formatApparentPower()` | $0.00$ to $5500.00\text{ VA}$ |
| **8** | **Power Factor** | $PF$ | Dimensionless | 3 (`0.001`) | `formatPowerFactor()` | $-1.000$ to $+1.000$ ($\cos\theta$) |
| **9** | **Active Energy** | $E_{active}$ | Kilowatt-hours ($\text{kWh}$) | 4 (`0.0001 kWh`) | `formatActiveEnergy()` | $0.0000$ to $999999.9999\text{ kWh}$ |
| **10** | **Reactive Energy** | $E_{reactive}$ | Kilovolt-Ampere Reactive hours ($\text{kVArh}$) | 4 (`0.0001 kVArh`) | `formatReactiveEnergy()` | $0.0000$ to $999999.9999\text{ kVArh}$ |

---

## 3. Monorepo Architecture & Directory Layout

The repository uses **npm workspaces** configured in root `package.json`:

```text
├── apps/
│   ├── web/                     # React 18 + Vite + Tailwind CSS Dashboard
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── ui/          # Primitives: MetricCard, GlowCard, OutletIcon, Button, StatusBadge
│   │   │   │   ├── monitoring/  # Widgets: PowerTriangle, EnergyConsumptionCard, GridEfficiencyCard, WaveformViewer (uPlot)
│   │   │   │   └── layout/      # AppShell, TopBar, Sidebar, DeviceSwitcher
│   │   │   ├── context/         # AuthContext, DeviceContext, WebSocketContext, ThemeContext
│   │   │   ├── hooks/           # useWebSocketStream (auto-reconnect, 1 Hz trends, stale warning)
│   │   │   ├── lib/             # api.ts (typed client), config.ts (IS_MOCK_MODE toggle)
│   │   │   ├── mocks/           # browser.ts, handlers.ts (MSW), mockWebSocket.ts (Physics generator)
│   │   │   └── pages/           # Dashboard, Waveform, History, Energy, Alerts, Devices, Reports, Login, Register
│   │   ├── public/              # mockServiceWorker.js (committed for production mock mode)
│   │   └── vercel.json          # SPA rewrite rules (/(.*) -> /index.html)
│   ├── mobile/                  # React Native + Expo + Expo Router Mobile App
│   └── api/                     # Fastify + TimescaleDB + Mosquitto MQTT Backend (planned)
├── packages/
│   └── shared/                  # Shared Types, Zod schemas, API client, formatting utilities
│       └── src/
│           ├── types/           # Telemetry, Waveform, Devices, Alerts, Reports, Auth
│           ├── schemas/         # Zod schemas generated from OpenAPI 3.1 & MQTT specs
│           ├── client/          # Typed fetch client with silent refresh
│           └── utils/           # formatters.ts, constants.ts (SRI_LANKA_GRID_LIMITS)
├── contract/                    # OpenAPI 3.1 specifications, MQTT payload schemas, ws.md
├── docs/                        # Project context and security documentation
└── .agents/                     # Impeccable design system & audit tooling
```

---

## 4. Dual-Mode Transport Architecture (`IS_MOCK_MODE`)

VoltFlow features a zero-dependency demo mode alongside production cloud connectivity:

```text
                          ┌──────────────────────────┐
                          │   apps/web/src/lib/      │
                          │        config.ts         │
                          └────────────┬─────────────┘
                                       │
            ┌──────────────────────────┴──────────────────────────┐
   VITE_USE_MOCK !== 'false'                             VITE_USE_MOCK === 'false'
            ▼                                                     ▼
┌───────────────────────────────┐                     ┌───────────────────────────────┐
│     In-Browser Simulation     │                     │         Cloud Backend         │
│ ───────────────────────────── │                     │ ───────────────────────────── │
│ • MSW (Mock Service Worker)   │                     │ • Fastify REST API            │
│   intercepts /api/v1/*        │                     │   (VITE_API_URL)              │
│ • mockWebSocket.ts physics    │                     │ • Live WebSocket Gateway      │
│   generator (1 Hz telemetry,  │                     │   (VITE_WS_URL, wss://...)    │
│   sags, surges, harmonics)    │                     │ • TimescaleDB + MQTT broker   │
└───────────────────────────────┘                     └───────────────────────────────┘
```

- **Mock Mode (Default for demos & Vercel)**: Runs 100% in-browser without any backend or database. Supports grid scenarios: *Resistive Heater*, *Induction Motor (Low PF)*, *Heavy Load (3.5 kW)*, *Voltage Sag (174.5 V)*, *Voltage Surge (269.8 V)*.
- **Production Mode**: Connects directly to the Fastify API and secure WebSocket stream when `VITE_USE_MOCK=false`.

---

## 5. Design System: Professional Industrial SaaS Aesthetic

VoltFlow adheres strictly to a **Professional Industrial SaaS Dashboard** design system:

### Color Palette
- **Background**: `#0B0E14` (`rgb(var(--color-bg))`)
- **Surface / Sidebar**: `#141923` (`rgb(var(--color-surface))`)
- **Elevated Cards**: `#1C2333` (`rgb(var(--color-surface-elevated))`)
- **Borders**: `#263044` (`rgb(var(--color-border))`)
- **Primary Text**: `#F1F5F9`
- **Secondary / Muted Text**: `#9CA3AF`
- **Dominant Primary Accent**: **Electric Orange `#FF6600`**
- **Semantic Signals**:
  - Positive / Operational States: Emerald Neon `#00E676` (e.g., `Device Online`, `Connected`, `Live 1Hz`)
  - Excursion / Critical Trips: Crimson Alert `#FF1744` (e.g., Voltage $<207\text{ V}$ or $>253\text{ V}$, Overload $\ge 4000\text{ W}$)
  - Cautionary Thresholds: Amber `#FFB300`

### Impeccable Craft Rules (Must Always Enforce)
1. **Tabular Numerals**: Every live metric, counter, timestamp, and table figure **must** have `tabular-nums` (prevents layout shift on 1 Hz telemetry ticks).
2. **Single Primary Accent**: Use Electric Orange `#FF6600` for active states, primary buttons, and key callouts. Do not create rainbow card backgrounds.
3. **High-Frequency Waveforms**: Canvas-based **`uPlot`** is strictly required for the 128-point $3.2\text{ kHz}$ oscilloscope viewer (never replace with Recharts or Chart.js).
4. **Card Primitives**:
   - [`MetricCard`](file:///d:/Projects/Creative%20Design/apps/web/src/components/ui/MetricCard.tsx): Circular icon badge, large tabular value, unit, delta/threshold subvalue, and smooth SVG sparkline curve.
   - [`OutletIcon`](file:///d:/Projects/Creative%20Design/apps/web/src/components/ui/OutletIcon.tsx): BS 1363 3-pin outlet icon used in the device switcher and hero banner.
   - [`PowerTriangle`](file:///d:/Projects/Creative%20Design/apps/web/src/components/monitoring/PowerTriangle.tsx): Vector triangle with apex $S$, base $P$, vertical $Q$, and phase angle $\phi$.
   - [`EnergyConsumptionCard`](file:///d:/Projects/Creative%20Design/apps/web/src/components/monitoring/EnergyConsumptionCard.tsx): Active ($E_{active}$) vs Reactive ($E_{reactive}$) energy split.
   - [`GridEfficiencyCard`](file:///d:/Projects/Creative%20Design/apps/web/src/components/monitoring/GridEfficiencyCard.tsx): Circular gauge percentage with statutory compliance checklist.

---

## 6. Authentication & Roles

- **Storage**: Auth tokens and user profile stored in `localStorage` (`access_token`, `refresh_token`, `smart_meter_user`).
- **User Roles**:
  - `user` (Resident / Student): Monitored assigned outlets, triggers waveform captures, configures alerts, exports CSV/PDF audit reports.
  - `admin` (CEB Grid Engineer): Unlocks fleet management, user administration, and network-wide device diagnostics.
- **Pre-Configured Demo Accounts**:
  - Student: `student@university.ac.lk` / `Pass1234!`
  - Admin: `admin@smartmeter.ceb.lk` / `Pass1234!`

---

## 7. Essential Commands

Execute from monorepo root:

```bash
# Install dependencies across all workspaces
npm install

# Start web dashboard in local development mode
npm run dev

# Run TypeScript checks across shared, web, and mobile packages
npm run typecheck

# Build web application for production
npm run build

# Preview production build locally
npm --workspace=@smartmeter/web run preview

# Run Impeccable design system validator
& ".agents\skills\impeccable\scripts\impeccable.cmd" detect --json apps/web/src/pages/DashboardPage.tsx
```

---

## 8. Deployment on Vercel

- **Framework Preset**: Vite
- **Root Directory**: `apps/web`
- **Include outside files**: Enabled (allows access to `packages/shared`)
- **Install Command**: `cd ../.. && npm install`
- **Build Command**: `cd ../.. && npm --workspace=@smartmeter/web run build` (or `npm run build`)
- **Output Directory**: `dist`
- **Routing**: Single Page Application rewrite rules are handled via [`apps/web/vercel.json`](file:///d:/Projects/Creative%20Design/apps/web/vercel.json).
- **Environment Variables**:
  - In Mock / Demo Mode: Leave default or set `VITE_USE_MOCK=true`.
  - In Real Backend Mode: Set `VITE_USE_MOCK=false`, `VITE_API_URL=https://<your-backend>`, `VITE_WS_URL=wss://<your-backend>/api/v1/ws`.

---

## 9. Guidelines for Future AI Agents
- **Maintain Contracts**: Any change to telemetry, alerts, or device schemas must originate in `contract/` and `packages/shared/src/types/`.
- **Preserve Documentation & Code Comments**: Never strip existing architectural explanations or safety notes.
- **Security Boundaries**: Never hardcode private keys, broker passwords, or database credentials. Client-side variables (`VITE_*`) are public in browser bundles.
