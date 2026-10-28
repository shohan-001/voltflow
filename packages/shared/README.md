# Shared Package (`packages/shared`)

## Purpose
Monorepo shared library housing TypeScript definitions, Zod schemas, constants, and utilities shared across `apps/api`, `apps/web`, and `apps/mobile`.

## Contents
- **TypeScript Types**: Generated from JSON Schemas and OpenAPI 3.1 definitions
- **Constants**:
  - Sri Lankan grid nominals (230 V, 50 Hz, ±6% limits)
  - Wall outlet ratings (max continuous current 16 A, peak power 4000 W)
  - MQTT Topic templates
  - WebSocket event names
- **Validation**: Shared Zod schemas for runtime validation in API and forms in Web/Mobile

## Code Status
> **Phase Notice:** Documentation and Schemas only. Schema compilation into TypeScript code will be generated during initial implementation.
