# Typography and motion refinement

The user requested more distinctive fonts and animations, and explicitly approved `@fontsource/space-grotesk` and `@fontsource/manrope`. Both are installed at ^5.3.0. No other dependency changed. The Inter package remains installed for compatibility but its unused font-face imports were removed from the app bundle.

## Visual changes

- Manrope for UI, labels, controls and reading rows. Space Grotesk for headings, the wordmark and the dashboard's hero/summary values. JetBrains Mono remains reserved for device IDs/claim codes.
- Stronger heading scale and a 76px desktop / 44px phone power figure. Live values retain tabular numerals and fixed reserved width.
- A desktop auth composition pairs the existing form with a large editorial heading and a layered outlet illustration. The illustration is decorative, hidden from accessibility APIs and absent on phones; it is not telemetry or a hardware specification. Auth forms and pending-approval behavior remain unchanged.
- Page sections enter with a 480ms fade/rise, staggered by 60–180ms. Dialogs enter in 220ms; popovers/toasts in 200ms. The decorative outlet turns into place once in 900ms. Every entrance finishes; there are no continuous loops or scrolling/animated numeric readings.
- Navigation icons, selector chevrons, panel shadows and reading-row hover states provide brief feedback. Existing button press depth is retained.
- Keyboard focus cancels decorative entrance motion on its containing region. Reduced-motion mode disables all animations/transitions, rather than shortening them to a still-running transition.

## Verification

Final typecheck passed. All 74 tests in 11 files passed in 8.46 seconds. Production build passed in 5.25 seconds (1,976 modules): CSS 43.69 kB / 8.92 kB gzip; JavaScript 671.97 kB / 186.55 kB gzip, plus local fonts. The existing >500 kB chunk warning remains. All 98 foundation contrast comparisons passed.

Headless Chrome completed 72 view checks and 54 screenshots across both themes, all eight existing pages, 1440px desktop and 360/390/430px phone widths. No final label, touch-target, overflow or text-contrast failures; no external requests or page errors. Existing relay-report-only, confirmation, pending/error and dialog keyboard checks passed.

Four additional light/dark × normal/reduced-motion checks confirmed actual Manrope/Space Grotesk font loading, the intended entry/illustration/dialog animations, finite animations, route entrances and stable live-value geometry. Updating a reading did not replay entry animations. Reduced-motion views had no entry/illustration/dialog animation. Device IDs still use JetBrains Mono.

The first browser pass found a 42.9px-wide Sign in link after the font change; a 44px minimum width fixed it. The new reduced-motion test caught tiny transitions created by the old global duration-only fallback; it now uses animation:none and transition:none. Both corrections were followed by the successful final checks.

## Scope and integration

Nine existing source files changed, with one added presentation component: `components/ui/BrandSchematic.tsx`. Other than AuthFrame's static decorative markup/import, TSX changes are styling classes only. Tailwind typography, the stylesheet, web package.json and the lockfile also changed. No existing test file changed; no new application test file was added. The two approved font packages are the only dependency additions. No API, route, schema, feature callback or data subscription changed.

The isolated verification copy matched the final source/config bytes; the pre-existing service-worker modification was preserved. The local preview at port 4173 was updated with this build. It uses fictional providers/data; no real backend/account or the full production CSP was tested.

Likely conflict files: index.css, tailwind.config.js, AuthFrame, AppShell, Sidebar, TopBar, DeviceSwitcher, Card, DashboardPage and the one RegisterPage link class. The new BrandSchematic is isolated. Review the font character, enlarged hero proportions, desktop auth composition and animation pacing visually.
