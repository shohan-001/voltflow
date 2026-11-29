# VoltFlow web polish plan

**Approved on 29 November 2026.** The approved direction uses a compact instrument header, a power-first dashboard and one static energy register. Start with the header and the mobile alerts row. They recover space and bring the user's next action into view on every meter.

## Evidence

[Before screenshots](../ui/polish-before/) · 11 states × 2 themes × 3 viewports = **66 PNGs**, plus [dark dashboard with blur disabled](../ui/polish-before/dashboard-live-dark-1440-no-blur.png). Each filename ends in theme and viewport width. Viewport heights are 900, 1024 and 844 px for widths 1440, 768 and 390 respectively. Screenshots show the first viewport. Findings below the fold also use source inspection.

The audit used a temporary Vite build of this checkout's page components with the local pages-preview fixtures extended for registration, alerts, history RPC results, fleet and offline state. The browser served only local build assets through request interception. The pending screen followed a successful fictional form submission. The fixture user has owner and admin privileges, two outlets and one open frequency warning. Dates, totals and identity in these captures are examples. The dashboard's warning is present deliberately so its priority can be assessed. Source references below are relative to `apps/web/src/` unless otherwise marked. The rubric is [VoltFlow UI skills, §8](skills/VOLTFLOW_UI_SKILLS.md).

### Shared findings

| Surface | Evidence | Proposed correction |
|---|---|---|
| Auth header and footer | `components/ui/AuthFrame.tsx:7`, `:9`, `:11`, `:28`. The 64 px floating header pairs the logo with “Energy monitor”. The footer repeats the same description with a middle dot. The logo has no sign-in link. | Link the existing brand lockup to sign-in, remove the descriptor and keep the footer on the form's reading axis. A public visitor has no connection status to display. |
| Signed-in header | `components/layout/AppShell.tsx:30`, `layout/TopBar.tsx:73`, `:76`, `:94` (the latter two paths are under `components/`). The navigation and controls stack. Measured chrome was 177 px at 1440, **217 px at 768**, and 164 px at 390, before outer margins. The mobile selector consumes an entire row. | Separate navigation from a single 56 px header. Put the page name, selected outlet and connection state in predictable positions. Retain the skip link and keyboard-operable menus. |
| Signed-in footer | `components/layout/AppShell.tsx:34` and `:36`. The content scroller ends after the route. No common footer gives build or connection context. | Put the footer at the end of this scroller. Keep it out of the fixed viewport chrome. |
| Surface treatment | `index.css:108` adds two decorative radial washes behind auth and app content. `components/ui/MetricCard.tsx:27` gives unrelated quantities the same padding, radius and border. | Remove the washes. Reserve panel boundaries for actions or genuinely independent groups. On lists use reading order, shared columns and dividers. |

### Screen audit

Each row includes the applicable shared header and footer findings above. The links open the 390 px light captures where crowding is easiest to see. Full-size light and dark counterparts follow the same naming convention.

| Screen | Remaining tells, hierarchy, spacing and copy | First revision |
|---|---|---|
| [Sign in](../ui/polish-before/sign-in-light-390.png) | `pages/LoginPage.tsx:80`, `:180` and `components/ui/AuthFrame.tsx:15`. A floating header, centered panel and slogan footer frame a short form. The account link describes claiming hardware, although it opens registration. The development-only branch at `LoginPage.tsx:151` also repeats “Dev Only” with tracked capitals and dot-separated metadata. That branch is absent from these captures. | Keep the forgotten-password link beside the password field, name the registration link “Create account” and use a single form column. |
| [Register](../ui/polish-before/register-light-390.png) | `pages/RegisterPage.tsx:213`, `:313`, `:339`, `:346`. A long centered panel puts the device-label fields and submit action below the first phone viewport. “Registering meter” changes the apparent object of the task. Code typography on the two identifiers is appropriate. | Start the long form closer to the logo. Separate account details from device-label details with one meaningful heading and 24 px space. Use “Create account” and “Creating account…”. Preserve validation and field hints. |
| [Forgot password](../ui/polish-before/forgot-password-light-390.png) | `pages/ForgotPasswordPage.tsx:55`, `:56`, `:102`. The single input inherits the same heavy frame as registration. A divider, extra padding and “Remembered your password?” make the return link compete with the submit action. | “Enter the email address you use for VoltFlow.” Keep “Send reset link”, then a plain “Back to sign in”. Retain the neutral account-existence confirmation and resend cooldown. |
| [Waiting for approval](../ui/polish-before/waiting-for-approval-light-390.png) | `pages/RegisterPage.tsx:191`, `:198`, `:202`, `:204`. Title, introduction, paragraph and warning restate the same wait. Two full-width buttons give a completed request the weight of another form. | “Waiting for approval”. Identify the submitted account once and explain that the meter owner reviews the request. Keep “Go to dashboard” primary and sign-in secondary. Preserve automatic sign-in failure recovery. |
| [Dashboard, live](../ui/polish-before/dashboard-live-light-390.png) | `pages/DashboardPage.tsx:362`, `:368`, `:379`, `:382`, `:456`, `:480`, `:555`. A trailing arrow, middle-dot metadata, alert panel, outlet panel and status chips precede power. In the phone capture the power value only appears near the bottom. Repeated metric tiles obscure the distinction between the primary reading and supporting values. | Keep an active warning discoverable in one concise row with a severity word, then power, outlet switch, aligned measurement rows and lifetime totals. Move metadata to the selector. Retain all diagnostics and activity further down. |
| [Dashboard, offline](../ui/polish-before/dashboard-offline-light-390.png) | `pages/DashboardPage.tsx:167`, `:170`, `:172`, `:175`, `:184`. The header state, red icon, badge, title and sentence repeat offline. A nested box gives last-seen information more framing than the recovery action. “ESP32 Wi-Fi module” assumes hardware familiarity. | “Meter offline”, named outlet, last seen, “Check the outlet's power and Wi-Fi connection” and “Refresh status”. Keep the reported switch value explicitly historical when known. Never infer a physical off state from lost contact. |
| [Devices](../ui/polish-before/devices-light-390.png) | `pages/DevicesPage.tsx:152`, `:330`, `:344`, `:358`, `:372`, `:441`. Four similar summary cards precede the first outlet. Names and IDs share dot-separated metadata. “Admin Fleet Console” and “Join Outlet” change voice. `:478` and `:482` substitute plausible firmware and revision strings when absent. | Put the selected outlet and pending requests first. Reduce counts to one line. Use “Join outlet”, “Fleet” and “Unavailable” for missing hardware metadata. Keep owner-only actions and joins available. |
| [History](../ui/polish-before/history-light-390.png) | `pages/HistoryPage.tsx:214`, `:222`, `:263`, `:289`, `:362`, `:392`. “Historical Telemetry & Rollup Inspector”, “Supabase RPC” and “Safe Auto-Guard” describe the implementation. On phones the wrapped time selector, resolution and parameter buttons precede the chart. The table measures 500 px. | Use “History”; put metric, range and human-readable interval above the chart. Show minimum, maximum and average in aligned rows. Keep custom dates, CSV export and accessible tabular detail. |
| [Energy](../ui/polish-before/energy-light-390.png) | `pages/EnergyPage.tsx:311`, `:331`, `:348`, `:370`, `:383`, `:414`. Four peer cards separate consumption from its estimate. A success chip makes an estimate look like a positive outcome. “Reactive Overhead” implies a judgement about a measured quantity. The interval table is 756 px at phone width. | Lead with energy used during the selected period. Place “Estimated cost” next to its LKR/kWh rate. Label reactive energy in kVArh. Keep peak demand and interval detail secondary. Reserve the register treatment for lifetime counters. |
| [Alerts](../ui/polish-before/alerts-light-390.png) | `pages/AlertsPage.tsx:102`, `:136`, `:165`, `:239`, `:281`, `:331`. Long title and subtitle, synonymous filter labels and a 1,041 px table precede rule details. Severity, open/closed and acknowledgment convey separate facts, yet an open warning also gets danger styling. Peak, time and action require sideways scrolling. | Use “Alerts” and “Open / Resolved / All”. Put severity, event, time and acknowledgment in the primary row. Stack these fields on phones. Keep thresholds and read-only rules available as detail. |
| [Admin fleet](../ui/polish-before/admin-fleet-light-390.png) | `pages/AdminFleetPage.tsx:98`, `:102`, `:105`, `:137`, `:179`, `:195`, `:233`. Tracked eyebrow above a second fleet title, broker jargon, four identical statistic cards and an 860 px table push the first meter and its actions down and sideways. | “Fleet” with “Provision outlet”. Lead with search and a compact online/total count. Show outlet, owner, last seen and the existing actions per row. Keep security-sensitive provisioning and claim-code dialogs behind their existing controls. |

Across the matrix the page body fitted its viewport; wide inner tables still demand horizontal movement. At 768 px Alerts already needs 1,041 px and Fleet 860 px. Use available **content width** to switch list representations. No evidence calls for introducing decorative indices, accent-split headings or a serif marketing treatment. Some legacy class names such as `font-mono` and `glow` are misleading: inspect their token mappings before treating them as visible effects.

## Fonts and tokens

The browser loaded Inter and Manrope on sign-in and recovery. Registration also loaded JetBrains Mono. The stylesheet imports Manrope 300–700, Inter 400/500/600 and JetBrains Mono 400 in `apps/web/src/index.css:1–9`. In `apps/web/tailwind.config.js:60–65`, sans and the legacy mono alias both select Inter, display selects Manrope, and code selects JetBrains Mono. IBM Plex Sans, Plus Jakarta Sans and Space Grotesk appear in the package manifest but did not load in these captures.

| Approved family | Use | npm package | Licence in package |
|---|---|---|---|
| Inter | Proportional text, headings, tabular readings. Include weight 300 for watts. | `@fontsource/inter` | SIL Open Font License 1.1 |
| JetBrains Mono | Device ID, claim code and literal code | `@fontsource/jetbrains-mono` | SIL Open Font License 1.1 |

| Base token | Light | Dark |
|---|---|---|
| Canvas | #F4F5F5 | #0B0E14 |
| Surface | #FFFFFF | #141923 |
| Ink | #1A1A18 | #F1F5F9 |
| Muted ink | #565D62 | #B5BEC9 |
| Divider | #D9DDE0 | #263044 |
| Accent | #B84419 | #FF6600 |

Primary button text uses white in light and canvas ink in dark. Calculated contrast is 5.41:1 and 6.58:1 respectively. Status text for normal, warning and critical uses #236245, #785315 and #9E3636 in light, and #9CC7AB, #E3C58A and #E9A69F in dark. Each exceeds 4.5:1 on the opaque surface. Give each status a word. The approved text colours soften the project's bright signal colours while retaining their meanings. Keep forms and tables opaque. Measure any proposed chrome tint on the lightest and darkest actual backdrops.

| Type role | Size / line height in px |
|---|---|
| Power now | 56/60 at weight 300, 44/48 on phones |
| Lifetime totals and key values | 28/36 |
| Page title | 28/34 desktop, 22/28 phone |
| Reading row and body | 16/24 |
| Section and control | 14/20 |
| Unit, time and hint | 13/18 |

Use tabular-nums for live values, counters, timestamps and table figures. Right-align comparable quantities. Use gaps of 4 px for hints, 8 within a control, 16 between fields, 24 between groups and 32 between tasks. Gutters increase from 16 to 24 to 32 px. Use 12 px radii for controls, 16 for panels, 24 for dialogs and fully rounded status chips. Preserve 44 px targets.

## Layouts

**Auth.** Align the linked logo and form to one reading edge, start registration nearer the top, and replace its fields with one explanation once the request is pending.

```text
[VF VoltFlow]
Sign in           Create account     Reset password    Waiting for approval
Email address     Account details    Email address     Request sent for <email>
Password          Device label       [Send reset link] Owner reviews request
Forgot password?  [Create account]   Back to sign in   [Go to dashboard]
[Sign in]         Back to sign in                      Back to sign in
Create account
---------------------------------------------------------------------------
[VF] VoltFlow
```

**Header.** Give the page, outlet and connection a 56 px row, with full meter details in the selector and theme in the phone user menu.

```text
Desktop | Dashboard | Lab bench outlet v | Live | Alerts 1 | Theme | User |
        |           | Electrical lab     |      |          |       |      |
Phone   | Menu | VF Dashboard | Lab bench v | Bell 1 | User |
        |                     | Live        |        |      |
```

Use drawer navigation when destinations no longer fit. Keep the full outlet name accessible. Preserve all connection states and use “Meter online, no readings” only when online status is known. Show the hairline after the main scroller moves.

**Footer.** Close the content scroller with the real mark, an existing destination and the connection state of the selected meter.

```text
-----------------------------------------------------------------------
[VF] VoltFlow   Build <short revision>   Alerts          Meter offline
```

No web revision variable was identified in the inspected source and Vite configuration. Omit that field until an actual value is available. Public footers show brand and applicable public navigation only.

**Dashboard.** Pair power with the confirmed outlet switch, align the six supporting measurements, then show lifetime counters and existing diagnostics.

```text
[Warning: low frequency                                  View alert]
Power now                              Outlet switch
                        1,191.80 W      On, reported by meter
Warning 3,600 W    Trip 4,000 W         [Switch off]
--------------------------------------------------------------------
RMS voltage          230.40 V    Power factor                  0.980
RMS current           5.180 A    Apparent power          1,230.00 VA
Grid frequency        50.02 Hz   Reactive power magnitude  180.00 var
--------------------------------------------------------------------
Lifetime energy    Active    [143.7842] kWh
                   Reactive   [12.0354] kVArh
Electrical relationships / grid checks / switch activity
```

Values illustrate placement. On phones stack warning, power and switch before the supporting readings. Preserve stale and unknown states. An offline meter leads with last seen and the recovery action.

**Alerts.** Keep severity, event, time and acknowledgment in the same record, stacking the supporting figures beneath the title on phones.

```text
Alerts                                            [Refresh]
[Open] [Resolved] [All]                            1 open
-----------------------------------------------------------
Warning  Low grid frequency                         14:32
         Peak 49.42 Hz       Limit below 49.50 Hz
         Open                                 [Acknowledge]
-----------------------------------------------------------
Read-only rules
```

## Signature

One static meter register presents the two lifetime energy counters. Fixed cells and a shared decimal boundary help a reader compare successive readings. Use the real precision, four fractional digits, blank leading space, and room for 999999.9999. Stack the pair on phones. Expose each complete value and unit once to assistive technology. Missing readings say “No data”. Keep period consumption and estimates in ordinary tabular type.

## Motion

Enter uses cubic-bezier(0.2,0,0,1). Exit uses cubic-bezier(0.4,0,1,1).

| # | Trigger and response | Duration and easing | Must stay still |
|---|---|---|---|
| 1 | First auth mount fades in the form once | 200 ms enter | Logo and individual fields |
| 2 | Primary press changes colour | 100 ms enter/exit | Label, bounds and adjacent controls |
| 3 | Menu opens/closes with opacity and 2 px travel | 180 ms enter/exit | Trigger, page, blur |
| 4 | Confirmation dialog opens/closes with opacity and scale from .99 | 200 ms enter, 180 ms exit | Switch, geometry and focus indicator |
| 5 | Mobile navigation slides from its edge | 300 ms enter, 280 ms exit | Main content and scroll position |
| 6 | Pending switch label pulses until result or timeout | 1,200 ms ease-in-out cycle | Thumb and reported value |
| 7 | Meter reports a changed switch state | 200 ms enter | Track and readings. Clicks and request success alone never move the thumb. |
| 8 | Threshold crossing changes status colour once | 150 ms ease-out | Digits and nearby rows |
| 9 | First chart mount with data fades in plot | 200 ms enter | Axes and subsequent updates |
| 10 | Result toast appears/dismisses | 180 ms enter/exit | Surrounding layout and measurements |

With reduced motion, apply state changes immediately, remove travel, scale and pulse, and cap overlay opacity fades at 80 ms. Check keyboard focus, solid chrome and frame times under a 1 Hz feed during implementation.

## Self-critique

| Part | Generic default considered | Revision approved |
|---|---|---|
| Tokens and type | Tinted canvas, equal card framing and a display family draw attention without explaining the instrument. | Remove washes, use one proportional face and reserve the largest type for watts. |
| Auth | A single email field gets the same frame as a long registration form. | Share the reading edge and vary the vertical starting point. |
| Header | All desktop controls on a phone would recreate the stack. | Put state below the outlet name inside the row and theme in the phone user menu. |
| Footer | A fabricated revision and repeated readings add clutter. | Use a verified revision conditionally and one connection label at the actual end of content. |
| Dashboard | Equally framed numbers hide the relationship between power and the switch. | Pair those first and align supporting values on a common edge. |
| Alerts | Compressing a desktop table leaves acknowledgment offscreen. | Keep action and severity beside the event. |
| Signature | Rolling digits and leading zeros would compete with the reading. | Use static cells only for the two lifetime totals. |
| Motion | Hover lift and repeated entrances compete with a 1 Hz feed. | Limit motion to the ten triggers. Only a meter report moves the switch. |

## Verification record

All 66 requested fixture screenshots and the additional no-blur capture were present when approval was recorded. The isolated fixture build and typecheck passed. Web tests passed (156 tests across 23 files). The production build stopped on missing required environment variables in the isolated workspace. After building the shared package, the API suite reported 218 passed and 34 failed across 18 files (5 files failed). The log includes access-denied network errors and timeouts; attribution of every failure remains unverified. Live accounts, hardware and deployments were outside this audit.
