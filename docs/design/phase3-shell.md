# Phase 3 · Direction C shell

[Desktop, light](phase3-1440-light.png) · [Phone, dark](phase3-390-dark.png)

The desktop navigation and device controls share one floating header. The existing mobile navigation opens in a solid sheet. The device selector, account menu, alert list and telemetry chip have opaque surfaces. The shell owns the glass wrapper above the components that subscribe to telemetry. The dashboard in the screenshots is the existing page awaiting Phase 4.

## Checks

Chrome rendered the real shell and dashboard with the production stylesheet. At 390 × 844 in dark mode and 1440 × 960 in light mode, the document fit horizontally and had one visible element with a backdrop filter. The device selector switched to the second outlet and back. The profile opened and accepted Escape. On the phone the navigation sheet opened and exposed the Devices link. The web suite exercised the existing shell actions and relay reporting contracts.

## Simulator frame timing

The host reported an Intel Core i7-1355U. Each run used headless Chrome at 1440 × 960, a 1.5-second warm-up and a 30.5-second observation window. A second profile used Chrome's 4× CPU slowdown. The page stayed stationary with live measurements visible.

The repository's DeviceSimulator ran its motor scenario every second and published MQTT packets to a local Aedes broker over paired Node streams. A review-only browser bridge mapped each received packet to the dashboard reading and rolling buffer. Chrome checked the displayed active power two animation frames after delivery. The isolated review exercised the real components, with zero HTTP(S) requests. This measures UI rendering independently of the hosted API, broker latency and authentication.

| Chrome CPU setting | Reports visible / received | Frame intervals | Median | P95 | P99 | Maximum | Intervals >25 ms | Long tasks ≥50 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Native | 30/30 | 1,830 | 16.7 ms | 16.8 ms | 16.9 ms | 20.9 ms | 0 | 0 |
| 4× slowdown | 30/30 | 1,827 | 16.7 ms | 16.9 ms | 17.0 ms | 50.0 ms | 3 | 0 |

Frame intervals come from consecutive requestAnimationFrame timestamps. The 25 ms threshold identifies likely missed refreshes at the observed 60 Hz cadence. It is a proxy for presentation timing. Physical display drops were not measured. Another browser review ran during part of the throttled sample.

## Build and scope

Workspace typecheck exited 0. Web tests passed 133/133 in 17 files (18.24 s). The production build succeeded in 9.43 s with Vite's chunk-size warning. The final case-sensitive scan found zero files containing “Preview mode”, zero containing “mockServiceWorker” and one containing “msw”.

Phase 3 edited AppShell, Sidebar, TopBar, DeviceSwitcher and LiveIndicator. It added this report and the two linked screenshots under docs/design. All five source edits are within apps/web/src. No tests, package files, build configuration, routes or contexts changed in this phase.
