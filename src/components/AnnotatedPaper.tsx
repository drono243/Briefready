import { useEffect, useMemo, useRef, useState } from 'react';
import type { DecisionTopic, ReviewItem } from '../types/review.ts';
import { buildAnnotatedSegments } from '../lib/workspaceState.ts';
import { DISPLAY_TOPIC_NAMES, humanizeNoteLabel } from '../lib/topics.ts';
import { CloseIcon, ProofMarkIcon } from './ProofMarks.tsx';
import { TooltipCard } from './Tooltip.tsx';

interface AnnotatedPaperProps {
  requestText: string;
  items: ReviewItem[];
  isLoading: boolean;
  matchingItemIds: Set<string> | null;
  activeItemId: string | null;
  hoveredItemId: string | null;
  onSelectMark: (itemId: string) => void;
  onHoverMark: (itemId: string | null) => void;
  onSelectMissingTopic: (topic: DecisionTopic) => void;
  onCreateUserAnnotation: (start: number, end: number, status: 'confirmed' | 'unclear') => void;
  scrollToItemId: string | null;
  onScrollHandled: () => void;
}

interface SelectionPopover {
  start: number;
  end: number;
  top: number;
  left: number;
}

interface TooltipState {
  anchorRect: DOMRect;
  heading: string;
  body: string;
  meta: string;
}

export function AnnotatedPaper({
  requestText,
  items,
  isLoading,
  matchingItemIds,
  activeItemId,
  hoveredItemId,
  onSelectMark,
  onHoverMark,
  onSelectMissingTopic,
  onCreateUserAnnotation,
  scrollToItemId,
  onScrollHandled,
}: AnnotatedPaperProps) {
  const paperRef = useRef<HTMLDivElement>(null);
  const textContainerRef = useRef<HTMLDivElement>(null);
  const [popover, setPopover] = useState<SelectionPopover | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const segments = useMemo(
    () => buildAnnotatedSegments(requestText, items),
    [requestText, items]
  );

  const missingTopics = useMemo(() => {
    const seen = new Set<DecisionTopic>();
    const list: DecisionTopic[] = [];
    for (const item of items) {
      if (item.status === 'missing' && !seen.has(item.topic)) {
        seen.add(item.topic);
        list.push(item.topic);
      }
    }
    return list;
  }, [items]);

  // Scroll the requested mark into view when the user clicks "Show in request" in Notes.
  useEffect(() => {
    if (!scrollToItemId || !textContainerRef.current) return;
    const target = textContainerRef.current.querySelector<HTMLElement>(
      `[data-item-ids~="${scrollToItemId}"]`
    );
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    onScrollHandled();
  }, [scrollToItemId, onScrollHandled]);

  // Dismiss popover on Escape or outside click.
  useEffect(() => {
    if (!popover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopover(null);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (paperRef.current && !paperRef.current.contains(e.target as Node)) {
        setPopover(null);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [popover]);

  // Hide tooltip on scroll so it never floats detached.
  useEffect(() => {
    if (!tooltip) return;
    const clear = () => setTooltip(null);
    window.addEventListener('scroll', clear, true);
    return () => window.removeEventListener('scroll', clear, true);
  }, [tooltip]);

  const computeOffsetFromPoint = (node: Node, offset: number): number | null => {
    const container = textContainerRef.current;
    if (!container || !container.contains(node)) return null;
    const range = document.createRange();
    range.setStart(container, 0);
    range.setEnd(node, offset);
    return range.toString().length;
  };

  const handleMouseUp = () => {
    if (isLoading) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setPopover(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const startOffset = computeOffsetFromPoint(range.startContainer, range.startOffset);
    const endOffset = computeOffsetFromPoint(range.endContainer, range.endOffset);
    if (startOffset === null || endOffset === null) {
      setPopover(null);
      return;
    }
    const rawStart = Math.min(startOffset, endOffset);
    const rawEnd = Math.max(startOffset, endOffset);
    const slice = requestText.slice(rawStart, rawEnd);
    const trimmed = slice.trim();
    if (trimmed.length < 2) {
      setPopover(null);
      return;
    }

    const leading = slice.search(/\S/);
    const start = leading >= 0 ? rawStart + leading : rawStart;
    const end = start + trimmed.length;

    const containerRect = paperRef.current?.getBoundingClientRect();
    const selRect = range.getBoundingClientRect();
    if (!containerRect) return;

    const rawLeft = selRect.left - containerRect.left + selRect.width / 2;
    const clampedLeft = Math.max(128, Math.min(containerRect.width - 128, rawLeft));
    const top = Math.max(12, selRect.top - containerRect.top - 58);

    setTooltip(null);
    setPopover({
      start,
      end,
      top,
      left: clampedLeft,
    });
  };

  const applySelection = (status: 'confirmed' | 'unclear') => {
    if (!popover) return;
    onCreateUserAnnotation(popover.start, popover.end, status);
    window.getSelection()?.removeAllRanges();
    setPopover(null);
  };

  const showMarkTooltip = (el: HTMLElement, item: ReviewItem | undefined) => {
    if (!item || popover) return;
    setTooltip({
      anchorRect: el.getBoundingClientRect(),
      meta: `${item.status === 'confirmed' ? 'Confirmed' : 'Unclear'} / ${DISPLAY_TOPIC_NAMES[item.topic]}`,
      heading: humanizeNoteLabel(item),
      body: item.reason || '',
    });
  };

  return (
    <article
      ref={paperRef}
      aria-label="Client request document"
      className="relative card-surface rounded-[24px] p-6 sm:p-8 min-w-0"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 mb-5 border-b border-line">
        <h2 className="text-[15px] leading-[22px] font-medium text-ink">
          Original request
        </h2>
        <span className="type-mono-counter text-ink-3">
          {requestText.length} chars
        </span>
      </div>

      {isLoading ? (
        <div role="status" aria-live="polite" className="space-y-4 py-2">
          <p className="text-[15px] leading-[22px] text-ink-2">Reading the request...</p>
          <div className="space-y-3 pt-1">
            <div className="h-4 rounded-full bg-surface-sunk w-[92%] animate-skeleton" />
            <div className="h-4 rounded-full bg-surface-sunk w-[84%] animate-skeleton" />
            <div className="h-4 rounded-full bg-surface-sunk w-[95%] animate-skeleton" />
            <div className="h-4 rounded-full bg-surface-sunk w-[62%] animate-skeleton" />
          </div>
        </div>
      ) : (
        <>
          <div
            ref={textContainerRef}
            onMouseUp={handleMouseUp}
            className="paper-ruled rounded-[12px] bg-surface-raised border border-line px-4 sm:px-6 py-5 text-[17px] leading-[28px] text-ink whitespace-pre-wrap break-words [overflow-wrap:anywhere] select-text"
          >
            {segments.map((seg, idx) => {
              if (!seg.primaryStatus || seg.itemIds.length === 0) {
                return <span key={idx}>{seg.text}</span>;
              }

              const coveringItems = seg.itemIds
                .map((id) => items.find((i) => i.id === id))
                .filter((i): i is ReviewItem => Boolean(i));

              const matchesFilter =
                matchingItemIds === null || seg.itemIds.some((id) => matchingItemIds.has(id));

              const isHighlighted =
                (activeItemId !== null && seg.itemIds.includes(activeItemId)) ||
                (hoveredItemId !== null && seg.itemIds.includes(hoveredItemId));

              const primaryItemId =
                coveringItems.find((i) => i.id === activeItemId)?.id ??
                coveringItems.find((i) => i.id === hoveredItemId)?.id ??
                coveringItems.find((i) => i.status === seg.primaryStatus)?.id ??
                seg.itemIds[0];

              const primaryItem = coveringItems.find((i) => i.id === primaryItemId);

              const markClass =
                seg.primaryStatus === 'confirmed'
                  ? 'mark-confirmed animate-mark-confirmed'
                  : 'mark-unclear animate-mark-unclear';

              const delayMs = Math.min(seg.orderIndex * 40, 280);

              return (
                <mark
                  key={`${seg.start}-${seg.end}-${idx}`}
                  data-item-ids={seg.itemIds.join(' ')}
                  data-active={isHighlighted ? 'true' : 'false'}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setTooltip(null);
                    onSelectMark(primaryItemId);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setTooltip(null);
                      onSelectMark(primaryItemId);
                    }
                  }}
                  onMouseEnter={(e) => {
                    onHoverMark(primaryItemId);
                    showMarkTooltip(e.currentTarget, primaryItem);
                  }}
                  onMouseLeave={() => {
                    onHoverMark(null);
                    setTooltip(null);
                  }}
                  onFocus={(e) => {
                    onHoverMark(primaryItemId);
                    showMarkTooltip(e.currentTarget, primaryItem);
                  }}
                  onBlur={() => {
                    onHoverMark(null);
                    setTooltip(null);
                  }}
                  style={{ animationDelay: `${delayMs}ms` }}
                  className={`text-ink bg-transparent cursor-pointer ${markClass} ${
                    matchesFilter ? '' : 'mark-dimmed'
                  }`}
                >
                  {seg.text}
                </mark>
              );
            })}
          </div>

          <p className="mt-4 text-[13px] leading-[20px] text-ink-3">
            Select any phrase above to mark it as Confirmed or Unclear.
          </p>

          {missingTopics.length > 0 && (
            <div className="mt-5 pt-5 border-t border-line space-y-2.5">
              <p className="text-[13px] leading-[20px] font-medium text-ink-2">
                Never mentioned:
              </p>
              <div className="flex flex-wrap gap-2">
                {missingTopics.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => onSelectMissingTopic(topic)}
                    className="min-h-[36px] px-3 rounded-full border border-dashed border-line-strong bg-surface-raised text-[13px] leading-[18px] text-ink-2 inline-flex items-center gap-1.5 hover:bg-surface-sunk hover:text-ink transition-colors duration-150 cursor-pointer"
                  >
                    <ProofMarkIcon status="missing" size={14} className="text-ink-3" />
                    <span>{DISPLAY_TOPIC_NAMES[topic]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {tooltip && (
        <TooltipCard
          anchorRect={tooltip.anchorRect}
          meta={tooltip.meta}
          heading={tooltip.heading}
          body={tooltip.body}
        />
      )}

      {popover && (
        <div
          role="dialog"
          aria-label="Add annotation for selected text"
          style={{
            top: `${popover.top}px`,
            left: `${popover.left}px`,
            transform: 'translateX(-50%)',
          }}
          className="card-popover absolute z-30 flex flex-wrap sm:flex-nowrap justify-center items-center gap-1.5 max-w-[calc(100%-16px)] rounded-[20px] sm:rounded-full p-1.5 animate-menu-enter"
        >
          <button
            type="button"
            onClick={() => applySelection('confirmed')}
            className="min-h-[44px] px-4 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap hover:opacity-90 transition-opacity duration-150 cursor-pointer"
          >
            Mark as Confirmed
          </button>
          <button
            type="button"
            onClick={() => applySelection('unclear')}
            className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap hover:bg-surface-sunk transition-colors duration-150 cursor-pointer"
          >
            Mark as Unclear
          </button>
          <button
            type="button"
            onClick={() => setPopover(null)}
            aria-label="Dismiss selection menu"
            className="min-w-[44px] min-h-[44px] rounded-full text-ink-3 hover:text-ink hover:bg-surface-sunk inline-flex items-center justify-center transition-colors duration-150 cursor-pointer"
          >
            <CloseIcon size={16} />
          </button>
        </div>
      )}
    </article>
  );
}
