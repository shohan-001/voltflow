# VoltFlow ESP32 Hardware Handoff & Bringup Guide

> **Authoritative Handoff Guide for the Project Manager / Hardware Engineer**  
> **VoltFlow: Smart Energy Meter for Wall Outlets** (University Group Project G04)  
> Sri Lanka CEB / LECO 230 V · 50 Hz Grid Architecture

---

## 1. Executive Briefing & The Replacement ESP32

If you recently replaced a burned or damaged ESP32 board, **do not worry**: the VoltFlow firmware architecture has built-in hardware recovery support.

Every ESP32 has a unique physical Wi-Fi MAC address that translates into a 12-character lowercase hex **Device ID** (e.g. `e83dc1941aa4`).

Because your previous bench board was burned, you have two options:

### ⚡ Option A (Fastest & Recommended): Use `DEVICE_ID_OVERRIDE`
Since the old burned board is completely dead, **there is zero chance of network conflict**. You can instruct your new ESP32 to adopt the previous ID:
```cpp
#define DEVICE_ID_OVERRIDE "e83dc1941aa4"
```
**Why this is the easiest:**
- The EMQX Cloud broker user (`meter-e83dc1941aa4`) and ACL rules are already configured.
- The cloud backend and database already recognize `e83dc1941aa4`.
- You can immediately flash and test without waiting for cloud re-provisioning.

### 🔄 Option B: Provision the New Board's True Hardware MAC
If you prefer to use the brand-new hardware MAC address:
1. Flash `firmware/voltflow_print_id/voltflow_print_id.ino` to print your new 12-hex Device ID.
2. Send the new 12-hex ID to the team lead/admin.
3. The lead will create the broker user `meter-<new-id>` in EMQX and generate a fresh claim code for you.

---

## 2. Lead / Admin Checklist (What the Team Lead Provides)

Before the hardware engineer starts, the team lead must provide:
1. **Device ID**: `e83dc1941aa4` (or new 12-hex ID).
2. **Device Claim Code**: Provided by the lead (generated via `npm run register-device -- --id <id>`).
3. **MQTT Host & Port**: `u188a222.ala.asia-southeast1.emqxsl.com` (Port `8883` MQTTS).
4. **Device MQTT Password**: The password provisioned for `meter-<id>` in EMQX Cloud Console.
5. **EMQX Root CA Certificate**: Found in `emqx-ca.crt` or `apps/api/certs/emqx-ca.crt`.
6. **Web Dashboard URL**: `https://voltflow.isharaka.tech` (or `http://localhost:5173`).

---

## 3. Hardware Engineer Setup Paths

Choose whichever method is most comfortable: **Method 1 (Antigravity AI Agent)** or **Method 2 (Manual Arduino IDE / PowerShell)**.

---

### 🤖 Method 1: Automated Bringup via Antigravity AI Agent

If using Google Antigravity IDE / CLI, the agent can handle board detection, library verification, configuration, compilation, and flashing automatically.

#### Step 1: Open the Workspace in Antigravity
Open the `voltflow` project repository in Antigravity.

#### Step 2: Plug in your ESP32
Connect the replacement ESP32 to your PC via a Micro-USB / USB-C data cable (ensure it is a data cable, not power-only).

#### Step 3: Paste this Exact Prompt into Antigravity Chat

```text
I am the Project Manager / Hardware Engineer bringing up a replacement ESP32 for VoltFlow.

Please guide me through flashing the bench firmware onto my connected ESP32:
1. Ask me for my local 2.4 GHz Wi-Fi SSID and Wi-Fi password.
2. Ask me for the EMQX broker host, device password, and whether I want to use DEVICE_ID_OVERRIDE "e83dc1941aa4" (recommended since the old board is burned) or read the new board's MAC.
3. Auto-detect the connected ESP32 COM port.
4. Verify or install the required Arduino core / CLI and libraries (PubSubClient 2.8, ArduinoJson 7.x).
5. Generate firmware/voltflow_mqtt_bench/secrets.h with my credentials and the EMQX CA certificate.
6. Compile and flash firmware/voltflow_mqtt_bench/voltflow_mqtt_bench.ino to the board.
7. Open the serial monitor at 115200 baud to verify: Wi-Fi connection, NTP synchronization, TLS handshake to port 8883, birth message on meters/<id>/status, and live 1 Hz telemetry.
```

The agent will ask for your Wi-Fi credentials interactively, verify the board, flash it, and stream the serial monitor output directly to you.

---

### 🛠️ Method 2: Manual Setup (Arduino IDE or PowerShell)

If you prefer to flash manually with Arduino IDE 2.x or PowerShell:

#### Step 1: Install Board Core & Libraries in Arduino IDE
1. Open **Arduino IDE** -> **Tools** -> **Boards Manager**. Search for `esp32` by **Espressif Systems** and install version **2.0.14** or **3.x**.
2. Open **Tools** -> **Manage Libraries...** and install:
   - **`PubSubClient`** by Nick O'Leary (v2.8.0)
   - **`ArduinoJson`** by Benoit Blanchon (v6.21.x or v7.x)
3. Select board: **Tools** -> **Board** -> **esp32** -> **ESP32 Dev Module**.
4. Set **Upload Speed**: `921600` (or `115200` if flashing fails).

#### Step 2: Configure `secrets.h`
1. Navigate to `firmware/voltflow_mqtt_bench/`.
2. Copy `secrets.example.h` and rename it to `secrets.h`:
   ```powershell
   Copy-Item secrets.example.h secrets.h
   ```
3. Open `secrets.h` in an editor and fill in:
   ```cpp
   const char* WIFI_SSID     = "Your_2.4GHz_WiFi_Name";
   const char* WIFI_PASSWORD = "Your_WiFi_Password";
   const char* MQTT_HOST     = "u188a222.ala.asia-southeast1.emqxsl.com"; // your broker host
   const int   MQTT_PORT     = 8883;
   const char* MQTT_USER     = ""; // Leave empty to auto-derive meter-<id>
   const char* MQTT_PASS     = "your_device_mqtt_password";

   // Paste the CA certificate from emqx-ca.crt between R"EOF( and )EOF":
   const char* MQTT_CA_CERT = R"EOF(
   -----BEGIN CERTIFICATE-----
   ... (copy from emqx-ca.crt) ...
   -----END CERTIFICATE-----
   )EOF";

   // If using the dead board's credentials:
   #define DEVICE_ID_OVERRIDE "e83dc1941aa4"
   ```

#### Step 3: Flash the Board
- In Arduino IDE: Click the **Upload** button (Arrow icon).
- Or in PowerShell:
  ```powershell
  & "firmware/tools/flash-bench.ps1"
  ```

#### Step 4: Verify in Serial Monitor
Open **Tools -> Serial Monitor** at **115200 baud**. You should observe:
```text
==================================================
  VoltFlow Smart Energy Meter - MQTT Bench v1.0   
==================================================
[VoltFlow] Derived Device ID : e83dc1941aa4
[VoltFlow] MQTT Client ID    : voltflow-e83dc1941aa4
[VoltFlow] MQTT Username     : meter-e83dc1941aa4
[VoltFlow] Initial Relay     : OFF (Safe default)
[VoltFlow] Connecting to Wi-Fi SSID: Your_WiFi_Name
[VoltFlow] NTP clock synchronized: 2026-11-25 12:35:10 UTC
[VoltFlow] Attempting TLS MQTT connection to broker:8883
[VoltFlow] MQTT TLS connected successfully!
[VoltFlow] Subscribed to command topic: meters/e83dc1941aa4/cmd/relay
[VoltFlow Status] Uptime: 10s | WiFi: Connected (-54 dBm) | MQTT: Connected | Relay: OFF | Seq: 5
```

---

## 4. How the Hardware Engineer Signs Up & Tests on the Web Dashboard

Public user registrations are protected in VoltFlow: **an account can only be created with a valid device claim code**.

### Step 1: Open the Registration Page
Go to: **`https://voltflow.isharaka.tech/register`** (or `http://localhost:5173/register`).

### Step 2: Fill in the Registration Form
- **Full Name**: Your Name (e.g. `PM Hardware Lead`)
- **Email**: Your University / Personal Email
- **Password**: Create a secure password (min 8 characters)
- **Device ID**: `e83dc1941aa4` (12 hex characters)
- **Claim Code**: Enter the 11-character claim code provided by the team lead (format `XXXXX-YYYYY`).

Click **Sign Up**. The backend validates the claim code against the cryptographic hash, creates your account in Supabase, and assigns you as the device owner.

### Step 3: Log In and Test Live Operations
1. Log in at **`https://voltflow.isharaka.tech/login`**.
2. **Verify Live Telemetry**:
   - The top banner should display **Online (Neon Green)**.
   - Live metrics show Grid Voltage ~230 V, Frequency ~50.00 Hz, and Current ~0.000 A (since relay is OFF).
3. **Verify Bidirectional Relay Actuation**:
   - Click the **Relay Toggle Switch** on the dashboard to turn it **ON**.
   - Within 1–2 seconds:
     - The physical onboard blue LED on the ESP32 (GPIO 2) turns ON!
     - The Serial Monitor logs: `[VoltFlow] Relay command accepted: ON`.
     - The dashboard updates the relay badge to **ON**.
     - Simulated active load jumps to ~1200 W / ~5.2 A.
   - Click the toggle switch to turn it **OFF**. The LED turns OFF and power drops to 0 W.
4. **Verify Last Will & Testament (LWT) Offline Detection**:
   - Unplug the USB cable from the ESP32.
   - Within 30–45 seconds, the broker detects the broken socket and dispatches the LWT offline message.
   - The web dashboard will automatically display **Offline Lock**.

---

## 5. Troubleshooting Common Hardware Issues

| Issue | Root Cause | Solution |
|---|---|---|
| **ESP32 repeatedly brownout restarts** | Weak USB power | ESP32 Wi-Fi bursts draw up to 500 mA. Use a dedicated 5V 1A+ USB port or powered USB hub. Avoid long thin cables. |
| **`MQTT connection failed, state: -3`** | TLS Handshake Failure | 1. Ensure `MQTT_CA_CERT` in `secrets.h` matches `emqx-ca.crt`.<br>2. Check that the ESP32 synchronized time via NTP (TLS fails if date is 1970). |
| **`MQTT connection failed, state: 4`** | Authentication Failure | Check that username is `meter-<id>` and password matches the entry in EMQX Authentication. |
| **`MQTT connection failed, state: 5`** | Authorization / ACL Failure | Check EMQX Authorization rules. Ensure `meters/<id>/#` is allowed for `meter-<id>`. |
| **Connected, but web dashboard shows Offline** | Topic mismatch | Ensure the topic published is strictly `meters/<id>/telemetry` and `meters/<id>/status`. |
| **Claim code rejected on signup** | Expired or incorrect claim code | Have the team lead run `npm run register-device` to issue a fresh claim code. |
