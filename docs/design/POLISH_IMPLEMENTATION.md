# VoltFlow web polish review

The signed-in header now occupies **56 px** at 390, 768 and 1440 px. At tablet width this returns **161 px** to the page. On phones, the alerts record shows the threshold, peak, start time, duration, status and acknowledgment action in 324 px of available table space. Previously the table was 1,041 px wide.

| Review on phone | Before | After |
|---|---|---|
| Sign in | [Light](../ui/polish-after/before/sign-in-light-390.png) | [Light](../ui/polish-after/sign-in-light-390.png) |
| Dashboard | [Light](../ui/polish-after/before/dashboard-live-light-390.png) | [Light](../ui/polish-after/dashboard-live-light-390.png) |
| Alerts | [Dark](../ui/polish-after/before/alerts-dark-390.png) | [Dark](../ui/polish-after/alerts-dark-390.png) |
| Recovery | [Dark](../ui/polish-after/before/reset-password-dark-390.png) | [Dark](../ui/polish-after/reset-password-dark-390.png) |

## What changed

1. The five auth views share a single reading column and a top-left official VoltFlow logo linking to sign-in. Device-label hints use JetBrains Mono. Existing password, mismatch, Device ID and claim-length validation messages appear beneath their fields. Waiting for approval identifies the submitted account once. Sign-in retains its generic incorrect-credentials message.
2. Desktop navigation occupies a side column. At smaller widths the drawer frees room for the page title, meter, connection, alert count and account controls. Theme switching is in the phone user menu. The meter selector uses the existing meter identity, connection state and current-device reading checks. The header gains a hairline and shallow shadow on main scroll.
3. The signed-in footer sits at the end of the content scroller with the official mark, an Alerts link and the selected meter's connection state. The codebase exposed no verified web build revision, so the footer omits it. No credit text was supplied or added.
4. Public pages reuse the footer branding and have no account or telemetry dependencies in their rendered footer.
5. The app self-hosts Inter for UI and tabular readings and JetBrains Mono for identifiers. The new colour and type tokens apply across the shell, auth and content. The dashboard pairs current power with the reported outlet switch. Lifetime totals have a static, decimal-aligned register treatment. Repeated measurement rows share a numeric edge. The alerts list switches layout based on its available content width, retaining existing filters and acknowledgment behavior.

The design guide in this checkout is `docs/design/skills/VOLTFLOW_UI_SKILLS.md`. The approved plan is [POLISH_PLAN.md](POLISH_PLAN.md). The phase did not introduce dependencies or modify application routes, hooks, contexts, API calls or firmware.

## Captures and interaction checks

[All captures](../ui/polish-after/) include twelve states (the original eleven plus the ready-to-reset form), both themes and each requested width. The before folder includes the original captures and six reset-password views rendered from the saved pre-edit sources. The extra after captures show all five auth screens at **320 px and 200% root text size**, a [no-blur dashboard](../ui/polish-after/dashboard-live-dark-1440-no-blur.png) and the [scrolled footer](../ui/polish-after/app-footer-dark-1440.png). The auth views had a 320 px available width and a 320 px document and main scroll width. Vertical scrolling is expected on long forms.

Chromium served an isolated build of the actual components with local fixture data. Request interception served local assets exclusively. Keyboard checks confirmed the skip link was first, Enter focused main, Escape closed the drawer and restored focus to its trigger, and the phone theme control, meter chooser and alerts popover worked. The scrolled dashboard reported the elevated header state. No live account, broker, meter or deployment participated.

## Contrast

Ratios use WCAG relative luminance. Text requires 4.5:1 at normal sizes; large text and identifying UI boundaries require 3:1. The rendered text check sampled visible HTML text at ten route entry states in both themes, including alert rule descriptions. It excludes disabled controls, chart canvases, SVG artwork and transient or unopened dialogs. It is not a full accessibility certification.

| Pair | Light | Dark |
|---|---:|---:|
| Ink against work surface | 17.43 | 16.07 |
| Muted ink against work surface | 6.69 | 9.37 |
| Primary button text against fill | 5.41 | 6.58 |
| Normal status against surface | 7.23 | 9.36 |
| Warning status against surface | 6.89 | 10.58 |
| Critical status against surface | 6.92 | 8.73 |
| Muted ink on glass over black | 4.61 | 9.70 |
| Muted ink on glass over white | 6.69 | 5.26 |

The glass rows composite the browser-resolved tint over black and white. The new header and auth forms use opaque surfaces. The initial run found eight light-theme alert-rule descriptions at 4.14:1. Removing their additional text opacity brought the repeat scan to zero sampled text failures.

## Changed files and scope

The supplied checkout has no Git metadata. Running `git diff --stat origin/main -- .` returned “Could not access 'origin/main'”. The table compares the saved pre-edit files with the finished files using Git's no-index diff. It describes this pass, without attributing existing differences to an upstream branch.

| File under apps/web | Added lines | Removed lines |
|---|---:|---:|
| src/components/admin/DeviceLabelModal.tsx | 3 | 3 |
| src/components/layout/AppShell.tsx | 16 | 11 |
| src/components/layout/DeviceSwitcher.tsx | 8 | 6 |
| src/components/layout/Footer.tsx | 30 | 0 |
| src/components/layout/Sidebar.tsx | 12 | 12 |
| src/components/layout/TopBar.tsx | 14 | 14 |
| src/components/layout/__tests__/Shell.test.tsx | 2 | 2 |
| src/components/monitoring/EnergyConsumptionCard.tsx | 4 | 4 |
| src/components/ui/AuthFrame.tsx | 21 | 26 |
| src/components/ui/Button.tsx | 1 | 1 |
| src/components/ui/LiveIndicator.tsx | 18 | 2 |
| src/components/ui/SegmentedControl.tsx | 2 | 2 |
| src/index.css | 71 | 37 |
| src/pages/AlertsPage.tsx | 10 | 5 |
| src/pages/DashboardPage.tsx | 38 | 61 |
| src/pages/ForgotPasswordPage.tsx | 2 | 2 |
| src/pages/LoginPage.tsx | 1 | 1 |
| src/pages/RegisterPage.tsx | 12 | 11 |
| src/pages/ResetPasswordPage.tsx | 7 | 3 |
| tailwind.config.js | 4 | 4 |
| index.html | 2 | 2 |

Only `Shell.test.tsx` changed among tests. Two assertions used to require two copies of the reported switch label for the former two-row header. Each now checks the label in the single-row header. Both still reject the stale “Switch On” value.

Other project outputs are this report in `docs/design/` and the requested screenshots in `docs/ui/polish-after/`. Project writes outside the authorized paths, including that explicitly requested screenshot directory as authorized: **none**. Tooling and test dependencies ran in a separate temporary copy.

## Visual judgment

On the [390 px dashboard](../ui/polish-after/dashboard-live-light-390.png), check whether the shortened meter name gives enough context beside the page title. Its full name and location are available in the selector. On the [768 px alerts view](../ui/polish-after/alerts-light-768.png), compare the stacked event with the [desktop table](../ui/polish-after/alerts-light-1440.png). The content-width breakpoint favors immediate access to acknowledgment.

## Verification

Each numbered checkpoint used the workspace typecheck, the web Vitest command and the normal production build with public, nonfunctional fixture settings. Production mock and preview modes were off. An early item-five check caught a misplaced dashboard wrapper; it was corrected and the checkpoint rerun.

| Item | Typecheck | Web tests | Production build |
|---|---|---|---|
| 1. Auth | Exit 0 | 23 files, 156 passed | Exit 0, built in 7.76 s |
| 2. Header | Exit 0 | 23 files, 156 passed | Exit 0, built in 5.95 s |
| 3. Signed-in footer | Exit 0 | 23 files, 156 passed | Exit 0, built in 6.49 s |
| 4. Public footer | Exit 0 | 23 files, 156 passed | Exit 0, built in 8.30 s |
| 5. Typography and tokens, final | Exit 0 | 23 files, 156 passed | Exit 0, built in 9.11 s |

The separate API suite returned exit 1, with 13 files passing and 5 failing, 218 tests passing and 34 failing. These aggregate counts match the pre-edit audit. The suite logged access-denied socket errors and timeouts. Attribution of every failure was not verified. The result does not constitute a passing backend or live integration check.
