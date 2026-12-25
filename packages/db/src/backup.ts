import type { DbInstance } from './client.js';

export async function backupDatabase(db: DbInstance, destPath: string): Promise<void> {
  await db.backup(destPath);
}
