# Dimensional UI refinement

The user's 15 November 2026 request explicitly supersedes the earlier flat/no-shadow restriction. Apply subtle physical depth to the existing product; keep the typography, colour contrast, hardware-truth rules, routes and feature behavior established in phases 1–5.

## References reviewed

- [21st.dev](https://21st.dev/community/components?q=3d%20button): the 3D-button gallery, including [Press Depth](https://21st.dev/@ddoemonn/components/press-depth), informed the shallow button edge and press response.
- [Uiverse](https://uiverse.io): public component previews informed inset controls and raised switch-thumb treatment.
- [React Bits](https://reactbits.dev): reviewed its animation/component overview; use short control feedback only for this monitoring interface.
- [Magic UI](https://magicui.design): reviewed the React/Tailwind component overview; retain a consistent shared primitive system.
- [Mobbin](https://mobbin.com): reviewed its public product/layout reference overview. The signed-in screen library was not accessed.

No third-party source was copied and no component library, shader, animation runtime or dependency was installed. The implementation is original CSS on existing components.

## Implementation

- `index.css` defines separate light/dark shadows for panels, featured panels, menus/dialogs, raised controls and inset fields. Text-bearing backgrounds remain the measured opaque neutral colours; the orange CTA face remains #C24615.
- Cards and auth panels have fine top-edge lighting, a soft lower shadow and 12px corners. Data rows and charts remain stationary; no card tilts or loops.
- Buttons have 6px corners. Primary buttons have a 3px lower edge; secondary/destructive buttons have shallow neutral elevation. Fine-pointer hover lifts 1px, press depresses 2px, disabled buttons lose elevation, and reduced motion removes translation.
- Inputs/selects are inset. Segmented-control selection, device selector and active navigation receive shallow elevation. Dialogs, popovers and toasts use the deeper overlay shadow.
- Relay tracks are recessed; the reported-position thumb has a small raised edge. No event handler, pending state or state selection changes.

The CSS classes are opt-in and shared. Tailwind's old generic shadow utilities remain disabled, so unmounted legacy components do not accidentally regain ambient glows.

## Verification

Typecheck passed; all 74 tests in 11 files passed (6.35 s); production build passed (1,974 modules, 4.83 s). CSS 38.54 kB / 7.91 kB gzip; JavaScript 669.92 kB / 185.94 kB gzip. Existing >500 kB chunk warning remains. All 98 colour comparisons passed.

Headless Chrome: 72 view checks and 54 full-page/viewport screenshots, both themes and 360/390/430px phone widths, no layout/label/touch-target/contrast failures, external requests or page errors. Existing relay state, confirmation and dialog keyboard checks passed. Four additional theme/motion checks verified raised/inset surfaces, hover/press behavior and forced-colour keyboard focus.

The source audit found 16 modified source files, no added/removed source files, and no changes outside CSS, class attributes, literal class maps and one explanatory comment. No tests, dependencies, API/data subscriptions or routes changed in this refinement. Verification ran on source copies excluding application environment files; source bytes matched the checkout. The pre-existing worker remained untouched.

Review the strength of the shadows and button press feel in both themes. This is CSS depth rather than a moving 3D scene, so readings and safety controls stay easy to use. The screenshots use fictional local data, not a real backend/account.
