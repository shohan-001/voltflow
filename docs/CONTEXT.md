# Smart Energy Meter for Wall Outlets — System Context & Architecture

## 1. Executive Summary

This project is an advanced, IoT-enabled **Smart Energy Meter for Wall Outlets** designed and built by two university engineering students. The device bridges high-precision electrical metering with cloud connectivity, real-time analytics, and user-facing dashboards.

### Hardware & Electrical Ratings
- **Target Microcontroller**: ESP32 (Dual-core Xtensa 32-bit LX6, 240 MHz, integrated Wi-Fi & Bluetooth, hardware SPI/I2C, internal RTC + external DS3231 fallback, micro-SD slot for offline telemetry buffering).
- **Target Grid Environment**: **Sri Lanka National Grid (CEB / LECO)**:
  - **Nominal Voltage**: $230\text{ V AC}$ (Single phase, 2-wire + Earth)
  - **Nominal Frequency**: $50\text{ Hz}$ (Cycle period $T = 20\text{ ms}$)
  - **Statutory Voltage Tolerance**: $\pm 6\%$ ($216.2\text{ V}$ to $243.8\text{ V}$). Telemetry flags sags below $216\text{ V}$ and surges above $244\text{ V}$.
  - **Statutory Frequency Limits**: $49.5\text{ Hz}$ to $50.5\text{ Hz}$.
- **Outlet Rating & Capacity**:
  - Maximum Continuous Power: **$4000\text{ W}$**
  - Rated Current: Up to $\approx 17.4\text{ A}$ peak, engineered for standard $13\text{ A}$ (BS 1363 Type G) / $15\text{ A}$ (BS 546 Type D/M) wall outlet installations with $16\text{ A}$ continuous duty protection.
  - Load Switch: Onboard bistable latching relay ($16\text{ A}$ rated) for safety cutoff and remote power management.

---

## 2. Core Electrical Measurements (The 10 Parameters)

The ESP32 metering frontend samples instantaneous line voltage and shunt/CT load current, computing both time-domain and frequency-domain electrical metrics. The system standardizes on the following 10 measurements:

| # | Parameter Name | Symbol | Standard Unit | Decimal Precision | Formatting Example | Valid Measurement Range | Engineering Description |
|---|---|:---:|:---:|:---:|:---:|:---:|---|
| **1** | **RMS Voltage** | $V_{rms}$ | Volts ($\text{V}$) | **2** (`0.01 V`) | `230.45` | $0.00$ to $320.00\text{ V}$ | True Root-Mean-Square line voltage calculated over an integer number of $50\text{ Hz}$ cycles: $\sqrt{\frac{1}{N}\sum v[n]^2}$. |
| **2** | **RMS Current** | $I_{rms}$ | Amperes ($\text{A}$) | **3** (`0.001 A`) | `5.218` | $0.000$ to $20.000\text{ A}$ | True Root-Mean-Square load current including harmonics up to the 15th harmonic ($750\text{ Hz}$). |
| **3** | **Waveform Samples** | $v[n], i[n]$ | $\text{V}, \text{A}$ | Float arrays | `[-324.1, -298.4, ...]` | Instantaneous: $\pm 450\text{ V}$, $\pm 30\text{ A}$ | Array of instantaneous synchronized voltage and current points captured over $\approx 2$ mains cycles ($40\text{ ms}$ @ $50\text{ Hz}$) at $f_s = 3200\text{ Hz}$ ($64\text{ samples/cycle}$, $128\text{ points total}$). |
| **4** | **Grid Frequency** | $f$ | Hertz ($\text{Hz}$) | **2** (`0.01 Hz`) | `49.98` | $45.00$ to $65.00\text{ Hz}$ | Mains line frequency derived via zero-crossing detection or PLL tracking on the voltage signal. |
| **5** | **Active Power** | $P$ | Watts ($\text{W}$) | **2** (`0.01 W`) | `1201.50` | $-4000.00$ to $+4000.00\text{ W}$ | Real useful power transferred to the load: $P = \frac{1}{N}\sum_{n=0}^{N-1} v[n]\cdot i[n]$. (Positive for consumption; negative indicates back-feed). |
| **6** | **Reactive Power** | $Q$ | Volt-Amperes Reactive ($\text{var}$) | **2** (`0.01 var`) | `-145.20` | $-4000.00$ to $+4000.00\text{ var}$ | Quadrature power caused by reactive components (positive for inductive/lagging, negative for capacitive/leading). |
| **7** | **Apparent Power** | $S$ | Volt-Amperes ($\text{VA}$) | **2** (`0.01 VA`) | `1210.24` | $0.00$ to $5500.00\text{ VA}$ | Vector sum of active and reactive power: $S = V_{rms} \times I_{rms} = \sqrt{P^2 + Q^2}$. |
| **8** | **Power Factor** | $PF$ | Dimensionless | **3** (`0.001`) | `0.993` | $-1.000$ to $+1.000$ | Ratio of real power to apparent power: $PF = \frac{P}{S}$. Sign denotes phase quadrant (positive = lagging inductive, negative = leading capacitive). |
| **9** | **Active Energy** | $E_{active}$ | Kilowatt-hours ($\text{kWh}$) | **4** (`0.0001 kWh`) | `14.2853` | $0.0000$ to $999999.9999\text{ kWh}$ | Non-volatile cumulative Riemann integral of real power over time: $\int P(t)\,dt$, persisted to flash/SD. |
| **10** | **Reactive Energy** | $E_{reactive}$ | Kilovolt-Ampere Reactive hours ($\text{kVArh}$) | **4** (`0.0001 kVArh`) | `1.4521` | $0.0000$ to $999999.9999\text{ kVArh}$ | Non-volatile cumulative integral of reactive power: $\int \|Q(t)\|\,dt$. |

---

## 3. Technology Stack & Infrastructure

```mermaid
flowchart LR
    ESP32["ESP32 Meter\n(230V / 50Hz, <=4kW)"] -- "MQTT QoS 1 (TLS)\n1Hz Telemetry, Waveform, Backlog" --> Broker["MQTT Broker\n(Mosquitto / EMQX)"]
    Broker -- "Subscribe / Ingest" --> Fastify["Fastify Cloud API\n(Node.js + TS)"]
    Fastify -- "Hypertables & Aggregates" --> Timescale["PostgreSQL 16 +\nTimescaleDB"]
    Fastify -- "WebSocket (1Hz / Alerts)" --> Clients["Frontend Clients"]
    Fastify -- "REST OpenAPI 3.1" --> Clients
    subgraph Clients["Frontend Applications"]
        Web["Web Dashboard\n(React + Vite + TS)"]
        Mobile["Mobile App\n(Expo / React Native)"]
    end
```

### 3.1 Embedded Firmware (Meter Device)
- **Controller**: ESP32-WROOM-32 / ESP32-S3.
- **Clock & Time Sync**: Network Time Protocol (SNTP) when connected; onboard battery-backed RTC (DS3231) during offline periods.
- **Offline Storage**: Micro-SD card over SPI running FATFS with sequential write buffers to capture continuous 1 Hz telemetry during Wi-Fi or Internet dropouts.
- **Transport**: MQTT 3.1.1/5.0 over TLS (port 8883) or local authenticated port (1883).

### 3.2 Ingestion & Message Broker
- **Broker**: Eclipse Mosquitto or EMQX.
- **QoS Strategy**:
  - `telemetry`: **QoS 1** (At least once delivery).
  - `waveform`: **QoS 1** (Every 5 seconds or upon on-demand client request).
  - `status`: **QoS 1 with Retain = true** and Last Will and Testament (LWT) for instantaneous offline detection.
  - `backlog`: **QoS 1** batched chunks with hardware sequence numbers and UTC timestamps for idempotent server deduplication.
  - `cmd`: **QoS 1** for reliable command dispatch (relay control, sampling triggers).

### 3.3 Cloud Backend API (`apps/api`)
- **Runtime**: Node.js v20+ LTS with TypeScript.
- **Framework**: Fastify (high-throughput, ultra-low overhead).
- **WebSockets**: `@fastify/websocket` providing live telemetry streaming and push alerts to connected frontends.
- **Contract Enforcement**: Zod validation schemas strictly aligned with JSON Schemas and OpenAPI 3.1.
- **Database**: PostgreSQL 16 with **TimescaleDB** extension.
  - `telemetry` hypertable partitioned by time (7-day chunk intervals).
  - Timescale Continuous Aggregates for 1-minute, 1-hour, and 1-day rollup buckets.
  - Automatic data retention policy: raw 1 Hz data kept for 30 days; 1-minute aggregates kept for 1 year; 1-hour aggregates kept indefinitely.

### 3.4 Web Dashboard (`apps/web`)
- **Framework**: React 18/19 + Vite + TypeScript.
- **State Management**: TanStack Query (React Query) for REST endpoints, WebSocket subscriber hooks for live metrics.
- **Styling & Theme**: Tailwind CSS with custom cyber-industrial dark aesthetic.
- **Visualizations**:
  - High-frequency canvas-based waveform renderer ($v[n]$ and $i[n]$ overlay with phase angle indicators).
  - Real-time gauge and metric cards (Voltage, Current, Power, PF).
  - Historical energy consumption charts with bucket drill-downs.

### 3.5 Mobile Application (`apps/mobile`)
- **Framework**: React Native with Expo (Managed Workflow, TypeScript).
- **Navigation**: Expo Router.
- **Styling**: NativeWind (Tailwind CSS for React Native).
- **Key Features**: Device pairing/claiming via QR code, real-time power cards, instantaneous push notifications on grid sags/surges, remote relay emergency toggle.

### 3.6 Shared Library (`packages/shared`)
- Canonical TypeScript interfaces, type definitions, and Zod validators shared across `apps/api`, `apps/web`, and `apps/mobile`.

---

## 4. UI / UX Design Inspiration & Guidelines

The visual language for both Web Dashboard and Mobile App is inspired by high-end, futuristic energy management interfaces (e.g. portable power station displays, dark cyber-industrial dashboards):

- **Color Palette**:
  - **Background Canvas**: Deep Charcoal / Matte Slate (`#0B0E14`, `#12161F`).
  - **Card Surfaces**: Dark Anthracite with subtle border glow (`#1A1F2C`, border: `rgba(255, 122, 0, 0.15)`).
  - **Primary Accent / Power Flow**: Neon Amber / Vibrant Electric Orange (`#FF6600`, `#FF7A00`, glow: `rgba(255, 102, 0, 0.4)`).
  - **Secondary Accents**:
    - Voltage / Safe: Electric Cyan (`#00E5FF`).
    - Frequency / Health: Emerald Glow (`#00E676`).
    - Grid Warning (Sag / Surge): Vivid Crimson / Amber Alert (`#FF1744`, `#FFD600`).
- **Key Visual Elements**:
  - **Energy Flow (Sankey / Curved Ribbons)**: Animated curved glowing traces illustrating power coming from the 230 V grid into the outlet and dividing into active/reactive components.
  - **Circular Gauges & HUD Meters**: Arc-based gauges for Current (0–16 A) and Active Power (0–4000 W) with percentage of wall outlet capacity.
  - **Dual Waveform Oscilloscope**: Synchronized 50 Hz sine wave visualization with zero-crossing markers and phase displacement ($\phi$) highlight.
  - **Physical Relay Switch Toggle**: Prominent, illuminated push button / toggle indicating live outlet socket power state (`ON` / `OFF`).

---

## 5. Division of Responsibilities (Who Owns What)

The project is developed collaboratively by two university students:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        SHARED RESPONSIBILITIES                         │
│  - OpenAPI 3.1 & MQTT Contracts  - System Architecture & Review Gates  │
│  - Monorepo Conventions          - Shared Types (packages/shared)       │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
         ┌─────────────────────────┴─────────────────────────┐
         ▼                                                   ▼
┌──────────────────────────────────┐        ┌──────────────────────────────────┐
│ DEVELOPER A                      │        │ DEVELOPER B                      │
│ Backend & Embedded Systems Lead  │        │ Frontend & Mobile Systems Lead   │
├──────────────────────────────────┤        ├──────────────────────────────────┤
│ 1. ESP32 Firmware Development    │        │ 1. React Web Dashboard           │
│    - ADC sampling & calibration  │        │    - Vite, Tailwind, TanStack    │
│    - Micro-SD offline backlog    │        │    - Waveform canvas visualizer  │
│    - MQTT client & LWT setup     │        │    - Energy analytics charts     │
│ 2. Cloud Ingestion & Backend     │        │ 2. Expo Mobile Application       │
│    - Mosquitto/EMQX Broker config│        │    - React Native / NativeWind   │
│    - Fastify REST API & WS server│        │    - Push alerts & device claim  │
│    - TimescaleDB schema & rollups│        │    - Remote relay control UI     │
│    - CSV export & report service │        │ 3. UI/UX Design System           │
│ 3. CI/CD & Deployment Strategy   │        │    - Dark cyber-industrial HUD   │
└──────────────────────────────────┘        └──────────────────────────────────┘
```

---

## 6. Monorepo Coding Conventions

To ensure smooth collaboration, both developers adhere to strict team conventions:

1. **TypeScript Strict Mode**: All code in `apps/api`, `apps/web`, `apps/mobile`, and `packages/shared` must compile with `"strict": true`, `"noImplicitAny": true`, and zero lint warnings.
2. **Schema-First Development**:
   - The OpenAPI spec (`contract/openapi.yaml`) and JSON Schemas (`contract/schemas/*.json`) are the **single sources of truth**.
   - No developer may add or modify an API endpoint or MQTT payload without first updating the contract.
3. **Naming Conventions**:
   - **JSON / MQTT Payloads / API**: `camelCase` for properties (e.g. `deviceId`, `vRms`, `activePowerW`), `UPPER_CASE` for status enums (e.g. `ONLINE`, `OFFLINE`, `ACTIVE`).
   - **Database Columns**: `snake_case` (e.g. `device_id`, `v_rms`, `p_active`).
   - **Files**: `kebab-case.ts` / `PascalCase.tsx` for React components.
4. **Git Branching & Pull Requests**:
   - `main`: Protected production branch.
   - Feature branches: `feat/backend-timescale`, `feat/web-waveform-canvas`, `feat/mobile-alerts`.
   - All PRs require review and approval from the other developer before merging.

---

## 7. Contract Versioning & Breaking Change Rule

> [!CAUTION]
> ### The Golden Governance Rule
> **Any breaking change to the communication contracts requires explicit written agreement and sign-off from BOTH Developer A and Developer B.**

### What Constitutes a Breaking Change?
1. Renaming, removing, or retyping any field in MQTT topics, WebSocket messages, or REST endpoints.
2. Changing the units, scale, or decimal precision of any of the 10 core measurements (e.g. altering `activePowerW` from Watts to Kilowatts, or changing `vRms` precision).
3. Altering MQTT topic paths, QoS levels, or LWT behavior.
4. Modifying authentication header formats, token lifetimes, or error response formats.

### Versioning Policy:
- **Contract Versioning**: The contract follows Semantic Versioning (`MAJOR.MINOR.PATCH`):
  - **PATCH**: Additive documentation, descriptions, example updates (no payload change).
  - **MINOR**: Backward-compatible additions (e.g. adding an optional metadata field).
  - **MAJOR**: Any breaking modification. Requires bumping the API path (`/api/v2/`) or MQTT topic namespace (`v2/meters/...`) and co-ordinated deployment.
