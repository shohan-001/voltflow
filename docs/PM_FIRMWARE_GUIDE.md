# VoltFlow ESP32 Firmware Handoff Guide

> **Authoritative Handoff Guide for Project Managers and Hardware Engineers**  
> VoltFlow Smart Energy Meter for Wall Outlets (University Group Project G04)  
> Engineered for the Sri Lanka National Grid (CEB / LECO · 230 V / 50 Hz)

---

## 1. Executive Summary & Hardware Reality

VoltFlow is an IoT smart energy meter retrofitted into standard 16 A single-phase wall outlets. This guide provides the complete procedure for flashing, configuring, and provisioning physical ESP32 boards for the cloud platform.

### Physical Architecture
* **Microcontroller**: ESP32 / ESP32-C3 running FreeRTOS / Arduino core.
* **Energy Metering Frontend**: **PZEM-004T v3** dedicated power monitor communicating with the ESP32 over hardware UART (`Serial2` / Modbus-RTU registers).
* **Relay Protection**: High-power switching relay controlled via transistor driver.
  * **Critical Safety Rule**: **The safe state after boot/power loss is strictly OFF** (`DEFAULT_RELAY_STATE_ON = false`). Under power restoration or brownouts, the outlet must never automatically energize connected appliances.
  * **Relay Overload Tripping**: Evaluated and executed autonomously by the firmware in real time, not by cloud commands.
* **No Waveform Capture**: The PZEM-004T dedicated ASIC calculates electrical RMS values internally; it does **not** sample or stream raw waveform point arrays. Waveform streaming and 3.2 kHz capture claims do not exist in the physical system.

---

## 2. The 9 Core Electrical Measurements

The firmware packages and streams the following 9 electrical metrics:

| # | Parameter Name | Symbol | Unit | Precision | Nominal / Safe Range |
|---|---|:---:|:---:|:---:|---|
| **1** | **RMS Voltage** | $V_{rms}$ | $\text{V}$ | 2 decimals (`0.01 V`) | $0.00$ to $320.00\text{ V}$ (Nominal $230\text{ V} \pm 6\%$) |
| **2** | **RMS Current** | $I_{rms}$ | $\text{A}$ | 3 decimals (`0.001 A`) | $0.000$ to $20.000\text{ A}$ (Rated $16\text{ A}$ max) |
| **3** | **Grid Frequency** | $f$ | $\text{Hz}$ | 2 decimals (`0.01 Hz`) | $45.00$ to $65.00\text{ Hz}$ (Nominal $50.00\text{ Hz} \pm 1\%$) |
| **4** | **Active Power** | $P$ | $\text{W}$ | 2 decimals (`0.01 W`) | $0.00$ to $4000.00\text{ W}$ (Ceiling $4000\text{ W}$) |
| **5** | **Reactive Power** | $\|Q\|$ | $\text{var}$ | 2 decimals (`0.01 var`) | $0.00$ to $4000.00\text{ var}$ (Magnitude only) |
| **6** | **Apparent Power** | $S$ | $\text{VA}$ | 2 decimals (`0.01 VA`) | $0.00$ to $5500.00\text{ VA}$ |
| **7** | **Power Factor** | $PF$ | — | 3 decimals (`0.001`) | $0.000$ to $1.000$ (Unsigned scalar) |
| **8** | **Active Energy** | $E_{active}$ | $\text{kWh}$ | 4 decimals (`0.0001 kWh`) | Cumulative monotonically increasing |
| **9** | **Reactive Energy** | $E_{reactive}$ | $\text{kVArh}$ | 4 decimals (`0.0001 kVArh`) | Cumulative monotonically increasing |

### Sri Lanka CEB / LECO Grid Statutory Excursion Limits
* **Nominal Voltage**: $230\text{ V} \pm 6\%$ ($216.2\text{ V}$ to $243.8\text{ V}$).
* **Statutory Trips**: Voltage Sag $< 207.0\text{ V}$ ($-10\%$), Voltage Surge $> 253.0\text{ V}$ ($+10\%$).
* **Nominal Frequency**: $50.00\text{ Hz} \pm 1\%$ ($49.50\text{ Hz}$ to $50.50\text{ Hz}$).
* **Socket Overload**: Continuous warning at $\ge 3,600\text{ W}$ ($90\%$ capacity), hardware trip at $\ge 4,000\text{ W}$ / $16\text{ A}$.

---

## 3. Package File Manifest & Reading Order

The handoff package contains the following structure:

```text
voltflow-firmware-pack/
├── README_FIRST.txt                   # [1] Quick start index & orientation
├── docs/
│   ├── PM_FIRMWARE_GUIDE.md           # [2] This document: primary setup guide
│   └── firmware-spec.md               # [3] Detailed hardware & wire protocol specification
├── contract/
│   └── mqtt.md                        # [4] Complete MQTT topic & JSON payload schema
├── emqx-ca.crt                        # [5] Broker Root CA Certificate (TLS 8883)
└── firmware/
    ├── voltflow_print_id/             # [6] Tool: read MAC address & print Device ID
    │   └── voltflow_print_id.ino
    └── voltflow_mqtt_bench/           # [7] Production reference bench sketch
        ├── voltflow_mqtt_bench.ino
        └── secrets.example.h          # Configuration template (rename to secrets.h)
```

---

## 4. Step-by-Step Device Provisioning Procedure

### Step 1: Derive Device ID from ESP32 MAC Address
Every meter is identified in the cloud by a **12-character lowercase hexadecimal Device ID** corresponding to the ESP32 Wi-Fi STA MAC address (e.g., `e83dc1941aa4`).

1. Open `firmware/voltflow_print_id/voltflow_print_id.ino` in Arduino IDE.
2. Select your ESP32 board and COM port.
3. Compile, flash, and open the Serial Monitor at **115200 baud**.
4. Note the output:
   ```text
   ESP32 MAC Address : E8:3D:C1:94:1A:A4
   VoltFlow Device ID: e83dc1941aa4
   ```
   *(Alternatively, in PowerShell run: `'E8:3D:C1:94:1A:A4'.Replace(':','').ToLower()`)*.

---

### Step 2: Configure EMQX Broker Authentication & ACLs
Log in to your **EMQX Cloud Serverless** deployment console:

1. **Create Device User**:
   * Navigate to **Access Control** $\rightarrow$ **Authentication**.
   * Add a new Password-based user:
     * **Username**: `meter-<id>` (e.g., `meter-e83dc1941aa4`)
     * **Password**: Generate a secure 16+ character password.
2. **Configure Strict Topic ACLs**:
   * Navigate to **Access Control** $\rightarrow$ **Authorization**.
   * Add the following **6 exact rule rows** for client `meter-<id>`.
   > [!IMPORTANT]
   > EMQX evaluates ACL rules from top to bottom. Enter the Deny rules **first** so they fall to the bottom of the list, ensuring specific Allow permissions take precedence:

   | Action | Permission | Topic |
   |---|:---:|---|
   | **Publish** | `Allow` | `meters/<id>/telemetry` |
   | **Publish** | `Allow` | `meters/<id>/status` |
   | **Publish** | `Allow` | `meters/<id>/relay/state` |
   | **Subscribe** | `Allow` | `meters/<id>/cmd/relay` |
   | **Publish** | `Deny` | `#` |
   | **Subscribe** | `Deny` | `#` |

---

### Step 3: Populate Local Configuration (`secrets.h`)
1. In `firmware/voltflow_mqtt_bench/`, copy `secrets.example.h` to `secrets.h`:
   ```powershell
   Copy-Item secrets.example.h secrets.h
   ```
2. Open `secrets.h` and configure:
   * `WIFI_SSID` & `WIFI_PASSWORD`: Your 2.4 GHz local Wi-Fi credentials.
   * `MQTT_HOST`: Your EMQX Serverless host (e.g., `u188a222.ala.asia-southeast1.emqxsl.com`).
   * `MQTT_PORT`: `8883` (MQTTS with TLS).
   * `MQTT_USER`: `""` (leave empty to automatically derive `meter-<id>`, or set explicitly).
   * `MQTT_PASS`: The password created in Step 2.
   * `MQTT_CA_CERT`: Paste the contents of `emqx-ca.crt` inside the `R"EOF(...)EOF"` block.

---

### Step 4: Development Override (`DEVICE_ID_OVERRIDE`)

In `secrets.example.h`, an optional development setting is provided:

```cpp
#define DEVICE_ID_OVERRIDE ""
```

* **Default Behavior** (empty `""`): The firmware automatically reads the physical ESP32 MAC address and derives the 12-hex ID at runtime.
* **When Non-Empty** (e.g., `#define DEVICE_ID_OVERRIDE "e83dc1941aa4"`): The sketch bypasses MAC reading and adopts the specified ID.
* **Startup Banner Warning**: When an override is active, the sketch prints a loud startup warning to the Serial Monitor:
  ```text
  **************************************************
    DEVICE ID OVERRIDE ACTIVE: development only
    Override ID: e83dc1941aa4
    WARNING: Two devices must never use the same ID!
  **************************************************
  ```
> [!WARNING]
> **Temporary Development Measure Only**  
> `DEVICE_ID_OVERRIDE` exists solely for bench testing when swapping hardware without reprovisioning cloud accounts. **Two physical devices must never use the same Device ID simultaneously**; doing so causes conflicting MQTT sessions, duplicate LWT disconnections, and fragmented telemetry streams.

---

### Step 5: Compile, Flash & Verification

1. Install required Arduino libraries via Library Manager:
   * `PubSubClient` by Nick O'Leary (v2.8)
   * `ArduinoJson` by Benoit Blanchon (v7.x or v6.21.x)
   * ESP32 Board Core (v2.0.14 or v3.x)
2. Open `firmware/voltflow_mqtt_bench/voltflow_mqtt_bench.ino`.
3. Select your ESP32 board and upload the sketch.
4. Open the Serial Monitor (**115200 baud**). You should observe:
   * Wi-Fi connection and IPv4 assignment.
   * NTP clock synchronization (required for TLS certificate validity).
   * TLS handshake and MQTT connection to port 8883.
   * Retained status publish: `meters/<id>/status` $\rightarrow$ `"online"`.
   * 1–2 s telemetry stream to `meters/<id>/telemetry`.
   * Relay state confirmed as `OFF`.

---

## 6. Web Dashboard Registration & Live End-to-End Testing

In VoltFlow, user accounts are mediated by physical device claim codes. An account cannot be created without a valid physical meter claim code.

### Step 1: Obtain Claim Code from Lead
The team lead runs the CLI tool in their secure terminal:
```bash
npm run register-device -- --id <deviceId> --name "Lab Bench Outlet"
```
The script outputs an 11-character claim code (e.g., `4M6K8-9PQ2Z`).

### Step 2: Register on the Web Dashboard
1. Open **`https://voltflow.isharaka.tech/register`** (or `http://localhost:5173/register`).
2. Enter:
   * **Full Name**: Hardware Engineer's name
   * **Email**: User email
   * **Password**: Secure password
   * **Device ID**: 12-character hex ID (e.g. `e83dc1941aa4`)
   * **Claim Code**: The 11-character code provided by the lead
3. Submit the registration. The backend verifies the cryptographic hash against `device_secrets`, creates the user in Supabase Auth, and assigns ownership of the device.

### Step 3: Verify Live Operations
1. Log in at `https://voltflow.isharaka.tech/login`.
2. Verify live metrics: Voltage ~230 V, Frequency ~50 Hz, and Current ~0.000 A.
3. Toggle the relay switch on the dashboard:
   * Physical blue LED on GPIO 2 illuminates.
   * Telemetry jumps to ~1200 W active power.
4. Unplug the ESP32: verify that the dashboard locks to **Offline** within 30–45 seconds via broker Last Will (LWT).

---

## 7. Troubleshooting & Operational Rules

1. **Silent Drops on ACL Mismatch**:
   EMQX Serverless drops unauthorized MQTT packets silently without disconnecting the client. If the device connects but no telemetry appears in the dashboard, verify that the username in EMQX matches `meter-<id>` and the `Publish Allow meters/<id>/telemetry` rule exists.
2. **NTP Clock Synchronization**:
   TLS certificate verification fails immediately if the ESP32 clock is before 2024. The sketch automatically syncs time via pool.ntp.org before initiating the TLS handshake. Ensure UDP port 123 is not blocked by your firewall.
3. **No Retained Commands**:
   Relay commands from the cloud (`meters/<id>/cmd/relay`) are published with `retain = false`. If the meter is offline when a user triggers a relay switch, the command will time out after 4 seconds and will **not** execute upon reconnection.
4. **Strict Command Validation**:
   The firmware only accepts exact ASCII `"ON"` or `"OFF"` payloads. Any unexpected byte sequence is rejected without modifying the relay hardware.
5. **Never Commit `secrets.h`**:
   The file `secrets.h` is ignored by Git. Never commit, email, or transmit plain passwords or private keys.
