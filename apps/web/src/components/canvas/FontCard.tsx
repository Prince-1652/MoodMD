import { useEffect, useRef } from 'react';
import { Trash2, Type } from 'lucide-react';
import type { FontAsset } from '@moodmd/shared';
import { useWorkspaceStore } from '../../store/workspaceStore.js';
import { useCardDragResize, useDebouncedPatch } from './useCanvasCard.js';

interface Props {
  font: FontAsset;
  zoom: number;
  onRequestDelete: (id: string, label: string) => void;
}

export function FontCard({ font, zoom, onRequestDelete }: Props) {
  const patchFontLocal = useWorkspaceStore((s) => s.patchFontLocal);
  const commitFontPatch = useWorkspaceStore((s) => s.commitFontPatch);
  const pushHistory = useWorkspaceStore((s) => s.pushHistory);
  const getMaxZ = useWorkspaceStore((s) => s.getMaxZIndex);

  const noteBeforeRef = useRef(font.notes);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 72)}px`;
  }, [font.notes, font.canvas_w]);

  const { schedule: scheduleNote, flush: flushNote } = useDebouncedPatch<{ notes: string }>(
    (patch) => commitFontPatch(font.id, patch),
    350,
  );

  const { onDragStart, onResizeStart } = useCardDragResize({
    x: font.canvas_x,
    y: font.canvas_y,
    w: font.canvas_w,
    h: font.canvas_h,
    zIndex: font.z_index,
    zoom,
    minW: 260,
    minH: 140,
    getMaxZ,
    onBringToFront: (z_index) => patchFontLocal(font.id, { z_index }),
    onLocalGeometry: (patch) => patchFontLocal(font.id, patch),
    onCommitGeometry: (patch) => commitFontPatch(font.id, patch),
    onRecordGeometryChange: (before, after) =>
      pushHistory({ kind: 'font', id: font.id, before, after }),
  });

  const fontFamilyCss = `'${font.font_family.replace(/'/g, "\\'")}', ui-sans-serif, sans-serif`;

  return (
    <div
      onPointerDown={onDragStart}
      style={{
        left: font.canvas_x,
        top: font.canvas_y,
        width: font.canvas_w,
        height: font.canvas_h,
        zIndex: font.z_index,
      }}
      className="group absolute flex flex-col overflow-hidden rounded-xl border border-indigo-200 bg-white shadow-sm select-none hover:border-indigo-300"
    >
      <div className="flex items-center justify-between gap-2 border-b border-indigo-100 bg-indigo-50/70 px-2.5 py-1.5 cursor-grab active:cursor-grabbing">
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-indigo-900">
          <Type className="h-3 w-3 shrink-0" />
          <span className="truncate">{font.font_family}</span>
        </span>
        <button
          type="button"
          title="Remove font"
          onClick={(e) => {
            e.stopPropagation();
            onRequestDelete(font.id, font.font_family || font.filename);
          }}
          className="rounded p-1 text-indigo-500/70 opacity-0 transition group-hover:opacity-100 hover:bg-red-50 hover:text-red-600"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div
        className="flex min-h-0 flex-1 flex-col justify-center gap-1 overflow-hidden px-3 py-2"
        style={{ fontFamily: fontFamilyCss }}
      >
        <div className="text-3xl leading-none font-normal text-stone-900">Aa Bb Cc</div>
        <div className="text-xs leading-snug text-stone-600">
          The quick brown fox jumps over the lazy dog
        </div>
      </div>

      <div className="flex shrink-0 items-start border-t border-stone-100 bg-white py-1.5">
        <textarea
          ref={textareaRef}
          rows={1}
          value={font.notes}
          placeholder="Leave optional note for AI agent..."
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onFocus={() => {
            noteBeforeRef.current = font.notes;
          }}
          onChange={(e) => {
            const notes = e.target.value;
            patchFontLocal(font.id, { notes });
            scheduleNote({ notes });
          }}
          onBlur={() => {
            flushNote();
            if (font.notes !== noteBeforeRef.current) {
              pushHistory({
                kind: 'font',
                id: font.id,
                before: { notes: noteBeforeRef.current },
                after: { notes: font.notes },
              });
              noteBeforeRef.current = font.notes;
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
            'linear-gradient(135deg, transparent 50%, rgba(99,102,241,0.45) 50%)',
        }}
      />
    </div>
  );
}
