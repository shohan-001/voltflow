# B · Dark glass console

[Live dashboard](index.html) · [Offline dashboard](offline.html) · [Devices and members](devices.html) · [Login](login.html)

Dark opens first. A horizontal instrument console puts power, relay feedback and daily cost on one scan line. The second row pairs a time plot with a compact register of the other eight readings. The whole desktop dashboard fits at 1440 × 960. At phone width the controls reflow into a single column. The outlet illustration identifies the meter concept and makes no enclosure specification.

## Data and controls

Power now is the sole hero number. All nine quantities use tabular numerals. The plot shows one-minute averages of active power in watts against Colombo time. Reactive power is a magnitude. The LKR 153.60 estimate uses a sample flat rate of LKR 40.00/kWh and 3.8400 kWh consumed since midnight.

The request button previews a pending command. The read-only switch stays at the last meter report. In the offline variant the hero shows a dash, the outlet says “Last reported on”, and readings carry the last report time. The connection vocabulary is Live, Connecting, Reconnecting, Device offline and No data. Only Live receives the accent dot. A future alert row pairs Warning or Critical with its text label on a solid surface. The login is a credential-free preview with disabled fields.

## Colour and contrast

Ratios are foreground-to-background luminance ratios, rounded to two decimals. The solid columns use the panel surface in each theme.

| Role | Light | Dark | Light solid | Dark solid |
|---|---|---|---:|---:|
| Primary text | #242725 | #f1f1e9 | 14.81 | 13.27 |
| Secondary text | #555b58 | #bcc1bc | 6.82 | 8.25 |
| Control outline | #737a75 | #989f98 | 4.32 | 5.56 |
| Normal | #256344 | #9cc7ab | 7.00 | 8.02 |
| Warning | #785315 | #e3c58a | 6.77 | 9.05 |
| Critical | #9e3636 | #e9a69f | 6.79 | 7.48 |

| Surface or signal | Light | Dark |
|---|---|---|
| Canvas | #f2f2ee | #191c1e |
| Solid panel | #fdfdfb | #232729 |
| Inset | #eeefeb | #2d3132 |
| Decorative divider | #d8dcd5 | #414745 |
| Accent | #b94620 | #be4c28 |
| White on accent | 5.30:1 | 4.94:1 |

Only primary actions, the selected nav marker and the Live dot use the accent. The dot and marker sit on opaque backplates. Their minimum contrast is 4.59:1 in light and 3.05:1 in dark. Control outlines identify interactive boundaries. Lighter dividers only group content. Status colours accompany text.

## Glass and the no-blur check

The top bar and hero use glass. All register cells, plots and controls have solid backplates. The ambient canvas uses static radial fields of warm neutral RGB(180,158,134) at 12% and cool neutral RGB(137,157,163) at 10%.

The starting light tint at 68% gave secondary text 3.11:1 over pure black. The starting dark tint at 66% gave secondary text 3.06:1 over pure white. The final tints use 84% white and 82% RGB(24,26,29). These endpoints bound a wider range than the actual canvas. The table uses sRGB alpha compositing with blur disabled, then linearises channels for WCAG relative luminance. Each entry is a ratio to one.

| Foreground | Light / black | Light / white | Dark / black | Dark / white |
|---|---:|---:|---:|---:|
| Primary text | 10.40 | 15.09 | 16.06 | 8.71 |
| Secondary text | 4.79 | 6.95 | 9.98 | 5.41 |
| Control outline | 3.04 | 4.40 | 6.73 | 3.65 |
| Normal | 4.91 | 7.13 | 9.70 | 5.26 |
| Warning | 4.75 | 6.89 | 10.96 | 5.94 |
| Critical | 4.77 | 6.92 | 9.05 | 4.90 |

Both backdrop-filter declarations apply blur(18px) saturate(140%). The light border is 1px rgba(255,255,255,.6) with an outer rgba(26,26,24,.08) hairline. The dark border is 1px rgba(255,255,255,.08). Previews support a raw tint check with `?no-blur=1`. Unsupported backdrop filtering, reduced transparency and forced colours select solid panels. In forced colours the browser supplies CanvasText for control boundaries and state markers.

## Type, geometry and elevation

Space Grotesk from @fontsource/space-grotesk provides headings and prominent figures, paired with Inter from @fontsource/inter for controls, body copy and chart axes. Each folder includes local Latin WOFF2 files and licences. Device IDs use system monospace. The type scale uses 12px captions, 13px labels, 14px body, 16px subheads, 20px sections, 14px reading values, 36px energy summaries, 32–48px page titles and 72px hero figures (56px on phones).

Layout spacing follows 8, 16, 24, 32, 40 and 48px steps. Compact control padding and optical alignment use intermediate values. Buttons and inputs use 12px corners, panels 16px, and the dialog/sheet token is 24px. Chips, the reported switch and the segmented theme control are fully rounded.

| Level | Light | Dark |
|---|---|---|
| Solid surfaces | none | none |
| Glass surface | inset 0 1px 0 rgba(255,255,255,.72), 0 0 0 1px rgba(26,26,24,.08), 0 8px 24px rgba(26,26,24,.05) | inset 0 1px 0 rgba(255,255,255,.04), 0 8px 24px rgba(0,0,0,.16) |

The original inline icon set uses an 18px display size, 24-unit grid, 1.65-unit strokes and rounded line ends. Text accompanies navigation icons. Values, charts, relay reports and backgrounds update without animation. A threshold crossing may change text colour over 150ms ease-out. Reduced motion makes that change immediate.

## Review captures

The [desktop preview](../screenshots/dark-glass-console-index-dark-1440.png), [phone preview](../screenshots/dark-glass-console-index-dark-390.png) and [raw tint preview](../screenshots/dark-glass-console-index-dark-1440-no-blur.png) use the same fixture. The screenshots folder also contains both theme variants of the live dashboard and the offline, login and devices screens at both widths.

