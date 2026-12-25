import { ulid } from 'ulid';
import type { FontAsset } from '@moodmd/shared';
import type { DbInstance } from '../client.js';
import { getMaxZIndex } from './assets.repo.js';

export function listFontsByBoard(db: DbInstance, boardId: string): FontAsset[] {
  return db
    .prepare('SELECT * FROM fonts WHERE board_id = ? ORDER BY z_index ASC, created_at ASC')
    .all(boardId) as FontAsset[];
}

export function getFontById(db: DbInstance, id: string): FontAsset | null {
  return (db.prepare('SELECT * FROM fonts WHERE id = ?').get(id) as FontAsset | undefined) ?? null;
}

export function listAllFontRelPaths(db: DbInstance): string[] {
  const rows = db.prepare('SELECT rel_path FROM fonts').all() as Array<{ rel_path: string }>;
  return rows.map((r) => r.rel_path);
}

export function createFont(
  db: DbInstance,
  input: {
    id?: string;
    board_id: string;
    filename: string;
    font_family: string;
    rel_path: string;
    mime_type: string;
    file_hash: string;
    canvas_x?: number;
    canvas_y?: number;
    canvas_w?: number;
    canvas_h?: number;
    z_index?: number;
    notes?: string;
  },
): FontAsset {
  const now = Date.now();
  const id = input.id ?? ulid();
  const zIndex = input.z_index ?? getMaxZIndex(db, input.board_id) + 1;

  db.transaction(() => {
    db.prepare(
      `INSERT INTO fonts (
        id, board_id, filename, font_family, rel_path, mime_type, file_hash,
        canvas_x, canvas_y, canvas_w, canvas_h, z_index, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.board_id,
      input.filename,
      input.font_family,
      input.rel_path,
      input.mime_type,
      input.file_hash,
      input.canvas_x ?? 0,
      input.canvas_y ?? 0,
      input.canvas_w ?? 420,
      input.canvas_h ?? 180,
      zIndex,
      input.notes ?? '',
      now,
    );
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(now, input.board_id);
  })();

  return getFontById(db, id)!;
}

export function updateFont(
  db: DbInstance,
  id: string,
  patch: {
    canvas_x?: number;
    canvas_y?: number;
    canvas_w?: number;
    canvas_h?: number;
    z_index?: number;
    notes?: string;
  },
): FontAsset | null {
  const existing = getFontById(db, id);
  if (!existing) return null;

  const now = Date.now();
  db.transaction(() => {
    db.prepare(
      `UPDATE fonts
       SET canvas_x = ?, canvas_y = ?, canvas_w = ?, canvas_h = ?, z_index = ?, notes = ?
       WHERE id = ?`,
    ).run(
      patch.canvas_x ?? existing.canvas_x,
      patch.canvas_y ?? existing.canvas_y,
      patch.canvas_w ?? existing.canvas_w,
      patch.canvas_h ?? existing.canvas_h,
      patch.z_index ?? existing.z_index,
      patch.notes ?? existing.notes,
      id,
    );
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(now, existing.board_id);
  })();

  return getFontById(db, id);
}

export function deleteFont(db: DbInstance, id: string): FontAsset | null {
  const existing = getFontById(db, id);
  if (!existing) return null;

  db.transaction(() => {
    db.prepare('DELETE FROM fonts WHERE id = ?').run(id);
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(Date.now(), existing.board_id);
  })();

  return existing;
}
