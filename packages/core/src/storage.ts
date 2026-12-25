import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ulid } from 'ulid';
import {
  createAsset,
  createFont,
  getAssetById,
  listAllAssetRelPaths,
  listAllFontRelPaths,
  updateAssetCrop,
  type DbInstance,
} from '@moodmd/db';
import type { Asset, FontAsset } from '@moodmd/shared';
import { resolveAssetsDir, resolveDataDir, resolveFontsDir } from './paths.js';

const FONT_MIME_BY_EXT: Record<string, string> = {
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

export function sha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function sanitizeFontFamily(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  const clean = base.replace(/[^A-Za-z0-9\-_ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return clean || 'CustomFont';
}

export async function saveImageAsset(
  db: DbInstance,
  input: {
    board_id: string;
    filename: string;
    buffer: Buffer;
    canvas_x?: number;
    canvas_y?: number;
    canvas_w?: number;
    canvas_h?: number;
    notes?: string;
  },
  dataDir = resolveDataDir(),
): Promise<Asset> {
  const id = ulid();
  const relPath = `assets/${input.board_id}/${id}.webp`;
  const absPath = path.join(dataDir, relPath);

  const { data, info } = await sharp(input.buffer)
    .rotate()
    .webp({ quality: 90 })
    .toBuffer({ resolveWithObject: true });

  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, data);

  const maxDim = 360;
  const scale = Math.min(1, maxDim / Math.max(info.width || 320, info.height || 240));
  const defaultW = Math.max(160, Math.round((info.width || 320) * scale));
  const defaultH = Math.max(120, Math.round((info.height || 240) * scale));

  return createAsset(db, {
    id,
    board_id: input.board_id,
    filename: input.filename,
    rel_path: relPath,
    mime_type: 'image/webp',
    file_hash: sha256Hex(data),
    width: info.width,
    height: info.height,
    canvas_x: input.canvas_x,
    canvas_y: input.canvas_y,
    canvas_w: input.canvas_w ?? defaultW,
    canvas_h: input.canvas_h ?? defaultH,
    notes: input.notes,
  });
}

export async function cropImageAsset(
  db: DbInstance,
  assetId: string,
  input: { reset: true } | { x: number; y: number; width: number; height: number },
  dataDir = resolveDataDir(),
): Promise<Asset | null> {
  const existing = getAssetById(db, assetId);
  if (!existing) return null;

  const sourceRelPath = existing.original_rel_path || existing.rel_path;
  const sourceAbsPath = path.join(dataDir, sourceRelPath);
  if (!fs.existsSync(sourceAbsPath)) {
    throw new Error('Original asset file missing on disk');
  }

  if ('reset' in input) {
    if (!existing.original_rel_path) return existing;
    const origBuffer = fs.readFileSync(sourceAbsPath);
    const meta = await sharp(origBuffer).metadata();
    const oldCropRel = existing.rel_path;
    const updated = updateAssetCrop(db, assetId, {
      rel_path: sourceRelPath,
      original_rel_path: null,
      crop_rect_json: null,
      width: meta.width ?? existing.width,
      height: meta.height ?? existing.height,
      file_hash: sha256Hex(origBuffer),
    });
    if (oldCropRel !== sourceRelPath) {
      removeStoredFile(oldCropRel, dataDir);
    }
    return updated;
  }

  const origMeta = await sharp(sourceAbsPath).metadata();
  const origW = origMeta.width ?? existing.width;
  const origH = origMeta.height ?? existing.height;
  const left = Math.max(0, Math.min(origW - 1, Math.round(input.x)));
  const top = Math.max(0, Math.min(origH - 1, Math.round(input.y)));
  const width = Math.max(1, Math.min(origW - left, Math.round(input.width)));
  const height = Math.max(1, Math.min(origH - top, Math.round(input.height)));

  const { data, info } = await sharp(sourceAbsPath)
    .extract({ left, top, width, height })
    .webp({ quality: 90 })
    .toBuffer({ resolveWithObject: true });

  const newCropRel = `assets/${existing.board_id}/${existing.id}_crop_${Date.now()}.webp`;
  const newCropAbs = path.join(dataDir, newCropRel);
  fs.mkdirSync(path.dirname(newCropAbs), { recursive: true });
  fs.writeFileSync(newCropAbs, data);

  const oldRel = existing.rel_path;
  const updated = updateAssetCrop(db, assetId, {
    rel_path: newCropRel,
    original_rel_path: sourceRelPath,
    crop_rect_json: JSON.stringify({ x: left, y: top, width, height }),
    width: info.width,
    height: info.height,
    file_hash: sha256Hex(data),
  });

  if (existing.original_rel_path && oldRel !== sourceRelPath && oldRel !== newCropRel) {
    removeStoredFile(oldRel, dataDir);
  }
  return updated;
}

export function saveFontAsset(
  db: DbInstance,
  input: {
    board_id: string;
    filename: string;
    buffer: Buffer;
    canvas_x?: number;
    canvas_y?: number;
    canvas_w?: number;
    canvas_h?: number;
    notes?: string;
  },
  dataDir = resolveDataDir(),
): FontAsset {
  const ext = path.extname(input.filename).toLowerCase();
  const mimeType = FONT_MIME_BY_EXT[ext];
  if (!mimeType) {
    throw new Error(`Unsupported font extension "${ext}". Allowed: .ttf, .otf, .woff2, .woff`);
  }

  const id = ulid();
  const relPath = `fonts/${input.board_id}/${id}${ext}`;
  const absPath = path.join(dataDir, relPath);

  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, input.buffer);

  return createFont(db, {
    id,
    board_id: input.board_id,
    filename: input.filename,
    font_family: sanitizeFontFamily(input.filename),
    rel_path: relPath,
    mime_type: mimeType,
    file_hash: sha256Hex(input.buffer),
    canvas_x: input.canvas_x,
    canvas_y: input.canvas_y,
    canvas_w: input.canvas_w,
    canvas_h: input.canvas_h,
    notes: input.notes,
  });
}

export function removeStoredFile(relPath: string, dataDir = resolveDataDir()): void {
  const absPath = path.join(dataDir, relPath);
  try {
    fs.unlinkSync(absPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }

  const parentDir = path.dirname(absPath);
  try {
    if (fs.readdirSync(parentDir).length === 0) {
      fs.rmdirSync(parentDir);
    }
  } catch {
    // ignore missing or non-empty dir
  }
}

function sweepDirectory(
  rootDir: string,
  prefix: string,
  validRelPaths: Set<string>,
): { removedFiles: number; removedDirs: number } {
  let removedFiles = 0;
  let removedDirs = 0;
  if (!fs.existsSync(rootDir)) return { removedFiles, removedDirs };

  function walk(currentDir: string, relBase: string): boolean {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    let empty = true;

    for (const entry of entries) {
      const full = path.join(currentDir, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        const childEmpty = walk(full, rel);
        if (childEmpty) {
          fs.rmdirSync(full);
          removedDirs++;
        } else {
          empty = false;
        }
      } else {
        const normalizedRel = `${prefix}/${rel}`;
        if (!validRelPaths.has(normalizedRel)) {
          fs.unlinkSync(full);
          removedFiles++;
        } else {
          empty = false;
        }
      }
    }
    return empty;
  }

  walk(rootDir, '');
  return { removedFiles, removedDirs };
}

export function sweepOrphanedFiles(
  db: DbInstance,
  dataDir = resolveDataDir(),
): { removedFiles: number; removedDirs: number } {
  const validAssets = new Set(listAllAssetRelPaths(db).map((p) => p.replace(/\\/g, '/')));
  const validFonts = new Set(listAllFontRelPaths(db).map((p) => p.replace(/\\/g, '/')));

  const assetRes = sweepDirectory(resolveAssetsDir(dataDir), 'assets', validAssets);
  const fontRes = sweepDirectory(resolveFontsDir(dataDir), 'fonts', validFonts);

  return {
    removedFiles: assetRes.removedFiles + fontRes.removedFiles,
    removedDirs: assetRes.removedDirs + fontRes.removedDirs,
  };
}
