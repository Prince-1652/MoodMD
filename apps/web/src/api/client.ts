import type {
  Asset,
  Board,
  BoardDetail,
  BoardSummary,
  DesignVersion,
  FontAsset,
  Note,
} from '@moodmd/shared';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (typeof data.error === 'string') msg = data.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  getHealth: () => requestJson<{ ok: boolean; allowedProjectsDir: string }>('/api/health'),

  listBoards: () => requestJson<BoardSummary[]>('/api/boards'),

  createBoard: (body: { name: string; slug?: string; description?: string }) =>
    requestJson<Board>('/api/boards', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),

  getBoardDetail: (id: string) => requestJson<BoardDetail>(`/api/boards/${id}`),

  updateBoard: (
    id: string,
    patch: {
      name?: string;
      slug?: string;
      description?: string;
      active_version_id?: string | null;
    },
  ) =>
    requestJson<Board>(`/api/boards/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  deleteBoard: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/boards/${id}`, { method: 'DELETE' }),

  uploadAssetFile: (
    boardId: string,
    file: File,
    coords?: {
      canvas_x?: number;
      canvas_y?: number;
      canvas_w?: number;
      canvas_h?: number;
      notes?: string;
    },
  ) => {
    const fd = new FormData();
    if (coords?.canvas_x !== undefined) fd.append('canvas_x', String(coords.canvas_x));
    if (coords?.canvas_y !== undefined) fd.append('canvas_y', String(coords.canvas_y));
    if (coords?.canvas_w !== undefined) fd.append('canvas_w', String(coords.canvas_w));
    if (coords?.canvas_h !== undefined) fd.append('canvas_h', String(coords.canvas_h));
    if (coords?.notes) fd.append('notes', coords.notes);
    fd.append('file', file);
    return requestJson<Asset>(`/api/boards/${boardId}/assets`, {
      method: 'POST',
      body: fd,
    });
  },

  patchAsset: (
    assetId: string,
    patch: Partial<Pick<Asset, 'canvas_x' | 'canvas_y' | 'canvas_w' | 'canvas_h' | 'z_index' | 'notes'>>,
  ) =>
    requestJson<Asset>(`/api/assets/${assetId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  deleteAsset: (assetId: string) =>
    requestJson<{ deleted: boolean }>(`/api/assets/${assetId}`, { method: 'DELETE' }),

  cropAsset: (
    assetId: string,
    body: { reset: true } | { x: number; y: number; width: number; height: number },
  ) =>
    requestJson<Asset>(`/api/assets/${assetId}/crop`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),

  createNote: (
    boardId: string,
    body: { content?: string; canvas_x?: number; canvas_y?: number },
  ) =>
    requestJson<Note>(`/api/boards/${boardId}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),

  patchNote: (
    noteId: string,
    patch: Partial<Pick<Note, 'content' | 'canvas_x' | 'canvas_y' | 'canvas_w' | 'canvas_h' | 'z_index'>>,
  ) =>
    requestJson<Note>(`/api/notes/${noteId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  deleteNote: (noteId: string) =>
    requestJson<{ deleted: boolean }>(`/api/notes/${noteId}`, { method: 'DELETE' }),

  uploadFontFile: (
    boardId: string,
    file: File,
    coords?: {
      canvas_x?: number;
      canvas_y?: number;
      canvas_w?: number;
      canvas_h?: number;
      notes?: string;
    },
  ) => {
    const fd = new FormData();
    if (coords?.canvas_x !== undefined) fd.append('canvas_x', String(coords.canvas_x));
    if (coords?.canvas_y !== undefined) fd.append('canvas_y', String(coords.canvas_y));
    if (coords?.canvas_w !== undefined) fd.append('canvas_w', String(coords.canvas_w));
    if (coords?.canvas_h !== undefined) fd.append('canvas_h', String(coords.canvas_h));
    if (coords?.notes) fd.append('notes', coords.notes);
    fd.append('file', file);
    return requestJson<FontAsset>(`/api/boards/${boardId}/fonts`, {
      method: 'POST',
      body: fd,
    });
  },

  patchFont: (
    fontId: string,
    patch: Partial<Pick<FontAsset, 'canvas_x' | 'canvas_y' | 'canvas_w' | 'canvas_h' | 'z_index' | 'notes'>>,
  ) =>
    requestJson<FontAsset>(`/api/fonts/${fontId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  deleteFont: (fontId: string) =>
    requestJson<{ deleted: boolean }>(`/api/fonts/${fontId}`, { method: 'DELETE' }),

  patchVersionFeedback: (versionId: string, feedback_note: string) =>
    requestJson<DesignVersion>(`/api/versions/${versionId}/feedback`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ feedback_note }),
    }),

  restoreBackup: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return requestJson<{ ok: boolean; boardsRestored: number; safetyBackup: string | null }>(
      '/api/restore',
      {
        method: 'POST',
        body: fd,
      },
    );
  },
};
