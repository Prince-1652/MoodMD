import fs from 'node:fs';
import path from 'node:path';
import { resolveAllowedProjectsDir, resolveDataDir } from './paths.js';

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

export function writeDesignMdFile(input: {
  targetPath: string;
  content: string;
  dataDir?: string;
}): { writtenPath: string } {
  const trimmed = input.targetPath?.trim();
  if (!trimmed) {
    throw new Error('Target path is required');
  }

  const { dir: allowedDir, isDefault } = resolveAllowedProjectsDir(
    input.dataDir ?? resolveDataDir(),
  );
  if (isDefault) {
    fs.mkdirSync(allowedDir, { recursive: true });
  } else if (!fs.existsSync(allowedDir)) {
    throw new Error(`DESIGNMD_ALLOWED_PROJECTS_DIR does not exist: ${allowedDir}`);
  }
  const allowedReal = fs.realpathSync(allowedDir);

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
  if (!isPathInsideDir(allowedReal, parentReal)) {
    throw new Error(
      `Access denied: target directory "${parentReal}" is outside allowed directory "${allowedReal}".`,
    );
  }

  const finalPath = path.join(parentReal, filename);
  const tmpPath = path.join(parentReal, `.${filename}.tmp.${process.pid}.${Date.now()}`);
  fs.writeFileSync(tmpPath, input.content, 'utf8');
  fs.renameSync(tmpPath, finalPath);

  return { writtenPath: finalPath };
}
