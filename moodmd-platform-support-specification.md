# platform-support.md — Multi-Platform Support (Web / App / Both), Bento Derivation & Externalized Rubrics

## 1. Goal & Architectural Shift

Upgrade MoodMD to support **Web**, **Mobile App**, or **Both** per mood board while keeping the architecture clean and token-efficient:

1. **MCP = Data & State, Skill = Intelligence:** Remove the hardcoded designer rubric from `apps/mcp` (`get_moodboard_for_synthesis`). Output two standalone rubric files (`references/web-rubric.md` and `references/mobile-rubric.md`) for the user's Antigravity skill so only the needed rubric is loaded into context.
2. **One Shared Bento Preview, Split `DESIGN.md`:** Keep the existing 4-column Stitch Bento preview (`preview_tokens`) completely unchanged. Store `design_md_web` and `design_md_mobile` separately per version.
3. **Smart Zero-Image Derivation (`derive_platform`):** If one platform is already generated on the latest version and the user adds the other platform without changing the canvas or feedback, Antigravity does **not** re-analyze mood board images—it derives the missing `DESIGN.md` directly from the existing Bento `preview_tokens` and attaches it to that same version.
4. **Non-Destructive Narrowing:** Switching a board from `Both` -> `Web` hides the UI toggle without deleting `design_md_mobile` in SQLite, counts as `unchanged` if no canvas/feedback edits were made, and generates **only** `Web` on the next version once an edit is made.

### Mandatory Preservation & Build Guardrails

* **DO NOT rebuild or package the Electron desktop `.exe`** until the user explicitly tests and approves all changes. Only run `pnpm -r typecheck`, `pnpm -r build`, and `pnpm mcp:build` for verification.
* **Preserve User UI Customizations:** Do NOT revert the user's custom layout tweaks, image cropping, undo toasts, or their **Download `DESIGN.md`** button.

---

## 2. Database Migration (`packages/db`)

Bump `PRAGMA user_version` (e.g., `1 -> 2`) inside a transaction in `packages/db/src/migrate.ts`. **Never wipe or reset `app.db`**—migrate existing rows non-destructively:

```sql
-- Migration V2: Platform Support
ALTER TABLE boards ADD COLUMN target_platforms TEXT NOT NULL DEFAULT 'web'
  CHECK (target_platforms IN ('web', 'mobile', 'both'));

ALTER TABLE versions ADD COLUMN canvas_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE versions ADD COLUMN design_md_web TEXT;
ALTER TABLE versions ADD COLUMN design_md_mobile TEXT;

-- Preserve existing V1 data seamlessly
UPDATE versions
SET
  canvas_hash = input_hash,
  design_md_web = design_md
WHERE design_md_web IS NULL AND design_md IS NOT NULL AND design_md != '';
```

* Keep legacy `design_md` and `input_hash` columns populated (e.g., `design_md = design_md_web ?? design_md_mobile ?? ''`, `input_hash = canvas_hash`) for backwards safety, while all new logic reads/writes `canvas_hash`, `design_md_web`, and `design_md_mobile`.

---

## 3. Three-State Change Detection (`packages/core`)

Separate **semantic canvas/feedback state** (`canvas_hash`) from **platform coverage** (`missing_platforms`):

* `canvas_hash`: SHA-256 of sorted `assets` (`id`, `file_hash`, `filename`, `notes`) + `notes` (`id`, `content`) + `fonts` (`id`, `file_hash`, `font_family`, `notes`) + target parent version's `feedback_note`. (Still excludes `canvas_x`, `canvas_y`, `canvas_w`, `canvas_h`, `z_index`.)
* `selected_platforms`:
  * `'web'` -> `['web']`
  * `'mobile'` -> `['mobile']`
  * `'both'` -> `['web', 'mobile']`
* `existing_platforms` (on latest/active version): includes `'web'` if `design_md_web` is non-empty, `'mobile'` if `design_md_mobile` is non-empty.
* `missing_platforms` = `selected_platforms.filter(p => !existing_platforms.includes(p))`.

### Decision Matrix in `get_moodboard_for_synthesis({ slug, force? })`

1. **`status: "unchanged"`**
   * Condition: `!force` AND latest version exists AND `current_canvas_hash === latest.canvas_hash` AND `missing_platforms.length === 0`.
   * *Covers narrowing:* If `v1` has both Web + Mobile and user switches board to `Web` with no canvas/feedback edits, `missing_platforms` is `[]` -> returns `"unchanged"`.
2. **`status: "derive_platform"` (Zero-Image Short-Circuit)**
   * Condition: `!force` AND latest version exists AND `current_canvas_hash === latest.canvas_hash` AND `missing_platforms.length > 0` AND `latest.preview_tokens_json` exists.
   * Behavior: Returns **ZERO images**. Returns `{ status: "derive_platform", derive_for_version_id: latest.id, version: latest.version, missing_platforms, existing_platforms, preview_tokens, fonts, canvas_hash }`.
   * Antigravity skips visual analysis, reads only the rubric for `missing_platforms`, derives that `DESIGN.md` from `preview_tokens` + `fonts`, and calls `save_design_version` with `derive_for_version_id`.
3. **`status: "needs_synthesis"` (Full Synthesis)**
   * Condition: No versions yet, OR `current_canvas_hash !== latest.canvas_hash`, OR `force === true`.
   * Behavior: Returns downscaled MCP `image` blocks (max `1024px`), sticky notes, fonts, `target_platforms` (ONLY the currently selected platform(s)), `canvas_hash`, and previous active version context (`design_md_web`, `design_md_mobile`, `preview_tokens`, `feedback_note`).
   * *Covers editing after narrowing:* If user narrowed `Both -> Web` and edited the canvas/feedback, `target_platforms` is `['web']`, so Antigravity generates `v(N+1)` with **only** `design_md_web` (`design_md_mobile: null`).

---

## 4. MCP Server Updates (`apps/mcp`)

1. **Remove Hardcoded Rubric:** Delete the inline Senior UI Designer rubric text from `get_moodboard_for_synthesis` responses (remove or stop importing `packages/core/src/rubric.ts` so MCP responses stay lean).
2. **Update `save_design_version`:**
   * **Normal Mode (new version):** Accepts `{ slug, canvas_hash, target_platforms?, design_md_web?, design_md_mobile?, preview_tokens, synthesis_summary?, parent_version_id? }`.
     * Validates `preview_tokens` with Zod and auto-fills 8-step tonal ramps.
     * Validates that every platform in the board's current `target_platforms` has its corresponding `design_md_*` provided (returns clear error if missing).
     * Inserts `v(N+1)` and sets `boards.active_version_id`.
   * **Derive Mode (`derive_for_version_id` provided):** Accepts `{ slug, derive_for_version_id, design_md_web?, design_md_mobile? }`.
     * Updates **only** the provided `design_md_web` / `design_md_mobile` column(s) on that existing version row.
     * **Never modifies `preview_tokens_json`** so the Bento preview stays identical.
     * Touches `boards.updated_at` (which increments `PRAGMA data_version` and triggers live SSE auto-refresh in the UI).
3. **Update `get_design_md` & `sync_design_md_to_project`:**
   * Add optional `platform?: "web" | "mobile"`.
   * Resolution rules:
     * If `platform` is specified: return/write that platform's Markdown (error if `null` on that version).
     * If `platform` is omitted and only one platform exists on that version: auto-return/write it.
     * If `platform` is omitted and **both** exist: return `isError: true` with a clear message: `"Board has both 'web' and 'mobile' DESIGN.md files. Specify platform: 'web' or 'mobile'."`
4. **Update MCP Resources:**
   * `designmd://board/{slug}/design-md/web` (`text/markdown`)
   * `designmd://board/{slug}/design-md/mobile` (`text/markdown`)
   * Keep `designmd://board/{slug}/design-md` as an alias that returns the single existing platform (or `web` if both exist).

---

## 5. HTTP API & Web UI Updates (`apps/api`, `apps/web`)

### API (`apps/api`)

* `POST /api/boards` & `PATCH /api/boards/:id`: Accept `target_platforms: "web" | "mobile" | "both"` (validated via Zod).
* `GET /api/boards/:id`: Return `target_platforms` on `board` and `design_md_web`, `design_md_mobile`, `canvas_hash` on each item in `versions`.

### Web UI (`apps/web`)

* **Platform Selector:** Add a compact `Web | App | Both` segmented control in the board header/toolbar (fitting cleanly into the user's existing layout). Changing it calls `PATCH /api/boards/:id` immediately.
* **Bento Preview:** Zero layout or component changes.
* **`DESIGN.md` Viewer & Download Button:**
  * When `board.target_platforms === 'web'`: Hide the `Web | App` toggle; display `activeVersion.design_md_web`.
  * When `board.target_platforms === 'mobile'`: Hide the `Web | App` toggle; display `activeVersion.design_md_mobile`.
  * When `board.target_platforms === 'both'`: Show a `Web | App` segmented toggle. Display the selected tab's Markdown (if one tab is `null` on the active version, show a clean placeholder: *"Not generated yet — ask Antigravity to derive it from this Bento preview"*).
  * Switching `Both -> Web` hides the toggle immediately without deleting `design_md_mobile` from SQLite.
  * **Download Button:** Exports whichever platform's `DESIGN.md` is currently displayed (`DESIGN.md`).
  * **SSE Auto-Refresh:** When Antigravity completes a `derive_platform` call, the UI auto-refreshes via existing `GET /api/events` and populates the newly derived tab live.

---

## 6. Standalone Skill Reference Rubrics (Full Specifications)

Create a `references/` folder in the repo root (ready to copy directly into the user's Antigravity skill) containing these two complete rubric files:

### File A: `references/web-rubric.md`

Write the complete Web Senior UI Designer synthesis rubric:

1. **Core Visual Synthesis Principles:**
   * **Explicit Notes = Hard Constraints:** Any note on an image, font, or sticky note (e.g., *"bottom navbar is good"*, *"sharp 0px corners"*) is a mandatory requirement in `design_md_web` and `preview_tokens`.
   * **UI Screenshots (with or without notes) = Structural DNA:** Extract layout density, border thickness, corner radius system, shadow/elevation style, button hierarchy, and spacing rhythm.
   * **Mood / Nature / Photography Inspo = Atmosphere & Palette:** Translate into emotional tone, surface/accent color roles, contrast, and texture—never literal clip-art or nature graphics.
   * **Uploaded Font Files = Typography System:** Map the exact `font_family` strings provided in the board's `fonts` list to `headline`, `body`, and `label` roles (respecting any user notes on those font cards).
   * **Iteration Discipline:** When a previous version (`vN`) and a `feedback_note` or canvas changes exist, preserve what worked in `vN` and apply targeted, coherent adjustments rather than randomly reinventing the entire system.
2. **Required Web `DESIGN.md` Structure (Stitch-Aligned):**
   * YAML frontmatter (`platform: web`, `theme_name`, `mode`)
   * `# DESIGN.md — <Board Name>` + concise **Visual Theme & Atmosphere**
   * `## Color Palette & Roles` (Markdown table: `Token | CSS Var | Hex | Semantic Role & Contrast`)
   * `## Typography Rules` (Headline, Body, Label, Mono families, weights, sizes in `rem`/`px`, line-heights, letter-spacing)
   * `## Shape, Borders & Elevation` (Radii scale in `px`, border widths, CSS `box-shadow` tokens)
   * `## Component Stylings & Interaction States` (Buttons, Inputs, Cards, Navigation, FABs; explicit **Default / Hover / Active-Pressed / Focus-Visible / Disabled** states)
   * `## Layout Principles` (CSS Grid / Flexbox, spacing scale in `px`/`rem`, max-width container, responsive breakpoints)
   * `## Do / Don't` (Concrete guardrails for web coding agents)
3. **Derive-From-Bento Rule (`status === "derive_platform"`):**
   * Do not ask for or re-analyze images. Read `preview_tokens` and `fonts` directly.
   * Preserve exact hexes, radii, borders, shadows, and `font_family` names, mapping them 1:1 into CSS custom properties (`--color-*`, `--radius-*`, `--shadow-*`) and web hover/focus/pressed states.
   * Call `save_design_version` with `derive_for_version_id` and `design_md_web` only (do not modify `preview_tokens`).

---

### File B: `references/mobile-rubric.md`

Write the complete Mobile App Senior UI Designer synthesis rubric (aligned with Google Labs' `DESIGN.md` spec and native iOS/Android ergonomics):

1. **Core Visual Synthesis Principles:**
   * **Explicit Notes = Hard Constraints:** Every note on an image, font, or sticky note is a mandatory mobile design rule. If a note names a specific framework (e.g., *"Jetpack Compose"*, *"Flutter"*, *"SwiftUI"*, *"React Native"*), adapt token naming to that framework; otherwise stay **framework-agnostic** using universal `dp`/`pt` and `sp` units.
   * **UI Screenshots = Structural DNA:** Extract card density, corner radii, hairline strokes, surface hierarchy, and spacing rhythm—and translate any desktop/web references into mobile-native patterns (e.g., sidebars -> bottom nav or modal drawers; dense hover tables -> scannable cards/lists).
   * **Mood / Nature / Photography Inspo = Atmosphere & Palette:** Translate into emotional tone, surface/accent color roles, and contrast—never literal nature graphics.
   * **Uploaded Font Files = Typography System:** Map the exact `font_family` strings from `fonts` to `Headline`, `Title`, `Body`, and `Label` roles.
   * **Iteration Discipline:** When iterating from a previous version (`vN`) + `feedback_note`, preserve working visual DNA and apply targeted adjustments.
   * **Bento Preview Compatibility:** When generating a new version (`needs_synthesis`), still output `preview_tokens` in valid CSS (`px`, hex, CSS shadows, `font_family`) so the shared Stitch Bento preview renders accurately.
2. **Required Mobile `DESIGN.md` Structure (Stitch-Aligned):**
   * YAML frontmatter (`platform: mobile`, `theme_name`, `mode`, `framework: agnostic | compose | flutter | swiftui | react-native`)
   * `# DESIGN.md — <Board Name> (Mobile App)` + concise **Visual Theme & Atmosphere**
   * `## Color Palette & Roles`
     * Markdown table: `Semantic Token | Descriptive Name | Hex | Role & Contrast` (e.g., `colorPrimary`, `onPrimary`, `surface`, `surfaceContainer`, `outline`, `error`).
     * **Dark Mode Tonal Elevation Rule:** In dark mode, express elevation primarily through **tonal surface lightness steps** (`surface` -> `surfaceContainerLow` -> `surfaceContainerHigh`) rather than heavy drop shadows.
   * `## Typography & Dynamic Type`
     * Roles (`Display`, `Headline`, `Title`, `Body`, `Label`) mapped to uploaded `font_family` names.
     * Sizes and line-heights in `sp` (Android) / `pt` (iOS), font weights, and letter-spacing.
     * **Dynamic Type / Font Scaling:** Specify that text must scale gracefully with OS accessibility font sizes without clipping or overlapping controls.
   * `## Spacing, Shape & Elevation`
     * **Strict Unit Rule:** `1px = 1pt (iOS) / 1dp (Android)` on a `4dp`/`8dp` spatial grid.
     * Corner radii scale (`xs`, `sm`, `md`, `lg`, `full`) in `dp`/`pt`, hairline border widths (`1dp`/`0.5pt`), and elevation levels (`Level 0` flat to `Level 3` floating).
   * `## Mobile Ergonomics & Safe Areas`
     * **Minimum Touch Targets:** Mandatory `48dp × 48dp` (Android) / `44pt × 44pt` (iOS) hit areas for all interactive elements, even when the visible icon is smaller (`20–24dp`).
     * **Safe Areas & Edge-to-Edge:** Respect top status bar / notch / Dynamic Island and bottom home indicator / gesture bar insets; keep primary actions within the lower thumb zone.
     * **Keyboard Avoidance:** Forms and inputs must scroll/shift cleanly above the soft keyboard.
   * `## Component Stylings & Touch States`
     * Specs for Buttons (`Primary`, `Secondary`, `Inverted`, `Outlined`), Search/Text Inputs, Cards, FAB / Extended FAB, Bottom Navigation / Tab Bar, and Modal Bottom Sheets.
     * **No Hover States:** Explicitly replace web `:hover` with **Pressed / Ripple / Scale Feedback / Haptic Feedback / Focused / Disabled** states.
   * `## Navigation & Gesture Principles`
     * Primary navigation structure (bottom tab bar, floating pill nav, or top app bar), modal bottom sheets for secondary actions, swipe-back / pull-to-refresh conventions.
   * `## Do / Don't`
     * Concrete mobile guardrails for coding agents (e.g., *Do enforce 48dp touch targets; Don't rely on hover states or tiny desktop-sized click targets; Don't hardcode status bar heights*).
3. **Derive-From-Bento Rule (`status === "derive_platform"`):**
   * Do not ask for or re-analyze images. Read `preview_tokens` and `fonts` directly.
   * Convert CSS `px` radii, borders, and spacing **1:1 to `dp`/`pt`**, preserve exact hexes and `font_family` names, translate `states.hover_opacity` / `pressed_transform` into mobile **Pressed / Ripple / Haptic** states, and apply all Mobile Ergonomics (`44pt`/`48dp` touch targets, safe areas, Dynamic Type, tonal dark-mode elevation).
   * Call `save_design_version` with `derive_for_version_id` and `design_md_mobile` only (do not modify `preview_tokens`).

---

## 7. Phase-by-Phase Execution & Verification Gates

Execute strictly in order. Do not advance until each gate passes.

### Phase 1: Shared Types, Schemas & SQLite V2 Migration

1. Update `packages/shared` (`TargetPlatformsSchema`, `Board.target_platforms`, `DesignVersion` with `canvas_hash`, `design_md_web`, `design_md_mobile`).
2. Add V2 migration in `packages/db/src/migrate.ts` and update `boards.repo.ts` and `versions.repo.ts` (including `attachDerivedPlatform(versionId, { design_md_web?, design_md_mobile? })`).
3. **Verification Gate:** Run a migration test against a copy of an existing V1 `app.db`. Verify `PRAGMA user_version === 2`, existing boards default to `target_platforms = 'web'`, and existing `design_md` rows are preserved in `design_md_web` with zero data loss.

### Phase 2: Core 3-State Detection (`packages/core`)

1. Implement `computeCanvasHash()` and `evaluateSynthesisState(board, latestVersion, currentCanvasHash, force)` returning `unchanged` | `derive_platform` | `needs_synthesis`.
2. **Verification Gate:** Unit-test all 4 transitions:
   * `Both` (v1 has web+mobile) -> switch to `Web` (no edits) => `unchanged`.
   * `Both` (v1 has web+mobile) -> switch to `Web` + edit note => `needs_synthesis` with `target_platforms: ['web']`.
   * `Web` (v2 has web only) -> switch to `Both` (no edits) => `derive_platform` with `missing_platforms: ['mobile']`.
   * `Web` (v2 has web only) -> move card `canvas_x`/`canvas_y` => `unchanged`.

### Phase 3: HTTP API Updates (`apps/api`)

1. Wire `target_platforms` into `POST /api/boards` and `PATCH /api/boards/:id`, and expose `design_md_web` / `design_md_mobile` on `GET /api/boards/:id`.
2. **Verification Gate:** `pnpm --filter @moodmd/api typecheck` and `curl` / `fetch` check updating `target_platforms` across `web`, `mobile`, `both`.

### Phase 4: MCP Server Updates (`apps/mcp`)

1. Remove hardcoded rubric from `get_moodboard_for_synthesis`; wire 3-state logic (ensuring **zero images** are returned in `derive_platform`).
2. Update `save_design_version` (normal + `derive_for_version_id` mode), `get_design_md`, `sync_design_md_to_project`, and MCP resources.
3. **Verification Gate:** Run `pnpm mcp:build` and pipe JSON-RPC tests to `apps/mcp/dist/index.js`:
   * Confirm zero `console.log` calls and clean `stdout`.
   * Confirm `derive_platform` returns zero `image` blocks and includes `preview_tokens`.
   * Confirm `save_design_version` with `derive_for_version_id` adds `design_md_mobile` without modifying `preview_tokens_json`.
   * Confirm `get_design_md` errors clearly when both exist and `platform` is omitted, and succeeds when `platform` is passed.

### Phase 5: Web UI Updates (`apps/web`)

1. Add the `Web | App | Both` selector, conditional `Web | App` toggle in `DesignMdViewer`, and platform-aware Download button (preserving all user layout tweaks, crop, and toasts).
2. **Verification Gate:** Run `pnpm --filter @moodmd/web build` and `pnpm -r typecheck` with zero errors.

### Phase 6: Create Reference Rubrics

1. Create `references/web-rubric.md` and `references/mobile-rubric.md` with the complete specifications from Section 6.
2. **Verification Gate:** Confirm both files exist, are self-contained, and clearly document both full synthesis (`needs_synthesis`) and zero-image Bento derivation (`derive_platform`).

### Phase 7: End-to-End Integration Verification (NO `.exe` Rebuild)

1. Start the local server (`pnpm dev` or `node apps/api/dist/server.js`) and verify in the browser:
   * Create a board set to `Both`, run MCP synthesis for `v1` -> confirm `Web | App` toggle appears and both tabs render and download cleanly.
   * Switch board to `Web` -> confirm toggle hides, `Web` displays, and MCP `get_moodboard_for_synthesis` returns `unchanged`.
   * Edit a note -> run MCP synthesis for `v2` -> confirm `v2` only has `design_md_web` (`design_md_mobile` is `null`).
   * Switch board back to `Both` without editing -> confirm MCP returns `derive_platform` with zero images -> save derived `design_md_mobile` onto `v2` -> confirm browser auto-refreshes via SSE and `v2`'s `App` tab populates live while the Bento preview remains unchanged.
2. **STOP before packaging:** Report all verification results and wait for user approval before rebuilding the Electron `.exe`.