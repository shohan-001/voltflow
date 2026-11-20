/**
 * ==============================================================================
 * VoltFlow: ESP32 MQTT Bench Reference Sketch
 * ==============================================================================
 * Purpose:
 *   Validates real ESP32 hardware, TLS 1.2/1.3 encrypted connection on port 8883,
 *   broker CA certificate verification, Last Will & Testament (LWT), bidirectional
 *   relay control commands, and simulated 1 Hz/2 Hz telemetry ingestion without
 *   requiring a physical PZEM-004T sensor attached.
 *
 * Applicable Specifications:
 *   - contract/mqtt.md
 *   - docs/firmware-spec.md
 *
 * Assumed Library Versions:
 *   - ESP32 Arduino Core:   >= 2.0.14 or 3.x (Espressif Systems)
 *   - PubSubClient:         2.8.0 (by Nick O'Leary)
 *   - ArduinoJson:          6.21.5 or 7.x (by Benoit Blanchon)
 *   - Built-in ESP32 libs:  WiFi.h, WiFiClientSecure.h, time.h, esp_mac.h
 *
 * Safety & Security:
 *   - NEVER logs credentials, passwords, or certificate contents over Serial.
 *   - Initial relay state defaults strictly to OFF (safe reboot after outage).
 *   - Uses setCACert() with raw string literal PEM; setInsecure() is forbidden.
 * ==============================================================================
 */

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <time.h>
#include <math.h>

#if __has_include("esp_mac.h")
  #include "esp_mac.h"
#endif

// Ensure secrets configuration exists
#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #error "Missing secrets.h! Please copy secrets.example.h to secrets.h and configure your Wi-Fi, EMQX broker, and CA certificate."
#endif

// ==============================================================================
// COMPILE-TIME SAFETY VERIFICATION
// ==============================================================================
// Electrical safety standard for wall outlet smart meters:
// A smart meter must boot with its relay OFF after a power outage to prevent
// accidental energization of unattended appliances and excessive inrush currents.
#define DEFAULT_RELAY_STATE_ON false
static_assert(!DEFAULT_RELAY_STATE_ON,
  "Safety violation: Relay default state after boot must be OFF to protect wall outlet loads.");

// ==============================================================================
// GLOBAL STATE & OBJECTS
// ==============================================================================
WiFiClientSecure tlsClient;
PubSubClient     mqttClient(tlsClient);

// Device identity
String deviceId;
String mqttClientId;
String mqttUsername;

// MQTT Topic paths (contract/mqtt.md)
String topicTelemetry;
String topicStatus;
String topicRelayState;
String topicCmdRelay;

// Relay & telemetry state
bool          relayState        = false; // Default OFF
uint32_t      telemetrySeq      = 0;
double        cumActiveEnergyKWh  = 0.0000;
double        cumReactiveEnergyKVArh = 0.0000;
unsigned long lastPublishMs     = 0;
unsigned long lastStatusLogMs   = 0;
unsigned long lastEnergyCalcMs  = 0;

// Reconnection backoff state
unsigned long wifiReconnectBackoffMs = 1000;
unsigned long lastWifiAttemptMs      = 0;
unsigned long mqttReconnectBackoffMs = 1000;
unsigned long lastMqttAttemptMs      = 0;

// NTP configuration
const char* NTP_SERVER_1 = "pool.ntp.org";
const char* NTP_SERVER_2 = "time.google.com";
bool        timeSynchronized = false;
unsigned long lastNtpCheckMs = 0;

// ==============================================================================
// HARDWARE & IDENTITY HELPERS
// ==============================================================================

/**
 * Derive 12 lowercase hexadecimal character deviceId from the ESP32 Wi-Fi STA MAC.
 * Format matches contract/mqtt.md (e.g. "a0b7651234ab").
 */
String deriveDeviceId() {
  uint8_t mac[6];
  #if __has_include("esp_mac.h")
    esp_read_mac(mac, ESP_MAC_WIFI_STA);
  #else
    WiFi.macAddress(mac);
  #endif
  char buf[13];
  snprintf(buf, sizeof(buf), "%02x%02x%02x%02x%02x%02x",
           mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
  return String(buf);
}

/**
 * Drive the hardware pin/LED representing the relay coil state.
 */
void applyRelayHardware(bool state) {
  int level = state ? (RELAY_ACTIVE_HIGH ? HIGH : LOW)
                    : (RELAY_ACTIVE_HIGH ? LOW : HIGH);
  digitalWrite(RELAY_PIN, level);
}

// ==============================================================================
// TIME SYNCHRONIZATION (NTP)
// ==============================================================================
/**
 * TLS server certificate validation strictly requires a valid system clock.
 * Checks whether system time has been synchronized past Unix epoch Jan 1, 2024.
 */
bool checkNtpSynchronized() {
  time_t now = time(nullptr);
  // 1704067200 = 2024-01-01 00:00:00 UTC
  if (now > 1704067200) {
    if (!timeSynchronized) {
      timeSynchronized = true;
      struct tm timeinfo;
      gmtime_r(&now, &timeinfo);
      char buf[32];
      strftime(buf, sizeof(buf), "%Y-%m-%d %H:%M:%S UTC", &timeinfo);
      Serial.print(F("[VoltFlow] NTP clock synchronized: "));
      Serial.println(buf);
    }
    return true;
  }
  return false;
}

// ==============================================================================
// MQTT REASON CODE DECODER
// ==============================================================================
const char* getMqttStateReason(int state) {
  switch (state) {
    case MQTT_CONNECTION_TIMEOUT:     return "Connection timeout";
    case MQTT_CONNECTION_LOST:        return "Connection lost";
    case MQTT_CONNECT_FAILED:         return "Connect failed (TLS handshake / CA certificate failure)";
    case MQTT_DISCONNECTED:           return "Disconnected";
    case MQTT_CONNECTED:              return "Connected";
    case MQTT_CONNECT_BAD_PROTOCOL:   return "Bad protocol version";
    case MQTT_CONNECT_BAD_CLIENT_ID:  return "Client ID rejected";
    case MQTT_CONNECT_UNAVAILABLE:    return "Server unavailable";
    case MQTT_CONNECT_BAD_CREDENTIALS:return "Bad credentials (check MQTT_USER / MQTT_PASS)";
    case MQTT_CONNECT_UNAUTHORIZED:   return "Unauthorized (check broker ACL rules)";
    default:                          return "Unknown error";
  }
}

// ==============================================================================
// MQTT CALLBACK (DOWNLINK COMMAND HANDLING)
// ==============================================================================
/**
 * Handles incoming MQTT messages.
 * Downlink topic: meters/{deviceId}/cmd/relay
 * Payload must be strictly "ON" or "OFF".
 */
void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  if (strcmp(topic, topicCmdRelay.c_str()) != 0) {
    return; // Ignore any unexpected topic
  }

  // Validate exact payload match: strictly "ON" or "OFF"
  bool isCommandOn  = (length == 2 && payload[0] == 'O' && payload[1] == 'N');
  bool isCommandOff = (length == 3 && payload[0] == 'O' && payload[1] == 'F' && payload[2] == 'F');

  if (isCommandOn) {
    relayState = true;
    applyRelayHardware(relayState);
    // Publish confirmed state (QoS 0, Retained)
    mqttClient.publish(topicRelayState.c_str(), "ON", true);
    Serial.println(F("[VoltFlow] Relay command accepted: ON"));
  } else if (isCommandOff) {
    relayState = false;
    applyRelayHardware(relayState);
    // Publish confirmed state (QoS 0, Retained)
    mqttClient.publish(topicRelayState.c_str(), "OFF", true);
    Serial.println(F("[VoltFlow] Relay command accepted: OFF"));
  } else {
    // Ignore invalid payloads safely: NEVER echo or log payload contents
    Serial.println(F("[VoltFlow] Ignored command on cmd/relay: invalid payload (must be strictly ON or OFF)"));
  }
}

// ==============================================================================
// TELEMETRY SIMULATION & PUBLISH
// ==============================================================================
void publishSimulatedTelemetry() {
  time_t now = time(nullptr);
  uint32_t ts = (uint32_t)now;

  // Small pseudorandom fluctuations for realism
  float vNoise = ((float)(random(-150, 150)) / 100.0f); // +/- 1.5 V
  float fNoise = ((float)(random(-5, 5)) / 100.0f);     // +/- 0.05 Hz
  float voltage = 230.0f + vNoise;
  float frequency = 50.00f + fNoise;

  float current = 0.0f;
  float activePower = 0.0f;
  float apparentPower = 0.0f;
  float reactivePower = 0.0f;
  float powerFactor = 1.0f;

  unsigned long currentMs = millis();
  double dtHours = 0.0;
  if (lastEnergyCalcMs > 0) {
    dtHours = (double)(currentMs - lastEnergyCalcMs) / 3600000.0;
  }
  lastEnergyCalcMs = currentMs;

  if (relayState) {
    // Simulate typical household load (~1200 W active, slightly inductive)
    float cNoise = ((float)(random(-20, 20)) / 100.0f); // +/- 0.2 A
    current = 5.20f + cNoise;
    powerFactor = 0.995f + ((float)(random(-4, 4)) / 1000.0f); // 0.991 - 0.999
    if (powerFactor > 1.0f) powerFactor = 1.0f;

    apparentPower = voltage * current;
    activePower   = apparentPower * powerFactor;

    // Reactive power as non-negative magnitude (VAR)
    float diff = (apparentPower * apparentPower) - (activePower * activePower);
    reactivePower = (diff > 0.0f) ? sqrtf(diff) : 0.0f;

    // Integrate cumulative energy
    if (dtHours > 0.0 && dtHours < 0.1) { // Guard against overflow/clock jumps
      cumActiveEnergyKWh   += (double)(activePower / 1000.0f) * dtHours;
      cumReactiveEnergyKVArh += (double)(reactivePower / 1000.0f) * dtHours;
    }
  } else {
    // When relay is OFF: voltage is still present at outlet bus, but current/power are zero
    current = 0.0f;
    activePower = 0.0f;
    apparentPower = 0.0f;
    reactivePower = 0.0f;
    powerFactor = 1.000f;
  }

  int rssi = WiFi.RSSI();

  // Format JSON according to contract/mqtt.md
  #if ARDUINOJSON_VERSION_MAJOR >= 7
    JsonDocument doc;
  #else
    StaticJsonDocument<512> doc;
  #endif

  doc["device_id"]       = deviceId;
  doc["ts"]              = ts;
  doc["seq"]             = ++telemetrySeq;
  doc["voltage"]         = roundf(voltage * 100.0f) / 100.0f;
  doc["current"]         = roundf(current * 1000.0f) / 1000.0f;
  doc["frequency"]       = roundf(frequency * 100.0f) / 100.0f;
  doc["active_power"]    = roundf(activePower * 100.0f) / 100.0f;
  doc["apparent_power"]  = roundf(apparentPower * 100.0f) / 100.0f;
  doc["reactive_power"]  = roundf(reactivePower * 100.0f) / 100.0f;
  doc["power_factor"]    = roundf(powerFactor * 1000.0f) / 1000.0f;
  doc["active_energy"]   = round(cumActiveEnergyKWh * 10000.0) / 10000.0;
  doc["reactive_energy"] = round(cumReactiveEnergyKVArh * 10000.0) / 10000.0;
  doc["relay"]           = relayState ? "ON" : "OFF";
  doc["rssi"]            = rssi;

  char payloadBuffer[400];
  size_t bytesWritten = serializeJson(doc, payloadBuffer, sizeof(payloadBuffer));

  if (bytesWritten > 0 && bytesWritten < sizeof(payloadBuffer)) {
    // Publish telemetry at QoS 0, retain = false
    mqttClient.publish(topicTelemetry.c_str(), payloadBuffer, false);
  } else {
    Serial.println(F("[VoltFlow] Error: Telemetry JSON exceeded buffer size."));
  }
}

// ==============================================================================
// CONNECTION MANAGEMENT (NON-BLOCKING)
// ==============================================================================
void handleWiFi() {
  if (WiFi.status() == WL_CONNECTED) {
    wifiReconnectBackoffMs = 1000; // Reset backoff on connection
    return;
  }

  unsigned long now = millis();
  if (now - lastWifiAttemptMs >= wifiReconnectBackoffMs) {
    lastWifiAttemptMs = now;
    Serial.print(F("[VoltFlow] Connecting to Wi-Fi SSID: "));
    Serial.println(WIFI_SSID);
    WiFi.disconnect();
    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

    // Increase backoff up to 30 seconds
    wifiReconnectBackoffMs = min(wifiReconnectBackoffMs * 2, 30000UL);
  }
}

void handleMqtt() {
  if (!mqttClient.connected()) {
    if (WiFi.status() != WL_CONNECTED) {
      return; // Cannot connect MQTT without Wi-Fi
    }

    if (!checkNtpSynchronized()) {
      unsigned long now = millis();
      if (now - lastNtpCheckMs >= 5000) {
        lastNtpCheckMs = now;
        Serial.println(F("[VoltFlow] Waiting for NTP time sync before TLS handshake..."));
      }
      return;
    }

    unsigned long now = millis();
    if (now - lastMqttAttemptMs >= mqttReconnectBackoffMs) {
      lastMqttAttemptMs = now;
      Serial.print(F("[VoltFlow] Attempting TLS MQTT connection to "));
      Serial.print(MQTT_HOST);
      Serial.print(F(":"));
      Serial.println(MQTT_PORT);

      // Connect with Clean Session = true, LWT on status topic (QoS 1, Retained)
      // Note: PubSubClient supports cleanSession flag in extended connect signature
      bool connected = mqttClient.connect(
        mqttClientId.c_str(),
        mqttUsername.c_str(),
        MQTT_PASS,
        topicStatus.c_str(),
        1,      // willQos
        true,   // willRetain
        "offline",
        true    // cleanSession
      );

      if (connected) {
        mqttReconnectBackoffMs = 1000;
        Serial.println(F("[VoltFlow] MQTT TLS connected successfully!"));

        // 1. Publish birth message: meters/{deviceId}/status -> "online" (Retained)
        mqttClient.publish(topicStatus.c_str(), "online", true);

        // 2. Publish initial relay state: meters/{deviceId}/relay/state (Retained)
        mqttClient.publish(topicRelayState.c_str(), relayState ? "ON" : "OFF", true);

        // 3. Subscribe to command topic at QoS 1
        mqttClient.subscribe(topicCmdRelay.c_str(), 1);
        Serial.print(F("[VoltFlow] Subscribed to command topic: "));
        Serial.println(topicCmdRelay);

        lastEnergyCalcMs = millis();
      } else {
        int state = mqttClient.state();
        Serial.print(F("[VoltFlow] MQTT connection failed, state: "));
        Serial.print(state);
        Serial.print(F(" ("));
        Serial.print(getMqttStateReason(state));
        Serial.println(F(")"));

        // Increase backoff up to 30 seconds
        mqttReconnectBackoffMs = min(mqttReconnectBackoffMs * 2, 30000UL);
      }
    }
  } else {
    // Process MQTT incoming packets and maintain keepalive ping
    mqttClient.loop();
  }
}

// ==============================================================================
// SETUP & LOOP
// ==============================================================================
void setup() {
  Serial.begin(115200);
  delay(100);

  Serial.println();
  Serial.println(F("=================================================="));
  Serial.println(F("  VoltFlow Smart Energy Meter - MQTT Bench v1.0   "));
  Serial.println(F("=================================================="));

  // Initialize hardware pin
  pinMode(RELAY_PIN, OUTPUT);
  applyRelayHardware(relayState); // Safety initial state: OFF

  // Derive hardware identity
#ifdef DEVICE_ID_OVERRIDE
  if (strlen(DEVICE_ID_OVERRIDE) > 0) {
    deviceId = String(DEVICE_ID_OVERRIDE);
    Serial.println();
    Serial.println(F("**************************************************"));
    Serial.println(F("  DEVICE ID OVERRIDE ACTIVE: development only"));
    Serial.print(F("  Override ID: "));
    Serial.println(deviceId);
    Serial.println(F("  WARNING: Two devices must never use the same ID!"));
    Serial.println(F("**************************************************"));
    Serial.println();
  } else {
    deviceId = deriveDeviceId();
  }
#else
  deviceId = deriveDeviceId();
#endif
  mqttClientId = "voltflow-" + deviceId;

  // Resolve MQTT username (format "meter-" + deviceId)
  if (strlen(MQTT_USER) > 0 && strcmp(MQTT_USER, "meter-a0b7651234ab") != 0) {
    mqttUsername = String(MQTT_USER);
  } else {
    mqttUsername = "meter-" + deviceId;
  }

  // Construct topic hierarchy strictly as per contract/mqtt.md
  topicTelemetry  = "meters/" + deviceId + "/telemetry";
  topicStatus     = "meters/" + deviceId + "/status";
  topicRelayState = "meters/" + deviceId + "/relay/state";
  topicCmdRelay   = "meters/" + deviceId + "/cmd/relay";

  // Startup banner: print ONLY deviceId (never print secrets, passwords, or certs)
  Serial.print(F("[VoltFlow] Derived Device ID : "));
  Serial.println(deviceId);
  Serial.print(F("[VoltFlow] MQTT Client ID    : "));
  Serial.println(mqttClientId);
  Serial.print(F("[VoltFlow] MQTT Username     : "));
  Serial.println(mqttUsername);
  Serial.print(F("[VoltFlow] Initial Relay     : "));
  Serial.println(relayState ? "ON" : "OFF (Safe default)");

  // Initialize secure TLS client with CA certificate
  tlsClient.setCACert(MQTT_CA_CERT);

  // Initialize PubSubClient
  mqttClient.setServer(MQTT_HOST, MQTT_PORT);
  mqttClient.setCallback(onMqttMessage);
  mqttClient.setKeepAlive(30);
  // Default buffer (256 bytes) is too small for telemetry JSON; expand to 1024 bytes
  mqttClient.setBufferSize(1024);

  // Configure SNTP for clock synchronization (crucial for TLS certificate validity)
  configTime(0, 0, NTP_SERVER_1, NTP_SERVER_2);

  // Initiate Wi-Fi
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lastWifiAttemptMs = millis();
}

void loop() {
  // Non-blocking connection maintenance
  handleWiFi();
  handleMqtt();

  unsigned long currentMs = millis();

  // Periodic Telemetry Publish
  if (mqttClient.connected()) {
    if (currentMs - lastPublishMs >= PUBLISH_INTERVAL_MS) {
      lastPublishMs = currentMs;
      publishSimulatedTelemetry();
    }
  }

  // Periodic Diagnostics Log (at most once every 10 seconds, no sensitive data)
  if (currentMs - lastStatusLogMs >= 10000) {
    lastStatusLogMs = currentMs;
    Serial.print(F("[VoltFlow Status] Uptime: "));
    Serial.print(currentMs / 1000);
    Serial.print(F("s | WiFi: "));
    if (WiFi.status() == WL_CONNECTED) {
      Serial.print(F("Connected ("));
      Serial.print(WiFi.RSSI());
      Serial.print(F(" dBm)"));
    } else {
      Serial.print(F("Disconnected"));
    }
    Serial.print(F(" | MQTT: "));
    Serial.print(mqttClient.connected() ? F("Connected") : F("Disconnected"));
    Serial.print(F(" | Relay: "));
    Serial.print(relayState ? F("ON") : F("OFF"));
    Serial.print(F(" | Seq: "));
    Serial.println(telemetrySeq);
  }
}
