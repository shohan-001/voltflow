# VoltFlow Firmware & Hardware Bench Test Guide

This directory contains the firmware reference implementations for the **VoltFlow Smart Energy Meter**.

- [`voltflow_mqtt_bench/`](file:///d:/Projects/Creative%20Design/firmware/voltflow_mqtt_bench/): Standalone test sketch that simulates telemetry readings (no PZEM-004T hardware needed) to test physical ESP32 Wi-Fi, TLS 1.2/1.3 connection on port 8883, EMQX Cloud Serverless broker CA certificate verification, Last Will & Testament (LWT), bidirectional relay control, and live dashboard ingestion.

---

## 1. Prerequisites & Arduino IDE Setup

### Board Package Installation
1. Open **Arduino IDE 2.x**.
2. Go to **File -> Preferences** (or **Arduino IDE -> Settings** on macOS).
3. In **Additional boards manager URLs**, add:
   ```text
   https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json
   ```
4. Open **Tools -> Board -> Boards Manager...**, search for `esp32` by **Espressif Systems**, and install version **`>= 2.0.14`** (or `3.x`).
5. Select your board under **Tools -> Board -> esp32 -> ESP32 Dev Module** (or your specific ESP32 board, e.g., NodeMCU-32S, ESP32-WROOM-32).
6. Recommended board settings:
   - **Upload Speed**: `921600` (or `115200` if upload fails)
   - **Flash Frequency**: `80MHz`
   - **Partition Scheme**: `Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)`
   - **Core Debug Level**: `None` (or `Info` for low-level TLS debugging)

### Required Libraries
Install the following libraries using **Tools -> Manage Libraries...**:
| Library | Recommended Version | Author | Purpose |
|---|---|---|---|
| **PubSubClient** | `2.8.0` | Nick O'Leary | MQTT client over TLS socket |
| **ArduinoJson** | `6.21.5` or `7.x` | Benoit Blanchon | JSON serialization of telemetry |

*(Built-in ESP32 core libraries `WiFi`, `WiFiClientSecure`, `time`, and `esp_mac` are included automatically with the ESP32 board package).*

---

## 2. Configuration (`secrets.h`)

> [!CAUTION]
> **Never commit real credentials, passwords, or certificate files to Git.**  
> `secrets.h` is explicitly git-ignored in the root `.gitignore`.

1. Navigate to the bench sketch folder:
   ```bash
   cd firmware/voltflow_mqtt_bench
   ```
2. Copy [`secrets.example.h`](file:///d:/Projects/Creative%20Design/firmware/voltflow_mqtt_bench/secrets.example.h) to `secrets.h`:
   ```bash
   cp secrets.example.h secrets.h
   ```
3. Open `secrets.h` and configure:
   - **`WIFI_SSID` / `WIFI_PASSWORD`**: Your local 2.4 GHz Wi-Fi credentials (ESP32 does not support 5 GHz Wi-Fi).
   - **`MQTT_HOST`**: Your EMQX Cloud Serverless broker endpoint (found in EMQX Cloud Console -> Deployment Overview -> Connection Info).
   - **`MQTT_PORT`**: `8883` (MQTTS).
   - **`MQTT_PASS`**: The device password configured under EMQX Console -> **Access Control -> Authentication**.
   - **`MQTT_USER`**: Leave empty (`""`) to auto-derive `"meter-" + deviceId` at boot, or specify the exact user provisioned in EMQX.
   - **`MQTT_CA_CERT`**: Paste the broker CA certificate downloaded from the EMQX Cloud console.

### How to Obtain the EMQX Cloud Broker CA Certificate:
1. Log in to your **EMQX Cloud Console**.
2. Select your deployment (e.g. Serverless Asia-Pacific / Singapore).
3. In the **Deployment Overview**, locate **Connection Information**.
4. Click **CA Certificate Download** (or view certificate PEM).
5. Open the downloaded certificate file in a text editor, copy everything from `-----BEGIN CERTIFICATE-----` to `-----END CERTIFICATE-----`, and paste it into `secrets.h` between `R"EOF(` and `)EOF"`.
6. **Do NOT** use generic certificates from Let's Encrypt or DigiCert unless instructed by your broker.

---

## 3. Expected Serial Monitor Output

Open **Tools -> Serial Monitor** and set baud rate to **`115200`**. You should see:

```text
==================================================
  VoltFlow Smart Energy Meter - MQTT Bench v1.0   
==================================================
[VoltFlow] Derived Device ID : 700414436564
[VoltFlow] MQTT Client ID    : voltflow-700414436564
[VoltFlow] MQTT Username     : meter-700414436564
[VoltFlow] Initial Relay     : OFF (Safe default)
[VoltFlow] Connecting to Wi-Fi SSID: MyHomeWiFi
[VoltFlow] NTP clock synchronized: 2026-11-11 05:15:20 UTC
[VoltFlow] Attempting TLS MQTT connection to xxxxxxxx.emqx.cloud:8883
[VoltFlow] MQTT TLS connected successfully!
[VoltFlow] Subscribed to command topic: meters/700414436564/cmd/relay
[VoltFlow Status] Uptime: 10s | WiFi: Connected (-58 dBm) | MQTT: Connected | Relay: OFF | Seq: 5
```

When an actuation command is sent from the backend or debug client:
```text
[VoltFlow] Relay command accepted: ON
[VoltFlow Status] Uptime: 20s | WiFi: Connected (-58 dBm) | MQTT: Connected | Relay: ON | Seq: 10
```

When an invalid command payload is received:
```text
[VoltFlow] Ignored command on cmd/relay: invalid payload (must be strictly ON or OFF)
```

---

## 4. End-to-End Test Verification Checklist

Follow these 7 verification steps to validate the hardware and cloud integration:

- [ ] **1. Online Birth Status & Retention**
  - Connect your ESP32. In an MQTT client (MQTTX, Mosquitto CLI, or backend simulator) subscribe to `meters/+/status`.
  - Verify that `meters/<deviceId>/status` arrives with payload `"online"` and `retained: true`.
- [ ] **2. Live Telemetry Stream**
  - Using credentials for the administrative `pm-debug` user, subscribe to `meters/#`.
  - Verify that `meters/<deviceId>/telemetry` publishes valid JSON every 2 seconds with `device_id`, timestamp, voltage ~230V, and current `0.000` (while relay is OFF).
  - Verify that the serialized payload is compact (<350 bytes).
- [ ] **3. Relay Actuation Commands**
  - Publish payload `"ON"` (exact string, no trailing newline) to `meters/<deviceId>/cmd/relay` at QoS 1.
  - Verify that the onboard LED (GPIO 2) turns ON.
  - Verify that `meters/<deviceId>/relay/state` immediately publishes `"ON"` (retained).
  - Verify that telemetry now reports current ~5.2 A, active power ~1200 W, and power factor ~0.995.
  - Publish `"OFF"` to `meters/<deviceId>/cmd/relay` and verify that the LED turns OFF and power drops to 0.
- [ ] **4. Invalid Command Rejection**
  - Publish arbitrary strings (e.g., `"TOGGLE"`, `"on"`, `"{}"`, `"1"`) to `meters/<deviceId>/cmd/relay`.
  - Verify that the Serial monitor logs `Ignored command` without printing the payload, and that relay state and pin remain unchanged.
- [ ] **5. Abrupt Disconnection & Last Will (LWT)**
  - Unplug the USB cable or power supply from the ESP32 abruptly.
  - Wait for the MQTT keepalive window (approximately 30 to 45 seconds).
  - Verify that the broker automatically publishes `"offline"` to `meters/<deviceId>/status` (retained).
- [ ] **6. Broker ACL Enforcement (Silent Drops)**
  - Attempt to publish from the device to an unauthorized topic (e.g. `meters/other_device/telemetry` or `admin/test`).
  - Verify that EMQX ACL silently drops the packet without disconnecting the socket.
- [ ] **7. Web Dashboard Ingestion & Signup**
  - Register the device in the VoltFlow backend/database using its derived 12-hex MAC:
    ```bash
    npm run register-device -- --id <deviceId> --name "Living Room Outlet" --confirm-project <project-ref>
    ```
  - Open the web dashboard (`http://localhost:5173/register`), enter the device ID and the claim code generated by the script, and verify that the dashboard switches to the device and displays live 230V readings.

---

## 5. Troubleshooting Common Issues

| Symptom | Cause | Solution |
|---|---|---|
| `MQTT connection failed, state: -3` | TLS handshake failure | 1. Ensure `MQTT_CA_CERT` in `secrets.h` matches the exact CA PEM downloaded from the EMQX Cloud console.<br>2. Ensure system time is synchronized via NTP. Certificate validation fails if the year is 1970.<br>3. Check that port is `8883`. |
| `MQTT connection failed, state: 4` | Bad username or password | Confirm that username is `meter-<deviceId>` and password matches the entry in EMQX Console -> Access Control -> Authentication. |
| `MQTT connection failed, state: 5` | Broker ACL unauthorized | Check EMQX Console -> Access Control -> Authorization. Ensure rule allows client ID `voltflow-<deviceId>` or user `meter-<deviceId>` to access `meters/<deviceId>/#`. |
| Connected, but no telemetry arrives in client | Silently dropped by broker | EMQX silently discards publishes if the topic does not match the ACL allow list. Ensure `topicTelemetry` is `meters/<deviceId>/telemetry`. |
| Serial logs restart repeatedly | Brownout detector triggered | ESP32 Wi-Fi bursts draw up to 500 mA. Use a stable 5V / 1A+ USB power source and a short, high-quality USB cable. |
