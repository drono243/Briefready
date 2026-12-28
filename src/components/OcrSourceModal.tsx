import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import type { OcrPage, OcrStoredFile } from '../types/ocr.ts';
import { OcrDocumentViewer } from './OcrDocumentViewer.tsx';

interface OcrSourceModalProps {
  open: boolean;
  file: OcrStoredFile;
  pages: OcrPage[];
  activePage: number;
  highlightedLineId: string | null;
  onPageChange: (page: number) => void;
  onClose: () => void;
  onEditAndReanalyse?: () => void;
}

export function OcrSourceModal({
  open,
  file,
  pages,
  activePage,
  highlightedLineId,
  onPageChange,
  onClose,
  onEditAndReanalyse,
}: OcrSourceModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lineRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !highlightedLineId) return;
    const raf = window.requestAnimationFrame(() => {
      lineRefs.current[highlightedLineId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, highlightedLineId, activePage]);

  if (!open) return null;

  const pageObj = pages.find((p) => p.page === activePage) ?? pages[0] ?? null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Source scan: ${file.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
      />
      <div className="relative z-10 w-full max-w-[1100px] max-h-[90dvh] rounded-[24px] border border-line-strong bg-surface shadow-xl flex flex-col overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0 min-w-0">
          <div className="flex items-start justify-between gap-3 min-w-0 flex-1">
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold text-ink truncate">
                {file.name}
              </h2>
              <p className="text-[12px] text-ink-3 tabular-nums">
                Page {pageObj?.page ?? activePage} of {pages.length}
              </p>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close source scan viewer"
              className="sm:hidden w-9 h-9 rounded-full border border-line bg-surface-raised text-ink inline-flex items-center justify-center shrink-0 cursor-pointer hover:border-line-strong"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            {onEditAndReanalyse && (
              <button
                type="button"
                onClick={onEditAndReanalyse}
                className="min-h-[36px] px-3.5 rounded-full border border-line-strong bg-surface-raised text-ink text-[13px] font-medium cursor-pointer hover:bg-surface-sunk max-w-full"
              >
                Edit text and re-analyse
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close source scan viewer"
              className="hidden sm:inline-flex w-9 h-9 rounded-full border border-line bg-surface-raised text-ink items-center justify-center shrink-0 cursor-pointer hover:border-line-strong"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <OcrDocumentViewer
            file={file}
            currentPage={pageObj?.page ?? activePage}
            totalPages={pages.length}
            onPageChange={onPageChange}
          />

          <div className="space-y-2.5">
            {pages.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 pb-1">
                {pages.map((p) => (
                  <button
                    key={p.page}
                    type="button"
                    onClick={() => onPageChange(p.page)}
                    className={`min-h-[32px] px-3 rounded-full border text-[12px] font-medium cursor-pointer ${
                      p.page === (pageObj?.page ?? activePage)
                        ? 'border-ink bg-surface-raised text-ink'
                        : 'border-line bg-transparent text-ink-2 hover:text-ink'
                    }`}
                  >
                    Page {p.page}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {pageObj && pageObj.lines.length > 0 ? (
                pageObj.lines.map((line, idx) => {
                  const isHighlighted = highlightedLineId === line.id;
                  return (
                    <div
                      key={line.id}
                      ref={(el) => {
                        lineRefs.current[line.id] = el;
                      }}
                      className={`rounded-[10px] border px-3 py-2.5 transition-colors ${
                        isHighlighted
                          ? 'border-ink bg-confirmed-bg ring-2 ring-ink/30'
                          : line.uncertain
                            ? 'border-unclear-border bg-unclear-bg'
                            : 'border-line bg-surface-raised'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[12px] font-medium text-ink-3 tabular-nums">
                          Line {idx + 1}
                        </span>
                        {line.uncertain && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-unclear">
                            <AlertTriangle size={11} aria-hidden="true" />
                            <span>Uncertain</span>
                          </span>
                        )}
                        {line.edited && (
                          <span className="text-[11px] font-medium text-info">Edited</span>
                        )}
                      </div>
                      <p className="text-[14px] leading-[20px] text-ink">{line.text}</p>
                    </div>
                  );
                })
              ) : (
                <p className="text-[14px] text-ink-2 p-4">No readable text on this page.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
