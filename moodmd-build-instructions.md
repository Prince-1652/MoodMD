# instructions.md — Complete Build Specification for MoodMD v2

*(Offline Mood-Board-to-DESIGN.md Studio, Live Stitch Bento Preview & MCP Server)*

---

## 1. Project Overview & Goal

**Project Name:** MoodMD (`moodboard-designmd`)\
**Goal:** Build a 100% offline, local-only, single-user web application and Model Context Protocol (MCP) server that lets a designer collect visual inspiration on a minimal canvas (images, sticky text notes, and local font files) with zero manual tagging, and lets **Antigravity** (via MCP) synthesize that mood board into:

1. A professional, Stitch-aligned **`DESIGN.md`** file.
2. A **live, interactive, fixed-layout Stitch Bento Component Preview** styled dynamically from strict `preview_tokens` JSON.
3. Versioned iterations (`v1 -> v2 -> v3`) driven by canvas updates or per-version feedback notes, with automatic **"nothing changed"** detection and 1-click **Write to Project**.

### Non-Negotiable Constraints

* **Zero Internet / Zero Cloud:** No external HTTP calls, no CDN fonts/icons, no telemetry, no remote LLMs, and no authentication. All UI icons (`lucide-react`), CSS (`tailwindcss`), and image processing (`sharp`) are bundled locally.
* **Localhost-Only Binding:**
  * HTTP API (`apps/api`): strictly `127.0.0.1:4100` (configurable via `DESIGNMD_API_PORT`).
  * Web UI (`apps/web`): strictly `127.0.0.1:5173` (Vite dev server proxying `/api` to `127.0.0.1:4100`).
* **Single Source of Truth:** Both `apps/api` and `apps/mcp` import `@moodmd/db` and `@moodmd/core` directly. The MCP server operates standalone over `stdio` even when `apps/api` and `apps/web` are stopped.
* **Zero Manual Tagging on Canvas:** The canvas has **only 3 item types**: Image Cards (with optional 1-line note), Sticky Text Notes, and Local Font Cards (`.ttf`, `.otf`, `.woff2`, `.woff` with optional note). No token forms, no category dropdowns, no manual color pickers.
* **Consistent Bento Component Structure:** Every generated version (`v1`, `v2`, `v3`) renders the **exact same 4-column Stitch Bento components** (4 color cards, 3 typography cards, 2×2 buttons, 3 progress bars, 2 FABs, search bar, 3-icon nav bar, 4 circular icon buttons). Components never swap or disappear between versions—only their **styling** (radii from `0px` sharp to `9999px` pill, borders, shadows, colors, fonts, weights, states) changes via CSS custom properties.

---

## 2. Tech Stack & Toolchain Decisions

* **Monorepo & Package Manager:** `pnpm` workspaces (`apps/*`, `packages/*`), Node.js v20+ / v24+ LTS, TypeScript (`strict: true`, ESM `NodeNext`).
* **Native Addon Approval (`pnpm-workspace.yaml`):** Include `allowBuilds` for `better-sqlite3`, `sharp`, and `esbuild` so native packages install without interactive prompts.
* **Database:** `better-sqlite3@^13.2.0` (Node 24 prebuilt binary support) in WAL mode (`packages/db`).
* **Validation & Shared Types:** `zod` (`packages/shared`).
* **Image Processing & Archiving:** `sharp` (WebP normalization, EXIF auto-rotate, on-the-fly `1024px` downscaling for MCP vision payloads) and `archiver` + `extract-zip` (WAL-safe backup & restore) (`packages/core`).
* **Local HTTP API:** `fastify`, `@fastify/cors` (localhost only), `@fastify/multipart` (`apps/api`).
* **MCP Server:** `@modelcontextprotocol/sdk` using `StdioServerTransport` (`apps/mcp`).
* **Web Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4 (bundled locally), `lucide-react`, `zustand`, zero-dependency hash routing (`#/` and `#/board/:id`) (`apps/web`).
* **ID Generation:** `ulid`.
* **Windows-Safe Dev Launcher:** Do NOT use `pnpm --parallel` (it stalls Vite on Windows). Use a small Node `child_process.spawn` launcher in root `package.json` (`"dev": "node scripts/dev.mjs"`) passing `stdio: ['ignore', 'inherit', 'inherit']` to spawn `@moodmd/api` and `@moodmd/web` concurrently.

---

## 3. Environment Variables & Path Resolution

* `DESIGNMD_DATA_DIR`: Absolute path to runtime data directory. **Default:** resolve relative to `packages/db/dist/client.js` (`<repo-root>/data`), **NOT** `process.cwd()`, so `apps/mcp` always hits the exact same `app.db` regardless of which workspace folder Antigravity spawns it from.
* `DESIGNMD_ALLOWED_PROJECTS_DIR`: Allowed root directory for writing `DESIGN.md` (`POST /api/boards/:id/write-file` and MCP `sync_design_md_to_project`). If unset or blank, default strictly to `<DESIGNMD_DATA_DIR>/exports/`.
* `DESIGNMD_API_PORT`: Default `4100`.

---

## 4. Mandatory Engineering Guardrails (All Edge Cases Handled)

Every rule below is mandatory across all phases:

 1. **SQLite Concurrency & Schema Versioning (`packages/db`)**

    * Immediately after opening `app.db`, execute:

      ```sql
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      ```
    * Track schema versions with `PRAGMA user_version` inside `db.transaction()`.

 2. **Strict `stderr`-Only Logging (`packages/shared`, `packages/db`, `packages/core`, `apps/mcp`)**

    * MCP over `stdio` reserves `stdout` exclusively for JSON-RPC frames.
    * **NEVER** call `console.log()` in any shared package or `apps/mcp`. Use `logger` from `@moodmd/shared` writing strictly to `process.stderr`.

 3. **Exact Node Binary Path for MCP (`mcp-config.example.json`)**

    * `better-sqlite3` and `sharp` compile native binaries tied to the active Node ABI.
    * Never use bare `"node"` or an `nvm` symlink (like `C:\nvm4w\nodejs\node.exe`) in `mcp-config.example.json`. Point directly to the exact versioned binary (e.g., `C:\nvm4w\v24.22.2\node.exe` or `~/.nvm/versions/node/v24.x.x/bin/node`).

 4. **Cross-Process Live Auto-Refresh (`PRAGMA data_version` -> SSE)**

    * Because `apps/mcp` writes directly to SQLite in a separate process, an in-memory event emitter inside `apps/api` will not see MCP writes.
    * In `apps/api`, poll `PRAGMA data_version` every `1000ms` (instant in-memory header check that increments whenever another process commits to `app.db`).
    * Whenever `data_version` increments, broadcast an SSE event (`event: db_changed`) on `GET /api/events` to all connected browser tabs so the web UI automatically re-fetches and displays newly created versions (`v1`, `v2`, etc.) without a manual page refresh.

 5. **Semantic `input_hash` (Ignore Canvas Layout Nudges)**

    * Compute a deterministic SHA-256 `input_hash` strictly from **semantic content**:
      * Sorted list of board `assets`: `{ id, file_hash, filename, notes }`
      * Sorted list of board `notes`: `{ id, content }`
      * Sorted list of board `fonts`: `{ id, file_hash, font_family, filename, notes }`
      * The target parent version's `feedback_note` (if any) and `parent_version_id`
    * **Exclude** `canvas_x`, `canvas_y`, `canvas_w`, `canvas_h`, and `z_index`. Moving or resizing a card on the canvas must NOT change `input_hash`.
    * When `get_moodboard_for_synthesis` is called and `current_input_hash === latest_version.input_hash` (and `force !== true`), return `status: "unchanged"` with the latest version info so Antigravity tells the user nothing changed instead of generating a duplicate version.

 6. **MCP Vision Payload Size Limits**

    * Full-res screenshots can exceed MCP `stdio` message limits or bloat context.
    * In `get_moodboard_for_synthesis`, use `sharp` to downscale each board image on-the-fly to max `1024px` on the longest edge (WebP/JPEG \~75% quality) before base64-encoding as MCP `image` content blocks, while keeping the full-resolution WebP on disk for the web canvas.

 7. **Strict Local Font Binding**

    * When a user drops `.ttf`, `.otf`, `.woff2`, or `.woff` onto the canvas:
      * Save to `data/fonts/<board_id>/<font_id>.<ext>` with SHA-256 `file_hash`.
      * Derive a clean, deterministic `font_family` name from the filename (e.g., `CabinetGrotesk-Bold.woff2` -> `CabinetGrotesk-Bold`, sanitized to `[A-Za-z0-9-_ ]`).
      * Serve at `GET /api/fonts/:fontId/file` with `Cache-Control: public, max-age=31536000, immutable`.
      * Pass exact `font_family` names to Antigravity in `get_moodboard_for_synthesis`.
      * In the web UI, dynamically inject `@font-face` rules for all board fonts so both Canvas Font Cards and the Bento Preview render the exact local font files.

 8. **Auto-Computed 8-Step Tonal Ramps & Strict `preview_tokens` Validation**

    * Antigravity outputs the 4 core hexes (`primary`, `secondary`, `tertiary`, `neutral`) plus semantic surface/text/border/radius/shadow/typography/state tokens.
    * `packages/core/src/tonal.ts` deterministically generates an 8-step dark-to-light tonal ramp (`string[8]`) for each of the 4 core colors (unless Antigravity explicitly supplies valid 8-step arrays).
    * `save_design_version` validates `preview_tokens` with `PreviewTokensSchema` (Zod) and returns clear field-level validation errors if malformed.

 9. **Active Version Selection (Rollback Safety)**

    * `boards.active_version_id` tracks the user's currently selected/approved version (defaults to the newest version whenever `save_design_version` runs, changeable in the UI).
    * **Write to Project** (`POST /api/boards/:id/write-file`) and MCP `sync_design_md_to_project` always export the `active_version_id` (or an explicitly requested version).
    * Leaving feedback on `v1` while `v1` is active tells Antigravity to iterate from `v1` to create the next version (`v3`).

10. **Filesystem Write Guardrails (`packages/core/src/writer.ts`)**

    * Filename must be strictly `DESIGN.md` or end in `.design.md` with a non-empty prefix.
    * Target parent directory must exist; resolve `fs.realpathSync()` on both `DESIGNMD_ALLOWED_PROJECTS_DIR` and target parent directory.
    * Verify containment via case/drive-aware `isPathInsideDir(allowedReal, parentReal)`.
    * Write atomically to `.<filename>.tmp.<pid>.<ts>` inside `parentReal`, then `fs.renameSync`.

11. **Orphaned File Cleanup, Clipboard Paste Isolation & Unmount Flush**

    * On `apps/api` startup, sweep both `data/assets/` and `data/fonts/` for any file not referenced in SQLite, then remove empty subdirectories.
    * Support both `multipart/form-data` AND raw `image/*` binary uploads on `POST /api/boards/:id/assets`.
    * Global `Ctrl+V` listener in `MoodCanvas.tsx` must ignore paste events when focus is inside `<input>` or `<textarea>` unless an `image/*` file is explicitly in `clipboardData.items`.
    * Flush all debounced drag/resize/note `PATCH` timers on component unmount so switching tabs or navigating away never drops the last edit.

12. **WAL-Safe Backup & Safe Restore**

    * `POST /api/backup` AND `GET /api/backup` (plus `pnpm backup`) use `better-sqlite3`'s `await db.backup(tempPath)` to snapshot `app.db`, then zip `app.db` + `data/assets/` + `data/fonts/`.
    * Register a no-op parser for `application/x-www-form-urlencoded` so PowerShell `Invoke-WebRequest -Method Post` never fails with `415 Unsupported Media Type`.
    * Provide `pnpm restore <path-to-zip>` script that verifies `app.db` is not locked, removes stale `app.db`, `app.db-wal`, and `app.db-shm`, and extracts `app.db`, `assets/`, and `fonts/` cleanly.

---

## 5. Monorepo Folder Structure

```text
moodboard-designmd/
├── package.json                  # Scripts: dev, build, typecheck, mcp:build, backup, restore
├── pnpm-workspace.yaml           # apps/*, packages/*, allowBuilds (better-sqlite3, sharp, esbuild)
├── tsconfig.base.json            # Strict ESM NodeNext TypeScript config
├── .gitignore                    # /data, node_modules, dist, *.tsbuildinfo, .env
├── mcp-config.example.json       # Absolute versioned node path + absolute apps/mcp/dist/index.js
├── scripts/
│   ├── dev.mjs                   # Windows-safe concurrent API + Web launcher
│   ├── backup.mjs                # Offline CLI WAL-safe backup
│   └── restore.mjs               # Offline CLI WAL-safe restore (cleans -wal/-shm)
│
├── data/                         # Local runtime storage (gitignored)
│   ├── app.db                    # SQLite database (+ -wal, -shm)
│   ├── assets/<board_id>/<id>.webp
│   ├── fonts/<board_id>/<id>.<ext>
│   └── exports/                  # Default fallback write directory
│
├── packages/
│   ├── shared/                   # @moodmd/shared
│   │   └── src/
│   │       ├── types.ts          # Board, Asset, Note, FontAsset, DesignVersion, PreviewTokens
│   │       ├── schemas.ts        # Zod schemas (including PreviewTokensSchema)
│   │       ├── logger.ts         # stderr-only logger
│   │       └── index.ts
│   │
│   ├── db/                       # @moodmd/db
│   │   └── src/
│   │       ├── client.ts         # CWD-independent DB opener (WAL, FK, busy_timeout, data_version)
│   │       ├── migrate.ts        # PRAGMA user_version migration runner
│   │       ├── schema.sql        # V1 DDL
│   │       ├── backup.ts         # WAL-safe db.backup() helper
│   │       ├── repositories/
│   │       │   ├── boards.repo.ts
│   │       │   ├── assets.repo.ts
│   │       │   ├── notes.repo.ts
│   │       │   ├── fonts.repo.ts
│   │       │   └── versions.repo.ts
│   │       └── index.ts
│   │
│   └── core/                     # @moodmd/core
│       └── src/
│           ├── paths.ts          # Data/assets/fonts/exports/allowed-dir resolution
│           ├── storage.ts        # Image WebP + Font disk I/O, SHA-256 hashing, orphan sweep
│           ├── hash.ts           # Semantic board input_hash (SHA-256)
│           ├── tonal.ts          # Deterministic 8-step dark-to-light tonal ramp generator
│           ├── rubric.ts         # Senior UI Designer MCP synthesis protocol & DESIGN.md format guide
│           ├── vision.ts         # On-the-fly sharp 1024px downscaler for MCP image blocks
│           ├── writer.ts         # Guarded atomic DESIGN.md writer
│           ├── archive.ts        # WAL-safe zip creator (app.db + assets/ + fonts/)
│           └── index.ts
│
└── apps/
    ├── api/                      # @moodmd/api (Fastify on 127.0.0.1:4100)
    │   └── src/
    │       ├── server.ts         # Bootstrap, CORS, multipart, raw image/*, orphan sweep, data_version poller
    │       ├── events.ts         # SSE client registry & PRAGMA data_version watcher
    │       └── routes/
    │           ├── boards.ts
    │           ├── assets.ts
    │           ├── notes.ts
    │           ├── fonts.ts
    │           ├── versions.ts
    │           └── backup.ts
    │
    ├── mcp/                      # @moodmd/mcp (StdioServerTransport)
    │   └── src/
    │       ├── index.ts          # Entrypoint (zero console.log)
    │       ├── resources.ts      # designmd:// URI handlers
    │       └── tools.ts          # Synthesis, save_design_version, sync_design_md_to_project, etc.
    │
    └── web/                      # @moodmd/web (React 19 + Vite + Tailwind v4 on 127.0.0.1:5173)
        └── src/
            ├── main.tsx
            ├── App.tsx           # Hash router + global SSE listener
            ├── api/client.ts     # Typed fetch wrappers
            ├── store/workspaceStore.ts
            ├── hooks/useBoardFonts.ts  # Dynamic @font-face injector for uploaded fonts
            ├── components/
            │   ├── canvas/
            │   │   ├── MoodCanvas.tsx      # Pan/zoom, dropzone (images & fonts), Ctrl+V, Add Note/Image/Font
            │   │   ├── AssetCard.tsx       # Image + optional note + drag/resize/z-index
            │   │   ├── NoteCard.tsx        # Freeform sticky text note + drag/resize/z-index
            │   │   └── FontCard.tsx        # Live @font-face specimen (Aa Bb Cc) + optional note
            │   └── preview/
            │       ├── BentoPreview.tsx    # Fixed 4-column Stitch Bento driven by CSS vars
            │       ├── VersionBar.tsx      # v1/v2/v3 selector, Active toggle, Feedback note box
            │       ├── DesignMdViewer.tsx  # Rendered / Raw DESIGN.md toggle + Copy
            │       └── WriteModal.tsx      # Write DESIGN.md to local project path
            └── pages/
                ├── BoardsPage.tsx
                └── WorkspacePage.tsx
```

---

## 6. SQLite Database Schema (`packages/db/src/schema.sql`)

```sql
CREATE TABLE boards (
  id                TEXT PRIMARY KEY,
  slug              TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  active_version_id TEXT,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);

CREATE TABLE assets (
  id          TEXT PRIMARY KEY,
  board_id    TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  filename    TEXT NOT NULL,
  rel_path    TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  file_hash   TEXT NOT NULL,
  width       INTEGER NOT NULL,
  height      INTEGER NOT NULL,
  canvas_x    REAL NOT NULL DEFAULT 0,
  canvas_y    REAL NOT NULL DEFAULT 0,
  canvas_w    REAL NOT NULL DEFAULT 320,
  canvas_h    REAL NOT NULL DEFAULT 240,
  z_index     INTEGER NOT NULL DEFAULT 0,
  notes       TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL
);

CREATE TABLE notes (
  id          TEXT PRIMARY KEY,
  board_id    TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  content     TEXT NOT NULL DEFAULT '',
  canvas_x    REAL NOT NULL DEFAULT 0,
  canvas_y    REAL NOT NULL DEFAULT 0,
  canvas_w    REAL NOT NULL DEFAULT 260,
  canvas_h    REAL NOT NULL DEFAULT 160,
  z_index     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE fonts (
  id          TEXT PRIMARY KEY,
  board_id    TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  filename    TEXT NOT NULL,
  font_family TEXT NOT NULL,
  rel_path    TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  file_hash   TEXT NOT NULL,
  canvas_x    REAL NOT NULL DEFAULT 0,
  canvas_y    REAL NOT NULL DEFAULT 0,
  canvas_w    REAL NOT NULL DEFAULT 300,
  canvas_h    REAL NOT NULL DEFAULT 180,
  z_index     INTEGER NOT NULL DEFAULT 0,
  notes       TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL
);

CREATE TABLE versions (
  id                  TEXT PRIMARY KEY,
  board_id            TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  version             INTEGER NOT NULL,
  parent_version_id   TEXT REFERENCES versions(id) ON DELETE SET NULL,
  input_hash          TEXT NOT NULL,
  design_md           TEXT NOT NULL,
  preview_tokens_json TEXT NOT NULL,
  synthesis_summary   TEXT NOT NULL DEFAULT '',
  feedback_note       TEXT NOT NULL DEFAULT '',
  created_at          INTEGER NOT NULL,
  UNIQUE(board_id, version)
);

CREATE INDEX idx_assets_board   ON assets(board_id);
CREATE INDEX idx_notes_board    ON notes(board_id);
CREATE INDEX idx_fonts_board    ON fonts(board_id);
CREATE INDEX idx_versions_board ON versions(board_id, version DESC);
```

---

## 7. `preview_tokens` Contract & Fixed Stitch Bento Anatomy

### Strict `PreviewTokensSchema` (`packages/shared/src/schemas.ts`)

Antigravity passes this JSON object to `save_design_version`:

```ts
{
  theme_name: string,           // e.g. "Earthbound Nomad"
  mode: "light" | "dark",
  colors: {
    primary: "#RRGGBB",
    secondary: "#RRGGBB",
    tertiary: "#RRGGBB",
    neutral: "#RRGGBB",
    // Optional 8-step ramps; auto-generated by packages/core/src/tonal.ts if omitted
    primary_ramp?: string[],
    secondary_ramp?: string[],
    tertiary_ramp?: string[],
    neutral_ramp?: string[],
    // Semantic surfaces & contrast pairs
    frame_bg: "#RRGGBB",        // Outer bento board background
    tile_bg: "#RRGGBB",         // Individual bento card fill
    tile_border: string,        // CSS color or "transparent"
    input_bg: string,
    input_border: string,
    nav_bg: string,
    text_primary: "#RRGGBB",
    text_muted: "#RRGGBB",
    on_primary: "#RRGGBB",
    on_secondary: "#RRGGBB",
    on_tertiary: "#RRGGBB",
    on_inverted: "#RRGGBB",
    inverted_bg: "#RRGGBB",
    destructive: "#RRGGBB",
    on_destructive: "#RRGGBB"
  },
  typography: {
    headline: { family: string, weight: number, letter_spacing: string, transform?: "none" | "uppercase" },
    body:     { family: string, weight: number, letter_spacing: string, transform?: "none" | "uppercase" },
    label:    { family: string, weight: number, letter_spacing: string, transform?: "none" | "uppercase" }
  },
  radii: {
    frame: string,              // e.g. "16px" or "0px"
    tile: string,               // e.g. "16px" or "0px"
    button: string,             // e.g. "9999px" (pill) or "6px" or "0px"
    input: string,
    fab: string,
    nav_bar: string,
    icon_button: string
  },
  borders: {
    tile_width: string,         // e.g. "0px", "1px", "2px"
    input_width: string,
    outlined_button_width: string
  },
  shadows: {
    tile: string,               // e.g. "none" or "0 2px 8px rgba(0,0,0,0.06)" or "3px 3px 0 #000"
    button: string,
    fab: string,
    nav: string
  },
  states: {
    hover_opacity: number,      // e.g. 0.9
    pressed_transform: string,  // e.g. "scale(0.97)" or "translate(2px, 2px)"
    focus_ring: string          // e.g. "0 0 0 2px #4D61FC"
  },
  extra_css?: string            // Optional sanitized CSS scoped inside .bento-root
}
```

### Fixed 4-Column Bento Component Structure (`BentoPreview.tsx`)

Every version renders these exact 4 columns inside `.bento-root`:

* **Column 1 (Color System):** 4 stacked cards (`Primary`, `Secondary`, `Tertiary`, `Neutral`), each showing role label, `#HEX` (click to copy), main swatch, and 8-step dark-to-light tonal strip at the bottom (click any step to copy hex).
* **Column 2 (Typography):** 3 stacked cards (`Headline`, `Body`, `Label`), showing role label, active font family name, and large `Aa` specimen styled with that role's `family`, `weight`, `letter_spacing`, and `transform`.
* **Column 3 (Controls & Progress):**
  * Top tile: 2×2 interactive button grid (`Primary`, `Secondary`, `Inverted`, `Outlined`) with real hover/active/focus states.
  * Middle tile: 3 horizontal progress bars in Primary, Secondary, and Tertiary tones.
  * Bottom split tile: Left = compact icon FAB (`Pencil` icon); Right = extended FAB (`Pencil` + `Label`).
* **Column 4 (Inputs, Navigation & Actions):**
  * Top tile: Interactive Search input (`Search` icon + real `<input placeholder="Search" />`).
  * Middle tile: Floating 3-icon navigation bar (`Home`, `Search`, `User`) with clickable active state indicator.
  * Bottom tile: 4 circular/styled icon buttons (Primary, Secondary/Tertiary, Inverted/Dark, Destructive).

---

## 8. Senior UI Designer Synthesis Rubric (`packages/core/src/rubric.ts`)

`get_moodboard_for_synthesis` returns this rubric verbatim to Antigravity alongside the board's images, notes, fonts, and previous version:

1. **Explicit Notes = Hard Constraints:** Any note on an image, font, or sticky note (e.g., *"bottom navbar is good"*, *"use sharp 0px corners"*) is a mandatory requirement in `DESIGN.md` and `preview_tokens`.
2. **UI Screenshots (with or without notes) = Structural DNA:** Extract layout density, border thickness, corner radius system, shadow/elevation style, button hierarchy, and spacing rhythm.
3. **Mood / Nature / Photography Inspo (e.g., forest & trees) = Atmosphere & Palette:** Translate into emotional tone, surface/accent color roles, contrast, and texture—never literal clip-art or nature graphics.
4. **Uploaded Font Files = Typography System:** Map the exact `font_family` strings provided in the board's `fonts` list to `headline`, `body`, and `label` roles (respecting any user notes on those font cards).
5. **Iteration Discipline:** When a previous version (`vN`) and a `feedback_note` or canvas changes exist, preserve what worked in `vN` and apply targeted, coherent adjustments rather than randomly reinventing the entire system.
6. **Required `DESIGN.md` Structure (Stitch-Aligned):**
   * `# DESIGN.md — <Board Name>` + concise **Visual Theme & Atmosphere**
   * `## Color Palette & Roles` (Markdown table with descriptive name, exact `#HEX`, CSS var, and semantic role)
   * `## Typography Rules` (Headline, Body, Label, Mono families, weights, sizes, line-heights, letter-spacing)
   * `## Shape, Borders & Elevation` (Radii scale, border widths, shadow tokens)
   * `## Component Stylings & Interaction States` (Buttons, Inputs, Cards, Navigation, FABs, Hover/Pressed/Focus/Disabled)
   * `## Layout Principles` (Grid, spacing scale, density, responsive behavior)
   * `## Do / Don't` (Concrete guardrails for coding agents)

---

## 9. Local HTTP API & MCP Interface

### HTTP REST API (`http://127.0.0.1:4100/api`)

* `GET /api/events` — Server-Sent Events stream broadcasting `db_changed` whenever `PRAGMA data_version` increments.
* `GET /api/boards`, `POST /api/boards`, `GET /api/boards/:id` (returns `{ board, assets, notes, fonts, versions }`), `PATCH /api/boards/:id` (supports `name`, `slug`, `description`, `active_version_id`), `DELETE /api/boards/:id`.
* `POST /api/boards/:id/assets` (multipart OR raw `image/*`), `GET /api/assets/:assetId/file`, `PATCH /api/assets/:assetId`, `DELETE /api/assets/:assetId`.
* `POST /api/boards/:id/notes`, `PATCH /api/notes/:noteId`, `DELETE /api/notes/:noteId`.
* `POST /api/boards/:id/fonts` (multipart `.ttf/.otf/.woff2/.woff`), `GET /api/fonts/:fontId/file`, `PATCH /api/fonts/:fontId`, `DELETE /api/fonts/:fontId`.
* `PATCH /api/versions/:versionId/feedback` — Save/update `feedback_note` on a specific version.
* `POST /api/boards/:id/write-file` — Write `active_version_id`'s (or specified `versionId`'s) `DESIGN.md` via guarded `writer.ts`.
* `POST /api/backup` & `GET /api/backup` — Stream WAL-safe `.zip` backup (`app.db` + `assets/` + `fonts/`).

### MCP Server (`apps/mcp` over `StdioServerTransport`)

* **Resources:**
  * `designmd://boards` — JSON list of all boards (`id`, `slug`, `name`, `active_version`, `updated_at`).
  * `designmd://board/{slug}/design-md` — Active version's `DESIGN.md` (`text/markdown`).
  * `designmd://board/{slug}/preview-tokens.json` — Active version's `preview_tokens` (`application/json`).
* **Tools:**
  * `list_boards()` — Lists all boards, slugs, item counts, and latest/active version numbers.
  * `get_moodboard_for_synthesis({ slug, force? })` — Computes semantic `input_hash`. If unchanged from latest version and `!force`, returns `{ status: "unchanged", latest_version, message }`. Otherwise returns:
    * Text block containing the **Senior UI Designer Rubric**, board metadata, sticky notes, font list (exact `font_family` + notes), previous active version's `DESIGN.md` + `preview_tokens` + `feedback_note` (if any), and the `current_input_hash`.
    * Native MCP `image` content blocks (downscaled to max `1024px`) paired with each asset's `filename` and `notes`.
  * `save_design_version({ slug, input_hash, design_md, preview_tokens, synthesis_summary?, parent_version_id? })` — Validates `preview_tokens` with Zod, auto-computes missing 8-step tonal ramps, inserts `v(N+1)` into `versions`, updates `boards.active_version_id`, and returns `{ version, id }`.
  * `get_design_md({ slug, version? })` — Returns active (or specified) version's `DESIGN.md`.
  * `sync_design_md_to_project({ slug, target_dir, version? })` — Writes `<target_dir>/DESIGN.md` using `writer.ts` guardrails.

---

## 10. Phase-by-Phase Execution Plan & Verification Gates

Build strictly in order. **Do not advance to the next phase until the current phase compiles cleanly and passes its exact verification gate.**

### Phase 1: Monorepo Bootstrap, Toolchain & `packages/shared`

1. Create `package.json`, `pnpm-workspace.yaml` (with `allowBuilds`), `tsconfig.base.json`, `.gitignore`, and `scripts/dev.mjs`.
2. Build `packages/shared` (`types.ts`, `schemas.ts` including full `PreviewTokensSchema`, `logger.ts` writing strictly to `process.stderr`).
3. **Verification Gate:**
   * **How:** Run `pnpm install` and `pnpm -r typecheck`.
   * **What to verify:** Zero interactive build-script prompts, zero TypeScript errors, and confirm `console.log` does not appear in `packages/shared`.

### Phase 2: Offline SQLite Layer (`packages/db`)

1. Implement `client.ts` (CWD-independent `DESIGNMD_DATA_DIR`, WAL, `foreign_keys`, `busy_timeout = 5000`, `getDataVersion()` helper).
2. Implement `migrate.ts` (`PRAGMA user_version`) + `schema.sql` (5 tables: `boards`, `assets`, `notes`, `fonts`, `versions`) + `backup.ts` (`db.backup()`).
3. Implement all 5 repositories (`boards`, `assets`, `notes`, `fonts`, `versions`).
4. **Verification Gate:**
   * **How:** Run a local verification script against a temp `DESIGNMD_DATA_DIR`.
   * **What to verify:** `PRAGMA journal_mode` === `wal`, `PRAGMA user_version` === `1`, CRUD works for all 5 tables, `getDataVersion()` returns a number, `versions` auto-increments `v1 -> v2`, and deleting a board cascades cleanly.

### Phase 3: Offline Core Engine (`packages/core`)

1. Implement `paths.ts`, `storage.ts` (WebP image save + font file save + SHA-256 `file_hash` + `sweepOrphanedFiles` for both `assets/` and `fonts/`).
2. Implement `hash.ts` (semantic `input_hash` excluding canvas geometry), `tonal.ts` (8-step tonal ramp generator), `vision.ts` (`sharp` `1024px` downscaler), `rubric.ts`, `writer.ts` (strict guardrails + atomic rename), and `archive.ts` + `scripts/backup.mjs` + `scripts/restore.mjs`.
3. **Verification Gate:**
   * **How:** Run a unit verification script in `packages/core`.
   * **What to verify:**
     * Changing `canvas_x`/`canvas_y` does **not** change `input_hash`; changing a note or `feedback_note` **does** change `input_hash`.
     * `tonal.ts` produces 8 valid dark-to-light `#RRGGBB` hexes for any input hex.
     * `vision.ts` downscales a `2400x1600` test image to `<= 1024px`.
     * `writer.ts` rejects `../../etc/passwd` and `notes.txt`, and atomically writes `DESIGN.md` inside `DESIGNMD_ALLOWED_PROJECTS_DIR`.

### Phase 4: Local HTTP API & Cross-Process SSE (`apps/api`)

1. Bootstrap Fastify on `127.0.0.1:4100` with localhost-only CORS, multipart (25 MB), raw `image/*` parser, and no-op `application/x-www-form-urlencoded` parser.
2. Implement `events.ts` (`GET /api/events` SSE + `1000ms` `PRAGMA data_version` poller).
3. Run `runMigrations()` and `sweepOrphanedFiles()` on startup.
4. Implement all routes (`boards`, `assets`, `notes`, `fonts`, `versions`, `backup`).
5. **Verification Gate:**
   * **How:** Start `apps/api` and run an automated `fetch` / `curl` test script.
   * **What to verify:** Board CRUD, raw `image/png` upload & WebP streaming, `.woff2` font upload & streaming, sticky note CRUD, `GET /api/events` stays open and emits `db_changed` when a separate Node process writes to `app.db`, `write-file` enforces guardrails, and `POST /api/backup` + `GET /api/backup` return a valid `PK` zip.

### Phase 5: Offline MCP Server (`apps/mcp`)

1. Build `apps/mcp` over `StdioServerTransport` with zero `console.log` calls anywhere in the dependency chain.
2. Implement `resources.ts` (`designmd://boards`, `designmd://board/{slug}/design-md`, `designmd://board/{slug}/preview-tokens.json`).
3. Implement `tools.ts` (`list_boards`, `get_moodboard_for_synthesis`, `save_design_version`, `get_design_md`, `sync_design_md_to_project`).
4. Generate `mcp-config.example.json` using the **exact versioned Node binary path** and absolute `apps/mcp/dist/index.js` path.
5. **Verification Gate:**
   * **How:** Build via `pnpm mcp:build` and pipe JSON-RPC messages (`initialize`, `tools/list`, `tools/call` for `get_moodboard_for_synthesis` and `save_design_version`) into `node apps/mcp/dist/index.js`.
   * **What to verify:**
     * Clean JSON-RPC on `stdout` with zero stray logs.
     * `get_moodboard_for_synthesis` returns the rubric + downscaled MCP `image` blocks + `input_hash`.
     * `save_design_version` validates `preview_tokens`, fills 8-step tonal ramps, saves `v1`, and sets `active_version_id`.
     * Calling `get_moodboard_for_synthesis` a second time with no changes returns `status: "unchanged"`.

### Phase 6: Local Web Application (`apps/web`)

1. **Boards Page (`BoardsPage.tsx`):** Grid of boards (name, slug, item counts, active version badge, updated date), Create Board modal, Delete Board confirmation, and **Backup Data (.zip)** button.
2. **Workspace Page (`WorkspacePage.tsx`):**
   * Clean 2-tab workspace: **`Mood Canvas`** and **`Design Preview (vN)`** + top-bar editable Board Name/Slug + **Write to Project** button.
   * Global SSE subscription (`GET /api/events`) that auto-refreshes board state when Antigravity saves a new version via MCP, showing a subtle toast (`"v1 ready"`).
3. **Minimal Mood Canvas (`MoodCanvas.tsx`, `AssetCard.tsx`, `NoteCard.tsx`, `FontCard.tsx`):**
   * Pan/zoom dot-grid canvas, drag-and-drop for both images and font files, isolated `Ctrl+V` clipboard image paste, and floating toolbar (`+ Image`, `+ Note`, `+ Font`).
   * All 3 card types support drag, resize, bring-to-front, delete, and unmount-flushed debounced saving.
   * `FontCard` loads the uploaded font via `useBoardFonts` (`@font-face`) and renders live `Aa Bb Cc` + sample sentence + optional note.
4. **Stitch Bento Preview & Versioning (`BentoPreview.tsx`, `VersionBar.tsx`, `DesignMdViewer.tsx`, `WriteModal.tsx`):**
   * `VersionBar`: Switch between `v1`, `v2`, `v3`, set Active Version, view `synthesis_summary`, and edit/save the per-version **Feedback Note** (persisted via `PATCH /api/versions/:id/feedback`).
   * `BentoPreview`: Renders the exact 4-column Stitch Bento grid driven 100% by CSS custom properties from `preview_tokens` + injected local `@font-face` rules. Clicking any swatch copies `#HEX`; buttons, search input, and 3-icon nav bar are genuinely interactive.
   * `DesignMdViewer`: `Rendered` / `Raw` toggle + Copy button.
   * `WriteModal`: Accepts directory or `DESIGN.md` path, writes active version via guarded `POST /api/boards/:id/write-file`.
5. **Verification Gate:**
   * **How:** Run `pnpm --filter @moodmd/web build` and `pnpm -r typecheck`.
   * **What to verify:** Zero TypeScript or Vite bundling errors; all CSS/icons bundled locally with zero external network URLs.

### Phase 7: End-to-End Integration Verification

1. **How:** Start `pnpm dev` (`127.0.0.1:4100` + `127.0.0.1:5173`), open the web UI, and test the full real-world loop.
2. **What to verify:**
   * Create a board, drop an image (with note `"bottom navbar is good"`), add a sticky text note, and drop a `.woff2`/`.ttf` font file; confirm the Font Card renders in that actual font.
   * Without closing the browser, invoke `apps/mcp/dist/index.js` standalone to run `get_moodboard_for_synthesis` -> `save_design_version` (`v1` with sharp `0px` corners).
   * Confirm the open browser tab **auto-refreshes via SSE** and displays the `v1` Stitch Bento preview with sharp `0px` corners and the uploaded font.
   * Call `get_moodboard_for_synthesis` again -> confirm `status: "unchanged"`.
   * Add a feedback note on `v1` in the UI (`"make buttons full pill 9999px and warmer palette"`), run `get_moodboard_for_synthesis` -> `save_design_version` (`v2`), and confirm the UI auto-refreshes to `v2` with the **exact same Bento components** now styled with pill buttons and the new palette.
   * Switch active version back to `v1`, click **Write to Project**, verify guardrail rejection outside `DESIGNMD_ALLOWED_PROJECTS_DIR` and success inside it.
   * Stop `apps/api` and `apps/web`; verify `apps/mcp` still returns `v1` `DESIGN.md` standalone.
   * Run `pnpm backup` and `pnpm restore <zip>` into a test directory and verify `app.db`, `assets/`, and `fonts/` restore cleanly.