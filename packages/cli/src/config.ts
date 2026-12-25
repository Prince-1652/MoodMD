import fs from 'node:fs';
import path from 'node:path';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import type { IdeEntry } from './registry.js';

export interface RuntimeManifest {
  appVersion: string;
  skillVersion: string;
  executablePath: string;
  mcpEntryPath: string;
  dataDir: string;
  updatedAt: string;
}

function backupIfExists(filePath: string): void {
  if (fs.existsSync(filePath)) {
    fs.copyFileSync(filePath, `${filePath}.moodmd.bak`);
  }
}

function buildServerEntry(runtime: RuntimeManifest, format: IdeEntry['format']) {
  const base = {
    command: runtime.executablePath,
    args: [runtime.mcpEntryPath],
    env: {
      ELECTRON_RUN_AS_NODE: '1',
      DESIGNMD_DATA_DIR: runtime.dataDir,
    },
  };
  return format === 'vscode-servers-json' ? { type: 'stdio', ...base } : base;
}

function readJsonSafe(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Expected JSON object in ${filePath}`);
  }
  return parsed as Record<string, unknown>;
}

export function installMcpConfig(ide: IdeEntry, runtime: RuntimeManifest): void {
  fs.mkdirSync(path.dirname(ide.configPath), { recursive: true });
  backupIfExists(ide.configPath);

  const entry = buildServerEntry(runtime, ide.format);

  if (ide.format === 'codex-toml') {
    const doc = fs.existsSync(ide.configPath)
      ? (parseToml(fs.readFileSync(ide.configPath, 'utf8')) as Record<string, unknown>)
      : {};
    const servers =
      doc.mcp_servers && typeof doc.mcp_servers === 'object'
        ? (doc.mcp_servers as Record<string, unknown>)
        : {};
    servers.moodmd = entry;
    doc.mcp_servers = servers;
    fs.writeFileSync(ide.configPath, stringifyToml(doc) + '\n', 'utf8');
    return;
  }

  const rootKey = ide.format === 'vscode-servers-json' ? 'servers' : 'mcpServers';
  const doc = readJsonSafe(ide.configPath);
  const servers =
    doc[rootKey] && typeof doc[rootKey] === 'object' && !Array.isArray(doc[rootKey])
      ? (doc[rootKey] as Record<string, unknown>)
      : {};
  servers.moodmd = entry;
  doc[rootKey] = servers;
  fs.writeFileSync(ide.configPath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
}

export function uninstallMcpConfig(ide: IdeEntry): boolean {
  if (!fs.existsSync(ide.configPath)) return false;

  if (ide.format === 'codex-toml') {
    const doc = parseToml(fs.readFileSync(ide.configPath, 'utf8')) as Record<string, unknown>;
    const servers = doc.mcp_servers as Record<string, unknown> | undefined;
    if (!servers || !('moodmd' in servers)) return false;
    backupIfExists(ide.configPath);
    delete servers.moodmd;
    doc.mcp_servers = servers;
    fs.writeFileSync(ide.configPath, stringifyToml(doc) + '\n', 'utf8');
    return true;
  }

  const rootKey = ide.format === 'vscode-servers-json' ? 'servers' : 'mcpServers';
  const doc = readJsonSafe(ide.configPath);
  const servers = doc[rootKey] as Record<string, unknown> | undefined;
  if (!servers || !('moodmd' in servers)) return false;
  backupIfExists(ide.configPath);
  delete servers.moodmd;
  doc[rootKey] = servers;
  fs.writeFileSync(ide.configPath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  return true;
}

export function isMcpConfigured(ide: IdeEntry): boolean {
  if (!fs.existsSync(ide.configPath)) return false;
  try {
    if (ide.format === 'codex-toml') {
      const doc = parseToml(fs.readFileSync(ide.configPath, 'utf8')) as Record<string, unknown>;
      const servers = doc.mcp_servers as Record<string, unknown> | undefined;
      return Boolean(servers && 'moodmd' in servers);
    }
    const rootKey = ide.format === 'vscode-servers-json' ? 'servers' : 'mcpServers';
    const doc = readJsonSafe(ide.configPath);
    const servers = doc[rootKey] as Record<string, unknown> | undefined;
    return Boolean(servers && 'moodmd' in servers);
  } catch {
    return false;
  }
}

export function installSkill(ide: IdeEntry, templateDir: string, skillVersion: string): void {
  if (!ide.skillDir) return;
  fs.rmSync(ide.skillDir, { recursive: true, force: true });
  fs.mkdirSync(ide.skillDir, { recursive: true });
  fs.cpSync(templateDir, ide.skillDir, { recursive: true });
  fs.writeFileSync(path.join(ide.skillDir, '.moodmd-version'), `${skillVersion}\n`, 'utf8');
}

export function uninstallSkill(ide: IdeEntry): boolean {
  if (!ide.skillDir || !fs.existsSync(ide.skillDir)) return false;
  fs.rmSync(ide.skillDir, { recursive: true, force: true });
  return true;
}

export function getInstalledSkillVersion(ide: IdeEntry): string | null {
  if (!ide.skillDir) return null;
  const verFile = path.join(ide.skillDir, '.moodmd-version');
  if (!fs.existsSync(verFile)) return null;
  return fs.readFileSync(verFile, 'utf8').trim() || null;
}
