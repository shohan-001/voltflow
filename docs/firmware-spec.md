# VoltFlow ESP32 Firmware Specification

**Target Hardware**: ESP32 DevKit v1 + PZEM-004T v3 (UART 9600 baud) + DS3231 RTC (I2C) + MicroSD SPI + 16A Latching Relay (GPIO)  
**Environment**: Arduino IDE / PlatformIO (`esp32` Arduino core)  
**Audience**: ESP32 Firmware Engineer  

---

## 1. Overview & Architecture

VoltFlow meters AC mains power at standard Sri Lankan wall outlets ($230\text{ V}$, $50\text{ Hz}$, up to $16\text{ A}$ / $4000\text{ W}$).

The ESP32 reads measurements from the PZEM-004T v3 module once per second, stamps the reading with epoch time from the DS3231 RTC, derives apparent and reactive power locally, and publishes a JSON payload over an **encrypted TLS MQTT connection (Port 8883)** to a private broker. The meter also subscribes to a dedicated relay command topic to actuate the physical relay.

```
+--------------------------------------------------------------------+
|                             ESP32                                  |
|                                                                    |
|  [PZEM-004T v3] --- UART2 (9600 8N1) -----> Read V, I, P, f, PF, E |
|  [DS3231 RTC]   --- I2C (SDA/SCL) --------> Read UTC Epoch (ts)    |
|  [Latching Relay] - GPIO (Pulse/Hold) ----> Drive / Sense Relay    |
|  [MicroSD Card] --- SPI (CS/MOSI/MISO/CLK)-> Offline CSV (Phase 2) |
+---------------------------------+----------------------------------+
                                  |
                                  | MQTTS (TLS 8883) via WiFiClientSecure
                                  v
                  Private MQTT Broker (Port 8883)
```

---

## 2. MQTT Topic Catalog & Wire Payloads

All topics are namespaced under `meters/{deviceId}/` where `deviceId` is the **lowercase 12-character hex MAC address without colons** (e.g. `a0b7651234ab`).

| Topic | Direction | QoS | Retain | Payload Format | Description |
|---|:---:|:---:|:---:|---|---|
| `meters/{deviceId}/telemetry` | Publish | **0** | `false` | JSON (snake_case) | 1 Hz continuous electrical measurements. |
| `meters/{deviceId}/status` | Publish | **1** | **`true`** | Raw string (`"online"` / `"offline"`) | LWT ("offline", QoS 1 retained), Birth ("online"), and 10 s periodic retained `"online"` heartbeat. |
| `meters/{deviceId}/relay/state` | Publish | **0** | **`true`** | Raw string (`"ON"` / `"OFF"`) | Retained physical relay state (QoS 0; PubSubClient publishes QoS 0). |
| `meters/{deviceId}/cmd/relay` | Subscribe | **1** | `false` | Raw string (`"ON"` / `"OFF"`) | Downlink relay control command from Fastify backend (device subscribes QoS 1). |

### 2.1 Telemetry JSON Wire Payload (`meters/{deviceId}/telemetry`)
Published every 1,000 ms using QoS 0. Keys **must be snake_case**:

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

#### Field Explanations:
- `device_id` *(string)*: Lowercase 12-hex MAC address (e.g. `"a0b7651234ab"`).
- `ts` *(integer)*: UTC Unix epoch seconds. Read from DS3231 RTC (`now.unixtime()`).  
  *Best Practice Recommendation:* When Wi-Fi is connected, synchronize the internal time with NTP (e.g., `configTime(0, 0, "pool.ntp.org")`) and update the DS3231 RTC periodically so RTC drift is corrected. Fall back to the DS3231 RTC if NTP is unreachable. Note: The backend treats server arrival time as authoritative and will not discard readings if the device clock is uncalibrated.
- `seq` *(integer)*: 32-bit unsigned integer counter, incremented by 1 on every publish.
- `voltage` *(float)*: RMS Volts from PZEM (`pzem.voltage()`).
- `current` *(float)*: RMS Amperes from PZEM (`pzem.current()`).
- `frequency` *(float)*: Mains frequency in Hz from PZEM (`pzem.frequency()`).
- `active_power` *(float)*: Real power in Watts from PZEM (`pzem.power()`).
- `apparent_power` *(float)*: Apparent power in VA, calculated as:  
  $$S = \text{voltage} \times \text{current}$$
- `reactive_power` *(float)*: Reactive power in var (strictly magnitude-only), calculated as:  
  $$Q = \sqrt{\max\left(0.0,\; S^2 - P^2\right)}$$  
  *(Note: PZEM cannot measure phase angle lead/lag; Q is always $\ge 0$ and must never be labelled with a sign or as "inductive/capacitive")*.
- `power_factor` *(float)*: Unsigned power factor magnitude from PZEM (`pzem.pf()`, $0.00$ to $1.00$).
- `active_energy` *(float)*: Cumulative active energy in kWh from PZEM (`pzem.energy()`).
- `reactive_energy` *(float)*: Cumulative reactive energy in kVARh, integrated locally:  
  $$\text{reactive\_energy} += Q \times \frac{\Delta t}{3600 \times 1000}$$
- `relay` *(string)*: `"ON"` if relay is closed/powered, `"OFF"` if load disconnected.
- `rssi` *(integer, optional)*: WiFi signal strength from `WiFi.RSSI()`.

### 2.2 Ingestion Architecture & Backend Contract Rules
- **Rate & Database Sampling**: Microcontroller publishes at **1 Hz (every 1000 ms, QoS 0)**. The Fastify cloud backend broadcasts this 1 Hz stream live to WebSocket dashboard subscribers, while staging and persisting **one sample every 5 seconds (5000 ms)** to the PostgreSQL `readings_raw` table to conserve database write IOPS and storage.
- **Authoritative Timestamping**: The device RTC epoch (`ts`) is stored in `device_ts` for sequence and synchronization analysis, but canonical storage queries use the server's authoritative receive timestamp (`received_at`). Readings with clock drift or uninitialized RTC are never rejected.
- **Broker Security & Multi-Tenant Defenses (e.g. HiveMQ Cloud Serverless)**:
  - Strict TLS verification (`WiFiClientSecure` with root CA certificate) is mandatory on port 8883.
  - Fastify cross-validates `device_id` within the JSON body against the topic `{deviceId}`; mismatched packets are discarded.
  - Payloads exceeding 2 KB are rejected at the ingestion boundary.
  - Unregistered device MACs are dropped by the backend cache gate.
  - Downlink relay commands (`meters/{deviceId}/cmd/relay`) must be accepted only from the authorized backend controller (future revisions may enforce Ed25519 or HMAC signatures).

---

## 3. Checklist of Changes for Existing Sketch

### Step 1: Derive `deviceId` Dynamically from Hardware MAC
Do not hardcode device IDs. Derive the lowercase 12-hex string at `setup()`:

```cpp
String getDeviceId() {
  uint8_t mac[6];
  WiFi.macAddress(mac);
  char buf[13];
  snprintf(buf, sizeof(buf), "%02x%02x%02x%02x%02x%02x",
           mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
  return String(buf);
}

// Global variables
String deviceId;
String topicTelemetry;
String topicStatus;
String topicRelayState;
String topicCmdRelay;

void setupTopics() {
  deviceId = getDeviceId();
  topicTelemetry  = "meters/" + deviceId + "/telemetry";
  topicStatus     = "meters/" + deviceId + "/status";
  topicRelayState = "meters/" + deviceId + "/relay/state";
  topicCmdRelay   = "meters/" + deviceId + "/cmd/relay";
}
```

### Step 2: Migrate Secrets to a Git-Ignored `secrets.h`
Create a `secrets.h` file and add it to `.gitignore`. VoltFlow connects to a managed MQTT broker over TLS port 8883 (currently EMQX Cloud Serverless, Asia-Pacific region).

```cpp
// secrets.h (DO NOT COMMIT TO GIT)
#pragma once

const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// EMQX Cloud Serverless broker endpoint (port 8883 with TLS)
const char* MQTT_HOST     = "your-broker.emqx.cloud";
const int   MQTT_PORT     = 8883;

// Username format is strictly "meter-" + deviceId (e.g. "meter-a0b7651234ab")
// Password is the device-specific secret provisioned during flashing
const char* MQTT_USER     = "meter-a0b7651234ab";
const char* MQTT_PASS     = "DEVICE_PRESHARED_TOKEN_HERE";

// Telemetry publish interval in milliseconds.
// EMQX Cloud free tier provides 1 GB/month quota (~80,000 to 100,000 messages/day across all devices).
// Default is 1000 ms (1 s); recommended 2000 ms (2 s) for production deployments under free tier.
const unsigned long PUBLISH_INTERVAL_MS = 2000;

// Root CA Certificate: Use the CA certificate file downloaded from the broker console
// (EMQX deployment overview, CA Certificate download). Do NOT use a certificate from another provider.
// Put the PEM text into your git-ignored secrets header as a raw string literal
// (e.g. const char* MQTT_CA_CERT = R"EOF( ...paste PEM... )EOF";) and call setCACert(MQTT_CA_CERT)
// on the secure client. Never use setInsecure().
const char* MQTT_CA_CERT = R"EOF(
[...paste CA PEM from EMQX broker console...]
)EOF";
```

### Step 2.1: The Three Device Provisioning Assets
Every physical meter deployed requires three prerequisites configured across the ecosystem:
1. **EMQX MQTT User & ACLs**: An MQTT user `meter-<deviceId>` created in EMQX Cloud with the following exact ACL rules (order matters: first match wins):
   - `publish` ALLOW `meters/<deviceId>/telemetry`
   - `publish` ALLOW `meters/<deviceId>/status`
   - `publish` ALLOW `meters/<deviceId>/relay/state`
   - `subscribe` ALLOW `meters/<deviceId>/cmd/relay`
   - `publish` DENY `#`
   - `subscribe` DENY `#`
2. **Database Device Record & Claim Code**: A row in Supabase `devices` (`id`, `name`, `claim_code_hash`).
3. **User Accounts & Device Memberships**: One or more user accounts in Supabase Auth linked via `device_memberships` in `approved` status.

### Step 3: Switch to Secure TLS (`WiFiClientSecure` on Port 8883)
Replace plain `WiFiClient` with `WiFiClientSecure` and load the broker CA certificate downloaded from the console. **Never use `setInsecure()` in production.**

```cpp
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include "secrets.h"

WiFiClientSecure tlsClient;
PubSubClient mqttClient(tlsClient);

void setupMqtt() {
  tlsClient.setCACert(MQTT_CA_CERT);
  mqttClient.setServer(MQTT_HOST, MQTT_PORT);
  mqttClient.setCallback(onMqttMessage);
  mqttClient.setBufferSize(512); // Ensure buffer fits JSON payload
}
```

> [!TIP]
> **TLS & Connectivity Troubleshooting**:
> If TLS fails or messages are not arriving:
> - **Device Clock & NTP**: Certificate validation strictly requires an accurate date and time; if the ESP32 clock is uninitialized (e.g. Unix epoch 0), verification will fail. Synchronize time via NTP (`configTime()`) before opening the TLS connection.
> - **Console CA Certificate**: Ensure the CA file is the exact one downloaded from the broker console (EMQX deployment overview, CA Certificate download). Do NOT use a certificate from another provider or generic web root store.
> - **Port**: Ensure port `8883` is used (mandatory for MQTTS).
> - **Credentials**: Confirm that username (`meter-<deviceId>`) and password match the broker user configured in EMQX Access Control.
> - **Silent Drops on ACL Rejection**: The broker silently drops publishes to unauthorized topics without closing the socket. A symptom of "connected but no data" usually indicates a topic mismatch or an omitted ACL allow rule.

### Step 4: Configure Clean Session, Last Will (LWT), Birth, and Relay State
Firmware **must connect with a CLEAN SESSION** (`cleanSession = true`) so that stale offline command queues are not replayed on reconnection.
When calling `mqttClient.connect()`, set the LWT on `meters/{deviceId}/status` with payload `"offline"` (retained):

```cpp
void connectMqtt() {
  while (!mqttClient.connected()) {
    // Requirements:
    // 1. Clean Session: true (default for PubSubClient connect; ensure clean session flag is active)
    // 2. LWT on meters/{deviceId}/status (QoS 1, retain=true, payload="offline")
    // connect(clientId, username, password, willTopic, willQos, willRetain, willPayload)
    if (mqttClient.connect(deviceId.c_str(),
                           deviceId.c_str(),
                           MQTT_PASS,
                           topicStatus.c_str(),
                           1,
                           true,
                           "offline")) {
      // 1. Publish retained Birth status (QoS 0 with retain=true)
      mqttClient.publish(topicStatus.c_str(), "online", true);

      // 2. Publish retained current Relay state (QoS 0 with retain=true; PubSubClient limitation)
      const char* rState = digitalRead(PIN_RELAY_SENSE) ? "ON" : "OFF";
      mqttClient.publish(topicRelayState.c_str(), rState, true);

      // 3. Subscribe to Downlink Relay commands strictly at QoS 1
      mqttClient.subscribe(topicCmdRelay.c_str(), 1);
    } else {
      delay(2000);
    }
  }
}

// Call periodically inside loop() while connected to MQTT:
// Publishes a retained "online" heartbeat every 10 seconds so the backend
// keeps lastSeenAt fresh even if telemetry pauses (no ACL change needed:
// meters/<deviceId>/status is already allowed for publish).
unsigned long lastStatusHeartbeatMs = 0;
void maintainStatusHeartbeat() {
  unsigned long nowMs = millis();
  if (mqttClient.connected() && (nowMs - lastStatusHeartbeatMs >= 10000UL)) {
    lastStatusHeartbeatMs = nowMs;
    mqttClient.publish(topicStatus.c_str(), "online", true);
  }
}
```

### Step 5: Strict Validation of Downlink Relay Commands
**Crucial Relay Command Safety Rules**:
1. **Never use retained commands**: Downlink commands on `meters/{deviceId}/cmd/relay` are published with `retain: false`. Firmware must never process or persist retained command frames.
2. **Strict Payload Whitelist**: Actuate the physical relay **only** if the incoming command is strictly and exactly ASCII `"ON"` or `"OFF"`. Any other payload (malformed strings, JSON objects, unrecognized commands like `"TOGGLE"` or `"RESTART"`) **must be completely ignored without crashing or changing state**.

```cpp
void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  String topicStr = String(topic);
  String message = "";
  for (unsigned int i = 0; i < length; i++) {
    message += (char)payload[i];
  }
  message.trim();

  if (topicStr == topicCmdRelay) {
    if (message == "ON") {
      setRelayState(true);
      mqttClient.publish(topicRelayState.c_str(), "ON", true);
    } else if (message == "OFF") {
      setRelayState(false);
      mqttClient.publish(topicRelayState.c_str(), "OFF", true);
    } else {
      // Ignore invalid payloads safely without crashing or toggling
      Serial.printf("[Relay] Ignored invalid command payload: %s\n", message.c_str());
    }
  }
}
```

### Step 6: Synchronize RTC via NTP & Add `device_id`, `ts`, `seq`, `relay`, `rssi` to JSON

**NTP Time Sync Recommendation**:
When Wi-Fi connects, synchronize the ESP32's system clock with an NTP server and calibrate the DS3231 RTC to minimize local drift. If Wi-Fi or NTP is temporarily unavailable, fall back to reading the DS3231 RTC:

```cpp
#include <time.h>

void syncNtpTime() {
  configTime(0, 0, "pool.ntp.org", "time.nist.gov"); // UTC 0 offset
  struct tm timeinfo;
  if (getLocalTime(&timeinfo, 5000)) {
    time_t nowEpoch;
    time(&nowEpoch);
    rtc.adjust(DateTime(nowEpoch)); // Update DS3231 RTC to authoritative UTC
    Serial.println("[RTC] Synchronized DS3231 with NTP UTC");
  } else {
    Serial.println("[RTC] NTP sync failed; using onboard DS3231 fallback");
  }
}
```

In the 1 Hz publish loop, read epoch seconds and serialize:

```cpp
#include <ArduinoJson.h>
#include <RTClib.h>

RTC_DS3231 rtc;
uint32_t seqCounter = 0;

void publishTelemetry() {
  DateTime now = rtc.now();
  float v = pzem.voltage();
  float i = pzem.current();
  float p = pzem.power();
  float f = pzem.frequency();
  float pf = pzem.pf();
  float eActive = pzem.energy();

  if (isnan(v)) return; // Skip if PZEM read failed

  float s = v * i;
  float diff = (s * s) - (p * p);
  float q = (diff > 0.0f) ? sqrt(diff) : 0.0f;

  StaticJsonDocument<384> doc;
  doc["device_id"]      = deviceId;
  doc["ts"]             = now.unixtime(); // UTC epoch seconds
  doc["seq"]            = seqCounter++;
  doc["voltage"]        = round(v * 10.0f) / 10.0f;
  doc["current"]        = round(i * 1000.0f) / 1000.0f;
  doc["frequency"]      = round(f * 10.0f) / 10.0f;
  doc["active_power"]   = round(p * 10.0f) / 10.0f;
  doc["apparent_power"] = round(s * 10.0f) / 10.0f;
  doc["reactive_power"] = round(q * 10.0f) / 10.0f;
  doc["power_factor"]   = round(pf * 100.0f) / 100.0f;
  doc["active_energy"]  = eActive;
  doc["reactive_energy"]= reactiveEnergyKvarh;
  doc["relay"]          = currentRelayState ? "ON" : "OFF";
  doc["rssi"]           = WiFi.RSSI();

  char outBuf[384];
  serializeJson(doc, outBuf);
  mqttClient.publish(topicTelemetry.c_str(), outBuf, false);
}
```

---

## 4. What NOT to Change

1. **Do NOT implement raw ADC waveform sampling**: PZEM-004T v3 communicates over 9600-baud serial Modbus and cannot output instantaneous point arrays. Keep sampling the standard PZEM registers.
2. **Do NOT attempt to guess current lead/lag polarity**: Without an external zero-crossing comparator hardware circuit, power factor is unsigned ($0.00$ to $1.00$) and reactive power is magnitude-only ($Q \ge 0$).
3. **Do NOT connect directly to cloud WebSockets**: The ESP32 communicates exclusively over TLS MQTT. Cloud distribution to web/mobile clients is handled by the Fastify backend service.
4. **Do NOT change PZEM UART Baud Rate**: Leave hardware Serial2 at 9600 baud, 8N1 as required by PZEM-004T v3.
5. **Do NOT change PZEM Modbus register reading order**: Reading Voltage, Current, Power, Energy, Frequency, PF via `pzem.voltage()`, etc., remains identical.

---

## 5. Verification & Acceptance Tests with Mosquitto CLI

Run these tests from a terminal using standard Mosquitto command-line tools to verify your firmware before deploying.

Replace `a0b7651234ab` with your meter's real MAC address, and provide your broker's root CA certificate.

### Test 1: Verify Birth and Retained Status
Subscribe to the status topic:
```bash
mosquitto_sub -h broker.smartmeter.ceb.lk -p 8883 \
  --cafile ca.crt -u test_listener -P test_password \
  -t "meters/a0b7651234ab/status" -v
```
**Expected Output**:
```text
meters/a0b7651234ab/status online
```

### Test 2: Verify 1 Hz Telemetry Stream (snake_case JSON)
Subscribe to telemetry:
```bash
mosquitto_sub -h broker.smartmeter.ceb.lk -p 8883 \
  --cafile ca.crt -u test_listener -P test_password \
  -t "meters/a0b7651234ab/telemetry" -v
```
**Expected Output (every 1 second)**:
```text
meters/a0b7651234ab/telemetry {"device_id":"a0b7651234ab","ts":1762476900,"seq":10,"voltage":230.2,"current":0.000,"frequency":50.0,"active_power":0.0,"apparent_power":0.0,"reactive_power":0.0,"power_factor":1.0,"active_energy":0.001,"reactive_energy":0.000,"relay":"ON","rssi":-58}
```

### Test 3: Verify Downlink Relay Switching & Retained Feedback
1. In one terminal, monitor the relay state topic:
   ```bash
   mosquitto_sub -h broker.smartmeter.ceb.lk -p 8883 \
     --cafile ca.crt -u test_listener -P test_password \
     -t "meters/a0b7651234ab/relay/state" -v
   ```
2. In a second terminal, send an `OFF` command:
   ```bash
   mosquitto_pub -h broker.smartmeter.ceb.lk -p 8883 \
     --cafile ca.crt -u test_controller -P test_password \
     -t "meters/a0b7651234ab/cmd/relay" -m "OFF" -q 1
   ```
3. Observe physical relay click and verify topic output:
   ```text
   meters/a0b7651234ab/relay/state OFF
   ```
4. Send an `ON` command:
   ```bash
   mosquitto_pub -h broker.smartmeter.ceb.lk -p 8883 \
     --cafile ca.crt -u test_controller -P test_password \
     -t "meters/a0b7651234ab/cmd/relay" -m "ON" -q 1
   ```
5. Observe physical relay click and verify topic output:
   ```text
   meters/a0b7651234ab/relay/state ON
   ```

### Test 4: Verify Last Will and Testament (Ungraceful Disconnect)
1. Subscribe to status topic:
   ```bash
   mosquitto_sub -h broker.smartmeter.ceb.lk -p 8883 \
     --cafile ca.crt -u test_listener -P test_password \
     -t "meters/a0b7651234ab/status" -v
   ```
2. Unplug the ESP32 USB power without sending a disconnect packet.
3. Within the broker's keep-alive window (typically $\le 30\text{ seconds}$), verify the broker publishes:
   ```text
   meters/a0b7651234ab/status offline
   ```
