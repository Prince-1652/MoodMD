import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type ConfigFormat = 'mcpServers-json' | 'vscode-servers-json' | 'codex-toml';

export interface IdeEntry {
  id: string;
  name: string;
  configPath: string;
  format: ConfigFormat;
  skillDir: string | null;
  detected: boolean;
}

export function getIdeRegistry(): IdeEntry[] {
  const home = process.env.USERPROFILE || os.homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');

  const raw: Array<Omit<IdeEntry, 'detected'> & { detect: () => boolean }> = [
    {
      id: 'antigravity',
      name: 'Antigravity',
      configPath: path.join(home, '.gemini', 'config', 'mcp_config.json'),
      format: 'mcpServers-json',
      skillDir: path.join(home, '.gemini', 'config', 'skills', 'moodmd'),
      detect: () =>
        fs.existsSync(path.join(home, '.gemini', 'config')) ||
        fs.existsSync(path.join(home, '.gemini', 'antigravity')),
    },
    {
      id: 'cursor',
      name: 'Cursor',
      configPath: path.join(home, '.cursor', 'mcp.json'),
      format: 'mcpServers-json',
      skillDir: path.join(home, '.cursor', 'skills', 'moodmd'),
      detect: () => fs.existsSync(path.join(home, '.cursor')),
    },
    {
      id: 'claude-code',
      name: 'Claude Code',
      configPath: path.join(home, '.claude.json'),
      format: 'mcpServers-json',
      skillDir: path.join(home, '.claude', 'skills', 'moodmd'),
      detect: () =>
        fs.existsSync(path.join(home, '.claude.json')) || fs.existsSync(path.join(home, '.claude')),
    },
    {
      id: 'vscode',
      name: 'VS Code (Copilot)',
      configPath: path.join(appData, 'Code', 'User', 'mcp.json'),
      format: 'vscode-servers-json',
      skillDir: path.join(home, '.copilot', 'skills', 'moodmd'),
      detect: () => fs.existsSync(path.join(appData, 'Code', 'User')),
    },
    {
      id: 'windsurf',
      name: 'Windsurf',
      configPath: path.join(home, '.codeium', 'windsurf', 'mcp_config.json'),
      format: 'mcpServers-json',
      skillDir: path.join(home, '.codeium', 'windsurf', 'skills', 'moodmd'),
      detect: () => fs.existsSync(path.join(home, '.codeium', 'windsurf')),
    },
    {
      id: 'gemini-cli',
      name: 'Gemini CLI',
      configPath: path.join(home, '.gemini', 'settings.json'),
      format: 'mcpServers-json',
      skillDir: path.join(home, '.gemini', 'skills', 'moodmd'),
      detect: () => fs.existsSync(path.join(home, '.gemini', 'settings.json')),
    },
    {
      id: 'codex',
      name: 'OpenAI Codex CLI',
      configPath: path.join(home, '.codex', 'config.toml'),
      format: 'codex-toml',
      skillDir: path.join(home, '.codex', 'skills', 'moodmd'),
      detect: () => fs.existsSync(path.join(home, '.codex')),
    },
    {
      id: 'claude-desktop',
      name: 'Claude Desktop',
      configPath: path.join(appData, 'Claude', 'claude_desktop_config.json'),
      format: 'mcpServers-json',
      skillDir: null,
      detect: () => fs.existsSync(path.join(appData, 'Claude')),
    },
  ];

  const entries: IdeEntry[] = raw.map(({ detect, ...rest }) => ({
    ...rest,
    detected: detect(),
  }));

  // Sort detected IDEs to the top.
  return entries.sort((a, b) => Number(b.detected) - Number(a.detected));
}
