---
name: VoltFlow UI
colors:
  surface: '#fcf9f5'
  surface-dim: '#dcdad6'
  surface-bright: '#fcf9f5'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f6f3ef'
  surface-container: '#f0edea'
  surface-container-high: '#ebe8e4'
  surface-container-highest: '#e5e2de'
  on-surface: '#1c1c1a'
  on-surface-variant: '#594139'
  inverse-surface: '#31302e'
  inverse-on-surface: '#f3f0ec'
  outline: '#8d7168'
  outline-variant: '#e1bfb5'
  surface-tint: '#ab3600'
  primary: '#a73400'
  on-primary: '#ffffff'
  primary-container: '#cb4914'
  on-primary-container: '#fffbff'
  inverse-primary: '#ffb59c'
  secondary: '#006d41'
  on-secondary: '#ffffff'
  secondary-container: '#8df5b7'
  on-secondary-container: '#007144'
  tertiary: '#825100'
  on-tertiary: '#ffffff'
  tertiary-container: '#a26809'
  on-tertiary-container: '#fffbff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffdbcf'
  primary-fixed-dim: '#ffb59c'
  on-primary-fixed: '#390c00'
  on-primary-fixed-variant: '#822700'
  secondary-fixed: '#90f7ba'
  secondary-fixed-dim: '#74db9f'
  on-secondary-fixed: '#002110'
  on-secondary-fixed-variant: '#005230'
  tertiary-fixed: '#ffddb8'
  tertiary-fixed-dim: '#ffb95f'
  on-tertiary-fixed: '#2a1700'
  on-tertiary-fixed-variant: '#653e00'
  background: '#fcf9f5'
  on-background: '#1c1c1a'
  surface-variant: '#e5e2de'
typography:
  display-hero:
    fontFamily: Inter
    fontSize: 3.5rem
    fontWeight: '300'
    lineHeight: '1.1'
    letterSpacing: -0.03em
  display-hero-mobile:
    fontFamily: Inter
    fontSize: 2.25rem
    fontWeight: '300'
    lineHeight: '1.15'
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Inter
    fontSize: 2rem
    fontWeight: '400'
    lineHeight: 2.5rem
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Inter
    fontSize: 1.5rem
    fontWeight: '400'
    lineHeight: 2rem
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Inter
    fontSize: 1.25rem
    fontWeight: '500'
    lineHeight: 1.75rem
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Inter
    fontSize: 1rem
    fontWeight: '600'
    lineHeight: 1.5rem
    letterSpacing: 0em
  body-lg:
    fontFamily: Inter
    fontSize: 1.125rem
    fontWeight: '400'
    lineHeight: 1.75rem
    letterSpacing: 0em
  body-md:
    fontFamily: Inter
    fontSize: 0.875rem
    fontWeight: '400'
    lineHeight: 1.375rem
    letterSpacing: 0em
  body-sm:
    fontFamily: Inter
    fontSize: 0.75rem
    fontWeight: '400'
    lineHeight: 1.125rem
    letterSpacing: 0em
  label-md:
    fontFamily: Inter
    fontSize: 0.875rem
    fontWeight: '500'
    lineHeight: 1.25rem
    letterSpacing: 0em
  label-sm:
    fontFamily: Inter
    fontSize: 0.75rem
    fontWeight: '500'
    lineHeight: 1rem
    letterSpacing: 0em
  metric-large:
    fontFamily: Inter
    fontSize: 2.5rem
    fontWeight: '300'
    lineHeight: '1'
    letterSpacing: -0.02em
  code-sm:
    fontFamily: JetBrains Mono
    fontSize: 0.75rem
    fontWeight: '400'
    lineHeight: 1rem
    letterSpacing: 0em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-desktop: 1.5rem
  margin: 1rem
  margin-desktop: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

This design system is engineered for utility, precision, and calm oversight. Built specifically for institutional environments—such as Sri Lankan university research laboratories, computer centers, and student residential halls—the interface acts as a silent, dependable instrument rather than a noisy consumer gadget. 

The aesthetic is grounded in utilitarian minimalism and architectural clarity. The emotional tone must evoke reliability, technical transparency, and immediate legibility under varied lighting conditions. 

### Core Tenets
- **Utilitarian Restraint:** Interface chrome recedes into the background to elevate operational telemetry (230 V, 50 Hz, load factors, and LKR consumption metrics).
- **Tabular Precision:** Data is organized cleanly, prioritizing vertical scanning, baseline alignments, and dense information hierarchies over visual ornamentation.
- **Strict Negative Constraints:** No colored container fills, gradient washes, glassmorphism, decorative gauge dials, emoji, icon circles, or ambient neon glows. Visual hierarchy relies strictly on hairline structural borders, typography weights, and generous negative space.

## Colors

The palette is anchored by warm, paper-like architectural neutrals, using an authoritative deep amber-orange accent sparingly for active states, key primary triggers, and the single live pulse indicator. Semantic colors convey physical equipment states and must never appear purely for visual decoration; they must always be paired with explicit textual labels.

### Light Mode (Default)
- **Background (Canvas):** `#F7F7F5` (Warm off-white)
- **Surfaces & Cards:** `#FFFFFF` (Pure white)
- **Borders & Dividers:** `#E4E4E0` (1px crisp hairline)
- **Primary Text:** `#1A1A18` (High-contrast deep charcoal)
- **Muted / Secondary Text:** `#6B6B66` (Subdued neutral gray)

### Dark Mode
- **Background (Canvas):** `#111214` (Deep charcoal obsidian)
- **Surfaces & Cards:** `#181A1D` (Low-luminance technical slate)
- **Borders & Dividers:** `#2A2D32` (Hairline boundary)
- **Primary Text:** `#EEEEEC` (Off-white)
- **Muted / Secondary Text:** `#8E9094` (Muted mid-tone slate)

### Brand & Status Accents
- **Primary Accent:** `#D9531E` (Deep amber-orange — restricted to primary CTA, active navigation item, and active hardware switch)
- **Normal / Nominal:** `#1E8E5A` (Muted emerald green for safe loads and standard voltages)
- **Warning / Sub-optimal:** `#B7791F` (Dark golden amber for current spikes, phase fluctuations, or high bill thresholds)
- **Critical / Danger:** `#C93B3B` (Crimson red for overload trip, breaker fault, over-voltage, or disconnects)

## Typography

Typography update approved 15 November 2026: Manrope is the UI family; Space Grotesk is the display family for headings, the wordmark and selected large readings. JetBrains Mono remains limited to device IDs and claim codes. This pairing overrides the earlier Inter entries in the generated token block. Fonts are self-hosted through the explicitly approved Fontsource packages. See [typography-and-motion.md](typography-and-motion.md).

### Rules & Formatting
- **Sentence-Case Standard:** All section headers, status descriptors, metadata labels, and button labels must use sentence-case. Never use all-caps micro-text, uppercase tracking, or wide letter-spacing.
- **Tabular Figures (`tnum`):** All numeric readings, voltages (e.g., `230.4 V`), frequencies (`50.02 Hz`), currency computations (`LKR 14,250.00`), timestamps, and table figures must enable CSS `font-variant-numeric: tabular-nums` to maintain vertical decimal alignment.
- **Monospace Isolation:** JetBrains Mono is strictly reserved for machine-level identifiers: MAC addresses, hardware UUIDs, and plug serial codes (e.g., `VF-PLUG-088B`).
- **Telemetry Readouts:** Major numeric summaries (display metrics) utilize light/regular weights (`font-weight: 300` or `400`) at scale, followed by small neutral unit markers (`V`, `W`, `kWh`, `LKR`) in normal weight.

## Layout & Spacing

The layout is built upon an 8px base rhythm (`0.5rem`), supporting density without feeling cluttered. The interface relies on a clean, responsive fluid grid bounded by structured sidebars and modular data cards.

### Breakpoints & Grids
- **Mobile (< 768px):** 4-column layout. Margin: `1rem` (16px). Gutter: `1rem` (16px). Navigation collapses to an accessible bottom bar or drawer.
- **Tablet (768px – 1024px):** 8-column layout. Margin: `1.5rem` (24px). Gutter: `1rem` (16px). Left navigation collapses to an icon/label rail (64px width).
- **Desktop (> 1024px):** 12-column fluid grid. Margin: `2rem` (32px). Gutter: `1.5rem` (24px). Left navigation expands to a permanent 240px sidebar with live state monitoring. Max canvas width: 1440px.

### Alignment Principles
- Card paddings strictly adhere to `1rem` (compact) or `1.5rem` (telemetry cards).
- Internal element gaps follow the structural scale: `0.5rem` between related text/label pairs, `1rem` between independent input/control groupings.

## Elevation & Depth

Updated 15 November 2026 at the user's request: use restrained dimensional surfaces inspired by the reviewed component references. This supersedes the original flat/no-shadow rule. See [depth-refinement.md](depth-refinement.md) for the implementation and references. Keep opaque neutral surfaces and existing accessible colour tokens.

### Depth Hierarchy
- **Level 0 (Canvas):** Base background tone (`#F7F7F5` light / `#111214` dark).
- **Level 1 (Surfaces & Cards):** Opaque containers (`#FFFFFF` light / `#181A1D` dark), a crisp structural border, fine top-edge lighting and a soft neutral shadow. The dashboard hero and auth panel receive one stronger depth level. Data rows and chart geometry stay stationary.
- **Level 2 (Active Overlays, Modals, Menus):** Opaque surface colour, border and deeper neutral shadow. Keep the existing unblurred modal scrim (`rgba(26, 26, 24, 0.4)` light / `rgba(0, 0, 0, 0.7)` dark).
- **Controls:** Primary buttons have a shallow lower edge and bevel; secondary controls have light elevation. Fields and relay tracks are inset, with a raised relay thumb. Only buttons move on hover/press, by at most 2px. Reduced motion removes that translation. Relay geometry still depends exclusively on device reports.

## Shapes

The interface embraces a restrained architectural corner radius. Surfaces feel precisely manufactured rather than playful or bubbly.

- **Default Component Radius:** `0.25rem` (4px) to `0.375rem` (6px) for inputs, buttons, segmented controls, and table rows.
- **Container Radius:** `0.75rem` (12px) for elevated cards and auth panels; `0.5rem` (8px) for modals and menus. Buttons use `0.375rem` (6px).
- **Pills / Circles:** Strictly avoided for containers or tags. Badges and chips maintain a structured `4px` radius. Circular forms are reserved exclusively for the 6px operational pulse dot.

## Components

### Buttons
- **Primary:** Solid `#D9531E` background, `#FFFFFF` text, `4px` radius, height `36px` (compact) or `40px`. No shadow. Hover: 8% darker solid tone (`#C24615`). Active: pressed down cleanly without scale bounce.
- **Secondary / Outline:** Background transparent, `1px solid #E4E4E0` (`#2A2D32` in dark), primary text color. Hover: surface tinted with 4% neutral wash.
- **Destructive:** Background transparent, `1px solid #C93B3B`, text color `#C93B3B`. Hover: solid `#C93B3B` with `#FFFFFF` text. Used for emergency plug shutoff or load breaker manual trip.

### Navigation Sidebar & Live Indicator
- Fixed-width panel with border-right (`1px solid var(--border)`).
- Contains a university lab/dorm switcher at the top.
- Includes a live telemetry indicator: a 6px solid green circle (`#1E8E5A`) adjacent to sentence-case text: "Grid nominal — 230 V, 50.0 Hz". No diffuse glow effect; optional 1.5s subtle alpha blink to indicate polling heartbeat.
- Active nav item: Indicated by a 2px left border strip in `#D9531E`, `#1A1A18` text, and subtle neutral hover state.

### Device Selector Dropdown
- Clean hairline box displaying current room and device (e.g., "Physics Lab 03 • Rack Plug B").
- Includes device status chip and single subtle chevron.
- Menu panel opens with 1px border matching card elevation; zero drop-shadow.

### Status Chips
- Height `22px`, horizontal padding `8px`, radius `4px`.
- Crisp neutral background: light mode uses `#FFFFFF` with a 1px border colored according to state; dark mode uses `#181A1D`. Never fill with solid colored backgrounds.
- Contains an inline 5px solid dot + status label:
  - Normal: `#1E8E5A` ("Operational")
  - Warning: `#B7791F` ("High draw")
  - Critical: `#C93B3B` ("Tripped / Overload")

### Segmented Time Controls
- Single grouped hairline boundary containing options: "Now", "24h", "7d", "30d".
- Active segment: `#FFFFFF` (or `#2A2D32` dark) background with high-contrast text and 1px internal boundary. Inactive: transparent background with muted text.

### Form Inputs & Helper States
- Clean 1px border. Height: `38px`. Focused state: 1px border changes to primary accent `#D9531E` without thick rings or glows.
- Helper text appears in `body-sm` (`#6B6B66`). Error states switch border and message to `#C93B3B`.

### Remote Switch Control (Hardware Toggle)
- Physical utility toggle styling. Rectangular footprint with rounded-sm slider thumb.
- Off State: Neutral slate outline with muted text label "Disconnected".
- On State: Solid `#D9531E` track with pure white toggle thumb and clear label "Energized (230 V)".

### High-Density Data Tables
- Header: Light background `#F7F7F5`, sentence-case muted labels, bottom border `1px solid #E4E4E0`.
- Cells: Vertical padding `10px`, horizontal padding `12px`.
- All numbers, currency (`LKR`), load (`W`), and voltage (`V`) columns use tabular figures and right alignment. Monospace for device serials.

### Minimalist Telemetry Charts
- Stroke width: 1.5px solid curve without gradient area fills beneath.
- Grid lines: Subtle horizontal-only dashed lines in `#E4E4E0` (`#2A2D32` dark).
- Tooltips: Rectangular, 1px hairline border, white surface, strictly tabular metrics.

### Alert Banners & Toasts
- Non-intrusive bars placed inline or anchored at bottom-right.
- Bordered on all 4 sides with a 3px accent stroke on the left edge denoting state (Normal, Warning, Critical). No background color saturation.
