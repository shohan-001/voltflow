# Smart Energy Meter for Wall Outlets (ESP32)

> **Monorepo Skeleton — Documentation & Contracts Phase**
> Designed for Sri Lanka National Grid (230 V / 50 Hz, up to 4000 W wall outlets).

## Monorepo Layout
- **`apps/web`**: React + Vite + TypeScript web dashboard skeleton.
- **`apps/mobile`**: Expo / React Native mobile application (FROZEN — out of scope for the current demo; see `apps/mobile/STATUS.md`).
- **`apps/api`**: Fastify + Node.js + TypeScript REST & WebSocket backend skeleton.
- **`packages/shared`**: Shared TypeScript types, Zod schemas, constants.
- **`docs/`**:
  - [`docs/CONTEXT.md`](file:///d:/Projects/Creative%20Design/docs/CONTEXT.md): Engineering specifications, the 10 core measurements table, tech stack, UI guidelines, ownership matrix, and contract versioning rules.
- **`contract/`**:
  - [`contract/mqtt.md`](file:///d:/Projects/Creative%20Design/contract/mqtt.md): MQTT protocol specifications, QoS, LWT, and backlog deduplication.
  - [`contract/openapi.yaml`](file:///d:/Projects/Creative%20Design/contract/openapi.yaml): OpenAPI 3.1 REST API specification.
  - [`contract/ws.md`](file:///d:/Projects/Creative%20Design/contract/ws.md): WebSocket real-time subscription protocol.
  - [`contract/schemas/`](file:///d:/Projects/Creative%20Design/contract/schemas/): JSON Schema Draft 2020-12 definitions for all MQTT topics.
  - [`contract/examples/`](file:///d:/Projects/Creative%20Design/contract/examples/): Realistic test payloads (1.2 kW heater, low PF load, 3.5 kW load, voltage sag, voltage surge, 128-point waveform, status, backlog).

## Versioning Rule
**Breaking contract changes require mutual agreement and sign-off from both Developer A (Backend/Embedded) and Developer B (Frontend/Mobile).**

## Essential Commands

```bash
# Run web dashboard
npm run dev

# Run API backend
npm run dev:api

# Run live hardware simulator against EMQX Cloud broker
npm run sim:live -- --ids aabbccddeeff --scenario heater

# Run device registration CLI
npm run register-device -- --id aabbccddeeff --name "Test Outlet" --confirm-project <project-ref>
```
