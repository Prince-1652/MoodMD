import { restoreBackupZip, resolveDataDir } from '../packages/core/dist/index.js';

const zipArg = process.argv[2];
if (!zipArg) {
  console.error('Usage: pnpm restore <path-to-backup.zip>');
  process.exit(1);
}

const dataDir = resolveDataDir();
await restoreBackupZip(zipArg, dataDir);
console.log(`Restored backup into ${dataDir}`);
