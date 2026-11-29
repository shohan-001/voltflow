# VoltFlow follow-up polish

## Motion

The implementation follows the approved ten moments. CSS handles the visible changes. Reduced motion suppresses movement and pulsing. The first auth entrance is scoped to the current document, survives auth route navigation, and can play again after a reload.

| Moment | Component | Duration and easing |
|---|---|---|
| Auth form appears | AuthFrame | 200 ms enter |
| Primary button press and release | Button stylesheet | 100 ms enter or exit |
| Popover appears | Popover | 180 ms enter |
| Confirmation dialog appears | Dialog | 200 ms enter |
| Navigation drawer appears | AppShell and Dialog | 300 ms enter |
| Switch pending label | RelayControlCard | 1,200 ms ease-in-out pulse |
| Meter reports a changed switch state | RelayControlCard | 200 ms enter |
| Threshold status changes colour | MetricCard | 150 ms ease-out |
| Historical plot appears | HistoryTimeSeriesChart | 200 ms enter |
| Confirmed command result appears | RelayControlCard | 180 ms enter |

Enter is cubic-bezier(.2, 0, 0, 1) and exit is cubic-bezier(.4, 0, 1, 1). Menus, dialogs, drawers and result banners retain immediate dismissal. Their proposed exit fades remain pending because these surfaces currently close or unmount synchronously. Plot fade covers the existing chart container, including its canvas axes. Live figures update immediately.

An eight-second Chromium fixture run with one synthetic meter tick per second and CDP 4× CPU throttling produced 481 frame callbacks. Median and p95 were 16.7 ms, maximum 16.8 ms, with zero observed long tasks. This measures the local fixture, without a physical meter or live broker. The reported switch changed after a fixture report. Reduced motion returned a computed switch transition duration of 0 s. [Motion frames](../ui/polish-after/motion/)

## Page and copy changes

| Screen | Previous | Revised | Hierarchy or reason |
|---|---|---|---|
| Sign in | Claim or join a meter | Create account | One focused sign-in column and one registration action |
| Register | Complete registration | Create account | Group account fields and device-label fields |
| Forgot and reset password | Shared large panel | Logo, title, one action | Quiet recovery flow |
| Approval pending | Request pending approval | Waiting for approval | Removed repeated warning panel |
| Live dashboard | Long alarm panel and decorative schematic | Compact alert, power and switch | Lead with current use, then the physical action |
| Offline dashboard | Red icon, Offline badge, hardware jargon | Meter offline, last seen, Refresh status | Removed redundant icon and badge |
| Devices | Four equal summary cards with icons | Quiet line of counts and readings | Lists get more visible space. Missing firmware and revision read Unavailable. |
| History | Historical Telemetry & Rollup Inspector, Supabase RPC, Safe Auto-Guard | History, Readings grouped by interval | Chart context uses visible time interval and the export remains available |
| Energy | Estimate badge and Reactive Overhead | Estimated cost, flat rate, Reactive energy | Period consumption and estimate share the top row. Removed the success badge. |
| Alerts | Active / Open, Resolved / Closed, All Events | Open, Resolved, All | Severity and acknowledgment stay near the event |
| Fleet | Campus Fleet Administration and four metric cards | Fleet, Provision outlet, search first | Removed duplicate heading and equal card row |

Outstanding visual refinements include the fleet table at phone width, reordering pending versus approved device sections, further layout simplification in History and Energy, and the pass over secondary routes and remaining copy findings below. These were not treated as complete.

Visible text and locator updates are in RegisterPage, AlertsPage, AdminFleetPage, EnergyPage and HistoryPage tests. They continue to assert the existing submit, filter, role and acknowledgment flows. Snapshot screenshots were made from local fixture data. [Current captures](../ui/polish-after/)

## Mechanical sweep

Matches are lexical candidates across TSX and CSS, excluding tests. Some punctuation occurs in legitimate units and Markdown-like text. The legacy font-mono class resolves to Inter. A source animation utility can also remain inert under the scoped stylesheet. Counts cover the pre-polish snapshot to the follow-up, so they include the preceding shell work.

### Uppercase or tracking utilities

36 before / 31 after.

Before files: `components/admin/CreateDeviceModal.tsx` (1), `components/admin/DeviceLabelModal.tsx` (7), `components/admin/ShowOnceClaimCodeModal.tsx` (10), `components/devices/ClaimCodeModal.tsx` (1), `components/devices/JoinDeviceModal.tsx` (2), `components/monitoring/GridEfficiencyRingsCard.tsx` (2), `components/monitoring/HardwareTerminalCard.tsx` (2), `pages/AdminAnnouncementsPage.tsx` (1), `pages/AdminFleetPage.tsx` (5), `pages/LoginPage.tsx` (2), `pages/NotificationSettingsPage.tsx` (1), `pages/RegisterPage.tsx` (2).

After files: `components/admin/CreateDeviceModal.tsx` (1), `components/admin/DeviceLabelModal.tsx` (7), `components/admin/ShowOnceClaimCodeModal.tsx` (10), `components/devices/ClaimCodeModal.tsx` (1), `components/devices/JoinDeviceModal.tsx` (2), `components/monitoring/GridEfficiencyRingsCard.tsx` (2), `components/monitoring/HardwareTerminalCard.tsx` (2), `pages/AdminAnnouncementsPage.tsx` (1), `pages/LoginPage.tsx` (2), `pages/NotificationSettingsPage.tsx` (1), `pages/RegisterPage.tsx` (2).

### Middle-dot or spaced-slash strings

99 before / 93 after.

Before files: `components/admin/CreateDeviceModal.tsx` (2), `components/admin/DeviceLabelModal.tsx` (1), `components/admin/EditDeviceModal.tsx` (1), `components/brand/Logo.tsx` (2), `components/devices/DeviceMembersCard.tsx` (5), `components/layout/DeviceSwitcher.tsx` (2), `components/monitoring/GridEfficiencyRingsCard.tsx` (7), `components/monitoring/HardwareTerminalCard.tsx` (3), `components/monitoring/HistoryTimeSeriesChart.tsx` (3), `components/monitoring/PowerTriangle.tsx` (2), `components/monitoring/RelayControlCard.tsx` (1), `components/monitoring/RollingHistoryChart.tsx` (3), `components/ui/AuthFrame.tsx` (1), `components/ui/MetricCard.tsx` (1), `components/ui/OutletIcon.tsx` (1), `components/ui/TelemetryChart.tsx` (3), `context/WebSocketContext.tsx` (1), `index.css` (7), `pages/AdminAnnouncementsPage.tsx` (4), `pages/AdminFleetPage.tsx` (4), `pages/AlertsPage.tsx` (6), `pages/DashboardPage.tsx` (14), `pages/DevicesPage.tsx` (5), `pages/EnergyPage.tsx` (4), `pages/HistoryPage.tsx` (3), `pages/LoginPage.tsx` (2), `pages/ReportsPage.tsx` (5), `pages/ResetPasswordPage.tsx` (1), `test/AdminAnnouncementsPage.test.tsx` (5).

After files: `components/admin/CreateDeviceModal.tsx` (2), `components/admin/DeviceLabelModal.tsx` (1), `components/admin/EditDeviceModal.tsx` (1), `components/brand/Logo.tsx` (2), `components/devices/DeviceMembersCard.tsx` (5), `components/layout/DeviceSwitcher.tsx` (1), `components/monitoring/GridEfficiencyRingsCard.tsx` (7), `components/monitoring/HardwareTerminalCard.tsx` (3), `components/monitoring/HistoryTimeSeriesChart.tsx` (3), `components/monitoring/PowerTriangle.tsx` (2), `components/monitoring/RelayControlCard.tsx` (1), `components/monitoring/RollingHistoryChart.tsx` (3), `components/ui/MetricCard.tsx` (1), `components/ui/OutletIcon.tsx` (1), `components/ui/TelemetryChart.tsx` (3), `context/WebSocketContext.tsx` (1), `index.css` (10), `pages/AdminAnnouncementsPage.tsx` (4), `pages/AdminFleetPage.tsx` (5), `pages/AlertsPage.tsx` (2), `pages/DashboardPage.tsx` (11), `pages/DevicesPage.tsx` (5), `pages/EnergyPage.tsx` (4), `pages/HistoryPage.tsx` (2), `pages/LoginPage.tsx` (2), `pages/ReportsPage.tsx` (5), `pages/ResetPasswordPage.tsx` (1), `test/AdminAnnouncementsPage.test.tsx` (5).

### Arrow glyphs

1 before / 0 after.

Before files: `pages/DashboardPage.tsx` (1).

After files: none.

### Legacy font-mono utilities

155 before / 142 after.

Before files: `App.tsx` (1), `components/admin/CreateDeviceModal.tsx` (4), `components/admin/DeviceLabelModal.tsx` (5), `components/admin/EditDeviceModal.tsx` (4), `components/admin/RotateClaimCodeModal.tsx` (1), `components/admin/ShowOnceClaimCodeModal.tsx` (5), `components/monitoring/GridEfficiencyRingsCard.tsx` (4), `components/monitoring/HardwareTerminalCard.tsx` (2), `components/monitoring/HistoryTimeSeriesChart.tsx` (1), `components/monitoring/PowerTriangle.tsx` (4), `components/monitoring/RollingHistoryChart.tsx` (3), `context/AlertContext.tsx` (3), `pages/AdminAnnouncementsPage.tsx` (3), `pages/AdminFleetPage.tsx` (13), `pages/AlertsPage.tsx` (6), `pages/DashboardPage.tsx` (6), `pages/DevicesPage.tsx` (23), `pages/EnergyPage.tsx` (21), `pages/HistoryPage.tsx` (20), `pages/LoginPage.tsx` (1), `pages/NotificationSettingsPage.tsx` (1), `pages/ReportsPage.tsx` (24).

After files: `App.tsx` (1), `components/admin/CreateDeviceModal.tsx` (4), `components/admin/DeviceLabelModal.tsx` (5), `components/admin/EditDeviceModal.tsx` (4), `components/admin/RotateClaimCodeModal.tsx` (1), `components/admin/ShowOnceClaimCodeModal.tsx` (5), `components/monitoring/GridEfficiencyRingsCard.tsx` (4), `components/monitoring/HardwareTerminalCard.tsx` (2), `components/monitoring/HistoryTimeSeriesChart.tsx` (1), `components/monitoring/PowerTriangle.tsx` (4), `components/monitoring/RollingHistoryChart.tsx` (3), `context/AlertContext.tsx` (3), `pages/AdminAnnouncementsPage.tsx` (3), `pages/AdminFleetPage.tsx` (8), `pages/AlertsPage.tsx` (6), `pages/DashboardPage.tsx` (6), `pages/DevicesPage.tsx` (15), `pages/EnergyPage.tsx` (21), `pages/HistoryPage.tsx` (20), `pages/LoginPage.tsx` (1), `pages/NotificationSettingsPage.tsx` (1), `pages/ReportsPage.tsx` (24).

### Card wrappers

49 before / 40 after.

Before files: `components/auth/AdminRoute.tsx` (1), `components/devices/DeviceMembersCard.tsx` (1), `components/monitoring/EnergyConsumptionCard.tsx` (1), `components/monitoring/GridEfficiencyCard.tsx` (1), `components/monitoring/PowerTriangle.tsx` (1), `components/monitoring/RelayActivityPanel.tsx` (1), `components/monitoring/RelayControlCard.tsx` (1), `pages/AdminAnnouncementsPage.tsx` (2), `pages/AdminFleetPage.tsx` (5), `pages/AlertsPage.tsx` (2), `pages/DashboardPage.tsx` (10), `pages/DevicesPage.tsx` (7), `pages/EnergyPage.tsx` (8), `pages/HistoryPage.tsx` (2), `pages/NotificationSettingsPage.tsx` (1), `pages/ReportsPage.tsx` (5).

After files: `components/auth/AdminRoute.tsx` (1), `components/devices/DeviceMembersCard.tsx` (1), `components/monitoring/EnergyConsumptionCard.tsx` (1), `components/monitoring/GridEfficiencyCard.tsx` (1), `components/monitoring/PowerTriangle.tsx` (1), `components/monitoring/RelayActivityPanel.tsx` (1), `components/monitoring/RelayControlCard.tsx` (1), `pages/AdminAnnouncementsPage.tsx` (2), `pages/AdminFleetPage.tsx` (1), `pages/AlertsPage.tsx` (2), `pages/DashboardPage.tsx` (9), `pages/DevicesPage.tsx` (3), `pages/EnergyPage.tsx` (8), `pages/HistoryPage.tsx` (2), `pages/NotificationSettingsPage.tsx` (1), `pages/ReportsPage.tsx` (5).

### Gradient or glow declarations

4 before / 1 after.

Before files: `index.css` (2), `pages/DevicesPage.tsx` (2).

After files: `pages/DevicesPage.tsx` (1).

### Styled spans within headings

0 before / 0 after.

Before files: none.

After files: none.

### Numbered display markers

0 before / 0 after.

Before files: none.

After files: none.

### Translated hover or fade-up utilities

1 before / 1 after.

Before files: `context/AlertContext.tsx` (1).

After files: `context/AlertContext.tsx` (1).


## Verification and release gate

| Check | Motion checkpoint | Follow-up final |
|---|---|---|
| Workspace typecheck | Exit 0 | Exit 0 |
| Full web tests | 156 passed across 23 files | 156 passed across 23 files |
| Production build with nonfunctional public fixture settings | Exit 0, 5.42 s | Exit 0, 6.63 s |

The latest settled contrast sample found zero failing visible text elements in ten route entry states per theme. The glass tint calculation over black and white remained 4.61:1 and 6.69:1 in light, 9.70:1 and 5.26:1 in dark. Chart canvas, SVG and unopened dialog content were outside that sample. The full capture matrix completed for 12 states, 2 themes and 3 viewports. Five enlarged auth states, no-blur and footer views, and 22 motion images are also available.

The switch fixture kept aria-checked true during pending and after the command result. An independent meter OFF report changed it to false. The threshold screenshot exercises the rendered style transition through a fixture-only class change.

UI-P4 stopped at the required first gate. Git returned “not a git repository” for the current branch check. A no-index comparison with the pre-polish source snapshot reported 31 files, 396 insertions and 420 deletions under apps/web/src across both implementation passes. origin/main comparison, release QA, commits, conflict check, push and remote review remain pending. No deployment or real-device verification was performed.

The native audit is ready at [MOBILE_PLAN.md](../mobile/MOBILE_PLAN.md). The guide requests owner approval after that audit and an explicit package identifier before a release build.

## Release checks on origin/main at 899d3a5

Typecheck passed. All 156 web tests across 23 files passed. The production build with fixture settings completed in 8.06 s. The output included seven local WOFF2 files and zero matches for the four mock or preview markers and the inspected remote font hosts.

Axe found zero WCAG-tagged violations in 44 fixture combinations spanning eleven routes, two themes and two viewport widths after accessible-name and contrast fixes. Lighthouse on the locally served production sign-in page returned 100 for performance, accessibility and best practices after the alert toast container gained an explicit group role. That change affects only the container markup. No authentication, alert transport or data flow changed. The keyboard and reduced-motion checks in the earlier reports used fixtures.
