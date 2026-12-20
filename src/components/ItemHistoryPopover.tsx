import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ReviewItem, ReviewSource } from '../types/review.ts';
import { formatSourceTime, getSourceLabel, getStatusLabel } from '../lib/followup.ts';
import { humanizeNoteLabel } from '../lib/topics.ts';
import { CloseIcon, ProofMarkIcon } from './ProofMarks.tsx';

interface ItemHistoryPopoverProps {
  open: boolean;
  item: ReviewItem | null;
  sources?: ReviewSource[];
  onClose: () => void;
}

export function ItemHistoryPopover({
  open,
  item,
  sources,
  onClose,
}: ItemHistoryPopoverProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (dialogRef.current && !dialogRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, onClose]);

  if (!open || !item) return null;

  const history = item.history ?? [];

  return createPortal(
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--backdrop)' }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`History for ${humanizeNoteLabel(item)}`}
        className="card-popover w-full max-w-[420px] max-h-[80vh] overflow-y-auto rounded-[20px] p-5 space-y-4 animate-menu-enter"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-line">
          <div className="min-w-0">
            <h3 className="text-[16px] leading-[22px] font-medium text-ink">
              History
            </h3>
            <p className="text-[13px] leading-[18px] text-ink-3 truncate mt-0.5">
              {humanizeNoteLabel(item)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history"
            className="min-w-[40px] min-h-[40px] -mt-1 -mr-1 rounded-full text-ink-3 hover:text-ink hover:bg-surface-sunk inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {history.length === 0 ? (
          <p className="text-[14px] leading-[21px] text-ink-2">
            No changes recorded yet. This point came from{' '}
            {getSourceLabel(item.sourceId, sources)}.
          </p>
        ) : (
          <ol className="space-y-3">
            {[...history].reverse().map((entry, idx) => (
              <li
                key={`${entry.at}-${idx}`}
                className="rounded-[14px] border border-line bg-surface-raised p-3.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] leading-[18px]">
                  <span className="inline-flex items-center gap-1.5 text-ink">
                    {entry.from ? (
                      <>
                        <ProofMarkIcon status={entry.from} size={13} className="text-ink-3" />
                        <span className="text-ink-2">{getStatusLabel(entry.from)}</span>
                        <span aria-hidden="true" className="text-ink-3">to</span>
                        <ProofMarkIcon status={entry.to} size={13} className="text-ink" />
                        <span className="font-medium">{getStatusLabel(entry.to)}</span>
                      </>
                    ) : (
                      <>
                        <ProofMarkIcon status={entry.to} size={13} className="text-ink" />
                        <span className="font-medium">Added as {getStatusLabel(entry.to)}</span>
                      </>
                    )}
                  </span>
                  <span className="text-ink-3">{formatSourceTime(entry.at)}</span>
                </div>

                {entry.quote && (
                  <blockquote className="pl-3 border-l-2 border-line-strong text-[13px] leading-[20px] text-ink-2">
                    &ldquo;{entry.quote}&rdquo;
                  </blockquote>
                )}

                <p className="text-[12px] leading-[18px] text-ink-3">
                  {getSourceLabel(entry.sourceId, sources)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>,
    document.body
  );
}

export default ItemHistoryPopover;
