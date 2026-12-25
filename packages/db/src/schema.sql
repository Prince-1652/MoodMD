CREATE TABLE boards (
  id                TEXT PRIMARY KEY,
  slug              TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  target_platforms  TEXT NOT NULL DEFAULT 'web' CHECK (target_platforms IN ('web', 'mobile', 'both')),
  active_version_id TEXT,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);

CREATE TABLE assets (
  id          TEXT PRIMARY KEY,
  board_id    TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  filename    TEXT NOT NULL,
  rel_path    TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  file_hash   TEXT NOT NULL,
  width       INTEGER NOT NULL,
  height      INTEGER NOT NULL,
  canvas_x    REAL NOT NULL DEFAULT 0,
  canvas_y    REAL NOT NULL DEFAULT 0,
  canvas_w    REAL NOT NULL DEFAULT 320,
  canvas_h    REAL NOT NULL DEFAULT 240,
  z_index     INTEGER NOT NULL DEFAULT 0,
  notes       TEXT NOT NULL DEFAULT '',
  original_rel_path TEXT,
  crop_rect_json    TEXT,
  created_at  INTEGER NOT NULL
);

CREATE TABLE notes (
  id          TEXT PRIMARY KEY,
  board_id    TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  content     TEXT NOT NULL DEFAULT '',
  canvas_x    REAL NOT NULL DEFAULT 0,
  canvas_y    REAL NOT NULL DEFAULT 0,
  canvas_w    REAL NOT NULL DEFAULT 260,
  canvas_h    REAL NOT NULL DEFAULT 160,
  z_index     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE fonts (
  id          TEXT PRIMARY KEY,
  board_id    TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  filename    TEXT NOT NULL,
  font_family TEXT NOT NULL,
  rel_path    TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  file_hash   TEXT NOT NULL,
  canvas_x    REAL NOT NULL DEFAULT 0,
  canvas_y    REAL NOT NULL DEFAULT 0,
  canvas_w    REAL NOT NULL DEFAULT 300,
  canvas_h    REAL NOT NULL DEFAULT 180,
  z_index     INTEGER NOT NULL DEFAULT 0,
  notes       TEXT NOT NULL DEFAULT '',
  original_rel_path TEXT,
  crop_rect_json    TEXT,
  created_at  INTEGER NOT NULL
);

CREATE TABLE versions (
  id                  TEXT PRIMARY KEY,
  board_id            TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  version             INTEGER NOT NULL,
  parent_version_id   TEXT REFERENCES versions(id) ON DELETE SET NULL,
  input_hash          TEXT NOT NULL,
  canvas_hash         TEXT NOT NULL DEFAULT '',
  design_md           TEXT NOT NULL,
  design_md_web       TEXT,
  design_md_mobile    TEXT,
  preview_tokens_json TEXT NOT NULL,
  synthesis_summary   TEXT NOT NULL DEFAULT '',
  feedback_note       TEXT NOT NULL DEFAULT '',
  created_at          INTEGER NOT NULL,
  UNIQUE(board_id, version)
);

CREATE INDEX idx_assets_board   ON assets(board_id);
CREATE INDEX idx_notes_board    ON notes(board_id);
CREATE INDEX idx_fonts_board    ON fonts(board_id);
CREATE INDEX idx_versions_board ON versions(board_id, version DESC);
