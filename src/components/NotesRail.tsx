import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DecisionTopic,
  EvidenceLabel,
  FollowupProposal,
  ItemStatus,
  LastScopeCheckState,
  PendingFollowupState,
  ReviewConflict,
  ReviewItem,
  ReviewScope,
  ReviewSource,
  ScopeCheckItem,
} from '../types/review.ts';
import { EVIDENCE_LABELS } from '../types/review.ts';
import {
  getEffectiveEvidenceLabel,
  getSourceDisplayName,
  isRejectedItem,
  shouldStyleEvidenceAsQuote,
  summarizeEvidenceLabels,
} from '../lib/evidenceVerify.ts';
import { findSourceLineForQuote } from '../lib/ocrValidation.ts';
import { findSegmentForQuote, formatTimestamp } from '../lib/meetingValidation.ts';
import type { OcrPage, OcrSourceLocation } from '../types/ocr.ts';
import type { MeetingSegment, MeetingSourceLocation } from '../types/meeting.ts';
import type { BriefFieldKey, BriefOverrides, ChecklistItem } from '../lib/briefBuilder.ts';
import {
  isQuestionResolved,
  type AskQuestionState,
  type MessageFormat,
} from '../lib/askBuilder.ts';
import { getJumpLabel } from '../lib/followup.ts';
import { getItemScopeBadge, getLatestScopeVersion } from '../lib/scopeBuilder.ts';
import {
  filterNoteItems,
  getFilterChipLabel,
  type NotesFilter,
  type RailTab,
} from '../lib/notesFilter.ts';
import {
  DISPLAY_TOPIC_NAMES,
  WHY_IT_MATTERS,
  humanizeNoteLabel,
  isBlockerTopic,
} from '../lib/topics.ts';
import { BriefPanel } from './BriefPanel.tsx';
import { AskPanel } from './AskPanel.tsx';
import { EvidenceBadge } from './EvidenceBadge.tsx';
import { MoreIcon, ProofMarkIcon } from './ProofMarks.tsx';
import { NoteMenuPortal } from './NoteMenuPortal.tsx';

export type { NotesFilter, RailTab };
export { filterNoteItems };

const SuggestedChangesCard = lazy(() => import('./SuggestedChangesCard.tsx'));
const ItemHistoryPopover = lazy(() => import('./ItemHistoryPopover.tsx'));
const ConflictCard = lazy(() => import('./ConflictCard.tsx'));
const ScopePanel = lazy(() => import('./ScopePanel.tsx'));

interface NotesRailProps {
  requestText: string;
  sources?: ReviewSource[];
  items: ReviewItem[];
  conflicts?: ReviewConflict[];
  activeConflictId?: string | null;
  onFocusConflict?: (conflictId: string | null) => void;
  onResolveConflict?: (conflictId: string) => void;
  onDismissConflict?: (conflictId: string) => void;
  closeConflictSuggestion?: { conflictId: string; label: string } | null;
  onDismissCloseConflictSuggestion?: () => void;
  emptyConflictsNotice?: boolean;
  railTab: RailTab;
  onRailTabChange: (tab: RailTab) => void;
  filter: NotesFilter;
  onSelectFilter?: (filter: NotesFilter) => void;
  onClearFilter: () => void;
  activeItemId: string | null;
  hoveredItemId: string | null;
  onSelectNote: (itemId: string) => void;
  onFocusItem: (itemId: string | null) => void;
  onJumpToRequest: (itemId: string) => void;
  onChangeStatus: (itemId: string, nextStatus: ItemStatus) => void;
  onUpdateLabel: (itemId: string, nextLabel: string) => void;
  onVerifyItem?: (itemId: string, action: 'confirm' | 'reject' | 'restore') => void;
  onRemoveItem: (itemId: string) => void;
  removedItemLabel: string | null;
  onUndoRemove: () => void;
  pendingFollowup?: PendingFollowupState | null;
  onApproveProposal?: (proposal: FollowupProposal) => void;
  onSkipProposal?: (proposalId: string) => void;
  onApproveAllProposals?: () => void;
  onDismissPendingFollowup?: () => void;
  onJumpToProposalQuote?: (sourceId: string, start: number, end: number) => void;
  approvalUndoLabel?: string | null;
  onUndoApproval?: () => void;
  briefTitle: string;
  onBriefTitleChange: (title: string) => void;
  briefOverrides: BriefOverrides;
  onEditBriefField: (key: BriefFieldKey, value: string) => void;
  onResetBriefField: (key: BriefFieldKey) => void;
  checklist: ChecklistItem[];
  onToggleChecklist: (id: string) => void;
  onUpdateChecklistText: (id: string, text: string) => void;
  onAddChecklistItem: (text: string) => void;
  onRemoveChecklistItem: (id: string) => void;
  askQuestions: AskQuestionState[];
  onToggleAskQuestion: (id: string) => void;
  onUpdateAskQuestionText: (id: string, text: string) => void;
  scope?: ReviewScope;
  lastScopeCheck?: LastScopeCheckState | null;
  scopeCheckInitialText?: string;
  scopeCheckResetToken?: number;
  onScopeCheckDraftChange?: (value: string) => void;
  scopeCheckLoading?: boolean;
  scopeCheckError?: { message: string; canRetry?: boolean } | null;
  onClearScopeCheckError?: () => void;
  onLockScope?: (options: {
    includeWording: boolean;
    format: MessageFormat;
    includePending: boolean;
  }) => void;
  onToggleClientConfirmed?: (version: number, confirmed: boolean) => void;
  onCheckScope?: (checkText: string) => void;
  onAddPendingScopeItem?: (item: ScopeCheckItem, sourceText: string) => void;
  onRemovePendingScopeItem?: (label: string) => void;
  onToggleLeftOutScopeCheck?: (itemId: string) => void;
  draftSaved: boolean;
  ocrSource?: { fileName: string; pages: OcrPage[] } | null;
  onViewOcrSource?: (location: OcrSourceLocation) => void;
  meetingSource?: { fileName: string; segments: MeetingSegment[] } | null;
  onViewMeetingSource?: (location: MeetingSourceLocation) => void;
}

interface NoteRowProps {
  item: ReviewItem;
  sources?: ReviewSource[];
  ocrSource?: { fileName: string; pages: OcrPage[] } | null;
  onViewOcrSource?: (location: OcrSourceLocation) => void;
  meetingSource?: { fileName: string; segments: MeetingSegment[] } | null;
  onViewMeetingSource?: (location: MeetingSourceLocation) => void;
  isSelected: boolean;
  isHovered: boolean;
  isEditing: boolean;
  isMenuOpen: boolean;
  scopeBadge: ReturnType<typeof getItemScopeBadge>;
  latestScopeVersionNumber: number | null;
  onFocusItem: (itemId: string | null) => void;
  onSelectNote: (itemId: string) => void;
  onToggleMenu: (itemId: string) => void;
  onJumpToRequest: (itemId: string) => void;
  onJumpToEvidence?: (sourceId: string, start: number, end: number) => void;
  onStartEdit: (item: ReviewItem) => void;
  onVerifyItem?: (itemId: string, action: 'confirm' | 'reject' | 'restore') => void;
  onCommitEdit: (itemId: string, nextLabel: string) => void;
  onCancelEdit: () => void;
  registerMenuTrigger: (itemId: string, el: HTMLButtonElement | null) => void;
}

const NoteRow = memo(function NoteRow({
  item,
  sources,
  ocrSource,
  onViewOcrSource,
  meetingSource,
  onViewMeetingSource,
  isSelected,
  isHovered,
  isEditing,
  isMenuOpen,
  scopeBadge,
  latestScopeVersionNumber,
  onFocusItem,
  onSelectNote,
  onToggleMenu,
  onJumpToRequest,
  onJumpToEvidence,
  onStartEdit,
  onVerifyItem,
  onCommitEdit,
  onCancelEdit,
  registerMenuTrigger,
}: NoteRowProps) {
  const label = humanizeNoteLabel(item);
  const [editingDraft, setEditingDraft] = useState(label);
  const editInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isEditing) {
      setEditingDraft(item.statement ?? label);
      requestAnimationFrame(() => editInputRef.current?.focus());
    }
  }, [isEditing, item.statement, label]);

  const evidenceLabel = getEffectiveEvidenceLabel(item);
  const allowQuoteStyling = shouldStyleEvidenceAsQuote(item);
  const isAssumption = evidenceLabel === 'assumption' || item.evidenceType === 'assumption';
  const isRejected = isRejectedItem(item);
  const evidenceSpans = item.evidence ?? [];
  const hasFoundSpan = evidenceSpans.some(
    (s) => s.found === true && typeof s.start === 'number' && typeof s.end === 'number'
  );
  const hasAnchor =
    !isRejected &&
    allowQuoteStyling &&
    item.status !== 'missing' &&
    item.quote !== null &&
    item.start !== null &&
    item.end !== null;
  const isUserEdited = Boolean(item.editedByUser || item.edited || item.origin === 'user');

  return (
    <li
      onMouseEnter={() => onFocusItem(item.id)}
      onMouseLeave={() => onFocusItem(null)}
      onClick={() => onSelectNote(item.id)}
      className={`group rounded-[18px] p-4 transition-colors duration-150 animate-row-enter cursor-pointer ${
        item.status === 'missing'
          ? 'border border-dashed bg-surface-raised'
          : 'border bg-surface-raised'
      } ${
        isSelected
          ? 'border-ink ring-1 ring-ink'
          : isHovered
            ? 'border-ink'
            : item.status === 'missing'
              ? 'border-line-strong hover:border-ink-3'
              : 'border-line hover:border-line-strong'
      }`}
    >
      <div className="flex items-start gap-3">
        <ProofMarkIcon
          status={item.status}
          size={16}
          className={`mt-0.5 ${
            item.status === 'missing' ? 'text-ink-3' : 'text-ink'
          }`}
        />

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-start justify-between gap-2">
            {isEditing ? (
              <form
                className="flex-1 flex flex-col gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  onCommitEdit(item.id, editingDraft);
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <label htmlFor={`edit-note-${item.id}`} className="sr-only">
                  Edit note label
                </label>
                <input
                  ref={editInputRef}
                  id={`edit-note-${item.id}`}
                  type="text"
                  value={editingDraft}
                  onChange={(e) => setEditingDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      onCancelEdit();
                    }
                  }}
                  className="w-full min-h-[40px] rounded-[10px] border border-line-strong bg-surface-sunk px-3 text-[14px] text-ink"
                />
                <p className="text-[11px] leading-[16px] text-ink-3">
                  Updates this note&apos;s wording only. Use status actions to move it between Confirmed and Unclear.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="min-h-[36px] px-3.5 rounded-full bg-primary-fill text-primary-text text-[13px] font-medium cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={onCancelEdit}
                    className="min-h-[36px] px-3 rounded-full border border-line-strong bg-transparent text-ink-2 text-[13px] cursor-pointer hover:text-ink"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-[15px] leading-[21px] font-medium text-ink min-w-0">
                {label}
              </p>
            )}

            {!isEditing && (
              <button
                ref={(el) => registerMenuTrigger(item.id, el)}
                type="button"
                aria-label={`Actions for ${label}`}
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMenu(item.id);
                }}
                className="row-menu-trigger w-9 h-9 -mt-1.5 -mr-1.5 rounded-full text-ink-3 hover:text-ink hover:bg-surface-sunk inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors duration-150"
              >
                <MoreIcon size={18} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <EvidenceBadge label={evidenceLabel} compact />
            {item.verifiedByUser && (
              <span className="text-[12px] leading-[16px] font-medium text-confirmed">
                Verified by user
              </span>
            )}
            {item.editedByUser && (
              <span className="text-[12px] leading-[16px] font-medium text-ink-2">
                Edited by user
              </span>
            )}
            {isRejected && (
              <span className="text-[12px] leading-[16px] font-medium text-conflict">
                Excluded from brief &amp; exports
              </span>
            )}
          </div>

          {isAssumption && (
            <p className="text-[12px] leading-[17px] font-medium text-missing">
              Not stated by client
            </p>
          )}

          {evidenceSpans.length > 0 ? (
            <div className="space-y-2">
              {evidenceSpans.map((span, idx) => {
                const spanSourceName = getSourceDisplayName(span.sourceId, sources);
                const canJumpSpan =
                  span.found === true &&
                  typeof span.start === 'number' &&
                  typeof span.end === 'number';
                const quoteThisSpan = allowQuoteStyling && span.found === true;
                const ocrHit =
                  ocrSource && span.found === true
                    ? findSourceLineForQuote(ocrSource.pages, span.exactText)
                    : null;
                const ocrLocation: OcrSourceLocation | null =
                  ocrSource && ocrHit
                    ? { fileName: ocrSource.fileName, ...ocrHit }
                    : null;
                const meetingHit =
                  meetingSource && span.found === true
                    ? findSegmentForQuote(meetingSource.segments, span.exactText)
                    : null;
                const meetingLocation: MeetingSourceLocation | null =
                  meetingSource && meetingHit
                    ? {
                        fileName: meetingSource.fileName,
                        segmentId: meetingHit.id,
                        speaker: meetingHit.speaker,
                        start: meetingHit.start,
                        end: meetingHit.end,
                        text: meetingHit.text,
                      }
                    : null;
                return (
                  <div
                    key={`${item.id}-ev-${span.sourceId}-${idx}`}
                    className={
                      quoteThisSpan
                        ? 'pl-3 border-l border-line-strong space-y-1'
                        : 'rounded-[10px] border border-line bg-surface-sunk px-3 py-2 space-y-1'
                    }
                  >
                    <p className="text-[13px] leading-[19px] text-ink-2">
                      {quoteThisSpan ? (
                        <>&ldquo;{span.exactText}&rdquo;</>
                      ) : (
                        <span>{span.exactText}</span>
                      )}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-[16px] text-ink-3">
                      <span className="tabular-nums">
                        Source: {meetingLocation
                          ? `${meetingLocation.speaker} · ${formatTimestamp(meetingLocation.start)}`
                          : ocrLocation
                            ? `${ocrLocation.fileName} · Page ${ocrLocation.page}, Line ${ocrLocation.lineNumber}`
                            : spanSourceName}
                      </span>
                      {span.found === false && (
                        <span className="text-conflict font-medium">
                          Not found in source
                        </span>
                      )}
                      {meetingLocation && onViewMeetingSource && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onViewMeetingSource(meetingLocation);
                          }}
                          className="text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer tabular-nums"
                        >
                          Play {formatTimestamp(meetingLocation.start)}
                        </button>
                      )}
                      {canJumpSpan && !meetingLocation && (onJumpToEvidence || (ocrLocation && onViewOcrSource)) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onJumpToEvidence) {
                              onJumpToEvidence(span.sourceId, span.start!, span.end!);
                            }
                            if (ocrLocation && onViewOcrSource) {
                              onViewOcrSource(ocrLocation);
                            }
                          }}
                          className="text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
                        >
                          View in source
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            item.quote &&
            item.status !== 'missing' && (
              <div
                className={
                  allowQuoteStyling
                    ? 'pl-3 border-l border-line-strong space-y-1'
                    : 'rounded-[10px] border border-line bg-surface-sunk px-3 py-2 space-y-1'
                }
              >
                <p className="text-[14px] leading-[21px] text-ink-2">
                  {allowQuoteStyling ? (
                    <>&ldquo;{item.quote}&rdquo;</>
                  ) : (
                    <span>{item.quote}</span>
                  )}
                </p>
                <p className="text-[12px] leading-[16px] text-ink-3">
                  Source: {getSourceDisplayName(item.sourceId, sources)}
                </p>
              </div>
            )
          )}

          {item.evidenceReason && (
            <p className="text-[13px] leading-[19px] text-ink-2">
              {item.evidenceReason}
            </p>
          )}

          {!item.evidenceReason && item.status !== 'confirmed' && (
            <p className="text-[13px] leading-[19px] text-ink-2">
              {WHY_IT_MATTERS[item.topic]}
            </p>
          )}

          {(hasAnchor ||
            (!hasFoundSpan && false) ||
            scopeBadge !== null ||
            Boolean(item.resolvedByUser) ||
            (isUserEdited && !item.editedByUser) ||
            Boolean(onVerifyItem)) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
              {hasAnchor && !hasFoundSpan && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onJumpToRequest(item.id);
                  }}
                  className="text-[13px] leading-[18px] text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
                >
                  {getJumpLabel(item.sourceId, sources) || 'View in source'}
                </button>
              )}

              {onVerifyItem && !isEditing && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {isRejected ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onVerifyItem(item.id, 'restore');
                      }}
                      className="min-h-[30px] px-2.5 rounded-full border border-line-strong bg-surface-raised text-[12px] font-medium text-ink hover:bg-surface-sunk cursor-pointer transition-colors duration-150"
                    >
                      Restore
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onVerifyItem(item.id, 'confirm');
                        }}
                        aria-pressed={Boolean(item.verifiedByUser)}
                        className={`min-h-[30px] px-2.5 rounded-full border text-[12px] font-medium cursor-pointer transition-colors duration-150 ${
                          item.verifiedByUser
                            ? 'border-confirmed-border bg-confirmed-bg text-confirmed'
                            : 'border-line-strong bg-transparent text-ink-2 hover:text-ink hover:bg-surface-sunk'
                        }`}
                      >
                        {item.verifiedByUser ? 'Confirmed' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartEdit(item);
                        }}
                        className="min-h-[30px] px-2.5 rounded-full border border-line-strong bg-transparent text-[12px] font-medium text-ink-2 hover:text-ink hover:bg-surface-sunk cursor-pointer transition-colors duration-150"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onVerifyItem(item.id, 'reject');
                        }}
                        className="min-h-[30px] px-2.5 rounded-full border border-line-strong bg-transparent text-[12px] font-medium text-ink-2 hover:text-conflict hover:border-conflict-border hover:bg-conflict-bg cursor-pointer transition-colors duration-150"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              )}

              {scopeBadge === 'in-scope' && latestScopeVersionNumber !== null && (
                <span className="text-[12px] leading-[18px] font-medium text-confirmed tabular-nums">
                  In scope v{latestScopeVersionNumber}
                </span>
              )}
              {scopeBadge === 'changed' && (
                <span className="text-[12px] leading-[18px] font-medium text-unclear">
                  Changed since lock
                </span>
              )}
              {item.resolvedByUser && (
                <span className="text-[12px] leading-[18px] text-ink-3">
                  Resolved by you
                </span>
              )}
              {isUserEdited && !item.editedByUser && (
                <span className="text-[12px] leading-[18px] text-ink-3">
                  Edited by you
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
});

export const NotesRail = memo(function NotesRail({
  requestText,
  sources,
  items,
  conflicts = [],
  activeConflictId = null,
  onFocusConflict,
  onResolveConflict,
  onDismissConflict,
  closeConflictSuggestion = null,
  onDismissCloseConflictSuggestion,
  emptyConflictsNotice = false,
  railTab,
  onRailTabChange,
  filter,
  onSelectFilter,
  onClearFilter,
  activeItemId,
  hoveredItemId,
  onSelectNote,
  onFocusItem,
  onJumpToRequest,
  onChangeStatus,
  onUpdateLabel,
  onVerifyItem,
  onRemoveItem,
  removedItemLabel,
  onUndoRemove,
  pendingFollowup = null,
  onApproveProposal,
  onSkipProposal,
  onApproveAllProposals,
  onDismissPendingFollowup,
  onJumpToProposalQuote,
  approvalUndoLabel = null,
  onUndoApproval,
  briefTitle,
  onBriefTitleChange,
  briefOverrides,
  onEditBriefField,
  onResetBriefField,
  checklist,
  onToggleChecklist,
  onUpdateChecklistText,
  onAddChecklistItem,
  onRemoveChecklistItem,
  askQuestions,
  onToggleAskQuestion,
  onUpdateAskQuestionText,
  scope,
  lastScopeCheck = null,
  scopeCheckInitialText = '',
  scopeCheckResetToken = 0,
  onScopeCheckDraftChange,
  scopeCheckLoading = false,
  scopeCheckError = null,
  onClearScopeCheckError,
  onLockScope,
  onToggleClientConfirmed,
  onCheckScope,
  onAddPendingScopeItem,
  onRemovePendingScopeItem,
  onToggleLeftOutScopeCheck,
  draftSaved,
  ocrSource,
  onViewOcrSource,
  meetingSource,
  onViewMeetingSource,
}: NotesRailProps) {
  const [menuItemId, setMenuItemId] = useState<string | null>(null);
  const [historyItemId, setHistoryItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const menuTriggersRef = useRef<Map<string, HTMLButtonElement | null>>(new Map());

  const registerMenuTrigger = useCallback((itemId: string, el: HTMLButtonElement | null) => {
    if (el) {
      menuTriggersRef.current.set(itemId, el);
    } else {
      menuTriggersRef.current.delete(itemId);
    }
  }, []);

  const filteredItems = useMemo(() => filterNoteItems(items, filter), [items, filter]);
  const evidenceCounts = useMemo(() => summarizeEvidenceLabels(items), [items]);

  const groups = useMemo(() => {
    const settleFirst: ReviewItem[] = [];
    const alsoOpen: ReviewItem[] = [];
    const clear: ReviewItem[] = [];

    for (const item of filteredItems) {
      if (item.status === 'confirmed') {
        clear.push(item);
      } else if (isBlockerTopic(item.topic)) {
        settleFirst.push(item);
      } else {
        alsoOpen.push(item);
      }
    }

    const byStatusThenPos = (a: ReviewItem, b: ReviewItem) => {
      if (a.status !== b.status) {
        return a.status === 'unclear' ? -1 : 1;
      }
      return (a.start ?? Number.MAX_SAFE_INTEGER) - (b.start ?? Number.MAX_SAFE_INTEGER);
    };

    settleFirst.sort(byStatusThenPos);
    alsoOpen.sort(byStatusThenPos);
    clear.sort((a, b) => (a.start ?? Number.MAX_SAFE_INTEGER) - (b.start ?? Number.MAX_SAFE_INTEGER));

    return [
      { key: 'settle', title: 'Settle these first', items: settleFirst },
      { key: 'open', title: 'Also open', items: alsoOpen },
      { key: 'clear', title: 'Clear', items: clear },
    ].filter((g) => g.items.length > 0);
  }, [filteredItems]);

  const openConflicts = useMemo(
    () => conflicts.filter((c) => c.status === 'open'),
    [conflicts]
  );

  const scopeBadgesById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getItemScopeBadge>>();
    if (!scope || scope.versions.length === 0) return map;
    for (const item of items) {
      const badge = getItemScopeBadge(item, scope);
      if (badge !== null) {
        map.set(item.id, badge);
      }
    }
    return map;
  }, [items, scope]);

  const activeMenuItem = menuItemId ? items.find((i) => i.id === menuItemId) ?? null : null;
  const activeMenuAnchor = menuItemId ? menuTriggersRef.current.get(menuItemId) ?? null : null;
  const activeHistoryItem = historyItemId ? items.find((i) => i.id === historyItemId) ?? null : null;
  const filterChip = getFilterChipLabel(filter);

  const startEditing = useCallback((item: ReviewItem) => {
    setEditingItemId(item.id);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingItemId(null);
  }, []);

  const commitEdit = useCallback(
    (itemId: string, nextLabel: string) => {
      const trimmed = nextLabel.trim();
      if (trimmed) {
        onUpdateLabel(itemId, trimmed);
      }
      setEditingItemId(null);
    },
    [onUpdateLabel]
  );

  const handleToggleMenu = useCallback((itemId: string) => {
    setMenuItemId((prev) => (prev === itemId ? null : itemId));
  }, []);

  const latestScopeVersion = useMemo(() => getLatestScopeVersion(scope), [scope]);
  const openQuestionCount = useMemo(
    () => askQuestions.filter((q) => !isQuestionResolved(q, items)).length,
    [askQuestions, items]
  );

  const tabRefs = useRef<Partial<Record<RailTab, HTMLButtonElement | null>>>({});

  const tabs: Array<{ id: RailTab; label: string; count?: string }> = [
    {
      id: 'notes',
      label: 'Notes',
      count: String(filteredItems.length + (filter.kind === 'all' ? openConflicts.length : 0)),
    },
    { id: 'brief', label: 'Brief' },
    {
      id: 'ask',
      label: 'Ask',
      count: openQuestionCount > 0 ? String(openQuestionCount) : undefined,
    },
    {
      id: 'scope',
      label: 'Scope',
      count: latestScopeVersion ? `v${latestScopeVersion.version}` : undefined,
    },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    e.preventDefault();
    const targetTab = tabs[nextIndex].id;
    onRailTabChange(targetTab);
    requestAnimationFrame(() => tabRefs.current[targetTab]?.focus());
  };

  const activeTabIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === railTab)
  );

  return (
    <aside
      aria-label="Review workspace rail"
      className="card-surface rounded-[24px] p-5 sm:p-6 min-w-0 space-y-5"
    >
      {/* Real 4-tab switcher with gliding active pill */}
      <div
        role="tablist"
        aria-label="Workspace views"
        className="relative grid grid-cols-4 gap-1 p-1 rounded-full border border-line bg-surface-sunk w-full scroll-mt-[132px]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-1"
        >
          <span
            className="block h-full rounded-full bg-primary-fill shadow-xs transition-transform duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform"
            style={{
              width: 'calc((100% - 12px) / 4)',
              transform: `translate3d(calc(${activeTabIndex} * (100% + 4px)), 0, 0)`,
            }}
          />
        </div>
        {tabs.map((tab, idx) => {
          const active = railTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={`rail-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`rail-panel-${tab.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => onRailTabChange(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`relative z-10 min-w-0 min-h-[40px] px-1 sm:px-3 rounded-full text-[12px] sm:text-[14px] font-medium whitespace-nowrap inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                active ? 'text-primary-text' : 'text-ink-2 hover:text-ink'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count && (
                <span
                  className={`text-[12px] leading-none tabular-nums transition-opacity duration-200 ${
                    active ? 'opacity-80' : 'text-ink-3'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {railTab === 'notes' && (
        <div
          id="rail-panel-notes"
          role="tabpanel"
          aria-labelledby="rail-tab-notes"
          className="space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[18px] leading-[24px] font-medium tracking-[-0.01em] text-ink">
              Notes
            </h2>
            {filterChip && (
              <div className="inline-flex items-center gap-2 text-[13px] leading-[18px]">
                <span className="text-ink-2">
                  Filter: <span className="font-medium text-ink">{filterChip}</span>
                  <span className="text-ink-3 tabular-nums"> ({filteredItems.length})</span>
                </span>
                <button
                  type="button"
                  onClick={onClearFilter}
                  className="min-h-[32px] px-1.5 text-[13px] font-medium text-ink underline underline-offset-4 cursor-pointer hover:opacity-80"
                >
                  Show all
                </button>
              </div>
            )}
          </div>

          {onSelectFilter && (
            <div
              role="group"
              aria-label="Filter notes by evidence label"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  'direct_quote',
                  'paraphrase',
                  'assumption',
                  'uncertain',
                  'unsupported',
                  'unverified',
                ] as EvidenceLabel[]
              )
                .filter((lbl) => evidenceCounts[lbl] > 0 || (filter.kind === 'evidence' && filter.label === lbl))
                .map((lbl) => {
                  const active = filter.kind === 'evidence' && filter.label === lbl;
                  return (
                    <button
                      key={lbl}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onSelectFilter(active ? { kind: 'all' } : { kind: 'evidence', label: lbl })
                      }
                      className={`min-h-[30px] px-2.5 rounded-full border text-[12px] leading-[16px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors duration-150 ${
                        active
                          ? 'bg-primary-fill text-primary-text border-primary-fill'
                          : 'bg-surface-raised text-ink-2 border-line hover:border-line-strong hover:text-ink'
                      }`}
                    >
                      <span>{EVIDENCE_LABELS[lbl]}</span>
                      <span className="tabular-nums opacity-75">{evidenceCounts[lbl]}</span>
                    </button>
                  );
                })}
              {evidenceCounts.rejected > 0 && (
                <button
                  type="button"
                  aria-pressed={filter.kind === 'rejected'}
                  onClick={() =>
                    onSelectFilter(
                      filter.kind === 'rejected' ? { kind: 'all' } : { kind: 'rejected' }
                    )
                  }
                  className={`min-h-[30px] px-2.5 rounded-full border text-[12px] leading-[16px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors duration-150 ${
                    filter.kind === 'rejected'
                      ? 'bg-conflict-bg text-conflict border-conflict-border'
                      : 'bg-surface-raised text-ink-3 border-dashed border-line-strong hover:text-ink'
                  }`}
                >
                  <span>Rejected</span>
                  <span className="tabular-nums">{evidenceCounts.rejected}</span>
                </button>
              )}
            </div>
          )}

          {pendingFollowup && (
            <Suspense fallback={null}>
              <SuggestedChangesCard
                sourceLabel={pendingFollowup.sourceLabel}
                sourceId={pendingFollowup.sourceId}
                proposals={pendingFollowup.proposals}
                droppedCount={pendingFollowup.droppedCount}
                partial={pendingFollowup.partial}
                partialReason={pendingFollowup.partialReason}
                sources={sources}
                onApprove={(proposal) => onApproveProposal?.(proposal)}
                onSkip={(id) => onSkipProposal?.(id)}
                onApproveAll={() => onApproveAllProposals?.()}
                onJumpToQuote={(sourceId, start, end) =>
                  onJumpToProposalQuote?.(sourceId, start, end)
                }
                onDismissCard={onDismissPendingFollowup}
              />
            </Suspense>
          )}

          {approvalUndoLabel && onUndoApproval && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-[16px] border border-line-strong bg-surface-sunk px-4 py-3 flex items-center justify-between gap-3 animate-row-enter"
            >
              <span className="text-[14px] leading-[20px] text-ink truncate">
                {approvalUndoLabel}
              </span>
              <button
                type="button"
                onClick={onUndoApproval}
                className="min-h-[36px] px-3 rounded-full border border-line-strong bg-surface-raised text-[13px] font-medium text-ink whitespace-nowrap cursor-pointer hover:bg-surface"
              >
                Undo
              </button>
            </div>
          )}

          {removedItemLabel && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-[16px] border border-line-strong bg-surface-sunk px-4 py-3 flex items-center justify-between gap-3 animate-row-enter"
            >
              <span className="text-[14px] leading-[20px] text-ink truncate">
                Removed.
              </span>
              <button
                type="button"
                onClick={onUndoRemove}
                className="min-h-[36px] px-3 rounded-full border border-line-strong bg-surface-raised text-[13px] font-medium text-ink whitespace-nowrap cursor-pointer hover:bg-surface"
              >
                Undo
              </button>
            </div>
          )}

          {emptyConflictsNotice && openConflicts.length === 0 && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-[16px] border border-line bg-surface-raised px-4 py-3 text-[13px] leading-[19px] text-ink-2 animate-row-enter"
            >
              No conflicts found in this request
            </div>
          )}

          {closeConflictSuggestion && onResolveConflict && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-[16px] border border-line-strong bg-surface-sunk px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 animate-row-enter"
            >
              <span className="text-[13px] leading-[19px] text-ink">
                {closeConflictSuggestion.label} may settle this conflict.
              </span>
              <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                <button
                  type="button"
                  onClick={() => onResolveConflict(closeConflictSuggestion.conflictId)}
                  className="min-h-[34px] px-3 rounded-full bg-primary-fill text-primary-text text-[13px] font-medium whitespace-nowrap cursor-pointer"
                >
                  Close this conflict
                </button>
                {onDismissCloseConflictSuggestion && (
                  <button
                    type="button"
                    onClick={onDismissCloseConflictSuggestion}
                    className="min-h-[34px] px-2 text-[13px] text-ink-2 hover:text-ink cursor-pointer"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          )}

          {openConflicts.length > 0 && (
            <section
              id="notes-conflicts-group"
              aria-labelledby="notes-group-conflicts"
              className="space-y-2.5 scroll-mt-[132px]"
            >
              <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-line">
                <h3
                  id="notes-group-conflicts"
                  className="text-[13px] leading-[20px] font-medium text-conflict"
                >
                  Conflicts
                </h3>
                <span className="text-[13px] leading-[20px] text-ink-3 tabular-nums">
                  {openConflicts.length}
                </span>
              </div>

              <ul className="space-y-2.5">
                {openConflicts.map((conflict, idx) => (
                  <Suspense key={conflict.id} fallback={null}>
                    <ConflictCard
                      conflict={conflict}
                      badgeLabel={`C${idx + 1}`}
                      question={askQuestions.find((q) => q.id === conflict.questionId)}
                      sources={sources}
                      meetingSource={meetingSource}
                      onViewMeetingSource={onViewMeetingSource}
                      isActive={activeConflictId === conflict.id}
                      onFocusConflict={(id) => onFocusConflict?.(id)}
                      onJumpToSide={(sourceId, start, end) =>
                        onJumpToProposalQuote?.(sourceId, start, end)
                      }
                      onUpdateQuestionText={onUpdateAskQuestionText}
                      onToggleQuestionSelected={onToggleAskQuestion}
                      onMarkResolved={(id) => onResolveConflict?.(id)}
                      onDismissNotConflict={(id) => onDismissConflict?.(id)}
                    />
                  </Suspense>
                ))}
              </ul>
            </section>
          )}

          {groups.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-line-strong bg-surface-raised p-5 text-center space-y-3">
              <p className="text-[14px] leading-[21px] text-ink-2">
                {filterChip
                  ? 'No notes match this filter.'
                  : 'No notes were pulled from this message yet. Try adding more detail or checking the request text.'}
              </p>
              {filterChip && (
                <button
                  type="button"
                  onClick={onClearFilter}
                  className="min-h-[44px] px-5 rounded-full border border-line-strong bg-transparent text-[14px] font-medium text-ink cursor-pointer hover:bg-surface-sunk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  Show all notes
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {groups.map((group) => (
                <section key={group.key} aria-labelledby={`notes-group-${group.key}`} className="space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-line">
                    <h3
                      id={`notes-group-${group.key}`}
                      className="text-[13px] leading-[20px] font-medium text-ink-2"
                    >
                      {group.title}
                    </h3>
                    <span className="text-[13px] leading-[20px] text-ink-3 tabular-nums">
                      {group.items.length}
                    </span>
                  </div>

                  <ul className="space-y-2.5">
                    {group.items.map((item) => (
                      <NoteRow
                        key={item.id}
                        item={item}
                        sources={sources}
                        ocrSource={ocrSource}
                        onViewOcrSource={onViewOcrSource}
                        meetingSource={meetingSource}
                        onViewMeetingSource={onViewMeetingSource}
                        isSelected={activeItemId === item.id}
                        isHovered={hoveredItemId === item.id}
                        isEditing={editingItemId === item.id}
                        isMenuOpen={menuItemId === item.id}
                        scopeBadge={scopeBadgesById.get(item.id) ?? null}
                        latestScopeVersionNumber={latestScopeVersion ? latestScopeVersion.version : null}
                        onFocusItem={onFocusItem}
                        onSelectNote={onSelectNote}
                        onToggleMenu={handleToggleMenu}
                        onJumpToRequest={onJumpToRequest}
                        onJumpToEvidence={onJumpToProposalQuote}
                        onStartEdit={startEditing}
                        onVerifyItem={onVerifyItem}
                        onCommitEdit={commitEdit}
                        onCancelEdit={cancelEdit}
                        registerMenuTrigger={registerMenuTrigger}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          <NoteMenuPortal
            open={activeMenuItem !== null}
            anchorEl={activeMenuAnchor}
            currentStatus={activeMenuItem?.status ?? 'unclear'}
            onClose={() => setMenuItemId(null)}
            onSetStatus={(nextStatus) => {
              if (activeMenuItem) {
                onChangeStatus(activeMenuItem.id, nextStatus);
              }
            }}
            onEditLabel={() => {
              if (activeMenuItem) {
                startEditing(activeMenuItem);
              }
            }}
            onSeeHistory={() => {
              if (activeMenuItem) {
                setHistoryItemId(activeMenuItem.id);
              }
            }}
            onRemove={() => {
              if (activeMenuItem) {
                onRemoveItem(activeMenuItem.id);
              }
            }}
          />

          {activeHistoryItem && (
            <Suspense fallback={null}>
              <ItemHistoryPopover
                open={activeHistoryItem !== null}
                item={activeHistoryItem}
                sources={sources}
                onClose={() => setHistoryItemId(null)}
              />
            </Suspense>
          )}
        </div>
      )}

      {railTab === 'brief' && (
        <div
          id="rail-panel-brief"
          role="tabpanel"
          aria-labelledby="rail-tab-brief"
        >
          <BriefPanel
            requestText={requestText}
            sources={sources}
            items={items}
            conflicts={conflicts}
            title={briefTitle}
            onTitleChange={onBriefTitleChange}
            overrides={briefOverrides}
            onEditField={onEditBriefField}
            onResetField={onResetBriefField}
            checklist={checklist}
            onToggleChecklist={onToggleChecklist}
            onUpdateChecklistText={onUpdateChecklistText}
            onAddChecklistItem={onAddChecklistItem}
            onRemoveChecklistItem={onRemoveChecklistItem}
            draftSaved={draftSaved}
          />
        </div>
      )}

      {railTab === 'ask' && (
        <div
          id="rail-panel-ask"
          role="tabpanel"
          aria-labelledby="rail-tab-ask"
        >
          <AskPanel
            questions={askQuestions}
            items={items}
            onToggleSelect={onToggleAskQuestion}
            onUpdateText={onUpdateAskQuestionText}
            onOpenScope={() => onRailTabChange('scope')}
          />
        </div>
      )}

      {railTab === 'scope' && (
        <div
          id="rail-panel-scope"
          role="tabpanel"
          aria-labelledby="rail-tab-scope"
        >
          <Suspense
            fallback={
              <div className="space-y-3 py-2" aria-label="Loading scope panel">
                <div className="h-6 w-40 rounded-full bg-surface-sunk animate-skeleton" />
                <div className="h-28 w-full rounded-[18px] bg-surface-raised border border-line animate-skeleton" />
              </div>
            }
          >
            <ScopePanel
              items={items}
              conflicts={conflicts}
              scope={scope}
              lastScopeCheck={lastScopeCheck}
              initialCheckText={scopeCheckInitialText}
              resetKey={scopeCheckResetToken}
              onCheckTextDraftChange={onScopeCheckDraftChange}
              checkLoading={scopeCheckLoading}
              checkError={scopeCheckError}
              onClearCheckError={onClearScopeCheckError}
              onLockScope={(opts) => onLockScope?.(opts)}
              onToggleClientConfirmed={(ver, confirmed) =>
                onToggleClientConfirmed?.(ver, confirmed)
              }
              onCheckScope={(candidateText) => onCheckScope?.(candidateText)}
              onAddPendingItem={(item, src) => onAddPendingScopeItem?.(item, src)}
              onRemovePendingItem={(label) => onRemovePendingScopeItem?.(label)}
              onToggleLeftOut={(id) => onToggleLeftOutScopeCheck?.(id)}
            />
          </Suspense>
        </div>
      )}
    </aside>
  );
});
