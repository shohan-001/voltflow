# UI Redesign Merge Review: `origin/ui/redesign` vs `origin/main`

**Review Date**: 2026-11-20  
**Review Type**: Independent Read-Only Review (Prompt G2)  
**Target Branch**: `origin/ui/redesign`  
**Base Branch**: `origin/main`  
**Authoritative Context**: `AGENTS.md` (VoltFlow Engineering Standards & Grid Safety)

---

## 1. Scope & Allowed Paths Audit

`git diff --stat origin/main...origin/ui/redesign` was executed and audited.

- **Allowed Paths**: `apps/web/src/`, `apps/web/index.html`, `apps/web/package.json`, `apps/web/tailwind.config.js`, `apps/web/vite.config.*`, `docs/design/`, `package-lock.json`.
- **Files outside allowed paths**: **NONE (0 files)**.
- **Root repository / backend / firmware**: Completely untouched.

---

## 2. Hunk Classification & Behaviour Analysis

| File Path | Classification | Analysis & Main Compatibility |
|---|:---:|---|
| `apps/web/src/lib/api.ts` | **IDENTICAL** | Exactly identical to `origin/main` (0 diff lines). 401 vs 503 handling, single-flight refresh (`sharedRefreshPromise`), and all authed fetch proxies match main. |
| `apps/web/src/lib/wsClient.ts` | **IDENTICAL** | Exactly identical to `origin/main` (0 diff lines). Strict `auth_ack` gating before sending device subscriptions preserved. |
| `apps/web/src/lib/supabase.ts` | **IDENTICAL** | Exactly identical to `origin/main` (0 diff lines). |
| `apps/web/src/components/auth/ProtectedRoute.tsx` | **IDENTICAL** | Exactly identical to `origin/main` (0 diff lines). |
| `apps/web/src/pages/AdminFleetPage.tsx` | **IDENTICAL** | Exactly identical to `origin/main` (0 diff lines). Show-once claim code purge dialog and forgiving device ID input intact. |
| `apps/web/src/context/DeviceContext.tsx` | **IDENTICAL** | Exactly identical to `origin/main` (0 diff lines). |
| `apps/web/src/hooks/*` | **IDENTICAL** | Exactly identical to `origin/main` (0 diff lines). |
| `apps/web/vercel.json` | **IDENTICAL** | Exactly identical to `origin/main` (0 diff lines). Security headers, CSP, and rewrite rules intact. |
| `apps/web/src/lib/config.ts` | **BEHAVIOUR (HARDENED)** | Gated `IS_PREVIEW_MODE` and `IS_MOCK_MODE` strictly behind `import.meta.env.DEV && import.meta.env.VITE_DEV_PREVIEW === 'true'`. In production builds, `import.meta.env.DEV` is `false`, causing Vite/Rollup to dead-code-eliminate all mock/preview branches. |
| `apps/web/src/context/AuthContext.tsx` | **BEHAVIOUR (HARDENED)** | Added in-memory dev preview session handler when `IS_PREVIEW_MODE` is active in dev. **Zero storage leakage**: never writes to `localStorage` or `sessionStorage`. In production, this code path is dead and only real Supabase sessions are evaluated. |
| `apps/web/src/context/WebSocketContext.tsx` | **BEHAVIOUR (MAINTAINED)** | Separated mock-mode subscription into its own `useEffect` to ensure immediate frame delivery when switching devices in mock mode. **Real mode lifecycle is completely untouched**: instantiates `VoltFlowWsClient` which connects and waits for `auth_ack` before dispatching `subscribe`. |
| `apps/web/src/components/monitoring/RelayControlCard.tsx` | **STYLE + SAFETY** | Breaker diagram and switch toggle follow strictly `reportedState` (device report), never user clicks. When a command is in-flight (`isPending`), a neutral intermediate state is shown with `motion-reduce:transition-none`. On error or timeout, it returns to reported state. |
| `apps/web/src/components/monitoring/RelayConfirmationModal.tsx` | **STYLE-ONLY** | Reskinned using shared `Dialog` and `Banner` primitives. Preserves default focus on Cancel button (`initialFocusRef={cancelBtnRef}`), `dismissible={!isLoading}`, exact warning message, and status announcement. |
| `apps/web/src/pages/AlertsPage.tsx` | **STYLE-ONLY** | Reskinned layout with industrial dark SaaS styling. Preserves unread count badge clearing on mount, active/closed filters, and optimistic-free acknowledgment flow. |
| `apps/web/src/pages/DevicesPage.tsx` | **STYLE-ONLY** | Reskinned fleet view. Preserves member approval, rejection, member removal confirmation, and rotate claim code modal. |
| `apps/web/src/pages/LoginPage.tsx` | **STYLE + SAFETY** | Gated "Enter Dev Preview" button behind `import.meta.env.DEV && import.meta.env.VITE_DEV_PREVIEW === 'true'`. Stripped from production bundles. |
| `apps/web/src/pages/RegisterPage.tsx` | **STYLE-ONLY** | Reskinned claim & join forms. Preserves state retention on 401/error, auto sign-in failure links, and pending limit error mappings. |
| `apps/web/src/components/ui/BrandSchematic.tsx` | **STYLE-ONLY (DECORATIVE)** | Replaced neon blur oscilloscope with clean CAD blueprint schematic. Static reference values only (230.0 V, 50.00 Hz, 16 A / 4 kW), zero `setInterval` timers, zero dynamic drift, and `aria-hidden="true"`. |
| `apps/web/vite.config.ts` | **BUILD SAFETY** | Added production build failure guard if `VITE_DEV_PREVIEW=true` or `VITE_USE_MOCK=true`. Added `closeBundle` hook to delete `mockServiceWorker.js` from `dist/` in production builds. |

---

## 3. Mock & Dev Code Isolation Check

- **Environment Gating**: All dev-preview and MSW mocking branches are gated behind `import.meta.env.DEV && import.meta.env.VITE_DEV_PREVIEW === 'true'`.
- **Production Build Verification**:
  Production build was executed (`tsc -b && vite build`) and `apps/web/dist/` was scanned for prohibited strings:
  - `"Instant Dev Preview"`: **0** occurrences
  - `"Senaka"`: **0** occurrences
  - `"mockServiceWorker"`: **0** occurrences
  - `"Test Scenario"`: **0** occurrences
  - `"Preview mode"`: **0** occurrences
  - `msw`: **0** occurrences
  - `dist/mockServiceWorker.js`: **Does not exist** (`Test-Path` returned `False`)

---

## 4. Security & Privacy Audit

- **Storage Keys**: Zero new keys in `localStorage` or `sessionStorage`. Dev preview session is strictly in-memory React state.
- **Secrets & Tokens**: No tokens, private keys, service role keys, or credentials stored or logged.
- **External Resources**: All fonts (`Space Grotesk`, `Manrope`, `JetBrains Mono`) are self-hosted locally via `@fontsource` packages bundled directly into `dist/assets/`. Zero external CDN links or unpinned Google Fonts URLs.
- **Inline Scripts & XSS**: Zero inline scripts; zero instances of `dangerouslySetInnerHTML`.
- **Dependencies**: No unexpected production dependencies added.

---

## 5. Truth Rules & Electrical Reality Audit

- **Waveform Capture**: No raw waveform point arrays or high-frequency sampling claimed.
- **Reactive Power**: Unsigned magnitude $|Q|$ displayed; no inductive/capacitive sign invent.
- **Tariffing**: Preserved flat-rate estimate based on device `tariffPerKwhLkr`; no hardcoded utility tier calculations in real paths.
- **Measurement Count**: Exactly 9 electrical parameters adhered to throughout.
- **Public Auth Pages**: Purely decorative static blueprint schematic with `aria-hidden="true"`; zero fabricated live measurement feeds.

---

## 6. Verification Test & Build Output

- **TypeScript Typecheck**:
  `npm --workspace=@smartmeter/web run lint` -> `tsc --noEmit` -> **0 errors**.
- **Unit Test Suite**:
  `npm --workspace=@smartmeter/web run test` -> **17 test files, 134 passed, 0 failures**.
- **Production Build**:
  `npm --workspace=@smartmeter/web run build` -> Succeeded in 7.18s, emitting optimized chunks to `dist/`.

---

## 7. Verdict Table

| Item | Status | File & Line | Summary |
|---|:---:|---|---|
| Allowed paths audit | **OK** | Whole repository | 0 files outside allowed directories modified. |
| Production bundle safety | **OK** | `apps/web/dist/` | 0 occurrences of mock strings or MSW in production build. |
| Dev preview gating | **OK** | `config.ts:18`, `vite.config.ts:16` | Gated by `import.meta.env.DEV` and build check. |
| Storage safety | **OK** | `AuthContext.tsx:55` | Purely in-memory React state; zero storage writes. |
| Public page truth | **OK** | `BrandSchematic.tsx:10` | Static nominal values only, `aria-hidden="true"`, zero drift. |
| Relay state safety | **OK** | `RelayControlCard.tsx:31,126` | Follows strictly reported state; intermediate pending state; tests passing. |
| Real WebSocket lifecycle | **OK** | `wsClient.ts:152,205` | Only subscribes after server confirms `auth_ack`. |
| Self-hosted assets | **OK** | `index.html:1`, `index.css:1` | Fully self-hosted fonts; no external CDN links. |
| Automated test suite | **OK** | `vitest` | 134 of 134 tests passed. |
| Production build | **OK** | `dist/` | Clean build with zero warnings or errors. |

**Final Recommendation**: `origin/ui/redesign` is fully verified, production-hardened, and safe for Vercel preview inspection.
