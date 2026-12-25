# MoodMD

Offline Moodboard-to-`DESIGN.md` studio and standalone MCP server for AI coding agents.

- **Zero cloud, zero telemetry, zero API keys:** Runs locally on your machine with SQLite (`~/.moodmd/data/app.db`) and local WebP/font storage.
- **Dual-theme Light & Dark previews:** Synthesizes both Light and Dark themes in a single pass with an instant Sun/Moon pill toggle and dual `Light Value | Dark Value` tables in `DESIGN.md`.
- **Universal AI IDE support:** Connect any MCP-compatible AI IDE via the interactive `npx moodmd@latest` installer.

## Install Desktop App (Windows)

1. Download the latest `MoodMD-Setup-<version>.exe` from [GitHub Releases](https://github.com/Prince-1652/MoodMD/releases/latest).
2. Run the installer and launch **MoodMD**.
   - **Windows SmartScreen:** Because this build is unsigned, click **More info** -> **Run anyway** if Windows prompts on first launch.

Your moodboards are stored in `~/.moodmd/data` (outside the install folder), so updates never overwrite or wipe your data. You can also export/restore full `.zip` backups from the **Backup** dropdown on the home screen.

## Connect Your AI IDE (`moodmd` CLI)

After launching **MoodMD** at least once (which writes `~/.moodmd/runtime.json`), run:

```bash
npx moodmd@latest setup
```

Supported AI IDEs: Antigravity, Cursor, Claude Code, VS Code (Copilot), Windsurf, Gemini CLI, OpenAI Codex CLI, and Claude Desktop (MCP-only).

Other commands:

```bash
npx moodmd@latest status
npx moodmd@latest uninstall
```

## Migrating Existing Repo Data

If you previously ran MoodMD from source with `<repo>/data/`, either copy `app.db`, `assets/`, and `fonts/` into `~/.moodmd/data/` or export a `.zip` backup and import it with **Backup -> Restore Backup (.zip)** in the desktop app.

## Local Development

```bash
pnpm install
pnpm dev
pnpm -r typecheck
pnpm -r build
pnpm mcp:build
pnpm --filter @moodmd/desktop dist:win
```

## License

MIT
