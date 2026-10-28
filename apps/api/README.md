# Cloud Backend API & Ingestion (`apps/api`)

## Purpose
High-performance REST API and WebSocket gateway paired with an MQTT ingestion pipeline to collect, validate, persist, aggregate, and distribute smart energy meter telemetry.

## Tech Stack
- Runtime: Node.js (v20+ LTS)
- Framework: Fastify (high-throughput, low-overhead HTTP & WebSocket server via `@fastify/websocket`)
- Language: TypeScript
- MQTT Client: `mqtt` / `async-mqtt` subscribing to Mosquitto / EMQX broker
- Database & Time-Series: PostgreSQL 16 + TimescaleDB extension
- Validation: Zod (runtime validation synced with OpenAPI and JSON Schemas)
- Authentication: JWT (Access Token + Refresh Token) with Argon2/Bcrypt password hashing

## App Code Status
> **Phase Notice:** Documentation and Schemas only. Application implementation to commence after contract sign-off.
