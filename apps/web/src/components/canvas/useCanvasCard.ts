import { useEffect, useRef } from 'react';

export function useDebouncedPatch<T extends Record<string, unknown>>(
  onCommit: (patch: T) => void | Promise<void>,
  delayMs = 350,
) {
  const pendingRef = useRef<T | null>(null);
  const timerRef = useRef<number | null>(null);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  const flush = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (pendingRef.current) {
      const payload = pendingRef.current;
      pendingRef.current = null;
      void onCommitRef.current(payload);
    }
  };

  const schedule = (patch: T) => {
    pendingRef.current = { ...(pendingRef.current ?? ({} as T)), ...patch };
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(flush, delayMs);
  };

  useEffect(() => flush, []);

  return { schedule, flush };
}

export interface GeometryPatch {
  canvas_x?: number;
  canvas_y?: number;
  canvas_w?: number;
  canvas_h?: number;
  z_index?: number;
}

export function useCardDragResize(opts: {
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  zoom: number;
  minW?: number;
  minH?: number;
  aspectRatio?: number;
  chromeHeight?: number;
  onBringToFront: (nextZ: number) => void;
  getMaxZ: () => number;
  onLocalGeometry: (patch: GeometryPatch) => void;
  onCommitGeometry: (patch: GeometryPatch) => void | Promise<void>;
  onRecordGeometryChange?: (before: GeometryPatch, after: GeometryPatch) => void;
}) {
  const { schedule, flush } = useDebouncedPatch(opts.onCommitGeometry, 300);

  const bringToFront = () => {
    const maxZ = opts.getMaxZ();
    if (opts.zIndex <= maxZ) {
      const nextZ = maxZ + 1;
      opts.onBringToFront(nextZ);
      schedule({ z_index: nextZ });
    }
  };

  const onDragStart = (e: React.PointerEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
    if ((e.target as HTMLElement).dataset.resizeHandle === 'true') return;
    e.stopPropagation();
    bringToFront();

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = opts.x;
    const origY = opts.y;
    let lastX = origX;
    let lastY = origY;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / opts.zoom;
      const dy = (ev.clientY - startY) / opts.zoom;
      lastX = Math.round(origX + dx);
      lastY = Math.round(origY + dy);
      const next = { canvas_x: lastX, canvas_y: lastY };
      opts.onLocalGeometry(next);
      schedule(next);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      flush();
      if (lastX !== origX || lastY !== origY) {
        opts.onRecordGeometryChange?.(
          { canvas_x: origX, canvas_y: origY },
          { canvas_x: lastX, canvas_y: lastY },
        );
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const onResizeStart = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    bringToFront();

    const startX = e.clientX;
    const startY = e.clientY;
    const origW = opts.w;
    const origH = opts.h;
    const minW = opts.minW ?? 160;
    const minH = opts.minH ?? 110;
    let lastW = origW;
    let lastH = origH;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / opts.zoom;
      const dy = (ev.clientY - startY) / opts.zoom;
      if (opts.aspectRatio && opts.aspectRatio > 0) {
        const chrome = opts.chromeHeight ?? 0;
        const delta = Math.abs(dx) >= Math.abs(dy * opts.aspectRatio) ? dx : dy * opts.aspectRatio;
        lastW = Math.max(minW, Math.round(origW + delta));
        lastH = Math.max(minH, Math.round(lastW / opts.aspectRatio + chrome));
      } else {
        lastW = Math.max(minW, Math.round(origW + dx));
        lastH = Math.max(minH, Math.round(origH + dy));
      }
      const next = { canvas_w: lastW, canvas_h: lastH };
      opts.onLocalGeometry(next);
      schedule(next);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      flush();
      if (lastW !== origW || lastH !== origH) {
        opts.onRecordGeometryChange?.(
          { canvas_w: origW, canvas_h: origH },
          { canvas_w: lastW, canvas_h: lastH },
        );
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return { onDragStart, onResizeStart };
}
