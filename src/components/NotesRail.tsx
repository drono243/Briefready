import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DecisionTopic,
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
import type { BriefFieldKey, BriefOverrides, ChecklistItem } from '../lib/briefBuilder.ts';
import type { AskQuestionState, MessageFormat } from '../lib/askBuilder.ts';
import { getJumpLabel, getSourceLabel } from '../lib/followup.ts';
import { getItemScopeBadge, getLatestScopeVersion } from '../lib/scopeBuilder.ts';
import {
  DISPLAY_TOPIC_NAMES,
  WHY_IT_MATTERS,
  humanizeNoteLabel,
  isBlockerTopic,
} from '../lib/topics.ts';
import { BriefPanel } from './BriefPanel.tsx';
import { AskPanel } from './AskPanel.tsx';
import { MoreIcon, ProofMarkIcon } from './ProofMarks.tsx';
import { NoteMenuPortal } from './NoteMenuPortal.tsx';

const SuggestedChangesCard = lazy(() => import('./SuggestedChangesCard.tsx'));
const ItemHistoryPopover = lazy(() => import('./ItemHistoryPopover.tsx'));
const ConflictCard = lazy(() => import('./ConflictCard.tsx'));
const ScopePanel = lazy(() => import('./ScopePanel.tsx'));

export type RailTab = 'notes' | 'brief' | 'ask' | 'scope';

export type NotesFilter =
  | { kind: 'all' }
  | { kind: 'blockers' }
  | { kind: 'vague' }
  | { kind: 'topic'; topic: DecisionTopic };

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
  onClearFilter: () => void;
  activeItemId: string | null;
  hoveredItemId: string | null;
  onSelectNote: (itemId: string) => void;
  onFocusItem: (itemId: string | null) => void;
  onJumpToRequest: (itemId: string) => void;
  onChangeStatus: (itemId: string, nextStatus: ItemStatus) => void;
  onUpdateLabel: (itemId: string, nextLabel: string) => void;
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
  scopeCheckText?: string;
  onScopeCheckTextChange?: (value: string) => void;
  scopeCheckLoading?: boolean;
  scopeCheckError?: { message: string; canRetry?: boolean } | null;
  onLockScope?: (options: {
    includeWording: boolean;
    format: MessageFormat;
    includePending: boolean;
  }) => void;
  onToggleClientConfirmed?: (version: number, confirmed: boolean) => void;
  onCheckScope?: () => void;
  onAddPendingScopeItem?: (item: ScopeCheckItem, sourceText: string) => void;
  onRemovePendingScopeItem?: (label: string) => void;
  onToggleLeftOutScopeCheck?: (itemId: string) => void;
  draftSaved: boolean;
}

export function filterNoteItems(items: ReviewItem[], filter: NotesFilter): ReviewItem[] {
  if (filter.kind === 'all') return items;
  if (filter.kind === 'blockers') {
    return items.filter((item) => isBlockerTopic(item.topic) && item.status !== 'confirmed');
  }
  if (filter.kind === 'vague') {
    return items.filter((item) => item.status === 'unclear');
  }
  return items.filter((item) => item.topic === filter.topic);
}

function getFilterChipLabel(filter: NotesFilter): string | null {
  if (filter.kind === 'all') return null;
  if (filter.kind === 'blockers') return 'Blocking a quote';
  if (filter.kind === 'vague') return 'Vague wording';
  return DISPLAY_TOPIC_NAMES[filter.topic];
}

export function NotesRail({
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
  onClearFilter,
  activeItemId,
  hoveredItemId,
  onSelectNote,
  onFocusItem,
  onJumpToRequest,
  onChangeStatus,
  onUpdateLabel,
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
  scopeCheckText = '',
  onScopeCheckTextChange,
  scopeCheckLoading = false,
  scopeCheckError = null,
  onLockScope,
  onToggleClientConfirmed,
  onCheckScope,
  onAddPendingScopeItem,
  onRemovePendingScopeItem,
  onToggleLeftOutScopeCheck,
  draftSaved,
}: NotesRailProps) {
  const [menuItemId, setMenuItemId] = useState<string | null>(null);
  const [historyItemId, setHistoryItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const menuTriggersRef = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const editInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingItemId) {
      requestAnimationFrame(() => editInputRef.current?.focus());
    }
  }, [editingItemId]);

  const filteredItems = useMemo(() => filterNoteItems(items, filter), [items, filter]);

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

  const activeMenuItem = menuItemId ? items.find((i) => i.id === menuItemId) ?? null : null;
  const activeMenuAnchor = menuItemId ? menuTriggersRef.current.get(menuItemId) ?? null : null;
  const activeHistoryItem = historyItemId ? items.find((i) => i.id === historyItemId) ?? null : null;
  const filterChip = getFilterChipLabel(filter);

  const startEditing = (item: ReviewItem) => {
    setEditingItemId(item.id);
    setEditingDraft(humanizeNoteLabel(item));
  };

  const commitEdit = (itemId: string) => {
    const trimmed = editingDraft.trim();
    if (trimmed) {
      onUpdateLabel(itemId, trimmed);
    }
    setEditingItemId(null);
  };

  const latestScopeVersion = useMemo(() => getLatestScopeVersion(scope), [scope]);

  const tabs: Array<{ id: RailTab; label: string }> = [
    { id: 'notes', label: 'Notes' },
    { id: 'brief', label: 'Brief' },
    { id: 'ask', label: 'Ask' },
    { id: 'scope', label: 'Scope' },
  ];

  return (
    <aside
      aria-label="Review workspace rail"
      className="card-surface rounded-[24px] p-6 min-w-0 space-y-5"
    >
      {/* Real 4-tab switcher */}
      <div
        role="tablist"
        aria-label="Workspace views"
        className="flex items-center gap-1 p-1 rounded-full border border-line bg-surface-sunk w-full"
      >
        {tabs.map((tab) => {
          const active = railTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onRailTabChange(tab.id)}
              className={`flex-1 min-h-[40px] px-2.5 sm:px-3.5 rounded-full text-[13px] sm:text-[14px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-200 ${
                active
                  ? 'bg-primary-fill text-primary-text'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {railTab === 'notes' && (
        <div role="tabpanel" aria-label="Notes" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[18px] leading-[24px] font-medium tracking-[-0.01em] text-ink">
              Notes
            </h2>
            {filterChip && (
              <div className="inline-flex items-center gap-2">
                <span className="px-3 py-1 rounded-full border border-line-strong bg-surface-raised text-[13px] leading-[18px] text-ink-2">
                  {filterChip}
                </span>
                <button
                  type="button"
                  onClick={onClearFilter}
                  className="min-h-[36px] px-2 text-[13px] text-ink underline underline-offset-4 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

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
              <div className="flex items-center gap-2 shrink-0">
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
              className="space-y-2.5 scroll-mt-24"
            >
              <div className="flex items-baseline justify-between gap-2 px-1">
                <h3
                  id="notes-group-conflicts"
                  className="text-[13px] leading-[20px] font-medium text-ink-2"
                >
                  Conflicts
                </h3>
                <span className="text-[13px] leading-[20px] text-ink-3">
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
                No notes match this filter.
              </p>
              {filterChip && (
                <button
                  type="button"
                  onClick={onClearFilter}
                  className="min-h-[44px] px-5 rounded-full border border-line-strong bg-transparent text-[14px] font-medium text-ink cursor-pointer hover:bg-surface-sunk"
                >
                  Show all notes
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {groups.map((group) => (
                <section key={group.key} aria-labelledby={`notes-group-${group.key}`} className="space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2 px-1">
                    <h3
                      id={`notes-group-${group.key}`}
                      className="text-[13px] leading-[20px] font-medium text-ink-2"
                    >
                      {group.title}
                    </h3>
                    <span className="text-[13px] leading-[20px] text-ink-3">
                      {group.items.length}
                    </span>
                  </div>

                  <ul className="space-y-2.5">
                    {group.items.map((item) => {
                      const isSelected = activeItemId === item.id;
                      const isHovered = hoveredItemId === item.id;
                      const isEditing = editingItemId === item.id;
                      const hasAnchor =
                        item.status !== 'missing' &&
                        item.quote !== null &&
                        item.start !== null &&
                        item.end !== null;
                      const isUserEdited = Boolean(item.edited || item.origin === 'user');
                      const scopeBadge = getItemScopeBadge(item, scope);

                      return (
                        <li
                          key={item.id}
                          onMouseEnter={() => onFocusItem(item.id)}
                          onMouseLeave={() => onFocusItem(null)}
                          onClick={() => onSelectNote(item.id)}
                          className={`group rounded-[18px] p-4 transition-colors duration-150 animate-row-enter ${
                            item.status === 'missing'
                              ? 'border border-dashed bg-surface-raised'
                              : 'border bg-surface-raised'
                          } ${
                            isSelected || isHovered
                              ? 'border-ink'
                              : item.status === 'missing'
                                ? 'border-line-strong'
                                : 'border-line'
                          }`}
                          style={isSelected ? { borderColor: 'var(--text)' } : undefined}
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
                                      commitEdit(item.id);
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
                                          setEditingItemId(null);
                                        }
                                      }}
                                      className="w-full min-h-[40px] rounded-[10px] border border-line-strong bg-surface-sunk px-3 text-[14px] text-ink"
                                    />
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="submit"
                                        className="min-h-[36px] px-3.5 rounded-full bg-primary-fill text-primary-text text-[13px] font-medium cursor-pointer"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingItemId(null)}
                                        className="min-h-[36px] px-3 rounded-full border border-line-strong bg-transparent text-ink-2 text-[13px] cursor-pointer hover:text-ink"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </form>
                                ) : (
                                  <p className="text-[15px] leading-[21px] font-medium text-ink min-w-0">
                                    {humanizeNoteLabel(item)}
                                  </p>
                                )}

                                {!isEditing && (
                                  <button
                                    ref={(el) => {
                                      menuTriggersRef.current.set(item.id, el);
                                    }}
                                    type="button"
                                    aria-label={`Actions for ${humanizeNoteLabel(item)}`}
                                    aria-haspopup="menu"
                                    aria-expanded={menuItemId === item.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setMenuItemId((prev) => (prev === item.id ? null : item.id));
                                    }}
                                    className="row-menu-trigger w-9 h-9 -mt-1.5 -mr-1.5 rounded-full text-ink-3 hover:text-ink hover:bg-surface-sunk inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors duration-150"
                                  >
                                    <MoreIcon size={18} />
                                  </button>
                                )}
                              </div>

                              {/* Quote in body font with 2px left rule (no monospace, no offsets) */}
                              {item.quote && item.status !== 'missing' && (
                                <blockquote className="pl-3 border-l-2 border-line-strong text-[14px] leading-[21px] text-ink-2">
                                  &ldquo;{item.quote}&rdquo;
                                </blockquote>
                              )}

                              {/* Why it matters line for Unclear / Missing */}
                              {item.status !== 'confirmed' && (
                                <p className="text-[13px] leading-[19px] text-ink-2">
                                  {WHY_IT_MATTERS[item.topic]}
                                </p>
                              )}

                              {/* Quiet metadata row */}
                              {(hasAnchor ||
                                isUserEdited ||
                                scopeBadge !== null ||
                                Boolean(item.resolvedByUser) ||
                                (item.sourceId && item.sourceId !== 'request')) && (
                                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                                  {hasAnchor && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onJumpToRequest(item.id);
                                      }}
                                      className="text-[13px] leading-[18px] text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
                                    >
                                      {getJumpLabel(item.sourceId, sources)}
                                    </button>
                                  )}
                                  {scopeBadge === 'in-scope' && latestScopeVersion && (
                                    <span className="px-2 py-0.5 rounded-full border border-line bg-surface-sunk text-[12px] leading-[16px] text-ink-2">
                                      In scope v{latestScopeVersion.version}
                                    </span>
                                  )}
                                  {scopeBadge === 'changed' && (
                                    <span className="px-2 py-0.5 rounded-full border border-line-strong bg-surface-sunk text-[12px] leading-[16px] font-medium text-ink">
                                      Changed since lock
                                    </span>
                                  )}
                                  {item.sourceId && item.sourceId !== 'request' && (
                                    <span className="text-[13px] leading-[18px] text-ink-3">
                                      From {getSourceLabel(item.sourceId, sources)}
                                    </span>
                                  )}
                                  {item.resolvedByUser && (
                                    <span className="text-[13px] leading-[18px] text-ink-3">
                                      Resolved by you
                                    </span>
                                  )}
                                  {isUserEdited && (
                                    <span className="text-[13px] leading-[18px] text-ink-3">
                                      Edited by you
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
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
        <div role="tabpanel" aria-label="Brief">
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
        <div role="tabpanel" aria-label="Ask">
          <AskPanel
            questions={askQuestions}
            items={items}
            onToggleSelect={onToggleAskQuestion}
            onUpdateText={onUpdateAskQuestionText}
          />
        </div>
      )}

      {railTab === 'scope' && (
        <div role="tabpanel" aria-label="Scope">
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
              checkText={scopeCheckText}
              onCheckTextChange={(val) => onScopeCheckTextChange?.(val)}
              checkLoading={scopeCheckLoading}
              checkError={scopeCheckError}
              onLockScope={(opts) => onLockScope?.(opts)}
              onToggleClientConfirmed={(ver, confirmed) =>
                onToggleClientConfirmed?.(ver, confirmed)
              }
              onCheckScope={() => onCheckScope?.()}
              onAddPendingItem={(item, src) => onAddPendingScopeItem?.(item, src)}
              onRemovePendingItem={(label) => onRemovePendingScopeItem?.(label)}
              onToggleLeftOut={(id) => onToggleLeftOutScopeCheck?.(id)}
            />
          </Suspense>
        </div>
      )}
    </aside>
  );
}
