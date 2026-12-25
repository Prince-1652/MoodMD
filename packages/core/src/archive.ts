import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Writable } from 'node:stream';
import archiver from 'archiver';
import extractZip from 'extract-zip';
import { backupDatabase, validateSqliteFile, type DbInstance } from '@moodmd/db';
import { resolveAssetsDir, resolveDataDir, resolveFontsDir } from './paths.js';

export async function createBackupZip(
  db: DbInstance,
  output: string | Writable,
  dataDir = resolveDataDir(),
): Promise<void> {
  const tempDbPath = path.join(os.tmpdir(), `moodmd-backup-${process.pid}-${Date.now()}.db`);
  await backupDatabase(db, tempDbPath);

  try {
    await new Promise<void>((resolve, reject) => {
      const archive = archiver('zip', { zlib: { level: 6 } });
      let outStream: Writable;

      if (typeof output === 'string') {
        fs.mkdirSync(path.dirname(output), { recursive: true });
        outStream = fs.createWriteStream(output);
      } else {
        outStream = output;
      }

      outStream.on('close', () => resolve());
      outStream.on('finish', () => resolve());
      outStream.on('error', reject);
      archive.on('error', reject);

      archive.pipe(outStream);
      archive.file(tempDbPath, { name: 'app.db' });

      const assetsDir = resolveAssetsDir(dataDir);
      if (fs.existsSync(assetsDir)) {
        archive.directory(assetsDir, 'assets');
      }

      const fontsDir = resolveFontsDir(dataDir);
      if (fs.existsSync(fontsDir)) {
        archive.directory(fontsDir, 'fonts');
      }

      void archive.finalize();
    });
  } finally {
    try {
      fs.unlinkSync(tempDbPath);
    } catch {
      // ignore cleanup error
    }
  }
}

export async function createDesignBundleZip(
  files: Array<{ name: string; content: string }>,
  output: Writable,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const archive = archiver('zip', { zlib: { level: 9 } });
    output.on('close', () => resolve());
    output.on('finish', () => resolve());
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);
    for (const file of files) {
      archive.append(file.content, { name: file.name });
    }
    void archive.finalize();
  });
}

function assertSafeZipEntry(fileName: string): void {
  const normalized = fileName.replace(/\\/g, '/');
  if (
    normalized.startsWith('/') ||
    /^[a-zA-Z]:/.test(normalized) ||
    normalized.split('/').includes('..')
  ) {
    throw new Error(`Unsafe zip entry rejected (zip-slip protection): ${fileName}`);
  }
}

export async function restoreBackupZip(
  zipPath: string,
  dataDir = resolveDataDir(),
  options?: { onBeforeSwap?: () => Promise<void> | void },
): Promise<{ boardsRestored: number }> {
  const absZip = path.resolve(zipPath);
  if (!fs.existsSync(absZip)) {
    throw new Error(`Backup zip not found: ${absZip}`);
  }

  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'moodmd-restore-'));
  try {
    await extractZip(absZip, {
      dir: stagingDir,
      onEntry(entry) {
        assertSafeZipEntry(entry.fileName);
      },
    });
    const stagedDb = path.join(stagingDir, 'app.db');
    if (!fs.existsSync(stagedDb)) {
      throw new Error('Invalid backup archive: missing app.db');
    }

    const { boardsRestored } = validateSqliteFile(stagedDb);

    if (options?.onBeforeSwap) {
      await options.onBeforeSwap();
    }

    fs.mkdirSync(dataDir, { recursive: true });

    // Remove existing db and WAL/SHM sidecars; fails clearly if db is locked by a running process.
    for (const suffix of ['', '-wal', '-shm']) {
      const target = path.join(dataDir, `app.db${suffix}`);
      if (fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
        } catch (err) {
          throw new Error(
            `Cannot replace ${target} (is MoodMD API or MCP still running?): ${(err as Error).message}`,
          );
        }
      }
    }

    fs.copyFileSync(stagedDb, path.join(dataDir, 'app.db'));

    for (const folder of ['assets', 'fonts'] as const) {
      const targetDir = path.join(dataDir, folder);
      fs.rmSync(targetDir, { recursive: true, force: true });
      const stagedSub = path.join(stagingDir, folder);
      if (fs.existsSync(stagedSub)) {
        fs.cpSync(stagedSub, targetDir, { recursive: true });
      } else {
        fs.mkdirSync(targetDir, { recursive: true });
      }
    }

    return { boardsRestored };
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}
