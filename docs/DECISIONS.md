# Architecture & Product Decisions

## ADR-001: Show Actor Display Names in Switch Activity to Approved Device Members

- **Date:** 2026-12-19
- **Status:** Accepted
- **Scope:** `GET /api/v1/devices/:id/relay-commands`, `@smartmeter/shared`, `RelayActivityPanel`

### Context
Multiple approved users (an owner plus shared household, office, or laboratory members) can control the same VoltFlow wall outlet. Previously, `GET /api/v1/devices/:id/relay-commands` returned raw `requestedBy` user UUIDs and the dashboard tried to resolve names through the owner-only `GET /api/v1/devices/:id/members` endpoint. As a result, plain members saw only `"Member"` for every switch action taken by someone else—making it impossible to tell who turned an outlet on or off—while also exposing raw internal user UUIDs in the API response.

### Decision
Return a minimal `actor: { name, isYou, role }` object on each command from `GET /api/v1/devices/:id/relay-commands` for every approved member of the device:
- `name`: the actor's display name from `profiles.full_name` (trimmed, falling back to `"Member"` when missing or blank), fetched in one batched query (no N+1).
- `isYou`: `true` when the command was issued by the authenticated caller (rendered as `"You"` in the UI).
- `role`: `'owner'` or `'member'` for that device.

### Why Names Are Shown Within the Same Device
1. **Operational accountability & physical safety:** Wall outlets power real appliances and lab bench equipment. Knowing whether a teammate or household member intentionally switched an outlet off prevents unsafe blind re-energization and speeds up coordination.
2. **Scoped trust boundary:** Every approved member has already been explicitly approved by the device owner after presenting the physical claim code. Access remains strictly gated to approved members (`pending`, `rejected`, and outsiders receive `403 FORBIDDEN`).

### What Stays Hidden
- **Email addresses:** Never fetched or returned by `/relay-commands`.
- **Raw user IDs (`requestedBy`, `userId`):** Removed from the `/relay-commands` payload completely.
- **Full device member roster & applicant states:** `GET /api/v1/devices/:id/members` remains strictly owner-only; plain members cannot view the full member list, emails, pending applicants, or owner controls, and only see names of people who actually actuated the switch.
- **XSS safety:** Display names are rendered strictly as escaped plain text with safe truncation—never as HTML.

### Alternative Considered
- **Owner-controlled privacy switch (e.g., `hide_activity_names` per device):** Allow the device owner to mask other members' display names to `"Member"` / `"Owner"` in the activity log for shared environments where users should not know each other's names. Not implemented now to keep schema and settings minimal; can be added cleanly later as a boolean column on `devices` that overrides `actor.name` server-side when `actor.isYou` is `false`.
