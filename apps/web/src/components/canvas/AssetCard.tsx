import { useEffect, useRef } from 'react';
import { Crop, Trash2 } from 'lucide-react';
import type { Asset } from '@moodmd/shared';
import { useWorkspaceStore } from '../../store/workspaceStore.js';
import { useCardDragResize, useDebouncedPatch } from './useCanvasCard.js';

interface Props {
  asset: Asset;
  zoom: number;
  onRequestDelete: (id: string, label: string) => void;
  onRequestCrop: (asset: Asset) => void;
}

export function AssetCard({ asset, zoom, onRequestDelete, onRequestCrop }: Props) {
  const patchAssetLocal = useWorkspaceStore((s) => s.patchAssetLocal);
  const commitAssetPatch = useWorkspaceStore((s) => s.commitAssetPatch);
  const pushHistory = useWorkspaceStore((s) => s.pushHistory);
  const getMaxZ = useWorkspaceStore((s) => s.getMaxZIndex);

  const noteBeforeRef = useRef(asset.notes);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 72)}px`;
  }, [asset.notes, asset.canvas_w]);

  const { schedule: scheduleNote, flush: flushNote } = useDebouncedPatch<{ notes: string }>(
    (patch) => commitAssetPatch(asset.id, patch),
    350,
  );

  const aspectRatio =
    asset.width > 0 && asset.height > 0 ? asset.width / asset.height : undefined;
  const chromeHeight = 64;
  const imageHeight = aspectRatio ? Math.round(asset.canvas_w / aspectRatio) : Math.max(80, asset.canvas_h - chromeHeight);
  const containerHeight = aspectRatio
    ? imageHeight + chromeHeight
    : asset.canvas_h;

  const { onDragStart, onResizeStart } = useCardDragResize({
    x: asset.canvas_x,
    y: asset.canvas_y,
    w: asset.canvas_w,
    h: containerHeight,
    zIndex: asset.z_index,
    zoom,
    minW: 160,
    minH: 140,
    aspectRatio,
    chromeHeight,
    getMaxZ,
    onBringToFront: (z_index) => patchAssetLocal(asset.id, { z_index }),
    onLocalGeometry: (patch) => patchAssetLocal(asset.id, patch),
    onCommitGeometry: (patch) => commitAssetPatch(asset.id, patch),
    onRecordGeometryChange: (before, after) =>
      pushHistory({ kind: 'asset', id: asset.id, before, after }),
  });

  return (
    <div
      onPointerDown={onDragStart}
      style={{
        left: asset.canvas_x,
        top: asset.canvas_y,
        width: asset.canvas_w,
        zIndex: asset.z_index,
      }}
      className="group absolute flex flex-col overflow-hidden rounded-xl border border-stone-300/90 bg-white shadow-sm select-none hover:border-stone-400"
    >
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/80 px-2.5 cursor-grab active:cursor-grabbing">
        <span className="truncate text-[11px] font-bold text-stone-700">
          {asset.filename}
        </span>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="Crop image"
            aria-label={`Crop ${asset.filename}`}
            onClick={(e) => {
              e.stopPropagation();
              onRequestCrop(asset);
            }}
            className="rounded p-1 text-stone-400 opacity-0 transition group-hover:opacity-100 hover:bg-stone-200/80 hover:text-stone-900"
          >
            <Crop className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Remove image"
            aria-label={`Remove ${asset.filename}`}
            onClick={(e) => {
              e.stopPropagation();
              onRequestDelete(asset.id, asset.filename);
            }}
            className="rounded p-1 text-stone-400 opacity-0 transition group-hover:opacity-100 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div style={{ height: imageHeight }} className="relative shrink-0 bg-stone-100">
        <img
          src={`/api/assets/${asset.id}/file?v=${asset.file_hash}`}
          alt={asset.filename}
          draggable={false}
          className="h-full w-full object-cover pointer-events-none"
        />
      </div>

      <div className="flex shrink-0 items-start border-t border-stone-100 bg-white py-1.5">
        <textarea
          ref={textareaRef}
          rows={1}
          value={asset.notes}
          placeholder="Leave optional note for AI agent..."
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onFocus={() => {
            noteBeforeRef.current = asset.notes;
          }}
          onChange={(e) => {
            const notes = e.target.value;
            patchAssetLocal(asset.id, { notes });
            scheduleNote({ notes });
          }}
          onBlur={() => {
            flushNote();
            if (asset.notes !== noteBeforeRef.current) {
              pushHistory({
                kind: 'asset',
                id: asset.id,
                before: { notes: noteBeforeRef.current },
                after: { notes: asset.notes },
              });
              noteBeforeRef.current = asset.notes;
            }
          }}
          className="note-scroll max-h-[72px] w-full resize-none overflow-y-auto bg-transparent pl-2.5 pr-1 text-xs leading-[18px] text-stone-800 placeholder:text-stone-400 focus:outline-none"
        />
      </div>

      <div
        data-resize-handle="true"
        onPointerDown={onResizeStart}
        className="absolute right-0 bottom-0 h-3.5 w-3.5 cursor-nwse-resize opacity-0 group-hover:opacity-100"
        style={{
          background:
            'linear-gradient(135deg, transparent 50%, rgba(120,113,108,0.5) 50%)',
        }}
      />
    </div>
  );
}
