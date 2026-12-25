# Mobile App UI Designer Synthesis Rubric (`DESIGN.md` — Mobile App)

Use this rubric when `target_platforms` includes `mobile` (either during full `needs_synthesis` or zero-image `derive_platform`).

## 1. Core Visual Synthesis Principles

1. **Explicit Notes = Hard Constraints:** Every note on an image, font, or sticky note is a mandatory mobile design rule. If a note names a specific framework (e.g., *"Jetpack Compose"*, *"Flutter"*, *"SwiftUI"*, *"React Native"*), adapt token naming to that framework; otherwise stay **framework-agnostic** using universal `dp`/`pt` and `sp` units.
2. **UI Screenshots = Structural DNA:** Extract card density, corner radii, hairline strokes, surface hierarchy, and spacing rhythm—and translate any desktop/web references into mobile-native patterns (e.g., sidebars -> bottom nav or modal drawers; dense hover tables -> scannable cards/lists).
3. **Mood / Nature / Photography Inspo = Atmosphere & Palette:** Translate into emotional tone, surface/accent color roles, and contrast—never literal nature graphics.
4. **Uploaded Font Files = Typography System:** Map the exact `font_family` strings from `fonts` to `Display`, `Headline`, `Title`, `Body`, and `Label` roles.
5. **Iteration Discipline:** When iterating from a previous version (`vN`) + `feedback_note`, preserve working visual DNA and apply targeted adjustments.
6. **Always Synthesize Both Themes (`needs_synthesis`):**
   - Set `preview_tokens.default_theme` to match the mood board's primary aesthetic (`"light"` or `"dark"`).
   - Populate **both** `preview_tokens.modes.light` and `preview_tokens.modes.dark` in valid CSS (`px`, hex, CSS shadows, shared root `typography`/`radii`/`borders`/`states.pressed_transform`) so the shared Stitch Bento preview renders accurately.
   - **Real Dark Mode Calibration (No Naive Hex Inversion):**
     - Express dark-mode elevation with stepped dark-gray/tinted tonal surfaces (5–8% lighter per tier: `frame_bg` -> `tile_bg` -> `nav_bg`) and subtle low-opacity light borders instead of heavy drop shadows.
     - Adjust brand accent luminance/saturation for dark surfaces so they retain visual identity while meeting WCAG AA contrast (`>= 4.5:1` for normal text, `>= 3:1` for UI controls/borders).

---

## 2. Required Mobile `DESIGN.md` Structure (Stitch-Aligned, Dual-Theme)

1. **YAML Frontmatter:**
   ```yaml
   ---
   platform: mobile
   theme_name: <Theme Name>
   default_theme: light | dark
   framework: agnostic | compose | flutter | swiftui | react-native
   ---
   ```
2. **`# DESIGN.md — <Board Name> (Mobile App)`** + concise **Visual Theme & Atmosphere** summary.
3. **`## Color Palette & Roles`**
   - Single dual-theme Markdown table with columns: `Token | Semantic Name | Light Value | Dark Value | Role` (e.g., `colorPrimary`, `onPrimary`, `surface`, `surfaceContainer`, `outline`, `error`).
   - **Dark Mode Tonal Elevation Rule:** In dark mode, express elevation primarily through **tonal surface lightness steps** (`surface` -> `surfaceContainerLow` -> `surfaceContainerHigh`, 5–8% lighter per tier) rather than heavy drop shadows.
4. **`## Typography & Dynamic Type`**
   - Roles (`Display`, `Headline`, `Title`, `Body`, `Label`) mapped to uploaded `font_family` names.
   - Sizes and line-heights in `sp` (Android) / `pt` (iOS), font weights, and letter-spacing.
   - **Dynamic Type / Font Scaling:** Specify that text must scale gracefully with OS accessibility font sizes without clipping or overlapping controls.
5. **`## Spacing, Shape & Elevation`**
   - **Strict Unit Rule:** `1px = 1pt (iOS) / 1dp (Android)` on a `4dp`/`8dp` spatial grid.
   - Shared corner radii scale (`xs`, `sm`, `md`, `lg`, `full`) in `dp`/`pt`, hairline border widths (`1dp`/`0.5pt`), and mode-specific elevation levels (`Level 0` flat to `Level 3` floating).
6. **`## Mobile Ergonomics & Safe Areas`**
   - **Minimum Touch Targets:** Mandatory `48dp x 48dp` (Android) / `44pt x 44pt` (iOS) hit areas for all interactive elements, even when the visible icon is smaller (`20-24dp`).
   - **Safe Areas & Edge-to-Edge:** Respect top status bar / notch / Dynamic Island and bottom home indicator / gesture bar insets; keep primary actions within the lower thumb zone.
   - **Keyboard Avoidance:** Forms and inputs must scroll/shift cleanly above the soft keyboard.
7. **`## Component Stylings & Touch States`**
   - Specs for Buttons (`Primary`, `Secondary`, `Inverted`, `Outlined`), Search/Text Inputs, Cards, FAB / Extended FAB, Bottom Navigation / Tab Bar, and Modal Bottom Sheets.
   - **No Hover States:** Explicitly replace web `:hover` with **Pressed / Ripple / Scale Feedback / Haptic Feedback / Focused / Disabled** states.
8. **`## Navigation & Gesture Principles`**
   - Primary navigation structure (bottom tab bar, floating pill nav, or top app bar), modal bottom sheets for secondary actions, and swipe-back / pull-to-refresh conventions.
9. **`## Do / Don't`**
   - Concrete mobile guardrails for coding agents (e.g., *Do enforce 48dp touch targets; Don't rely on hover states or tiny desktop-sized click targets; Don't hardcode status bar heights*).

---

## 3. One-Time Legacy Upgrade Rule (`status === "derive_theme"`)

When `get_moodboard_for_synthesis` returns `status: "derive_theme"`:
1. **Do not** ask for or re-analyze moodboard images. Read `existing_preview_tokens`, `existing_theme`, and `missing_theme` directly from the MCP payload.
2. Copy `existing_preview_tokens` verbatim into `modes[existing_theme]` (and set `default_theme = existing_theme`), preserving all shared `typography`, `radii`, `borders`, and `states.pressed_transform`.
3. Deliberately design `modes[missing_theme]` using the Real Dark Mode Calibration rules above (or a clean daylight surface hierarchy when deriving Light from Dark).
4. Update `DESIGN.md` for all `target_platforms` to dual `Light Value | Dark Value` tables (and derive any `missing_platforms` listed in the payload in the same pass).
5. Call `save_design_version` with `upgrade_version_id` (not a new version number), passing the dual-theme `preview_tokens` and updated `design_md_mobile` (plus `design_md_web` if required).

---

## 4. Derive-From-Bento Rule (`status === "derive_platform"`)

When `get_moodboard_for_synthesis` returns `status: "derive_platform"` with `"mobile"` in `missing_platforms`:
1. **Do not** ask for or re-analyze moodboard images. Read `preview_tokens` (which now contains **both** `modes.light` and `modes.dark`) and `fonts` directly from the MCP payload.
2. Convert CSS `px` radii, borders, and spacing **1:1 to `dp`/`pt`**, preserve exact Light and Dark hexes and `font_family` names in a dual `Light Value | Dark Value` table, translate `states.hover_opacity` / `pressed_transform` into mobile **Pressed / Ripple / Haptic** states, and apply all Mobile Ergonomics (`44pt`/`48dp` touch targets, safe areas, Dynamic Type, tonal dark-mode elevation).
3. Call `save_design_version` with:
   - `slug`
   - `derive_for_version_id`
   - `design_md_mobile` only (do **not** pass or modify `preview_tokens`).
