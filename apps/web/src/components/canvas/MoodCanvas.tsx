import { useEffect, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Redo2,
  RotateCcw,
  StickyNote,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BoardDetail } from '@moodmd/shared';
import { useWorkspaceStore } from '../../store/workspaceStore.js';
import { AssetCard } from './AssetCard.js';
import { NoteCard } from './NoteCard.js';
import { FontCard } from './FontCard.js';
import { ImageCropModal } from './ImageCropModal.js';

const FONT_EXTS = ['.ttf', '.otf', '.woff2', '.woff'];

function isFontFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return FONT_EXTS.some((ext) => lower.endsWith(ext));
}

function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(file.name);
}

export function MoodCanvas({ detail }: { detail: BoardDetail }) {
  const addAsset = useWorkspaceStore((s) => s.addAsset);
  const addNote = useWorkspaceStore((s) => s.addNote);
  const addFont = useWorkspaceStore((s) => s.addFont);
  const removeAsset = useWorkspaceStore((s) => s.removeAsset);
  const cropAsset = useWorkspaceStore((s) => s.cropAsset);
  const removeNote = useWorkspaceStore((s) => s.removeNote);
  const removeFont = useWorkspaceStore((s) => s.removeFont);
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);
  const canUndo = useWorkspaceStore((s) => s.undoStack.length > 0);
  const canRedo = useWorkspaceStore((s) => s.redoStack.length > 0);
  const setToast = useWorkspaceStore((s) => s.setToast);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);

  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [zoom, setZoom] = useState(1);
  const [draggingOver, setDraggingOver] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'asset' | 'note' | 'font';
    id: string;
    label: string;
  } | null>(null);
  const [croppingAssetId, setCroppingAssetId] = useState<string | null>(null);
  const croppingAsset = detail.assets.find((a) => a.id === croppingAssetId) ?? null;

  const confirmItemDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    if (target.kind === 'asset') await removeAsset(target.id);
    else if (target.kind === 'note') await removeNote(target.id);
    else await removeFont(target.id);
  };

  const panZoomRef = useRef({ pan, zoom });
  panZoomRef.current = { pan, zoom };

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { canvas_x: 100, canvas_y: 100 };
    return {
      canvas_x: Math.round((clientX - rect.left - pan.x) / zoom),
      canvas_y: Math.round((clientY - rect.top - pan.y) / zoom),
    };
  };

  const centerCoords = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { canvas_x: 120, canvas_y: 120 };
    return toCanvasCoords(rect.left + rect.width * 0.35, rect.top + rect.height * 0.3);
  };

  const handleFiles = async (
    files: FileList | File[],
    baseCoords?: { canvas_x: number; canvas_y: number },
  ) => {
    let offset = 0;
    for (const file of Array.from(files)) {
      const coords = baseCoords
        ? { canvas_x: baseCoords.canvas_x + offset, canvas_y: baseCoords.canvas_y + offset }
        : { canvas_x: centerCoords().canvas_x + offset, canvas_y: centerCoords().canvas_y + offset };
      offset += 28;

      try {
        if (isFontFile(file)) {
          await addFont(file, coords);
        } else if (isImageFile(file)) {
          await addAsset(file, coords);
        } else {
          setToast(`Unsupported file: ${file.name}`);
        }
      } catch (err) {
        setToast((err as Error).message);
      }
    }
  };

  // Non-passive capture-phase wheel listener so Ctrl+Scroll zooms ONLY the canvas, never the browser page.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let ctrlHeld = false;
    const onKeyDownCtrl = (ev: KeyboardEvent) => {
      if (ev.key === 'Control' || ev.key === 'Meta') ctrlHeld = true;
    };
    const onKeyUpCtrl = (ev: KeyboardEvent) => {
      if (ev.key === 'Control' || ev.key === 'Meta') ctrlHeld = false;
    };
    const resetCtrl = () => {
      ctrlHeld = false;
    };

    const onWheelNative = (e: WheelEvent) => {
      if (!(e.target instanceof Node) || !el.contains(e.target)) return;
      if (e.ctrlKey || e.metaKey || ctrlHeld) {
        e.preventDefault();
        e.stopPropagation();
        const rect = el.getBoundingClientRect();
        const { pan: currPan, zoom: currZoom } = panZoomRef.current;
        const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08;
        const nextZoom = Math.max(0.35, Math.min(2.5, Number((currZoom * factor).toFixed(3))));
        if (nextZoom === currZoom) return;

        const cursorX = e.clientX - rect.left;
        const cursorY = e.clientY - rect.top;
        const worldX = (cursorX - currPan.x) / currZoom;
        const worldY = (cursorY - currPan.y) / currZoom;

        setZoom(nextZoom);
        setPan({
          x: Math.round(cursorX - worldX * nextZoom),
          y: Math.round(cursorY - worldY * nextZoom),
        });
      } else {
        // Let scrollable textareas (image/font/sticky notes) consume wheel events without panning the canvas.
        if (e.target instanceof Element && e.target.closest('textarea')) {
          return;
        }
        setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
      }
    };

    window.addEventListener('keydown', onKeyDownCtrl, true);
    window.addEventListener('keyup', onKeyUpCtrl, true);
    window.addEventListener('blur', resetCtrl);
    window.addEventListener('wheel', onWheelNative, { passive: false, capture: true });
    return () => {
      window.removeEventListener('keydown', onKeyDownCtrl, true);
      window.removeEventListener('keyup', onKeyUpCtrl, true);
      window.removeEventListener('blur', resetCtrl);
      window.removeEventListener('wheel', onWheelNative, { capture: true });
    };
  }, []);

  // Keyboard shortcuts: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y (when focus is outside text inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!(e.ctrlKey || e.metaKey)) return;

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        void undo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        void redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  // Isolated Ctrl+V clipboard image paste
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      const insideTextInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

      const items = Array.from(e.clipboardData?.items ?? []);
      const imageItems = items.filter((item) => item.type.startsWith('image/'));

      if (insideTextInput && imageItems.length === 0) {
        return;
      }

      if (imageItems.length > 0) {
        e.preventDefault();
        const files: File[] = [];
        for (const item of imageItems) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
        if (files.length > 0) {
          void handleFiles(files);
        }
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const onBackgroundPointerDown = (e: React.PointerEvent) => {
    if (e.target !== e.currentTarget && (e.target as HTMLElement).dataset.canvasLayer !== 'true') {
      return;
    }
    const startX = e.clientX;
    const startY = e.clientY;
    const origPan = { ...pan };

    const onMove = (ev: PointerEvent) => {
      setPan({
        x: origPan.x + (ev.clientX - startX),
        y: origPan.y + (ev.clientY - startY),
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const isEmpty =
    detail.assets.length === 0 && detail.notes.length === 0 && detail.fonts.length === 0;

  return (
    <div
      ref={containerRef}
      onPointerDown={onBackgroundPointerDown}
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingOver(true);
      }}
      onDragLeave={() => setDraggingOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingOver(false);
        if (e.dataTransfer.files.length > 0) {
          void handleFiles(e.dataTransfer.files, toCanvasCoords(e.clientX, e.clientY));
        }
      }}
      className={`mood-dot-grid relative h-full w-full overflow-hidden cursor-grab active:cursor-grabbing ${
        draggingOver ? 'ring-2 ring-inset ring-stone-900' : ''
      }`}
    >
      <div
        data-canvas-layer="true"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute inset-0"
      >
        {detail.assets.map((asset) => (
          <AssetCard
            key={asset.id}
            asset={asset}
            zoom={zoom}
            onRequestDelete={(id, label) => setPendingDelete({ kind: 'asset', id, label })}
            onRequestCrop={(a) => setCroppingAssetId(a.id)}
          />
        ))}
        {detail.notes.map((note) => (
          <NoteCard
            key={note.id}
            note={note}
            zoom={zoom}
            onRequestDelete={(id, label) => setPendingDelete({ kind: 'note', id, label })}
          />
        ))}
        {detail.fonts.map((font) => (
          <FontCard
            key={font.id}
            font={font}
            zoom={zoom}
            onRequestDelete={(id, label) => setPendingDelete({ kind: 'font', id, label })}
          />
        ))}
      </div>

      {isEmpty && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="flex max-w-md flex-col items-center rounded-3xl border border-dashed border-stone-300 bg-white/90 px-8 py-8 text-center shadow-sm backdrop-blur-xs">
            <div className="mb-4 flex items-center gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-600">
                <ImageIcon className="h-4 w-4" />
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
                <StickyNote className="h-4 w-4" />
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700">
                <Type className="h-4 w-4" />
              </span>
            </div>
            <p className="text-sm font-semibold text-stone-900">
              Your mood canvas is empty
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-stone-500">
              Drag and drop screenshots, inspiration photos, or local fonts (.ttf, .otf, .woff2), paste with Ctrl+V, or use the dock below.
            </p>
          </div>
        </div>
      )}

      {/* Hidden file pickers */}
      <input
        ref={imgInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={fontInputRef}
        type="file"
        accept=".ttf,.otf,.woff2,.woff"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Floating Bottom Toolbar */}
      <div className="absolute bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full border border-stone-200/90 bg-white/95 p-1.5 shadow-lg backdrop-blur-sm">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => imgInputRef.current?.click()}
            className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-3.5 text-xs font-medium whitespace-nowrap text-stone-700 transition hover:bg-stone-100 hover:text-stone-900"
          >
            <ImageIcon className="h-3.5 w-3.5 text-stone-500" />
            <span>Image</span>
          </button>
          <button
            type="button"
            onClick={() => void addNote(centerCoords())}
            className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-3.5 text-xs font-medium whitespace-nowrap text-stone-700 transition hover:bg-stone-100 hover:text-stone-900"
          >
            <StickyNote className="h-3.5 w-3.5 text-stone-500" />
            <span>Note</span>
          </button>
          <button
            type="button"
            onClick={() => fontInputRef.current?.click()}
            className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-3.5 text-xs font-medium whitespace-nowrap text-stone-700 transition hover:bg-stone-100 hover:text-stone-900"
          >
            <Type className="h-3.5 w-3.5 text-stone-500" />
            <span>Font</span>
          </button>
        </div>

        <div className="mx-1 h-4 w-px bg-stone-200" />

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="Undo (Ctrl+Z)"
            disabled={!canUndo}
            onClick={() => void undo()}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 disabled:pointer-events-none disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Redo (Ctrl+Y)"
            disabled={!canRedo}
            onClick={() => void redo()}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 disabled:pointer-events-none disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mx-1 h-4 w-px bg-stone-200" />

        <div className="flex items-center gap-0.5 pr-0.5">
          <button
            type="button"
            title="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))))}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-11 text-center text-xs font-medium tabular-nums text-stone-600">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            title="Zoom in"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.1).toFixed(2))))}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Reset view"
            onClick={() => {
              setPan({ x: 40, y: 40 });
              setZoom(1);
            }}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setPendingDelete(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-sm font-semibold text-stone-900">
              {pendingDelete.kind === 'note'
                ? 'Delete note?'
                : `Delete "${pendingDelete.label}"?`}
            </h2>
            <p className="mt-2 text-xs text-stone-600">
              This removes the item from the moodboard. You can restore it anytime with Undo.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="rounded-full border border-stone-200 px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmItemDelete()}
                className="rounded-full bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
      {croppingAsset && (
        <ImageCropModal
          asset={croppingAsset}
          onClose={() => setCroppingAssetId(null)}
          onSave={(rect) => cropAsset(croppingAsset.id, rect)}
          onReset={() => cropAsset(croppingAsset.id, { reset: true })}
        />
      )}
    </div>
  );
}
