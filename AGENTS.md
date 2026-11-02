# VoltFlow: Smart Energy Meter for Wall Outlets — AI Agent Guide (`AGENTS.md`)

Welcome, AI Agent! This document is the single source of truth for understanding the architecture, domain specifications, monorepo layout, design system, and development guidelines for the **VoltFlow** project.

---

## 1. Project Overview & System Context

**VoltFlow** is an IoT-enabled smart energy meter designed for high-precision AC power monitoring at standard wall outlets. It targets the **Sri Lanka National Grid (CEB / LECO)**.

### Electrical & Hardware Ratings
- **Grid Environment**: Single phase, 230 V AC, 50 Hz ($T = 20\text{ ms}$).
- **Statutory Limits**:
  - Voltage: $230\text{ V} \pm 6\%$ ($216.2\text{ V}$ to $243.8\text{ V}$).
  - Safety Envelope / Excursion Trips: Sags $< 207\text{ V}$, Surges $> 253\text{ V}$ ($\pm 10\%$).
  - Frequency: $49.50\text{ Hz}$ to $50.50\text{ Hz}$ ($50.0\text{ Hz} \pm 1\%$).
- **Outlet Capacity**:
  - Continuous Power: Up to **$4,000\text{ W}$** (warning threshold: $\ge 3,600\text{ W}$, critical overload: $\ge 4,000\text{ W}$).
  - Continuous Current: Up to **$16\text{ A}$** (standard $13\text{ A}$ BS 1363 / $15\text{ A}$ BS 546 socket installations).
  - Relay: Onboard bistable latching relay ($16\text{ A}$ rated) for software/safety load cutoff.
- **Microcontroller & Metering IC**:
  - Microcontroller: **ESP32** (Dual-core Xtensa 32-bit, Wi-Fi & Bluetooth, hardware SPI, RTC with DS3231 fallback, micro-SD slot for offline telemetry buffering).
  - Metering Frontend: High-speed simultaneous sampling ($f_s = 3,200\text{ Hz}$, $64\text{ samples/cycle}$).

---

## 2. The 10 Core Measurements (System Standard)

Every client (web, mobile, contracts) standardizes on these exact 10 parameters:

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

The repository uses **npm workspaces** configured in the root `package.json`:

```text
├── apps/
│   ├── web/                     # React 18 + Vite + Tailwind CSS + shadcn/ui Dashboard
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── ui/          # Core primitives (GlowCard, MetricCard, Card, Button, StatusBadge)
│   │   │   │   ├── monitoring/  # Specialized widgets (WaveformViewer, PowerTriangle, HardwareTerminalCard, GridEfficiencyRingsCard)
│   │   │   │   └── layout/      # AppShell, TopBar, Sidebar, DeviceSwitcher
│   │   │   ├── context/         # AuthContext, DeviceContext, WebSocketContext, ThemeContext
│   │   │   ├── hooks/           # useWebSocketStream (auto-reconnect, 1 Hz trends, stale warning)
│   │   │   ├── lib/             # api.ts (typed client), config.ts (IS_MOCK_MODE toggle)
│   │   │   ├── mocks/           # browser.ts, handlers.ts (MSW), mockWebSocket.ts (Physics simulator)
│   │   │   └── pages/           # Dashboard, Waveform, History, Energy, Alerts, Devices, Reports, Login, Register
│   │   ├── public/              # mockServiceWorker.js (committed for production mock mode)
│   │   └── vercel.json          # SPA rewrite rules (/(.*) -> /index.html)
│   ├── mobile/                  # React Native + Expo + Expo Router Mobile App
│   └── api/                     # Fastify + TimescaleDB + Mosquitto MQTT Backend (planned)
├── packages/
│   └── shared/                  # Monorepo Core (Types, Zod schemas, typed API client, formatters)
│       └── src/
│           ├── types/           # Telemetry, Waveform, Devices, Alerts, Reports, Auth
│           ├── schemas/         # Zod schemas generated from OpenAPI 3.1 & MQTT specs
│           ├── client/          # Reusable typed fetch client with silent refresh
│           └── utils/           # formatters.ts, constants.ts (SRI_LANKA_GRID_LIMITS)
├── contract/                    # OpenAPI 3.1 specs, MQTT payload schemas, ws.md
├── docs/                        # CONTEXT.md, security-audit.md
└── .agents/                     # Impeccable UI skill & design tooling
```

---

## 4. Dual-Mode Transport Layer (`IS_MOCK_MODE`)

A core architectural strength of VoltFlow is its **zero-dependency demo mode**:

```mermaid
flowchart TD
    Config["apps/web/src/lib/config.ts\n(IS_MOCK_MODE = VITE_USE_MOCK !== 'false')"]
    
    Config -- "Mock Mode (Default)" --> MOCK["In-Browser Simulation"]
    subgraph MOCK ["Mock Mode"]
        MSW["Mock Service Worker (MSW)\nIntercepts REST: /api/v1/*"]
        SimWS["mockWebSocket.ts\nPhysics generator (1 Hz telemetry, 3.2 kHz waveforms, sags/surges)"]
    end

    Config -- "Real Mode (VITE_USE_MOCK=false)" --> REAL["Cloud Backend"]
    subgraph REAL ["Production Mode"]
        Fastify["Fastify REST API\n(VITE_API_URL, e.g. https://api.voltflow.dev)"]
        LiveWS["Live WebSocket Gateway\n(VITE_WS_URL, e.g. wss://api.voltflow.dev/api/v1/ws)"]
    end
```

- **In Mock Mode**: The app runs 100% self-contained in any browser (such as Vercel static deployments) without requiring a server or database. It simulates realistic load variations, harmonics, and trip conditions.
- **In Real Mode**: Set `VITE_USE_MOCK=false` in environment variables; the exact same typed client automatically connects to the Fastify REST backend and secure WebSocket stream.

---

## 5. Design System & Frontend Guidelines

### Philosophy: Cyber-Industrial Engineering Instrument
VoltFlow adopts a clean, high-precision engineering instrument feel:
- **Dark Theme Palette**:
  - Background: `#0B0E14` (`rgb(var(--color-bg))`)
  - Surface: `#141923` (`rgb(var(--color-surface))`)
  - Elevated Surface: `#1C2333` (`rgb(var(--color-surface-elevated))`)
  - Borders: `#263044` (`rgb(var(--color-border))`)
  - Foreground: `#F1F5F9`
  - Muted Foreground: `#9CA3AF`
- **Accent Signals**:
  - Brand Primary / Active Power: Electric Orange `#FF6600`
  - RMS Voltage / Phase: Electric Cyan `#00E5FF`
  - Grid Normal / Frequency: Neon Emerald `#00E676`
  - Grid Excursion / Critical Overload: Crimson Alert `#FF1744`
  - Warning Limits / Near 4000 W: Amber `#FFB300`

### Impeccable Craft Floor Rules (Always Enforce)
1. **Tabular Numerals**: Every live metric, counter, timestamp, and table figure **must** have `tabular-nums` (prevents 1 Hz layout jitter).
2. **No Eyebrow Kickers**: Banned. Do not place tiny all-caps labels directly above headings. Give headings their own weight (`<h2 className="text-sm font-semibold tracking-tight text-foreground">...</h2>`).
3. **Interactive Spotlight Cards (`GlowCard`)**: High-impact cards use `GlowCard`, which tracks cursor motion, projects a radial boundary spotlight, and displays a subtle engineering coordinate grid under mouse hover.
4. **Elevation**: Declare elevation once (clean 1px border or subtle natural offset shadow). Do not use blurry zero-offset halos or double borders.
5. **High-Frequency Waveforms**: Always use Canvas-based **`uPlot`** for high-frequency samples (never use Recharts or Chart.js for 128-point $3.2\text{ kHz}$ waveforms).

---

## 6. Authentication & Roles

- **Storage**: Access and refresh tokens are stored in `localStorage` (`access_token`, `refresh_token`, `smart_meter_user`).
- **Roles**:
  - `user` (Student / Resident): Views assigned meter telemetry, history, triggers on-demand waveform captures, configures alert rules, exports PDF/CSV reports.
  - `admin` (Grid Engineer): Unlocks the **Admin Console** tab in `/devices`, displaying all registered user accounts and the full fleet grid of ESP32 meters across the CEB network.
- **Demo Quick-Fill Accounts**:
  - Student User: `student@university.ac.lk` / `Pass1234!`
  - Admin Engineer: `admin@smartmeter.ceb.lk` / `Pass1234!`

---

## 7. Commands & Build Scripts

Run these from the repository root:

```bash
# Install all dependencies across monorepo
npm install

# Run Web Dashboard locally in development
npm run dev

# Run full monorepo typecheck (shared + web + mobile)
npm run typecheck

# Build Web Dashboard for production
npm run build

# Start local preview of production build
npm --workspace=@smartmeter/web run preview

# Run Impeccable design system detector
& ".agents\skills\impeccable\scripts\impeccable.cmd" detect --json <path-to-files>
```

---

## 8. Deployment on Vercel

- **Vercel Root Directory**: `apps/web`
- **Include outside files**: Enabled (for `@smartmeter/shared`)
- **Install Command**: `cd ../.. && npm install`
- **Build Command**: `cd ../.. && npm --workspace=@smartmeter/web run build` (or `npm run build`)
- **Output Directory**: `dist`
- **SPA Routing**: Handled by [`apps/web/vercel.json`](file:///d:/Projects/Creative%20Design/apps/web/vercel.json).
- **Environment Variables**:
  - Demo (current): Leave empty or set `VITE_USE_MOCK=true`.
  - Production (when API is hosted): `VITE_USE_MOCK=false`, `VITE_API_URL=https://...`, `VITE_WS_URL=wss://...`.

---

## 9. Security Commandments for Agents
- **Never hardcode secrets**: Production credentials, database strings, private keys, or broker passwords must never be committed to git.
- **Client bundles are public**: Anything prefixed with `VITE_*` or `EXPO_PUBLIC_*` is bundled into the client browser/APK. Never place secret keys in client environment variables.
- **Documented paths only**: Maintain documentation integrity and follow the established Zod & OpenAPI contracts in `contract/` and `packages/shared/`.
