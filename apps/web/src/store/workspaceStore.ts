import { create } from 'zustand';
import { toast } from 'sonner';
import type { Asset, Board, BoardDetail, DesignVersion, FontAsset, Note } from '@moodmd/shared';
import { api } from '../api/client.js';

export type HistoryEntry =
  | {
      kind: 'asset';
      id: string;
      before: Partial<Pick<Asset, 'canvas_x' | 'canvas_y' | 'canvas_w' | 'canvas_h' | 'z_index' | 'notes'>>;
      after: Partial<Pick<Asset, 'canvas_x' | 'canvas_y' | 'canvas_w' | 'canvas_h' | 'z_index' | 'notes'>>;
    }
  | {
      kind: 'note';
      id: string;
      before: Partial<Pick<Note, 'content' | 'canvas_x' | 'canvas_y' | 'canvas_w' | 'canvas_h' | 'z_index'>>;
      after: Partial<Pick<Note, 'content' | 'canvas_x' | 'canvas_y' | 'canvas_w' | 'canvas_h' | 'z_index'>>;
    }
  | {
      kind: 'font';
      id: string;
      before: Partial<Pick<FontAsset, 'canvas_x' | 'canvas_y' | 'canvas_w' | 'canvas_h' | 'z_index' | 'notes'>>;
      after: Partial<Pick<FontAsset, 'canvas_x' | 'canvas_y' | 'canvas_w' | 'canvas_h' | 'z_index' | 'notes'>>;
    }
  | { kind: 'create-note'; note: Note }
  | { kind: 'delete-note'; note: Note }
  | { kind: 'delete-asset'; asset: Asset; file: File }
  | { kind: 'delete-font'; font: FontAsset; file: File };

const MAX_HISTORY = 50;

interface WorkspaceState {
  detail: BoardDetail | null;
  selectedVersionId: string | null;
  loading: boolean;
  error: string | null;
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  setToast: (msg: string | null) => void;
  setSelectedVersionId: (id: string | null) => void;
  loadBoard: (boardId: string) => Promise<void>;
  refreshFromSse: () => Promise<void>;
  clearBoard: () => void;
  pushHistory: (entry: HistoryEntry) => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  updateBoardMeta: (patch: Partial<Pick<Board, 'name' | 'slug' | 'description' | 'target_platforms' | 'active_version_id'>>) => Promise<void>;
  addAsset: (file: File, coords?: { canvas_x?: number; canvas_y?: number }) => Promise<void>;
  patchAssetLocal: (id: string, patch: Partial<Asset>) => void;
  commitAssetPatch: (id: string, patch: Partial<Asset>) => Promise<void>;
  cropAsset: (
    id: string,
    body: { reset: true } | { x: number; y: number; width: number; height: number },
  ) => Promise<void>;
  removeAsset: (id: string) => Promise<void>;
  addNote: (coords?: { canvas_x?: number; canvas_y?: number; content?: string }) => Promise<void>;
  patchNoteLocal: (id: string, patch: Partial<Note>) => void;
  commitNotePatch: (id: string, patch: Partial<Note>) => Promise<void>;
  removeNote: (id: string) => Promise<void>;
  addFont: (file: File, coords?: { canvas_x?: number; canvas_y?: number }) => Promise<void>;
  patchFontLocal: (id: string, patch: Partial<FontAsset>) => void;
  commitFontPatch: (id: string, patch: Partial<FontAsset>) => Promise<void>;
  removeFont: (id: string) => Promise<void>;
  saveFeedback: (versionId: string, feedbackNote: string) => Promise<void>;
  getMaxZIndex: () => number;
}

async function applyHistoryPatch(
  entry: HistoryEntry,
  direction: 'undo' | 'redo',
  get: () => WorkspaceState,
  set: (fn: (s: WorkspaceState) => Partial<WorkspaceState>) => void,
): Promise<HistoryEntry> {
  const d = get().detail;
  if (!d) return entry;

  if (entry.kind === 'asset') {
    const patch = direction === 'undo' ? entry.before : entry.after;
    get().patchAssetLocal(entry.id, patch);
    await api.patchAsset(entry.id, patch);
    return entry;
  }

  if (entry.kind === 'note') {
    const patch = direction === 'undo' ? entry.before : entry.after;
    get().patchNoteLocal(entry.id, patch);
    await api.patchNote(entry.id, patch);
    return entry;
  }

  if (entry.kind === 'font') {
    const patch = direction === 'undo' ? entry.before : entry.after;
    get().patchFontLocal(entry.id, patch);
    await api.patchFont(entry.id, patch);
    return entry;
  }

  if (entry.kind === 'delete-asset') {
    if (direction === 'undo') {
      const recreated = await api.uploadAssetFile(d.board.id, entry.file, {
        canvas_x: entry.asset.canvas_x,
        canvas_y: entry.asset.canvas_y,
        canvas_w: entry.asset.canvas_w,
        canvas_h: entry.asset.canvas_h,
        notes: entry.asset.notes ?? undefined,
      });
      set((s) =>
        s.detail
          ? { detail: { ...s.detail, assets: [...s.detail.assets, recreated] } }
          : {},
      );
      return { ...entry, asset: recreated };
    }
    await api.deleteAsset(entry.asset.id);
    set((s) =>
      s.detail
        ? { detail: { ...s.detail, assets: s.detail.assets.filter((a) => a.id !== entry.asset.id) } }
        : {},
    );
    return entry;
  }

  if (entry.kind === 'delete-font') {
    if (direction === 'undo') {
      const recreated = await api.uploadFontFile(d.board.id, entry.file, {
        canvas_x: entry.font.canvas_x,
        canvas_y: entry.font.canvas_y,
        canvas_w: entry.font.canvas_w,
        canvas_h: entry.font.canvas_h,
        notes: entry.font.notes ?? undefined,
      });
      set((s) =>
        s.detail
          ? { detail: { ...s.detail, fonts: [...s.detail.fonts, recreated] } }
          : {},
      );
      return { ...entry, font: recreated };
    }
    await api.deleteFont(entry.font.id);
    set((s) =>
      s.detail
        ? { detail: { ...s.detail, fonts: s.detail.fonts.filter((f) => f.id !== entry.font.id) } }
        : {},
    );
    return entry;
  }

  const shouldCreate =
    (entry.kind === 'create-note' && direction === 'redo') ||
    (entry.kind === 'delete-note' && direction === 'undo');

  if (shouldCreate) {
    const recreated = await api.createNote(d.board.id, {
      content: entry.note.content,
      canvas_x: entry.note.canvas_x,
      canvas_y: entry.note.canvas_y,
    });
    const synced =
      recreated.canvas_w !== entry.note.canvas_w ||
      recreated.canvas_h !== entry.note.canvas_h
        ? await api.patchNote(recreated.id, {
            canvas_w: entry.note.canvas_w,
            canvas_h: entry.note.canvas_h,
          })
        : recreated;
    set((s) =>
      s.detail
        ? { detail: { ...s.detail, notes: [...s.detail.notes, synced] } }
        : {},
    );
    return { ...entry, note: synced };
  }

  await api.deleteNote(entry.note.id);
  set((s) =>
    s.detail
      ? { detail: { ...s.detail, notes: s.detail.notes.filter((n) => n.id !== entry.note.id) } }
      : {},
  );
  return entry;
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  detail: null,
  selectedVersionId: null,
  loading: false,
  error: null,
  undoStack: [],
  redoStack: [],

  setToast: (msg) => {
    if (msg) toast(msg);
  },
  setSelectedVersionId: (selectedVersionId) => set({ selectedVersionId }),
  clearBoard: () =>
    set({
      detail: null,
      selectedVersionId: null,
      error: null,
      loading: false,
      undoStack: [],
      redoStack: [],
    }),

  pushHistory: (entry) =>
    set((s) => ({
      undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), entry],
      redoStack: [],
    })),

  undo: async () => {
    const stack = get().undoStack;
    if (stack.length === 0) return;
    const entry = stack[stack.length - 1];
    set({ undoStack: stack.slice(0, -1) });
    try {
      const updatedEntry = await applyHistoryPatch(entry, 'undo', get, set);
      set((s) => ({ redoStack: [...s.redoStack, updatedEntry] }));
    } catch (err) {
      toast.error((err as Error).message);
    }
  },

  redo: async () => {
    const stack = get().redoStack;
    if (stack.length === 0) return;
    const entry = stack[stack.length - 1];
    set({ redoStack: stack.slice(0, -1) });
    try {
      const updatedEntry = await applyHistoryPatch(entry, 'redo', get, set);
      set((s) => ({ undoStack: [...s.undoStack, updatedEntry] }));
    } catch (err) {
      toast.error((err as Error).message);
    }
  },

  loadBoard: async (boardId) => {
    set({ loading: true, error: null, undoStack: [], redoStack: [] });
    try {
      const detail = await api.getBoardDetail(boardId);
      const defaultVerId =
        detail.board.active_version_id ?? detail.versions[0]?.id ?? null;
      set({ detail, selectedVersionId: defaultVerId, loading: false });
    } catch (err) {
      set({ error: (err as Error).message, loading: false });
    }
  },

  refreshFromSse: async () => {
    const prev = get().detail;
    if (!prev) return;
    try {
      const next = await api.getBoardDetail(prev.board.id);
      const prevLatest = prev.versions[0]?.version ?? 0;
      const nextLatest = next.versions[0];
      const hasNewVersion = nextLatest && nextLatest.version > prevLatest;
      set((s) => ({
        detail: next,
        selectedVersionId: hasNewVersion
          ? nextLatest.id
          : s.selectedVersionId ?? next.board.active_version_id ?? nextLatest?.id ?? null,
      }));
      if (hasNewVersion) {
        toast.success(`v${nextLatest.version} ready`, { id: `version-ready-${nextLatest.id}` });
      }
    } catch {
      // ignore transient SSE reload failure
    }
  },

  getMaxZIndex: () => {
    const d = get().detail;
    if (!d) return 0;
    return Math.max(
      0,
      ...d.assets.map((a) => a.z_index),
      ...d.notes.map((n) => n.z_index),
      ...d.fonts.map((f) => f.z_index),
    );
  },

  updateBoardMeta: async (patch) => {
    const d = get().detail;
    if (!d) return;
    const updated = await api.updateBoard(d.board.id, patch);
    set((s) => (s.detail ? { detail: { ...s.detail, board: updated } } : s));
  },

  addAsset: async (file, coords) => {
    const d = get().detail;
    if (!d) return;
    const asset = await api.uploadAssetFile(d.board.id, file, coords);
    set((s) =>
      s.detail
        ? { detail: { ...s.detail, assets: [...s.detail.assets, asset] } }
        : s,
    );
  },

  patchAssetLocal: (id, patch) => {
    set((s) =>
      s.detail
        ? {
            detail: {
              ...s.detail,
              assets: s.detail.assets.map((a) => (a.id === id ? { ...a, ...patch } : a)),
            },
          }
        : s,
    );
  },

  commitAssetPatch: async (id, patch) => {
    const updated = await api.patchAsset(id, patch);
    set((s) =>
      s.detail
        ? {
            detail: {
              ...s.detail,
              assets: s.detail.assets.map((a) => (a.id === id ? updated : a)),
            },
          }
        : s,
    );
  },

  cropAsset: async (id, body) => {
    const updated = await api.cropAsset(id, body);
    set((s) =>
      s.detail
        ? {
            detail: {
              ...s.detail,
              assets: s.detail.assets.map((a) => (a.id === id ? updated : a)),
            },
          }
        : s,
    );
    toast.success('reset' in body ? `Reset "${updated.filename}" to original` : `Cropped "${updated.filename}"`);
  },

  removeAsset: async (id) => {
    const existing = get().detail?.assets.find((a) => a.id === id);
    let capturedFile: File | null = null;
    if (existing) {
      try {
        const res = await fetch(`/api/assets/${id}/file`);
        if (res.ok) {
          const blob = await res.blob();
          capturedFile = new File([blob], existing.filename, {
            type: existing.mime_type || blob.type || 'application/octet-stream',
          });
        }
      } catch {
        // proceed with delete even if file capture fails
      }
    }
    await api.deleteAsset(id);
    set((s) =>
      s.detail
        ? {
            detail: { ...s.detail, assets: s.detail.assets.filter((a) => a.id !== id) },
            undoStack:
              existing && capturedFile
                ? [
                    ...s.undoStack.slice(-(MAX_HISTORY - 1)),
                    { kind: 'delete-asset', asset: existing, file: capturedFile },
                  ]
                : s.undoStack,
            redoStack: existing && capturedFile ? [] : s.redoStack,
          }
        : s,
    );
    toast.success(`Deleted "${existing?.filename ?? 'image'}"`);
  },

  addNote: async (coords) => {
    const d = get().detail;
    if (!d) return;
    const note = await api.createNote(d.board.id, coords ?? {});
    set((s) =>
      s.detail
        ? {
            detail: { ...s.detail, notes: [...s.detail.notes, note] },
            undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), { kind: 'create-note', note }],
            redoStack: [],
          }
        : s,
    );
  },

  patchNoteLocal: (id, patch) => {
    set((s) =>
      s.detail
        ? {
            detail: {
              ...s.detail,
              notes: s.detail.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
            },
          }
        : s,
    );
  },

  commitNotePatch: async (id, patch) => {
    const updated = await api.patchNote(id, patch);
    set((s) =>
      s.detail
        ? {
            detail: {
              ...s.detail,
              notes: s.detail.notes.map((n) => (n.id === id ? updated : n)),
            },
          }
        : s,
    );
  },

  removeNote: async (id) => {
    const existing = get().detail?.notes.find((n) => n.id === id);
    await api.deleteNote(id);
    set((s) =>
      s.detail
        ? {
            detail: { ...s.detail, notes: s.detail.notes.filter((n) => n.id !== id) },
            undoStack: existing
              ? [...s.undoStack.slice(-(MAX_HISTORY - 1)), { kind: 'delete-note', note: existing }]
              : s.undoStack,
            redoStack: existing ? [] : s.redoStack,
          }
        : s,
    );
    toast.success('Deleted note');
  },

  addFont: async (file, coords) => {
    const d = get().detail;
    if (!d) return;
    const font = await api.uploadFontFile(d.board.id, file, coords);
    set((s) =>
      s.detail
        ? { detail: { ...s.detail, fonts: [...s.detail.fonts, font] } }
        : s,
    );
  },

  patchFontLocal: (id, patch) => {
    set((s) =>
      s.detail
        ? {
            detail: {
              ...s.detail,
              fonts: s.detail.fonts.map((f) => (f.id === id ? { ...f, ...patch } : f)),
            },
          }
        : s,
    );
  },

  commitFontPatch: async (id, patch) => {
    const updated = await api.patchFont(id, patch);
    set((s) =>
      s.detail
        ? {
            detail: {
              ...s.detail,
              fonts: s.detail.fonts.map((f) => (f.id === id ? updated : f)),
            },
          }
        : s,
    );
  },

  removeFont: async (id) => {
    const existing = get().detail?.fonts.find((f) => f.id === id);
    let capturedFile: File | null = null;
    if (existing) {
      try {
        const res = await fetch(`/api/fonts/${id}/file`);
        if (res.ok) {
          const blob = await res.blob();
          capturedFile = new File([blob], existing.filename, {
            type: blob.type || 'application/octet-stream',
          });
        }
      } catch {
        // proceed with delete even if file capture fails
      }
    }
    await api.deleteFont(id);
    set((s) =>
      s.detail
        ? {
            detail: { ...s.detail, fonts: s.detail.fonts.filter((f) => f.id !== id) },
            undoStack:
              existing && capturedFile
                ? [
                    ...s.undoStack.slice(-(MAX_HISTORY - 1)),
                    { kind: 'delete-font', font: existing, file: capturedFile },
                  ]
                : s.undoStack,
            redoStack: existing && capturedFile ? [] : s.redoStack,
          }
        : s,
    );
    toast.success(`Deleted "${existing?.font_family || existing?.filename || 'font'}"`);
  },

  saveFeedback: async (versionId, feedbackNote) => {
    const updated: DesignVersion = await api.patchVersionFeedback(versionId, feedbackNote);
    set((s) =>
      s.detail
        ? {
            detail: {
              ...s.detail,
              versions: s.detail.versions.map((v) => (v.id === versionId ? updated : v)),
            },
          }
        : s,
    );
  },
}));
