import type {
  DualPreviewTokensParsed,
  ModePaletteParsed,
  PreviewTokensParsed,
} from './schemas.js';

export type PreviewTokens = PreviewTokensParsed & {
  colors: PreviewTokensParsed['colors'] & {
    primary_ramp: string[];
    secondary_ramp: string[];
    tertiary_ramp: string[];
    neutral_ramp: string[];
  };
};

export type ModePalette = ModePaletteParsed & {
  primary_ramp: string[];
  secondary_ramp: string[];
  tertiary_ramp: string[];
  neutral_ramp: string[];
};

export type DualPreviewTokens = Omit<DualPreviewTokensParsed, 'modes'> & {
  modes: {
    light: ModePalette;
    dark: ModePalette;
  };
};

export type AnyPreviewTokens = DualPreviewTokens | PreviewTokens;

export function isDualPreviewTokens(tokens: unknown): tokens is DualPreviewTokens {
  if (!tokens || typeof tokens !== 'object' || !('modes' in tokens)) {
    return false;
  }
  const modes = (tokens as { modes?: { light?: unknown; dark?: unknown } }).modes;
  return Boolean(modes && typeof modes === 'object' && modes.light && modes.dark);
}

export type TargetPlatforms = 'web' | 'mobile' | 'both';
export type Platform = 'web' | 'mobile';

export interface Board {
  id: string;
  slug: string;
  name: string;
  description: string;
  target_platforms: TargetPlatforms;
  active_version_id: string | null;
  created_at: number;
  updated_at: number;
}

export interface BoardSummary extends Board {
  asset_count: number;
  note_count: number;
  font_count: number;
  version_count: number;
  active_version_number: number | null;
  latest_version_number: number | null;
  active_preview_tokens_json: string | null;
}

export interface Asset {
  id: string;
  board_id: string;
  filename: string;
  rel_path: string;
  mime_type: string;
  file_hash: string;
  width: number;
  height: number;
  canvas_x: number;
  canvas_y: number;
  canvas_w: number;
  canvas_h: number;
  z_index: number;
  notes: string;
  original_rel_path?: string | null;
  crop_rect_json?: string | null;
  created_at: number;
}

export interface Note {
  id: string;
  board_id: string;
  content: string;
  canvas_x: number;
  canvas_y: number;
  canvas_w: number;
  canvas_h: number;
  z_index: number;
  created_at: number;
  updated_at: number;
}

export interface FontAsset {
  id: string;
  board_id: string;
  filename: string;
  font_family: string;
  rel_path: string;
  mime_type: string;
  file_hash: string;
  canvas_x: number;
  canvas_y: number;
  canvas_w: number;
  canvas_h: number;
  z_index: number;
  notes: string;
  original_rel_path?: string | null;
  crop_rect_json?: string | null;
  created_at: number;
}

export interface DesignVersion {
  id: string;
  board_id: string;
  version: number;
  parent_version_id: string | null;
  input_hash: string;
  canvas_hash: string;
  design_md: string;
  design_md_web: string | null;
  design_md_mobile: string | null;
  preview_tokens_json: string;
  synthesis_summary: string;
  feedback_note: string;
  created_at: number;
}

export interface BoardDetail {
  board: Board;
  assets: Asset[];
  notes: Note[];
  fonts: FontAsset[];
  versions: DesignVersion[];
}
