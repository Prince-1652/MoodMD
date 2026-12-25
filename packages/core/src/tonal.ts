import type {
  DualPreviewTokens,
  DualPreviewTokensInput,
  ModePalette,
  ModePaletteInput,
  PreviewTokens,
  PreviewTokensInput,
} from '@moodmd/shared';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) return [0, 0, l];

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;

  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = l * 255;
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    hue2rgb(p, q, h + 1 / 3) * 255,
    hue2rgb(p, q, h) * 255,
    hue2rgb(p, q, h - 1 / 3) * 255,
  ];
}

const RAMP_LIGHTNESS_STEPS = [0.12, 0.22, 0.34, 0.46, 0.58, 0.72, 0.84, 0.94];

export function generateTonalRamp(hex: string): string[] {
  const [r, g, b] = hexToRgb(hex);
  const [h, s] = rgbToHsl(r, g, b);

  return RAMP_LIGHTNESS_STEPS.map((l, idx) => {
    const satScale = idx === 0 || idx === 7 ? 0.75 : 1;
    const [rr, gg, bb] = hslToRgb(h, Math.min(1, s * satScale), l);
    return rgbToHex(rr, gg, bb);
  });
}

export function detectThemeFromHex(hex: string): 'light' | 'dark' {
  const [r, g, b] = hexToRgb(hex);
  const linearize = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
  return luminance < 0.22 ? 'dark' : 'light';
}

function fillModeRamps(mode: ModePaletteInput): ModePalette {
  return {
    ...mode,
    primary_ramp: mode.primary_ramp ?? generateTonalRamp(mode.primary),
    secondary_ramp: mode.secondary_ramp ?? generateTonalRamp(mode.secondary),
    tertiary_ramp: mode.tertiary_ramp ?? generateTonalRamp(mode.tertiary),
    neutral_ramp: mode.neutral_ramp ?? generateTonalRamp(mode.neutral),
  };
}

export function fillMissingTonalRamps(tokens: DualPreviewTokensInput): DualPreviewTokens {
  return {
    ...tokens,
    modes: {
      light: fillModeRamps(tokens.modes.light),
      dark: fillModeRamps(tokens.modes.dark),
    },
  };
}

export function ensureTonalRamps(tokens: PreviewTokensInput): PreviewTokens {
  return {
    ...tokens,
    colors: {
      ...tokens.colors,
      primary_ramp: tokens.colors.primary_ramp ?? generateTonalRamp(tokens.colors.primary),
      secondary_ramp: tokens.colors.secondary_ramp ?? generateTonalRamp(tokens.colors.secondary),
      tertiary_ramp: tokens.colors.tertiary_ramp ?? generateTonalRamp(tokens.colors.tertiary),
      neutral_ramp: tokens.colors.neutral_ramp ?? generateTonalRamp(tokens.colors.neutral),
    },
  };
}
