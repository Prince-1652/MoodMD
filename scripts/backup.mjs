import path from 'node:path';
import { closeDb, openDb, runMigrations } from '../packages/db/dist/index.js';
import { createBackupZip, resolveDataDir } from '../packages/core/dist/index.js';

const dataDir = resolveDataDir();
const outArg = process.argv[2];
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outPath = outArg
  ? path.resolve(outArg)
  : path.join(dataDir, 'exports', `moodmd-backup-${stamp}.zip`);

const db = openDb(dataDir);
try {
  runMigrations(db);
  await createBackupZip(db, outPath, dataDir);
  console.log(`Backup written to ${outPath}`);
} finally {
  db.close();
  closeDb(dataDir);
}
