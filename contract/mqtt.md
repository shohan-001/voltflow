# MQTT Protocol Specification & Topic Architecture

## 1. Overview & Connection Architecture

The Smart Energy Meter communicates with the cloud backend through an MQTT 3.1.1/5.0 broker (Eclipse Mosquitto or EMQX). Communication is structured around a per-device topic namespace: `meters/{deviceId}/...` where `{deviceId}` is the uppercase 12-character hex MAC address of the ESP32 (e.g., `A0B7651234AB`).

```mermaid
sequenceDiagram
    autonumber
    participant Meter as ESP32 Meter
    participant Broker as MQTT Broker (EMQX/Mosquitto)
    participant API as Fastify Ingestion Worker
    participant DB as TimescaleDB

    Note over Meter,Broker: Connection & Birth
    Meter->>Broker: CONNECT [ClientId: meter-A0B7651234AB, LWT: meters/A0B7651234AB/status (online: false)]
    Broker-->>Meter: CONNACK
    Meter->>Broker: PUBLISH meters/A0B7651234AB/status (online: true, QoS 1, Retain)

    Note over Meter,DB: 1 Hz Telemetry Streaming
    loop Every 1 second
        Meter->>Broker: PUBLISH meters/A0B7651234AB/telemetry (QoS 1)
        Broker->>API: DELIVER meters/A0B7651234AB/telemetry
        API->>DB: INSERT INTO meter_telemetry (Hypertable)
    end

    Note over Meter,DB: Waveform Capture (~2 cycles / 40 ms)
    Meter->>Broker: PUBLISH meters/A0B7651234AB/waveform (QoS 1, every 5s or requested)
    Broker->>API: DELIVER waveform
    API->>API: Broadcast to WebSocket Clients & Cache in Redis

    Note over Meter,DB: Offline Reconnection Flush
    Meter->>Broker: PUBLISH meters/A0B7651234AB/backlog (Batched SD records, QoS 1)
    Broker->>API: DELIVER backlog batch
    API->>DB: INSERT INTO meter_telemetry ON CONFLICT (device_id, rtc_timestamp) DO NOTHING
    API->>Broker: PUBLISH meters/A0B7651234AB/cmd (action: ACK_BACKLOG)
```

---

## 2. Topic Catalog Summary

| Topic Pattern | Direction | QoS | Retained | Frequency | Schema File |
|---|:---:|:---:|:---:|:---:|---|
| `meters/{deviceId}/telemetry` | Meter $\rightarrow$ Cloud | **1** | `false` | 1 Hz | [`telemetry.schema.json`](file:///d:/Projects/Creative%20Design/contract/schemas/telemetry.schema.json) |
| `meters/{deviceId}/waveform` | Meter $\rightarrow$ Cloud | **1** | `false` | Every 5 s or On-Demand | [`waveform.schema.json`](file:///d:/Projects/Creative%20Design/contract/schemas/waveform.schema.json) |
| `meters/{deviceId}/status` | Meter $\rightarrow$ Cloud | **1** | **`true`** | State change (Birth / LWT) | [`status.schema.json`](file:///d:/Projects/Creative%20Design/contract/schemas/status.schema.json) |
| `meters/{deviceId}/backlog` | Meter $\rightarrow$ Cloud | **1** | `false` | On reconnect burst | [`backlog.schema.json`](file:///d:/Projects/Creative%20Design/contract/schemas/backlog.schema.json) |
| `meters/{deviceId}/cmd` | Cloud $\rightarrow$ Meter | **1** | `false` | Ad-hoc / On-demand | [`cmd.schema.json`](file:///d:/Projects/Creative%20Design/contract/schemas/cmd.schema.json) |

---

## 3. Topic Specifications

### 3.1 `meters/{deviceId}/telemetry`
- **Purpose**: Primary stream delivering all 10 core electrical parameters at 1 Hz resolution.
- **QoS**: 1 (At least once delivery guarantees no lost seconds during transient Wi-Fi drops).
- **Retain**: `false`.
- **Payload Schema**: Strict compliance with `contract/schemas/telemetry.schema.json`.
- **Key Fields**:
  - `vRms` (V, 2 decimals), `iRms` (A, 3 decimals), `frequencyHz` (Hz, 2 decimals)
  - `activePowerW` (W, 2 decimals), `reactivePowerVar` (var, 2 decimals), `apparentPowerVa` (VA, 2 decimals)
  - `powerFactor` (dimensionless, 3 decimals)
  - `activeEnergyKwh` (kWh, 4 decimals), `reactiveEnergyKvarh` (kVArh, 4 decimals)
  - `relayState` (`ON` | `OFF`)
  - `gridStatus` (`NORMAL`, `VOLTAGE_SAG`, `VOLTAGE_SURGE`, `OVERCURRENT`, etc.)

---

### 3.2 `meters/{deviceId}/waveform`
- **Purpose**: Provides instantaneous time-domain electrical waveform arrays for the dual-trace oscilloscope in web/mobile dashboards.
- **Duration & Rate**:
  - Frequency: 50 Hz grid in Sri Lanka has a period $T = 20\text{ ms}$. Two mains cycles = $40\text{ ms}$.
  - Sample rate: $f_s = 3200\text{ Hz}$ ($64\text{ samples/cycle}$).
  - Array length: Exactly $128\text{ points}$ each for `voltage` and `current`.
- **Triggering Modes**:
  1. **Periodic**: Emitted every 5 seconds under normal operation.
  2. **On-Demand**: Triggered immediately when a dashboard client requests it via the `meters/{deviceId}/cmd` topic.
  3. **Event-Triggered**: Automatically triggered upon detection of a grid sag ($V_{rms} < 216\text{ V}$), surge ($V_{rms} > 244\text{ V}$), or overcurrent trip.
- **Payload Schema**: `contract/schemas/waveform.schema.json`.

---

### 3.3 `meters/{deviceId}/status` (LWT & Birth)
- **Purpose**: Tracks live device availability and hardware health.
- **QoS**: 1.
- **Retained**: **`true`**. This ensures any newly connected dashboard or backend worker immediately knows the device's state upon subscribing.
- **Last Will and Testament (LWT)**:
  Configured in the MQTT `CONNECT` packet:
  ```json
  {
    "deviceId": "A0B7651234AB",
    "online": false,
    "timestamp": "2026-10-28T01:32:00.000Z",
    "reason": "LWT_DISCONNECT"
  }
  ```
- **Birth Message**:
  Immediately upon establishing the MQTT connection, the meter publishes:
  ```json
  {
    "deviceId": "A0B7651234AB",
    "online": true,
    "timestamp": "2026-10-28T01:32:01.000Z",
    "reason": "BOOT",
    "firmwareVersion": "v1.0.4",
    "hardwareRevision": "REV_B_CEB",
    "ipAddress": "192.168.1.145",
    "wifiSsid": "Home-WiFi-2.4G",
    "wifiRssi": -58,
    "uptimeSeconds": 14,
    "freeHeapBytes": 184320,
    "sdCardMounted": true,
    "backlogRecordsPending": 0
  }
  ```
- **Payload Schema**: `contract/schemas/status.schema.json`.

---

### 3.4 `meters/{deviceId}/backlog` (SD Card Offline Recovery)
- **Purpose**: Guarantees zero data loss during Internet or Wi-Fi interruptions in Sri Lanka (e.g. power grid tripping or router restarts).
- **Mechanism**:
  1. When MQTT is disconnected, the ESP32 logs every 1 Hz reading to the micro-SD card FAT32 partition.
  2. Each record is tagged with an onboard battery-backed hardware RTC timestamp (DS3231) and a monotonic sequence number `seq`.
  3. When Wi-Fi and MQTT connectivity are restored, the meter batches offline records into chunks of 60 records ($\approx 1\text{ minute}$ of data per message) and publishes them to `meters/{deviceId}/backlog`.
- **Deduplication Strategy at Ingestion Layer**:
  The TimescaleDB table enforces a unique constraint on `(device_id, timestamp)`. Ingestion SQL uses:
  ```sql
  INSERT INTO meter_telemetry (
    time, device_id, seq, v_rms, i_rms, frequency_hz,
    p_active, q_reactive, s_apparent, pf, e_active, e_reactive, relay_state
  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
  ON CONFLICT (device_id, time) DO NOTHING;
  ```
  Once the backend processes and commits a batch, it responds on `meters/{deviceId}/cmd` with action `ACK_BACKLOG`, allowing the ESP32 to safely delete or mark those SD card blocks as cleared.
- **Payload Schema**: `contract/schemas/backlog.schema.json`.

---

### 3.5 `meters/{deviceId}/cmd` (Downlink Control)
- **Purpose**: Backend commands sent to the ESP32 meter.
- **QoS**: 1.
- **Supported Actions**:
  - `SET_RELAY`: Toggles the 16 A bistable relay (`params.relayState`: `"ON"` | `"OFF"`).
  - `REQUEST_WAVEFORM`: Instructs the meter to immediately sample and publish a 128-point waveform capture.
  - `SET_REPORT_INTERVAL`: Modifies telemetry interval (`params.reportIntervalMs`).
  - `SYNC_TIME`: Synchronizes the ESP32 internal clock and DS3231 RTC (`params.syncEpochSeconds`).
  - `ACK_BACKLOG`: Informs the meter that batch `params.ackBatchId` has been successfully persisted in TimescaleDB.
  - `TRIGGER_CALIBRATION`: Re-zeros or adjusts calibration gain registers.
  - `REBOOT`: Performs a software reboot of the ESP32.
- **Payload Schema**: `contract/schemas/cmd.schema.json`.

---

## 4. Security & Quality of Service (QoS) Rules

1. **Authentication & Authorization**:
   - Each ESP32 authenticates with the broker using standard username/password or X.509 client certificate (mTLS).
   - EMQX/Mosquitto ACL rules restrict meter clients:
     - Allow **WRITE** to `meters/${clientid}/telemetry`
     - Allow **WRITE** to `meters/${clientid}/waveform`
     - Allow **WRITE** to `meters/${clientid}/status`
     - Allow **WRITE** to `meters/${clientid}/backlog`
     - Allow **READ** only from `meters/${clientid}/cmd`
2. **Packet Sizing & MTU**:
   - 1 Hz Telemetry payload is $\approx 350\text{ bytes}$.
   - 128-point Waveform payload is $\approx 1.8\text{ KB}$.
   - Backlog batches (60 records) are capped at $\approx 18\text{ KB}$, well within default broker max packet size ($1\text{ MB}$).
