#include <Arduino.h>

#if __has_include("esp_mac.h")
  #include "esp_mac.h"
#endif

// Forward declarations
String getDeviceId();

void setup() {
  Serial.begin(115200);
  delay(100);
}

void loop() {
  String deviceId = getDeviceId();
  Serial.print("Device ID: ");
  Serial.println(deviceId);
  delay(2000);
}

String getDeviceId() {
  uint8_t mac[6];
  esp_read_mac(mac, ESP_MAC_WIFI_STA);
  char buf[13];
  snprintf(buf, sizeof(buf), "%02x%02x%02x%02x%02x%02x",
           mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
  return String(buf);
}
