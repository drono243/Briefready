import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { OcrPage, OcrStoredFile } from '../types/ocr.ts';
import {
  buildConfirmedTextFromPages,
  countEditedLines,
  countUncertainLines,
  formatBytes,
  getTotalLineCount,
} from '../lib/ocrValidation.ts';
import { OcrDocumentViewer } from './OcrDocumentViewer.tsx';

interface OcrQuickCheckCardProps {
  file: OcrStoredFile;
  pages: OcrPage[];
  isSubmitting: boolean;
  defaultShowAll?: boolean;
  error?: { message: string; canRetry?: boolean } | null;
  onUpdateLine: (pageNum: number, lineId: string, text: string) => void;
  onUndoLine: (pageNum: number, lineId: string) => void;
  onUndoAll: () => void;
  onRemove: () => void;
  onGetResults: () => void;
}

export function OcrQuickCheckCard({
  file,
  pages,
  isSubmitting,
  defaultShowAll = false,
  error = null,
  onUpdateLine,
  onUndoLine,
  onUndoAll,
  onRemove,
  onGetResults,
}: OcrQuickCheckCardProps) {
  const [showAllText, setShowAllText] = useState(defaultShowAll);
  const [activePage, setActivePage] = useState<number>(() => {
    const firstUncertain = pages.find((p) => p.lines.some((l) => l.uncertain));
    return firstUncertain?.page ?? pages[0]?.page ?? 1;
  });
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (defaultShowAll) {
      setShowAllText(true);
    }
  }, [defaultShowAll]);

  const uncertainItems = useMemo(() => {
    const items: Array<{
      page: number;
      lineNumber: number;
      id: string;
      text: string;
      originalText: string;
      note?: string;
      edited: boolean;
    }> = [];
    for (const p of pages) {
      p.lines.forEach((line, idx) => {
        if (line.uncertain || line.edited) {
          // Keep edited uncertain items visible in the list until user clicks Get results so edits don't disappear mid-typing.
          if (line.uncertain || /\[unclear\]/i.test(line.originalText) || line.note) {
            items.push({
              page: p.page,
              lineNumber: idx + 1,
              id: line.id,
              text: line.text,
              originalText: line.originalText,
              note: line.note,
              edited: line.edited,
            });
          }
        }
      });
    }
    return items;
  }, [pages]);

  const remainingUncertainCount = useMemo(() => countUncertainLines(pages), [pages]);
  const editedCount = useMemo(() => countEditedLines(pages), [pages]);
  const totalLines = useMemo(() => getTotalLineCount(pages), [pages]);
  const assembledText = useMemo(() => buildConfirmedTextFromPages(pages), [pages]);
  const hasAnyUncertainSection = uncertainItems.length > 0;
  const activePageObj = useMemo(
    () => pages.find((p) => p.page === activePage) ?? pages[0] ?? null,
    [pages, activePage]
  );

  useEffect(() => {
    if (hasAnyUncertainSection && !showAllText) {
      firstInputRef.current?.focus({ preventScroll: true });
    }
  }, [hasAnyUncertainSection, showAllText]);

  return (
    <div
      role="region"
      aria-label="Quick check extracted text"
      className="mt-4 rounded-[18px] border border-line-strong bg-surface-raised p-4 sm:p-5 space-y-4"
    >
      {/* Compact header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] leading-[22px] font-semibold text-ink">
              Quick check
            </h2>
            {remainingUncertainCount > 0 ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-unclear-border bg-unclear-bg text-[12px] font-medium text-unclear">
                <AlertTriangle size={12} aria-hidden="true" />
                <span>
                  {remainingUncertainCount}{' '}
                  {remainingUncertainCount === 1 ? 'uncertain line' : 'uncertain lines'}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-confirmed-border bg-confirmed-bg text-[12px] font-medium text-confirmed">
                <CheckCircle2 size={12} aria-hidden="true" />
                <span>Text looks clear</span>
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[12px] leading-[18px] text-ink-3 truncate">
            {file.name} · {formatBytes(file.size)} · {pages.length}{' '}
            {pages.length === 1 ? 'page' : 'pages'}
            {file.isSample ? ' · Sample scan' : ''}
            {editedCount > 0 ? ` · ${editedCount} edited` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {editedCount > 0 && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onUndoAll}
              className="min-h-[44px] px-3.5 rounded-full border border-line bg-surface text-ink-2 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer hover:text-ink hover:border-line-strong disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Undo all</span>
            </button>
          )}
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onRemove}
            aria-label="Remove uploaded file"
            className="min-h-[44px] px-3.5 rounded-full border border-line bg-surface text-ink-2 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer hover:text-ink hover:border-line-strong disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <Trash2 size={12} aria-hidden="true" />
            <span>Remove</span>
          </button>
        </div>
      </div>

      {/* Empty/blank scan state */}
      {totalLines === 0 ? (
        <div className="rounded-[12px] border border-dashed border-line-strong bg-surface p-5 text-center space-y-1">
          <p className="text-[14px] font-medium text-ink">No readable text found</p>
          <p className="text-[13px] text-ink-2">
            This file appears blank or too faint to read. Upload a clearer scan or paste the request above.
          </p>
        </div>
      ) : hasAnyUncertainSection && !showAllText ? (
        /* Uncertain-lines-only compact view alongside the source page image */
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-6 space-y-2.5 min-w-0">
            <p className="text-[13px] leading-[19px] text-ink-2">
              Only lines that need a check are shown below. Edit them or continue as-is.
            </p>
            {uncertainItems.map((item, idx) => (
              <div
                key={item.id}
                onClick={() => setActivePage(item.page)}
                className={`rounded-[12px] border p-3 space-y-1.5 transition-colors ${
                  item.edited
                    ? 'border-info-border bg-info-bg'
                    : 'border-unclear-border bg-unclear-bg'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-ink-2 tabular-nums">
                    Page {item.page}, Line {item.lineNumber}
                    {item.edited ? ' · Edited' : ''}
                  </span>
                  {item.edited && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUndoLine(item.page, item.id);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-2 hover:text-ink cursor-pointer"
                    >
                      <RotateCcw size={11} aria-hidden="true" />
                      <span>Undo</span>
                    </button>
                  )}
                </div>

                <input
                  ref={idx === 0 ? firstInputRef : undefined}
                  type="text"
                  value={item.text}
                  disabled={isSubmitting}
                  aria-label={`Page ${item.page}, line ${item.lineNumber}`}
                  onFocus={() => setActivePage(item.page)}
                  onChange={(e) => onUpdateLine(item.page, item.id, e.target.value)}
                  className="w-full rounded-[8px] border border-line bg-surface px-2.5 py-1.5 text-[14px] leading-[20px] text-ink focus:border-line-strong focus:outline-none disabled:opacity-60"
                />

                {item.note && (
                  <p className="text-[12px] leading-[17px] text-unclear">
                    {item.note}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="md:col-span-6 min-w-0">
            <OcrDocumentViewer
              file={file}
              currentPage={activePage}
              totalPages={pages.length}
              onPageChange={setActivePage}
            />
          </div>
        </div>
      ) : (
        /* Clear text compact state or expanded full-text editor */
        <div className="space-y-3">
          {!showAllText && (
            <p className="text-[13px] leading-[19px] text-ink-2">
              No uncertain lines were detected. You can go straight to results or view the extracted text first.
            </p>
          )}

          {showAllText && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-6 min-w-0 space-y-2.5">
                {pages.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Document pages">
                    {pages.map((p) => (
                      <button
                        key={p.page}
                        type="button"
                        role="tab"
                        aria-selected={p.page === (activePageObj?.page ?? activePage)}
                        onClick={() => setActivePage(p.page)}
                        className={`min-h-[44px] px-3.5 rounded-full border text-[12px] font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                          p.page === (activePageObj?.page ?? activePage)
                            ? 'border-ink bg-surface text-ink'
                            : 'border-line bg-transparent text-ink-2 hover:text-ink'
                        }`}
                      >
                        Page {p.page}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                  {activePageObj && activePageObj.lines.length > 0 ? (
                    activePageObj.lines.map((line, idx) => (
                      <div
                        key={line.id}
                        className={`rounded-[10px] border p-2.5 space-y-1 ${
                          line.uncertain
                            ? 'border-unclear-border bg-unclear-bg'
                            : line.edited
                              ? 'border-info-border bg-info-bg'
                              : 'border-line bg-surface'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] font-medium text-ink-3 tabular-nums">
                            Line {idx + 1}
                            {line.uncertain ? ' · Uncertain' : ''}
                            {line.edited ? ' · Edited' : ''}
                          </span>
                          {line.edited && (
                            <button
                              type="button"
                              onClick={() => onUndoLine(activePageObj.page, line.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-2 hover:text-ink cursor-pointer"
                            >
                              <RotateCcw size={11} aria-hidden="true" />
                              <span>Undo</span>
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={line.text}
                          disabled={isSubmitting}
                          aria-label={`Page ${activePageObj.page}, line ${idx + 1}`}
                          onChange={(e) =>
                            onUpdateLine(activePageObj.page, line.id, e.target.value)
                          }
                          className="w-full rounded-[7px] border border-line bg-surface px-2.5 py-1.5 text-[13px] leading-[19px] text-ink focus:border-line-strong focus:outline-none disabled:opacity-60"
                        />
                        {line.note && line.uncertain && (
                          <p className="text-[11px] leading-[16px] text-unclear">{line.note}</p>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-[13px] text-ink-2 p-3">No readable text on this page.</p>
                  )}
                </div>
              </div>

              <div className="md:col-span-6 min-w-0">
                <OcrDocumentViewer
                  file={file}
                  currentPage={activePageObj?.page ?? activePage}
                  totalPages={pages.length}
                  onPageChange={setActivePage}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-[12px] border border-conflict-border bg-conflict-bg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-conflict"
        >
          <span>{error.message}</span>
          {error.canRetry && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onGetResults}
              className="min-h-[44px] px-4 rounded-full border border-conflict-border bg-surface text-ink text-[12px] font-medium cursor-pointer hover:bg-surface-sunk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Footer action bar */}
      <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-3">
        {totalLines > 0 ? (
          <button
            type="button"
            onClick={() => setShowAllText((v) => !v)}
            className="min-h-[44px] text-[13px] font-medium text-ink-2 hover:text-ink inline-flex items-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {showAllText ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
            <span>{showAllText ? 'Hide full text' : 'View text'}</span>
          </button>
        ) : (
          <span />
        )}

        <button
          type="button"
          disabled={isSubmitting || assembledText.trim().length === 0}
          onClick={onGetResults}
          className="min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <span>{isSubmitting ? 'Analysing...' : 'Get results'}</span>
          {!isSubmitting && <ArrowRight size={15} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
