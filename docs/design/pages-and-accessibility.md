# Pages and accessibility — completed phases 4–5

The final continuation authorized all remaining checkpoints. The user also explicitly approved reusing the Energy page's daily-summary query on Dashboard: `['energy-summary', activeDeviceId, 'day']`, with the existing API method. No endpoint, schema, route or shared package changed.

## Existing page coverage

- Login and Register, including the existing registration-pending view.
- Dashboard: active-power hero, real rolling-buffer chart with axes/units/grid, today's energy and estimate, eight remaining measurement rows, 216–244 V voltage bar, relay card, quiet grid-quality line and existing relay audit.
- Devices, its admin console, members, join/claim/rename and membership dialogs.
- History, Energy, Alerts and Reports, preserving their existing query keys, filters, range/resolution controls, mutation handlers and download destinations.

There are no separate Settings, password-reset, email-verification or waveform pages to restyle. Admin and member/settings functions are embedded in Devices. The unsupported waveform is absent from the active UI. Unmounted legacy monitoring components remain in their original files to avoid rename/removal conflicts.

## Presentation and accessibility

Shared `AuthFrame` and `TelemetryChart` were added under `components/ui`. Existing pages and dialogs adopt the foundation tokens and primitives. Native dialogs provide initial focus, explicit forward/reverse focus containment, Escape dismissal and focus return. Existing pending operations retain dismissal locks. Inputs have associated labels/help/error text, interactive targets are at least 44 px, results use status/alert announcements, and reduced-motion preferences are respected.

The relay switch takes its displayed state from device reports. Click, pending and HTTP success cannot flip it; the existing confirmation and mutation flow completes before a later device report changes the switch. Offline, no-data and pending disabled reasons remain visible. Only switch-off confirmation uses destructive styling. Devices now presents the existing relay handler through the same confirmation component. Reactive power is shown as a magnitude; no inductive/capacitive inference or invented tripped status is displayed. Unreported device metadata, chart points and report progress are not fabricated.

All current page surfaces are neutral. Inter is used for UI/measurements; JetBrains Mono is limited to device IDs and claim codes. Live values have tabular numerals; the active-power and row values reserve width. The final visual pass corrected unit/link spacing and the History chart's responsive path recomputation.

## Verification

Every page group passed `npm.cmd --workspace=@smartmeter/web run lint`, `run test` and `run build`. The final exact-source copy passed `tsc --noEmit`, 74 tests in 11 files (6.93 s), and `tsc -b && vite build` (1,974 modules, 5.15 s). Output: CSS 36.05 kB / 7.33 kB gzip; JS 669.69 kB / 185.84 kB gzip. The existing >500 kB chunk warning remains. The contrast checker passed all 98 foundation comparisons.

Checks used isolated source/config copies under this design directory with application environment files excluded and existing dependencies linked. All 91 source/config files matched the final checkout. The pre-existing service-worker change was unchanged. Generated check/preview directories and dependency junctions were removed after evidence capture.

Headless Chrome checked 72 views and captured 54 screenshots: all eight pages in both themes at 1440 px and 360/390/430 px, plus admin and selected dialogs/custom controls. No page/main horizontal overflow, undersized visible target, missing field label, rendered text-contrast failure, external request or page error was found in these fixtures. Keyboard dialog and reported relay behavior passed in both themes. Earlier shell checks also covered the tablet rail, drawer, selector and menus.

This is a local component preview with fictional providers/API, not a live-account/backend test. The preview server restricts scripts and fonts to the same origin; it does not establish that every uninspected production CSP directive is satisfied. Current screenshots are viewport captures for app pages and full-page captures for auth pages.

## Test edits

- `pages/__tests__/RegisterPage.test.tsx`: sentence-case copy assertion.
- `components/monitoring/__tests__/RelayControlCard.test.tsx`: switch role/label and sentence-case assertions; existing success test also verifies that HTTP success cannot flip `aria-checked`.
- `components/devices/__tests__/DeviceMembersCard.test.tsx`: sentence-case/copy/dialog-heading assertions.
- `test/setup.ts`: jsdom native-dialog shim; actual focus and Escape behavior verified in Chrome.

No new test files were added during phases 4–5. Earlier additions cover the requested theme behavior, primitives and app shell.

## Preview and integration

Run `node docs/design/build-pages-preview.mjs` to build the current fictional preview into `.pages-preview`, then serve that folder locally. The preview is outside application routes and uses the existing toolchain. It reads no application environment files and has no external font/script dependency. Its generated output is disposable and should not be committed.

Highest conflict risk: the eight page files, RelayControlCard/RelayConfirmationModal/RelayActivityPanel, DeviceMembersCard/JoinDeviceModal/ClaimCodeModal, the four layout components, shared Dialog and index.css. Existing exports, props, component filenames and routes were retained. Human visual review should focus on the phone hero height, selector truncation, table density and the page spacing in both themes.
