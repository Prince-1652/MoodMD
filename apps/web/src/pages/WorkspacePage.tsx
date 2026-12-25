import { useEffect, useState } from 'react';
import { ArrowLeft, Download, FileArchive, FileText, LayoutGrid, Sparkles, X } from 'lucide-react';
import type { DesignVersion, Platform, TargetPlatforms } from '@moodmd/shared';
import { useWorkspaceStore } from '../store/workspaceStore.js';
import { useBoardFonts } from '../hooks/useBoardFonts.js';
import { MoodCanvas } from '../components/canvas/MoodCanvas.js';
import { BentoPreview } from '../components/preview/BentoPreview.js';
import { VersionBar } from '../components/preview/VersionBar.js';
import { DesignMdViewer } from '../components/preview/DesignMdViewer.js';

type SaveFilePickerFn = (options?: {
  suggestedName?: string;
  types?: Array<{ description?: string; accept: Record<string, string[]> }>;
}) => Promise<{
  createWritable: () => Promise<{
    write: (data: string | Blob) => Promise<void>;
    close: () => Promise<void>;
  }>;
}>;

export function WorkspacePage({
  boardId,
  onNavigate,
}: {
  boardId: string;
  onNavigate: (hash: string) => void;
}) {
  const detail = useWorkspaceStore((s) => s.detail);
  const selectedVersionId = useWorkspaceStore((s) => s.selectedVersionId);
  const loading = useWorkspaceStore((s) => s.loading);
  const error = useWorkspaceStore((s) => s.error);
  const loadBoard = useWorkspaceStore((s) => s.loadBoard);
  const clearBoard = useWorkspaceStore((s) => s.clearBoard);
  const updateBoardMeta = useWorkspaceStore((s) => s.updateBoardMeta);
  const setToast = useWorkspaceStore((s) => s.setToast);

  const [tab, setTab] = useState<'canvas' | 'preview'>('canvas');
  const [activePlatform, setActivePlatform] = useState<Platform>('web');
  const [nameDraft, setNameDraft] = useState('');
  const [showDownloadDialog, setShowDownloadDialog] = useState(false);

  useEffect(() => {
    void loadBoard(boardId);
    return () => clearBoard();
  }, [boardId, loadBoard, clearBoard]);

  useEffect(() => {
    if (detail?.board) {
      setNameDraft(detail.board.name);
    }
  }, [detail?.board]);

  useBoardFonts(detail?.fonts ?? []);

  if (loading && !detail) {
    return (
      <div className="flex h-screen items-center justify-center bg-stone-50 text-sm text-stone-500">
        Loading workspace...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-stone-50">
        <p className="text-sm text-red-600">{error ?? 'Board not found'}</p>
        <button
          type="button"
          onClick={() => onNavigate('#/')}
          className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700"
        >
          Back to Boards
        </button>
      </div>
    );
  }

  const { board, versions } = detail;
  const selectedVersion =
    versions.find((v) => v.id === selectedVersionId) ??
    versions.find((v) => v.id === board.active_version_id) ??
    versions[0] ??
    null;

  const activeVersion = versions.find((v) => v.id === board.active_version_id) ?? versions[0] ?? null;
  const effectivePlatform: Platform =
    board.target_platforms === 'mobile'
      ? 'mobile'
      : board.target_platforms === 'web'
        ? 'web'
        : activePlatform;

  const getVersionMarkdown = (ver: DesignVersion | null): string | null => {
    if (!ver) return null;
    if (effectivePlatform === 'mobile') {
      return ver.design_md_mobile ?? null;
    }
    return ver.design_md_web ?? (board.target_platforms === 'web' ? ver.design_md : null);
  };

  const selectedMarkdown = getVersionMarkdown(selectedVersion);
  const downloadTargetVersion = activeVersion ?? selectedVersion;
  const isBothPlatforms = board.target_platforms === 'both';
  const webDownloadMd =
    downloadTargetVersion?.design_md_web ??
    (board.target_platforms === 'web' ? downloadTargetVersion?.design_md ?? null : null);
  const mobileDownloadMd = downloadTargetVersion?.design_md_mobile ?? null;
  const canDownload = Boolean(
    downloadTargetVersion &&
      (isBothPlatforms
        ? webDownloadMd?.trim() && mobileDownloadMd?.trim()
        : board.target_platforms === 'mobile'
          ? mobileDownloadMd?.trim()
          : webDownloadMd?.trim()),
  );
  const downloadFileName = isBothPlatforms ? `${board.slug}-DESIGN.zip` : 'DESIGN.md';
  const downloadThemeName = (() => {
    if (!downloadTargetVersion) return '';
    try {
      return (JSON.parse(downloadTargetVersion.preview_tokens_json) as { theme_name?: string })
        .theme_name ?? '';
    } catch {
      return '';
    }
  })();
  const previewTabBadge = selectedVersion
    ? `v${selectedVersion.version}`
    : 'Empty';

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== board.name) {
      void updateBoardMeta({ name: trimmed }).catch((err) => {
        setNameDraft(board.name);
        setToast((err as Error).message);
      });
    } else {
      setNameDraft(board.name);
    }
  };

  const handleDownloadDesignMd = async () => {
    const targetVersion = downloadTargetVersion;
    if (!targetVersion || !canDownload) return;
    setShowDownloadDialog(false);

    if (isBothPlatforms) {
      const res = await fetch(
        `/api/boards/${board.id}/download?versionId=${encodeURIComponent(targetVersion.id)}`,
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setToast(body.error || 'Failed to build DESIGN.zip');
        return;
      }
      const zipBlob = await res.blob();
      const picker = (window as unknown as { showSaveFilePicker?: SaveFilePickerFn })
        .showSaveFilePicker;
      if (typeof picker === 'function') {
        try {
          const handle = await picker({
            suggestedName: downloadFileName,
            types: [{ description: 'ZIP Archive', accept: { 'application/zip': ['.zip'] } }],
          });
          const writable = await handle.createWritable();
          await writable.write(zipBlob);
          await writable.close();
          setToast(`Saved ${downloadFileName} (v${targetVersion.version})`);
          return;
        } catch (err) {
          if ((err as DOMException)?.name === 'AbortError') return;
        }
      }

      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = downloadFileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setToast(`Downloaded ${downloadFileName} (v${targetVersion.version})`);
      return;
    }

    const singleMarkdown = board.target_platforms === 'mobile' ? mobileDownloadMd : webDownloadMd;
    if (!singleMarkdown) return;
    const platformLabel = board.target_platforms === 'mobile' ? 'mobile' : 'web';

    const picker = (window as unknown as { showSaveFilePicker?: SaveFilePickerFn })
      .showSaveFilePicker;
    if (typeof picker === 'function') {
      try {
        const handle = await picker({
          suggestedName: 'DESIGN.md',
          types: [{ description: 'Markdown Document', accept: { 'text/markdown': ['.md'] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(singleMarkdown);
        await writable.close();
        setToast(`Saved DESIGN.md (v${targetVersion.version} ${platformLabel})`);
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
        // Fall through to standard browser download if Save File Picker is blocked
      }
    }

    const blob = new Blob([singleMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'DESIGN.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setToast(`Downloaded DESIGN.md (v${targetVersion.version} ${platformLabel})`);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-stone-50">
      {/* Top Bar */}
      <header className="z-30 grid h-14 w-full shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-stone-200/90 bg-white/95 px-5 backdrop-blur-xs">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('#/')}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 transition hover:bg-stone-50 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Boards</span>
          </button>

          <div className="h-4 w-px shrink-0 bg-stone-200" />

          <div className="flex min-w-0 items-center">
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
              aria-label="Board name"
              className="min-w-24 max-w-64 truncate rounded-lg px-2 py-1 text-base font-bold text-stone-900 transition hover:bg-stone-100 focus:bg-stone-100 focus:ring-1 focus:ring-stone-300 focus:outline-none"
            />
          </div>
        </div>

        {/* Centered 2-Tab Pill Switcher */}
        <div className="inline-flex items-center gap-1 rounded-full border border-stone-200/90 bg-stone-100/90 p-1">
          <button
            type="button"
            onClick={() => setTab('canvas')}
            className={`inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-4 text-xs font-medium whitespace-nowrap transition-all ${
              tab === 'canvas'
                ? 'bg-stone-900 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Mood Canvas</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('preview')}
            className={`inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-4 text-xs font-medium whitespace-nowrap transition-all ${
              tab === 'preview'
                ? 'bg-stone-900 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Design Preview ({previewTabBadge})</span>
          </button>
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <div
            role="group"
            aria-label="Target platforms"
            className="inline-flex items-center gap-0.5 rounded-full border border-stone-200/90 bg-stone-100/90 p-0.5"
          >
            {(
              [
                { value: 'web', label: 'Web' },
                { value: 'mobile', label: 'App' },
                { value: 'both', label: 'Both' },
              ] as Array<{ value: TargetPlatforms; label: string }>
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  if (opt.value === board.target_platforms) return;
                  void updateBoardMeta({ target_platforms: opt.value }).catch((err) =>
                    setToast((err as Error).message),
                  );
                }}
                className={`inline-flex h-7 cursor-pointer items-center rounded-full px-3 text-xs font-medium transition-all ${
                  board.target_platforms === opt.value
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!canDownload}
            onClick={() => setShowDownloadDialog(true)}
            aria-label={isBothPlatforms ? 'Download DESIGN.zip' : 'Download DESIGN.md'}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-stone-900 px-4 text-xs font-medium whitespace-nowrap text-white shadow-xs transition-all duration-200 ease-out hover:bg-stone-800 active:bg-stone-700 disabled:pointer-events-none disabled:opacity-40"
          >
            <span className="relative h-3.5 w-3.5 shrink-0">
              <FileText
                className={`absolute inset-0 h-3.5 w-3.5 transition-all duration-200 ease-out ${
                  isBothPlatforms
                    ? 'scale-75 opacity-0 blur-[2px]'
                    : 'scale-100 opacity-100 blur-none'
                }`}
              />
              <FileArchive
                className={`absolute inset-0 h-3.5 w-3.5 transition-all duration-200 ease-out ${
                  isBothPlatforms
                    ? 'scale-100 opacity-100 blur-none'
                    : 'scale-75 opacity-0 blur-[2px]'
                }`}
              />
            </span>
            <span>Download</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="min-h-0 flex-1 overflow-hidden">
        {tab === 'canvas' ? (
          <MoodCanvas detail={detail} />
        ) : (
          <div className="h-full overflow-y-auto px-6 py-6 lg:px-8">
            <div className="flex w-full flex-col gap-6">
              {selectedVersion ? (
                <>
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-10 lg:items-stretch">
                    <div className="min-w-0 lg:col-span-7">
                      <BentoPreview tokensJson={selectedVersion.preview_tokens_json} />
                    </div>
                    <div className="min-w-0 lg:col-span-3">
                      <VersionBar
                        versions={versions}
                        activeVersionId={board.active_version_id}
                        selectedVersion={selectedVersion}
                      />
                    </div>
                  </div>
                  <DesignMdViewer
                    markdown={selectedMarkdown}
                    targetPlatforms={board.target_platforms}
                    activePlatform={effectivePlatform}
                    onSelectPlatform={setActivePlatform}
                  />
                </>
              ) : (
                <div className="mx-auto flex max-w-lg flex-col items-center rounded-3xl border border-dashed border-stone-300 bg-white px-8 py-14 text-center shadow-xs">
                  <div className="mb-5 grid w-40 grid-cols-4 gap-1.5 rounded-xl border border-stone-200 bg-stone-100 p-2.5">
                    <div className="flex flex-col gap-1">
                      <span className="h-4 rounded bg-stone-300" />
                      <span className="h-4 rounded bg-stone-300" />
                      <span className="h-4 rounded bg-stone-300" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="h-6 rounded bg-stone-200" />
                      <span className="h-6 rounded bg-stone-200" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="h-6 rounded bg-stone-200" />
                      <span className="h-6 rounded bg-stone-300" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="h-4 rounded bg-stone-200" />
                      <span className="h-8 rounded bg-stone-300" />
                    </div>
                  </div>
                  <h2 className="text-sm font-semibold text-stone-900">
                    No design versions synthesized yet
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-stone-500">
                    Add images, sticky notes, or fonts on the Mood Canvas, then ask your AI IDE to synthesize board{' '}
                    <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-stone-900">
                      {board.slug}
                    </code>{' '}
                    via MCP. This preview auto-refreshes when v1 is saved.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('canvas')}
                    className="mt-5 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-stone-900 px-4 text-xs font-medium text-white transition hover:bg-stone-800"
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    <span>Open Mood Canvas</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {showDownloadDialog && downloadTargetVersion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="download-design-title"
            className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4 text-stone-700" />
                <h2 id="download-design-title" className="text-sm font-semibold text-stone-900">
                  {isBothPlatforms ? 'Download DESIGN.zip' : 'Download DESIGN.md'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDownloadDialog(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3.5 space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500">Board</span>
                <span className="font-semibold text-stone-900">{board.name}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500">Version</span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900">
                  <span>v{downloadTargetVersion.version}</span>
                  {board.active_version_id === downloadTargetVersion.id && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                      Active
                    </span>
                  )}
                </span>
              </div>
              {downloadThemeName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500">Theme</span>
                  <span className="truncate font-medium text-stone-800">{downloadThemeName}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500">File</span>
                <span className="font-mono font-medium text-stone-800">
                  {isBothPlatforms ? `${downloadFileName} (web + mobile)` : 'DESIGN.md'}
                </span>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDownloadDialog(false)}
                className="inline-flex h-8 cursor-pointer items-center rounded-full border border-stone-200 px-4 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadDesignMd()}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-stone-900 px-4 text-xs font-medium text-white hover:bg-stone-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
