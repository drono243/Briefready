import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  MAX_REPLIES,
  type DecisionTopic,
  type FollowupProposal,
  type ItemStatus,
  type LastScopeCheckState,
  type PendingFollowupState,
  type ReviewResult,
  type ScopeCheckItem,
} from '../types/review.ts';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import type { BriefFieldKey, BriefOverrides, ChecklistItem } from '../lib/briefBuilder.ts';
import {
  copyTextToClipboard,
  formatChatMessage,
  isQuestionResolved,
  type AskQuestionState,
  type MessageFormat,
} from '../lib/askBuilder.ts';
import { getReviewSources } from '../lib/followup.ts';
import { filterNoteItems, type NotesFilter, type RailTab } from '../lib/notesFilter.ts';
import { computeTopicDecisions, computeVerdict, humanizeNoteLabel } from '../lib/topics.ts';
import { VerdictTile } from './VerdictTile.tsx';
import { DecisionsGrid } from './DecisionsGrid.tsx';
import { AnnotatedPaper, type PaperScrollTarget } from './AnnotatedPaper.tsx';
import { NotesRail } from './NotesRail.tsx';
import { Footer, type FooterNavigateOptions } from './Footer.tsx';
import type { OcrPage, OcrSourceLocation, OcrStoredFile } from '../types/ocr.ts';
import type { MeetingSegment, MeetingSourceLocation, MeetingStoredAudio } from '../types/meeting.ts';

const ReplyComposer = lazy(() => import('./ReplyComposer.tsx'));

interface RemovedItemUndo {
  item: ReviewResult['items'][number];
  index: number;
}

interface ApprovalUndoSnapshot {
  label: string;
}

interface WorkspaceViewProps {
  view: 'loading' | 'workspace';
  text: string;
  review: ReviewResult | null;
  filter: NotesFilter;
  onChangeFilter: (updater: (prev: NotesFilter) => NotesFilter) => void;
  railTab: RailTab;
  onRailTabChange: (tab: RailTab) => void;
  isRerunning: boolean;
  onRunAgain: () => void;
  loadingStatusText?: string | null;
  onCancelAnalysis?: () => void;
  onSubmitReview: (overrideText?: string, options?: { keepWorkspace?: boolean }) => void;

  activeItemId: string | null;
  onSelectNote: (itemId: string | null) => void;
  hoveredItemId: string | null;
  onHoverItem: (itemId: string | null) => void;
  scrollToItemId: string | null;
  scrollTarget: PaperScrollTarget | null;
  onScrollHandled: () => void;

  activeConflictId: string | null;
  onFocusConflict: (conflictId: string | null) => void;
  onResolveConflict: (conflictId: string) => void;
  onDismissConflict: (conflictId: string) => void;
  closeConflictSuggestion: { conflictId: string; label: string } | null;
  onDismissCloseConflictSuggestion: () => void;
  emptyConflictsNotice: boolean;

  onSelectMark: (itemId: string) => void;
  onSelectTopic: (topic: DecisionTopic) => void;
  onCreateUserAnnotation: (
    start: number,
    end: number,
    status: 'confirmed' | 'unclear',
    sourceId?: string
  ) => void;
  onJumpToRequest: (itemId: string) => void;
  onChangeStatus: (itemId: string, nextStatus: ItemStatus) => void;
  onUpdateLabel: (itemId: string, nextLabel: string) => void;
  onVerifyItem?: (itemId: string, action: 'confirm' | 'reject' | 'restore') => void;
  onRemoveItem: (itemId: string) => void;
  removedUndo: RemovedItemUndo | null;
  onUndoRemove: () => void;

  composerOpen: boolean;
  composerInitialText: string;
  onComposerDraftChange: (val: string) => void;
  composerLoading: boolean;
  composerError: { message: string; canRetry?: boolean } | null;
  onClearComposerError: () => void;
  composerFocusId: number;
  composerAnchorRef: RefObject<HTMLDivElement | null>;
  notesAnchorRef: RefObject<HTMLDivElement | null>;
  onOpenReplyComposer: () => void;
  onCompareReply: (replyText: string) => void;
  onCancelFollowupLoading: () => void;
  onCloseComposer: () => void;

  pendingFollowup: PendingFollowupState | null;
  onApproveProposal: (proposal: FollowupProposal) => void;
  onSkipProposal: (proposalId: string) => void;
  onApproveAllProposals: () => void;
  onDismissPendingFollowup: () => void;
  onJumpToProposalQuote: (sourceId: string, start: number, end: number) => void;
  approvalUndo: ApprovalUndoSnapshot | null;
  onUndoApproval: () => void;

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

  lastScopeCheck: LastScopeCheckState | null;
  scopeCheckInitialText: string;
  scopeCheckResetToken: number;
  onScopeCheckDraftChange: (val: string) => void;
  scopeCheckLoading: boolean;
  scopeCheckError: { message: string; canRetry?: boolean } | null;
  onClearScopeCheckError: () => void;
  onLockScope: (options: {
    includeWording: boolean;
    format: MessageFormat;
    includePending: boolean;
  }) => void;
  onToggleClientConfirmed: (version: number, confirmed: boolean) => void;
  onCheckScope: (checkText: string) => void;
  onAddPendingScopeItem: (item: ScopeCheckItem, sourceText: string) => void;
  onRemovePendingScopeItem: (label: string) => void;
  onToggleLeftOutScopeCheck: (itemId: string) => void;
  draftSaved: boolean;
  projectContextBar?: ReactNode;
  readOnlyReview?: boolean;
  ocrSource?: { file: OcrStoredFile; pages: OcrPage[] } | null;
  onOpenOcrSource?: (location?: OcrSourceLocation) => void;
  onEditOcrText?: () => void;
  meetingSource?: { file: MeetingStoredAudio; segments: MeetingSegment[] } | null;
  onOpenMeetingSource?: (location?: MeetingSourceLocation) => void;
  onEditMeetingText?: () => void;
  onDeleteMeeting?: () => void;

  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenHowItDecides: () => void;
  onNavigateRoute: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: FooterNavigateOptions
  ) => void;
}

const WorkspaceView = memo(function WorkspaceView({
  view,
  text,
  review,
  filter,
  onChangeFilter,
  railTab,
  onRailTabChange,
  isRerunning,
  onRunAgain,
  loadingStatusText,
  onCancelAnalysis,
  activeItemId,
  onSelectNote,
  hoveredItemId,
  onHoverItem,
  scrollToItemId,
  scrollTarget,
  onScrollHandled,
  activeConflictId,
  onFocusConflict,
  onResolveConflict,
  onDismissConflict,
  closeConflictSuggestion,
  onDismissCloseConflictSuggestion,
  emptyConflictsNotice,
  onSelectMark,
  onSelectTopic,
  onCreateUserAnnotation,
  onJumpToRequest,
  onChangeStatus,
  onUpdateLabel,
  onVerifyItem,
  onRemoveItem,
  removedUndo,
  onUndoRemove,
  composerOpen,
  composerInitialText,
  onComposerDraftChange,
  composerLoading,
  composerError,
  onClearComposerError,
  composerFocusId,
  composerAnchorRef,
  notesAnchorRef,
  onOpenReplyComposer,
  onCompareReply,
  onCancelFollowupLoading,
  onCloseComposer,
  pendingFollowup,
  onApproveProposal,
  onSkipProposal,
  onApproveAllProposals,
  onDismissPendingFollowup,
  onJumpToProposalQuote,
  approvalUndo,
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
  lastScopeCheck,
  scopeCheckInitialText,
  scopeCheckResetToken,
  onScopeCheckDraftChange,
  scopeCheckLoading,
  scopeCheckError,
  onClearScopeCheckError,
  onLockScope,
  onToggleClientConfirmed,
  onCheckScope,
  onAddPendingScopeItem,
  onRemovePendingScopeItem,
  onToggleLeftOutScopeCheck,
  draftSaved,
  projectContextBar,
  readOnlyReview = false,
  ocrSource = null,
  onOpenOcrSource,
  onEditOcrText,
  meetingSource = null,
  onOpenMeetingSource,
  onEditMeetingText,
  onDeleteMeeting,
  theme,
  onToggleTheme,
  onOpenHowItDecides,
  onNavigateRoute,
}: WorkspaceViewProps) {
  const openConflictCount = useMemo(
    () => (review?.conflicts ?? []).filter((c) => c.status === 'open').length,
    [review]
  );

  const decisions = useMemo(
    () => (review ? computeTopicDecisions(review.items, review.conflicts) : []),
    [review]
  );

  const verdict = useMemo(
    () => (review ? computeVerdict(decisions, openConflictCount) : null),
    [review, decisions, openConflictCount]
  );

  const matchingItemIds = useMemo(() => {
    if (!review || filter.kind === 'all') return null;
    return new Set(filterNoteItems(review.items, filter).map((i) => i.id));
  }, [review, filter]);

  const [questionsCopied, setQuestionsCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const openQuestions = useMemo(() => {
    if (!review) return [];
    return [...askQuestions]
      .sort((a, b) => a.priority - b.priority)
      .filter((q) => !isQuestionResolved(q, review.items));
  }, [review, askQuestions]);

  const openQuestionCount = openQuestions.length;

  const selectedOpenQuestions = useMemo(
    () => openQuestions.filter((q) => q.selected && q.text.trim()),
    [openQuestions]
  );

  const reviewSources = useMemo(
    () => (review ? getReviewSources(review) : []),
    [review]
  );

  const replySources = useMemo(
    () => reviewSources.filter((s) => s.kind === 'reply'),
    [reviewSources]
  );

  const latestReplyLabel =
    replySources.length > 0 ? replySources[replySources.length - 1].label : null;

  const handleOpenAsk = useCallback(() => {
    onRailTabChange('ask');
    requestAnimationFrame(() => {
      document.getElementById('rail-panel-ask')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }, [onRailTabChange]);

  const handleCopyQuestions = useCallback(async () => {
    const pool =
      selectedOpenQuestions.length > 0
        ? selectedOpenQuestions
        : openQuestions.map((q) => ({ ...q, selected: true }));
    if (pool.length === 0) return;
    const message = formatChatMessage(pool);
    const ok = await copyTextToClipboard(message);
    if (ok) {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      setQuestionsCopied(true);
      copyTimerRef.current = window.setTimeout(() => setQuestionsCopied(false), 2200);
    } else {
      handleOpenAsk();
    }
  }, [selectedOpenQuestions, openQuestions, handleOpenAsk]);

  const handlePrimaryAction = useCallback(() => {
    if (!verdict) return;
    onChangeFilter((prev) =>
      prev.kind === verdict.ctaMode ? { kind: 'all' } : { kind: verdict.ctaMode }
    );
    onRailTabChange('notes');
    notesAnchorRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  }, [verdict, onChangeFilter, onRailTabChange, notesAnchorRef]);

  const handleClearFilter = useCallback(() => {
    onChangeFilter(() => ({ kind: 'all' }));
  }, [onChangeFilter]);

  const handleSelectFilter = useCallback(
    (next: NotesFilter) => {
      onChangeFilter(() => next);
    },
    [onChangeFilter]
  );

  const handleSelectConflictFromPaper = useCallback(
    (conflictId: string) => {
      onFocusConflict(conflictId);
      onRailTabChange('notes');
      requestAnimationFrame(() => {
        document
          .querySelector(`[data-conflict-id="${conflictId}"]`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    },
    [onFocusConflict, onRailTabChange]
  );

  return (
    <>
      <section className="w-full max-w-[1280px] mx-auto px-4 sm:px-8 lg:px-12 pt-6 sm:pt-8 pb-12">
        {/*
          Mobile order: Verdict -> Paper -> Decisions -> Notes
          Desktop order: Row 1 Verdict, Row 2 [Paper + Decisions 7 cols | Notes 5 cols]
        */}
        <div className="flex flex-col gap-6 lg:gap-8 min-w-0">
          {projectContextBar && <div className="min-w-0 max-w-full">{projectContextBar}</div>}

          {ocrSource && (
            <div className="rounded-[16px] border border-line bg-surface-raised px-4 py-3 flex flex-wrap items-center justify-between gap-3 min-w-0 max-w-full">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] leading-[18px] font-medium text-ink truncate">
                  Scanned from {ocrSource.file.name}
                </p>
                <p className="text-[12px] leading-[16px] text-ink-3 tabular-nums">
                  {ocrSource.pages.length} {ocrSource.pages.length === 1 ? 'page' : 'pages'}
                  {ocrSource.file.isSample ? ' · Fictional sample' : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                {onOpenOcrSource && (
                  <button
                    type="button"
                    onClick={() => onOpenOcrSource()}
                    className="min-h-[44px] px-3.5 rounded-full border border-line bg-surface text-ink-2 text-[12px] font-medium cursor-pointer hover:text-ink hover:border-line-strong max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    View source scan
                  </button>
                )}
                {onEditOcrText && !readOnlyReview && (
                  <button
                    type="button"
                    onClick={onEditOcrText}
                    className="min-h-[44px] px-3.5 rounded-full border border-line-strong bg-surface text-ink text-[12px] font-medium cursor-pointer hover:bg-surface-sunk max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    Edit text and re-analyse
                  </button>
                )}
              </div>
            </div>
          )}

          {meetingSource && (
            <div className="rounded-[16px] border border-line bg-surface-raised px-4 py-3 flex flex-wrap items-center justify-between gap-3 min-w-0 max-w-full">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] leading-[18px] font-medium text-ink truncate">
                  Transcribed from {meetingSource.file.name}
                </p>
                <p className="text-[12px] leading-[16px] text-ink-3 tabular-nums">
                  {meetingSource.segments.length}{' '}
                  {meetingSource.segments.length === 1 ? 'segment' : 'segments'}
                  {meetingSource.file.isSample ? ' · Fictional sample meeting' : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                {onOpenMeetingSource && (
                  <button
                    type="button"
                    onClick={() => onOpenMeetingSource()}
                    className="min-h-[44px] px-3.5 rounded-full border border-line bg-surface text-ink-2 text-[12px] font-medium cursor-pointer hover:text-ink hover:border-line-strong max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    Play &amp; view transcript
                  </button>
                )}
                {onEditMeetingText && !readOnlyReview && (
                  <button
                    type="button"
                    onClick={onEditMeetingText}
                    className="min-h-[44px] px-3.5 rounded-full border border-line-strong bg-surface text-ink text-[12px] font-medium cursor-pointer hover:bg-surface-sunk max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    Edit transcript
                  </button>
                )}
                {onDeleteMeeting && (
                  <button
                    type="button"
                    onClick={onDeleteMeeting}
                    className="min-h-[44px] px-3.5 rounded-full border border-line bg-surface text-ink-2 text-[12px] font-medium cursor-pointer hover:text-conflict hover:border-conflict-border max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    Delete recording
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Row 1: Full-width Verdict summary tile */}
          <div>
            {view === 'loading' ? (
              <div className="card-surface rounded-[24px] p-6 sm:p-8 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[13px] leading-[18px] font-medium text-ink-3 tabular-nums">
                      Step 2 &middot; Loading
                    </p>
                    <p className="text-[16px] font-medium text-ink">
                      {loadingStatusText || 'Reading and checking your request...'}
                    </p>
                  </div>
                  {onCancelAnalysis && (
                    <button
                      type="button"
                      onClick={onCancelAnalysis}
                      className="min-h-[44px] px-4 rounded-full border border-line-strong bg-surface text-ink text-[13px] font-medium cursor-pointer hover:bg-surface-sunk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <div className="h-4 w-32 rounded-full bg-surface-sunk animate-skeleton" />
                <div className="h-9 w-64 rounded-full bg-surface-sunk animate-skeleton" />
                <div className="h-5 w-[72%] max-w-[540px] rounded-full bg-surface-sunk animate-skeleton" />
                <div className="h-4 w-56 rounded-full bg-surface-sunk animate-skeleton" />
              </div>
            ) : (
              verdict &&
              review && (
                <VerdictTile
                  verdict={verdict}
                  activeFilterMode={
                    filter.kind === 'all'
                      ? 'none'
                      : filter.kind === 'blockers'
                        ? 'blockers'
                        : filter.kind === 'vague'
                          ? 'vague'
                          : 'topic'
                  }
                  partial={review.partial}
                  partialReason={review.partialReason}
                  isRerunning={isRerunning}
                  questionCount={openQuestionCount}
                  selectedQuestionCount={selectedOpenQuestions.length}
                  questionsCopied={questionsCopied}
                  latestReplyLabel={latestReplyLabel}
                  onCopyQuestions={handleCopyQuestions}
                  onOpenAsk={handleOpenAsk}
                  onPrimaryAction={handlePrimaryAction}
                  onRunAgain={onRunAgain}
                />
              )
            )}
          </div>

          {/* Row 2: Two-column balanced workspace on desktop; stacked Verdict -> Paper -> Decisions -> Notes on mobile */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 lg:items-start">
            {/* Main left column: Original request (+ reply composer) and 12 project decisions */}
            <div className="lg:col-span-7 min-w-0 space-y-6">
              <AnnotatedPaper
                requestText={review ? review.requestText : text}
                sources={review ? reviewSources : undefined}
                items={review ? review.items : []}
                conflicts={review ? review.conflicts : undefined}
                activeConflictId={activeConflictId}
                onHoverConflict={onFocusConflict}
                onSelectConflict={handleSelectConflictFromPaper}
                isLoading={view === 'loading'}
                matchingItemIds={matchingItemIds}
                activeItemId={activeItemId}
                hoveredItemId={hoveredItemId}
                onSelectMark={onSelectMark}
                onHoverMark={onHoverItem}
                onSelectMissingTopic={onSelectTopic}
                onCreateUserAnnotation={onCreateUserAnnotation}
                scrollToItemId={scrollToItemId}
                scrollTarget={scrollTarget}
                onScrollHandled={onScrollHandled}
                onOpenReplyComposer={
                  view === 'workspace' && !readOnlyReview ? onOpenReplyComposer : undefined
                }
                replyComposerOpen={composerOpen && !readOnlyReview}
                replyComposerDisabled={readOnlyReview || replySources.length >= MAX_REPLIES}
              />

              {view === 'workspace' && !readOnlyReview && composerOpen && (
                <div ref={composerAnchorRef}>
                  <Suspense fallback={null}>
                    <ReplyComposer
                      open={composerOpen}
                      replyNumber={replySources.length + 1}
                      replyCount={replySources.length}
                      initialText={composerInitialText}
                      onDraftChange={onComposerDraftChange}
                      isLoading={composerLoading}
                      error={composerError}
                      onClearError={onClearComposerError}
                      onCompare={onCompareReply}
                      onCancelLoading={onCancelFollowupLoading}
                      onClose={onCloseComposer}
                      focusRequestId={composerFocusId}
                    />
                  </Suspense>
                </div>
              )}

              <div className="min-w-0">
                {view === 'loading' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                    {Array.from({ length: 12 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-[86px] rounded-[16px] card-surface animate-skeleton"
                      />
                    ))}
                  </div>
                ) : (
                  <DecisionsGrid
                    decisions={decisions}
                    activeTopic={filter.kind === 'topic' ? filter.topic : null}
                    onSelectTopic={onSelectTopic}
                  />
                )}
              </div>
            </div>

            {/* Right review rail: Notes, Brief, Ask, Scope */}
            <div
              ref={notesAnchorRef}
              className="lg:col-span-5 min-w-0"
            >
              {view === 'loading' ? (
                <aside aria-label="Loading review notes" className="card-surface rounded-[24px] p-6 space-y-4">
                  <div className="h-11 w-full rounded-full bg-surface-sunk animate-skeleton" />
                  <div className="h-24 w-full rounded-[18px] bg-surface-raised border border-line animate-skeleton" />
                  <div className="h-24 w-full rounded-[18px] bg-surface-raised border border-line animate-skeleton" />
                  <div className="h-24 w-full rounded-[18px] bg-surface-raised border border-dashed border-line-strong animate-skeleton" />
                </aside>
              ) : (
                review && (
                  <NotesRail
                    requestText={review.requestText}
                    sources={reviewSources}
                    items={review.items}
                    conflicts={review.conflicts}
                    activeConflictId={activeConflictId}
                    onFocusConflict={onFocusConflict}
                    onResolveConflict={onResolveConflict}
                    onDismissConflict={onDismissConflict}
                    closeConflictSuggestion={closeConflictSuggestion}
                    onDismissCloseConflictSuggestion={onDismissCloseConflictSuggestion}
                    emptyConflictsNotice={emptyConflictsNotice}
                    railTab={railTab}
                    onRailTabChange={onRailTabChange}
                    filter={filter}
                    onSelectFilter={handleSelectFilter}
                    onClearFilter={handleClearFilter}
                    activeItemId={activeItemId}
                    hoveredItemId={hoveredItemId}
                    onSelectNote={onSelectNote}
                    onFocusItem={onHoverItem}
                    onJumpToRequest={onJumpToRequest}
                    onChangeStatus={onChangeStatus}
                    onUpdateLabel={onUpdateLabel}
                    onVerifyItem={onVerifyItem}
                    onRemoveItem={onRemoveItem}
                    removedItemLabel={removedUndo ? humanizeNoteLabel(removedUndo.item) : null}
                    onUndoRemove={onUndoRemove}
                    pendingFollowup={pendingFollowup}
                    onApproveProposal={onApproveProposal}
                    onSkipProposal={onSkipProposal}
                    onApproveAllProposals={onApproveAllProposals}
                    onDismissPendingFollowup={onDismissPendingFollowup}
                    onJumpToProposalQuote={onJumpToProposalQuote}
                    approvalUndoLabel={approvalUndo ? approvalUndo.label : null}
                    onUndoApproval={onUndoApproval}
                    briefTitle={briefTitle}
                    onBriefTitleChange={onBriefTitleChange}
                    briefOverrides={briefOverrides}
                    onEditBriefField={onEditBriefField}
                    onResetBriefField={onResetBriefField}
                    checklist={checklist}
                    onToggleChecklist={onToggleChecklist}
                    onUpdateChecklistText={onUpdateChecklistText}
                    onAddChecklistItem={onAddChecklistItem}
                    onRemoveChecklistItem={onRemoveChecklistItem}
                    askQuestions={askQuestions}
                    onToggleAskQuestion={onToggleAskQuestion}
                    onUpdateAskQuestionText={onUpdateAskQuestionText}
                    scope={review.scope}
                    lastScopeCheck={lastScopeCheck}
                    scopeCheckInitialText={scopeCheckInitialText}
                    scopeCheckResetToken={scopeCheckResetToken}
                    onScopeCheckDraftChange={onScopeCheckDraftChange}
                    scopeCheckLoading={scopeCheckLoading}
                    scopeCheckError={scopeCheckError}
                    onClearScopeCheckError={onClearScopeCheckError}
                    onLockScope={onLockScope}
                    onToggleClientConfirmed={onToggleClientConfirmed}
                    onCheckScope={onCheckScope}
                    onAddPendingScopeItem={onAddPendingScopeItem}
                    onRemovePendingScopeItem={onRemovePendingScopeItem}
                    onToggleLeftOutScopeCheck={onToggleLeftOutScopeCheck}
                    draftSaved={draftSaved}
                    ocrSource={
                      ocrSource
                        ? { fileName: ocrSource.file.name, pages: ocrSource.pages }
                        : null
                    }
                    onViewOcrSource={(loc) => onOpenOcrSource?.(loc)}
                    meetingSource={
                      meetingSource
                        ? { fileName: meetingSource.file.name, segments: meetingSource.segments }
                        : null
                    }
                    onViewMeetingSource={(loc) => onOpenMeetingSource?.(loc)}
                  />
                )
              )}
            </div>
          </div>
        </div>
      </section>

      <Footer
        onNavigate={onNavigateRoute}
        onOpenHowItDecides={onOpenHowItDecides}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />
    </>
  );
});

export default WorkspaceView;
