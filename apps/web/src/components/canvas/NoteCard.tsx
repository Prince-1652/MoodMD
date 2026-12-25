import { useRef } from 'react';
import { StickyNote, Trash2 } from 'lucide-react';
import type { Note } from '@moodmd/shared';
import { useWorkspaceStore } from '../../store/workspaceStore.js';
import { useCardDragResize, useDebouncedPatch } from './useCanvasCard.js';

interface Props {
  note: Note;
  zoom: number;
  onRequestDelete: (id: string, label: string) => void;
}

export function NoteCard({ note, zoom, onRequestDelete }: Props) {
  const patchNoteLocal = useWorkspaceStore((s) => s.patchNoteLocal);
  const commitNotePatch = useWorkspaceStore((s) => s.commitNotePatch);
  const pushHistory = useWorkspaceStore((s) => s.pushHistory);
  const getMaxZ = useWorkspaceStore((s) => s.getMaxZIndex);

  const contentBeforeRef = useRef(note.content);

  const { schedule: scheduleContent, flush: flushContent } = useDebouncedPatch<{
    content: string;
  }>((patch) => commitNotePatch(note.id, patch), 350);

  const { onDragStart, onResizeStart } = useCardDragResize({
    x: note.canvas_x,
    y: note.canvas_y,
    w: note.canvas_w,
    h: note.canvas_h,
    zIndex: note.z_index,
    zoom,
    minW: 180,
    minH: 110,
    getMaxZ,
    onBringToFront: (z_index) => patchNoteLocal(note.id, { z_index }),
    onLocalGeometry: (patch) => patchNoteLocal(note.id, patch),
    onCommitGeometry: (patch) => commitNotePatch(note.id, patch),
    onRecordGeometryChange: (before, after) =>
      pushHistory({ kind: 'note', id: note.id, before, after }),
  });

  return (
    <div
      onPointerDown={onDragStart}
      style={{
        left: note.canvas_x,
        top: note.canvas_y,
        width: note.canvas_w,
        height: note.canvas_h,
        zIndex: note.z_index,
      }}
      className="group absolute flex flex-col overflow-hidden rounded-xl border border-amber-300/90 bg-amber-50 shadow-sm select-none hover:border-amber-400"
    >
      <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-100/70 px-2.5 py-1.5 cursor-grab active:cursor-grabbing">
        <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900">
          <StickyNote className="h-3 w-3" />
          Note
        </span>
        <button
          type="button"
          title="Remove note"
          onClick={(e) => {
            e.stopPropagation();
            onRequestDelete(note.id, 'note');
          }}
          className="rounded p-1 text-amber-700/60 opacity-0 transition group-hover:opacity-100 hover:bg-red-50 hover:text-red-600"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <textarea
        value={note.content}
        placeholder="Write direction, constraints, or mood keywords..."
        onFocus={() => {
          contentBeforeRef.current = note.content;
        }}
        onChange={(e) => {
          const content = e.target.value;
          patchNoteLocal(note.id, { content });
          scheduleContent({ content });
        }}
        onBlur={() => {
          flushContent();
          if (note.content !== contentBeforeRef.current) {
            pushHistory({
              kind: 'note',
              id: note.id,
              before: { content: contentBeforeRef.current },
              after: { content: note.content },
            });
            contentBeforeRef.current = note.content;
          }
        }}
        className="min-h-0 flex-1 resize-none bg-transparent p-2.5 text-sm leading-relaxed text-stone-800 placeholder:text-amber-700/40 focus:outline-none"
      />

      <div
        data-resize-handle="true"
        onPointerDown={onResizeStart}
        className="absolute right-0 bottom-0 h-3.5 w-3.5 cursor-nwse-resize opacity-0 group-hover:opacity-100"
        style={{
          background:
            'linear-gradient(135deg, transparent 50%, rgba(180,83,9,0.45) 50%)',
        }}
      />
    </div>
  );
}
