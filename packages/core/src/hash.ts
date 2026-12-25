import crypto from 'node:crypto';
import {
  isDualPreviewTokens,
  type Asset,
  type Board,
  type DesignVersion,
  type FontAsset,
  type Note,
  type Platform,
  type TargetPlatforms,
} from '@moodmd/shared';
import { detectThemeFromHex } from './tonal.js';

export interface SemanticHashInput {
  assets: Asset[];
  notes: Note[];
  fonts: FontAsset[];
  parentVersionId?: string | null;
  feedbackNote?: string;
}

export function computeCanvasHash(input: SemanticHashInput): string {
  const payload = {
    assets: [...input.assets]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((a) => ({
        id: a.id,
        file_hash: a.file_hash,
        filename: a.filename,
        notes: a.notes,
      })),
    notes: [...input.notes]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((n) => ({
        id: n.id,
        content: n.content,
      })),
    fonts: [...input.fonts]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((f) => ({
        id: f.id,
        file_hash: f.file_hash,
        font_family: f.font_family,
        filename: f.filename,
        notes: f.notes,
      })),
    parent_version_id: input.parentVersionId ?? null,
    feedback_note: input.feedbackNote ?? '',
  };

  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export const computeSemanticInputHash = computeCanvasHash;

export function expandTargetPlatforms(target: TargetPlatforms): Platform[] {
  if (target === 'both') return ['web', 'mobile'];
  return [target];
}

export function getExistingPlatforms(version: DesignVersion | null): Platform[] {
  if (!version) return [];
  const platforms: Platform[] = [];
  if (version.design_md_web && version.design_md_web.trim().length > 0) platforms.push('web');
  if (version.design_md_mobile && version.design_md_mobile.trim().length > 0) platforms.push('mobile');
  return platforms;
}

export type SynthesisDecision =
  | { status: 'unchanged'; target_platforms: Platform[]; existing_platforms: Platform[] }
  | {
      status: 'derive_theme';
      existing_theme: 'light' | 'dark';
      missing_theme: 'light' | 'dark';
      missing_platforms: Platform[];
      existing_platforms: Platform[];
      target_platforms: Platform[];
      existing_preview_tokens: unknown;
    }
  | {
      status: 'derive_platform';
      missing_platforms: Platform[];
      existing_platforms: Platform[];
    }
  | {
      status: 'needs_synthesis';
      target_platforms: Platform[];
      existing_platforms: Platform[];
    };

function parseTokensJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function evaluateSynthesisState(
  board: Pick<Board, 'target_platforms'>,
  latestVersion: DesignVersion | null,
  currentCanvasHash: string,
  force = false,
): SynthesisDecision {
  const selected = expandTargetPlatforms(board.target_platforms);
  const existing = getExistingPlatforms(latestVersion);
  const missing = selected.filter((p) => !existing.includes(p));

  if (!force && latestVersion) {
    const prevHash = latestVersion.canvas_hash || latestVersion.input_hash;
    if (currentCanvasHash === prevHash) {
      const parsedTokens = parseTokensJson(latestVersion.preview_tokens_json);
      if (parsedTokens && typeof parsedTokens === 'object') {
        if (!isDualPreviewTokens(parsedTokens)) {
          const legacy = parsedTokens as { mode?: unknown; colors?: { frame_bg?: string } };
          const existingTheme: 'light' | 'dark' =
            legacy.mode === 'light' || legacy.mode === 'dark'
              ? legacy.mode
              : detectThemeFromHex(legacy.colors?.frame_bg ?? '#FFFFFF');
          const missingTheme: 'light' | 'dark' = existingTheme === 'light' ? 'dark' : 'light';
          return {
            status: 'derive_theme',
            existing_theme: existingTheme,
            missing_theme: missingTheme,
            missing_platforms: missing,
            existing_platforms: existing,
            target_platforms: selected,
            existing_preview_tokens: parsedTokens,
          };
        }
        if (missing.length === 0) {
          return { status: 'unchanged', target_platforms: selected, existing_platforms: existing };
        }
        return {
          status: 'derive_platform',
          missing_platforms: missing,
          existing_platforms: existing,
        };
      }
    }
  }

  return { status: 'needs_synthesis', target_platforms: selected, existing_platforms: existing };
}
