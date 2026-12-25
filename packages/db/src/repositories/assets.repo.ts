import { ulid } from 'ulid';
import type { Asset } from '@moodmd/shared';
import type { DbInstance } from '../client.js';

export function listAssetsByBoard(db: DbInstance, boardId: string): Asset[] {
  return db
    .prepare('SELECT * FROM assets WHERE board_id = ? ORDER BY z_index ASC, created_at ASC')
    .all(boardId) as Asset[];
}

export function getAssetById(db: DbInstance, id: string): Asset | null {
  return (db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Asset | undefined) ?? null;
}

export function listAllAssetRelPaths(db: DbInstance): string[] {
  const rows = db
    .prepare('SELECT rel_path, original_rel_path FROM assets')
    .all() as Array<{ rel_path: string; original_rel_path: string | null }>;
  const paths: string[] = [];
  for (const r of rows) {
    paths.push(r.rel_path);
    if (r.original_rel_path) paths.push(r.original_rel_path);
  }
  return paths;
}

export function getMaxZIndex(db: DbInstance, boardId: string): number {
  const row = db
    .prepare(
      `SELECT MAX(z) AS max_z FROM (
        SELECT z_index AS z FROM assets WHERE board_id = ?
        UNION ALL
        SELECT z_index AS z FROM notes WHERE board_id = ?
        UNION ALL
        SELECT z_index AS z FROM fonts WHERE board_id = ?
      )`,
    )
    .get(boardId, boardId, boardId) as { max_z: number | null };
  return row.max_z ?? 0;
}

export function createAsset(
  db: DbInstance,
  input: {
    id?: string;
    board_id: string;
    filename: string;
    rel_path: string;
    mime_type: string;
    file_hash: string;
    width: number;
    height: number;
    canvas_x?: number;
    canvas_y?: number;
    canvas_w?: number;
    canvas_h?: number;
    z_index?: number;
    notes?: string;
  },
): Asset {
  const now = Date.now();
  const id = input.id ?? ulid();
  const zIndex = input.z_index ?? getMaxZIndex(db, input.board_id) + 1;

  db.transaction(() => {
    db.prepare(
      `INSERT INTO assets (
        id, board_id, filename, rel_path, mime_type, file_hash, width, height,
        canvas_x, canvas_y, canvas_w, canvas_h, z_index, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.board_id,
      input.filename,
      input.rel_path,
      input.mime_type,
      input.file_hash,
      input.width,
      input.height,
      input.canvas_x ?? 0,
      input.canvas_y ?? 0,
      input.canvas_w ?? 320,
      input.canvas_h ?? 240,
      zIndex,
      input.notes ?? '',
      now,
    );
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(now, input.board_id);
  })();

  return getAssetById(db, id)!;
}

export function updateAsset(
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
): Asset | null {
  const existing = getAssetById(db, id);
  if (!existing) return null;

  const now = Date.now();
  db.transaction(() => {
    db.prepare(
      `UPDATE assets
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

  return getAssetById(db, id);
}

export function updateAssetCrop(
  db: DbInstance,
  id: string,
  patch: {
    rel_path: string;
    original_rel_path: string | null;
    crop_rect_json: string | null;
    width: number;
    height: number;
    file_hash: string;
  },
): Asset | null {
  const existing = getAssetById(db, id);
  if (!existing) return null;

  const now = Date.now();
  db.transaction(() => {
    db.prepare(
      `UPDATE assets
       SET rel_path = ?, original_rel_path = ?, crop_rect_json = ?, width = ?, height = ?, file_hash = ?
       WHERE id = ?`,
    ).run(
      patch.rel_path,
      patch.original_rel_path,
      patch.crop_rect_json,
      patch.width,
      patch.height,
      patch.file_hash,
      id,
    );
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(now, existing.board_id);
  })();

  return getAssetById(db, id);
}

export function deleteAsset(db: DbInstance, id: string): Asset | null {
  const existing = getAssetById(db, id);
  if (!existing) return null;

  db.transaction(() => {
    db.prepare('DELETE FROM assets WHERE id = ?').run(id);
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(Date.now(), existing.board_id);
  })();

  return existing;
}
