import { ulid } from 'ulid';
import type { DesignVersion } from '@moodmd/shared';
import type { DbInstance } from '../client.js';

export function listVersionsByBoard(db: DbInstance, boardId: string): DesignVersion[] {
  return db
    .prepare('SELECT * FROM versions WHERE board_id = ? ORDER BY version DESC')
    .all(boardId) as DesignVersion[];
}

export function getVersionById(db: DbInstance, id: string): DesignVersion | null {
  return (db.prepare('SELECT * FROM versions WHERE id = ?').get(id) as DesignVersion | undefined) ?? null;
}

export function getVersionByNumber(
  db: DbInstance,
  boardId: string,
  version: number,
): DesignVersion | null {
  return (
    (db
      .prepare('SELECT * FROM versions WHERE board_id = ? AND version = ?')
      .get(boardId, version) as DesignVersion | undefined) ?? null
  );
}

export function getLatestVersion(db: DbInstance, boardId: string): DesignVersion | null {
  return (
    (db
      .prepare('SELECT * FROM versions WHERE board_id = ? ORDER BY version DESC LIMIT 1')
      .get(boardId) as DesignVersion | undefined) ?? null
  );
}

export function createVersion(
  db: DbInstance,
  input: {
    board_id: string;
    parent_version_id?: string | null;
    input_hash?: string;
    canvas_hash?: string;
    design_md?: string;
    design_md_web?: string | null;
    design_md_mobile?: string | null;
    preview_tokens_json: string;
    synthesis_summary?: string;
    feedback_note?: string;
  },
): DesignVersion {
  const id = ulid();
  const now = Date.now();
  const canvasHash = input.canvas_hash ?? input.input_hash ?? '';
  const designMdWeb = input.design_md_web ?? null;
  const designMdMobile = input.design_md_mobile ?? null;
  const legacyDesignMd = input.design_md ?? designMdWeb ?? designMdMobile ?? '';

  db.transaction(() => {
    const row = db
      .prepare('SELECT COALESCE(MAX(version), 0) AS max_ver FROM versions WHERE board_id = ?')
      .get(input.board_id) as { max_ver: number };
    const nextVersion = row.max_ver + 1;

    db.prepare(
      `INSERT INTO versions (
        id, board_id, version, parent_version_id, input_hash, canvas_hash,
        design_md, design_md_web, design_md_mobile,
        preview_tokens_json, synthesis_summary, feedback_note, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.board_id,
      nextVersion,
      input.parent_version_id ?? null,
      canvasHash,
      canvasHash,
      legacyDesignMd,
      designMdWeb,
      designMdMobile,
      input.preview_tokens_json,
      input.synthesis_summary ?? '',
      input.feedback_note ?? '',
      now,
    );

    db.prepare('UPDATE boards SET active_version_id = ?, updated_at = ? WHERE id = ?').run(
      id,
      now,
      input.board_id,
    );
  })();

  return getVersionById(db, id)!;
}

export function upgradeVersionTheme(
  db: DbInstance,
  versionId: string,
  patch: {
    preview_tokens_json: string;
    design_md_web?: string;
    design_md_mobile?: string;
  },
): DesignVersion | null {
  const existing = getVersionById(db, versionId);
  if (!existing) return null;

  const nextWeb = patch.design_md_web !== undefined ? patch.design_md_web : existing.design_md_web;
  const nextMobile =
    patch.design_md_mobile !== undefined ? patch.design_md_mobile : existing.design_md_mobile;
  const nextLegacy = nextWeb ?? nextMobile ?? existing.design_md ?? '';
  const now = Date.now();

  db.transaction(() => {
    db.prepare(
      `UPDATE versions
       SET preview_tokens_json = ?, design_md_web = ?, design_md_mobile = ?, design_md = ?
       WHERE id = ?`,
    ).run(patch.preview_tokens_json, nextWeb, nextMobile, nextLegacy, versionId);
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(now, existing.board_id);
  })();

  return getVersionById(db, versionId);
}

export function attachDerivedPlatform(
  db: DbInstance,
  versionId: string,
  patch: {
    design_md_web?: string;
    design_md_mobile?: string;
  },
): DesignVersion | null {
  const existing = getVersionById(db, versionId);
  if (!existing) return null;

  const nextWeb = patch.design_md_web !== undefined ? patch.design_md_web : existing.design_md_web;
  const nextMobile =
    patch.design_md_mobile !== undefined ? patch.design_md_mobile : existing.design_md_mobile;
  const nextLegacy = existing.design_md || nextWeb || nextMobile || '';
  const now = Date.now();

  db.transaction(() => {
    db.prepare(
      `UPDATE versions
       SET design_md_web = ?, design_md_mobile = ?, design_md = ?
       WHERE id = ?`,
    ).run(nextWeb, nextMobile, nextLegacy, versionId);
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(now, existing.board_id);
  })();

  return getVersionById(db, versionId);
}

export function updateVersionFeedback(
  db: DbInstance,
  versionId: string,
  feedbackNote: string,
): DesignVersion | null {
  const existing = getVersionById(db, versionId);
  if (!existing) return null;

  const now = Date.now();
  db.transaction(() => {
    db.prepare('UPDATE versions SET feedback_note = ? WHERE id = ?').run(feedbackNote, versionId);
    db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(now, existing.board_id);
  })();

  return getVersionById(db, versionId);
}
