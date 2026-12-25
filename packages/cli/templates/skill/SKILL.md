---
name: moodmd
description: Synthesize visual moodboards into dual-theme (Light & Dark) Web and Mobile App DESIGN.md files and live Bento preview tokens using the MoodMD MCP server. Use whenever the user mentions MoodMD, a moodboard name or slug, asks to create or update a design preview or version, asks to derive web/mobile DESIGN.md, asks to read or sync DESIGN.md from a board, or references designmd:// resources.
---

# MoodMD MCP Workflow

Always persist moodboard design previews to MoodMD SQLite via the `moodmd` MCP server so the desktop app updates live via SSE. **Never** generate standalone `.html` preview files in the workspace.

## Mandatory Execution Order

1. **Resolve slug:** If the board slug is not given, call `list_boards()` first.
2. **Fetch synthesis state:** Call `get_moodboard_for_synthesis({ slug })` and branch strictly on `status`:
   - **`"unchanged"`**: Stop and tell the user nothing semantic changed since `latest_version`. Do not pass `force: true` unless asked to regenerate.
   - **`"derive_theme"`**: Do **not** request or re-analyze images. Read the rubric(s) for `target_platforms`, copy `existing_preview_tokens` verbatim into `modes[existing_theme]`, set `default_theme = existing_theme`, synthesize calibrated `modes[missing_theme]`, update `DESIGN.md` for all `target_platforms` to dual `Light Value | Dark Value` tables (and derive any `missing_platforms`), then call `save_design_version({ slug, upgrade_version_id, design_md_web?, design_md_mobile?, preview_tokens })`.
   - **`"derive_platform"`**: Do **not** request or re-analyze images. Read only the rubric for `missing_platforms`, derive the missing dual-theme Markdown directly from `preview_tokens` (`modes.light` + `modes.dark`) + `fonts`, and call `save_design_version({ slug, derive_for_version_id, design_md_web? / design_md_mobile? })`. Never modify `preview_tokens`.
   - **`"needs_synthesis"`**: Read only the rubric(s) for `target_platforms`, inspect every sticky note, image note, font card, attached image (if an image is offloaded to a file path, read that file directly), and `parent_version.feedback_note`, then call `save_design_version(...)` with **both** `modes.light` and `modes.dark`.
3. **Read/Sync (when requested):**
   - `get_design_md({ slug, version?, platform? })`
   - `sync_design_md_to_project({ slug, target_dir, version?, platform? })`
   - If both `web` and `mobile` exist on that version, `platform` (`"web"` or `"mobile"`) is required.

## Progressive Rubric Loading

Load **only** the rubric(s) needed for `target_platforms` or `missing_platforms` (or fetch MCP resources `designmd://rubric/web` / `designmd://rubric/mobile` if local files are unavailable):
- `"web"` -> read `./references/web-rubric.md`
- `"mobile"` -> read `./references/mobile-rubric.md`
- `"both"` -> read both `./references/web-rubric.md` and `./references/mobile-rubric.md`

## `save_design_version` Rules

- **Normal mode (`needs_synthesis`):** `{ slug, canvas_hash, target_platforms, design_md_web?, design_md_mobile?, preview_tokens, parent_version_id?, synthesis_summary }`
  - Always pass the exact `canvas_hash` returned by `get_moodboard_for_synthesis`.
  - Pass `parent_version_id: parent_version.id` on follow-up versions and preserve working visual DNA.
  - Missing 8-step tonal ramps (`primary_ramp`, `secondary_ramp`, `tertiary_ramp`, `neutral_ramp`) are auto-computed server-side for **both** `modes.light` and `modes.dark`.
- **Legacy upgrade mode (`derive_theme`):** `{ slug, upgrade_version_id, design_md_web?, design_md_mobile?, preview_tokens }`.
- **Derive mode (`derive_platform`):** `{ slug, derive_for_version_id, design_md_web?, design_md_mobile? }`.

## MCP Resources

- `designmd://boards` (`application/json`)
- `designmd://board/{slug}/design-md` (`text/markdown`)
- `designmd://board/{slug}/design-md/web` (`text/markdown`)
- `designmd://board/{slug}/design-md/mobile` (`text/markdown`)
- `designmd://board/{slug}/preview-tokens.json` (`application/json`)
- `designmd://rubric/web` (`text/markdown`)
- `designmd://rubric/mobile` (`text/markdown`)

## Strict Dual-Theme `preview_tokens` Schema (`DualPreviewTokensSchema`)

`modes.light` and `modes.dark` are **flat `ModePaletteSchema` objects** — do **not** nest `colors`, `shadows`, `typography`, `radii`, or `states` inside them. Shared structural tokens (`typography`, `radii`, `borders`, `states.pressed_transform`) sit at the root.

All hex fields (`primary`, `secondary`, `tertiary`, `neutral`, `frame_bg`, `tile_bg`, `text_primary`, `text_muted`, `on_primary`, `on_secondary`, `on_tertiary`, `inverted_bg`, `on_inverted`, `destructive`, `on_destructive`) must be 6-digit `#RRGGBB`. When `fonts` is non-empty, bind exact `font_family` strings to `typography`.

```json
{
  "theme_name": "Twilight Horizon",
  "default_theme": "dark",
  "modes": {
    "light": {
      "primary": "#D95D28",
      "secondary": "#1A7E8A",
      "tertiary": "#D8942A",
      "neutral": "#E5E7EB",
      "frame_bg": "#F4F3EF",
      "tile_bg": "#FFFFFF",
      "input_bg": "#F9F9F7",
      "nav_bg": "#FFFFFF",
      "text_primary": "#16181D",
      "text_muted": "#5E6472",
      "on_primary": "#FFFFFF",
      "on_secondary": "#FFFFFF",
      "on_tertiary": "#17120A",
      "inverted_bg": "#16181D",
      "on_inverted": "#FFFFFF",
      "destructive": "#C93B2B",
      "on_destructive": "#FFFFFF",
      "tile_border": "#DCDCE0",
      "input_border": "#CFCFD6",
      "outlined_button_border": "#5E6472",
      "tile_shadow": "0 4px 16px rgba(22, 24, 29, 0.08)",
      "button_shadow": "0 1px 4px rgba(22, 24, 29, 0.12)",
      "fab_shadow": "0 6px 18px rgba(217, 93, 40, 0.25)",
      "nav_shadow": "0 6px 20px rgba(22, 24, 29, 0.10)",
      "focus_ring": "0 0 0 2px #D95D28",
      "hover_opacity": 0.92
    },
    "dark": {
      "primary": "#F4743B",
      "secondary": "#38A3B0",
      "tertiary": "#F2B454",
      "neutral": "#282D38",
      "frame_bg": "#0E1217",
      "tile_bg": "#161C23",
      "input_bg": "#1D242D",
      "nav_bg": "#1B222B",
      "text_primary": "#F2EFE9",
      "text_muted": "#98A2B0",
      "on_primary": "#120D0A",
      "on_secondary": "#0B1416",
      "on_tertiary": "#17120A",
      "inverted_bg": "#F2EFE9",
      "on_inverted": "#12161B",
      "destructive": "#E05B4B",
      "on_destructive": "#120D0A",
      "tile_border": "rgba(242, 239, 233, 0.14)",
      "input_border": "rgba(242, 239, 233, 0.20)",
      "outlined_button_border": "rgba(242, 239, 233, 0.28)",
      "tile_shadow": "0 10px 30px rgba(4, 7, 12, 0.48)",
      "button_shadow": "0 2px 8px rgba(4, 7, 12, 0.32)",
      "fab_shadow": "0 8px 24px rgba(244, 116, 59, 0.25)",
      "nav_shadow": "0 10px 28px rgba(4, 7, 12, 0.52)",
      "focus_ring": "0 0 0 2px #F4743B",
      "hover_opacity": 0.92
    }
  },
  "typography": {
    "headline": { "family": "Inter, ui-sans-serif, system-ui, sans-serif", "weight": 700, "letter_spacing": "-0.025em", "transform": "none" },
    "body": { "family": "Inter, ui-sans-serif, system-ui, sans-serif", "weight": 400, "letter_spacing": "0em", "transform": "none" },
    "label": { "family": "Inter, ui-sans-serif, system-ui, sans-serif", "weight": 600, "letter_spacing": "0.01em", "transform": "none" }
  },
  "radii": {
    "frame": "16px",
    "tile": "14px",
    "button": "10px",
    "input": "10px",
    "fab": "14px",
    "nav_bar": "14px",
    "icon_button": "12px"
  },
  "borders": {
    "tile_width": "1px",
    "input_width": "1px",
    "outlined_button_width": "1px"
  },
  "states": {
    "pressed_transform": "scale(0.97)"
  }
}
```
