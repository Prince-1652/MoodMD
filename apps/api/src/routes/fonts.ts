import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  deleteFont,
  getBoardById,
  getFontById,
  updateFont,
  type DbInstance,
} from '@moodmd/db';
import { removeStoredFile, resolveDataDir, saveFontAsset } from '@moodmd/core';
import { UpdateFontSchema } from '@moodmd/shared';

function parseOptNum(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

export function registerFontRoutes(app: FastifyInstance, db: DbInstance): void {
  app.post<{ Params: { id: string } }>('/api/boards/:id/fonts', async (request, reply) => {
    const board = getBoardById(db, request.params.id);
    if (!board) {
      return reply.status(404).send({ error: 'Board not found' });
    }
    if (!request.isMultipart()) {
      return reply.status(400).send({ error: 'Expected multipart/form-data' });
    }

    let buffer: Buffer | undefined;
    let filename = '';
    let notes = '';
    let canvas_x: number | undefined;
    let canvas_y: number | undefined;
    let canvas_w: number | undefined;
    let canvas_h: number | undefined;

    for await (const part of request.parts()) {
      if (part.type === 'file') {
        filename = part.filename || '';
        buffer = await part.toBuffer();
      } else {
        const val = String(part.value ?? '');
        if (part.fieldname === 'notes') notes = val;
        else if (part.fieldname === 'canvas_x') canvas_x = parseOptNum(val);
        else if (part.fieldname === 'canvas_y') canvas_y = parseOptNum(val);
        else if (part.fieldname === 'canvas_w') canvas_w = parseOptNum(val);
        else if (part.fieldname === 'canvas_h') canvas_h = parseOptNum(val);
      }
    }

    if (!buffer || !filename) {
      return reply.status(400).send({ error: 'No font file provided' });
    }

    try {
      const font = saveFontAsset(db, {
        board_id: board.id,
        filename,
        buffer,
        notes,
        canvas_x,
        canvas_y,
        canvas_w,
        canvas_h,
      });
      return reply.status(201).send(font);
    } catch (err) {
      return reply.status(400).send({ error: (err as Error).message });
    }
  });

  app.get<{ Params: { fontId: string } }>('/api/fonts/:fontId/file', async (request, reply) => {
    const font = getFontById(db, request.params.fontId);
    if (!font) {
      return reply.status(404).send({ error: 'Font not found' });
    }
    const absPath = path.join(resolveDataDir(), font.rel_path);
    if (!fs.existsSync(absPath)) {
      return reply.status(404).send({ error: 'Font file missing on disk' });
    }
    reply.header('Content-Type', font.mime_type);
    reply.header('Cache-Control', 'public, max-age=31536000, immutable');
    return reply.send(fs.createReadStream(absPath));
  });

  app.patch<{ Params: { fontId: string } }>('/api/fonts/:fontId', async (request, reply) => {
    const parsed = UpdateFontSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const updated = updateFont(db, request.params.fontId, parsed.data);
    if (!updated) {
      return reply.status(404).send({ error: 'Font not found' });
    }
    return updated;
  });

  app.delete<{ Params: { fontId: string } }>('/api/fonts/:fontId', async (request, reply) => {
    const deleted = deleteFont(db, request.params.fontId);
    if (!deleted) {
      return reply.status(404).send({ error: 'Font not found' });
    }
    removeStoredFile(deleted.rel_path);
    return { deleted: true };
  });
}
