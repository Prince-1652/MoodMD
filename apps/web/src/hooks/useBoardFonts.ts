import { useEffect } from 'react';
import type { FontAsset } from '@moodmd/shared';

function formatFromMimeOrName(font: FontAsset): string {
  const name = font.filename.toLowerCase();
  if (name.endsWith('.woff2')) return 'woff2';
  if (name.endsWith('.woff')) return 'woff';
  if (name.endsWith('.otf')) return 'opentype';
  return 'truetype';
}

export function useBoardFonts(fonts: FontAsset[]): void {
  useEffect(() => {
    const styleId = 'moodmd-board-fonts';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    styleEl.textContent = fonts
      .map((f) => {
        const escapedFamily = f.font_family.replace(/'/g, "\\'");
        const format = formatFromMimeOrName(f);
        return `@font-face {
  font-family: '${escapedFamily}';
  src: url('/api/fonts/${f.id}/file') format('${format}');
  font-display: swap;
}`;
      })
      .join('\n');
  }, [fonts]);
}
