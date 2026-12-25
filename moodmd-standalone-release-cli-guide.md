# release.md — Standalone Desktop App, In-App Auto-Updater, Backup/Restore & Universal `npx moodmd` CLI

## 1. Goal & Release Architecture

Transform MoodMD into a **true standalone, IDE-agnostic desktop application** (`MoodMD.exe`) that anyone can install and use independently—with zero Node.js, pnpm, or AI IDE required to run—plus a universal **`npx moodmd@latest`** CLI that auto-detects installed AI IDEs and installs both the MCP server and IDE-agnostic skill.

* **GitHub Repository:** `https://github.com/Prince-1652/MoodMD` (`owner: "Prince-1652"`, `repo: "MoodMD"`)
* **npm CLI Package Name:** `moodmd` (lowercase per npm rules; switchable to `@prince-1652/moodmd` if taken at publish time)
* **Update Strategy:** Notify-first (`autoDownload = false`) with a **What's New** modal on launch + a manual **Check for Updates** button on the Home screen.

### Mandatory Preservation & De-Branding Rules

* **Remove All "Antigravity" References From the App:** Audit `apps/web`, `apps/api`, `apps/desktop`, `apps/mcp`, `packages/*`, and `references/`. Replace every hardcoded mention of `"Antigravity"` (in tooltips, empty states, placeholders, error messages, and rubrics—e.g., *"ask Antigravity to derive it"* or *"ask Antigravity to upgrade to Light + Dark"*) with universal phrasing: **"your AI IDE"** or **"your AI agent"**. (The only place "Antigravity" should appear is as one of the 8 supported IDE entries inside `packages/cli/src/registry.ts`.)
* **Preserve Current Download Button Behavior:** Keep the user's existing **Download** button behavior intact—downloading a single `DESIGN.md` when a single platform (`Web` or `App`) is selected, and a `.zip` containing both when `Both` is selected.
* **Preserve Existing UI Tweaks:** Keep the user's custom layout, image cropping, undo toasts, platform selector, and Light/Dark Bento toggle intact.

---

## 2. Portable Data, Backup/Restore & Runtime Manifest (`packages/db`, `apps/api`, `apps/web`)

### 2.1 Default Data Directory & Pre-Migration Backup (`packages/db`)

* Resolve `DESIGNMD_DATA_DIR` in priority order:
  1. Explicit `process.env.DESIGNMD_DATA_DIR` (dev/tests/overrides).
  2. `path.join(os.homedir(), '.moodmd', 'data')` (production default).
* Ensure `~/.moodmd/data`, `assets/`, and `fonts/` are created recursively on first run.
* **Pre-Migration Safety Backup (`packages/db/src/migrate.ts`):** Before running any migration where `currentVersion > 0 && currentVersion < TARGET_VERSION`, save a WAL-safe snapshot `<dataDir>/app.db.pre-v<currentVersion>.bak`.
* **One-Time Existing Data Note:** Document copying the user's existing local repo `data/` (`app.db`, `assets/`, `fonts/`) into `~/.moodmd/data` (or using the new Restore Backup feature) so existing boards carry over seamlessly.

### 2.2 Home Screen Backup & Restore Dropdown (`apps/api`, `apps/web`)

Replace the single **Backup Data** button on the Home screen with a **Backup** button that opens a clean dropdown menu containing two actions:

1. **Backup Data (.zip):** Triggers the existing `GET /api/backup` download (opens native Windows Save As dialog in Electron).
2. **Restore Backup (.zip):**
   * Opens a file picker accepting `.zip` files and shows a confirmation dialog (*"Restoring a backup will replace your current boards and assets. A safety snapshot of your current data will be saved first."*).
   * **Backend (`POST /api/restore` in `apps/api`):**
     1. Accepts multipart `.zip` upload and extracts to a temporary staging directory.
     2. **Zip-Slip & Structure Validation:** Reject any zip entry containing `..` or absolute paths. Verify `app.db` exists and is a valid SQLite database (checking SQLite header magic bytes + `PRAGMA integrity_check`).
     3. **Atomic Swap:** Save a pre-restore safety copy (`pre-restore-<timestamp>.bak`), close the active SQLite connection cleanly (`closeDb()`), replace `app.db` (removing stale `-wal`/`-shm` files), `assets/`, and `fonts/`, reopen SQLite (running any pending `migrate()` automatically), and broadcast a `db_changed` SSE event.
     4. Return `200 { ok: true, boardsRestored: <count> }` so the Home screen reloads all restored boards immediately with a success toast.

### 2.3 Runtime Manifest (`~/.moodmd/runtime.json`)

Written atomically by `apps/desktop/main.cjs` on every launch:

```json
{
  "appVersion": "1.0.0",
  "skillVersion": "1.0.0",
  "executablePath": "C:\\Users\\<user>\\AppData\\Local\\Programs\\MoodMD\\MoodMD.exe",
  "mcpEntryPath": "C:\\Users\\<user>\\AppData\\Local\\Programs\\MoodMD\\resources\\mcp\\index.js",
  "dataDir": "C:\\Users\\<user>\\.moodmd\\data",
  "updatedAt": "2026-12-25T00:00:00.000Z"
}
```

---

## 3. Standalone Electron Runtime, Dynamic Port & In-App Auto-Updater (`apps/desktop`, `apps/web`)

### 3.1 Zero-Dependency Runtime, Single-Instance Lock & Dynamic Port (`apps/desktop/main.cjs`)

1. **Single-Instance Lock:** Call `app.requestSingleInstanceLock()` at startup. If a second instance is launched, focus and restore the existing `BrowserWindow` and quit the duplicate immediately.
2. **Dynamic Ephemeral Port (`port: 0`) + Local API Guard:**
   * Never hardcode port `4100` in production (prevents boot failures when another dev tool uses `4100`).
   * Generate a random per-launch `MOODMD_SESSION_TOKEN` (`crypto.randomBytes(24).toString('hex')`).
   * Spawn `process.execPath` with `ELECTRON_RUN_AS_NODE=1`, `DESIGNMD_API_PORT=0`, `DESIGNMD_DATA_DIR`, and `MOODMD_SESSION_TOKEN` pointing to `apps/api/dist/server.js` (with `windowsHide: true`).
   * `apps/api` prints a single structured readiness line on `stdout` (`MOODMD_READY:{"port":54321}`) once listening; Electron parses the port and loads `http://127.0.0.1:<port>`.
   * `apps/api` validates `Host` (`127.0.0.1:<port>`) and rejects cross-origin `Origin` headers so arbitrary browser tabs cannot call the local API.
   * **Guardrail:** If `apps/desktop` ever spawns an external GUI app or browser, delete `ELECTRON_RUN_AS_NODE` from that child's `env`.
3. **Graceful Shutdown & EPIPE Prevention:**
   * Disable `electron-log` console transport in packaged Windows builds (`log.transports.console.level = false`) to prevent uncaught `Error: write EPIPE` crashes on update relaunch.
   * Kill the spawned API child process cleanly on `before-quit` / `window-all-closed`.

### 3.2 In-App Auto-Updater (`apps/desktop/updater.cjs`, `apps/desktop/preload.cjs`)

* Expose `window.moodmdUpdater` via `preload.cjs` (`contextIsolation: true`, `nodeIntegration: false`): `getAppInfo()`, `checkForUpdates()`, `downloadUpdate()`, `quitAndInstall()`, `onStatus(cb)`.
* Configure `autoUpdater.autoDownload = false` and `autoUpdater.autoInstallOnAppQuit = true`.
* **Silent Launch Check:** 3 seconds after `mainWindow` loads (when `app.isPackaged`), call `autoUpdater.checkForUpdates()` inside a `try/catch` that swallows offline/network errors silently.
* **Manual Check (Home Screen Button):** Cycles cleanly through `checking` -> `available` (opens **What's New** modal with parsed `releaseNotes` supporting both HTML string and array formats) | `not-available` (`You're up to date` toast) | `error` (`Offline — couldn't reach GitHub` toast).
* **Download & Restart:** Shows live progress (`Downloading 42%...`), then switches to **Restart to Update** (`quitAndInstall()`).
* **Skill Drift Notice:** If `skillVersion` bumped after an update and any detected IDE's `.moodmd-version` is older, show a dismissible Home screen banner: *"New rubrics available — run `npx moodmd@latest setup`."*

### 3.3 `electron-builder` Config & Windows File-Lock Fix (`apps/desktop/electron-builder.yml`)

* `appId: "com.prince1652.moodmd"`
* `productName: "MoodMD"`
* `publish`: GitHub provider (`owner: Prince-1652`, `repo: MoodMD`).
* `win`:
  * `target: ["nsis"]`
  * `sign: null`
  * `verifyUpdateCodeSignature: false` *(for unsigned Windows NSIS builds)*
* **Ed25519 Update Manifest Signing (`electron-builder` v27+):**
  * Generate an Ed25519 keypair once via `npx electron-builder create-update-key` (never commit `.pem` files).
  * Store the base64 private key as `ELECTRON_BUILDER_UPDATE_SIGN_KEY` in GitHub Actions secrets so `latest.yml` is cryptographically signed for free.
* **Windows File-Lock Fix (MCP Holding `MoodMD.exe`):**
  * Add a custom NSIS include (`apps/desktop/build/installer.nsh`) with a `customInit` / pre-install macro that cleanly terminates lingering `MoodMD.exe` MCP child processes (`nsExec::ExecToLog 'taskkill /F /IM MoodMD.exe /T'`) before overwriting files so auto-updates never stall on *"MoodMD cannot be closed"*. (AI IDEs automatically respawn MCP on the next tool call.)
* `nsis`: `oneClick: false`, `allowToChangeInstallationDirectory: false` (fixed install path so IDE MCP configs never break on update), `createDesktopShortcut: true`, `createStartMenuShortcut: true`.
* `extraResources`: Bundle `apps/api/dist`, `apps/web/dist`, `apps/mcp/dist`, and `@electron/rebuild`-compiled production `node_modules` (`better-sqlite3`, `sharp`, etc.) into `resources/`.

---

## 4. Safe `sync_design_md_to_project`, MCP Resources & IDE-Agnostic Skill (`apps/mcp`, `packages/cli/templates`)

1. **Safe `sync_design_md_to_project` Defaults (`apps/mcp`):**
   * Do not fail for public users who haven't set `DESIGNMD_ALLOWED_PROJECTS_DIR`.
   * Resolution & safety guardrails:
     * If `DESIGNMD_ALLOWED_PROJECTS_DIR` (or `~/.moodmd/config.json` `allowedProjectsDir`) is set, enforce it strictly.
     * Otherwise, allow writing **only** a file named `DESIGN.md` inside an existing directory that is **not** a protected system path (`C:\Windows`, `Program Files`, `ProgramData`, `/etc`, `/usr`, `/System`, or filesystem root) and contains no path traversal (`..`).
2. **MCP Resource Fallback (`apps/mcp/src/resources.ts`):**
   * Expose read-only MCP Resources `designmd://rubric/web` and `designmd://rubric/mobile` serving `references/web-rubric.md` and `references/mobile-rubric.md` for MCP-only clients (e.g., Claude Desktop).
3. **IDE-Agnostic `SKILL.md` (`packages/cli/templates/skill/SKILL.md`):**
   * YAML frontmatter (`name: moodmd`, clear trigger `description`).
   * Zero mention of Antigravity or any single IDE. Documents the 4-state synthesis flow (`unchanged`, `derive_theme`, `derive_platform`, `needs_synthesis`), reading only `./references/web-rubric.md` and/or `./references/mobile-rubric.md`, and calling `save_design_version`.

---

## 5. Interactive Universal CLI (`packages/cli` -> npm `moodmd`)

Create `packages/cli` (`"name": "moodmd"`, `"bin": { "moodmd": "./dist/index.js" }`) using **`@clack/prompts`**, **`picocolors`**, and **`smol-toml`**.

### 5.1 OS Guard & Prerequisite Check

1. **Non-Windows Guard:** While `v1.0.0` ships Windows `.exe` only, check `process.platform !== 'win32'` at startup and exit cleanly with: *"MoodMD Desktop is currently Windows-only. macOS & Linux support is coming soon."*
2. **Runtime Manifest Check:** Read `~/.moodmd/runtime.json` and verify `executablePath` exists on disk. If missing, exit cleanly with the GitHub Releases link: `https://github.com/Prince-1652/MoodMD/releases/latest`.

### 5.2 Supported AI IDEs & Auto-Detection (`packages/cli/src/registry.ts`)

| ID | Display Name | Detection Check | MCP Config Path & Format | Global Skill Path |
| :--- | :--- | :--- | :--- | :--- |
| `antigravity` | Antigravity | `~/.gemini/config` or `~/.gemini/antigravity` | `~/.gemini/config/mcp_config.json` (`mcpServers` JSON) | `~/.gemini/config/skills/moodmd/` |
| `cursor` | Cursor | `~/.cursor` | `~/.cursor/mcp.json` (`mcpServers` JSON) | `~/.cursor/skills/moodmd/` |
| `claude-code` | Claude Code | `~/.claude.json` or `~/.claude` | `~/.claude.json` (`mcpServers` JSON) | `~/.claude/skills/moodmd/` |
| `vscode` | VS Code (Copilot) | `%APPDATA%/Code/User` | `<Code/User>/mcp.json` (`servers` JSON, `type: "stdio"`) | `~/.copilot/skills/moodmd/` |
| `windsurf` | Windsurf | `~/.codeium/windsurf` | `~/.codeium/windsurf/mcp_config.json` (`mcpServers` JSON) | `~/.codeium/windsurf/skills/moodmd/` |
| `gemini-cli` | Gemini CLI | `~/.gemini/settings.json` | `~/.gemini/settings.json` (`mcpServers` JSON) | `~/.gemini/skills/moodmd/` |
| `codex` | OpenAI Codex CLI | `~/.codex` | `~/.codex/config.toml` (`[mcp_servers.moodmd]` TOML) | `~/.codex/skills/moodmd/` |
| `claude-desktop` | Claude Desktop | `%APPDATA%/Claude` | `<Claude>/claude_desktop_config.json` (`mcpServers` JSON) | *None (MCP-only)* |

### 5.3 Interactive Terminal UI (`npx moodmd@latest` / `npx moodmd@latest setup`)

1. Print the **MoodMD ASCII Art Banner**, CLI version, and controls legend (`[Up/Down] Move  [Space] Toggle  [A] All  [Enter] Install`).
2. Sort **detected IDEs to the top (pre-selected)** and undetected IDEs below (unselected, still selectable).
3. Render `@clack/prompts` `multiselect` for arrow-key selection.
4. For each selected IDE:
   * Create `<config>.moodmd.bak` before editing, safely merge the `moodmd` MCP entry (`command: runtime.executablePath`, `args: [runtime.mcpEntryPath]`, `env: { ELECTRON_RUN_AS_NODE: "1", DESIGNMD_DATA_DIR: runtime.dataDir }`), preserving all other MCP servers.
   * Copy `SKILL.md` + `references/` and write `.moodmd-version`.
5. Print a boxed **How to Use** guide (`note()`):
   * 1. Restart your selected AI IDE(s).

   * 2. Open **MoodMD**, add inspo images/notes/fonts, and pick `Web`, `App`, or `Both`.

   * 3. Ask your AI IDE: *"Generate design from my `<board-name>` moodboard."*
6. **Subcommands:** `moodmd setup [--all | --agent <ids>]`, `moodmd status`, and `moodmd uninstall` (arrow-key multi-select removing only `moodmd` entries and skill folders, never touching `~/.moodmd/data`).

---

## 6. Repo Hygiene, README & Automated Release Workflow

1. **Repo Files:**
   * Add `LICENSE` (MIT).
   * Verify `.gitignore` excludes `*.pem`, `*.db`, `*.db-wal`, `*.db-shm`, `.env`, `dist/`, `release/`.
   * Add a clear `README.md` with install steps, `npx moodmd@latest setup` usage, and a two-line **Windows SmartScreen** note (*Click "More info" -> "Run anyway"* for the unsigned `.exe`).
2. **GitHub Actions (`.github/workflows/release.yml`, triggered on tag `v*`):**
   * **Job 1 (`build-windows` on `windows-latest`):** Build workspace + `electron-builder --win --publish always` using `GITHUB_TOKEN` and `ELECTRON_BUILDER_UPDATE_SIGN_KEY` -> uploads `MoodMD-Setup-<version>.exe` and signed `latest.yml` to `https://github.com/Prince-1652/MoodMD/releases`.
   * **Job 2 (`publish-cli` on `ubuntu-latest`, `needs: build-windows`):** Uses **npm Trusted Publishing (OIDC)** (`permissions: id-token: write`, `actions/setup-node@v6`, `npm publish --provenance --access public`)—no long-lived `NPM_TOKEN`. *(Note: Publish `v1.0.0` manually once from terminal to claim the `moodmd` package name on npmjs.com, then enable Trusted Publisher -> GitHub Actions in npm package settings for all future tags.)*

---

## 7. Phase-by-Phase Execution & Verification Gates

Execute strictly in order. **Do NOT push git tags or publish to npm** until the user tests the local build and approves.

### Phase 1: De-Branding, Portable Data & Backup/Restore

1. Remove all hardcoded `"Antigravity"` references from `apps/web`, `apps/api`, `apps/mcp`, `packages/*`, and `references/`.
2. Update `packages/db` default data dir (`~/.moodmd/data`) and pre-migration `.bak` snapshot.
3. Implement `POST /api/restore` (with zip-slip + SQLite integrity checks + pre-restore safety backup) and replace the Home screen Backup button with the **Backup / Restore Backup** dropdown.
4. **Verification Gate:**
   * `rg -i "antigravity" apps/ packages/db packages/core packages/shared references/` returns **zero** hits.
   * Export a backup `.zip`, delete a board, restore the `.zip` via the dropdown -> verify the board and its images/fonts return cleanly and a `pre-restore-*.bak` file was created.

### Phase 2: Standalone Electron Runtime, Dynamic Port & Auto-Updater

1. Implement `app.requestSingleInstanceLock()`, dynamic `port: 0` + `MOODMD_SESSION_TOKEN`, `ELECTRON_RUN_AS_NODE=1` API spawning, `runtime.json` writer, and `log.transports.console.level = false`.
2. Add `preload.cjs`, `updater.cjs`, `build/installer.nsh` (NSIS file-lock fix), and `electron-builder.yml` (`Prince-1652/MoodMD`, `verifyUpdateCodeSignature: false`).
3. Add Home screen version badge, **Check for Updates** button, and **What's New** modal in `apps/web` (preserving the single/zip Download button).
4. **Verification Gate:** `pnpm -r typecheck` and `pnpm -r build` pass; launching two instances focuses the first window; clicking **Check for Updates** handles dev/offline states cleanly.

### Phase 3: Safe `sync_design_md_to_project`, MCP Resources & IDE-Agnostic Skill

1. Update `sync_design_md_to_project` with safe project-directory defaults and add `designmd://rubric/web` & `designmd://rubric/mobile` resources.
2. Author `packages/cli/templates/skill/SKILL.md` and bundle `references/*.md`.
3. **Verification Gate:** `pnpm mcp:build` passes with zero `console.log` calls; JSON-RPC `resources/list` returns both rubrics; `sync_design_md_to_project` rejects `C:\Windows` and `../` traversal while succeeding in a valid temp project folder.

### Phase 4: Interactive Universal CLI (`packages/cli`)

1. Implement `packages/cli` with OS guard, ASCII banner, `runtime.json` check, 8-IDE auto-detector, `@clack/prompts` arrow-key multi-select, JSON/TOML safe mergers, skill installer, boxed **How to Use** guide, `status`, and `uninstall`.
2. **Verification Gate:**
   * Test `status`, `setup`, and `uninstall` against a temp `USERPROFILE` directory.
   * Verify `.bak` backups, valid JSON + TOML configs, `SKILL.md` + `references/` + `.moodmd-version`, and non-destructive uninstall.

### Phase 5: Repo Hygiene, Local `.exe` Build & End-to-End Test

1. Add `LICENSE` (MIT), updated `.gitignore`, `README.md` (with SmartScreen note), and `.github/workflows/release.yml` (OIDC npm publishing + Ed25519 manifest signing).
2. Build the local Windows installer (`pnpm --filter @moodmd/desktop dist:win` without publishing).
3. **Verification Gate:**
   * Close all AI IDEs and terminals.
   * Install/launch standalone `MoodMD.exe` -> verify it boots on a dynamic port, loads boards, Backup/Restore dropdown works, single/zip Download button works, Light/Dark & Web/App toggles work, and closing exits cleanly.
   * Test standalone MCP via `ELECTRON_RUN_AS_NODE=1 "<path-to-MoodMD.exe>" "<path-to-resources/mcp/index.js>"` piping `initialize` + `tools/list` -> verify clean JSON-RPC output with zero errors.
4. **STOP before git push / npm publish:** Report all verification results and wait for user approval to push `v1.0.0` to `https://github.com/Prince-1652/MoodMD` and publish `moodmd` to npm.