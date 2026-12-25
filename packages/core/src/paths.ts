import fs from 'node:fs';
import path from 'node:path';
import { resolveDbDataDir } from '@moodmd/db';

export function resolveDataDir(): string {
  return resolveDbDataDir();
}

export function resolveAssetsDir(dataDir = resolveDataDir()): string {
  return path.join(dataDir, 'assets');
}

export function resolveFontsDir(dataDir = resolveDataDir()): string {
  return path.join(dataDir, 'fonts');
}

export function resolveExportsDir(dataDir = resolveDataDir()): string {
  return path.join(dataDir, 'exports');
}

export function resolveAllowedProjectsDir(dataDir = resolveDataDir()): {
  dir: string;
  isDefault: boolean;
} {
  const envDir = process.env.DESIGNMD_ALLOWED_PROJECTS_DIR?.trim();
  if (envDir) {
    return { dir: path.resolve(envDir), isDefault: false };
  }
  return { dir: resolveExportsDir(dataDir), isDefault: true };
}

export function ensureDataDirs(dataDir = resolveDataDir()): void {
  fs.mkdirSync(resolveAssetsDir(dataDir), { recursive: true });
  fs.mkdirSync(resolveFontsDir(dataDir), { recursive: true });
  fs.mkdirSync(resolveExportsDir(dataDir), { recursive: true });
}
