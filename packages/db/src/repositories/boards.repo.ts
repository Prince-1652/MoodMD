import { ulid } from 'ulid';
import type { Board, BoardDetail, BoardSummary, TargetPlatforms } from '@moodmd/shared';
import type { DbInstance } from '../client.js';
import { listAssetsByBoard } from './assets.repo.js';
import { listNotesByBoard } from './notes.repo.js';
import { listFontsByBoard } from './fonts.repo.js';
import { listVersionsByBoard } from './versions.repo.js';

export class BoardConflictError extends Error {
  readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'BoardConflictError';
  }
}

export function slugifyBoardName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'board';
}

function assertUniqueBoardNameAndSlug(
  db: DbInstance,
  name: string,
  slug: string,
  excludeId?: string,
): void {
  const nameRow = (
    excludeId
      ? db
          .prepare('SELECT id FROM boards WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND id != ?')
          .get(name, excludeId)
      : db.prepare('SELECT id FROM boards WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))').get(name)
  ) as { id: string } | undefined;
  if (nameRow) {
    throw new BoardConflictError(`A moodboard named "${name.trim()}" already exists.`);
  }

  const slugRow = (
    excludeId
      ? db.prepare('SELECT id FROM boards WHERE slug = ? AND id != ?').get(slug, excludeId)
      : db.prepare('SELECT id FROM boards WHERE slug = ?').get(slug)
  ) as { id: string } | undefined;
  if (slugRow) {
    throw new BoardConflictError(`A moodboard with slug "${slug}" already exists.`);
  }
}

export function listBoards(db: DbInstance): BoardSummary[] {
  return db
    .prepare(
      `SELECT
        b.*,
        (SELECT COUNT(*) FROM assets a WHERE a.board_id = b.id) AS asset_count,
        (SELECT COUNT(*) FROM notes n WHERE n.board_id = b.id) AS note_count,
        (SELECT COUNT(*) FROM fonts f WHERE f.board_id = b.id) AS font_count,
        (SELECT COUNT(*) FROM versions v WHERE v.board_id = b.id) AS version_count,
        (SELECT v.version FROM versions v WHERE v.id = b.active_version_id) AS active_version_number,
        (SELECT MAX(v.version) FROM versions v WHERE v.board_id = b.id) AS latest_version_number,
        (SELECT v.preview_tokens_json FROM versions v WHERE v.id = b.active_version_id) AS active_preview_tokens_json
      FROM boards b
      ORDER BY b.updated_at DESC`,
    )
    .all() as BoardSummary[];
}

export function getBoardById(db: DbInstance, id: string): Board | null {
  return (db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as Board | undefined) ?? null;
}

export function getBoardBySlug(db: DbInstance, slug: string): Board | null {
  return (db.prepare('SELECT * FROM boards WHERE slug = ?').get(slug) as Board | undefined) ?? null;
}

export function getBoardDetail(db: DbInstance, id: string): BoardDetail | null {
  const board = getBoardById(db, id);
  if (!board) return null;
  return {
    board,
    assets: listAssetsByBoard(db, id),
    notes: listNotesByBoard(db, id),
    fonts: listFontsByBoard(db, id),
    versions: listVersionsByBoard(db, id),
  };
}

export function createBoard(
  db: DbInstance,
  input: { name: string; slug?: string; description?: string; target_platforms?: TargetPlatforms },
): Board {
  const now = Date.now();
  const id = ulid();
  const cleanName = input.name.trim();
  const slug = input.slug ? slugifyBoardName(input.slug) : slugifyBoardName(cleanName);
  assertUniqueBoardNameAndSlug(db, cleanName, slug);
  const description = input.description ?? '';
  const targetPlatforms = input.target_platforms ?? 'web';

  db.prepare(
    `INSERT INTO boards (id, slug, name, description, target_platforms, active_version_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
  ).run(id, slug, cleanName, description, targetPlatforms, now, now);

  return getBoardById(db, id)!;
}

export function updateBoard(
  db: DbInstance,
  id: string,
  patch: {
    name?: string;
    slug?: string;
    description?: string;
    target_platforms?: TargetPlatforms;
    active_version_id?: string | null;
  },
): Board | null {
  const existing = getBoardById(db, id);
  if (!existing) return null;

  const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
  const nextSlug =
    patch.slug !== undefined ? slugifyBoardName(patch.slug) : existing.slug;
  if (patch.name !== undefined || patch.slug !== undefined) {
    assertUniqueBoardNameAndSlug(db, nextName, nextSlug, id);
  }
  const nextDescription = patch.description !== undefined ? patch.description : existing.description;
  const nextTargetPlatforms =
    patch.target_platforms !== undefined ? patch.target_platforms : existing.target_platforms;
  const nextActiveVersionId =
    patch.active_version_id !== undefined ? patch.active_version_id : existing.active_version_id;
  const now = Date.now();

  db.prepare(
    `UPDATE boards
     SET name = ?, slug = ?, description = ?, target_platforms = ?, active_version_id = ?, updated_at = ?
     WHERE id = ?`,
  ).run(nextName, nextSlug, nextDescription, nextTargetPlatforms, nextActiveVersionId, now, id);

  return getBoardById(db, id);
}

export function touchBoard(db: DbInstance, boardId: string): void {
  db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(Date.now(), boardId);
}

export function deleteBoard(db: DbInstance, id: string): boolean {
  const res = db.prepare('DELETE FROM boards WHERE id = ?').run(id);
  return res.changes > 0;
}
