# WebSocket Real-Time Gateway Specification

## 1. Overview & Connection Handshake

The Fastify backend provides a full-duplex WebSocket endpoint at `/api/v1/ws` for streaming low-latency 1 Hz telemetry, 50 Hz cycle waveforms, device availability transitions, and threshold alerts directly to the **React Web Dashboard** and **Expo Mobile App**.

### Connection Endpoint
```text
wss://api.smartmeter.ceb.lk/api/v1/ws?token=<JWT_ACCESS_TOKEN>
```
- **Authentication**: Clients pass their JWT access token as a query parameter `token` during the initial HTTP upgrade handshake. If invalid or expired, the server terminates the socket immediately with close code `4401 (Unauthorized)`.
- **Heartbeat & Keepalive**:
  - The client or server sends `{"type": "ping"}` every 30 seconds.
  - The recipient responds with `{"type": "pong", "timestamp": "..."}`.
  - If no pong or message is received within 60 seconds, the connection is considered dead and closed.

---

## 2. Client-to-Server Messages (Inbound)

All client messages are JSON objects containing a mandatory `type` property.

### 2.1 Subscribe to Device Channels (`subscribe`)
Subscribes the active socket to updates from one or more smart energy meters.

```json
{
  "type": "subscribe",
  "deviceId": "A0B7651234AB",
  "channels": ["telemetry", "waveform", "device_status", "alert"]
}
```
- `channels` (array of strings, optional; defaults to `["telemetry", "device_status", "alert"]`):
  - `"telemetry"`: Delivers 1 Hz readings of the 10 electrical parameters.
  - `"waveform"`: Delivers 128-point instantaneous oscilloscope captures.
  - `"device_status"`: Delivers online/offline LWT and reboot state changes.
  - `"alert"`: Delivers immediate threshold breach notifications.

### 2.2 Unsubscribe (`unsubscribe`)
Removes subscription for a device or specific channels.

```json
{
  "type": "unsubscribe",
  "deviceId": "A0B7651234AB",
  "channels": ["waveform"]
}
```

### 2.3 On-Demand Waveform Request (`request_waveform`)
Triggers an immediate high-speed waveform capture on the physical meter.

```json
{
  "type": "request_waveform",
  "deviceId": "A0B7651234AB"
}
```

### 2.4 Ping (`ping`)
```json
{
  "type": "ping",
  "timestamp": "2026-10-28T01:32:00.000Z"
}
```

---

## 3. Server-to-Client Messages (Outbound)

All outbound messages follow a consistent envelope:
```json
{
  "event": "<EVENT_TYPE>",
  "deviceId": "<DEVICE_HEX_ID>",
  "timestamp": "<ISO8601_TIMESTAMP>",
  "payload": { ... }
}
```

### 3.1 Telemetry Reading Event (`event: "reading"`)
Emitted at 1 Hz for subscribed devices. Contains all 10 core electrical parameters calibrated for the Sri Lankan 230 V / 50 Hz grid:

```json
{
  "event": "reading",
  "deviceId": "A0B7651234AB",
  "timestamp": "2026-10-28T01:32:01.000Z",
  "payload": {
    "seq": 48921,
    "vRms": 230.45,
    "iRms": 5.218,
    "frequencyHz": 49.98,
    "activePowerW": 1201.50,
    "reactivePowerVar": -145.20,
    "apparentPowerVa": 1210.24,
    "powerFactor": 0.993,
    "activeEnergyKwh": 14.2853,
    "reactiveEnergyKvarh": 1.4521,
    "relayState": "ON",
    "gridStatus": "NORMAL",
    "wifiRssi": -62
  }
}
```

### 3.2 Waveform Event (`event: "waveform"`)
Emitted periodically (every 5 seconds) or on-demand when requested by the dashboard. Provides 128 synchronized voltage and current points across ~2 grid cycles ($40\text{ ms}$ @ $50\text{ Hz}$):

```json
{
  "event": "waveform",
  "deviceId": "A0B7651234AB",
  "timestamp": "2026-10-28T01:32:05.000Z",
  "payload": {
    "sampleRateHz": 3200,
    "samplesCount": 128,
    "cyclesCaptured": 2.0,
    "triggerSource": "PERIODIC",
    "voltage": [
      0.0, 15.93, 31.78, 47.46, 62.90, 78.01, 92.71, 106.94,
      120.61, 133.65, 145.99, 157.57, 168.32, 178.18, 187.09, 194.99,
      201.84, 207.59, 212.20, 215.65, 217.91, 218.96, 218.79, 217.40,
      214.79, 210.97, 205.95, 199.76, 192.42, 183.98, 174.47, 163.93,
      152.43, 140.03, 126.79, 112.78, 98.08, 82.78, 66.95, 50.68,
      34.05, 17.15, 0.0, -17.15, -34.05, -50.68, -66.95, -82.78,
      -98.08, -112.78, -126.79, -140.03, -152.43, -163.93, -174.47, -183.98,
      -192.42, -199.76, -205.95, -210.97, -214.79, -217.40, -218.79, -218.96,
      -217.91, -215.65, -212.20, -207.59, -201.84, -194.99, -187.09, -178.18,
      -168.32, -157.57, -145.99, -133.65, -120.61, -106.94, -92.71, -78.01,
      -62.90, -47.46, -31.78, -15.93, 0.0, 15.93, 31.78, 47.46,
      62.90, 78.01, 92.71, 106.94, 120.61, 133.65, 145.99, 157.57,
      168.32, 178.18, 187.09, 194.99, 201.84, 207.59, 212.20, 215.65,
      217.91, 218.96, 218.79, 217.40, 214.79, 210.97, 205.95, 199.76,
      192.42, 183.98, 174.47, 163.93, 152.43, 140.03, 126.79, 112.78,
      98.08, 82.78, 66.95, 50.68, 34.05, 17.15, 0.0
    ],
    "current": [
      0.0, 0.36, 0.72, 1.07, 1.42, 1.76, 2.10, 2.42,
      2.73, 3.02, 3.30, 3.56, 3.80, 4.03, 4.23, 4.41,
      4.56, 4.69, 4.79, 4.87, 4.92, 4.95, 4.94, 4.91,
      4.85, 4.77, 4.65, 4.51, 4.35, 4.16, 3.94, 3.70,
      3.44, 3.16, 2.86, 2.55, 2.22, 1.87, 1.51, 1.14,
      0.77, 0.39, 0.0, -0.39, -0.77, -1.14, -1.51, -1.87,
      -2.22, -2.55, -2.86, -3.16, -3.44, -3.70, -3.94, -4.16,
      -4.35, -4.51, -4.65, -4.77, -4.85, -4.91, -4.94, -4.95,
      -4.92, -4.87, -4.79, -4.69, -4.56, -4.41, -4.23, -4.03,
      -3.80, -3.56, -3.30, -3.02, -2.73, -2.42, -2.10, -1.76,
      -1.42, -1.07, -0.72, -0.36, 0.0, 0.36, 0.72, 1.07,
      1.42, 1.76, 2.10, 2.42, 2.73, 3.02, 3.30, 3.56,
      3.80, 4.03, 4.23, 4.41, 4.56, 4.69, 4.79, 4.87,
      4.92, 4.95, 4.94, 4.91, 4.85, 4.77, 4.65, 4.51,
      4.35, 4.16, 3.94, 3.70, 3.44, 3.16, 2.86, 2.55,
      2.22, 1.87, 1.51, 1.14, 0.77, 0.39, 0.0
    ]
  }
}
```

### 3.3 Device Status Event (`event: "device_status"`)
Emitted when the device undergoes a connectivity change (via MQTT LWT or birth).

```json
{
  "event": "device_status",
  "deviceId": "A0B7651234AB",
  "timestamp": "2026-10-28T01:32:10.000Z",
  "payload": {
    "isOnline": false,
    "reason": "LWT_DISCONNECT",
    "lastSeenAt": "2026-10-28T01:32:00.000Z"
  }
}
```

### 3.4 Alert Trigger Event (`event: "alert"`)
Emitted instantly whenever a monitored threshold rule is violated.

```json
{
  "event": "alert",
  "deviceId": "A0B7651234AB",
  "timestamp": "2026-10-28T01:32:12.000Z",
  "payload": {
    "eventId": "f7d2e8b0-51c3-4c91-b3b2-9a0d8e2d4f10",
    "ruleId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "metric": "VOLTAGE_RMS",
    "condition": "LESS_THAN",
    "triggerValue": 174.50,
    "threshold": 216.00,
    "severity": "CRITICAL",
    "message": "Voltage Sag Alert: Grid voltage dropped to 174.50 V (CEB limit: 216.00 V)",
    "relayTripped": false
  }
}
```

### 3.5 Subscription Confirmation (`event: "subscription_ack"`)
```json
{
  "event": "subscription_ack",
  "deviceId": "A0B7651234AB",
  "timestamp": "2026-10-28T01:32:00.120Z",
  "payload": {
    "subscribedChannels": ["telemetry", "waveform", "device_status", "alert"]
  }
}
```

### 3.6 Error Event (`event: "error"`)
```json
{
  "event": "error",
  "timestamp": "2026-10-28T01:32:00.150Z",
  "payload": {
    "code": "DEVICE_NOT_FOUND",
    "message": "User does not own or have permission to access device A0B7651234AB"
  }
}
```

---

## 4. Client Connection Lifecycle & Resilience

```mermaid
stateDiagram-v2
    [*] --> Disconnected
    Disconnected --> Connecting: Open WebSocket w/ Token
    Connecting --> Authenticated: Handshake 200 / Open
    Connecting --> Disconnected: Auth Fail (Close 4401)
    Authenticated --> Subscribed: Send 'subscribe'
    Subscribed --> Subscribed: Receive 1Hz 'reading' & 'waveform'
    Subscribed --> Subscribed: Ping / Pong (every 30s)
    Subscribed --> Reconnecting: Socket Drop / Network Loss
    Reconnecting --> Connecting: Exp Backoff (1s, 2s, 4s... max 30s)
```

1. **Exponential Backoff**: Frontends must reconnect using exponential backoff with jitter ($1\text{ s}, 2\text{ s}, 4\text{ s}, \dots, \max 30\text{ s}$) upon abrupt connection drops.
2. **State Resynchronization**: Upon reconnecting, clients re-issue `subscribe` packets for all currently viewed devices to immediately receive the retained status and latest 1 Hz stream.
