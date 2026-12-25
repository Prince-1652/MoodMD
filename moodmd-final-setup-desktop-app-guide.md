# setup.md — MoodMD Final Audit, Thin Electron Desktop App & MCP Installation

## Goal

Take the working MoodMD monorepo to a finished, daily-driver desktop setup without altering the user's custom UI layout tweaks or replacing their **Download `DESIGN.md`** button:

1. **Audit & fix** all remaining logic and edge cases across `packages/*`, `apps/api`, `apps/mcp`, and `apps/web`.
2. **Enable single-process production serving** in `apps/api` (`@fastify/static` serving `apps/web/dist` on `127.0.0.1:4100`).
3. **Add a Thin Electron Desktop Shell (`apps/desktop`)** that spawns `apps/api/dist/server.js` using the exact system Node 24 binary (zero native ABI conflicts), opens a native window with Save-As download support, and cleanly shuts down the server on exit.
4. **Create a Windows Desktop / Start Menu shortcut** for 1-click launch with no terminal window.
5. **Install & verify the MoodMD MCP server** in Antigravity's MCP configuration.

> **Important Preservation Rule:** Do NOT revert the user's custom layout placements in `apps/web`, and keep their **Download `DESIGN.md`** button intact (do not replace it with a path-input modal).

---

## Phase 1: Final Logic & Edge-Case Audit (Fix Only What Is Missing/Broken)

Inspect the codebase and verify each item below. Fix any item that fails:

1. **Zero `console.log` in MCP Dependency Chain:**
   * Search `packages/shared`, `packages/db`, `packages/core`, and `apps/mcp` for `console.log`.
   * Replace any occurrence with `logger` (`process.stderr`).
2. **SQLite Concurrency & CWD Independence (`packages/db/src/client.ts`):**
   * Confirm `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;`, and `PRAGMA busy_timeout = 5000;` run on every open.
   * Confirm default `DESIGNMD_DATA_DIR` resolves relative to `packages/db/dist/client.js` (`<repo>/data`), never `process.cwd()`.
3. **Semantic `input_hash` Isolation (`packages/core/src/hash.ts`):**
   * Confirm `canvas_x`, `canvas_y`, `canvas_w`, `canvas_h`, and `z_index` are excluded from `input_hash`.
   * Confirm `assets` (`file_hash`, `notes`), `notes` (`content`), `fonts` (`file_hash`, `font_family`, `notes`), and `feedback_note` are included.
4. **Cross-Process Auto-Refresh (`apps/api/src/events.ts`):**
   * Confirm `PRAGMA data_version` is polled (\~1000ms) and broadcasts `db_changed` on `GET /api/events` whenever `apps/mcp` writes a new version.
   * Add a lightweight `GET /api/health` endpoint returning `200 { ok: true }` if not already present (used by Electron to detect server readiness).
5. **Web UI Edge Cases (`apps/web`):**
   * Confirm global `Ctrl+V` paste in `MoodCanvas.tsx` ignores text paste when focus is inside `<input>` or `<textarea>`, while still accepting `image/*` clipboard items.
   * Confirm debounced `PATCH` timers in `AssetCard.tsx`, `NoteCard.tsx`, and `FontCard.tsx` flush on component unmount so switching tabs never drops the last edit.
6. **PowerShell / Backup Compatibility (`apps/api`):**
   * Confirm both `GET /api/backup` and `POST /api/backup` work and `application/x-www-form-urlencoded` has a no-op parser so PowerShell `Invoke-WebRequest` never returns `415`.

### Phase 1 Verification Gate

* Run `pnpm -r typecheck` and `pnpm -r build`.
* Confirm zero TypeScript/build errors and zero `console.log` hits in `packages/*` and `apps/mcp`.

---

## Phase 2: Single-Process Production Serving (`apps/api`)

1. Install `@fastify/static` in `apps/api`.
2. In `apps/api/src/server.ts`:
   * Resolve `apps/web/dist` relative to `apps/api/dist/server.js`.
   * If `apps/web/dist` exists, register `@fastify/static` to serve it at `/` (`prefix: '/'`).
   * Ensure `/api/*` routes take precedence and unknown non-API paths fall back cleanly to `index.html`.
   * Keep `127.0.0.1` binding (`DESIGNMD_API_PORT`, default `4100`).
3. Ensure `apps/api` exits cleanly on `SIGINT` and `SIGTERM` (closing Fastify, stopping the `data_version` interval, and calling `closeDb()`).

### Phase 2 Verification Gate

* Run `pnpm -r build`.
* Start `node apps/api/dist/server.js` directly (without Vite running).
* Verify `http://127.0.0.1:4100/api/health` returns `200 { ok: true }` and `http://127.0.0.1:4100/` serves the full MoodMD React app with working assets, fonts, SSE, and Download button.
* Stop the server.

---

## Phase 3: Thin Electron Desktop Shell (`apps/desktop`)

Create a new workspace package `apps/desktop` (`@moodmd/desktop`) that acts strictly as a thin native window wrapper—**do not** import `packages/db` or `packages/core` into Electron.

### Structure

```text
apps/desktop/
├── package.json         # Dependencies: electron (devDependency)
├── main.cjs             # Electron main process (CommonJS for zero-config Electron launch)
└── assets/
    └── icon.png         # Minimal monochrome MoodMD app icon (generate locally if missing)
```

### Required Behavior in `apps/desktop/main.cjs`

1. **Single-Instance Lock:** Call `app.requestSingleInstanceLock()`. If a second instance is launched, focus and restore the existing MoodMD window instead of spawning a second server.
2. **Exact System Node Binary:**
   * Resolve the exact versioned Node executable path (e.g., `process.env.MOODMD_NODE_PATH` or the detected versioned Node 24 binary path saved at setup time, such as `C:\nvm4w\v24.22.2\node.exe` — never bare `node` or an `nvm` symlink).
3. **Child Process Lifecycle:**
   * Check if `http://127.0.0.1:4100/api/health` is already responding.
   * If not, spawn `<nodePath> <repo>/apps/api/dist/server.js` with `windowsHide: true`, `stdio: ['ignore', 'ignore', 'pipe']`, and `DESIGNMD_DATA_DIR` set to `<repo>/data`.
   * Poll `http://127.0.0.1:4100/api/health` every `150ms` (timeout `10s`) until ready.
4. **Native Window & Save-As Download Support:**
   * Create a `BrowserWindow` (`width: 1400`, `height: 900`, `minWidth: 1024`, `minHeight: 700`, `autoHideMenuBar: true`, `title: 'MoodMD'`).
   * Hook `session.defaultSession.on('will-download', ...)` so clicking the user's **Download `DESIGN.md`** button (or **Backup Data (.zip)**) opens the native Windows **Save As** dialog (`dialog.showSaveDialogSync`) letting the user save `DESIGN.md` directly into any project folder they choose.
5. **Clean Shutdown:**
   * On `app.on('before-quit')` / `window-all-closed`, terminate the spawned `apps/api` child process cleanly (only if Electron spawned it) so zero background processes or idle RAM remain.
6. **Root Script:** Add `"desktop": "pnpm --filter @moodmd/desktop start"` to root `package.json`.

### Phase 3 Verification Gate

* Run `pnpm desktop`.
* Verify:
  1. MoodMD opens in a standalone native desktop window with no terminal window and no browser URL bar.
  2. Creating/editing a board works, live SSE auto-refresh works, and clicking **Download `DESIGN.md`** opens the native Windows Save As dialog.
  3. Closing the MoodMD window stops the `apps/api` Node process cleanly (verify port `4100` is no longer listening).

---

## Phase 4: Windows 1-Click Desktop & Start Menu Shortcut

Create a small silent launcher (e.g., `scripts/launch-desktop.vbs` or direct shortcut to `apps/desktop/node_modules/electron/dist/electron.exe` with argument `<repo>/apps/desktop/main.cjs`) and create a Windows `.lnk` shortcut named **MoodMD** on the user's Desktop (and optionally Start Menu):

* **Target:** `<repo>\apps\desktop\node_modules\electron\dist\electron.exe`
* **Arguments:** `"<repo>\apps\desktop\main.cjs"`
* **Working Directory:** `<repo>`
* **Window Style:** Normal (Electron launches with zero console window).

### Phase 4 Verification Gate

* Double-click (or invoke via PowerShell `Start-Process`) the `MoodMD.lnk` shortcut.
* Verify the desktop app launches cleanly with no terminal window, loads `http://127.0.0.1:4100`, and closes cleanly.

---

## Phase 5: Install & Verify MoodMD MCP Server in Antigravity

1. Run `pnpm mcp:build` so `apps/mcp/dist/index.js` is up to date.
2. Detect the **exact versioned Node binary path** (resolve any `nvm` symlink via `fs.realpathSync(process.execPath)` so switching Node versions later never breaks `better-sqlite3` or `sharp`).
3. Update `mcp-config.example.json` in the repo with the exact resolved paths.
4. Locate Antigravity's active `mcp_config.json` (typically under `%USERPROFILE%\.gemini\antigravity\mcp_config.json` or Antigravity's configured MCP settings path) and merge the `"moodmd"` entry into `"mcpServers"` **without overwriting any existing MCP servers**:

   ```json
   {
     "mcpServers": {
       "moodmd": {
         "command": "<EXACT_VERSIONED_NODE_EXE_PATH>",
         "args": ["<ABS_REPO_PATH>\\apps\\mcp\\dist\\index.js"],
         "env": {
           "DESIGNMD_DATA_DIR": "<ABS_REPO_PATH>\\data",
           "DESIGNMD_ALLOWED_PROJECTS_DIR": "<USER_PROJECTS_ROOT>"
         }
       }
     }
   }
   ```
5. **Phase 5 Verification Gate:**
   * Ensure the MoodMD desktop app is **completely closed** (port `4100` not listening).
   * Run a standalone JSON-RPC test piping `initialize` + `tools/list` + `tools/call` (`list_boards`) into the exact `command` + `args` from `mcp_config.json`.
   * Confirm valid JSON-RPC output on `stdout`, zero stray logs, and all 5 tools (`list_boards`, `get_moodboard_for_synthesis`, `save_design_version`, `get_design_md`, `sync_design_md_to_project`) are registered and working.
   * Confirm live end-to-end sync: open the MoodMD desktop app, invoke `save_design_version` via standalone MCP, and confirm the open Electron window auto-refreshes to show the new version immediately.