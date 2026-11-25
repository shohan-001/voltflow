# VoltFlow final design verification

Direction C · Soft solid with glass accents. The five phases cover foundations, shared primitives, the app shell, the nine existing routes and accessibility at phone widths.

## Phase 5 browser checks

Headless Chrome rendered the production CSS with real React page components and isolated local fixtures. The review checked all nine routes at 320, 390, 430 and 1440 CSS pixels, in both themes. All 72 combinations passed. Chrome reported zero remote requests. On the phone layouts, the visible buttons, links and fields sampled in the mounted pages met the 44 px target. Tables and the history plot have dedicated scroll regions. On the dashboard at 320 px, Tab exposed the skip link and Enter moved focus to the content. Reduced transparency and forced colours both produced an opaque navigation surface in light and dark. Phase 1 also exercised the unsupported-filter CSS branch through a simulated feature query.

Phase 5 wraps device actions, enlarges compact controls, adds keyboard entry to scroll regions, uses opaque alert notifications and applies neutral pending relay styling while keeping the reported switch position. Device cards display “No data” or a dash for missing measurements.

## Contrast and performance

The [Phase 2 contrast audit](phase2-contrast.md) lists 103 measured primitive and state combinations and documents the font sources. These are the minimum contrast ratios for glass across the black and white backdrop tests.

| Foreground | Light glass | Dark glass |
|---|---:|---:|
| Primary text | 10.40:1 | 8.71:1 |
| Secondary text | 4.79:1 | 5.41:1 |
| Control outline | 3.56:1 | 4.06:1 |

The [Phase 3 simulator report](phase3-shell.md) covers headless rendering with 1 Hz MQTT telemetry. All 30 reports reached the dashboard per run. The native run saw a 16.8 ms P95 frame interval and zero intervals over 25 ms. The 4× CPU slowdown run saw a 16.9 ms P95 and three intervals over 25 ms. These runs measured the Phase 3 checkpoint. The deployed API, physical device, physical display frames and a manual screen-reader session were outside the verification performed.

## Build checks

- Workspace typecheck exited 0.
- Web tests passed 133/133 across 17 files in 25.98 s.
- Vite production build finished in 14.82 s, with its warning about a chunk over 500 kB.
- The additional API test run initially lacked the compiled shared package. After building it, the retry hit loopback connection errors (EACCES) and exceeded the 30-second limit.
- dist/assets contains nine WOFF2 fonts. Production text scan found zero HTTP(S) font URLs.
- The case-sensitive production content scan found zero files containing Preview mode, zero containing mockServiceWorker and one containing msw. The matching asset is mockServiceWorker.js, which is also present by filename. Its fix was deferred to main at the owner's request.

## Change scope

The tracked working-tree diff contains 45 files. The untracked deliverables are under docs/design. Everything changed by this design work is within the allowed paths. The full branch comparison to main includes earlier commits outside those paths. The test assertion files, API code and build guard are untouched by this design work.

### git diff --stat main

```text
 .gitignore                                         |    5 +
 AGENTS.md                                          |  286 +++--
 README.md                                          |    2 +-
 agent.md                                           |  286 +++--
 apps/api/.env.smoke.example                        |   12 +-
 apps/api/package.json                              |    2 +
 apps/api/scripts/check-env-match.ts                |  112 ++
 apps/api/scripts/sim-live.ts                       |   13 +-
 apps/api/scripts/simulator.ts                      |    2 +
 apps/api/scripts/smoke-remote.ts                   |  833 +++++++++++++++
 apps/api/src/alerts/alertEngine.ts                 |  597 +++++++++++
 apps/api/src/app.ts                                |   20 +-
 apps/api/src/ingest/dropCounters.ts                |    6 +-
 apps/api/src/ingest/telemetryIngest.ts             |   22 +
 apps/api/src/plugins/auth.ts                       |  161 ++-
 apps/api/src/rollup/rollupService.ts               |    6 +
 apps/api/src/routes/devices.ts                     |  271 ++++-
 apps/api/src/ws/gateway.ts                         |   95 +-
 apps/api/tests/alerts.test.ts                      |  595 +++++++++++
 apps/api/tests/auth.test.ts                        |  103 ++
 apps/api/tests/contract.test.ts                    |   93 ++
 apps/api/tests/devices.test.ts                     |  308 ++++++
 apps/api/tests/mocks/mockSupabase.ts               |   80 ++
 apps/api/tests/websocketFeed.test.ts               |   34 +
 apps/mobile/STATUS.md                              |   19 +
 apps/web/index.html                                |    8 +-
 apps/web/package.json                              |    5 +
 apps/web/public/fonts/inter-latin.woff2            |  Bin 0 -> 85068 bytes
 apps/web/public/fonts/jetbrains-mono-latin.woff2   |  Bin 0 -> 11624 bytes
 apps/web/src/App.tsx                               |   91 +-
 .../web/src/components/admin/CreateDeviceModal.tsx |  222 ++++
 apps/web/src/components/admin/DeviceLabelModal.tsx |  255 +++++
 apps/web/src/components/admin/EditDeviceModal.tsx  |  202 ++++
 .../src/components/admin/RotateClaimCodeModal.tsx  |  117 ++
 .../components/admin/ShowOnceClaimCodeModal.tsx    |  267 +++++
 apps/web/src/components/devices/ClaimCodeModal.tsx |  107 +-
 .../src/components/devices/DeviceMembersCard.tsx   |  436 ++------
 .../web/src/components/devices/JoinDeviceModal.tsx |  168 +--
 .../devices/__tests__/DeviceMembersCard.test.tsx   |   14 +-
 apps/web/src/components/layout/AppShell.tsx        |   51 +-
 apps/web/src/components/layout/DeviceSwitcher.tsx  |  189 +---
 apps/web/src/components/layout/Sidebar.tsx         |  158 +--
 apps/web/src/components/layout/TopBar.tsx          |  430 +++-----
 .../src/components/layout/__tests__/Shell.test.tsx |  146 +++
 .../monitoring/EnergyConsumptionCard.tsx           |   57 +-
 .../components/monitoring/GridEfficiencyCard.tsx   |   52 +-
 .../monitoring/HistoryTimeSeriesChart.tsx          |  353 +++++++
 .../src/components/monitoring/PowerTriangle.tsx    |    8 +-
 .../components/monitoring/RelayActivityPanel.tsx   |  141 +--
 .../monitoring/RelayConfirmationModal.tsx          |  150 +--
 .../src/components/monitoring/RelayControlCard.tsx |  226 ++--
 .../monitoring/__tests__/RelayControlCard.test.tsx |   54 +-
 apps/web/src/components/ui/AuthFrame.tsx           |   33 +
 apps/web/src/components/ui/Banner.tsx              |   17 +
 apps/web/src/components/ui/BrandSchematic.tsx      |   23 +
 apps/web/src/components/ui/Button.tsx              |   20 +-
 apps/web/src/components/ui/Card.tsx                |   17 +-
 apps/web/src/components/ui/DataTable.tsx           |   38 +
 apps/web/src/components/ui/Dialog.tsx              |   81 ++
 apps/web/src/components/ui/EmptyState.tsx          |    6 +-
 apps/web/src/components/ui/ErrorBoundary.tsx       |   14 +-
 apps/web/src/components/ui/Field.tsx               |   39 +
 apps/web/src/components/ui/GlowCard.tsx            |  131 +--
 apps/web/src/components/ui/Input.tsx               |   14 +
 apps/web/src/components/ui/LiveIndicator.tsx       |   47 +
 apps/web/src/components/ui/MetricCard.tsx          |  116 +-
 apps/web/src/components/ui/Popover.tsx             |   85 ++
 apps/web/src/components/ui/SegmentedControl.tsx    |   24 +
 apps/web/src/components/ui/Select.tsx              |   15 +
 apps/web/src/components/ui/Skeleton.tsx            |    3 +-
 apps/web/src/components/ui/StatusBadge.tsx         |   99 +-
 apps/web/src/components/ui/StatusChip.tsx          |   17 +
 apps/web/src/components/ui/Tabs.tsx                |   50 +
 apps/web/src/components/ui/TelemetryChart.tsx      |   61 ++
 apps/web/src/components/ui/Toast.tsx               |   28 +
 .../components/ui/__tests__/Primitives.test.tsx    |   96 ++
 apps/web/src/components/ui/statusStyles.ts         |   10 +
 apps/web/src/context/AlertContext.tsx              |  268 +++++
 apps/web/src/context/AuthContext.tsx               |   34 +
 apps/web/src/context/DeviceContext.tsx             |    8 +-
 apps/web/src/context/ThemeContext.tsx              |   32 +-
 apps/web/src/context/WebSocketContext.tsx          |    9 +
 .../web/src/context/__tests__/AuthContext.test.tsx |   66 ++
 .../src/context/__tests__/ThemeContext.test.tsx    |   93 ++
 apps/web/src/index.css                             |  447 +++++++-
 apps/web/src/lib/__tests__/api.test.ts             |   58 +
 apps/web/src/lib/__tests__/historyService.test.ts  |  632 +++++++++++
 apps/web/src/lib/__tests__/wsClient.test.ts        |  104 ++
 apps/web/src/lib/adminUtils.ts                     |  124 +++
 apps/web/src/lib/alertUtils.ts                     |  194 ++++
 apps/web/src/lib/api.ts                            |  173 ++-
 apps/web/src/lib/historyService.ts                 |  595 +++++++++++
 apps/web/src/lib/wsClient.ts                       |   24 +-
 apps/web/src/pages/AdminFleetPage.tsx              |  438 ++++++++
 apps/web/src/pages/AlertsPage.tsx                  |  937 ++++++----------
 apps/web/src/pages/DashboardPage.tsx               |  379 +++----
 apps/web/src/pages/DevicesPage.tsx                 |  148 ++-
 apps/web/src/pages/EnergyPage.tsx                  |  628 +++++++++--
 apps/web/src/pages/HistoryPage.tsx                 | 1115 ++++++--------------
 apps/web/src/pages/LoginPage.tsx                   |  162 +--
 apps/web/src/pages/RegisterPage.tsx                |  373 ++-----
 apps/web/src/pages/ReportsPage.tsx                 | 1011 ++++++++++--------
 .../src/pages/__tests__/AdminFleetPage.test.tsx    |  386 +++++++
 apps/web/src/pages/__tests__/AlertsPage.test.tsx   |  200 ++++
 apps/web/src/pages/__tests__/EnergyPage.test.tsx   |  188 ++++
 apps/web/src/pages/__tests__/HistoryPage.test.tsx  |  219 ++++
 apps/web/src/pages/__tests__/RegisterPage.test.tsx |    2 +-
 apps/web/src/pages/__tests__/ReportsPage.test.tsx  |  151 +++
 apps/web/src/test/setup.ts                         |   15 +
 apps/web/tailwind.config.js                        |   95 +-
 apps/web/vercel.json                               |   30 +-
 apps/web/vite.config.d.ts                          |    2 +-
 apps/web/vite.config.js                            |   68 +-
 apps/web/vite.config.ts                            |   69 +-
 contract/openapi.yaml                              |  172 ++-
 contract/ws.md                                     |   23 +
 docs/DEPLOY_VERCEL.md                              |  142 +++
 docs/PM_FIRMWARE_GUIDE.md                          |  180 ++++
 docs/REMOTE_TEST.md                                |  142 +++
 docs/design/app-shell.md                           |   31 +
 docs/design/build-pages-preview.mjs                |   15 +
 docs/design/build-primitives-preview.mjs           |   22 +
 docs/design/build-shell-preview.mjs                |   26 +
 docs/design/check-contrast.mjs                     |   82 ++
 docs/design/contrast.md                            |   66 ++
 docs/design/depth-refinement.md                    |   33 +
 docs/design/design.md                              |  276 +++++
 docs/design/foundations.md                         |   27 +
 docs/design/pages-and-accessibility.md             |   45 +
 docs/design/pages-preview-state.tsx                |   61 ++
 docs/design/pages-preview.html                     |    2 +
 docs/design/pages-preview.tsx                      |   19 +
 docs/design/primitives-preview.html                |   13 +
 docs/design/primitives-preview.tsx                 |  101 ++
 docs/design/primitives.md                          |   65 ++
 docs/design/shell-preview-join.tsx                 |    9 +
 docs/design/shell-preview-state.tsx                |   51 +
 docs/design/shell-preview.html                     |   13 +
 docs/design/shell-preview.tsx                      |   33 +
 docs/design/stitch/alerts/code.html                |  464 ++++++++
 docs/design/stitch/alerts/screen.png               |  Bin 0 -> 352739 bytes
 docs/design/stitch/cost_and_tariffs/code.html      |  569 ++++++++++
 docs/design/stitch/cost_and_tariffs/screen.png     |  Bin 0 -> 405836 bytes
 docs/design/stitch/create_account/code.html        |  120 +++
 docs/design/stitch/create_account/screen.png       |  Bin 0 -> 152158 bytes
 docs/design/stitch/dashboard/code.html             |  263 +++++
 docs/design/stitch/dashboard/screen.png            |  Bin 0 -> 309250 bytes
 docs/design/stitch/dashboard_mobile/code.html      |  202 ++++
 docs/design/stitch/dashboard_mobile/screen.png     |  Bin 0 -> 203485 bytes
 docs/design/stitch/dashboard_offline/code.html     |  363 +++++++
 docs/design/stitch/dashboard_offline/screen.png    |  Bin 0 -> 484155 bytes
 .../device_registration_claim_code/code.html       |  398 +++++++
 .../device_registration_claim_code/screen.png      |  Bin 0 -> 196502 bytes
 docs/design/stitch/device_settings/code.html       |  283 +++++
 docs/design/stitch/device_settings/screen.png      |  Bin 0 -> 416273 bytes
 docs/design/stitch/devices_and_outlets/code.html   |  717 +++++++++++++
 docs/design/stitch/devices_and_outlets/screen.png  |  Bin 0 -> 446093 bytes
 docs/design/stitch/energy/code.html                |  548 ++++++++++
 docs/design/stitch/energy/screen.png               |  Bin 0 -> 365108 bytes
 docs/design/stitch/fleet/code.html                 |  642 +++++++++++
 docs/design/stitch/fleet/screen.png                |  Bin 0 -> 362448 bytes
 docs/design/stitch/history/code.html               |  456 ++++++++
 docs/design/stitch/history/screen.png              |  Bin 0 -> 410802 bytes
 docs/design/stitch/history_mobile/code.html        |  373 +++++++
 docs/design/stitch/history_mobile/screen.png       |  Bin 0 -> 193181 bytes
 docs/design/stitch/live_monitoring/code.html       |  487 +++++++++
 docs/design/stitch/live_monitoring/screen.png      |  Bin 0 -> 379195 bytes
 .../relay_confirmation_sheet_mobile/code.html      |  195 ++++
 .../relay_confirmation_sheet_mobile/screen.png     |  Bin 0 -> 177089 bytes
 docs/design/stitch/safety_and_alerts/code.html     |  649 ++++++++++++
 docs/design/stitch/safety_and_alerts/screen.png    |  Bin 0 -> 443155 bytes
 docs/design/stitch/sign_in/code.html               |  102 ++
 docs/design/stitch/sign_in/screen.png              |  Bin 0 -> 84698 bytes
 docs/design/stitch/voltflow_ui/DESIGN.md           |  276 +++++
 docs/design/stitch/waiting_for_approval/code.html  |   90 ++
 docs/design/stitch/waiting_for_approval/screen.png |  Bin 0 -> 162363 bytes
 docs/design/typography-and-motion.md               |   30 +
 firmware/tools/make-pm-pack.ps1                    |  315 ++++++
 firmware/voltflow_mqtt_bench/secrets.example.h     |    9 +
 .../voltflow_mqtt_bench/voltflow_mqtt_bench.ino    |   16 +
 package-lock.json                                  |   50 +
 package.json                                       |    4 +-
 packages/shared/src/schemas/alerts.schema.ts       |   33 +
 packages/shared/src/schemas/api.schema.ts          |   35 +-
 packages/shared/src/schemas/index.ts               |    1 +
 packages/shared/src/types/alerts.ts                |   41 +
 packages/shared/src/types/api.ts                   |    2 +-
 packages/shared/src/types/index.ts                 |    1 +
 packages/shared/src/types/ws.ts                    |    8 +
 .../migrations/20261111000000_alert_events.sql     |  129 +++
 supabase/tests/rls_tests.sql                       |  109 ++
 supabase/tests/verify_alert_events.sql             |  453 ++++++++
 192 files changed, 23398 insertions(+), 5115 deletions(-)
```
### git diff --stat HEAD

```text
 apps/web/index.html                                |   6 +-
 .../web/src/components/admin/CreateDeviceModal.tsx |   4 +-
 apps/web/src/components/admin/DeviceLabelModal.tsx |   4 +-
 apps/web/src/components/admin/EditDeviceModal.tsx  |   4 +-
 .../src/components/admin/RotateClaimCodeModal.tsx  |   4 +-
 .../components/admin/ShowOnceClaimCodeModal.tsx    |   4 +-
 .../src/components/devices/DeviceMembersCard.tsx   |   4 +-
 apps/web/src/components/layout/AppShell.tsx        |  15 +-
 apps/web/src/components/layout/DeviceSwitcher.tsx  |   4 +-
 apps/web/src/components/layout/Sidebar.tsx         |  28 +-
 apps/web/src/components/layout/TopBar.tsx          |  10 +-
 .../monitoring/EnergyConsumptionCard.tsx           |  57 ++--
 .../components/monitoring/GridEfficiencyCard.tsx   |  52 +---
 .../monitoring/HistoryTimeSeriesChart.tsx          |  28 +-
 .../src/components/monitoring/PowerTriangle.tsx    |   8 +-
 .../src/components/monitoring/RelayControlCard.tsx |   5 +-
 apps/web/src/components/ui/AuthFrame.tsx           |  22 +-
 apps/web/src/components/ui/Banner.tsx              |   2 +-
 apps/web/src/components/ui/BrandSchematic.tsx      |  32 ++-
 apps/web/src/components/ui/Button.tsx              |   6 +-
 apps/web/src/components/ui/Card.tsx                |   2 +-
 apps/web/src/components/ui/DataTable.tsx           |   2 +-
 apps/web/src/components/ui/Dialog.tsx              |   2 +-
 apps/web/src/components/ui/EmptyState.tsx          |   2 +-
 apps/web/src/components/ui/GlowCard.tsx            |   2 +-
 apps/web/src/components/ui/Input.tsx               |   2 +-
 apps/web/src/components/ui/LiveIndicator.tsx       |   2 +-
 apps/web/src/components/ui/MetricCard.tsx          |   4 +-
 apps/web/src/components/ui/Popover.tsx             |   2 +-
 apps/web/src/components/ui/SegmentedControl.tsx    |   4 +-
 apps/web/src/components/ui/Select.tsx              |   2 +-
 apps/web/src/components/ui/Skeleton.tsx            |   2 +-
 apps/web/src/components/ui/StatusBadge.tsx         |   2 +-
 apps/web/src/components/ui/StatusChip.tsx          |   2 +-
 apps/web/src/components/ui/Tabs.tsx                |   4 +-
 apps/web/src/components/ui/Toast.tsx               |   2 +-
 apps/web/src/index.css                             | 304 ++++++++++++---------
 apps/web/src/pages/AdminFleetPage.tsx              |  38 +--
 apps/web/src/pages/AlertsPage.tsx                  |  24 +-
 apps/web/src/pages/DashboardPage.tsx               | 244 ++++++++---------
 apps/web/src/pages/DevicesPage.tsx                 |  90 +++---
 apps/web/src/pages/EnergyPage.tsx                  |  20 +-
 apps/web/src/pages/HistoryPage.tsx                 |   8 +-
 apps/web/src/pages/ReportsPage.tsx                 |  44 +--
 apps/web/tailwind.config.js                        |  18 +-
 45 files changed, 549 insertions(+), 578 deletions(-)
```
