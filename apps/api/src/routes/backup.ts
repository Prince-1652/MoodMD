import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { backupDatabase, closeDb, getDb, runMigrations, type DbInstance } from '@moodmd/db';
import { createBackupZip, resolveDataDir, restoreBackupZip } from '@moodmd/core';
import { broadcastSseEvent } from '../events.js';

export function registerBackupRoutes(app: FastifyInstance, db: DbInstance): void {
  const handleBackup = async (_request: unknown, reply: { header: Function; send: Function }) => {
    const stream = new PassThrough();
    const stamp = new Date().toISOString().slice(0, 10);
    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', `attachment; filename="moodmd-backup-${stamp}.zip"`);
    void createBackupZip(db, stream).catch((err) => {
      stream.destroy(err as Error);
    });
    return reply.send(stream);
  };

  app.get('/api/backup', handleBackup);
  app.post('/api/backup', handleBackup);

  app.post('/api/restore', async (request, reply) => {
    if (!request.isMultipart()) {
      return reply.status(400).send({ error: 'Expected multipart/form-data with a .zip file' });
    }
    const part = await request.file();
    if (!part) {
      return reply.status(400).send({ error: 'No backup .zip file provided' });
    }
    const buffer = await part.toBuffer();
    if (!buffer || buffer.length === 0) {
      return reply.status(400).send({ error: 'Uploaded backup file is empty' });
    }

    const tempZip = path.join(os.tmpdir(), `moodmd-upload-${process.pid}-${Date.now()}.zip`);
    fs.writeFileSync(tempZip, buffer);

    try {
      const dataDir = resolveDataDir();
      let safetyBak: string | null = null;
      const result = await restoreBackupZip(tempZip, dataDir, {
        async onBeforeSwap() {
          const activeDb = getDb(dataDir);
          safetyBak = path.join(dataDir, `pre-restore-${Date.now()}.bak`);
          await backupDatabase(activeDb, safetyBak);
          closeDb(dataDir);
        },
      });

      const reopened = getDb(dataDir);
      runMigrations(reopened);
      broadcastSseEvent('db_changed', { restored: true, ts: Date.now() });

      return reply.status(200).send({
        ok: true,
        boardsRestored: result.boardsRestored,
        safetyBackup: safetyBak ? path.basename(safetyBak) : null,
      });
    } catch (err) {
      // Ensure DB connection is reopened even if swap failed after closing
      try {
        const reopened = getDb();
        runMigrations(reopened);
      } catch {
        // leave error to return below
      }
      return reply.status(400).send({ error: (err as Error).message });
    } finally {
      try {
        fs.unlinkSync(tempZip);
      } catch {
        // ignore cleanup failure
      }
    }
  });
}
