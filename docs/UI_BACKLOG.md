# VoltFlow UI / UX Polish & Redesign Backlog (`docs/UI_BACKLOG.md`)

This backlog tracks deferred frontend user experience, layout, and visual design improvements for future development cycles. No functional contract changes are tied to these items.

---

## 1. Visual Hierarchy & Layout
- [ ] **Header Proportions**: Standardize header and top-bar heights across desktop and responsive views (consolidate padding between dashboard hero and global navbar).
- [ ] **Card Density**: Refine spacing and elevation across telemetry metric cards (`p-4` vs `p-5`) to improve information density without crowding.
- [ ] **Hero Section Focal Point**: Ensure the primary outlet status, online indicator, and live voltage prominence immediately draw the user's eye before secondary cards.
- [ ] **Information Grouping**: Align grouping of electrical instantaneous values ($V, I, f$), power vector parameters ($P, |Q|, S, PF$), and cumulative energy counters ($E_{active}, E_{reactive}$).

---

## 2. Mobile & Phone Widths (< 640px)
- [ ] **Navigation Drawer**: Polish the mobile slide-out navigation bar with smooth backdrop blur and touch-friendly hit targets ($\ge 44\text{px}$).
- [ ] **Device Switcher on Small Screens**: Ensure outlet name truncation and dropdown popover fit within small viewports without horizontal clipping.
- [ ] **Responsive Metric Grids**: Verify 1-column layout on phones maintains readable font sizes for large tabular values without text overflow.
- [ ] **Touch Targets**: Audit all modal close buttons, dropdown triggers, and card actions for minimum touch dimension compliance.

---

## 3. Empty, Loading & Error States
- [ ] **Shimmer & Skeleton Alignment**: Align skeleton placeholders on all metric cards, device lists, and reports to prevent layout shift during initial load.
- [ ] **Disconnected State Polish**: Provide clear, illustrated graphics for device offline states versus network gateway disconnections.
- [ ] **Actionable Error Banners**: Ensure error banners offer direct recovery buttons (e.g. "Retry Connection", "Open Join Dialog", "Check Approvals").
- [ ] **Stale Data Transition**: Add subtle visual pulse or amber border transition when telemetry exceeds the 5-second freshness threshold.

---

## 4. Forms & Input Experience
- [ ] **Input Masking & Formatting**: Enhance the Claim Code input field with automatic block formatting (`XXXXX-XXXXX`) while retaining raw paste support.
- [ ] **Inline Validation Feedback**: Show real-time checkmarks or inline validation hints as soon as valid hex MAC addresses (12 characters) or Crockford Base32 claim codes are completed.
- [ ] **Keyboard Optimization**: Ensure mobile keyboards present appropriate input modes (`inputmode="email"`, `inputmode="numeric"`, `spellcheck=false`).
- [ ] **Character Exclusion Hints**: Maintain clear hints regarding excluded ambiguous characters (O, I, L, 0, 1) in claim codes.

---

## 5. Accessibility (a11y) & Contrast
- [ ] **Color Contrast Verification**: Audit all muted text (`#9CA3AF`) on surface backgrounds (`#141923` and `#1C2333`) against WCAG AA standards ($4.5:1$ ratio).
- [ ] **Color-Blind Safe Indicators**: Ensure statutory limits and abnormal status indicators do not rely on color alone (include icons, badges, and textual tags such as `NORMAL`, `EXCURSION`, `CRITICAL`).
- [ ] **Keyboard Navigation**: Verify full keyboard tab navigation through modal dialogs, device switchers, and form submissions with visible `:focus-visible` rings.
- [ ] **Screen Reader Labels**: Provide `aria-label` attributes for icon-only buttons (rename, delete, alert dismiss, theme toggle).

---

## 6. Consistent Component Primitives
- [ ] **Button Variants**: Standardize button sizes (`sm`, `md`, `lg`) and variants (`primary`, `outline`, `secondary`, `danger`) across all pages.
- [ ] **Modal Primitives**: Create a unified `Modal` container primitive shared by `JoinDeviceModal`, device rename modal, and alert details modal.
- [ ] **Status Badges**: Standardize pill badges for operational states (`ONLINE`, `OFFLINE`, `PENDING`, `APPROVED`, `REJECTED`).
- [ ] **Tabular Numerals**: Audit all live metric values, timestamps, and energy figures to ensure `tabular-nums` is universally applied.

---

## 7. Charts & Real-Time Data Visualization
- [ ] **Micro-Sparklines**: Connect real-time rolling telemetry buffers (120 points) to lightweight SVG sparklines inside each MetricCard.
- [ ] **Power Triangle Vector Animation**: Smooth the vector apex transition of $S$ when power factor shifts under inductive motor loads.
- [ ] **Energy Split Bar**: Add smooth CSS transitions to the active vs reactive energy consumption ratio bar on live increments.
- [ ] **Historical Trend Charts**: Provide timeframe toggles (1 hour, 24 hours, 7 days) utilizing `get_history` aggregated buckets.

---

## 8. Motion & Micro-Interactions
- [ ] **Telemetry Heartbeat Pulse**: Provide a subtle emerald beacon pulse on the live status badge timed to incoming 1 Hz frames.
- [ ] **Modal Transitions**: Polish modal entry and exit animations (subtle scale-up from 95% to 100% with backdrop opacity fade).
- [ ] **Excursion Flash**: Trigger a temporary subtle flash on metric card borders when grid safety excursion thresholds are breached.
- [ ] **Reduced Motion Support**: Honor `prefers-reduced-motion` media queries across all animations and pulsing beacons.

---

## 9. Inputs Needed from the Owner
To align future redesign and styling efforts with stakeholder preferences, the owner should provide:
1. **Full-Page Desktop Screenshots**: High-resolution screenshots of each web page (Dashboard, Devices, History, Energy, Alerts, Reports, Login, Register) captured in current dark mode.
2. **Mobile Device Screenshots**: Mobile viewport screenshots (iPhone/Android width $\sim 375 - 412\text{px}$) showing navigation drawer, device switcher, and responsive cards.
3. **Reference Dashboards & Moodboard**: 2–3 visual references or screenshots of preferred industrial SaaS dashboards (e.g., Datadog, Grafana, Cloudflare, Linear, or physical electrical test equipment interfaces).
4. **Branding & Accent Color Guidelines**: Any specific color preferences if Electric Orange (`#FF6600`) or surface tones should be calibrated.
