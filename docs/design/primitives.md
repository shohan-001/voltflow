# Phase 2 primitives

This checkpoint changes shared presentation only. Existing component files, exported names, props and feature callbacks remain in place. App shell and page migrations remain in their own checkpoints.

## Existing components changed

| File under apps/web/src/components/ui | Presentation changes |
|---|---|
| Button.tsx | Primary, secondary/outline, danger and ghost treatments; 44 px minimum targets; disabled text remains readable; no shadows or scale animation. Existing variant names, size names, native submit behaviour and ref forwarding remain intact. |
| Card.tsx | Card, CardHeader and CardTitle use neutral panels, 16/24 px padding and sentence-case typography. The glow prop remains accepted but produces no glow. |
| GlowCard.tsx | Existing export, accent/glowOnHover props and content wrapper remain. Decorative pointer/touch spotlight state, grids and gradients are removed; supplied HTML handlers still forward to the root element. |
| MetricCard.tsx | Neutral panel, light Inter value, tabular numerals, unboxed icon/symbol, original unit casing and supplied limits/deltas. The fabricated sparkline is removed. No telemetry calculations change. Dashboard rows come in the dashboard checkpoint. |
| StatusBadge.tsx | Existing status inputs map to sentence-case chips; relay labels are On/Off. No tripped state or new device status is introduced. |
| Skeleton.tsx | Neutral decorative blocks, hidden from assistive technology; pulse only when motion is allowed. |
| EmptyState.tsx | Plain icon, neutral border and readable message/action spacing. Existing action callback remains. |
| ErrorBoundary.tsx | Plain error icon and sentence-case headings/buttons. Error handling and reload behaviour remain. |

## Added components

All files below are under apps/web/src/components/ui/.

| File | Exports / use |
|---|---|
| Input.tsx | Input and Textarea; native attributes, values, events and refs pass through. |
| Field.tsx | Field, HelperText and ErrorText; associates label, hint, error and aria-invalid with the control. No validation rules are added. |
| Select.tsx | Native Select with an unboxed chevron and the shared control styling. |
| SegmentedControl.tsx | Controlled button group using aria-pressed; emits only onChange and respects disabled controls/options. |
| StatusChip.tsx | Opaque neutral chip with a 6 px dot and separately measured status text. |
| DataTable.tsx | DataTable, TableHeader, TableBody, TableRow, TableHead and TableCell; semantic table, accessible caption, keyboard-scrollable wrapper and numeric alignment. |
| Dialog.tsx | Controlled native modal dialog in a body portal, with title/description, optional footer and initial focus ref. Explicit forward/reverse Tab wrapping, Escape dismissal and native focus restoration. |
| Banner.tsx | Inline neutral message with a 3 px status edge. Caller selects announcement semantics when needed. |
| Toast.tsx | Toast and ToastViewport; status/alert announcement and owner-controlled dismissal. No timers, queue, notification transport or business-state updates. |
| Tabs.tsx | Controlled tabs/panels with IDs, selected state and roving tab stop. Arrow keys/Home/End select enabled tabs. Inactive panels remain mounted and hidden. |
| statusStyles.ts | Shared tone types and border/dot/text/edge classes. This is a style helper, not a new app context. |

The only shared stylesheet addition is the new dialog's flat themed backdrop. No dependency changes were needed.

## Integration rules for later checkpoints

- Use Button's existing `danger` variant for the Switch off confirmation; the relay's normal control is not a destructive button. Keep all existing pending/disabled reasons and callbacks. The new primitives do not decide relay state.
- Keep actual data and state in the existing screen/component. Controlled inputs, segments, tabs and dialogs receive their values from the caller.
- Field's render callback supplies `id`, `aria-describedby` and `aria-invalid`. Spread these onto Input, Textarea or Select. Keep the existing name, value, onChange, validation and disabled props.
- Place only device IDs/claim codes in `font-code`. Other text and telemetry remain in Inter.
- Use a caption on every DataTable; numeric headers/cells accept `numeric`. Mark identifier spans `whitespace-nowrap font-code` and allow the table region to scroll on a narrow viewport.
- For dialogs, pass the existing cancellation callback as onClose and the Cancel button ref as initialFocusRef. `dismissible={false}` suppresses Escape/close affordances when the existing flow requires that. Dialog does not send commands or flip a displayed state.
- Keep toast content stable while it is shown. Toast announces its content once when mounted/changed; the caller retains control over visibility and duration.
- Do not fade whole controls or status text. The Phase 1 contrast values assume full-opacity text on neutral surfaces.
- Keep Skeleton decorative and put a single concise loading announcement on its containing region.

```tsx
<Field label="Device name" hint="Use a room name." error={existingError}>
  {(fieldProps) => (
    <Input {...fieldProps} name="deviceName" value={existingValue}
      onChange={existingOnChange} disabled={existingDisabled} />
  )}
</Field>
```

## Preview and verification

`primitives-preview.tsx` / `primitives-preview.html` are a standalone review fixture with fictional sample values, not an app page or route. Build it from the repo root with `node docs/design/build-primitives-preview.mjs`. This uses the existing Vite/React/Tailwind dependencies, skips application environment files, and writes a disposable `docs/design/.primitives-preview/` directory. Serve that directory with a local static server to inspect the built preview. Do not commit its generated output.

Existing tests are unchanged. Six new tests in `ui/__tests__/Primitives.test.tsx` cover native submit/disabled behaviour, field associations, native select events, controlled segmented selection, tab keyboard navigation and toast announcement/dismissal ownership. Native dialog focus containment, Escape and focus restoration are checked in real headless Chrome rather than simulated by jsdom.

Browser evidence for this checkpoint covers light/dark desktop previews and a 390 px preview, 44 px minimum interactive targets in the desktop fixture, local font loading (including JetBrains Mono on sample IDs), 18 rendered text-colour samples, tab navigation, segmented selection, toast dismissal, modal focus trapping and no page overflow at 390 px. The full app phone and accessibility pass remains Phase 5. Existing page-specific modal wrappers will be migrated during the page checkpoints; this phase does not claim those wrappers already use the new Dialog.
