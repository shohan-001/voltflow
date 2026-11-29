# MQTT Protocol Specification & Topic Architecture

> **Architecture Note (Aligned with Real Hardware & Cloud Gateway):**  
> VoltFlow uses a private TLS-secured MQTT broker on port 8883. The hardware is an **ESP32 microcontroller paired with a PZEM-004T v3 power meter (UART at 9600 baud)**.  
> The ESP32 communicates exclusively with the private broker. **Web browsers and mobile clients never connect directly to MQTT.**  
> A dedicated **Fastify backend service** subscribes to MQTT streams, ingests telemetry into **Supabase PostgreSQL**, enforces user access/ownership controls, and is the **only** entity permitted to dispatch relay commands.

---

## 1. Device Identity & Namespace

- **`deviceId` Definition**: Strictly **lowercase 12-character hex MAC address without separators** (e.g., `a0b7651234ab`). Derived in firmware via `WiFi.macAddress()`.
- **Root Topic Namespace**: `meters/{deviceId}/...`

---

## 2. Topic Catalog Summary

| Topic Pattern | Direction | QoS | Retained | Payload Type | Description & Purpose |
|---|:---:|:---:|:---:|:---:|---|
| `meters/{deviceId}/telemetry` | Meter $\rightarrow$ Broker | **0** | `false` | JSON (snake_case) | 1 Hz continuous telemetry containing real PZEM readings and derived powers. |
| `meters/{deviceId}/status` | Meter $\rightarrow$ Broker | **1** | **`true`** | String (`"online"` / `"offline"`) | Device connection status. Configured as MQTT Last Will & Testament (LWT). |
| `meters/{deviceId}/relay/state` | Meter $\rightarrow$ Broker | **0** | **`true`** | String (`"ON"` / `"OFF"`) | Physical relay latch state (QoS 0 + retained; PubSubClient on Arduino cannot publish at QoS 1). |
| `meters/{deviceId}/cmd/relay` | Backend $\rightarrow$ Meter | **1** | `false` | String (`"ON"` / `"OFF"`) | Downlink relay actuation command dispatched only by Fastify backend (device subscribes at QoS 1). |
| `meters/{deviceId}/waveform` | *N/A* | - | - | - | **REMOVED**: PZEM-004T v3 communicates over 9600-baud UART Modbus-RTU and cannot sample raw ADC waveform points. |
| `meters/{deviceId}/backlog` | Meter $\rightarrow$ Broker | **1** | `false` | JSON Batch | **PHASE 2 (OPTIONAL)**: MicroSD card offline recovery buffer. Kept for future rollout; not required for Phase 1 live operation. |

```mermaid
sequenceDiagram
    autonumber
    participant Meter as ESP32 Meter (a0b7651234ab)
    participant Broker as Private TLS MQTT Broker (Port 8883)
    participant Fastify as Fastify Ingestion Service
    participant Supabase as Supabase (PostgreSQL & Auth)
    participant Client as Web / Mobile Client

    Note over Meter,Broker: 1. TLS Handshake & Birth
    Meter->>Broker: CONNECT [ClientId: a0b7651234ab, User: a0b7651234ab, LWT: meters/a0b7651234ab/status ("offline", Retain)]
    Broker-->>Meter: CONNACK
    Meter->>Broker: PUBLISH meters/a0b7651234ab/status ("online", Retain=true)
    Meter->>Broker: PUBLISH meters/a0b7651234ab/relay/state ("ON" or "OFF", QoS 0, Retain=true)
    Meter->>Broker: SUBSCRIBE meters/a0b7651234ab/cmd/relay (QoS 1)

    Note over Meter,Fastify: 2. 1 Hz Telemetry Stream (QoS 0)
    loop Every 1 second
        Meter->>Broker: PUBLISH meters/a0b7651234ab/telemetry (JSON snake_case)
        Broker->>Fastify: FORWARD meters/a0b7651234ab/telemetry
        Fastify->>Supabase: INSERT INTO telemetry (mapped to camelCase)
        Fastify->>Client: Broadcast via WebSocket / REST
    end

    Note over Client,Meter: 3. Secure Relay Command Flow
    Client->>Fastify: POST /api/v1/devices/a0b7651234ab/relay { relayState: "OFF" } (Bearer Supabase JWT)
    Fastify->>Supabase: Validate user is Approved Owner/Member of device
    Fastify->>Broker: PUBLISH meters/a0b7651234ab/cmd/relay ("OFF", QoS 1)
    Broker->>Meter: FORWARD meters/a0b7651234ab/cmd/relay ("OFF")
    Meter->>Meter: Actuate GPIO latching coil
    Meter->>Broker: PUBLISH meters/a0b7651234ab/relay/state ("OFF", QoS 0, Retain=true)
```

---

## 3. Topic Specifications & Wire Formats

### 3.1 `meters/{deviceId}/telemetry` (Primary 1 Hz Telemetry)
- **Publisher**: ESP32 Firmware
- **Subscriber**: Fastify Backend Service (`meters/+/telemetry`)
- **QoS**: **0** (Telemetry publishes at 1 Hz; dropped transient packets are superseded by the next second's reading).
- **Retain**: `false`.
- **Wire Format**: Strict **snake_case** JSON object. Minimal overhead for firmware execution.
- **Payload Schema**: [`contract/schemas/telemetry.schema.json`](file:///d:/Projects/Creative%20Design/contract/schemas/telemetry.schema.json).

#### Wire Payload Example:
```json
{
  "device_id": "a0b7651234ab",
  "ts": 1762476900,
  "seq": 10240,
  "voltage": 230.15,
  "current": 5.220,
  "frequency": 50.01,
  "active_power": 1200.18,
  "apparent_power": 1201.38,
  "reactive_power": 18.25,
  "power_factor": 0.999,
  "active_energy": 15.4210,
  "reactive_energy": 0.2315,
  "relay": "ON",
  "rssi": -58
}
```

#### Field Specifications:
1. `device_id` (*string, required*): Lowercase 12-hex MAC address (e.g. `"a0b7651234ab"`).
2. `ts` (*integer, required*): Epoch seconds as reported by the device RTC.  
   > **Clock Drift & Ingestion Rule:** `ts` from the device may be wrong or uncalibrated (e.g., RTC uninitialized, set from compile time, or set to local time instead of UTC). The **backend MUST treat server receive time as authoritative**, persist the device's reported `ts` separately as `device_ts` (nullable), and **never reject a reading because of a bad or drifting `ts`**.
3. `seq` (*integer, required*): Monotonically increasing 32-bit unsigned counter (`0` to `4294967295`) for sequence auditing.
4. `voltage` (*number, required*): RMS Voltage in Volts ($0.00$ to $350.00\text{ V}$, $0.1\text{ V}$ resolution from PZEM).
5. `current` (*number, required*): RMS Current in Amperes ($0.000$ to $25.000\text{ A}$, $0.001\text{ A}$ resolution from PZEM).
6. `frequency` (*number, required*): Grid frequency in Hertz ($40.00$ to $70.00\text{ Hz}$, $0.1\text{ Hz}$ resolution from PZEM).
7. `active_power` (*number, required*): Active real power in Watts ($0.00$ to $4500.00\text{ W}$, $0.1\text{ W}$ resolution from PZEM).
8. `apparent_power` (*number, required*): Apparent power in Volt-Amperes ($S = V_{rms} \times I_{rms}$).
9. `reactive_power` (*number, required*): Reactive power in var.  
   > **Hardware Measurement Constraint:** Reactive power is **strictly magnitude-only** ($|Q| = \sqrt{\max(0, S^2 - P^2)}$). The PZEM-004T v3 cannot determine whether current is leading or lagging; sign is unsigned/positive. **It must NEVER be displayed with a sign (+/-) or labelled as "inductive" or "capacitive" anywhere in the system.**
10. `power_factor` (*number, required*): Unsigned power factor magnitude ($0.000$ to $1.000$, $0.01$ resolution from PZEM).
11. `active_energy` (*number, required*): Total cumulative active energy in kWh (from PZEM registers).
12. `reactive_energy` (*number, required*): Cumulative reactive energy in kVArh (integrated on firmware: $\int |Q| dt$).
13. `relay` (*string, required*): Current latching relay state: `"ON"` or `"OFF"`.
14. `rssi` (*integer, optional*): Wi-Fi signal strength in dBm (e.g. `-58`).
15. `internal_temp_c` (*number, optional, nullable*): Temperature in °C from DS3231 internal sensor (`0x11-0x12`), or null if omitted.

> **Backend Mapping & Database Ingestion Volume**:
> - The Fastify service transforms incoming snake_case wire fields into camelCase (`MeterTelemetry` in `packages/shared`) before emitting to WebSockets or database persistence:
>   - `device_id` $\rightarrow$ `deviceId`
>   - `ts` $\rightarrow$ recorded as `device_ts` in database; canonical `timestamp` is the backend server receive time (ISO 8601 string)
>   - `voltage` $\rightarrow$ `vRms`
>   - `current` $\rightarrow$ `iRms`
>   - `frequency` $\rightarrow$ `frequencyHz`
>   - `active_power` $\rightarrow$ `activePowerW`
>   - `apparent_power` $\rightarrow$ `apparentPowerVa`
>   - `reactive_power` $\rightarrow$ `reactivePowerVar`
>   - `power_factor` $\rightarrow$ `powerFactor`
>   - `active_energy` $\rightarrow$ `activeEnergyKwh`
>   - `reactive_energy` $\rightarrow$ `reactiveEnergyKvarh`
>   - `relay` $\rightarrow$ `relayState`
>   - `rssi` $\rightarrow$ `wifiRssi`
>   - `internal_temp_c` $\rightarrow$ `internalTempC`
>   - Evaluates `gridStatus` against statutory CEB limits ($216.2\text{ V} - 243.8\text{ V}$, $49.5\text{ Hz} - 50.5\text{ Hz}$).
>
> > **Storage vs. Live Stream Volume Rule (Architectural Policy):**  
> > - **Database Storage**: The Fastify backend persists **ONE raw row per device every 5 seconds** into `readings_raw` (downsampled from the 1 Hz stream).
> > - **Live Dashboard Streaming**: The full **1 Hz stream** is delivered directly to browser clients through the dedicated **Fastify WebSocket service** ([`contract/ws.md`](ws.md)), **NOT through Supabase Realtime**.
> > - **Rationale**: A 1 Hz database insert generates 86,400 rows/day per device, rapidly exceeding free-tier PostgreSQL storage and write IOPS. Downsampling to 5 seconds yields 17,280 rows/day (~80% reduction), while keeping 1 Hz ultra-responsive gauge and oscilloscope animations over WebSockets without burning Supabase Realtime message quotas.

---

### 3.2 `meters/{deviceId}/status` (Availability & LWT)
- **Publisher**: ESP32 Firmware
- **Subscriber**: Fastify Backend (`meters/+/status`)
- **QoS**: **1**.
- **Retained**: **`true`**.
- **Payload Format**: Simple raw ASCII string: `"online"` or `"offline"`.
- **Last Will and Testament (LWT)**:
  Configured in MQTT `CONNECT` packet:
  - Topic: `meters/{deviceId}/status`
  - Payload: `"offline"`
  - QoS: 1
  - Retain: `true`
- **Birth & Periodic Heartbeat**:
  - Immediately upon successful connection and TLS handshake, the meter publishes:
    - Topic: `meters/{deviceId}/status`
    - Payload: `"online"`
    - QoS: 1
    - Retain: `true`
  - **10 s Heartbeat**: While connected, the meter MUST publish `"online"` (Retain: `true`) to `meters/{deviceId}/status` every **10 seconds** (including when the outlet switch is OFF or PZEM readings are unavailable).
    - This topic is already permitted by the broker ACL (`publish ALLOW meters/<deviceId>/status`).
    - The Fastify backend updates `lastSeenAt` (keeping `online: true` under `STALE_TIMEOUT_MS`, default `20000` ms) without forging `lastTelemetryAt`, allowing the UI to distinguish `"Meter offline"` from `"Meter online, no readings"`.

---

### 3.3 `meters/{deviceId}/relay/state` (Relay Feedback)
- **Publisher**: ESP32 Firmware
- **Subscriber**: Fastify Backend (`meters/+/relay/state`)
- **QoS**: **0** (PubSubClient library for Arduino cannot publish at QoS 1; QoS 0 is used with broker retention).
- **Retained**: **`true`**.
- **Payload Format**: Simple raw ASCII string: `"ON"` or `"OFF"`.
- **Behavior**:
  - Published on device boot after inspecting physical GPIO state.
  - Published immediately whenever the relay is toggled (either via command or safety trip).

---

### 3.4 `meters/{deviceId}/cmd/relay` (Downlink Relay Actuation)
- **Publisher**: Fastify Backend Service ONLY
- **Subscriber**: ESP32 Firmware (`meters/{deviceId}/cmd/relay`)
- **QoS**: **1**.
- **Retained**: **`false`**.
- **Payload Format**: Simple raw ASCII string: `"ON"` or `"OFF"`.
- **Firmware Validation**: The microcontroller parses the string; strictly ignores any payload that is not exactly `"ON"` or `"OFF"`.

---

### 3.5 `meters/{deviceId}/waveform`
- **STATUS: REMOVED**
- **Reason**: The physical metering frontend is a PZEM-004T v3 communicating with the ESP32 over a 9600-baud UART Modbus-RTU interface. The PZEM computes RMS and power figures internally; it has **no high-speed ADC sampling stream** and cannot output raw instantaneous sample points. The previous 128-point 3.2 kHz waveform topic has been permanently removed from the firmware contract.

---

### 3.6 `meters/{deviceId}/backlog`
- **STATUS: PHASE 2 (OPTIONAL)**
- **Schema**: [`contract/schemas/backlog.schema.json`](file:///d:/Projects/Creative%20Design/contract/schemas/backlog.schema.json).
- **Purpose**: Local MicroSD offline backup. Telemetry is logged to CSV on SD card when disconnected. Batch flushing over MQTT is deferred to Phase 2. In Phase 1, the device operates live when Wi-Fi is available.

---

## 4. Broker Security, Cloud Considerations & Ingestion Architecture

### 4.1 Connection & Transport Security
- **Port**: `8883` with mandatory TLS v1.2 / v1.3.
- **Port 1883 (plaintext)**: Must be closed or disabled in production. Plaintext `mqtt://` is permitted strictly in local development/test environments.
- **Certificate Verification**: Backend and microcontroller firmware must enforce strict TLS certificate validation (`rejectUnauthorized: true`, `client.setCACert(MQTT_CA_CERT)`). Use the CA certificate file downloaded from the broker console (EMQX deployment overview, CA Certificate download). Do NOT use a certificate from another provider. Disabling verification (`rejectUnauthorized: false` or `client.setInsecure()`) is strictly prohibited.

> [!TIP]
> **TLS & Authorization Troubleshooting**:
> If TLS fails:
> - Check that the device clock is valid (certificate validation requires the correct date; synchronize via NTP before connecting).
> - Check that the CA file is the exact one downloaded from the broker console, not a generic provider certificate.
> - Verify port `8883` is targeted and username/password match the broker user credentials.
> - Remember the broker silently drops forbidden publishes: "connected but no data" usually indicates a topic name error or an ACL rule misconfiguration.

### 4.2 Broker Environments & Authorization Model

VoltFlow targets a managed MQTT broker with username/password authentication over TLS port 8883 (currently EMQX Cloud Serverless, Asia-Pacific region).

#### Strict Broker Topic Authorization (ACLs)
Granular per-topic authorization rules are configured directly in the broker ACL engine. Rules are evaluated in top-to-bottom order (**first match wins**). Wildcard deny rules come strictly last.

##### 1. Per-Meter User: `meter-<deviceId>`
Each physical meter connects with its unique username `meter-<deviceId>`.
| Order | Action | Permission | Topic |
|:---:|:---:|:---:|---|
| 1 | `publish` | **ALLOW** | `meters/<deviceId>/telemetry` |
| 2 | `publish` | **ALLOW** | `meters/<deviceId>/status` |
| 3 | `publish` | **ALLOW** | `meters/<deviceId>/relay/state` |
| 4 | `subscribe` | **ALLOW** | `meters/<deviceId>/cmd/relay` |
| 5 | `publish` | **DENY** | `#` |
| 6 | `subscribe` | **DENY** | `#` |

##### 2. Backend Ingestion & Control User: `voltflow-backend`
The Fastify backend service connects using dedicated credentials `voltflow-backend`.
| Order | Action | Permission | Topic |
|:---:|:---:|:---:|---|
| 1 | `subscribe` | **ALLOW** | `meters/+/telemetry` |
| 2 | `subscribe` | **ALLOW** | `meters/+/status` |
| 3 | `subscribe` | **ALLOW** | `meters/+/relay/state` |
| 4 | `publish` | **ALLOW** | `meters/+/cmd/relay` |
| 5 | `publish` | **DENY** | `#` |
| 6 | `subscribe` | **DENY** | `#` |

---

### 4.3 The Three Device Provisioning Assets
Every new VoltFlow device deployed to the field requires three distinct provisioning assets across the system:
1. **EMQX MQTT User & ACLs**: An MQTT user `meter-<deviceId>` with a strong, random password and the 6 ordered ACL rules above configured in EMQX Cloud.
2. **Database Device Record & Claim Code**: A row in the Supabase PostgreSQL `devices` table containing `id` (`<deviceId>`), initial state, and a hashed/salted claim code (using `CLAIM_CODE_PEPPER`) for initial device onboarding.
3. **User Accounts & Device Memberships**: One or more user accounts in Supabase Auth whose `device_memberships` row is in an `approved` state (with role `owner` or `member`) to access telemetry feeds and authorize relay switching.

---

### 4.4 Database Downsampling & Live Streaming

- **5-Second Database Sampling**: The Fastify backend collects incoming 1 Hz telemetry in an in-memory staging map and flushes **ONE raw row per device every 5 seconds** (`DB_FLUSH_INTERVAL_MS = 5000`) into `readings_raw` via upsert (`ON CONFLICT (device_id, received_at) DO NOTHING`). If the database write fails, records are retained in a bounded retry queue (max 500 rows per device).
- **1 Hz WebSocket Streaming**: High-frequency 1 Hz telemetry is broadcast directly to authenticated web and mobile WebSocket subscribers without database round-trips.
- **Rollup & Purge Pipeline**: The backend runs a periodic rollup timer (`ROLLUP_INTERVAL_MS = 60000`) calling `rollup_and_purge_readings()` with overlap protection, summarizing raw data into 1-minute and 1-hour intervals and purging expired raw data.

---

### 4.5 Known Limitations & Quota Considerations
- **ACL Enforcement**: The previous limitation regarding lack of topic ACLs on HiveMQ Cloud free tier is resolved by EMQX Cloud per-user ACLs. Even if an attacker gains valid credentials for meter `meter-aaaa11112222`, the broker rejects any attempt to publish or subscribe to topics belonging to any other device (`meters/bbbb33334444/*`).
- **Free Quota Constraints**: EMQX Cloud Serverless free tier includes **1 GB/month data transfer** (~80,000 to 100,000 messages/day across all devices combined).
- **Firmware Publish Interval**: Because continuous 1 Hz publishing from multiple devices will consume the 1 GB/month free quota rapidly, firmware must support a configurable publish interval (default **1 s**, recommended **2 s** for production under free tier quotas).
- **Defence-in-Depth Layer**: Even with broker ACLs active, the Fastify ingestion service maintains application-layer validation: topic format verification, payload-to-topic ID matching, unprovisioned device drop, and maximum 2 KB payload size enforcement.

---

> **Security Invariant:** No meter can read telemetry, status, or commands of another meter. Web and mobile clients never connect directly to the MQTT broker. Fastify guarantees that only verified owners/members can trigger relay actuation on `meters/{deviceId}/cmd/relay`.
