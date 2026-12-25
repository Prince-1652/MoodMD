import type { FastifyInstance } from 'fastify';
import {
  createNote,
  deleteNote,
  getBoardById,
  updateNote,
  type DbInstance,
} from '@moodmd/db';
import { CreateNoteSchema, UpdateNoteSchema } from '@moodmd/shared';

export function registerNoteRoutes(app: FastifyInstance, db: DbInstance): void {
  app.post<{ Params: { id: string } }>('/api/boards/:id/notes', async (request, reply) => {
    const board = getBoardById(db, request.params.id);
    if (!board) {
      return reply.status(404).send({ error: 'Board not found' });
    }
    const parsed = CreateNoteSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const note = createNote(db, { board_id: board.id, ...parsed.data });
    return reply.status(201).send(note);
  });

  app.patch<{ Params: { noteId: string } }>('/api/notes/:noteId', async (request, reply) => {
    const parsed = UpdateNoteSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const updated = updateNote(db, request.params.noteId, parsed.data);
    if (!updated) {
      return reply.status(404).send({ error: 'Note not found' });
    }
    return updated;
  });

  app.delete<{ Params: { noteId: string } }>('/api/notes/:noteId', async (request, reply) => {
    const ok = deleteNote(db, request.params.noteId);
    if (!ok) {
      return reply.status(404).send({ error: 'Note not found' });
    }
    return { deleted: true };
  });
}
