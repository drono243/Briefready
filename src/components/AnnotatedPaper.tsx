import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DecisionTopic,
  ReviewConflict,
  ReviewItem,
  ReviewSource,
} from '../types/review.ts';
import { formatSourceTime, getFirstLine, getItemSourceId } from '../lib/followup.ts';
import { buildAnnotatedSegments } from '../lib/workspaceState.ts';
import { DISPLAY_TOPIC_NAMES, humanizeNoteLabel } from '../lib/topics.ts';
import { shortenQuoteToWords } from '../lib/conflicts.ts';
import { CloseIcon, ProofMarkIcon } from './ProofMarks.tsx';
import { TooltipCard } from './Tooltip.tsx';

export interface PaperScrollTarget {
  sourceId: string;
  itemId?: string;
  start?: number;
  end?: number;
  nonce?: number;
}

interface AnnotatedPaperProps {
  requestText: string;
  sources?: ReviewSource[];
  items: ReviewItem[];
  conflicts?: ReviewConflict[];
  activeConflictId?: string | null;
  onHoverConflict?: (conflictId: string | null) => void;
  onSelectConflict?: (conflictId: string) => void;
  isLoading: boolean;
  matchingItemIds: Set<string> | null;
  activeItemId: string | null;
  hoveredItemId: string | null;
  onSelectMark: (itemId: string) => void;
  onHoverMark: (itemId: string | null) => void;
  onSelectMissingTopic: (topic: DecisionTopic) => void;
  onCreateUserAnnotation: (
    start: number,
    end: number,
    status: 'confirmed' | 'unclear',
    sourceId?: string
  ) => void;
  scrollToItemId: string | null;
  scrollTarget?: PaperScrollTarget | null;
  onScrollHandled: () => void;
  onOpenReplyComposer?: () => void;
  replyComposerOpen?: boolean;
  replyComposerDisabled?: boolean;
}

interface SelectionPopover {
  sourceId: string;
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

interface SheetHighlight {
  sourceId: string;
  start: number;
  end: number;
}

interface ConflictSpanRef {
  conflictId: string;
  badge: string;
  start: number;
  end: number;
  counterpartQuote: string;
}

const EMPTY_CONFLICT_SPANS: ConflictSpanRef[] = [];

function buildSegmentsWithOverlays(
  text: string,
  items: ReviewItem[],
  highlight: SheetHighlight | null,
  sourceId: string,
  conflictSpans: ConflictSpanRef[]
) {
  const baseSegments = buildAnnotatedSegments(text, items);
  const cuts = new Set<number>([0, text.length]);
  for (const seg of baseSegments) {
    cuts.add(seg.start);
    cuts.add(seg.end);
  }
  if (
    highlight &&
    highlight.sourceId === sourceId &&
    highlight.start >= 0 &&
    highlight.end <= text.length &&
    highlight.start < highlight.end
  ) {
    cuts.add(highlight.start);
    cuts.add(highlight.end);
  }
  for (const cs of conflictSpans) {
    if (cs.start >= 0 && cs.end <= text.length && cs.start < cs.end) {
      cuts.add(cs.start);
      cuts.add(cs.end);
    }
  }

  const sortedCuts = Array.from(cuts).sort((a, b) => a - b);
  const out: Array<{
    start: number;
    end: number;
    text: string;
    primaryStatus: (typeof baseSegments)[number]['primaryStatus'];
    itemIds: string[];
    orderIndex: number;
    isProposalHighlight: boolean;
    conflictRef: ConflictSpanRef | null;
    showConflictBadge: boolean;
  }> = [];

  for (let i = 0; i < sortedCuts.length - 1; i++) {
    const start = sortedCuts[i];
    const end = sortedCuts[i + 1];
    if (start >= end) continue;
    const base = baseSegments.find((s) => s.start <= start && s.end >= end);
    const isProposalHighlight = Boolean(
      highlight &&
        highlight.sourceId === sourceId &&
        start >= highlight.start &&
        end <= highlight.end
    );
    const conflictRef =
      conflictSpans.find((cs) => cs.start <= start && cs.end >= end) ?? null;
    const showConflictBadge = Boolean(conflictRef && end === conflictRef.end);
    out.push({
      start,
      end,
      text: text.slice(start, end),
      primaryStatus: base?.primaryStatus ?? null,
      itemIds: base?.itemIds ?? [],
      orderIndex: base?.orderIndex ?? 0,
      isProposalHighlight,
      conflictRef,
      showConflictBadge,
    });
  }
  return out;
}

interface AnnotatedTextSheetProps {
  source: ReviewSource;
  sourceItems: ReviewItem[];
  sourceConflictSpans: ConflictSpanRef[];
  proposalHighlight: SheetHighlight | null;
  matchingItemIds: Set<string> | null;
  activeItemId: string | null;
  hoveredItemId: string | null;
  activeConflictId: string | null;
  onRegisterRef: (sourceId: string, el: HTMLDivElement | null) => void;
  onMouseUpText: (sourceId: string, sourceText: string) => void;
  onSelectMark: (itemId: string) => void;
  onHoverMark: (itemId: string | null) => void;
  onShowMarkTooltip: (el: HTMLElement, item: ReviewItem | undefined) => void;
  onShowConflictTooltip: (el: HTMLElement, conflictRef: ConflictSpanRef) => void;
  onClearTooltip: () => void;
  onSelectConflict?: (conflictId: string) => void;
  onHoverConflict?: (conflictId: string | null) => void;
}

const AnnotatedTextSheet = memo(function AnnotatedTextSheet({
  source,
  sourceItems,
  sourceConflictSpans,
  proposalHighlight,
  matchingItemIds,
  activeItemId,
  hoveredItemId,
  activeConflictId,
  onRegisterRef,
  onMouseUpText,
  onSelectMark,
  onHoverMark,
  onShowMarkTooltip,
  onShowConflictTooltip,
  onClearTooltip,
  onSelectConflict,
  onHoverConflict,
}: AnnotatedTextSheetProps) {
  const itemMap = useMemo(() => {
    const map = new Map<string, ReviewItem>();
    for (const item of sourceItems) {
      map.set(item.id, item);
    }
    return map;
  }, [sourceItems]);

  const segments = useMemo(
    () =>
      buildSegmentsWithOverlays(
        source.text,
        sourceItems,
        proposalHighlight,
        source.id,
        sourceConflictSpans
      ),
    [source.text, sourceItems, proposalHighlight, source.id, sourceConflictSpans]
  );

  return (
    <div
      ref={(el) => onRegisterRef(source.id, el)}
      onMouseUp={() => onMouseUpText(source.id, source.text)}
      className="paper-ruled rounded-[12px] bg-surface-raised border border-line px-4 sm:px-6 py-5 text-[17px] leading-[28px] text-ink whitespace-pre-wrap break-words [overflow-wrap:anywhere] select-text"
    >
      {segments.map((seg, idx) => {
        if (seg.conflictRef) {
          const cRef = seg.conflictRef;
          const isConflictActive = activeConflictId === cRef.conflictId;
          return (
            <mark
              key={`conf-${cRef.conflictId}-${seg.start}-${seg.end}-${idx}`}
              data-conflict-id={cRef.conflictId}
              data-item-ids={seg.itemIds.length > 0 ? seg.itemIds.join(' ') : undefined}
              data-proposal-highlight={seg.isProposalHighlight ? 'true' : undefined}
              data-active={isConflictActive ? 'true' : 'false'}
              role="button"
              tabIndex={0}
              onClick={() => {
                onClearTooltip();
                onSelectConflict?.(cRef.conflictId);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onClearTooltip();
                  onSelectConflict?.(cRef.conflictId);
                }
              }}
              onMouseEnter={(e) => {
                onHoverConflict?.(cRef.conflictId);
                onShowConflictTooltip(e.currentTarget, cRef);
              }}
              onMouseLeave={() => {
                onHoverConflict?.(null);
                onClearTooltip();
              }}
              onFocus={(e) => {
                onHoverConflict?.(cRef.conflictId);
                onShowConflictTooltip(e.currentTarget, cRef);
              }}
              onBlur={() => {
                onHoverConflict?.(null);
                onClearTooltip();
              }}
              className="text-ink bg-transparent cursor-pointer mark-conflict"
            >
              {seg.text}
              {seg.showConflictBadge && (
                <span className="conflict-badge" aria-label={`Conflict ${cRef.badge}`}>
                  {cRef.badge}
                </span>
              )}
            </mark>
          );
        }

        if (seg.isProposalHighlight && (!seg.primaryStatus || seg.itemIds.length === 0)) {
          return (
            <mark
              key={`prop-${seg.start}-${seg.end}-${idx}`}
              data-proposal-highlight="true"
              data-active="true"
              className="text-ink bg-surface-sunk rounded-[4px] px-0.5 mark-unclear"
            >
              {seg.text}
            </mark>
          );
        }

        if (!seg.primaryStatus || seg.itemIds.length === 0) {
          return <span key={idx}>{seg.text}</span>;
        }

        const coveringItems: ReviewItem[] = [];
        for (const id of seg.itemIds) {
          const found = itemMap.get(id);
          if (found) coveringItems.push(found);
        }

        const matchesFilter =
          matchingItemIds === null || seg.itemIds.some((id) => matchingItemIds.has(id));

        const isHighlighted =
          seg.isProposalHighlight ||
          (activeItemId !== null && seg.itemIds.includes(activeItemId)) ||
          (hoveredItemId !== null && seg.itemIds.includes(hoveredItemId));

        const primaryItemId =
          coveringItems.find((i) => i.id === activeItemId)?.id ??
          coveringItems.find((i) => i.id === hoveredItemId)?.id ??
          coveringItems.find((i) => i.status === seg.primaryStatus)?.id ??
          seg.itemIds[0];

        const primaryItem = itemMap.get(primaryItemId);

        const markClass =
          seg.primaryStatus === 'confirmed'
            ? 'mark-confirmed animate-mark-confirmed'
            : 'mark-unclear animate-mark-unclear';

        const delayMs = Math.min(seg.orderIndex * 40, 280);

        return (
          <mark
            key={`${seg.start}-${seg.end}-${idx}`}
            data-item-ids={seg.itemIds.join(' ')}
            data-proposal-highlight={seg.isProposalHighlight ? 'true' : undefined}
            data-active={isHighlighted ? 'true' : 'false'}
            role="button"
            tabIndex={0}
            onClick={() => {
              onClearTooltip();
              onSelectMark(primaryItemId);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClearTooltip();
                onSelectMark(primaryItemId);
              }
            }}
            onMouseEnter={(e) => {
              onHoverMark(primaryItemId);
              onShowMarkTooltip(e.currentTarget, primaryItem);
            }}
            onMouseLeave={() => {
              onHoverMark(null);
              onClearTooltip();
            }}
            onFocus={(e) => {
              onHoverMark(primaryItemId);
              onShowMarkTooltip(e.currentTarget, primaryItem);
            }}
            onBlur={() => {
              onHoverMark(null);
              onClearTooltip();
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
  );
});

export const AnnotatedPaper = memo(function AnnotatedPaper({
  requestText,
  sources,
  items,
  conflicts,
  activeConflictId = null,
  onHoverConflict,
  onSelectConflict,
  isLoading,
  matchingItemIds,
  activeItemId,
  hoveredItemId,
  onSelectMark,
  onHoverMark,
  onSelectMissingTopic,
  onCreateUserAnnotation,
  scrollToItemId,
  scrollTarget,
  onScrollHandled,
  onOpenReplyComposer,
  replyComposerOpen = false,
  replyComposerDisabled = false,
}: AnnotatedPaperProps) {
  const paperRef = useRef<HTMLDivElement>(null);
  const stackScrollRef = useRef<HTMLDivElement>(null);
  const sheetTextRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());
  const [popover, setPopover] = useState<SelectionPopover | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
  const [proposalHighlight, setProposalHighlight] = useState<SheetHighlight | null>(null);

  const effectiveSources = useMemo<ReviewSource[]>(() => {
    if (sources && sources.length > 0) return sources;
    return [
      {
        id: 'request',
        kind: 'request',
        label: 'Original request',
        text: requestText,
        addedAt: 0,
      },
    ];
  }, [sources, requestText]);

  const isMultiSource = effectiveSources.length > 1;
  const newestSourceId = effectiveSources[effectiveSources.length - 1]?.id ?? 'request';

  // Auto-expand the newest sheet whenever a new reply is added.
  useEffect(() => {
    if (!isMultiSource) return;
    setExpandedMap((prev) => {
      if (prev[newestSourceId] === true) return prev;
      return { ...prev, [newestSourceId]: true };
    });
  }, [isMultiSource, newestSourceId]);

  const itemsBySource = useMemo(() => {
    const map = new Map<string, ReviewItem[]>();
    for (const s of effectiveSources) {
      map.set(s.id, []);
    }
    for (const item of items) {
      const sid = getItemSourceId(item);
      const list = map.get(sid);
      if (list) {
        list.push(item);
      } else {
        const fallback = map.get('request') ?? [];
        fallback.push(item);
        map.set('request', fallback);
      }
    }
    return map;
  }, [effectiveSources, items]);

  const conflictSpansBySource = useMemo(() => {
    const map = new Map<string, ConflictSpanRef[]>();
    const openConflicts = (conflicts ?? []).filter((c) => c.status === 'open');
    openConflicts.forEach((c, idx) => {
      const badge = `C${idx + 1}`;
      const pushSide = (
        sourceId: string,
        start: number,
        end: number,
        counterpartQuote: string
      ) => {
        const list = map.get(sourceId) ?? [];
        list.push({
          conflictId: c.id,
          badge,
          start,
          end,
          counterpartQuote,
        });
        map.set(sourceId, list);
      };
      pushSide(c.a.sourceId || 'request', c.a.start, c.a.end, c.b.quote);
      pushSide(c.b.sourceId || 'request', c.b.start, c.b.end, c.a.quote);
    });
    return map;
  }, [conflicts]);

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

  // Clear transient proposal highlight when clicking elsewhere in the paper or pressing Escape.
  useEffect(() => {
    if (!proposalHighlight) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProposalHighlight(null);
    };
    const timer = window.setTimeout(() => setProposalHighlight(null), 5000);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [proposalHighlight]);

  const scrollElementWithinPaper = (targetEl: HTMLElement | null) => {
    if (!targetEl) return;
    const container = stackScrollRef.current;
    if (isMultiSource && container) {
      const containerRect = container.getBoundingClientRect();
      const targetRect = targetEl.getBoundingClientRect();
      const nextTop =
        container.scrollTop +
        (targetRect.top - containerRect.top) -
        container.clientHeight / 2 +
        targetRect.height / 2;
      container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
      return;
    }
    targetEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  };

  const onScrollHandledRef = useRef(onScrollHandled);
  useEffect(() => {
    onScrollHandledRef.current = onScrollHandled;
  }, [onScrollHandled]);

  // Handle legacy scrollToItemId and new source-aware scrollTarget.
  useEffect(() => {
    const activeTarget: PaperScrollTarget | null =
      scrollTarget ??
      (scrollToItemId
        ? {
            sourceId: (() => {
              const found = items.find((i) => i.id === scrollToItemId);
              return found ? getItemSourceId(found) : 'request';
            })(),
            itemId: scrollToItemId,
          }
        : null);

    if (!activeTarget) return;

    const targetSourceId = activeTarget.sourceId || 'request';
    if (isMultiSource && targetSourceId !== newestSourceId) {
      setExpandedMap((prev) => ({ ...prev, [targetSourceId]: true }));
    }

    if (
      !activeTarget.itemId &&
      typeof activeTarget.start === 'number' &&
      typeof activeTarget.end === 'number'
    ) {
      setProposalHighlight({
        sourceId: targetSourceId,
        start: activeTarget.start,
        end: activeTarget.end,
      });
    } else {
      setProposalHighlight(null);
    }

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const container = sheetTextRefs.current.get(targetSourceId);
        if (container) {
          let el: HTMLElement | null = null;
          if (activeTarget.itemId) {
            el = container.querySelector<HTMLElement>(
              `[data-item-ids~="${activeTarget.itemId}"]`
            );
          }
          if (!el) {
            el = container.querySelector<HTMLElement>('[data-proposal-highlight="true"]');
          }
          scrollElementWithinPaper(el ?? container);
        }
        onScrollHandledRef.current();
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollToItemId, scrollTarget]);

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

  const computeOffsetFromPoint = (
    container: HTMLDivElement,
    node: Node,
    offset: number
  ): number | null => {
    if (!container.contains(node)) return null;
    const range = document.createRange();
    range.setStart(container, 0);
    range.setEnd(node, offset);
    return range.toString().length;
  };

  const popoverRef = useRef(popover);
  popoverRef.current = popover;
  const isLoadingRef = useRef(isLoading);
  isLoadingRef.current = isLoading;

  const registerSheetTextRef = useCallback((sourceId: string, el: HTMLDivElement | null) => {
    sheetTextRefs.current.set(sourceId, el);
  }, []);

  const clearTooltip = useCallback(() => {
    setTooltip(null);
  }, []);

  const handleMouseUp = useCallback((sourceId: string, sourceText: string) => {
    if (isLoadingRef.current) return;
    const container = sheetTextRefs.current.get(sourceId);
    if (!container) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setPopover(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const startOffset = computeOffsetFromPoint(container, range.startContainer, range.startOffset);
    const endOffset = computeOffsetFromPoint(container, range.endContainer, range.endOffset);
    if (startOffset === null || endOffset === null) {
      setPopover(null);
      return;
    }
    const rawStart = Math.min(startOffset, endOffset);
    const rawEnd = Math.max(startOffset, endOffset);
    const slice = sourceText.slice(rawStart, rawEnd);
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
      sourceId,
      start,
      end,
      top,
      left: clampedLeft,
    });
  }, []);

  const applySelection = (status: 'confirmed' | 'unclear') => {
    if (!popover) return;
    onCreateUserAnnotation(popover.start, popover.end, status, popover.sourceId);
    window.getSelection()?.removeAllRanges();
    setPopover(null);
  };

  const showMarkTooltip = useCallback((el: HTMLElement, item: ReviewItem | undefined) => {
    if (!item || popoverRef.current) return;
    setTooltip({
      anchorRect: el.getBoundingClientRect(),
      meta: `${item.status === 'confirmed' ? 'Confirmed' : 'Unclear'} / ${DISPLAY_TOPIC_NAMES[item.topic]}`,
      heading: humanizeNoteLabel(item),
      body: item.reason || '',
    });
  }, []);

  const showConflictTooltip = useCallback((el: HTMLElement, conflictRef: ConflictSpanRef) => {
    if (popoverRef.current) return;
    setTooltip({
      anchorRect: el.getBoundingClientRect(),
      meta: `Conflict ${conflictRef.badge}`,
      heading: `Conflicts with: \u2018${shortenQuoteToWords(conflictRef.counterpartQuote, 10)}\u2019`,
      body: 'Both statements pull against each other. Neither side is assumed right.',
    });
  }, []);

  const renderAnnotatedText = (source: ReviewSource, sourceItems: ReviewItem[]) => {
    const sourceConflictSpans = conflictSpansBySource.get(source.id) ?? EMPTY_CONFLICT_SPANS;
    const sheetHighlight =
      proposalHighlight && proposalHighlight.sourceId === source.id ? proposalHighlight : null;

    return (
      <AnnotatedTextSheet
        source={source}
        sourceItems={sourceItems}
        sourceConflictSpans={sourceConflictSpans}
        proposalHighlight={sheetHighlight}
        matchingItemIds={matchingItemIds}
        activeItemId={activeItemId}
        hoveredItemId={hoveredItemId}
        activeConflictId={activeConflictId}
        onRegisterRef={registerSheetTextRef}
        onMouseUpText={handleMouseUp}
        onSelectMark={onSelectMark}
        onHoverMark={onHoverMark}
        onShowMarkTooltip={showMarkTooltip}
        onShowConflictTooltip={showConflictTooltip}
        onClearTooltip={clearTooltip}
        onSelectConflict={onSelectConflict}
        onHoverConflict={onHoverConflict}
      />
    );
  };

  return (
    <article
      ref={paperRef}
      aria-label="Client request document"
      className="relative card-surface rounded-[24px] p-6 sm:p-8 min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-line">
        <div className="flex flex-wrap items-baseline gap-3 min-w-0">
          <h2 className="text-[15px] leading-[22px] font-medium text-ink">
            {isMultiSource ? 'Request and replies' : 'Original request'}
          </h2>
          <span className="type-mono-counter text-ink-3">
            {isMultiSource
              ? `${effectiveSources.length} messages`
              : `${requestText.length} chars`}
          </span>
        </div>

        {onOpenReplyComposer && !isLoading && (
          <button
            type="button"
            disabled={replyComposerDisabled}
            onClick={onOpenReplyComposer}
            aria-expanded={replyComposerOpen}
            className="min-h-[38px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium whitespace-nowrap hover:bg-surface-raised disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-150 cursor-pointer"
          >
            Add client reply
          </button>
        )}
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
          {!isMultiSource ? (
            renderAnnotatedText(effectiveSources[0], itemsBySource.get('request') ?? items)
          ) : (
            <div
              ref={stackScrollRef}
              className="space-y-4 max-h-[68vh] overflow-y-auto pr-1"
            >
              {effectiveSources.map((source) => {
                const isNewest = source.id === newestSourceId;
                const isExpanded = isNewest ? expandedMap[source.id] !== false : Boolean(expandedMap[source.id]);
                const sourceItems = itemsBySource.get(source.id) ?? [];
                const timeLabel = source.addedAt > 0 ? formatSourceTime(source.addedAt) : '';

                return (
                  <section
                    key={source.id}
                    aria-label={source.label}
                    className={`rounded-[16px] border transition-colors duration-150 ${
                      isNewest
                        ? 'border-line-strong bg-surface-raised p-4 space-y-3'
                        : 'border-line bg-surface p-3.5 space-y-2.5'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                        <h3 className="text-[14px] leading-[20px] font-medium text-ink">
                          {source.label}
                        </h3>
                        {timeLabel && (
                          <span className="text-[12px] leading-[18px] text-ink-3">
                            {timeLabel}
                          </span>
                        )}
                        <span className="type-mono-counter text-ink-3">
                          {source.text.length} chars
                        </span>
                      </div>

                      {!isNewest && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedMap((prev) => ({
                              ...prev,
                              [source.id]: !isExpanded,
                            }))
                          }
                          aria-expanded={isExpanded}
                          className="min-h-[32px] px-2 text-[13px] font-medium text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
                        >
                          {isExpanded ? 'Hide' : 'Show'}
                        </button>
                      )}
                    </div>

                    {isExpanded ? (
                      renderAnnotatedText(source, sourceItems)
                    ) : (
                      <p className="text-[14px] leading-[22px] text-ink-2 truncate">
                        {getFirstLine(source.text)}
                      </p>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13px] leading-[20px] text-ink-3">
            <p>Select any phrase above to mark it as Confirmed or Unclear.</p>
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="mark-confirmed text-ink px-1.5 py-0 text-[12px] leading-[18px]">
                  Confirmed
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="mark-unclear text-ink px-1.5 py-0 text-[12px] leading-[18px]">
                  Unclear
                </span>
              </span>
              {(conflicts ?? []).some((c) => c.status === 'open') && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="mark-conflict text-ink px-1.5 py-0 text-[12px] leading-[18px]">
                    Conflict
                  </span>
                </span>
              )}
            </div>
          </div>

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
});

