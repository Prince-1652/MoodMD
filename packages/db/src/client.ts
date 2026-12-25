import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

export type DbInstance = Database.Database;

const DEFAULT_DATA_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'data',
);

export function resolveDbDataDir(): string {
  const envDir = process.env.DESIGNMD_DATA_DIR?.trim();
  return envDir ? path.resolve(envDir) : DEFAULT_DATA_DIR;
}

const openConnections = new Map<string, DbInstance>();

export function openDb(dataDir = resolveDbDataDir()): DbInstance {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'app.db');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  return db;
}

export function getDb(dataDir = resolveDbDataDir()): DbInstance {
  const dbPath = path.join(dataDir, 'app.db');
  const existing = openConnections.get(dbPath);
  if (existing && existing.open) {
    return existing;
  }
  const db = openDb(dataDir);
  openConnections.set(dbPath, db);
  return db;
}

export function closeDb(dataDir = resolveDbDataDir()): void {
  const dbPath = path.join(dataDir, 'app.db');
  const existing = openConnections.get(dbPath);
  if (existing) {
    if (existing.open) existing.close();
    openConnections.delete(dbPath);
  }
}

export function getDataVersion(db: DbInstance): number {
  return db.pragma('data_version', { simple: true }) as number;
}
