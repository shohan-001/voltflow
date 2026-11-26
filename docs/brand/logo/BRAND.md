# VoltFlow Brand Guidelines

## 1. Brand Mark & Lockups

Master SVG assets live in `docs/brand/logo/`:
- `voltflow-mark.svg` — Primary VF monogram on dark rounded-square badge (`#242725` fill, `#FDFDFB` `V`, `#D9531E` `F` bars) for light surfaces.
- `voltflow-mark-reversed.svg` — Reversed VF monogram on light rounded-square badge (`#F1F1E9` fill, `#242725` `V`, `#D9531E` `F` bars) for dark surfaces.
- `voltflow-mark-mono.svg` — Single-colour VF mark using `currentColor` for monochrome print, embossing, and single-ink contexts.
- `voltflow-horizontal.svg` / `voltflow-horizontal-reversed.svg` — Primary horizontal lockup (mark + outlined `VoltFlow` wordmark).
- `voltflow-stacked.svg` / `voltflow-stacked-reversed.svg` — Stacked vertical lockup for square containers, social cards, and splash screens.

---

## 2. Colour Palette

All colours are pinned to the VoltFlow UI design tokens (`docs/design/foundations.md` and `apps/web/src/index.css`):

| Role | Token | Hex | RGB | Usage |
|---|---|---|---|---|
| **Accent Orange** | `--color-accent` | `#D9531E` | `217, 83, 30` | `F` crossbar strokes and non-text brand accents (`≥ 3:1` on both light and dark surfaces) |
| **Dark Neutral** | `--color-fg` (light) | `#242725` | `36, 39, 37` | Primary wordmark on light backgrounds; badge fill in light-mode mark |
| **Light Neutral** | `--color-fg` (dark) | `#F1F1E9` | `241, 241, 233` | Reversed wordmark on dark backgrounds; badge fill in dark-mode mark |
| **Light Surface** | `--color-surface` (light) | `#FDFDFB` | `253, 253, 251` | Cutout `V` stroke in light-mode badge; light card canvas |
| **Light Background** | `--color-bg` (light) | `#F2F2EE` | `242, 242, 238` | Light-mode browser `theme-color` and canvas |
| **Dark Surface** | `--color-surface` (dark) | `#232729` | `35, 39, 41` | Dark card canvas and dark-mode email lockup background |
| **Dark Background** | `--color-bg` (dark) | `#191C1E` | `25, 28, 30` | Dark-mode browser `theme-color`, PWA splash background, OG canvas |

---

## 3. Clear Space & Minimum Sizes

- **Clear space**: Maintain a minimum clear-space margin on all four sides equal to **the height of the `V` stroke inside the mark** (`28` units in a `64×64` viewBox, i.e. `~0.44×` the mark height). No text, rules, or UI chrome may enter this zone.
- **Minimum sizes**:
  - **Mark only (`variant="mark"`)**: minimum **`16 px`** (`16×16` CSS pixels / favicon).
  - **Horizontal / stacked lockup (`variant="horizontal"` / `"stacked"`)**: minimum **`96 px`** total width so the `VoltFlow` wordmark remains legible.

---

## 4. Do's and Don'ts

### Do
- Use `voltflow-mark.svg` on light backgrounds (`#FDFDFB` / `#F2F2EE`) and `voltflow-mark-reversed.svg` on dark backgrounds (`#232729` / `#191C1E`).
- Use `voltflow-mark-mono.svg` when restricted to a single ink colour or Safari pinned tabs.
- Preserve the rounded-square corner radius (`16/64`, i.e. `25%` of mark width) and stroke proportions.

### Don't
- Do not add drop shadows, outer glows, gradients, or outlines to the flat vector mark.
- Do not stretch, skew, rotate, or rearrange the `V` and `F` strokes relative to each other.
- Do not recolour the `F` crossbars outside the approved `#D9531E` accent or monochrome `currentColor`.
- Do not place text, badges, or live status dots inside the mark or its clear-space zone.

---

## 5. Typography, Credits & Licences

- **Wordmark & Display Typeface**: **Manrope** (SemiBold 600, outlined to SVG paths in lockups).
  - Package: `@fontsource/manrope` (`5.3.0`, self-hosted in `apps/web`).
  - Designer: Mikhail Sharanda.
  - Licence: **SIL Open Font License 1.1 (OFL-1.1)**.
- **UI Body Typeface**: **Inter** (`@fontsource/inter`, `5.3.0`, self-hosted in `apps/web`).
  - Designer: Rasmus Andersson.
  - Licence: **SIL Open Font License 1.1 (OFL-1.1)**.
- **Code / Device Identifier Typeface**: **JetBrains Mono** (`@fontsource/jetbrains-mono`, `5.3.0`, self-hosted in `apps/web`).
  - Designer: JetBrains / Philipp Nurullin.
  - Licence: **SIL Open Font License 1.1 (OFL-1.1)**.
