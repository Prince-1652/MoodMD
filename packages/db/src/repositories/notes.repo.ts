import { ulid } from 'ulid';
import type { Note } from '@moodmd/shared';
import type { DbInstance } from '../client.js';
import { getMaxZIndex } from './assets.repo.js';

export function listNotesByBoard(db: DbInstance, boardId: string): Note[] {
  return db
    .prepare('SELECT * FROM notes WHERE board_id = ? ORDER BY z_index ASC, created_at ASC')
    .all(boardId) as Note[];
}

export function getNoteById(db: DbInstance, id: string): Note | null {
  return (db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as Note | undefined) ?? null;
}

export function createNote(
  db: DbInstance,
  input: {
    board_id: string;
    content?: string;
    canvas_x?: number;
    canvas_y?: number;
    canvas_w?: number;
    canvas_h?: number;
    z_index?: number;
  },
): Note {
  const now = Date.now();
  const id = ulid();
  const zIndex = input.z_index ?? getMaxZIndex(db, input.board_id) + 1;

  db.transaction(() => {
    db.prepare(
      `INSERT INTO notes (
        id, board_id, content, canvas_x, canvas_y, canvas_w, canvas_h, z_index, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.board_id,
      input.content ?? '',
      input.canvas_x ?? 0,
      input.canvas_y ?? 0,
      input.canvas_w ?? 260,
      input.canvas_h ?? 160,
      zIndex,
      now,
      now,
    );
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(now, input.board_id);
  })();

  return getNoteById(db, id)!;
}

export function updateNote(
  db: DbInstance,
  id: string,
  patch: {
    content?: string;
    canvas_x?: number;
    canvas_y?: number;
    canvas_w?: number;
    canvas_h?: number;
    z_index?: number;
  },
): Note | null {
  const existing = getNoteById(db, id);
  if (!existing) return null;

  const now = Date.now();
  db.transaction(() => {
    db.prepare(
      `UPDATE notes
       SET content = ?, canvas_x = ?, canvas_y = ?, canvas_w = ?, canvas_h = ?, z_index = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      patch.content ?? existing.content,
      patch.canvas_x ?? existing.canvas_x,
      patch.canvas_y ?? existing.canvas_y,
      patch.canvas_w ?? existing.canvas_w,
      patch.canvas_h ?? existing.canvas_h,
      patch.z_index ?? existing.z_index,
      now,
      id,
    );
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(now, existing.board_id);
  })();

  return getNoteById(db, id);
}

export function deleteNote(db: DbInstance, id: string): boolean {
  const existing = getNoteById(db, id);
  if (!existing) return false;

  db.transaction(() => {
    db.prepare('DELETE FROM notes WHERE id = ?').run(id);
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(Date.now(), existing.board_id);
  })();

  return true;
}
