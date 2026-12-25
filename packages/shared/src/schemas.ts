import { z } from 'zod';

export const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Expected #RRGGBB hex color');

export const TonalRampSchema = z.array(HexColorSchema).length(8);

export const TypographyRoleSchema = z.object({
  family: z.string().min(1),
  weight: z.number().int().min(100).max(900),
  letter_spacing: z.string().min(1),
  transform: z.enum(['none', 'uppercase']).optional(),
});

export const PreviewTokensSchema = z.object({
  theme_name: z.string().min(1),
  mode: z.enum(['light', 'dark']),
  colors: z.object({
    primary: HexColorSchema,
    secondary: HexColorSchema,
    tertiary: HexColorSchema,
    neutral: HexColorSchema,
    primary_ramp: TonalRampSchema.optional(),
    secondary_ramp: TonalRampSchema.optional(),
    tertiary_ramp: TonalRampSchema.optional(),
    neutral_ramp: TonalRampSchema.optional(),
    frame_bg: HexColorSchema,
    tile_bg: HexColorSchema,
    tile_border: z.string().min(1),
    input_bg: z.string().min(1),
    input_border: z.string().min(1),
    nav_bg: z.string().min(1),
    text_primary: HexColorSchema,
    text_muted: HexColorSchema,
    on_primary: HexColorSchema,
    on_secondary: HexColorSchema,
    on_tertiary: HexColorSchema,
    on_inverted: HexColorSchema,
    inverted_bg: HexColorSchema,
    destructive: HexColorSchema,
    on_destructive: HexColorSchema,
  }),
  typography: z.object({
    headline: TypographyRoleSchema,
    body: TypographyRoleSchema,
    label: TypographyRoleSchema,
  }),
  radii: z.object({
    frame: z.string().min(1),
    tile: z.string().min(1),
    button: z.string().min(1),
    input: z.string().min(1),
    fab: z.string().min(1),
    nav_bar: z.string().min(1),
    icon_button: z.string().min(1),
  }),
  borders: z.object({
    tile_width: z.string().min(1),
    input_width: z.string().min(1),
    outlined_button_width: z.string().min(1),
  }),
  shadows: z.object({
    tile: z.string().min(1),
    button: z.string().min(1),
    fab: z.string().min(1),
    nav: z.string().min(1),
  }),
  states: z.object({
    hover_opacity: z.number().min(0).max(1),
    pressed_transform: z.string().min(1),
    focus_ring: z.string().min(1),
  }),
  extra_css: z.string().optional(),
});

export type PreviewTokensInput = z.input<typeof PreviewTokensSchema>;
export type PreviewTokensParsed = z.output<typeof PreviewTokensSchema>;

export const ModePaletteSchema = z.object({
  primary: HexColorSchema,
  secondary: HexColorSchema,
  tertiary: HexColorSchema,
  neutral: HexColorSchema,
  primary_ramp: TonalRampSchema.optional(),
  secondary_ramp: TonalRampSchema.optional(),
  tertiary_ramp: TonalRampSchema.optional(),
  neutral_ramp: TonalRampSchema.optional(),
  frame_bg: HexColorSchema,
  tile_bg: HexColorSchema,
  input_bg: z.string().min(1),
  nav_bg: z.string().min(1),
  text_primary: HexColorSchema,
  text_muted: HexColorSchema,
  on_primary: HexColorSchema,
  on_secondary: HexColorSchema,
  on_tertiary: HexColorSchema,
  inverted_bg: HexColorSchema,
  on_inverted: HexColorSchema,
  destructive: HexColorSchema,
  on_destructive: HexColorSchema,
  tile_border: z.string().min(1),
  input_border: z.string().min(1),
  outlined_button_border: z.string().min(1),
  tile_shadow: z.string().min(1),
  button_shadow: z.string().min(1),
  fab_shadow: z.string().min(1),
  nav_shadow: z.string().min(1),
  focus_ring: z.string().min(1),
  hover_opacity: z.number().min(0.1).max(1),
});

export const DualPreviewTokensSchema = z.object({
  theme_name: z.string().min(1),
  default_theme: z.enum(['light', 'dark']),
  modes: z.object({
    light: ModePaletteSchema,
    dark: ModePaletteSchema,
  }),
  typography: z.object({
    headline: TypographyRoleSchema,
    body: TypographyRoleSchema,
    label: TypographyRoleSchema,
  }),
  radii: z.object({
    frame: z.string().min(1),
    tile: z.string().min(1),
    button: z.string().min(1),
    input: z.string().min(1),
    fab: z.string().min(1),
    nav_bar: z.string().min(1),
    icon_button: z.string().min(1),
  }),
  borders: z.object({
    tile_width: z.string().min(1),
    input_width: z.string().min(1),
    outlined_button_width: z.string().min(1),
  }),
  states: z.object({
    pressed_transform: z.string().min(1),
  }),
  extra_css: z.string().optional(),
});

export type ModePaletteInput = z.input<typeof ModePaletteSchema>;
export type ModePaletteParsed = z.output<typeof ModePaletteSchema>;
export type DualPreviewTokensInput = z.input<typeof DualPreviewTokensSchema>;
export type DualPreviewTokensParsed = z.output<typeof DualPreviewTokensSchema>;

export const TargetPlatformsSchema = z.enum(['web', 'mobile', 'both']);
export const PlatformSchema = z.enum(['web', 'mobile']);

export const CreateBoardSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z.string().trim().min(1).max(120).regex(/^[a-z0-9-]+$/).optional(),
  description: z.string().max(95).optional(),
  target_platforms: TargetPlatformsSchema.optional(),
});

export const UpdateBoardSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  slug: z.string().trim().min(1).max(120).regex(/^[a-z0-9-]+$/).optional(),
  description: z.string().max(95).optional(),
  target_platforms: TargetPlatformsSchema.optional(),
  active_version_id: z.string().min(1).nullable().optional(),
});

export const CanvasGeometrySchema = z.object({
  canvas_x: z.number().finite().optional(),
  canvas_y: z.number().finite().optional(),
  canvas_w: z.number().finite().positive().optional(),
  canvas_h: z.number().finite().positive().optional(),
  z_index: z.number().int().optional(),
});

export const UpdateAssetSchema = CanvasGeometrySchema.extend({
  notes: z.string().max(2000).optional(),
});

export const CropAssetSchema = z.union([
  z.object({ reset: z.literal(true) }),
  z.object({
    x: z.number().finite().min(0),
    y: z.number().finite().min(0),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
  }),
]);

export const CreateNoteSchema = CanvasGeometrySchema.extend({
  content: z.string().max(10000).default(''),
});

export const UpdateNoteSchema = CanvasGeometrySchema.extend({
  content: z.string().max(10000).optional(),
});

export const UpdateFontSchema = CanvasGeometrySchema.extend({
  notes: z.string().max(2000).optional(),
});

export const UpdateFeedbackSchema = z.object({
  feedback_note: z.string().max(5000),
});
