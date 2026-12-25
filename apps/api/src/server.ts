import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { closeDb, getDb, runMigrations, type DbInstance } from '@moodmd/db';
import { ensureDataDirs, resolveAllowedProjectsDir, sweepOrphanedFiles } from '@moodmd/core';
import { logger } from '@moodmd/shared';
import { registerEventRoutes } from './events.js';
import { registerBoardRoutes } from './routes/boards.js';
import { registerAssetRoutes } from './routes/assets.js';
import { registerNoteRoutes } from './routes/notes.js';
import { registerFontRoutes } from './routes/fonts.js';
import { registerVersionRoutes } from './routes/versions.js';
import { registerBackupRoutes } from './routes/backup.js';

const rawPort = process.env.DESIGNMD_API_PORT;
const PORT = rawPort !== undefined && rawPort !== '' ? Number(rawPort) : 4100;
const HOST = '127.0.0.1';
const SESSION_TOKEN = process.env.MOODMD_SESSION_TOKEN?.trim() || '';

// Proxy forwards every call to the current active SQLite handle so POST /api/restore can swap app.db cleanly.
const dbProxy = new Proxy({} as DbInstance, {
  get(_target, prop) {
    const active = getDb();
    const val = Reflect.get(active, prop);
    return typeof val === 'function' ? val.bind(active) : val;
  },
});

async function main() {
  ensureDataDirs();
  const db = getDb();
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
      fileSize: 100 * 1024 * 1024,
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

  let boundPort = PORT;
  app.addHook('onRequest', async (request, reply) => {
    const hostHeader = (request.headers.host || '').toLowerCase();
    const validHosts = new Set([
      `127.0.0.1:${boundPort}`,
      `localhost:${boundPort}`,
      '127.0.0.1:5173',
      'localhost:5173',
    ]);
    if (hostHeader && !validHosts.has(hostHeader)) {
      return reply.status(403).send({ error: 'Forbidden Host header' });
    }
    const originHeader = request.headers.origin;
    if (originHeader) {
      try {
        const u = new URL(originHeader);
        if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') {
          return reply.status(403).send({ error: 'Cross-origin request rejected' });
        }
      } catch {
        return reply.status(403).send({ error: 'Invalid Origin header' });
      }
    }
  });

  app.get('/api/health', async () => ({
    ok: true,
    port: boundPort,
    sessionProtected: Boolean(SESSION_TOKEN),
    allowedProjectsDir: resolveAllowedProjectsDir().dir,
  }));

  const stopEvents = registerEventRoutes(app, dbProxy);
  registerBoardRoutes(app, dbProxy);
  registerAssetRoutes(app, dbProxy);
  registerNoteRoutes(app, dbProxy);
  registerFontRoutes(app, dbProxy);
  registerVersionRoutes(app, dbProxy);
  registerBackupRoutes(app, dbProxy);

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
    closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ port: PORT, host: HOST });
  const addr = app.server.address();
  if (addr && typeof addr === 'object') {
    boundPort = addr.port;
  }
  process.stdout.write(`MOODMD_READY:${JSON.stringify({ port: boundPort })}\n`);
  logger.info(`MoodMD API listening on http://${HOST}:${boundPort}`);
}

main().catch((err) => {
  logger.error('Fatal API error', { error: (err as Error).message });
  process.exit(1);
});
