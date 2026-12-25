import { PassThrough } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import type { DbInstance } from '@moodmd/db';
import { createBackupZip } from '@moodmd/core';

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
}
