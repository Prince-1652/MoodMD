import { useCallback, useEffect, useState } from 'react';
import { Archive, Image, Pencil, Plus, StickyNote, Trash2, Type, X } from 'lucide-react';
import { toast } from 'sonner';
import { isDualPreviewTokens, type AnyPreviewTokens, type BoardSummary } from '@moodmd/shared';
import { api } from '../api/client.js';
import { MoodMdLogo } from '../components/MoodMdLogo.js';
import { BoardCardArt } from '../components/BoardCardArt.js';

function hexToRgb(h: string): [number, number, number] {
  const clean = h.replace('#', '');
  if (clean.length !== 6) return [24, 24, 27];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const r = Math.round(r1 * (1 - ratioB) + r2 * ratioB);
  const g = Math.round(g1 * (1 - ratioB) + g2 * ratioB);
  const b = Math.round(b1 * (1 - ratioB) + b2 * ratioB);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function getYiq(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000;
}

// Ensure white text (#FFFFFF) always has crisp contrast on colored home cards
// without altering the Design Preview tokens themselves.
function ensureWhiteTextContrast(hex: string): string {
  let curr = hex;
  for (let i = 0; i < 8 && getYiq(curr) > 135; i++) {
    curr = mixHex(curr, '#000000', 0.14);
  }
  return curr;
}

function getCardAppearance(board: BoardSummary) {
  if (!board.active_preview_tokens_json) {
    return {
      isDark: false,
      background: '#FFFFFF',
      borderColor: '#E4E4E7',
      boxShadow:
        'inset 0 0 22px rgba(244, 244, 245, 0.85), 0 4px 14px rgba(24, 24, 27, 0.05)',
      ink: '#18181B',
      mutedInk: '#71717A',
      badgeBg: 'rgba(24, 24, 27, 0.06)',
      badgeInk: '#3F3F46',
      artAccent: '#3F3F46',
      artSecondary: '#52525B',
      artGlow: undefined as string | undefined,
    };
  }

  try {
    const tokens = JSON.parse(board.active_preview_tokens_json) as AnyPreviewTokens;
    const palette = isDualPreviewTokens(tokens)
      ? tokens.modes[tokens.default_theme]
      : tokens.colors;
    const rawPrimary = palette.primary;
    const base = ensureWhiteTextContrast(rawPrimary);
    const secondary = palette.secondary || rawPrimary;

    // Smooth 5-step single-primary gradient: rich primary at top-left -> softly lighter at bottom-right
    const s0 = base;
    const s1 = mixHex(base, '#FFFFFF', 0.03);
    const s2 = mixHex(base, '#FFFFFF', 0.07);
    const s3 = mixHex(base, '#FFFFFF', 0.14);
    const s4 = mixHex(base, '#FFFFFF', 0.22);
    const softTint = mixHex(base, '#FFFFFF', 0.45);

    return {
      isDark: true,
      background: `linear-gradient(135deg, ${s0} 0%, ${s1} 32%, ${s2} 60%, ${s3} 82%, ${s4} 100%)`,
      borderColor: rgbToRgba(softTint, 0.35),
      boxShadow: `inset 0 0 6px ${rgbToRgba(softTint, 0.42)}, 0 6px 18px rgba(24, 24, 27, 0.1)`,
      ink: '#FFFFFF',
      mutedInk: 'rgba(255, 255, 255, 0.86)',
      badgeBg: 'rgba(255, 255, 255, 0.2)',
      badgeInk: '#FFFFFF',
      artAccent: rawPrimary,
      artSecondary: secondary,
    };
  } catch {
    return {
      isDark: false,
      background: '#FFFFFF',
      borderColor: '#E4E4E7',
      boxShadow:
        'inset 0 0 22px rgba(244, 244, 245, 0.85), 0 4px 14px rgba(24, 24, 27, 0.05)',
      ink: '#18181B',
      mutedInk: '#71717A',
      badgeBg: 'rgba(24, 24, 27, 0.06)',
      badgeInk: '#3F3F46',
      artAccent: '#3F3F46',
      artSecondary: '#52525B',
      artGlow: undefined as string | undefined,
    };
  }
}

function BoardCard({
  board,
  onOpen,
  onEdit,
  onDelete,
}: {
  board: BoardSummary;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const appearance = getCardAppearance(board);

  return (
    <div
      onClick={onOpen}
      style={{
        background: appearance.background,
        border: `1px solid ${appearance.borderColor}`,
        boxShadow: appearance.boxShadow,
        color: appearance.ink,
      }}
      className="group relative flex h-48 cursor-pointer overflow-hidden rounded-2xl p-5 transition-transform duration-200 hover:-translate-y-0.5"
    >
      {/* Top-right Actions: Version badge, Edit, Delete */}
      <div className="absolute top-3.5 right-3.5 z-30 flex items-center gap-1">
        <span
          style={{
            backgroundColor: appearance.badgeBg,
            color: appearance.badgeInk,
          }}
          className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
        >
          {board.active_version_number ? `v${board.active_version_number}` : 'Draft'}
        </span>
        <button
          type="button"
          title="Edit board"
          aria-label={`Edit ${board.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          style={{ color: appearance.mutedInk }}
          className="cursor-pointer rounded-full p-1.5 opacity-75 transition hover:bg-black/10 hover:opacity-100"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Delete board"
          aria-label={`Delete ${board.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          style={{ color: appearance.mutedInk }}
          className="cursor-pointer rounded-full p-1.5 opacity-75 transition hover:bg-black/10 hover:text-red-500 hover:opacity-100"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Left Column: Title + tight description grouped at top, metadata at bottom */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-between pr-2">
        <div>
          <h2 className="truncate pr-16 text-lg font-bold tracking-tight">{board.name}</h2>

          <p
            style={{ color: appearance.mutedInk }}
            className="mt-1.5 line-clamp-3 pr-2 text-[13px] leading-[18px] break-words [overflow-wrap:anywhere]"
          >
            {board.description || (
              <span className="opacity-75">Mood canvas & DESIGN.md workspace</span>
            )}
          </p>
        </div>

        <div
          style={{ color: appearance.mutedInk }}
          className="flex items-center gap-3.5 text-[11px] font-medium"
        >
          <span className="flex items-center gap-1">
            <Image className="h-3.5 w-3.5" />
            {board.asset_count}
          </span>
          <span className="flex items-center gap-1">
            <StickyNote className="h-3.5 w-3.5" />
            {board.note_count}
          </span>
          <span className="flex items-center gap-1">
            <Type className="h-3.5 w-3.5" />
            {board.font_count}
          </span>
          <span className="opacity-75">{new Date(board.updated_at).toLocaleDateString()}</span>
        </div>
      </div>

      {/* Right Side: Layered Collage Illustration */}
      <div className="pointer-events-none relative -mr-2 -mb-2 flex items-end justify-end">
        <BoardCardArt
          boardId={board.id}
          accent={appearance.artAccent}
          secondary={appearance.artSecondary}
          isDarkCard={appearance.isDark}
        />
      </div>
    </div>
  );
}

export function BoardsPage({
  refreshTick,
  onNavigate,
}: {
  refreshTick: number;
  onNavigate: (hash: string) => void;
}) {
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<BoardSummary | null>(null);
  const [deleteCountdown, setDeleteCountdown] = useState(5);

  useEffect(() => {
    if (!confirmDelete) return;
    setDeleteCountdown(5);
    const id = window.setInterval(() => {
      setDeleteCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [confirmDelete]);

  const load = useCallback(async () => {
    try {
      const list = await api.listBoards();
      setBoards(list);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const openCreateModal = () => {
    setModalMode('create');
    setEditingBoardId(null);
    setFormName('');
    setFormDesc('');
    setFormError(null);
  };

  const openEditModal = (board: BoardSummary) => {
    setModalMode('edit');
    setEditingBoardId(board.id);
    setFormName(board.name);
    setFormDesc(board.description);
    setFormError(null);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      if (modalMode === 'edit' && editingBoardId) {
        await api.updateBoard(editingBoardId, {
          name: formName.trim(),
          description: formDesc.trim(),
        });
        setModalMode(null);
        await load();
      } else {
        const board = await api.createBoard({
          name: formName.trim(),
          description: formDesc.trim() || undefined,
        });
        setModalMode(null);
        onNavigate(`#/board/${board.id}`);
      }
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (board: BoardSummary) => {
    if (deleteCountdown > 0) return;
    try {
      await api.deleteBoard(board.id);
      setConfirmDelete(null);
      await load();
      toast.success(`Deleted "${board.name}"`);
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      toast.error(msg);
    }
  };

  return (
    <div className="min-h-screen w-full bg-stone-100/70">
      <header className="sticky top-0 z-30 w-full border-b border-stone-200/90 bg-white/95 backdrop-blur-xs">
        <div className="flex h-14 w-full items-center justify-between px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <MoodMdLogo className="h-9 w-9 shrink-0 rounded-xl shadow-xs" />
            <div>
              <h1 className="text-sm font-bold tracking-tight text-stone-900">MoodMD</h1>
              <p className="text-xs text-stone-500">Offline Moodboard to DESIGN.md Studio</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href="/api/backup"
              download
              className="inline-flex h-9 items-center gap-2 rounded-full border border-stone-200 bg-white px-4 text-xs font-medium text-stone-700 transition hover:bg-stone-50 hover:text-stone-900"
            >
              <Archive className="h-3.5 w-3.5" />
              Backup Data (.zip)
            </a>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full bg-stone-900 px-4 text-xs font-medium text-white transition hover:bg-stone-800"
            >
              <Plus className="h-3.5 w-3.5" />
              New Board
            </button>
          </div>
        </div>
      </header>

      <main className="w-full px-6 py-8 lg:px-8">
        {error && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-20 text-center text-sm text-stone-500">Loading boards...</div>
        ) : boards.length === 0 ? (
          <div className="mx-auto flex max-w-lg flex-col items-center rounded-3xl border border-dashed border-stone-300 bg-white px-8 py-14 text-center shadow-xs">
            <div className="relative mb-6 h-24 w-44">
              <div className="absolute top-2 left-2 flex h-16 w-20 -rotate-6 items-center justify-center rounded-xl border border-stone-200 bg-stone-100 shadow-xs">
                <Image className="h-5 w-5 text-stone-400" />
              </div>
              <div className="absolute top-0 left-12 z-10 flex h-18 w-20 rotate-2 flex-col items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 shadow-xs">
                <span className="text-xl font-bold text-indigo-900">Aa</span>
                <span className="text-[9px] font-medium text-indigo-500">Font</span>
              </div>
              <div className="absolute top-3 right-2 flex h-16 w-20 rotate-6 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 shadow-xs">
                <StickyNote className="h-5 w-5 text-amber-500" />
              </div>
            </div>

            <h2 className="text-base font-semibold text-stone-900">Start your first moodboard</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-stone-500">
              Drop screenshots, inspiration photos, sticky notes, and local fonts onto a canvas—then synthesize a live Stitch Bento preview and DESIGN.md locally.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-6 inline-flex h-9 cursor-pointer items-center gap-2 rounded-full bg-stone-900 px-5 text-xs font-medium text-white transition hover:bg-stone-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Board
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {boards.map((board) => (
              <BoardCard
                key={board.id}
                board={board}
                onOpen={() => onNavigate(`#/board/${board.id}`)}
                onEdit={() => openEditModal(board)}
                onDelete={() => setConfirmDelete(board)}
              />
            ))}
          </div>
        )}
      </main>

      {/* Create / Edit Board Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-stone-900">
                {modalMode === 'edit' ? 'Edit Moodboard' : 'Create Moodboard'}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleFormSubmit(e)} className="mt-4 flex flex-col gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">Board Name</label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Earthbound Nomad"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-stone-700">
                    Description (optional)
                  </label>
                  <span className="text-[11px] tabular-nums text-stone-400">
                    {formDesc.length}/95
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={95}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Brief product or aesthetic context"
                  className="w-full resize-none rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {formError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-full border border-stone-200 px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                >
                  {submitting
                    ? modalMode === 'edit'
                      ? 'Saving...'
                      : 'Creating...'
                    : modalMode === 'edit'
                      ? 'Save Changes'
                      : 'Create Board'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Board Confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-5 shadow-xl">
            <h2 className="text-sm font-semibold text-stone-900">Delete "{confirmDelete.name}"?</h2>
            <p className="mt-2 text-xs text-stone-600">
              This permanently removes all images, sticky notes, fonts, and generated DESIGN.md versions on this board.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-full border border-stone-200 px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteCountdown > 0}
                onClick={() => void handleDelete(confirmDelete)}
                className="rounded-full bg-red-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-red-300"
              >
                {deleteCountdown > 0 ? `Delete (${deleteCountdown}s)` : 'Delete Now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
