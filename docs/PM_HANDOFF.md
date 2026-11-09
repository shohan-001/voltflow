# VoltFlow ESP32 Firmware Handoff Guide

This guide is for firmware engineers flashing and bringing up the physical ESP32 smart meter hardware. It summarizes network, authentication, and communication requirements. For full wire payload schemas and electrical specifications, refer to [firmware-spec.md](./firmware-spec.md).

---

## 1. Device Provisioning Parameter Template

Copy this table into your private secure lab notes when provisioning each physical device:

| Parameter | Value | Description |
|---|---|---|
| **Device ID (`<id>`)** | `aabbccddeeff` | 12 lowercase hex characters derived from WiFi MAC |
| **Claim Code** | `XXXXX-XXXXX` | 10-char alphanumeric base32 code (displayed **ONCE** at registration) |
| **WiFi SSID** | `...` | Local 2.4 GHz 802.11 b/g/n network SSID |
| **WiFi Password** | `...` | WPA2 Pre-Shared Key |
| **EMQX Broker Host** | `...emqxsl.cn` / `...emqx.cloud` | TLS broker hostname |
| **EMQX Broker Port** | `8883` | MQTTS port with TLS 1.2+ encryption |
| **EMQX Username** | `meter-<id>` | Dedicated device MQTT username |
| **EMQX Password** | `...` | Strong device password (min 16 chars) stored in ESP32 NVS |

> [!WARNING]
> **Claim Code is Irretrievable Once Generated**  
> The backend stores only a salted cryptographic hash of the claim code. If lost before the end-user claims the device, an administrator must rotate the claim code via the CLI:
> `npm run register-device -- --id <id> --rotate-code --confirm-project <project-ref>`

---

## 2. Deriving Device ID from ESP32 WiFi MAC

The 12-character Device ID must match the ESP32 STA interface MAC address in lowercase without delimiters.

```cpp
// In Arduino / ESP-IDF setup:
Serial.println(WiFi.macAddress());
// Output: AA:BB:CC:DD:EE:FF
```

Convert in terminal or command line:
```bash
# Linux / macOS
echo 'AA:BB:CC:DD:EE:FF' | tr -d ':-' | tr '[:upper:]' '[:lower:]'
# Windows PowerShell
'AA:BB:CC:DD:EE:FF'.Replace(':', '').Replace('-', '').ToLower()
# Result: aabbccddeeff -> Use this as <id>
```

---

## 3. Physical Hardware Bringup Checklist

Follow these steps sequentially during bench validation:

1. **WiFi Connection**: Connect to 2.4 GHz Wi-Fi and obtain a valid DHCP IPv4 lease with DNS.
2. **TLS Broker Handshake**: Establish TLS connection on port `8883` using credentials `meter-<id>` and the provisioned password. Set the broker CA certificate downloaded from the EMQX deployment console (see [docs/firmware-spec.md § Step 3](./firmware-spec.md#step-3-switch-to-secure-tls-wificlientsecure-on-port-8883) for the code snippet; use `setCACert()`, never `setInsecure()`).
3. **Status & Last Will (LWT)**:
   - Configure MQTT Last Will and Testament (LWT) topic: `meters/<id>/status`, QoS 1, Retain `true`, payload ASCII `"offline"`.
   - Immediately upon MQTT connect, publish retained status `"online"` to `meters/<id>/status` (QoS 1, Retain `true`).
4. **1 Hz Telemetry Streaming**: Publish standard JSON telemetry once per second to `meters/<id>/telemetry` (QoS 0 or 1, Retain `false`).
5. **Relay Command Handling**:
   - Subscribe to topic `meters/<id>/cmd/relay` (QoS 1).
   - Upon receiving ASCII `"ON"` or `"OFF"`, switch the latching relay GPIO pin accordingly.
   - Immediately publish the updated relay state (`"ON"` or `"OFF"`) to `meters/<id>/relay/state` (QoS 1, Retain `true`).
6. **Ping Heartbeat Response**:
   - Subscribe to topic `meters/<id>/cmd/ping` (QoS 1).
   - Upon receipt of a ping frame `{"nonce": "...", "ts": 1234567890}`, reply immediately to `meters/<id>/pong` with the matching nonce and current device timestamp.

---

## 4. Critical Firmware Gotchas & Operational Rules

1. **Silent Drops on ACL Mismatch**:
   EMQX Cloud enforces strict per-user Topic ACLs. If an unauthorized client attempts to publish to an undeclared topic, **EMQX drops the packet silently without disconnecting**. If the backend does not ingest telemetry, verify that the user `meter-<id>` has `Allow Publish meters/<id>/telemetry` in EMQX Console.
2. **Clean Session Required**:
   Always set `clean_session = true` (or `clean = true` in MQTT v5). Do not request persistent broker sessions on the microcontroller.
3. **Commands Are Not Retained**:
   Relay commands are published with `retain = false`. If the device is disconnected when a user triggers a relay toggle, the backend will wait up to 4000 ms, time out, and return an error to the user. Commands will not queue up while offline.
4. **Strict ASCII Command Validation**:
   The ESP32 firmware must strictly ignore any command payload other than the exact ASCII strings `"ON"` and `"OFF"`. Reject malformed or unexpected bytes without resetting the relay.
5. **Telemetry Sampling Rate Flexibility**:
   The nominal transmission rate is **1 Hz** (once per second). If the microcontroller experiences thermal throttling or free heap pressure, the telemetry interval can be backed off to **2 seconds (0.5 Hz)**. The backend ingestion layer seamlessly adapts to any rate between 0.5 Hz and 2 Hz.
6. **Real-Time Bench Inspection (`pm-debug`)**:
   During bringup, you can connect [MQTTX](https://mqttx.app/) or any desktop MQTT client using the shared engineer diagnostic account (`pm-debug`) to monitor topics:
   - `meters/+/status`
   - `meters/<id>/telemetry`
   - `meters/<id>/relay/state`
7. **TLS Troubleshooting**:
   If TLS fails:
   - Verify that the device clock is valid (certificate validation requires the correct date; synchronize via NTP before connecting).
   - Verify that the CA file is the one downloaded from the broker console (EMQX deployment overview, CA Certificate download), not a generic root certificate from another provider.
   - Verify port `8883` is used and username/password match the broker user.
   - Remember the broker silently drops forbidden publishes: "connected but no data" usually means an unauthorized topic or an ACL configuration mistake.
