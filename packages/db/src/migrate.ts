import fs from 'node:fs';
import path from 'node:path';
import type { DbInstance } from './client.js';

const TARGET_VERSION = 3;

export function runMigrations(db: DbInstance): number {
  const currentVersion = db.pragma('user_version', { simple: true }) as number;
  if (currentVersion > 0 && currentVersion < TARGET_VERSION && db.name && db.name !== ':memory:') {
    const bakPath = path.join(path.dirname(db.name), `app.db.pre-v${currentVersion}.bak`);
    const tmpBak = `${bakPath}.tmp`;
    if (fs.existsSync(tmpBak)) fs.unlinkSync(tmpBak);
    const escaped = tmpBak.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
    fs.renameSync(tmpBak, bakPath);
  }

  if (currentVersion < 1) {
    const schemaPath = new URL('./schema.sql', import.meta.url);
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    db.transaction(() => {
      db.exec(schemaSql);
      db.pragma(`user_version = ${TARGET_VERSION}`);
    })();
    return TARGET_VERSION;
  }

  if (currentVersion < 2) {
    const cols = db.prepare('PRAGMA table_info(assets)').all() as Array<{ name: string }>;
    const names = new Set(cols.map((c) => c.name));
    db.transaction(() => {
      if (!names.has('original_rel_path')) {
        db.exec('ALTER TABLE assets ADD COLUMN original_rel_path TEXT');
      }
      if (!names.has('crop_rect_json')) {
        db.exec('ALTER TABLE assets ADD COLUMN crop_rect_json TEXT');
      }
      db.pragma('user_version = 2');
    })();
  }

  if (currentVersion < 3) {
    const boardCols = db.prepare('PRAGMA table_info(boards)').all() as Array<{ name: string }>;
    const boardColNames = new Set(boardCols.map((c) => c.name));
    const versionCols = db.prepare('PRAGMA table_info(versions)').all() as Array<{ name: string }>;
    const versionColNames = new Set(versionCols.map((c) => c.name));

    db.transaction(() => {
      if (!boardColNames.has('target_platforms')) {
        db.exec(
          "ALTER TABLE boards ADD COLUMN target_platforms TEXT NOT NULL DEFAULT 'web' CHECK (target_platforms IN ('web', 'mobile', 'both'))",
        );
      }
      if (!versionColNames.has('canvas_hash')) {
        db.exec("ALTER TABLE versions ADD COLUMN canvas_hash TEXT NOT NULL DEFAULT ''");
      }
      if (!versionColNames.has('design_md_web')) {
        db.exec('ALTER TABLE versions ADD COLUMN design_md_web TEXT');
      }
      if (!versionColNames.has('design_md_mobile')) {
        db.exec('ALTER TABLE versions ADD COLUMN design_md_mobile TEXT');
      }
      db.exec(`
        UPDATE versions
        SET
          canvas_hash = CASE WHEN canvas_hash = '' THEN input_hash ELSE canvas_hash END,
          design_md_web = CASE
            WHEN design_md_web IS NULL AND design_md IS NOT NULL AND design_md != '' THEN design_md
            ELSE design_md_web
          END
      `);
      db.pragma('user_version = 3');
    })();
  }

  return db.pragma('user_version', { simple: true }) as number;
}
