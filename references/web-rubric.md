# Web UI Designer Synthesis Rubric (`DESIGN.md` — Web)

Use this rubric when `target_platforms` includes `web` (either during full `needs_synthesis` or zero-image `derive_platform`).

## 1. Core Visual Synthesis Principles

1. **Explicit Notes = Hard Constraints:** Any note on an image, font, or sticky note (e.g., *"bottom navbar is good"*, *"sharp 0px corners"*) is a mandatory requirement in `design_md_web` and `preview_tokens`.
2. **UI Screenshots (with or without notes) = Structural DNA:** Extract layout density, border thickness, corner radius system, shadow/elevation style, button hierarchy, and spacing rhythm.
3. **Mood / Nature / Photography Inspo = Atmosphere & Palette:** Translate into emotional tone, surface/accent color roles, contrast, and texture—never literal clip-art or nature graphics.
4. **Uploaded Font Files = Typography System:** Map the exact `font_family` strings provided in the board's `fonts` list to `headline`, `body`, and `label` roles (respecting any user notes on those font cards).
5. **Iteration Discipline:** When a previous version (`vN`) and a `feedback_note` or canvas changes exist, preserve what worked in `vN` and apply targeted, coherent adjustments rather than randomly reinventing the entire system.
6. **Always Synthesize Both Themes (`needs_synthesis`):**
   - Set `preview_tokens.default_theme` to match the mood board's primary aesthetic (`"light"` or `"dark"`).
   - Populate **both** `preview_tokens.modes.light` and `preview_tokens.modes.dark` with shared root `typography`, `radii`, `borders`, and `states.pressed_transform`.
   - **Real Dark Mode Calibration (No Naive Hex Inversion):**
     - Express dark-mode elevation with stepped dark-gray/tinted tonal surfaces (5–8% lighter per tier: `frame_bg` -> `tile_bg` -> `nav_bg`) and subtle low-opacity light borders instead of heavy drop shadows.
     - Adjust brand accent luminance/saturation for dark surfaces so they retain visual identity while meeting WCAG AA contrast (`>= 4.5:1` for normal text, `>= 3:1` for UI controls/borders).

---

## 2. Required Web `DESIGN.md` Structure (Stitch-Aligned, Dual-Theme)

1. **YAML Frontmatter:**
   ```yaml
   ---
   platform: web
   theme_name: <Theme Name>
   default_theme: light | dark
   ---
   ```
2. **`# DESIGN.md — <Board Name>`** + concise **Visual Theme & Atmosphere** summary.
3. **`## Color Palette & Roles`**
   - Single dual-theme Markdown table with columns: `Token | CSS Var | Light Value | Dark Value | Role`
   - Cover primary, secondary, tertiary, neutral, frame/tile backgrounds, borders, inputs, nav, text primary/muted, on-* contrast pairs, inverted, and destructive states for **both** Light and Dark modes.
4. **`## Typography Rules`**
   - Roles: `Headline`, `Body`, `Label`, `Mono`
   - Specify exact font family names (from uploaded `fonts` when present), weights, sizes in `rem`/`px`, line-heights, letter-spacing, and text transforms.
5. **`## Shape, Borders & Elevation`**
   - Shared corner radii scale in `px` (frame, tile/card, button, input, pill/FAB, nav bar, icon button).
   - Shared border widths in `px` (tile, input, outlined button) and mode-specific CSS `box-shadow` tokens (`Light` and `Dark`).
6. **`## Component Stylings & Interaction States`**
   - Specs for Buttons (`Primary`, `Secondary`, `Inverted`, `Outlined`), Inputs, Cards, Navigation, and FABs.
   - Must explicitly define **Default / Hover / Active-Pressed / Focus-Visible / Disabled** states.
7. **`## Layout Principles`**
   - CSS Grid / Flexbox structure, spacing scale in `px`/`rem`, max-width container rules, and responsive breakpoints.
8. **`## Do / Don't`**
   - Concrete, actionable guardrails for web coding agents.

---

## 3. One-Time Legacy Upgrade Rule (`status === "derive_theme"`)

When `get_moodboard_for_synthesis` returns `status: "derive_theme"`:
1. **Do not** ask for or re-analyze moodboard images. Read `existing_preview_tokens`, `existing_theme`, and `missing_theme` directly from the MCP payload.
2. Copy `existing_preview_tokens` verbatim into `modes[existing_theme]` (and set `default_theme = existing_theme`), preserving all shared `typography`, `radii`, `borders`, and `states.pressed_transform`.
3. Deliberately design `modes[missing_theme]` using the Real Dark Mode Calibration rules above (or a clean daylight surface hierarchy when deriving Light from Dark).
4. Update `DESIGN.md` for all `target_platforms` to dual `Light Value | Dark Value` tables (and derive any `missing_platforms` listed in the payload in the same pass).
5. Call `save_design_version` with `upgrade_version_id` (not a new version number), passing the dual-theme `preview_tokens` and updated `design_md_web` (plus `design_md_mobile` if required).

---

## 4. Derive-From-Bento Rule (`status === "derive_platform"`)

When `get_moodboard_for_synthesis` returns `status: "derive_platform"` with `"web"` in `missing_platforms`:
1. **Do not** ask for or re-analyze moodboard images. Read `preview_tokens` (which now contains **both** `modes.light` and `modes.dark`) and `fonts` directly from the MCP payload.
2. Preserve exact Light and Dark hex colors, borders, shadows, shared radii/border widths, and `font_family` names, mapping them 1:1 into CSS custom properties (`--color-*`, `--radius-*`, `--shadow-*`) and dual `Light Value | Dark Value` tables with explicit web hover/focus-visible/pressed/disabled states.
3. Call `save_design_version` with:
   - `slug`
   - `derive_for_version_id`
   - `design_md_web` only (do **not** pass or modify `preview_tokens`).
