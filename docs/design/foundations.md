# Phase 1 foundations

The design prose and the task's overrides take precedence over generated YAML and Stitch markup. Screenshots reviewed: dashboard, dashboard mobile, and sign-in. Layouts and existing business logic are reserved for the later checkpoints.

## Tokens and type

- `background`, `surface`, `surface-elevated` and `surface-hover` are neutral. Elevated surfaces share the card colour; no coloured card fills.
- `border` is a structural hairline. `border-control` supplies the stronger contrast needed to identify an input or outlined control.
- `primary` supplies a #C24615 button background with `primary-foreground` white text. `accent` supplies #D9531E non-text marks. The `text-primary` and `text-accent` utilities use the adjusted accent foreground.
- `success`, `warning`, `danger` are dot/border colours. Their text utilities and `*-foreground` tokens use the independently measured foreground colours. The [contrast audit](contrast.md) records all values, derivations and ratios.
- Fonts are self-hosted using only `@fontsource/inter` and `@fontsource/jetbrains-mono` (both 5.3.0). CSS imports Latin subsets: Inter 300/400/500/600/700 and JetBrains Mono 400. Vite emits font files into its local asset bundle. No font CDN, external stylesheet, inline script or new CSP exception is required.
- Inter is the UI font and all numerals inherit tabular figures. `font-code` is reserved for device IDs and claim codes. Existing `font-mono` utilities temporarily resolve to Inter because they currently cover whole pages and telemetry tables; identifier-specific `font-code` placement belongs to the relevant component/page checkpoint. No component files were renamed or moved for this change.
- Named typography tokens match the design scale: `text-display-hero-mobile lg:text-display-hero`, headline, body, label, metric and code sizes. Display metrics use weight 300, UI headings 400–600, body 400. Use sentence-case copy when migrating components.
- Layout tokens include 16/24 px gutters, 16/32 px page margins, a 240 px sidebar, 64 px rail, 44 px touch target and 1440 px maximum canvas. These are available for later layout phases.
- Standard and legacy named shadows resolve to `none`. Arbitrary shadows, decorative effects and page-specific colours will be removed in the component/page phases.

## Theme and focus

The existing ThemeProvider, useTheme export, context value and localStorage preference key are preserved. Without an explicit saved choice the theme follows the OS, including live OS changes. An explicit toggle or setTheme call persists the user's choice. Existing saved preferences remain authoritative. Theme changes are the presentation behaviour explicitly requested by the task; no device, relay, authentication, network, routing or schema logic changes.

Focus-visible uses a 2 px solid accent outline with a 3 px offset after the utility layer, including controls with legacy focus:outline-none. Forced-colour mode uses the system Highlight colour. Reduced-motion mode disables sustained transitions and animations. The complete keyboard, dialog and phone audit remains Phase 5.

## Verification scope

The contrast script checks the actual CSS variables, not a separate copy of the palette. Its 98 comparisons cover every new text/status token on canvas, card and neutral hover surfaces, plus filled-control text, boundaries and focus. Existing hardcoded page styles and opacity modifiers are not certified by this token audit.

Checks use source copies without environment files and the existing installed dependencies. The profile-folder sandbox prevented Vite from resolving the initial copy in this chat's work folder, so successful build/test runs use temporary copies under docs/design/.phase1-checks, removed after verification. Generated Vite/TypeScript files never overwrite the source checkout's config/build files. Existing tests are unchanged; the added ThemeContext tests cover the requested system default and explicit preference persistence. See the phase report for actual command results and browser evidence.
