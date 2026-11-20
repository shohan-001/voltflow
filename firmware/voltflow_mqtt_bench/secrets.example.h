#pragma once

// ==============================================================================
// VoltFlow ESP32 Bench Test Configuration Template
// COPY THIS FILE TO "secrets.h" IN THE SAME DIRECTORY AND EDIT WITH YOUR REAL VALUES.
// NEVER COMMIT "secrets.h" OR REAL CREDENTIALS/CERTIFICATES TO VERSION CONTROL.
// ==============================================================================

// ------------------------------------------------------------------------------
// 1. Wi-Fi Settings
// ------------------------------------------------------------------------------
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// ------------------------------------------------------------------------------
// 2. EMQX Cloud MQTT Broker Settings (TLS Port 8883)
// ------------------------------------------------------------------------------
// Host from your EMQX Cloud Serverless deployment (e.g. "x1234567.ala.asia-southeast1.emqxsl.cn")
const char* MQTT_HOST     = "YOUR_BROKER.emqx.cloud";
const int   MQTT_PORT     = 8883;

// Username format is strictly "meter-" + deviceId (e.g. "meter-a0b7651234ab").
// Leave empty ("") to automatically derive "meter-" + deviceId at runtime,
// or set explicitly to match the user provisioned in EMQX Access Control.
const char* MQTT_USER     = "";

// Password configured for this device in EMQX Access Control / Authentication
const char* MQTT_PASS     = "YOUR_DEVICE_MQTT_PASSWORD";

// ------------------------------------------------------------------------------
// 3. Broker Root CA Certificate (PEM format)
// ------------------------------------------------------------------------------
// Download directly from the EMQX Cloud Console:
//   Deployment Overview -> Connection Info -> CA Certificate Download.
// Paste the entire contents between R"EOF( and )EOF".
// Do NOT use Let's Encrypt / DigiCert / ISRG Root X1 unless instructed by your broker.
// ------------------------------------------------------------------------------
const char* MQTT_CA_CERT = R"EOF(
-----BEGIN CERTIFICATE-----
PASTE_YOUR_EMQX_BROKER_CA_CERTIFICATE_HERE
-----END CERTIFICATE-----
)EOF";

// ------------------------------------------------------------------------------
// 4. Hardware & Benchmark Configuration
// ------------------------------------------------------------------------------
// Interval between simulated telemetry publishes (milliseconds).
// Recommended 2000 ms (2 s) to stay within free tier quotas (~80k-100k msgs/day).
const unsigned long PUBLISH_INTERVAL_MS = 2000;

// Relay emulation GPIO pin (GPIO 2 is the onboard blue LED on most ESP32 DevKit boards)
const int  RELAY_PIN          = 2;
// Logic level: true if HIGH turns relay/LED ON; false if active-low module
const bool RELAY_ACTIVE_HIGH  = true;

// ------------------------------------------------------------------------------
// 5. Development Override (Optional)
// ------------------------------------------------------------------------------
// Optional: Override the MAC-derived 12-hex device ID with a custom ID for development.
// Leave empty ("") by default so the device ID is derived from the ESP32 Wi-Fi MAC address.
// WARNING: Two devices must NEVER use the same device ID simultaneously.
#define DEVICE_ID_OVERRIDE ""

