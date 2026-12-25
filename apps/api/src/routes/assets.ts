import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  deleteAsset,
  getAssetById,
  getBoardById,
  updateAsset,
  type DbInstance,
} from '@moodmd/db';
import { cropImageAsset, removeStoredFile, resolveDataDir, saveImageAsset } from '@moodmd/core';
import { CropAssetSchema, UpdateAssetSchema } from '@moodmd/shared';

function parseOptNum(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

export function registerAssetRoutes(app: FastifyInstance, db: DbInstance): void {
  app.post<{ Params: { id: string }; Querystring: { filename?: string } }>(
    '/api/boards/:id/assets',
    async (request, reply) => {
      const board = getBoardById(db, request.params.id);
      if (!board) {
        return reply.status(404).send({ error: 'Board not found' });
      }

      let buffer: Buffer | undefined;
      let filename = 'image.png';
      let notes = '';
      let canvas_x: number | undefined;
      let canvas_y: number | undefined;
      let canvas_w: number | undefined;
      let canvas_h: number | undefined;

      if (request.isMultipart()) {
        const parts = request.parts();
        for await (const part of parts) {
          if (part.type === 'file') {
            filename = part.filename || filename;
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
      } else if (Buffer.isBuffer(request.body)) {
        buffer = request.body;
        const headerName = request.headers['x-filename'];
        const rawName = Array.isArray(headerName) ? headerName[0] : headerName;
        filename = request.query.filename || rawName || 'pasted-image.png';
      }

      if (!buffer || buffer.length === 0) {
        return reply.status(400).send({ error: 'No image payload provided' });
      }

      try {
        const asset = await saveImageAsset(db, {
          board_id: board.id,
          filename,
          buffer,
          notes,
          canvas_x,
          canvas_y,
          canvas_w,
          canvas_h,
        });
        return reply.status(201).send(asset);
      } catch (err) {
        return reply.status(400).send({ error: (err as Error).message });
      }
    },
  );

  app.get<{ Params: { assetId: string } }>('/api/assets/:assetId/file', async (request, reply) => {
    const asset = getAssetById(db, request.params.assetId);
    if (!asset) {
      return reply.status(404).send({ error: 'Asset not found' });
    }
    const absPath = path.join(resolveDataDir(), asset.rel_path);
    if (!fs.existsSync(absPath)) {
      return reply.status(404).send({ error: 'Asset file missing on disk' });
    }
    reply.header('Content-Type', asset.mime_type);
    reply.header('Cache-Control', 'public, max-age=31536000, immutable');
    return reply.send(fs.createReadStream(absPath));
  });

  app.get<{ Params: { assetId: string } }>('/api/assets/:assetId/original', async (request, reply) => {
    const asset = getAssetById(db, request.params.assetId);
    if (!asset) {
      return reply.status(404).send({ error: 'Asset not found' });
    }
    const relPath = asset.original_rel_path || asset.rel_path;
    const absPath = path.join(resolveDataDir(), relPath);
    if (!fs.existsSync(absPath)) {
      return reply.status(404).send({ error: 'Original asset file missing on disk' });
    }
    reply.header('Content-Type', asset.mime_type);
    reply.header('Cache-Control', 'public, max-age=31536000, immutable');
    return reply.send(fs.createReadStream(absPath));
  });

  app.post<{ Params: { assetId: string } }>('/api/assets/:assetId/crop', async (request, reply) => {
    const parsed = CropAssetSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    try {
      const updated = await cropImageAsset(db, request.params.assetId, parsed.data);
      if (!updated) {
        return reply.status(404).send({ error: 'Asset not found' });
      }
      return updated;
    } catch (err) {
      return reply.status(400).send({ error: (err as Error).message });
    }
  });

  app.patch<{ Params: { assetId: string } }>('/api/assets/:assetId', async (request, reply) => {
    const parsed = UpdateAssetSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const updated = updateAsset(db, request.params.assetId, parsed.data);
    if (!updated) {
      return reply.status(404).send({ error: 'Asset not found' });
    }
    return updated;
  });

  app.delete<{ Params: { assetId: string } }>('/api/assets/:assetId', async (request, reply) => {
    const deleted = deleteAsset(db, request.params.assetId);
    if (!deleted) {
      return reply.status(404).send({ error: 'Asset not found' });
    }
    removeStoredFile(deleted.rel_path);
    if (deleted.original_rel_path) {
      removeStoredFile(deleted.original_rel_path);
    }
    return { deleted: true };
  });
}
