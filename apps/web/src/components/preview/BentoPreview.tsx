import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  Check,
  Home,
  Moon,
  Pencil,
  Search,
  Shapes,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  User,
} from 'lucide-react';
import { isDualPreviewTokens, type AnyPreviewTokens } from '@moodmd/shared';

function sanitizeExtraCss(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<\/style/gi, '')
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/url\s*\(\s*['"]?\s*https?:/gi, 'url(blocked:');
}

function quoteFont(family: string): string {
  const escaped = family.replace(/'/g, "\\'");
  return `'${escaped}', ui-sans-serif, system-ui, sans-serif`;
}

function contrastInk(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 145 ? '#121214' : '#F5F5F7';
}

export function BentoPreview({ tokensJson }: { tokensJson: string }) {
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<'home' | 'search' | 'user'>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [lastAction, setLastAction] = useState<string | null>(null);

  const tokens = useMemo(() => {
    try {
      return JSON.parse(tokensJson) as AnyPreviewTokens;
    } catch {
      return null;
    }
  }, [tokensJson]);

  const isDual = isDualPreviewTokens(tokens);
  const initialTheme: 'light' | 'dark' = tokens
    ? isDualPreviewTokens(tokens)
      ? tokens.default_theme
      : (tokens.mode ?? 'light')
    : 'light';

  const [activeTheme, setActiveTheme] = useState<'light' | 'dark'>(initialTheme);

  useEffect(() => {
    setActiveTheme(initialTheme);
  }, [tokensJson, initialTheme]);

  if (!tokens) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Malformed preview_tokens_json on this version.
      </div>
    );
  }

  const copyHex = (hex: string) => {
    void navigator.clipboard?.writeText(hex);
    setCopiedHex(hex);
    window.setTimeout(() => setCopiedHex((curr) => (curr === hex ? null : curr)), 1200);
  };

  const c = isDualPreviewTokens(tokens) ? tokens.modes[activeTheme] : tokens.colors;
  const outlinedButtonBorder = isDualPreviewTokens(tokens)
    ? tokens.modes[activeTheme].outlined_button_border
    : tokens.colors.text_muted;
  const s = isDualPreviewTokens(tokens)
    ? {
        tile: tokens.modes[activeTheme].tile_shadow,
        button: tokens.modes[activeTheme].button_shadow,
        fab: tokens.modes[activeTheme].fab_shadow,
        nav: tokens.modes[activeTheme].nav_shadow,
      }
    : tokens.shadows;
  const st = isDualPreviewTokens(tokens)
    ? {
        hover_opacity: tokens.modes[activeTheme].hover_opacity,
        pressed_transform: tokens.states.pressed_transform,
        focus_ring: tokens.modes[activeTheme].focus_ring,
      }
    : tokens.states;
  const r = tokens.radii;
  const b = tokens.borders;
  const t = tokens.typography;

  const cssVars = {
    '--bento-frame-bg': c.frame_bg,
    '--bento-tile-bg': c.tile_bg,
    '--bento-tile-border': c.tile_border,
    '--bento-input-bg': c.input_bg,
    '--bento-input-border': c.input_border,
    '--bento-nav-bg': c.nav_bg,
    '--bento-text-primary': c.text_primary,
    '--bento-text-muted': c.text_muted,
    '--bento-primary': c.primary,
    '--bento-secondary': c.secondary,
    '--bento-tertiary': c.tertiary,
    '--bento-neutral': c.neutral,
    '--bento-radius-frame': r.frame,
    '--bento-radius-tile': r.tile,
    '--bento-radius-button': r.button,
    '--bento-radius-input': r.input,
    '--bento-radius-fab': r.fab,
    '--bento-radius-nav': r.nav_bar,
    '--bento-radius-icon-btn': r.icon_button,
    '--bento-border-tile-width': b.tile_width,
    '--bento-border-input-width': b.input_width,
    '--bento-border-outlined-btn-width': b.outlined_button_width,
    '--bento-shadow-tile': s.tile,
    '--bento-shadow-button': s.button,
    '--bento-shadow-fab': s.fab,
    '--bento-shadow-nav': s.nav,
    '--bento-hover-opacity': String(st.hover_opacity),
    '--bento-pressed-transform': st.pressed_transform,
    '--bento-focus-ring': st.focus_ring,
    '--bento-font-headline': quoteFont(t.headline.family),
    '--bento-font-body': quoteFont(t.body.family),
    '--bento-font-label': quoteFont(t.label.family),
    '--bento-weight-label': String(t.label.weight),
    '--bento-ls-label': t.label.letter_spacing,
    '--bento-transform-label': t.label.transform ?? 'none',
  } as CSSProperties;

  const colorCards: Array<{
    label: string;
    hex: string;
    ink: string;
    ramp: string[];
  }> = [
    { label: 'Primary', hex: c.primary, ink: c.on_primary, ramp: c.primary_ramp ?? [] },
    { label: 'Secondary', hex: c.secondary, ink: c.on_secondary, ramp: c.secondary_ramp ?? [] },
    { label: 'Tertiary', hex: c.tertiary, ink: c.on_tertiary, ramp: c.tertiary_ramp ?? [] },
    {
      label: 'Neutral',
      hex: c.neutral,
      ink: contrastInk(c.neutral),
      ramp: c.neutral_ramp ?? [],
    },
  ];

  const typeCards = [
    { label: 'Headline', spec: t.headline },
    { label: 'Body', spec: t.body },
    { label: 'Label', spec: t.label },
  ];

  const safeExtraCss = sanitizeExtraCss(tokens.extra_css);

  return (
    <div>
      {safeExtraCss && <style>{`.bento-root { ${safeExtraCss} }`}</style>}

      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-stone-500">
        <div className="flex items-center gap-2.5">
          <span>
            Theme: <strong className="text-stone-800">{tokens.theme_name}</strong> ({activeTheme})
          </span>
          <div
            role="group"
            aria-label={isDual ? 'Preview theme mode' : 'Single-theme legacy version'}
            title={
              isDual
                ? 'Switch between Light and Dark mode'
                : 'Single-theme legacy version — ask Antigravity to upgrade to Light + Dark'
            }
            className={`inline-flex h-7 items-center gap-0.5 rounded-full border border-stone-200 bg-stone-100 p-0.5 ${
              isDual ? '' : 'opacity-40'
            }`}
          >
            <button
              type="button"
              disabled={!isDual}
              onClick={() => isDual && setActiveTheme('light')}
              aria-label="Light mode"
              aria-pressed={activeTheme === 'light'}
              className={`inline-flex h-5.5 w-6.5 items-center justify-center rounded-full transition-all ${
                !isDual
                  ? 'cursor-not-allowed text-stone-500'
                  : activeTheme === 'light'
                    ? 'cursor-pointer bg-white text-stone-900 shadow-xs'
                    : 'cursor-pointer text-stone-500 hover:text-stone-900'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!isDual}
              onClick={() => isDual && setActiveTheme('dark')}
              aria-label="Dark mode"
              aria-pressed={activeTheme === 'dark'}
              className={`inline-flex h-5.5 w-6.5 items-center justify-center rounded-full transition-all ${
                !isDual
                  ? 'cursor-not-allowed text-stone-500'
                  : activeTheme === 'dark'
                    ? 'cursor-pointer bg-stone-900 text-white shadow-xs'
                    : 'cursor-pointer text-stone-500 hover:text-stone-900'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <span>
          {copiedHex
            ? `Copied ${copiedHex}`
            : lastAction
              ? `Triggered: ${lastAction}`
              : 'Click any hex or control to test live tokens'}
        </span>
      </div>

      <div className="bento-root p-4" style={cssVars}>
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-4 lg:items-stretch">
          {/* Column 1: Color System (fixed 14px card radius + seamless tonal strip) */}
          <div className="flex flex-col gap-3.5">
            {colorCards.map((card) => (
              <div
                key={card.label}
                className="flex flex-1 flex-col justify-between overflow-hidden rounded-[14px]"
                style={{
                  backgroundColor: card.hex,
                  boxShadow: s.tile,
                  minHeight: '126px',
                }}
              >
                <button
                  type="button"
                  onClick={() => copyHex(card.hex)}
                  className="flex flex-1 cursor-pointer items-start justify-between px-4 pt-3.5 text-left transition-opacity hover:opacity-90"
                  style={{ color: card.ink }}
                  title={`Copy ${card.hex}`}
                >
                  <span
                    className="text-xs font-medium"
                    style={{
                      fontFamily: quoteFont(t.label.family),
                      letterSpacing: t.label.letter_spacing,
                    }}
                  >
                    {card.label}
                  </span>
                  <span className="flex items-center gap-1 font-mono text-xs font-medium">
                    {copiedHex === card.hex && <Check className="h-3 w-3" />}
                    {card.hex}
                  </span>
                </button>

                {card.ramp.length > 0 && (
                  <div className="grid h-10 w-full shrink-0 grid-cols-8">
                    {card.ramp.map((stepHex, idx) => (
                      <button
                        key={`${card.label}-${idx}`}
                        type="button"
                        onClick={() => copyHex(stepHex)}
                        title={stepHex}
                        className="h-full w-full cursor-pointer transition-opacity hover:opacity-80"
                        style={{ backgroundColor: stepHex }}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Column 2: Typography (3 equal-height cards, fixed 14px tile radius) */}
          <div className="flex flex-col gap-3.5">
            {typeCards.map((tc) => (
              <div
                key={tc.label}
                className="bento-tile flex flex-1 flex-col justify-between px-4 py-3.5"
                style={{ minHeight: '172px' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs"
                    style={{
                      fontFamily: quoteFont(t.label.family),
                      fontWeight: t.label.weight,
                      letterSpacing: t.label.letter_spacing,
                      color: c.text_muted,
                    }}
                  >
                    {tc.label}
                  </span>
                  <span
                    className="truncate text-xs"
                    title={`${tc.spec.family} (${tc.spec.weight})`}
                    style={{ color: c.text_muted }}
                  >
                    {tc.spec.family.split(',')[0]}
                  </span>
                </div>

                <div
                  className="self-end text-7xl leading-none select-none"
                  style={{
                    fontFamily: quoteFont(tc.spec.family),
                    fontWeight: tc.spec.weight,
                    letterSpacing: tc.spec.letter_spacing,
                    textTransform: tc.spec.transform ?? 'none',
                    color: c.text_primary,
                  }}
                >
                  Aa
                </div>
              </div>
            ))}
          </div>

          {/* Column 3: Controls & Progress */}
          <div className="flex flex-col gap-3.5">
            {/* Row 1: 2x2 buttons */}
            <div
              className="bento-tile flex flex-1 items-center justify-center p-4"
              style={{ minHeight: '172px' }}
            >
              <div className="grid w-full grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLastAction('Primary Button')}
                  className="bento-btn cursor-pointer px-2.5 py-2.5 text-xs"
                  style={{ backgroundColor: c.primary, color: c.on_primary }}
                >
                  Primary
                </button>
                <button
                  type="button"
                  onClick={() => setLastAction('Secondary Button')}
                  className="bento-btn cursor-pointer px-2.5 py-2.5 text-xs"
                  style={{ backgroundColor: c.secondary, color: c.on_secondary }}
                >
                  Secondary
                </button>
                <button
                  type="button"
                  onClick={() => setLastAction('Inverted Button')}
                  className="bento-btn cursor-pointer px-2.5 py-2.5 text-xs"
                  style={{ backgroundColor: c.inverted_bg, color: c.on_inverted }}
                >
                  Inverted
                </button>
                <button
                  type="button"
                  onClick={() => setLastAction('Outlined Button')}
                  className="bento-btn cursor-pointer px-2.5 py-2.5 text-xs"
                  style={{
                    backgroundColor: 'transparent',
                    color: c.text_primary,
                    border: `${b.outlined_button_width} solid ${outlinedButtonBorder}`,
                  }}
                >
                  Outlined
                </button>
              </div>
            </div>

            {/* Row 2: 3 horizontal progress bars */}
            <div
              className="bento-tile flex flex-1 flex-col justify-center gap-3.5 px-5 py-4"
              style={{ minHeight: '172px' }}
            >
              {[
                { color: c.primary, pct: '64%' },
                { color: c.secondary, pct: '78%' },
                { color: c.tertiary, pct: '50%' },
              ].map((bar, idx) => (
                <div
                  key={idx}
                  className="h-1.5 w-full overflow-hidden"
                  style={{
                    backgroundColor: c.input_bg,
                    borderRadius: r.button,
                  }}
                >
                  <div
                    className="h-full"
                    style={{
                      width: bar.pct,
                      backgroundColor: bar.color,
                      borderRadius: r.button,
                    }}
                  />
                </div>
              ))}
            </div>

            {/* Row 3: 2 separate FAB tiles */}
            <div className="grid flex-1 grid-cols-2 gap-3.5" style={{ minHeight: '172px' }}>
              <div className="bento-tile flex items-center justify-center p-4">
                <button
                  type="button"
                  onClick={() => setLastAction('Compact FAB')}
                  className="bento-fab flex h-11 w-11 cursor-pointer items-center justify-center"
                  style={{ backgroundColor: c.tertiary, color: c.on_tertiary }}
                  title="Compose"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              </div>

              <div className="bento-tile flex items-center justify-center p-4">
                <button
                  type="button"
                  onClick={() => setLastAction('Extended FAB')}
                  className="bento-fab flex h-11 cursor-pointer items-center justify-center gap-2 px-4 text-xs"
                  style={{
                    backgroundColor: c.primary,
                    color: c.on_primary,
                    fontFamily: quoteFont(t.label.family),
                    fontWeight: t.label.weight,
                    letterSpacing: t.label.letter_spacing,
                    textTransform: t.label.transform ?? 'none',
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Label</span>
                </button>
              </div>
            </div>
          </div>

          {/* Column 4: Search, Navigation & Icon Actions */}
          <div className="flex flex-col gap-3.5">
            {/* Row 1: Search input */}
            <div
              className="bento-tile flex flex-1 items-center justify-center px-5 py-4"
              style={{ minHeight: '172px' }}
            >
              <div className="bento-input-wrap flex w-full items-center gap-2.5 px-3.5 py-2.5">
                <Search className="h-4 w-4 shrink-0" style={{ color: c.text_muted }} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search"
                  className="w-full bg-transparent text-sm focus:outline-none"
                  style={{
                    color: c.text_primary,
                    fontFamily: quoteFont(t.body.family),
                    fontWeight: t.body.weight,
                  }}
                />
              </div>
            </div>

            {/* Row 2: Floating 3-icon navigation bar */}
            <div
              className="bento-tile flex flex-1 items-center justify-center px-4 py-4"
              style={{ minHeight: '172px' }}
            >
              <div className="bento-nav flex w-full items-center justify-around px-3 py-2.5">
                {(
                  [
                    { id: 'home', Icon: Home, label: 'Home' },
                    { id: 'search', Icon: Search, label: 'Search' },
                    { id: 'user', Icon: User, label: 'User' },
                  ] as const
                ).map(({ id, Icon, label }) => {
                  const active = activeNav === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-label={label}
                      onClick={() => {
                        setActiveNav(id);
                        setLastAction(`Nav: ${label}`);
                      }}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center transition-colors"
                      style={{
                        borderRadius: r.nav_bar,
                        backgroundColor: active ? c.primary : 'transparent',
                        color: active ? c.on_primary : c.text_muted,
                      }}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 3: 4 icon buttons */}
            <div
              className="bento-tile flex flex-1 items-center justify-center px-3 py-4"
              style={{ minHeight: '172px' }}
            >
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setLastAction('Primary Icon Action')}
                  className="bento-icon-btn flex h-9 w-9 cursor-pointer items-center justify-center"
                  style={{ backgroundColor: c.primary, color: c.on_primary }}
                  title="Primary action"
                >
                  <Sparkles className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLastAction('Secondary Icon Action')}
                  className="bento-icon-btn flex h-9 w-9 cursor-pointer items-center justify-center"
                  style={{ backgroundColor: c.secondary, color: c.on_secondary }}
                  title="Secondary action"
                >
                  <Shapes className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLastAction('Tertiary Icon Action')}
                  className="bento-icon-btn flex h-9 w-9 cursor-pointer items-center justify-center"
                  style={{ backgroundColor: c.tertiary, color: c.on_tertiary }}
                  title="Tertiary action"
                >
                  <Tag className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLastAction('Destructive Icon Action')}
                  className="bento-icon-btn flex h-9 w-9 cursor-pointer items-center justify-center"
                  style={{ backgroundColor: c.destructive, color: c.on_destructive }}
                  title="Destructive action"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
