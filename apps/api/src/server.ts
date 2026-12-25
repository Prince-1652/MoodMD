import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { closeDb, openDb, runMigrations } from '@moodmd/db';
import { ensureDataDirs, resolveAllowedProjectsDir, sweepOrphanedFiles } from '@moodmd/core';
import { logger } from '@moodmd/shared';
import { registerEventRoutes } from './events.js';
import { registerBoardRoutes } from './routes/boards.js';
import { registerAssetRoutes } from './routes/assets.js';
import { registerNoteRoutes } from './routes/notes.js';
import { registerFontRoutes } from './routes/fonts.js';
import { registerVersionRoutes } from './routes/versions.js';
import { registerBackupRoutes } from './routes/backup.js';

const PORT = Number(process.env.DESIGNMD_API_PORT || 4100);
const HOST = '127.0.0.1';

async function main() {
  ensureDataDirs();
  const db = openDb();
  runMigrations(db);
  const swept = sweepOrphanedFiles(db);
  if (swept.removedFiles > 0 || swept.removedDirs > 0) {
    logger.info('Swept orphaned files on startup', swept);
  }

  const app = Fastify({ logger: false });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      try {
        const u = new URL(origin);
        if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') {
          return cb(null, true);
        }
      } catch {
        // invalid origin
      }
      cb(new Error('Origin not allowed'), false);
    },
  });

  await app.register(multipart, {
    limits: {
      fileSize: 25 * 1024 * 1024,
      files: 10,
    },
  });

  app.addContentTypeParser(/^image\/.*/, { parseAs: 'buffer' }, (_req, body, done) => {
    done(null, body);
  });

  // Allow empty PowerShell Invoke-WebRequest -Method Post without 415
  app.addContentTypeParser('application/x-www-form-urlencoded', (_req, payload, done) => {
    payload.resume();
    payload.on('end', () => done(null, {}));
  });

  app.get('/api/health', async () => ({
    ok: true,
    allowedProjectsDir: resolveAllowedProjectsDir().dir,
  }));

  const stopEvents = registerEventRoutes(app, db);
  registerBoardRoutes(app, db);
  registerAssetRoutes(app, db);
  registerNoteRoutes(app, db);
  registerFontRoutes(app, db);
  registerVersionRoutes(app, db);
  registerBackupRoutes(app, db);

  const webDistDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    '..',
    'web',
    'dist',
  );
  if (fs.existsSync(webDistDir)) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
    });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api')) {
        return reply.status(404).send({ error: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  const shutdown = async () => {
    stopEvents();
    await app.close();
    db.close();
    closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ port: PORT, host: HOST });
  logger.info(`MoodMD API listening on http://${HOST}:${PORT}`);
}

main().catch((err) => {
  logger.error('Fatal API error', { error: (err as Error).message });
  process.exit(1);
});
