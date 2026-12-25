import { useState, type ReactNode } from 'react';
import { Check, Code2, Copy, FileText, Globe, Smartphone } from 'lucide-react';
import type { Platform, TargetPlatforms } from '@moodmd/shared';

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded bg-stone-200/70 px-1.5 py-0.5 font-mono text-[11px] text-stone-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-stone-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-stone-400 underline-offset-2 hover:text-stone-900"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return part;
  });
}

export function SimpleMarkdown({ content, compact = false }: { content: string; compact?: boolean }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre
          key={blocks.length}
          className={
            compact
              ? 'note-scroll my-2 overflow-x-auto rounded-lg bg-stone-900 p-2.5 font-mono text-[11px] leading-relaxed text-stone-100'
              : 'my-3 overflow-x-auto rounded-lg bg-stone-900 p-3.5 font-mono text-xs text-stone-100'
          }
        >
          {codeLines.join('\n')}
        </pre>,
      );
      continue;
    }

    if (/^\s*---+\s*$/.test(line)) {
      blocks.push(<hr key={blocks.length} className={compact ? 'my-2.5 border-stone-200' : 'my-4 border-stone-200'} />);
      i++;
      continue;
    }

    if (line.startsWith('|') && i + 1 < lines.length && lines[i + 1].includes('---')) {
      const parseRow = (row: string) =>
        row
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={blocks.length} className="my-3 overflow-x-auto rounded-lg border border-stone-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-stone-50 text-stone-700">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="border-b border-stone-200 px-3 py-2 font-semibold">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-stone-100 last:border-none">
                  {r.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-stone-700">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (line.startsWith('# ')) {
      blocks.push(
        <h1
          key={blocks.length}
          className={
            compact
              ? 'mt-1 mb-1.5 text-sm font-bold text-stone-900'
              : 'mt-2 mb-3 text-xl font-bold text-stone-900'
          }
        >
          {renderInline(line.slice(2))}
        </h1>,
      );
      i++;
      continue;
    }

    if (line.startsWith('## ')) {
      blocks.push(
        <h2
          key={blocks.length}
          className={
            compact
              ? 'mt-3 mb-1.5 border-b border-stone-200 pb-0.5 text-xs font-semibold text-stone-900'
              : 'mt-5 mb-2 border-b border-stone-200 pb-1 text-base font-semibold text-stone-900'
          }
        >
          {renderInline(line.slice(3))}
        </h2>,
      );
      i++;
      continue;
    }

    if (line.startsWith('### ') || line.startsWith('#### ')) {
      const text = line.replace(/^#{3,4}\s+/, '');
      blocks.push(
        <h3
          key={blocks.length}
          className={
            compact
              ? 'mt-2.5 mb-1 text-xs font-semibold text-stone-800'
              : 'mt-4 mb-1.5 text-sm font-semibold text-stone-800'
          }
        >
          {renderInline(text)}
        </h3>,
      );
      i++;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul
          key={blocks.length}
          className={
            compact
              ? 'my-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-stone-700'
              : 'my-2 list-disc space-y-1 pl-5 text-sm text-stone-700'
          }
        >
          {items.map((it, idx) => (
            <li key={idx}>{renderInline(it)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol
          key={blocks.length}
          className={
            compact
              ? 'my-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-stone-700'
              : 'my-2 list-decimal space-y-1 pl-5 text-sm text-stone-700'
          }
        >
          {items.map((it, idx) => (
            <li key={idx}>{renderInline(it)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    if (line.trim() === '') {
      i++;
      continue;
    }

    blocks.push(
      <p
        key={blocks.length}
        className={
          compact
            ? 'my-1.5 text-xs leading-relaxed text-stone-700'
            : 'my-2 text-sm leading-relaxed text-stone-700'
        }
      >
        {renderInline(line)}
      </p>,
    );
    i++;
  }

  return <div>{blocks}</div>;
}

export function DesignMdViewer({
  markdown,
  targetPlatforms = 'web',
  activePlatform = 'web',
  onSelectPlatform,
}: {
  markdown: string | null;
  targetPlatforms?: TargetPlatforms;
  activePlatform?: Platform;
  onSelectPlatform?: (platform: Platform) => void;
}) {
  const [mode, setMode] = useState<'rendered' | 'raw'>('rendered');
  const [copied, setCopied] = useState(false);

  const hasContent = Boolean(markdown && markdown.trim().length > 0);

  const onCopy = () => {
    if (!markdown) return;
    void navigator.clipboard?.writeText(markdown);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div className="rounded-2xl border border-stone-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-full border border-stone-200/90 bg-stone-100/90 p-1">
            <button
              type="button"
              onClick={() => setMode('rendered')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all ${
                mode === 'rendered'
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Rendered</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('raw')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all ${
                mode === 'raw'
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>Raw</span>
            </button>
          </div>

          {targetPlatforms === 'both' && onSelectPlatform && (
            <div
              role="group"
              aria-label="DESIGN.md platform"
              className="inline-flex items-center gap-1 rounded-full border border-stone-200/90 bg-stone-100/90 p-1"
            >
              <button
                type="button"
                onClick={() => onSelectPlatform('web')}
                className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all ${
                  activePlatform === 'web'
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Web</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectPlatform('mobile')}
                className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all ${
                  activePlatform === 'mobile'
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>App</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={!hasContent}
          onClick={onCopy}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50 hover:text-stone-900 disabled:pointer-events-none disabled:opacity-40"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy DESIGN.md'}</span>
        </button>
      </div>

      <div className="p-5">
        {!hasContent ? (
          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-6 py-10 text-center text-xs text-stone-500">
            Not generated yet — ask your AI IDE to derive it from this Bento preview
          </div>
        ) : mode === 'rendered' ? (
          <SimpleMarkdown content={markdown!} />
        ) : (
          <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-stone-800">
            {markdown}
          </pre>
        )}
      </div>
    </div>
  );
}
