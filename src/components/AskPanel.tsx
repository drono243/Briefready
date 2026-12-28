import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReviewItem } from '../types/review.ts';
import {
  CLASSIFICATION_META,
  PRIORITY_META,
  buildMailtoUrl,
  buildWhatsAppUrl,
  copyTextToClipboard,
  formatChatMessage,
  formatEmailMessage,
  getQuestionContext,
  isQuestionResolved,
  type AskQuestionState,
  type MessageFormat,
} from '../lib/askBuilder.ts';
import { CheckSmallIcon, CopyIcon } from './ProofMarks.tsx';

interface AskPanelProps {
  questions: AskQuestionState[];
  items: ReviewItem[];
  onToggleSelect: (id: string) => void;
  onUpdateText: (id: string, text: string) => void;
  onOpenScope?: () => void;
}

const INITIAL_VISIBLE_COUNT = 7;

const AutoGrowTextarea = memo(function AutoGrowTextarea({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(40, el.scrollHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      id={id}
      value={value}
      rows={1}
      onChange={(e) => onChange(e.target.value)}
      className="w-full resize-none overflow-hidden rounded-[10px] border border-transparent hover:border-line focus:border-line-strong bg-transparent focus:bg-surface-sunk px-2 -mx-2 py-1.5 text-[14px] leading-[21px] text-ink transition-colors duration-150"
    />
  );
});

const AskQuestionRow = memo(function AskQuestionRow({
  question,
  topicName,
  quote,
  onToggleSelect,
  onUpdateText,
}: {
  question: AskQuestionState;
  topicName: string;
  quote: string | null;
  onToggleSelect: (id: string) => void;
  onUpdateText: (id: string, text: string) => void;
}) {
  return (
    <li
      className={`rounded-[18px] p-3.5 transition-colors duration-150 ${
        question.selected
          ? 'border border-line-strong bg-surface-raised'
          : 'border border-line bg-surface-raised opacity-75'
      }`}
    >
      <div className="flex items-start gap-2">
        <label className="relative min-w-[44px] min-h-[44px] inline-flex items-center justify-center shrink-0 cursor-pointer">
          <input
            type="checkbox"
            checked={question.selected}
            onChange={() => onToggleSelect(question.id)}
            aria-label={`Include question: ${question.text}`}
            className="sr-only peer"
          />
          <span
            aria-hidden="true"
            className={`w-5 h-5 rounded-[6px] border inline-flex items-center justify-center transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${
              question.selected
                ? 'bg-primary-fill border-primary-fill text-primary-text'
                : 'bg-surface-sunk border-line-strong text-transparent'
            }`}
          >
            <CheckSmallIcon size={13} />
          </span>
        </label>

        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor={`ask-edit-${question.id}`} className="sr-only">
            Edit question text
          </label>
          <AutoGrowTextarea
            id={`ask-edit-${question.id}`}
            value={question.text}
            onChange={(val) => onUpdateText(question.id, val)}
          />
          <p className="text-[13px] leading-[19px] text-ink-3 break-words">
            {question.classification && question.classification !== 'compatible' ? (
              <span className="inline-block mr-2 text-[12px] font-medium text-ink-2 border border-line-strong rounded-full px-2 py-0.5 bg-surface-sunk align-baseline">
                {CLASSIFICATION_META[question.classification].label}
              </span>
            ) : question.fromConflict ? (
              <span className="inline-block mr-2 text-[12px] font-medium text-ink-2 border border-line-strong rounded-full px-2 py-0.5 bg-surface-sunk align-baseline">
                Conflict
              </span>
            ) : null}
            {topicName}
            {quote ? `: \u201C${quote}\u201D` : ''}
          </p>
        </div>
      </div>
    </li>
  );
});

export const AskPanel = memo(function AskPanel({
  questions,
  items,
  onToggleSelect,
  onUpdateText,
  onOpenScope,
}: AskPanelProps) {
  const [showAll, setShowAll] = useState(false);
  const [format, setFormat] = useState<MessageFormat>('chat');
  const [copied, setCopied] = useState(false);
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  const [restoredIds, setRestoredIds] = useState<Set<string>>(() => new Set());
  const timerRef = useRef<number | null>(null);
  const fallbackRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (fallbackText && fallbackRef.current) {
      fallbackRef.current.focus();
      fallbackRef.current.select();
    }
  }, [fallbackText]);

  const ordered = useMemo(
    () => [...questions].sort((a, b) => a.priority - b.priority),
    [questions]
  );

  // Split out questions whose topic the user marked Confirmed (unless restored via Undo).
  const { visiblePool, answeredByEdits } = useMemo(() => {
    const pool: AskQuestionState[] = [];
    const hidden: AskQuestionState[] = [];
    for (const q of ordered) {
      if (isQuestionResolved(q, items) && !restoredIds.has(q.id)) {
        hidden.push(q);
      } else {
        pool.push(q);
      }
    }
    return { visiblePool: pool, answeredByEdits: hidden };
  }, [ordered, items, restoredIds]);

  const displayedQuestions = showAll
    ? visiblePool
    : visiblePool.slice(0, INITIAL_VISIBLE_COUNT);
  const hiddenCount = Math.max(0, visiblePool.length - INITIAL_VISIBLE_COUNT);

  const selectedQuestions = useMemo(
    () => visiblePool.filter((q) => q.selected && q.text.trim()),
    [visiblePool]
  );
  const selectedCount = selectedQuestions.length;

  const activePreview = useMemo(
    () => (format === 'chat' ? formatChatMessage(visiblePool) : formatEmailMessage(visiblePool)),
    [format, visiblePool]
  );
  const contextById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getQuestionContext>>();
    for (const q of displayedQuestions) {
      map.set(q.id, getQuestionContext(q, items));
    }
    return map;
  }, [displayedQuestions, items]);
  const whatsAppUrl = useMemo(() => buildWhatsAppUrl(visiblePool), [visiblePool]);
  const mailtoUrl = useMemo(() => buildMailtoUrl(visiblePool), [visiblePool]);

  const handleCopy = async () => {
    if (selectedCount === 0) return;
    const ok = await copyTextToClipboard(activePreview);
    if (ok) {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      setFallbackText(null);
      setCopied(true);
      timerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } else {
      setCopied(false);
      setFallbackText(activePreview);
    }
  };

  const handleSelectAll = () => {
    for (const q of visiblePool) {
      if (!q.selected) onToggleSelect(q.id);
    }
  };

  const handleClearAll = () => {
    for (const q of visiblePool) {
      if (q.selected) onToggleSelect(q.id);
    }
  };

  const handleUndoAnswered = () => {
    setRestoredIds((prev) => {
      const next = new Set(prev);
      for (const q of answeredByEdits) {
        next.add(q.id);
      }
      return next;
    });
  };

  const priorities: Array<1 | 2 | 3> = [1, 2, 3];

  return (
    <div className="space-y-6">
      {/* Selection count + quick copy & Select all/Clear bar */}
      {visiblePool.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 text-[13px] leading-[20px] text-ink-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              <span className="font-medium text-ink tabular-nums">{selectedCount}</span> of{' '}
              <span className="tabular-nums">{visiblePool.length}</span> selected
            </span>
            <button
              type="button"
              onClick={selectedCount === visiblePool.length ? handleClearAll : handleSelectAll}
              className="min-h-[44px] inline-flex items-center text-[13px] font-medium text-ink underline underline-offset-4 hover:opacity-80 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {selectedCount === visiblePool.length ? 'Clear all' : 'Select all'}
            </button>
          </div>
          <div className="flex items-center gap-2">
            {copied && (
              <span role="status" className="text-[13px] font-medium text-ink-2">
                Copied
              </span>
            )}
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={handleCopy}
              className="min-h-[44px] px-4 rounded-full bg-primary-fill text-primary-text text-[13px] font-medium whitespace-nowrap inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {copied ? <CheckSmallIcon size={14} /> : <CopyIcon size={14} />}
              <span>{copied ? 'Copied' : 'Copy message'}</span>
            </button>
          </div>
        </div>
      )}

      {answeredByEdits.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[16px] border border-line-strong bg-surface-sunk px-4 py-3 flex items-center justify-between gap-3 animate-row-enter"
        >
          <span className="text-[14px] leading-[20px] text-ink">
            {answeredByEdits.length} answered by your edits
          </span>
          <button
            type="button"
            onClick={handleUndoAnswered}
            className="min-h-[44px] px-4 rounded-full border border-line-strong bg-surface-raised text-[13px] font-medium text-ink whitespace-nowrap cursor-pointer hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Undo
          </button>
        </div>
      )}

      {visiblePool.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-line-strong bg-surface-raised p-5 text-center space-y-3">
          <p className="text-[14px] leading-[21px] text-ink-2">
            No open questions left. Everything important is confirmed, so you can lock the scope before starting work.
          </p>
          {onOpenScope && (
            <button
              type="button"
              onClick={onOpenScope}
              className="min-h-[44px] px-5 rounded-full border border-line-strong bg-transparent text-[14px] font-medium text-ink cursor-pointer hover:bg-surface-sunk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Open Scope
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {priorities.map((priority) => {
            const group = displayedQuestions.filter((q) => q.priority === priority);
            if (group.length === 0) return null;
            const meta = PRIORITY_META[priority];

            return (
              <section key={priority} aria-labelledby={`ask-group-${priority}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-line">
                  <h3
                    id={`ask-group-${priority}`}
                    className="text-[14px] leading-[20px] font-medium text-ink"
                  >
                    {meta.title}{' '}
                    <span className="font-normal text-ink-3">({meta.subtitle})</span>
                  </h3>
                  <span className="text-[13px] leading-[20px] text-ink-3">{group.length}</span>
                </div>

                <ul className="space-y-2.5 mt-3">
                  {group.map((q) => {
                    const ctx = contextById.get(q.id) ?? getQuestionContext(q, items);
                    return (
                      <AskQuestionRow
                        key={q.id}
                        question={q}
                        topicName={ctx.topicName}
                        quote={ctx.quote}
                        onToggleSelect={onToggleSelect}
                        onUpdateText={onUpdateText}
                      />
                    );
                  })}
                </ul>
              </section>
            );
          })}

          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              aria-expanded={showAll}
              className="min-h-[44px] px-1 text-[14px] leading-[20px] font-medium text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {showAll ? 'Show fewer' : `Show ${hiddenCount} more`}
            </button>
          )}
        </div>
      )}

      {/* Live Message Preview Card */}
      <section
        aria-labelledby="message-preview-heading"
        className="pt-5 border-t border-line space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="message-preview-heading" className="text-[15px] leading-[22px] font-medium text-ink">
            Message
          </h3>

          <div
            role="group"
            aria-label="Message format"
            className="inline-flex items-center gap-1 p-1 rounded-full border border-line bg-surface-sunk"
          >
            <button
              type="button"
              onClick={() => setFormat('chat')}
              aria-pressed={format === 'chat'}
              className={`min-h-[44px] px-4 rounded-full text-[13px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                format === 'chat'
                  ? 'bg-primary-fill text-primary-text'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setFormat('email')}
              aria-pressed={format === 'email'}
              className={`min-h-[44px] px-4 rounded-full text-[13px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                format === 'email'
                  ? 'bg-primary-fill text-primary-text'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              Email
            </button>
          </div>
        </div>

        <pre className="rounded-[20px] border border-line bg-surface-raised p-4 text-[14px] leading-[22px] text-ink font-sans whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
          {activePreview}
        </pre>

        {fallbackText && (
          <div
            role="region"
            aria-label="Manual copy fallback"
            className="rounded-[16px] border border-line-strong bg-surface-raised p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ask-copy-fallback" className="text-[13px] font-medium text-ink">
                Select and copy
              </label>
              <button
                type="button"
                onClick={() => setFallbackText(null)}
                className="min-h-[44px] px-4 rounded-full border border-line-strong text-[13px] text-ink-2 hover:text-ink cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Close
              </button>
            </div>
            <textarea
              ref={fallbackRef}
              id="ask-copy-fallback"
              readOnly
              value={fallbackText}
              rows={5}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full resize-none rounded-[10px] border border-line bg-surface-sunk p-3 text-[13px] leading-[20px] text-ink"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={handleCopy}
              className="min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity duration-150 cursor-pointer"
            >
              <CopyIcon size={15} />
              <span>Copy message</span>
            </button>
            {copied && (
              <span role="status" className="text-[13px] font-medium text-ink-2">
                Copied
              </span>
            )}
          </div>

          <a
            href={selectedCount === 0 || !whatsAppUrl.startsWith('https://wa.me/') ? undefined : whatsAppUrl}
            target={selectedCount === 0 ? undefined : '_blank'}
            rel={selectedCount === 0 ? undefined : 'noopener noreferrer'}
            aria-disabled={selectedCount === 0}
            onClick={(e) => {
              if (selectedCount === 0) e.preventDefault();
            }}
            className={`min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap inline-flex items-center transition-colors duration-150 ${
              selectedCount === 0
                ? 'opacity-50 pointer-events-none'
                : 'hover:bg-surface-raised cursor-pointer'
            }`}
          >
            Open in WhatsApp
          </a>

          <a
            href={selectedCount === 0 || !mailtoUrl.startsWith('mailto:') ? undefined : mailtoUrl}
            rel={selectedCount === 0 ? undefined : 'noopener noreferrer'}
            aria-disabled={selectedCount === 0}
            onClick={(e) => {
              if (selectedCount === 0) e.preventDefault();
            }}
            className={`min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap inline-flex items-center transition-colors duration-150 ${
              selectedCount === 0
                ? 'opacity-50 pointer-events-none'
                : 'hover:bg-surface-raised cursor-pointer'
            }`}
          >
            Open in email app
          </a>
        </div>
      </section>
    </div>
  );
});
