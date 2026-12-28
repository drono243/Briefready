import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_SCOPE_CHECK_CHARS,
  MAX_SCOPE_VERSIONS,
  type LastScopeCheckState,
  type ReviewConflict,
  type ReviewItem,
  type ReviewScope,
  type ScopeCheckItem,
  type ScopeCheckVerdict,
} from '../types/review.ts';
import type { MessageFormat } from '../lib/askBuilder.ts';
import {
  SCOPE_EMAIL_SUBJECT,
  buildChangeNoteParts,
  buildScopeMailtoUrl,
  buildScopeMessageParts,
  buildScopeSnapshotData,
  buildScopeWhatsAppUrl,
  emptyReviewScope,
  formatScopeDateOnly,
  formatScopeDateTime,
  getLatestScopeVersion,
  getScopeItemDetailQuote,
  hasChangesSinceLastLock,
  resolveScopeDisplayLabel,
} from '../lib/scopeBuilder.ts';
import { DISPLAY_TOPIC_NAMES } from '../lib/topics.ts';
import { CheckSmallIcon, CopyIcon, UploadIcon } from './ProofMarks.tsx';

const loadUploadModal = () => import('./UploadModal.tsx');
const UploadModal = lazy(loadUploadModal);

interface ScopePanelProps {
  items: ReviewItem[];
  conflicts?: ReviewConflict[];
  scope?: ReviewScope;
  lastScopeCheck: LastScopeCheckState | null;
  initialCheckText?: string;
  resetKey?: number;
  onCheckTextDraftChange?: (value: string) => void;
  checkLoading: boolean;
  checkError: { message: string; canRetry?: boolean } | null;
  onClearCheckError?: () => void;
  onLockScope: (options: {
    includeWording: boolean;
    format: MessageFormat;
    includePending: boolean;
  }) => void;
  onToggleClientConfirmed: (version: number, confirmed: boolean) => void;
  onCheckScope: (checkText: string) => void;
  onAddPendingItem: (item: ScopeCheckItem, sourceText: string) => void;
  onRemovePendingItem: (label: string) => void;
  onToggleLeftOut: (itemId: string) => void;
}

async function writeClipboard(value: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below.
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

function ScopeVerdictIcon({ verdict }: { verdict: ScopeCheckVerdict }) {
  if (verdict === 'inside') {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 mt-0.5 text-ink"
      >
        <path
          d="M2.5 8.5L6.2 12L13.5 4"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (verdict === 'new') {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 mt-0.5 text-ink"
      >
        <path
          d="M3.5 11L8 5L12.5 11"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (verdict === 'changes') {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 mt-0.5 text-ink"
      >
        <path
          d="M2 7H14M2 10.5H14"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 mt-0.5 text-ink"
    >
      <path
        d="M1.5 8.5C3 6 4.5 6 6 8.5C7.5 11 9 11 10.5 8.5C12 6 13.5 6 14.5 8.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const VERDICT_GROUPS: Array<{
  verdict: ScopeCheckVerdict;
  title: string;
  markClass: string;
}> = [
  {
    verdict: 'changes',
    title: 'Changes what was agreed',
    markClass: 'underline decoration-double underline-offset-4',
  },
  {
    verdict: 'new',
    title: 'New work',
    markClass: '',
  },
  {
    verdict: 'unclear',
    title: 'Needs clarifying',
    markClass: 'underline decoration-wavy underline-offset-4',
  },
  {
    verdict: 'inside',
    title: 'Already in scope',
    markClass: 'underline underline-offset-4',
  },
];

const ScopePanel = memo(function ScopePanel({
  items,
  conflicts,
  scope = emptyReviewScope(),
  lastScopeCheck,
  initialCheckText = '',
  resetKey = 0,
  onCheckTextDraftChange,
  checkLoading,
  checkError,
  onClearCheckError,
  onLockScope,
  onToggleClientConfirmed,
  onCheckScope,
  onAddPendingItem,
  onRemovePendingItem,
  onToggleLeftOut,
}: ScopePanelProps) {
  const [format, setFormat] = useState<MessageFormat>('chat');
  const [includeWording, setIncludeWording] = useState(false);
  const [copiedScope, setCopiedScope] = useState(false);
  const [scopeFallback, setScopeFallback] = useState<string | null>(null);
  const [copiedNote, setCopiedNote] = useState(false);
  const [noteFallback, setNoteFallback] = useState<string | null>(null);
  const [checkText, setCheckText] = useState(initialCheckText);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMounted, setUploadMounted] = useState(false);

  const scopeCopyTimerRef = useRef<number | null>(null);
  const noteCopyTimerRef = useRef<number | null>(null);
  const uploadButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setCheckText(initialCheckText);
  }, [initialCheckText, resetKey]);

  const updateCheckText = useCallback(
    (value: string) => {
      setCheckText(value);
      onCheckTextDraftChange?.(value);
      if (checkError) onClearCheckError?.();
    },
    [onCheckTextDraftChange, checkError, onClearCheckError]
  );

  useEffect(() => {
    return () => {
      if (scopeCopyTimerRef.current !== null) window.clearTimeout(scopeCopyTimerRef.current);
      if (noteCopyTimerRef.current !== null) window.clearTimeout(noteCopyTimerRef.current);
    };
  }, []);

  const latestVersion = useMemo(() => getLatestScopeVersion(scope), [scope]);
  const earlierVersions = useMemo(
    () => (scope.versions.length > 1 ? scope.versions.slice(0, -1).reverse() : []),
    [scope.versions]
  );

  const snapshot = useMemo(
    () => buildScopeSnapshotData(items, conflicts, []),
    [items, conflicts]
  );

  const livePreview = useMemo(
    () =>
      buildScopeMessageParts({
        items,
        lockedItems: snapshot.lockedItems,
        notAgreedTopics: snapshot.notAgreedTopics,
        includeWording,
        format,
      }),
    [items, snapshot.lockedItems, snapshot.notAgreedTopics, includeWording, format]
  );

  const liveChatBody = useMemo(
    () =>
      buildScopeMessageParts({
        items,
        lockedItems: snapshot.lockedItems,
        notAgreedTopics: snapshot.notAgreedTopics,
        includeWording,
        format: 'chat',
      }).body,
    [items, snapshot.lockedItems, snapshot.notAgreedTopics, includeWording]
  );

  const hasChanges = useMemo(
    () => hasChangesSinceLastLock(items, conflicts, scope),
    [items, conflicts, scope]
  );

  const canLockMore = scope.versions.length < MAX_SCOPE_VERSIONS;
  const nextVersionNum = scope.versions.length + 1;
  const pendingLabels = useMemo(
    () => new Set(scope.pending.map((p) => p.label.toLowerCase())),
    [scope.pending]
  );

  const activeMessageText = latestVersion ? latestVersion.message : livePreview.fullText;
  const activeShareBody = latestVersion
    ? latestVersion.message.replace(/^Subject:[^\n]*\n\n/, '')
    : liveChatBody;
  const scopeWhatsAppUrl = useMemo(() => buildScopeWhatsAppUrl(activeShareBody), [activeShareBody]);
  const scopeMailtoUrl = useMemo(
    () => buildScopeMailtoUrl(SCOPE_EMAIL_SUBJECT, activeShareBody),
    [activeShareBody]
  );

  const changeNoteParts = useMemo(() => {
    if (!lastScopeCheck) return null;
    return buildChangeNoteParts({
      version: lastScopeCheck.version,
      items: lastScopeCheck.items,
      leftOutIds: lastScopeCheck.leftOutIds,
    });
  }, [lastScopeCheck]);

  const noteWhatsAppUrl = useMemo(
    () => (changeNoteParts ? buildScopeWhatsAppUrl(changeNoteParts.body) : ''),
    [changeNoteParts]
  );
  const noteMailtoUrl = useMemo(
    () =>
      changeNoteParts
        ? buildScopeMailtoUrl(changeNoteParts.subject, changeNoteParts.body)
        : '',
    [changeNoteParts]
  );

  const handleCopyScope = async () => {
    const ok = await writeClipboard(activeMessageText);
    if (ok) {
      if (scopeCopyTimerRef.current !== null) window.clearTimeout(scopeCopyTimerRef.current);
      setScopeFallback(null);
      setCopiedScope(true);
      scopeCopyTimerRef.current = window.setTimeout(() => setCopiedScope(false), 2000);
    } else {
      setCopiedScope(false);
      setScopeFallback(activeMessageText);
    }
  };

  const handleCopyNote = async () => {
    if (!changeNoteParts) return;
    const ok = await writeClipboard(changeNoteParts.fullText);
    if (ok) {
      if (noteCopyTimerRef.current !== null) window.clearTimeout(noteCopyTimerRef.current);
      setNoteFallback(null);
      setCopiedNote(true);
      noteCopyTimerRef.current = window.setTimeout(() => setCopiedNote(false), 2000);
    } else {
      setCopiedNote(false);
      setNoteFallback(changeNoteParts.fullText);
    }
  };

  const checkTooLong = checkText.length > MAX_SCOPE_CHECK_CHARS;
  const leftOutSet = useMemo(
    () => new Set(lastScopeCheck?.leftOutIds ?? []),
    [lastScopeCheck?.leftOutIds]
  );

  return (
    <div className="space-y-6">
      {/* PART A: SCOPE LOCK */}
      {!latestVersion ? (
        <section aria-labelledby="scope-lock-heading" className="space-y-4">
          <div className="space-y-1.5">
            <h2
              id="scope-lock-heading"
              className="text-[18px] leading-[24px] font-medium tracking-[-0.01em] text-ink"
            >
              Scope
            </h2>
            <p className="text-[14px] leading-[21px] text-ink-2">
              A scope lock saves a dated copy of what you and your client agreed, so later requests can be compared against it.
            </p>
          </div>

          <div className="rounded-[18px] border border-line bg-surface-raised p-4 space-y-2">
            <p className="text-[14px] leading-[20px] font-medium text-ink">
              {snapshot.lockedItems.length}{' '}
              {snapshot.lockedItems.length === 1 ? 'point' : 'points'} confirmed,{' '}
              {snapshot.notAgreedTopics.length} not agreed yet
            </p>
            {(snapshot.openDecisionCount > 0 || snapshot.openConflictCount > 0) && (
              <p className="text-[13px] leading-[19px] text-ink-2">
                {snapshot.openConflictCount > 0
                  ? `${snapshot.openConflictCount} open ${snapshot.openConflictCount === 1 ? 'conflict' : 'conflicts'} and any unconfirmed topics will be listed under Not agreed yet.`
                  : 'Open decisions will be listed under Not agreed yet.'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Scope message format"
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

            <label className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer text-[13px] text-ink-2 hover:text-ink">
              <input
                type="checkbox"
                checked={includeWording}
                onChange={(e) => setIncludeWording(e.target.checked)}
                className="sr-only peer"
              />
              <span
                aria-hidden="true"
                className={`w-4 h-4 rounded-[5px] border inline-flex items-center justify-center transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${
                  includeWording
                    ? 'bg-primary-fill border-primary-fill text-primary-text'
                    : 'bg-surface-sunk border-line-strong text-transparent'
                }`}
              >
                <CheckSmallIcon size={12} />
              </span>
              <span>Include the client&apos;s wording</span>
            </label>
          </div>

          <pre className="rounded-[20px] border border-line bg-surface-raised p-4 text-[14px] leading-[22px] text-ink font-sans whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {livePreview.fullText}
          </pre>

          {scopeFallback && (
            <textarea
              readOnly
              value={scopeFallback}
              rows={5}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Manual copy fallback for scope message"
              className="w-full resize-none rounded-[12px] border border-line-strong bg-surface-sunk p-3 text-[13px] leading-[20px] text-ink"
            />
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={snapshot.lockedItems.length === 0}
              onClick={() =>
                onLockScope({
                  includeWording,
                  format,
                  includePending: false,
                })
              }
              className="min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity duration-150 cursor-pointer"
            >
              Lock scope
            </button>

            <button
              type="button"
              disabled={snapshot.lockedItems.length === 0}
              onClick={handleCopyScope}
              className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-2 hover:bg-surface-raised disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-150 cursor-pointer"
            >
              <CopyIcon size={15} />
              <span>Copy</span>
            </button>
            {copiedScope && (
              <span role="status" className="text-[13px] font-medium text-ink-2">
                Copied
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={
                snapshot.lockedItems.length === 0 ||
                !scopeWhatsAppUrl.startsWith('https://wa.me/')
                  ? undefined
                  : scopeWhatsAppUrl
              }
              target={snapshot.lockedItems.length === 0 ? undefined : '_blank'}
              rel={snapshot.lockedItems.length === 0 ? undefined : 'noopener noreferrer'}
              aria-disabled={snapshot.lockedItems.length === 0}
              onClick={(e) => {
                if (snapshot.lockedItems.length === 0) e.preventDefault();
              }}
              className={`min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium whitespace-nowrap inline-flex items-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                snapshot.lockedItems.length === 0
                  ? 'opacity-50 pointer-events-none'
                  : 'hover:bg-surface-raised cursor-pointer'
              }`}
            >
              Open in WhatsApp
            </a>

            <a
              href={
                snapshot.lockedItems.length === 0 || !scopeMailtoUrl.startsWith('mailto:')
                  ? undefined
                  : scopeMailtoUrl
              }
              rel={snapshot.lockedItems.length === 0 ? undefined : 'noopener noreferrer'}
              aria-disabled={snapshot.lockedItems.length === 0}
              onClick={(e) => {
                if (snapshot.lockedItems.length === 0) e.preventDefault();
              }}
              className={`min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium whitespace-nowrap inline-flex items-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                snapshot.lockedItems.length === 0
                  ? 'opacity-50 pointer-events-none'
                  : 'hover:bg-surface-raised cursor-pointer'
              }`}
            >
              Open in email app
            </a>
          </div>
        </section>
      ) : (
        <section aria-labelledby="scope-locked-heading" className="space-y-4">
          <div className="space-y-1">
            <h2
              id="scope-locked-heading"
              className="text-[18px] leading-[24px] font-medium tracking-[-0.01em] text-ink"
            >
              Scope v{latestVersion.version} locked, {formatScopeDateTime(latestVersion.lockedAt)}
            </h2>
            <p className="text-[13px] leading-[19px] text-ink-2">
              {latestVersion.items.length} agreed{' '}
              {latestVersion.items.length === 1 ? 'point' : 'points'}
              {latestVersion.notAgreed.length > 0
                ? `, ${latestVersion.notAgreed.length} not agreed yet`
                : ''}
            </p>
          </div>

          <div className="rounded-[18px] border border-line bg-surface-raised p-4 space-y-3">
            <h3 className="text-[13px] leading-[18px] font-medium text-ink-2">In scope</h3>
            <ul className="space-y-2.5">
              {latestVersion.items.map((item) => {
                const primaryText = resolveScopeDisplayLabel(item);
                const usedQuoteAsPrimary =
                  item.quote !== null && primaryText.trim() === item.quote.trim();
                const detailQuote = !usedQuoteAsPrimary ? getScopeItemDetailQuote(item) : null;
                return (
                  <li
                    key={item.id}
                    className="flex items-start gap-2.5 text-[14px] leading-[20px] text-ink"
                  >
                    <CheckSmallIcon size={15} className="mt-0.5 text-ink shrink-0" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-1.5">
                        <span className="font-medium break-words [overflow-wrap:anywhere]">
                          {primaryText}
                        </span>
                        <span className="text-ink-3 text-[13px]">
                          ({DISPLAY_TOPIC_NAMES[item.topic]})
                        </span>
                      </div>
                      {detailQuote && (
                        <p className="mt-0.5 text-[13px] leading-[19px] text-ink-2 break-words [overflow-wrap:anywhere]">
                          &ldquo;{detailQuote}&rdquo;
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {latestVersion.notAgreed.length > 0 && (
              <div className="pt-2.5 border-t border-line">
                <p className="text-[13px] leading-[19px] text-ink-2">
                  <span className="font-medium text-ink">Not agreed yet:</span>{' '}
                  {latestVersion.notAgreed.map((t) => DISPLAY_TOPIC_NAMES[t]).join(', ')}
                </p>
              </div>
            )}
          </div>

          {scope.pending.length > 0 && (
            <div className="rounded-[18px] border border-dashed border-line-strong bg-surface-raised p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-medium text-ink">
                  Pending for v{nextVersionNum} ({scope.pending.length})
                </h3>
              </div>
              <ul className="space-y-2">
                {scope.pending.map((item) => {
                  const detailQuote = getScopeItemDetailQuote(item);
                  return (
                    <li
                      key={item.label}
                      className="flex items-start justify-between gap-2 text-[13px] leading-[19px] text-ink-2"
                    >
                      <div className="min-w-0">
                        <div>
                          <span className="font-medium text-ink">{item.label}</span>
                          {' '}({DISPLAY_TOPIC_NAMES[item.topic]})
                        </div>
                        {detailQuote && (
                          <p className="mt-0.5 text-[12px] leading-[17px] text-ink-3 break-words [overflow-wrap:anywhere]">
                            &ldquo;{detailQuote}&rdquo;
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemovePendingItem(item.label)}
                        className="text-[12px] underline underline-offset-4 text-ink-2 hover:text-ink shrink-0 cursor-pointer"
                      >
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Self-reported client confirmation */}
          <div className="rounded-[16px] border border-line bg-surface-sunk px-4 py-3 space-y-1">
            <label className="inline-flex items-center gap-2.5 min-h-[36px] cursor-pointer text-[14px] text-ink">
              <input
                type="checkbox"
                checked={latestVersion.clientConfirmedAt !== null}
                onChange={(e) =>
                  onToggleClientConfirmed(latestVersion.version, e.target.checked)
                }
                className="sr-only peer"
              />
              <span
                aria-hidden="true"
                className={`w-5 h-5 rounded-[6px] border inline-flex items-center justify-center transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${
                  latestVersion.clientConfirmedAt !== null
                    ? 'bg-primary-fill border-primary-fill text-primary-text'
                    : 'bg-surface-raised border-line-strong text-transparent'
                }`}
              >
                <CheckSmallIcon size={13} />
              </span>
              <span className="font-medium">Client replied YES</span>
            </label>
            <p className="text-[12px] leading-[18px] text-ink-3 pl-7">
              {latestVersion.clientConfirmedAt !== null
                ? `Self-reported confirmation recorded ${formatScopeDateOnly(latestVersion.clientConfirmedAt)}.`
                : 'Self-reported record that the client agreed to this message.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {hasChanges && canLockMore && (
              <button
                type="button"
                disabled={snapshot.lockedItems.length === 0 && scope.pending.length === 0}
                onClick={() =>
                  onLockScope({
                    includeWording,
                    format,
                    includePending: true,
                  })
                }
                className="min-h-[42px] px-4 rounded-full bg-primary-fill text-primary-text text-[13px] font-medium whitespace-nowrap hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                Lock again as v{nextVersionNum}
              </button>
            )}

            {!canLockMore && (
              <span className="text-[13px] text-ink-3">
                Maximum of {MAX_SCOPE_VERSIONS} versions reached.
              </span>
            )}

            <button
              type="button"
              onClick={handleCopyScope}
              className="min-h-[40px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium whitespace-nowrap inline-flex items-center gap-2 hover:bg-surface-raised cursor-pointer"
            >
              <CopyIcon size={14} />
              <span>Copy</span>
            </button>

            <a
              href={scopeWhatsAppUrl.startsWith('https://wa.me/') ? scopeWhatsAppUrl : undefined}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium whitespace-nowrap inline-flex items-center hover:bg-surface-raised cursor-pointer"
            >
              Open in WhatsApp
            </a>

            <a
              href={scopeMailtoUrl.startsWith('mailto:') ? scopeMailtoUrl : undefined}
              rel="noopener noreferrer"
              className="min-h-[40px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium whitespace-nowrap inline-flex items-center hover:bg-surface-raised cursor-pointer"
            >
              Open in email app
            </a>

            {copiedScope && (
              <span role="status" className="text-[13px] font-medium text-ink-2">
                Copied
              </span>
            )}
          </div>

          <details className="rounded-[16px] border border-line bg-surface-raised px-4 py-3">
            <summary className="text-[13px] font-medium text-ink-2 cursor-pointer select-none">
              View locked Scope v{latestVersion.version} message
            </summary>
            <pre className="mt-3 pt-3 border-t border-line text-[13px] leading-[20px] text-ink font-sans whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
              {latestVersion.message}
            </pre>
          </details>

          {scopeFallback && (
            <textarea
              readOnly
              value={scopeFallback}
              rows={5}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Manual copy fallback for locked scope message"
              className="w-full resize-none rounded-[12px] border border-line-strong bg-surface-sunk p-3 text-[13px] leading-[20px] text-ink"
            />
          )}

          {earlierVersions.length > 0 && (
            <details className="rounded-[16px] border border-line bg-surface-sunk px-4 py-3">
              <summary className="text-[13px] font-medium text-ink-2 cursor-pointer select-none">
                Earlier versions ({earlierVersions.length})
              </summary>
              <div className="mt-3 space-y-4">
                {earlierVersions.map((ver) => (
                  <div key={ver.version} className="pt-3 border-t border-line space-y-2 first:border-t-0 first:pt-0">
                    <p className="text-[13px] font-medium text-ink">
                      Scope v{ver.version} locked, {formatScopeDateTime(ver.lockedAt)}
                      {ver.clientConfirmedAt
                        ? ` (self-reported YES ${formatScopeDateOnly(ver.clientConfirmedAt)})`
                        : ''}
                    </p>
                    <pre className="text-[13px] leading-[19px] text-ink-2 font-sans whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                      {ver.message}
                    </pre>
                  </div>
                ))}
              </div>
            </details>
          )}
        </section>
      )}

      {/* PART B: CHANGE CHECK */}
      <section
        aria-labelledby="change-check-heading"
        className="pt-5 border-t border-line space-y-4"
      >
        <div className="space-y-1">
          <h3
            id="change-check-heading"
            className="text-[15px] leading-[22px] font-medium text-ink"
          >
            Change check
          </h3>
          {!latestVersion && (
            <p className="text-[14px] leading-[21px] text-ink-2">
              Lock the scope first. Then you can check any new request against it.
            </p>
          )}
        </div>

        {latestVersion && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="scope-check-input"
                  className="text-[13px] font-medium text-ink-2"
                >
                  New message from the client
                </label>
                <span
                  className={`text-[12px] ${
                    checkTooLong ? 'font-medium text-ink' : 'text-ink-3'
                  }`}
                >
                  {checkText.length.toLocaleString('en-US')} /{' '}
                  {MAX_SCOPE_CHECK_CHARS.toLocaleString('en-US')}
                </span>
              </div>
              <textarea
                id="scope-check-input"
                value={checkText}
                onChange={(e) => updateCheckText(e.target.value)}
                rows={4}
                placeholder="Paste a new WhatsApp message, email, or file text from the client..."
                className="w-full resize-none rounded-[16px] border border-line-strong bg-surface-raised p-3.5 text-[14px] leading-[21px] text-ink placeholder:text-ink-3 focus:outline-2 focus:outline-offset-0 focus:outline-ink"
              />
            </div>

            {checkError && (
              <div
                role="alert"
                className="rounded-[14px] border border-line-strong bg-surface-sunk px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <p className="text-[13px] leading-[19px] text-ink">{checkError.message}</p>
                {checkError.canRetry && (
                  <button
                    type="button"
                    onClick={() => onCheckScope(checkText)}
                    className="min-h-[44px] px-4 rounded-full border border-line-strong bg-surface-raised text-[13px] font-medium text-ink cursor-pointer hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={checkLoading || checkTooLong}
                onClick={() => onCheckScope(checkText)}
                className="min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity duration-150 cursor-pointer"
              >
                {checkLoading ? 'Checking against scope...' : 'Check against scope'}
              </button>

              <button
                ref={uploadButtonRef}
                type="button"
                onMouseEnter={() => void loadUploadModal()}
                onFocus={() => void loadUploadModal()}
                onClick={() => {
                  setUploadMounted(true);
                  setUploadOpen(true);
                }}
                className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-2 hover:bg-surface-raised cursor-pointer transition-colors duration-150"
              >
                <UploadIcon size={15} />
                <span>Upload file</span>
              </button>
            </div>

            {lastScopeCheck && (
              <div className="space-y-4 pt-2 animate-row-enter">
                {lastScopeCheck.partial && lastScopeCheck.partialReason && (
                  <div
                    role="status"
                    className="rounded-[14px] border border-line bg-surface-sunk px-3.5 py-2.5 text-[13px] leading-[19px] text-ink-2"
                  >
                    {lastScopeCheck.partialReason}
                  </div>
                )}

                {lastScopeCheck.items.length === 0 ? (
                  <p className="rounded-[16px] border border-dashed border-line-strong bg-surface-raised p-4 text-[14px] leading-[21px] text-ink-2">
                    No new or changed asks were found in this message. Paste a different client message if you expected changes.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {VERDICT_GROUPS.map((group) => {
                      const groupRows = lastScopeCheck.items.filter(
                        (row) => row.verdict === group.verdict
                      );
                      if (groupRows.length === 0) return null;

                      return (
                        <div key={group.verdict} className="space-y-2">
                          <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-line">
                            <h4 className="text-[13px] font-medium text-ink">
                              {group.title}
                            </h4>
                            <span className="text-[13px] text-ink-3">{groupRows.length}</span>
                          </div>

                          <ul className="space-y-2.5">
                            {groupRows.map((row) => {
                              const isLeftOut = leftOutSet.has(row.id);
                              const isPending = pendingLabels.has(row.ask.toLowerCase());
                              return (
                                <li
                                  key={row.id}
                                  className={`rounded-[16px] border p-3.5 space-y-2.5 transition-opacity duration-150 ${
                                    isLeftOut
                                      ? 'border-line bg-surface-sunk opacity-60'
                                      : 'border-line-strong bg-surface-raised'
                                  }`}
                                >
                                  <div className="flex items-start gap-2.5">
                                    <ScopeVerdictIcon verdict={row.verdict} />
                                    <div className="min-w-0 flex-1 space-y-1.5">
                                      <p
                                        className={`text-[14px] leading-[20px] font-medium text-ink ${group.markClass}`}
                                      >
                                        {row.ask}
                                      </p>

                                      {row.verdict === 'changes' && row.lockedQuote ? (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                                          <div className="rounded-[10px] border border-line bg-surface-sunk px-3 py-2">
                                            <p className="text-[11px] font-medium text-ink-3 mb-0.5">
                                              Agreed in v{lastScopeCheck.version}
                                            </p>
                                            <p className="text-[13px] leading-[18px] text-ink-2">
                                              &ldquo;{row.lockedQuote}&rdquo;
                                            </p>
                                          </div>
                                          <div className="rounded-[10px] border border-line-strong bg-surface px-3 py-2">
                                            <p className="text-[11px] font-medium text-ink-3 mb-0.5">
                                              New wording
                                            </p>
                                            <p className="text-[13px] leading-[18px] text-ink">
                                              &ldquo;{row.quote}&rdquo;
                                            </p>
                                          </div>
                                        </div>
                                      ) : (
                                        <blockquote className="pl-2.5 border-l-2 border-line-strong text-[13px] leading-[19px] text-ink-2">
                                          &ldquo;{row.quote}&rdquo;
                                        </blockquote>
                                      )}

                                      <p className="text-[13px] leading-[18px] text-ink-2">
                                        {row.reason}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 pl-6">
                                    {row.verdict !== 'inside' && !isLeftOut && (
                                      isPending ? (
                                        <span className="inline-flex items-center gap-2 text-[12px] font-medium text-ink-2">
                                          <span className="px-2.5 py-0.5 rounded-full border border-line-strong bg-surface-sunk">
                                            Pending for v{nextVersionNum}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => onRemovePendingItem(row.ask)}
                                            className="underline underline-offset-4 hover:text-ink cursor-pointer"
                                          >
                                            Undo
                                          </button>
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onAddPendingItem(row, lastScopeCheck.newText)
                                          }
                                          className="min-h-[34px] px-3 rounded-full border border-line-strong bg-transparent text-[12px] font-medium text-ink hover:bg-surface-sunk cursor-pointer"
                                        >
                                          Add to scope
                                        </button>
                                      )
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => onToggleLeftOut(row.id)}
                                      className="min-h-[34px] px-3 rounded-full text-[12px] font-medium text-ink-2 hover:text-ink hover:bg-surface-sunk cursor-pointer"
                                    >
                                      {isLeftOut ? 'Put back' : 'Leave out'}
                                    </button>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })}

                    {/* Footer change note & actions */}
                    {changeNoteParts && (
                      <div className="pt-4 border-t border-line space-y-3">
                        <pre className="rounded-[18px] border border-line bg-surface-raised p-4 text-[13px] leading-[20px] text-ink font-sans whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                          {changeNoteParts.fullText}
                        </pre>

                        {noteFallback && (
                          <textarea
                            readOnly
                            value={noteFallback}
                            rows={5}
                            onFocus={(e) => e.currentTarget.select()}
                            aria-label="Manual copy fallback for change note"
                            className="w-full resize-none rounded-[12px] border border-line-strong bg-surface-sunk p-3 text-[13px] leading-[20px] text-ink"
                          />
                        )}

                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={handleCopyNote}
                            className="min-h-[42px] px-4 rounded-full bg-primary-fill text-primary-text text-[13px] font-medium whitespace-nowrap inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
                          >
                            <CopyIcon size={14} />
                            <span>Copy change note</span>
                          </button>

                          <a
                            href={
                              noteWhatsAppUrl.startsWith('https://wa.me/')
                                ? noteWhatsAppUrl
                                : undefined
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[42px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium whitespace-nowrap inline-flex items-center hover:bg-surface-raised cursor-pointer"
                          >
                            Open in WhatsApp
                          </a>

                          <a
                            href={
                              noteMailtoUrl.startsWith('mailto:') ? noteMailtoUrl : undefined
                            }
                            rel="noopener noreferrer"
                            className="min-h-[42px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium whitespace-nowrap inline-flex items-center hover:bg-surface-raised cursor-pointer"
                          >
                            Open in email app
                          </a>

                          {copiedNote && (
                            <span role="status" className="text-[13px] font-medium text-ink-2">
                              Copied
                            </span>
                          )}
                        </div>

                        {scope.pending.length > 0 && canLockMore && (
                          <div>
                            <button
                              type="button"
                              onClick={() =>
                                onLockScope({
                                  includeWording,
                                  format,
                                  includePending: true,
                                })
                              }
                              className="min-h-[44px] px-5 rounded-full border border-ink bg-surface-raised text-ink text-[14px] font-medium whitespace-nowrap hover:bg-surface-sunk cursor-pointer"
                            >
                              Lock as v{nextVersionNum} with pending items
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {uploadMounted && (
        <Suspense fallback={null}>
          <UploadModal
            open={uploadOpen}
            hasExistingText={checkText.trim().length > 0}
            incomingBatch={null}
            openerRef={uploadButtonRef}
            onClose={() => setUploadOpen(false)}
            onUseText={(extracted) => {
              updateCheckText(extracted.slice(0, MAX_SCOPE_CHECK_CHARS));
            }}
          />
        </Suspense>
      )}
    </div>
  );
});

export default ScopePanel;

