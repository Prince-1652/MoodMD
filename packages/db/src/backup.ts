import fs from 'node:fs';
import Database from 'better-sqlite3';
import type { DbInstance } from './client.js';

const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'utf8');

export async function backupDatabase(db: DbInstance, destPath: string): Promise<void> {
  await db.backup(destPath);
}

// Restores via SQLite's online backup API so WAL readers (like MCP) do not block with EBUSY on Windows.
export async function restoreDatabaseFile(stagedDbPath: string, targetDbPath: string): Promise<void> {
  const src = new Database(stagedDbPath, { readonly: true });
  try {
    await src.backup(targetDbPath);
  } finally {
    src.close();
  }
}

export function validateSqliteFile(filePath: string): { boardsRestored: number } {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, header, 0, 16, 0);
    if (bytesRead < 16 || !header.equals(SQLITE_MAGIC)) {
      throw new Error('Invalid backup archive: app.db is not a valid SQLite database');
    }
  } finally {
    fs.closeSync(fd);
  }

  const checkDb = new Database(filePath, { readonly: true });
  try {
    const integrity = checkDb.pragma('integrity_check', { simple: true }) as string;
    if (integrity !== 'ok') {
      throw new Error(`Invalid backup archive: SQLite integrity check failed (${integrity})`);
    }
    const tableRow = checkDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'boards'")
      .get() as { name: string } | undefined;
    if (!tableRow) {
      throw new Error('Invalid backup archive: missing boards table in app.db');
    }
    const countRow = checkDb.prepare('SELECT COUNT(*) AS cnt FROM boards').get() as { cnt: number };
    return { boardsRestored: countRow.cnt };
  } finally {
    checkDb.close();
  }
}
