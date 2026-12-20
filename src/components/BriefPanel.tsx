import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { ReviewConflict, ReviewItem, ReviewSource } from '../types/review.ts';
import { getSourceLabel } from '../lib/followup.ts';
import {
  DEFAULT_BRIEF_TITLE,
  buildBriefFields,
  buildToBeConfirmedSummary,
  formatBriefMarkdown,
  formatBriefPlainText,
  formatChecklistText,
  type BriefFieldKey,
  type BriefOverrides,
  type ChecklistItem,
} from '../lib/briefBuilder.ts';
import { CheckSmallIcon, CopyIcon, DownloadIcon, PlusIcon, TrashIcon } from './ProofMarks.tsx';

interface BriefPanelProps {
  requestText: string;
  sources?: ReviewSource[];
  items: ReviewItem[];
  conflicts?: ReviewConflict[];
  title: string;
  onTitleChange: (title: string) => void;
  overrides: BriefOverrides;
  onEditField: (key: BriefFieldKey, value: string) => void;
  onResetField: (key: BriefFieldKey) => void;
  checklist: ChecklistItem[];
  onToggleChecklist: (id: string) => void;
  onUpdateChecklistText: (id: string, text: string) => void;
  onAddChecklistItem: (text: string) => void;
  onRemoveChecklistItem: (id: string) => void;
  draftSaved: boolean;
}

type CopyAction = 'markdown' | 'plain' | 'checklist' | null;

function AutoGrowTextarea({
  id,
  value,
  onChange,
  placeholder,
  className = '',
  minHeight = 44,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  minHeight?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(minHeight, el.scrollHeight)}px`;
  }, [value, minHeight]);

  return (
    <textarea
      ref={ref}
      id={id}
      value={value}
      rows={1}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full resize-none overflow-hidden ${className}`}
    />
  );
}

async function writeClipboard(value: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback.
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function BriefPanel({
  requestText,
  sources,
  items,
  conflicts,
  title,
  onTitleChange,
  overrides,
  onEditField,
  onResetField,
  checklist,
  onToggleChecklist,
  onUpdateChecklistText,
  onAddChecklistItem,
  onRemoveChecklistItem,
  draftSaved,
}: BriefPanelProps) {
  const [newRowText, setNewRowText] = useState('');
  const [copiedAction, setCopiedAction] = useState<CopyAction>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [fallbackText, setFallbackText] = useState<{ label: string; text: string } | null>(null);
  const timerRef = useRef<number | null>(null);
  const downloadTimerRef = useRef<number | null>(null);
  const fallbackRef = useRef<HTMLTextAreaElement>(null);

  const fields = useMemo(() => buildBriefFields(items, conflicts), [items, conflicts]);
  const tbcSummary = useMemo(() => buildToBeConfirmedSummary(items, conflicts), [items, conflicts]);

  const titleIsEdited = title !== DEFAULT_BRIEF_TITLE;

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (downloadTimerRef.current !== null) window.clearTimeout(downloadTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (fallbackText && fallbackRef.current) {
      fallbackRef.current.focus();
      fallbackRef.current.select();
    }
  }, [fallbackText]);

  const flashCopied = (action: Exclude<CopyAction, null>) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setFallbackText(null);
    setCopiedAction(action);
    timerRef.current = window.setTimeout(() => setCopiedAction(null), 2000);
  };

  const handleCopy = async (action: Exclude<CopyAction, null>, label: string, text: string) => {
    const ok = await writeClipboard(text);
    if (ok) {
      flashCopied(action);
    } else {
      setCopiedAction(null);
      setFallbackText({ label, text });
    }
  };

  const buildMarkdown = () =>
    formatBriefMarkdown({
      title,
      requestText,
      fields,
      overrides,
      tbcSummary,
    });

  const buildPlainText = () =>
    formatBriefPlainText({
      title,
      requestText,
      fields,
      overrides,
      tbcSummary,
    });

  const handleDownloadMd = () => {
    const md = buildMarkdown();
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const rawSlug = (title.trim() || DEFAULT_BRIEF_TITLE)
      .toLowerCase()
      .replace(/[/\\:*?"<>|.\u0000-\u001f\u007f]+/g, '-')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 77)
      .replace(/-+$/g, '');
    const safeName = `${rawSlug || 'project-brief'}.md`.slice(0, 80);
    link.download = safeName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    if (downloadTimerRef.current !== null) window.clearTimeout(downloadTimerRef.current);
    setDownloaded(true);
    downloadTimerRef.current = window.setTimeout(() => setDownloaded(false), 2000);
  };

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newRowText.trim();
    if (!trimmed) return;
    onAddChecklistItem(trimmed);
    setNewRowText('');
  };

  const jumpToChecklist = () => {
    document
      .getElementById('deliverables-checklist-section')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6">
      {/* Top bar: jump link + draft status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={jumpToChecklist}
          className="min-h-[36px] text-[13px] leading-[20px] font-medium text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
        >
          Jump to checklist
        </button>
        {draftSaved && (
          <span className="text-[13px] leading-[20px] text-ink-3">
            Draft saved in this browser
          </span>
        )}
      </div>

      {/* Document action pills */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleCopy('markdown', 'Brief (Markdown)', buildMarkdown())}
            className="min-h-[44px] px-4 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-2 hover:opacity-90 transition-opacity duration-200 cursor-pointer"
          >
            <CopyIcon size={15} />
            <span>Copy brief</span>
          </button>
          {copiedAction === 'markdown' && (
            <span role="status" className="text-[13px] font-medium text-ink-2">
              Copied
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleCopy('plain', 'Brief (plain text)', buildPlainText())}
            className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap hover:bg-surface-raised transition-colors duration-200 cursor-pointer"
          >
            Copy as plain text
          </button>
          {copiedAction === 'plain' && (
            <span role="status" className="text-[13px] font-medium text-ink-2">
              Copied
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadMd}
            className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-2 hover:bg-surface-raised transition-colors duration-200 cursor-pointer"
          >
            <DownloadIcon size={15} />
            <span>Download .md</span>
          </button>
          {downloaded && (
            <span role="status" className="text-[13px] font-medium text-ink-2">
              Saved
            </span>
          )}
        </div>
      </div>

      {/* Clipboard API fallback: select-and-copy text box */}
      {fallbackText && (
        <div
          role="region"
          aria-label="Manual copy fallback"
          className="rounded-[18px] border border-line-strong bg-surface-raised p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="brief-copy-fallback"
              className="text-[13px] leading-[20px] font-medium text-ink"
            >
              Select and copy: {fallbackText.label}
            </label>
            <button
              type="button"
              onClick={() => setFallbackText(null)}
              className="min-h-[36px] px-3 rounded-full border border-line-strong bg-transparent text-[13px] text-ink-2 hover:text-ink cursor-pointer"
            >
              Close
            </button>
          </div>
          <textarea
            ref={fallbackRef}
            id="brief-copy-fallback"
            readOnly
            value={fallbackText.text}
            rows={6}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full resize-none rounded-[12px] border border-line bg-surface-sunk p-3 text-[13px] leading-[20px] text-ink"
          />
        </div>
      )}

      {/* Document-style Brief Surface */}
      <article
        aria-label="Project brief document"
        className="card-raised rounded-[20px] p-5 sm:p-6 space-y-6"
      >
        {/* 1. Editable Title field */}
        <div className="space-y-1.5 pb-4 border-b border-line">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="brief-title-input"
              className="text-[13px] leading-[18px] text-ink-3"
            >
              Title
            </label>
            {titleIsEdited && (
              <div className="flex items-center gap-3">
                <span className="text-[13px] leading-[18px] text-ink-3">
                  Edited by you
                </span>
                <button
                  type="button"
                  onClick={() => onTitleChange(DEFAULT_BRIEF_TITLE)}
                  className="text-[13px] leading-[18px] text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
                >
                  Reset
                </button>
              </div>
            )}
          </div>
          <AutoGrowTextarea
            id="brief-title-input"
            value={title}
            onChange={onTitleChange}
            placeholder={DEFAULT_BRIEF_TITLE}
            minHeight={40}
            className="bg-transparent border border-transparent focus:border-line-strong focus:bg-surface-sunk rounded-[10px] px-2 -mx-2 py-1 text-[22px] leading-[28px] font-medium tracking-[-0.015em] text-ink transition-colors duration-150"
          />
        </div>

        {/* 2. Verbatim Original request quote block */}
        <section aria-labelledby="brief-original-request-heading" className="space-y-2">
          <h3
            id="brief-original-request-heading"
            className="text-[13px] leading-[18px] font-medium text-ink-2"
          >
            Original request
          </h3>
          <blockquote className="pl-4 border-l-2 border-line-strong text-[14px] leading-[22px] text-ink whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {requestText}
          </blockquote>
        </section>

        {/* 3. Thirteen structured fields derived strictly from Confirmed items */}
        <div className="divide-y divide-line border-t border-line">
          {fields.map((field) => {
            const isOverridden = overrides[field.key] !== undefined;
            const currentValue = isOverridden ? overrides[field.key] ?? '' : field.value;
            const isFallback = !isOverridden && !field.hasConfirmed;

            return (
              <div key={field.key} className="py-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={`brief-field-${field.key}`}
                    className="text-[13px] leading-[18px] font-medium text-ink-2"
                  >
                    {field.label}
                  </label>
                  {isOverridden && (
                    <div className="flex items-center gap-3">
                      <span className="text-[13px] leading-[18px] text-ink-3">
                        Edited by you
                      </span>
                      <button
                        type="button"
                        onClick={() => onResetField(field.key)}
                        className="text-[13px] leading-[18px] text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>

                <AutoGrowTextarea
                  id={`brief-field-${field.key}`}
                  value={currentValue}
                  onChange={(next) => onEditField(field.key, next)}
                  minHeight={40}
                  className={`rounded-[10px] border border-transparent hover:border-line focus:border-line-strong bg-transparent focus:bg-surface-sunk px-2 -mx-2 py-1.5 text-[14px] leading-[22px] transition-colors duration-150 ${
                    isFallback ? 'text-ink-3' : 'text-ink'
                  }`}
                />

                {!isOverridden && field.hasConfirmed && field.supportingQuoteRefs.length > 0 && (
                  <div className="space-y-1">
                    {field.supportingQuoteRefs.map((ref) => (
                      <p
                        key={`${ref.sourceId}-${ref.quote}`}
                        className="text-[13px] leading-[19px] text-ink-3"
                      >
                        &ldquo;{ref.quote}&rdquo;
                        {ref.sourceId !== 'request' && (
                          <span className="ml-1.5 text-[12px] text-ink-3">
                            ({getSourceLabel(ref.sourceId, sources)})
                          </span>
                        )}
                      </p>
                    ))}
                  </div>
                )}

                {!isOverridden && field.hasConflict && field.conflictLines && field.conflictLines.length > 0 && (
                  <div className="space-y-1">
                    {field.conflictLines.map((line, idx) => (
                      <p
                        key={`conflict-${field.key}-${idx}`}
                        className="text-[13px] leading-[19px] text-ink-2"
                      >
                        {line}
                      </p>
                    ))}
                  </div>
                )}

                {!isOverridden && !field.hasConfirmed && !field.hasConflict && field.unclearQuoteRefs.length > 0 && (
                  <div className="space-y-1">
                    {field.unclearQuoteRefs.map((ref) => (
                      <p
                        key={`${ref.sourceId}-${ref.quote}`}
                        className="text-[13px] leading-[19px] text-ink-2"
                      >
                        Client said: &ldquo;{ref.quote}&rdquo;, which needs clarifying
                        {ref.sourceId !== 'request' && (
                          <span className="ml-1.5 text-[12px] text-ink-3">
                            ({getSourceLabel(ref.sourceId, sources)})
                          </span>
                        )}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 4. To be confirmed summary with priorities */}
        <section
          aria-labelledby="brief-tbc-summary-heading"
          className="pt-4 border-t border-line space-y-3"
        >
          <h3
            id="brief-tbc-summary-heading"
            className="text-[14px] leading-[20px] font-medium text-ink"
          >
            To be confirmed
          </h3>

          {tbcSummary.length === 0 ? (
            <p className="text-[14px] leading-[21px] text-ink-2">
              All 12 project decisions are confirmed.
            </p>
          ) : (
            <ul className="space-y-2">
              {tbcSummary.map((entry) => (
                <li
                  key={entry.topic}
                  className="flex items-baseline justify-between gap-3 text-[14px] leading-[21px]"
                >
                  <span className="flex items-baseline gap-2.5 min-w-0">
                    <span className="text-[13px] leading-[18px] font-medium text-ink-2 px-2 py-0.5 rounded-full border border-line-strong bg-surface-sunk shrink-0">
                      {entry.priority}
                    </span>
                    <span className="text-ink truncate">{entry.name}</span>
                  </span>
                  <span className="text-[13px] leading-[18px] text-ink-3 shrink-0">
                    {entry.state === 'conflict'
                      ? 'Conflict'
                      : entry.state === 'unclear'
                        ? 'Unclear'
                        : 'Not mentioned'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </article>

      {/* Deliverables checklist anchored below the brief */}
      <section
        id="deliverables-checklist-section"
        aria-labelledby="deliverables-checklist-heading"
        className="pt-5 border-t border-line space-y-4 scroll-mt-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            id="deliverables-checklist-heading"
            className="text-[15px] leading-[22px] font-medium text-ink"
          >
            Deliverables checklist
          </h3>
          <div className="flex items-center gap-2">
            {copiedAction === 'checklist' && (
              <span role="status" className="text-[13px] font-medium text-ink-2">
                Copied
              </span>
            )}
            <button
              type="button"
              onClick={() => handleCopy('checklist', 'Checklist (Markdown)', formatChecklistText(checklist))}
              className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap hover:bg-surface-raised transition-colors duration-200 cursor-pointer"
            >
              Copy checklist
            </button>
          </div>
        </div>

        {checklist.length === 0 ? (
          <p className="text-[14px] leading-[21px] text-ink-2">
            No deliverables are confirmed yet. Add your own once the client answers.
          </p>
        ) : (
          <ul className="space-y-2">
            {checklist.map((row) => (
              <li
                key={row.id}
                className="group flex items-center gap-2 rounded-[16px] border border-line bg-surface-raised px-2 py-1"
              >
                {/* Custom checkbox */}
                <label className="relative min-w-[44px] min-h-[44px] inline-flex items-center justify-center shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={row.checked}
                    onChange={() => onToggleChecklist(row.id)}
                    aria-label={`Mark "${row.text}" complete`}
                    className="sr-only peer"
                  />
                  <span
                    aria-hidden="true"
                    className={`w-5 h-5 rounded-[6px] border inline-flex items-center justify-center transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${
                      row.checked
                        ? 'bg-primary-fill border-primary-fill text-primary-text'
                        : 'bg-surface-sunk border-line-strong text-transparent'
                    }`}
                  >
                    <CheckSmallIcon size={13} />
                  </span>
                </label>

                <label htmlFor={`checklist-text-${row.id}`} className="sr-only">
                  Edit deliverable text
                </label>
                <input
                  id={`checklist-text-${row.id}`}
                  type="text"
                  value={row.text}
                  onChange={(e) => onUpdateChecklistText(row.id, e.target.value)}
                  className={`flex-1 min-w-0 min-h-[44px] bg-transparent border border-transparent focus:border-line-strong focus:bg-surface-sunk rounded-[10px] px-2 text-[14px] leading-[20px] ${
                    row.checked ? 'line-through text-ink-3' : 'text-ink'
                  }`}
                />

                <button
                  type="button"
                  onClick={() => onRemoveChecklistItem(row.id)}
                  aria-label={`Remove deliverable ${row.text}`}
                  className="row-menu-trigger min-w-[44px] min-h-[44px] rounded-full text-ink-3 hover:text-ink hover:bg-surface-sunk inline-flex items-center justify-center shrink-0 transition-colors duration-150 cursor-pointer"
                >
                  <TrashIcon size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleAddSubmit} className="flex flex-col sm:flex-row gap-2 pt-1">
          <label htmlFor="add-checklist-input" className="sr-only">
            Add a deliverable item
          </label>
          <input
            id="add-checklist-input"
            type="text"
            value={newRowText}
            onChange={(e) => setNewRowText(e.target.value)}
            placeholder="Add an item..."
            className="flex-1 min-h-[44px] rounded-[12px] border border-line bg-surface-raised px-3.5 text-[14px] text-ink placeholder:text-ink-3 focus:border-line-strong"
          />
          <button
            type="submit"
            disabled={!newRowText.trim()}
            className="min-h-[44px] px-5 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 hover:bg-surface-raised disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-150 cursor-pointer"
          >
            <PlusIcon size={15} />
            <span>Add item</span>
          </button>
        </form>
      </section>
    </div>
  );
}
