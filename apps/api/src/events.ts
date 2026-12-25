import type { FastifyInstance, FastifyReply } from 'fastify';
import { getDataVersion, type DbInstance } from '@moodmd/db';
import { logger } from '@moodmd/shared';

const clients = new Set<FastifyReply>();

export function broadcastSseEvent(event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const reply of clients) {
    try {
      reply.raw.write(payload);
    } catch {
      clients.delete(reply);
    }
  }
}

export function registerEventRoutes(app: FastifyInstance, db: DbInstance): () => void {
  let lastDataVersion = getDataVersion(db);

  const pollTimer = setInterval(() => {
    try {
      const next = getDataVersion(db);
      if (next !== lastDataVersion) {
        lastDataVersion = next;
        broadcastSseEvent('db_changed', { data_version: next, ts: Date.now() });
      }
    } catch (err) {
      logger.warn('PRAGMA data_version poll failed', { error: (err as Error).message });
    }
  }, 1000);
  pollTimer.unref();

  const pingTimer = setInterval(() => {
    for (const reply of clients) {
      try {
        reply.raw.write(': keepalive\n\n');
      } catch {
        clients.delete(reply);
      }
    }
  }, 25000);
  pingTimer.unref();

  app.get('/api/events', async (request, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ data_version: lastDataVersion })}\n\n`);
    clients.add(reply);

    request.raw.on('close', () => {
      clients.delete(reply);
    });
  });

  return () => {
    clearInterval(pollTimer);
    clearInterval(pingTimer);
    for (const reply of clients) {
      try {
        reply.raw.end();
      } catch {
        // ignore
      }
    }
    clients.clear();
  };
}
