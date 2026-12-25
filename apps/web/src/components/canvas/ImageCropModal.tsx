import { useRef, useState } from 'react';
import { Crop, RotateCcw, X } from 'lucide-react';
import type { Asset } from '@moodmd/shared';

interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type DragMode = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

function parseSavedRect(json: string | null | undefined, natW: number, natH: number): CropRect {
  if (json) {
    try {
      const parsed = JSON.parse(json) as Partial<CropRect>;
      if (
        typeof parsed.x === 'number' &&
        typeof parsed.y === 'number' &&
        typeof parsed.width === 'number' &&
        typeof parsed.height === 'number' &&
        parsed.width > 0 &&
        parsed.height > 0
      ) {
        const x = Math.max(0, Math.min(natW - 1, parsed.x));
        const y = Math.max(0, Math.min(natH - 1, parsed.y));
        const width = Math.max(1, Math.min(natW - x, parsed.width));
        const height = Math.max(1, Math.min(natH - y, parsed.height));
        return { x, y, width, height };
      }
    } catch {
      // fall back to full image
    }
  }
  return { x: 0, y: 0, width: natW, height: natH };
}

export function ImageCropModal({
  asset,
  onClose,
  onSave,
  onReset,
}: {
  asset: Asset;
  onClose: () => void;
  onSave: (rect: CropRect) => Promise<void>;
  onReset: () => Promise<void>;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [rect, setRect] = useState<CropRect | null>(null);
  const [saving, setSaving] = useState(false);

  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startRect: CropRect;
    scaleX: number;
    scaleY: number;
  } | null>(null);

  const isCropped = Boolean(asset.original_rel_path);

  const startDrag = (mode: DragMode, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!rect || !naturalSize || !stageRef.current) return;
    const box = stageRef.current.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;

    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startRect: { ...rect },
      scaleX: naturalSize.w / box.width,
      scaleY: naturalSize.h / box.height,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !naturalSize) return;

    const dx = (e.clientX - d.startX) * d.scaleX;
    const dy = (e.clientY - d.startY) * d.scaleY;
    const minW = Math.min(24, naturalSize.w);
    const minH = Math.min(24, naturalSize.h);
    const s = d.startRect;

    if (d.mode === 'move') {
      const nextX = Math.max(0, Math.min(naturalSize.w - s.width, s.x + dx));
      const nextY = Math.max(0, Math.min(naturalSize.h - s.height, s.y + dy));
      setRect({ ...s, x: Math.round(nextX), y: Math.round(nextY) });
      return;
    }

    let left = s.x;
    let top = s.y;
    let right = s.x + s.width;
    let bottom = s.y + s.height;

    if (d.mode.includes('w')) left = Math.max(0, Math.min(right - minW, s.x + dx));
    if (d.mode.includes('e')) right = Math.min(naturalSize.w, Math.max(left + minW, s.x + s.width + dx));
    if (d.mode.includes('n')) top = Math.max(0, Math.min(bottom - minH, s.y + dy));
    if (d.mode.includes('s')) bottom = Math.min(naturalSize.h, Math.max(top + minH, s.y + s.height + dy));

    setRect({
      x: Math.round(left),
      y: Math.round(top),
      width: Math.max(1, Math.round(right - left)),
      height: Math.max(1, Math.round(bottom - top)),
    });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleSave = async () => {
    if (!rect || saving) return;
    setSaving(true);
    try {
      await onSave(rect);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (saving || !naturalSize) return;
    if (!isCropped) {
      setRect({ x: 0, y: 0, width: naturalSize.w, height: naturalSize.h });
      return;
    }
    setSaving(true);
    try {
      await onReset();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const pct = (val: number, total: number) => `${(val / total) * 100}%`;

  const handles: Array<{ mode: DragMode; cls: string }> = [
    { mode: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
    { mode: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
    { mode: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
    { mode: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' },
    { mode: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
    { mode: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
    { mode: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
    { mode: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={`Crop ${asset.filename}`}
        className="flex max-h-[90vh] max-w-[90vw] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-stone-200 px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-stone-900">
              Crop "{asset.filename}"
            </h2>
            <p className="text-[11px] tabular-nums text-stone-500">
              {rect ? `${rect.width} x ${rect.height} px` : 'Loading image...'}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={saving || !naturalSize}
              onClick={() => void handleReset()}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset to Original</span>
            </button>
            <button
              type="button"
              disabled={saving || !rect}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 disabled:opacity-50"
            >
              <Crop className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Crop'}</span>
            </button>
            <button
              type="button"
              title="Close"
              aria-label="Close crop dialog"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100 hover:text-stone-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-[260px] items-center justify-center bg-stone-950 p-6">
          <div
            ref={stageRef}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="relative inline-block overflow-hidden select-none"
          >
            <img
              src={`/api/assets/${asset.id}/original`}
              alt={asset.filename}
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget;
                const w = img.naturalWidth || asset.width;
                const h = img.naturalHeight || asset.height;
                setNaturalSize({ w, h });
                setRect(parseSavedRect(asset.crop_rect_json, w, h));
              }}
              className="block max-h-[65vh] max-w-[80vw] object-contain pointer-events-none"
            />

            {naturalSize && rect && (
              <div
                onPointerDown={(e) => startDrag('move', e)}
                style={{
                  left: pct(rect.x, naturalSize.w),
                  top: pct(rect.y, naturalSize.h),
                  width: pct(rect.width, naturalSize.w),
                  height: pct(rect.height, naturalSize.h),
                  boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)',
                }}
                className="absolute cursor-move border-2 border-white"
              >
                <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                  <div className="border-r border-b border-white/25" />
                  <div className="border-r border-b border-white/25" />
                  <div className="border-b border-white/25" />
                  <div className="border-r border-b border-white/25" />
                  <div className="border-r border-b border-white/25" />
                  <div className="border-b border-white/25" />
                  <div className="border-r border-white/25" />
                  <div className="border-r border-white/25" />
                  <div />
                </div>

                {handles.map((h) => (
                  <div
                    key={h.mode}
                    onPointerDown={(e) => startDrag(h.mode, e)}
                    className={`absolute h-3 w-3 rounded-xs border border-stone-800 bg-white shadow-xs ${h.cls}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
