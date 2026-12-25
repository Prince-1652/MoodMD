import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function isPathInsideDir(allowedReal: string, targetReal: string): boolean {
  const isWin = process.platform === 'win32';
  const a = isWin ? allowedReal.toLowerCase() : allowedReal;
  const t = isWin ? targetReal.toLowerCase() : targetReal;
  const rel = path.relative(a, t);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function isValidDesignFilename(filename: string): boolean {
  if (filename === 'DESIGN.md') return true;
  return filename.length > '.design.md'.length && filename.endsWith('.design.md');
}

function readConfiguredAllowedDir(): string | null {
  const envDir = process.env.DESIGNMD_ALLOWED_PROJECTS_DIR?.trim();
  if (envDir) return path.resolve(envDir);

  const cfgPath = path.join(os.homedir(), '.moodmd', 'config.json');
  if (!fs.existsSync(cfgPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { allowedProjectsDir?: unknown };
    if (typeof parsed.allowedProjectsDir === 'string' && parsed.allowedProjectsDir.trim()) {
      return path.resolve(parsed.allowedProjectsDir.trim());
    }
  } catch {
    // ignore malformed config
  }
  return null;
}

const PROTECTED_WIN_ROOTS = [
  process.env.SystemRoot || 'C:\\Windows',
  process.env.ProgramFiles || 'C:\\Program Files',
  process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
  process.env.ProgramData || 'C:\\ProgramData',
];

const PROTECTED_POSIX_ROOTS = ['/etc', '/usr', '/System', '/bin', '/sbin', '/lib', '/boot', '/var'];

function assertNotProtectedSystemDir(parentReal: string): void {
  if (path.dirname(parentReal) === parentReal) {
    throw new Error(`Access denied: refusing to write directly to filesystem root "${parentReal}".`);
  }
  const roots = process.platform === 'win32' ? PROTECTED_WIN_ROOTS : PROTECTED_POSIX_ROOTS;
  for (const root of roots) {
    if (!root) continue;
    let resolved = path.resolve(root);
    try {
      if (fs.existsSync(resolved)) resolved = fs.realpathSync(resolved);
    } catch {
      // keep resolved path
    }
    if (isPathInsideDir(resolved, parentReal)) {
      throw new Error(`Access denied: refusing to write inside protected system directory "${resolved}".`);
    }
  }
}

export function writeDesignMdFile(input: {
  targetPath: string;
  content: string;
  dataDir?: string;
}): { writtenPath: string } {
  const trimmed = input.targetPath?.trim();
  if (!trimmed) {
    throw new Error('Target path is required');
  }

  // Reject explicit traversal segments before resolving.
  if (trimmed.replace(/\\/g, '/').split('/').includes('..')) {
    throw new Error('Access denied: path traversal ("..") is not permitted.');
  }

  let parentDir: string;
  let filename: string;

  if (fs.existsSync(trimmed) && fs.statSync(trimmed).isDirectory()) {
    parentDir = trimmed;
    filename = 'DESIGN.md';
  } else {
    parentDir = path.dirname(trimmed);
    filename = path.basename(trimmed);
  }

  if (!isValidDesignFilename(filename)) {
    throw new Error(
      `Invalid filename "${filename}". Must be "DESIGN.md" or "<name>.design.md".`,
    );
  }

  if (!fs.existsSync(parentDir) || !fs.statSync(parentDir).isDirectory()) {
    throw new Error(`Target parent directory does not exist: ${parentDir}`);
  }

  const parentReal = fs.realpathSync(parentDir);
  const configuredAllowed = readConfiguredAllowedDir();

  if (configuredAllowed) {
    if (!fs.existsSync(configuredAllowed)) {
      throw new Error(`DESIGNMD_ALLOWED_PROJECTS_DIR does not exist: ${configuredAllowed}`);
    }
    const allowedReal = fs.realpathSync(configuredAllowed);
    if (!isPathInsideDir(allowedReal, parentReal)) {
      throw new Error(
        `Access denied: target directory "${parentReal}" is outside allowed directory "${allowedReal}".`,
      );
    }
  } else {
    assertNotProtectedSystemDir(parentReal);
  }

  const finalPath = path.join(parentReal, filename);
  const tmpPath = path.join(parentReal, `.${filename}.tmp.${process.pid}.${Date.now()}`);
  fs.writeFileSync(tmpPath, input.content, 'utf8');
  fs.renameSync(tmpPath, finalPath);

  return { writtenPath: finalPath };
}
