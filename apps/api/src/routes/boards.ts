import { PassThrough } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  BoardConflictError,
  createBoard,
  deleteBoard,
  getBoardById,
  getBoardDetail,
  getLatestVersion,
  getVersionById,
  listBoards,
  updateBoard,
  type DbInstance,
} from '@moodmd/db';
import { createDesignBundleZip, sweepOrphanedFiles, writeDesignMdFile } from '@moodmd/core';
import { CreateBoardSchema, UpdateBoardSchema } from '@moodmd/shared';

const WriteFileBodySchema = z.object({
  targetPath: z.string().min(1),
  versionId: z.string().min(1).optional(),
});

export function registerBoardRoutes(app: FastifyInstance, db: DbInstance): void {
  app.get('/api/boards', async () => {
    return listBoards(db);
  });

  app.post('/api/boards', async (request, reply) => {
    const parsed = CreateBoardSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    try {
      const board = createBoard(db, parsed.data);
      return reply.status(201).send(board);
    } catch (err) {
      if (err instanceof BoardConflictError) {
        return reply.status(409).send({ error: err.message });
      }
      throw err;
    }
  });

  app.get<{ Params: { id: string } }>('/api/boards/:id', async (request, reply) => {
    const detail = getBoardDetail(db, request.params.id);
    if (!detail) {
      return reply.status(404).send({ error: 'Board not found' });
    }
    return detail;
  });

  app.patch<{ Params: { id: string } }>('/api/boards/:id', async (request, reply) => {
    const parsed = UpdateBoardSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    if (parsed.data.active_version_id) {
      const ver = getVersionById(db, parsed.data.active_version_id);
      if (!ver || ver.board_id !== request.params.id) {
        return reply.status(400).send({ error: 'Invalid active_version_id for this board' });
      }
    }
    try {
      const updated = updateBoard(db, request.params.id, parsed.data);
      if (!updated) {
        return reply.status(404).send({ error: 'Board not found' });
      }
      return updated;
    } catch (err) {
      if (err instanceof BoardConflictError) {
        return reply.status(409).send({ error: err.message });
      }
      throw err;
    }
  });

  app.delete<{ Params: { id: string } }>('/api/boards/:id', async (request, reply) => {
    const ok = deleteBoard(db, request.params.id);
    if (!ok) {
      return reply.status(404).send({ error: 'Board not found' });
    }
    sweepOrphanedFiles(db);
    return { deleted: true };
  });

  app.post<{ Params: { id: string } }>('/api/boards/:id/write-file', async (request, reply) => {
    const board = getBoardById(db, request.params.id);
    if (!board) {
      return reply.status(404).send({ error: 'Board not found' });
    }

    const parsed = WriteFileBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const targetVersionId = parsed.data.versionId ?? board.active_version_id;
    const version = targetVersionId
      ? getVersionById(db, targetVersionId)
      : getLatestVersion(db, board.id);

    if (!version || version.board_id !== board.id) {
      return reply.status(400).send({ error: 'No design version available to export' });
    }

    try {
      const result = writeDesignMdFile({
        targetPath: parsed.data.targetPath,
        content: version.design_md,
      });
      return { writtenPath: result.writtenPath, version: version.version };
    } catch (err) {
      const msg = (err as Error).message;
      const status = msg.startsWith('Access denied') ? 403 : 400;
      return reply.status(status).send({ error: msg });
    }
  });

  app.get<{ Params: { id: string }; Querystring: { versionId?: string } }>(
    '/api/boards/:id/download',
    async (request, reply) => {
      const board = getBoardById(db, request.params.id);
      if (!board) {
        return reply.status(404).send({ error: 'Board not found' });
      }

      const targetVersionId = request.query.versionId ?? board.active_version_id;
      const version = targetVersionId
        ? getVersionById(db, targetVersionId)
        : getLatestVersion(db, board.id);

      if (!version || version.board_id !== board.id) {
        return reply.status(400).send({ error: 'No design version available to download' });
      }

      const webMd = version.design_md_web;
      const mobileMd = version.design_md_mobile;
      if (!webMd?.trim() || !mobileMd?.trim()) {
        return reply
          .status(400)
          .send({ error: 'Both web and mobile DESIGN.md must exist to download a bundle zip' });
      }

      const stream = new PassThrough();
      reply.header('Content-Type', 'application/zip');
      reply.header('Content-Disposition', `attachment; filename="${board.slug}-DESIGN.zip"`);
      void createDesignBundleZip(
        [
          { name: 'web/DESIGN.md', content: webMd },
          { name: 'mobile/DESIGN.md', content: mobileMd },
        ],
        stream,
      ).catch((err) => {
        stream.destroy(err as Error);
      });
      return reply.send(stream);
    },
  );
}
