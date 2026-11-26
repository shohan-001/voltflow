# VoltFlow — Brand & Logo Exploration Notes

## Tooling & Wordmark Outlines
- **Wordmark font**: Self-hosted `Manrope` SemiBold (`node_modules/@fontsource/manrope/files/manrope-latin-600-normal.woff`).
- **Outline conversion**: Converted `"VoltFlow"` to pure SVG `<path>` outlines using `opentype.js` (`getPath('VoltFlow', 0, 36, 42, { kerning: true })`), ensuring zero external font dependencies or runtime text rendering differences.
- **PNG rendering**: Rendered 16, 32, 64, 128, and 512 px mark PNGs and 2× lockup PNGs in `docs/brand/explore/png/` using `@resvg/resvg-js`.

---

## Palette & Measured WCAG Contrast

All colours are taken strictly from `docs/design/foundations.md` and `apps/web/src/index.css`:

| Token / Role | Hex | Contrast on Light Surface (`#FDFDFB`) | Contrast on Light Bg (`#F2F2EE`) | Contrast on Dark Surface (`#232729`) | Contrast on Dark Bg (`#191C1E`) |
|---|---|---|---|---|---|
| **Accent (Non-text mark)** | `#D9531E` | **3.96 : 1** (Pass ≥ 3:1) | **3.59 : 1** (Pass ≥ 3:1) | **3.74 : 1** (Pass ≥ 3:1) | **4.25 : 1** (Pass ≥ 3:1) |
| **Neutral Dark (`--color-fg`)** | `#242725` | **14.81 : 1** (Pass) | **13.44 : 1** (Pass) | — | — |
| **Neutral Light (`--color-fg`)** | `#F1F1E9` | — | — | **13.27 : 1** (Pass) | **15.09 : 1** (Pass) |

---

## Concepts & Rationale

### Concept 1: Socket & Flow (`c1-socket-flow`)
1. Abstracts a wall-outlet socket into a calm, symmetric rounded square (`rx="14"`) matching the dashboard's soft-solid card geometry.
2. Two vertical pin apertures anchor the top half, while a continuous horizontal flow-pulse line across the lower half communicates live 1 Hz metering and switching.
3. The 16 px favicon simplifies the pulse into a bold horizontal accent bar below the two pins so it stays crisp without sub-pixel clutter.

### Concept 2: Pulse V Monogram (`c2-pulse-v`)
1. Forms a geometric **"V"** monogram from a continuous horizontal-to-V-to-horizontal voltage pulse inside a rounded-square instrument frame.
2. A centered indicator dot above the V-notch subtly nods to an outlet earth/status LED while keeping the silhouette balanced and symmetric.
3. The 16 px favicon drops the lead-in lines and dot, leaving a high-contrast rounded frame with a bold centered V-pulse.

### Concept 3: Switched Bolt (`c3-switched-bolt`)
1. Places an energy bolt inside a circular meter bezel and cleanly splits it with a horizontal relay-switch bar across the center.
2. Directly encodes VoltFlow's two core capabilities—energy metering and remote relay interruption—without falling back on a plain lightning-bolt cliché.
3. High symmetry inside the circle scales cleanly from 512 px down to the simplified 16 px favicon.

### Concept 4: Socket & Sine (`c4-socket-sine`)
1. Replaces the jagged pulse in Concept 1 with a smooth, single-cycle **50 Hz AC sine wave** (`C` cubic Bézier curve) below the two outlet pin slots.
2. Reads unmistakably as AC mains electrical power rather than a medical/ECG trace while preserving the calm, rounded-square outlet silhouette.
3. Scales cleanly down to 16 px with a simplified smooth wave bar.

### Concept 5: Relay Outlet (`c5-relay-outlet`)
1. Pairs the two outlet pin slots with a clean horizontal **relay-switch flow bar** interrupted by a centered circular contact node.
2. Communicates both live power flow and remote relay switching with pure geometric symmetry and zero waveform ambiguity.
3. The 16 px favicon simplifies to the two pins above a bold horizontal accent bar.

### Concept 6: Plug & Flow (`c6-plug-pin`)
1. Abstracts a wall-outlet power plug (two top prongs, rounded-square plug body, bottom cable stem) bisected by a clean `#D9531E` horizontal flow bar.
2. Immediately reads as smart wall-outlet hardware without looking like a face or emoticon.
3. Strong vertical silhouette holds up cleanly at 16 px favicon and 512 px icon scale.

### Concept 7: Meter Dial (`c7-meter-dial`)
1. Uses a precision 270° open gauge arc with a crisp `#D9531E` indicator needle, center pivot, and flat instrument base.
2. Evokes a calibrated electrical voltmeter/wattmeter—ideal for VoltFlow's 9-parameter monitoring identity.
3. Simplified 16 px favicon retains the open dial arc and bold needle for instant legibility.

### Concept 8: VF Monogram (`c8-vf-monogram`)
1. Interlocks a geometric **"V"** (neutral) with an **"F"** crossbar/flow stroke (`#D9531E`) inside a rounded-square frame.
2. Modern, compact SaaS monogram that pairs cleanly with the `VoltFlow` wordmark without literal plug/bolt tropes.
3. Distinct from Vercel, Supabase, AWS, Northflank, EMQX, and Resend.

---

## Distinctiveness Check (Infrastructure & Reference Brands)
- **AWS**: No smile-arrow or cloud-box motif; all three concepts use symmetric outlet/meter geometry.
- **Supabase**: Concept 3 splits a flat geometric bolt with a horizontal relay bar inside a circular bezel, unlike Supabase's folded gradient-ribbon bolt.
- **Vercel**: Concept 2 uses an open horizontal-to-V pulse inside a rounded square, avoiding Vercel's solid equilateral triangle.
- **Northflank / EMQX / Resend**: None use interlocking ribbons, isometric hex cubes, or serif letterforms; references in `docs/brand/references/` were not traced or copied.

---

## Recommendation
**Concept 4 (`c4-socket-sine`)** or **Concept 5 (`c5-relay-outlet`)** are recommended over Concept 1: both keep the immediate **smart wall outlet** silhouette while eliminating any ECG/heart-rate resemblance—choose **Concept 4** to emphasize continuous 50 Hz AC monitoring, or **Concept 5** to emphasize remote relay switching.
