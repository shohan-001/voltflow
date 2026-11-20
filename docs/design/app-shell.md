# Phase 3 app shell

The existing AppShell, Sidebar, TopBar and DeviceSwitcher now use the Phase 1 tokens and Phase 2 primitives. Desktop has a 240 px sidebar, tablet a 64 px rail, and phones a modal navigation drawer. The main scroll region retains the existing outlet and error boundary, adds a skip link, and caps content at 1440 px. Page redesigns remain Phase 4.

## Presentation and interaction boundaries

- Sidebar labels use sentence case, neutral active surfaces and the orange left strip. Destinations and the existing administration link remain unchanged. The pending-request count still comes from its existing hook; the hardcoded alerts badge is removed.
- DeviceSwitcher retains approved/pending membership groups, the existing selection callback and JoinDeviceModal callbacks. Names/locations truncate safely; full details remain in the selector popup/title. Only device IDs use JetBrains Mono.
- TopBar retains the existing alerts query key, API call, five-second interval, acknowledgement mutation and invalidation. Empty/loading/error states replace the fabricated fallback event/count. Scenario and sign-out callbacks remain intact. The theme button uses the existing system-default theme context.
- Relay text uses the existing reported relay/device state, with no command or optimistic update. A previous device's telemetry frame cannot override the selected device's report. Missing data is labelled explicitly.
- LiveIndicator consumes the existing connection status, selected device ID, online flag and reading. It displays voltage/frequency only for a matching, finite, live report. Connecting, reconnecting, offline, no-data and disconnected states hide stale values. The status label is announced; one-second values are not repeatedly announced. Tabular numerals and fixed numeric widths keep normal live updates stable.
- Popover is a controlled presentation primitive with a portal, viewport bounds, outside dismissal, Escape/focus return and normal keyboard Tab exit. Updating live data does not reset menu focus. No query, transport or account state lives in this primitive.
- The navigation drawer uses the existing Dialog. Its new optional `closeOnBackdropClick` prop defaults to false; AppShell enables it to preserve backdrop dismissal. Drawer navigation, Escape and widening to tablet close the drawer. Hidden drawer contents are not mounted.

## Files

Changed: `components/layout/AppShell.tsx`, `Sidebar.tsx`, `TopBar.tsx`, `DeviceSwitcher.tsx`, and `components/ui/Dialog.tsx` under `apps/web/src/`.

Added: `components/ui/LiveIndicator.tsx`, `Popover.tsx`, and `components/layout/__tests__/Shell.test.tsx`. The 15 new tests cover live-data truth guards, existing routes, selection/join callbacks, real alert rendering/acknowledgement and scenario/sign-out callbacks. Existing tests are unchanged. No dependencies were added.

## Isolated review preview

Run `node docs/design/build-shell-preview.mjs` from the repository root, then serve `docs/design/.shell-preview/` with a local static server. This builds the real shell with fictional providers/API, a join stub and placeholder page content. It uses the existing dependencies, explicitly enables demo scenarios only for this preview, and skips application environment files. It adds no app route. Do not commit the generated preview directory.

Preview sources: `shell-preview.html`, `shell-preview.tsx`, `shell-preview-state.tsx`, `shell-preview-join.tsx`, and `build-shell-preview.mjs`.

Headless Chrome checked light/dark themes at 1440 px, a 900 px tablet viewport and 360/390/430 px phone widths. Checks covered real value/status rendering, popup bounds and keyboard exit, focus staying stable through a reading update, alert acknowledgement/refetch, scenario callback, theme toggle, 44 px header targets, no page overflow, drawer focus containment/Escape/focus return, route/backdrop dismissal and resize dismissal. The fixture made no external requests under a same-origin script/font policy. This is shell verification with sample data, not a live-account or full-page audit.

Final web checks passed: `lint` (`tsc --noEmit`), 74 tests across 11 files, and production build (1973 modules). The pre-existing JavaScript chunk-size warning remains. All 98 foundation contrast comparisons passed. Full page migration and the complete accessibility pass remain in their scheduled checkpoints.

Review density and truncation in the selector, the tablet rail, and phone header/drawer proportions. The four layout files and Dialog are the main integration conflict points. No component names, files, props, hooks, contexts or routes were renamed or moved.
