import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, MessageSquarePlus } from 'lucide-react';
import type { DesignVersion } from '@moodmd/shared';
import { useWorkspaceStore } from '../../store/workspaceStore.js';

interface Props {
  versions: DesignVersion[];
  activeVersionId: string | null;
  selectedVersion: DesignVersion;
}

export function VersionBar({ versions, activeVersionId, selectedVersion }: Props) {
  const setSelectedVersionId = useWorkspaceStore((s) => s.setSelectedVersionId);
  const updateBoardMeta = useWorkspaceStore((s) => s.updateBoardMeta);
  const saveFeedback = useWorkspaceStore((s) => s.saveFeedback);
  const setToast = useWorkspaceStore((s) => s.setToast);

  const [feedbackDraft, setFeedbackDraft] = useState(selectedVersion.feedback_note);
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef(feedbackDraft);
  const verIdRef = useRef(selectedVersion.id);
  const origFeedbackRef = useRef(selectedVersion.feedback_note);

  useEffect(() => {
    setFeedbackDraft(selectedVersion.feedback_note);
    draftRef.current = selectedVersion.feedback_note;
    verIdRef.current = selectedVersion.id;
    origFeedbackRef.current = selectedVersion.feedback_note;
  }, [selectedVersion.id, selectedVersion.feedback_note]);

  const flushFeedback = async () => {
    if (draftRef.current !== origFeedbackRef.current) {
      origFeedbackRef.current = draftRef.current;
      await saveFeedback(verIdRef.current, draftRef.current);
    }
  };

  useEffect(() => {
    return () => {
      if (draftRef.current !== origFeedbackRef.current) {
        void saveFeedback(verIdRef.current, draftRef.current);
      }
    };
  }, [saveFeedback]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dropdownOpen]);

  const isActive = activeVersionId === selectedVersion.id;
  const sortedVersions = [...versions].sort((a, b) => b.version - a.version);

  return (
    <aside className="flex h-full flex-col justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
      <div className="flex flex-col gap-4">
        {/* Custom Styled Version Dropdown + Active Status */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
              Version
            </span>
            {isActive ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                <Check className="h-3 w-3" />
                Active
              </span>
            ) : (
              <button
                type="button"
                onClick={() =>
                  void updateBoardMeta({ active_version_id: selectedVersion.id }).then(() =>
                    setToast(`v${selectedVersion.version} set as active`),
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-[11px] font-medium text-stone-700 transition hover:bg-stone-100"
              >
                <Check className="h-3 w-3" />
                Set Active
              </button>
            )}
          </div>

          <div ref={dropdownRef} className="relative">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={dropdownOpen}
              aria-label="Version"
              onClick={() => setDropdownOpen((o) => !o)}
              className="flex h-10 w-full cursor-pointer items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-xs font-semibold text-stone-900 transition hover:border-stone-300 hover:bg-white focus:border-stone-900 focus:bg-white focus:outline-none"
            >
              <span className="flex items-center gap-2">
                <span>v{selectedVersion.version}</span>
                {isActive && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                    Active
                  </span>
                )}
              </span>
              <ChevronDown
                className={`h-4 w-4 text-stone-500 transition-transform ${
                  dropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {dropdownOpen && (
              <div
                role="listbox"
                aria-label="Select version"
                className="absolute right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg"
              >
                {sortedVersions.map((v) => {
                  const selected = v.id === selectedVersion.id;
                  const active = v.id === activeVersionId;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        setDropdownOpen(false);
                        if (v.id !== selectedVersion.id) {
                          void flushFeedback();
                          setSelectedVersionId(v.id);
                        }
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs transition ${
                        selected
                          ? 'bg-stone-900 font-semibold text-white'
                          : 'font-medium text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span>v{v.version}</span>
                        {active && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              selected
                                ? 'bg-white/20 text-white'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            Active
                          </span>
                        )}
                      </span>
                      {selected && <Check className="h-3.5 w-3.5" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="text-[11px] text-stone-400">
            Created {new Date(selectedVersion.created_at).toLocaleString()}
          </div>
        </div>

        <div className="h-px bg-stone-100" />

        {/* Synthesis Summary */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
            Summary
          </span>
          <p className="text-xs leading-relaxed text-stone-700">
            {selectedVersion.synthesis_summary || 'No synthesis summary recorded.'}
          </p>
        </div>
      </div>

      {/* Feedback Note */}
      <div className="flex flex-col gap-2 border-t border-stone-100 pt-4">
        <label
          htmlFor="moodmd-feedback-note"
          className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-stone-500 uppercase"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          Feedback for Next Version
        </label>
        <textarea
          id="moodmd-feedback-note"
          rows={3}
          value={feedbackDraft}
          onChange={(e) => {
            setFeedbackDraft(e.target.value);
            draftRef.current = e.target.value;
          }}
          onBlur={() => void flushFeedback()}
          placeholder={`Feedback on v${selectedVersion.version} (e.g. "make buttons full pill 9999px")...`}
          className="w-full resize-none rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-xs leading-relaxed text-stone-800 placeholder:text-stone-400 focus:border-stone-400 focus:bg-white focus:outline-none"
        />
        <button
          type="button"
          disabled={savingFeedback || feedbackDraft === selectedVersion.feedback_note}
          onClick={async () => {
            setSavingFeedback(true);
            try {
              await flushFeedback();
              setToast(`Feedback saved on v${selectedVersion.version}`);
            } finally {
              setSavingFeedback(false);
            }
          }}
          className="inline-flex h-8 w-full cursor-pointer items-center justify-center rounded-full bg-stone-900 px-4 text-xs font-medium text-white transition hover:bg-stone-800 disabled:pointer-events-none disabled:opacity-40"
        >
          {savingFeedback ? 'Saving...' : 'Save Feedback'}
        </button>
      </div>
    </aside>
  );
}
