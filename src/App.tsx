import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_FOLLOWUP_ITEMS,
  MAX_REPLIES,
  MAX_REPLY_CHARS,
  MAX_REQUEST_CHARS,
  MAX_SCOPE_CHECK_CHARS,
  MIN_REQUEST_LENGTH,
  type AppConfig,
  type DecisionTopic,
  type FollowupProposal,
  type FollowupResponse,
  type ItemHistoryEntry,
  type ItemStatus,
  type LastScopeCheckState,
  type PendingFollowupState,
  type ReviewConflict,
  type ReviewItem,
  type ReviewResult,
  type ReviewSource,
  type ScopeCheckItem,
  type ScopeCheckResponse,
} from './types/review.ts';
import { buildConflictQuestionText } from './lib/conflicts.ts';
import {
  getRouteFromPathname,
  ROUTE_PATHS,
  runCircularRouteTransition,
  syncDocumentMeta,
  type AppRoute,
} from './lib/routeTransition.ts';
import {
  buildHttpErrorMessage,
  formatApiErrorMessage,
  parseJsonResponse,
} from './lib/apiError.ts';
import { getItemSourceId, getReplySources, getReviewSources } from './lib/followup.ts';
import {
  createNextScopeVersion,
  emptyReviewScope,
  getLatestScopeVersion,
} from './lib/scopeBuilder.ts';
import {
  buildAnnouncement,
  clearDraftText,
  createUserItem,
  loadDraftText,
  saveDraftText,
  sortReviewItems,
} from './lib/workspaceState.ts';
import {
  DEFAULT_BRIEF_TITLE,
  syncChecklistWithItems,
  type BriefFieldKey,
  type BriefOverrides,
  type ChecklistItem,
} from './lib/briefBuilder.ts';
import {
  clearWorkspaceDraft,
  loadWorkspaceDraft,
  saveWorkspaceDraft,
} from './lib/workspaceDraft.ts';
import {
  initAskQuestions,
  isQuestionResolved,
  type AskQuestionState,
  type MessageFormat,
} from './lib/askBuilder.ts';
import { applyTheme, getInitialTheme, readSavedTheme, type ThemeMode } from './lib/theme.ts';
import { computeTopicDecisions, computeVerdict, humanizeNoteLabel } from './lib/topics.ts';
import { Header } from './components/Header.tsx';
import { Footer } from './components/Footer.tsx';
import { HowItDecidesSheet } from './components/HowItDecidesSheet.tsx';
import { IntakeView } from './components/IntakeView.tsx';
import { VerdictTile } from './components/VerdictTile.tsx';
import { DecisionsGrid } from './components/DecisionsGrid.tsx';
import { AnnotatedPaper, type PaperScrollTarget } from './components/AnnotatedPaper.tsx';
import { LandingSections } from './landing/LandingSections.tsx';
import { scrollToSectionId, scrollToTopAndFocusInput } from './landing/gsapSetup.ts';
import {
  NotesRail,
  filterNoteItems,
  type NotesFilter,
  type RailTab,
} from './components/NotesRail.tsx';

const ReplyComposer = lazy(() => import('./components/ReplyComposer.tsx'));
const HomeShaderBackground = lazy(() => import('./components/HomeShaderBackground.tsx'));
const Organizers = lazy(() => import('./pages/Organizers.tsx'));
const About = lazy(() => import('./pages/About.tsx'));
const Contact = lazy(() => import('./pages/Contact.tsx'));
const Privacy = lazy(() => import('./pages/Privacy.tsx'));
const Terms = lazy(() => import('./pages/Terms.tsx'));
const NotFound = lazy(() => import('./pages/NotFound.tsx'));

type ViewMode = 'intake' | 'loading' | 'workspace';

interface RemovedItemUndo {
  item: ReviewItem;
  index: number;
}

interface ApprovalUndoSnapshot {
  label: string;
  review: ReviewResult;
  checklist: ChecklistItem[];
  pendingFollowup: PendingFollowupState | null;
}

export default function App() {
  const initialDraftRef = useRef<ReturnType<typeof loadWorkspaceDraft> | undefined>(undefined);
  if (initialDraftRef.current === undefined) {
    initialDraftRef.current = loadWorkspaceDraft();
  }
  const initialDraft = initialDraftRef.current;

  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? getRouteFromPathname(window.location.pathname) : 'tool'
  );
  const organizersBtnRef = useRef<HTMLButtonElement>(null);
  const routeTransitioningRef = useRef(false);
  const savedToolScrollYRef = useRef(0);
  const [view, setView] = useState<ViewMode>(() => (initialDraft ? 'workspace' : 'intake'));
  const [text, setText] = useState<string>(() =>
    initialDraft ? initialDraft.review.requestText : loadDraftText()
  );
  const [review, setReview] = useState<ReviewResult | null>(() =>
    initialDraft ? initialDraft.review : null
  );
  const [error, setError] = useState<{ message: string; canRetry?: boolean } | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const [config, setConfig] = useState<AppConfig>({
    reviewModel: 'gemini-3.5-flash-lite',
    fileModel: 'gemini-helium',
  });

  // Workspace state
  const [railTab, setRailTab] = useState<RailTab>(() =>
    initialDraft ? initialDraft.railTab : 'notes'
  );
  const [filter, setFilter] = useState<NotesFilter>({ kind: 'all' });
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [scrollToItemId, setScrollToItemId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [briefTitle, setBriefTitle] = useState<string>(() =>
    initialDraft ? initialDraft.briefTitle : DEFAULT_BRIEF_TITLE
  );
  const [briefOverrides, setBriefOverrides] = useState<BriefOverrides>(() =>
    initialDraft ? initialDraft.briefOverrides : {}
  );
  const [checklist, setChecklist] = useState<ChecklistItem[]>(() =>
    initialDraft ? initialDraft.checklist : []
  );
  const [askQuestions, setAskQuestions] = useState<AskQuestionState[]>(() => {
    if (!initialDraft) return [];
    if (Array.isArray(initialDraft.askQuestions) && initialDraft.askQuestions.length > 0) {
      return initialDraft.askQuestions;
    }
    return initAskQuestions(initialDraft.review.questions);
  });
  const [draftSaved, setDraftSaved] = useState<boolean>(() => Boolean(initialDraft));
  const [isRerunning, setIsRerunning] = useState(false);
  const [removedUndo, setRemovedUndo] = useState<RemovedItemUndo | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [heroExited, setHeroExited] = useState(false);

  // Follow-up update state
  const [pendingFollowup, setPendingFollowup] = useState<PendingFollowupState | null>(() =>
    initialDraft?.pendingFollowup ?? null
  );
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [composerLoading, setComposerLoading] = useState(false);
  const [composerError, setComposerError] = useState<{ message: string; canRetry?: boolean } | null>(null);
  const [composerFocusId, setComposerFocusId] = useState(0);
  const [scrollTarget, setScrollTarget] = useState<PaperScrollTarget | null>(null);
  const [approvalUndo, setApprovalUndo] = useState<ApprovalUndoSnapshot | null>(null);
  const [activeConflictId, setActiveConflictId] = useState<string | null>(null);
  const [closeConflictSuggestion, setCloseConflictSuggestion] = useState<{
    conflictId: string;
    label: string;
  } | null>(null);
  const [emptyConflictsNotice, setEmptyConflictsNotice] = useState(false);

  // Scope lock & change check state
  const [lastScopeCheck, setLastScopeCheck] = useState<LastScopeCheckState | null>(() =>
    initialDraft?.lastScopeCheck ?? null
  );
  const [scopeCheckText, setScopeCheckText] = useState('');
  const [scopeCheckLoading, setScopeCheckLoading] = useState(false);
  const [scopeCheckError, setScopeCheckError] = useState<{
    message: string;
    canRetry?: boolean;
  } | null>(null);

  const inFlightRef = useRef(false);
  const followupAbortRef = useRef<AbortController | null>(null);
  const scopeCheckAbortRef = useRef<AbortController | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const approvalUndoTimerRef = useRef<number | null>(null);
  const emptyConflictsTimerRef = useRef<number | null>(null);
  const notesAnchorRef = useRef<HTMLDivElement>(null);
  const composerAnchorRef = useRef<HTMLDivElement>(null);

  // Sync theme with system preference only when user has not explicitly saved a choice.
  useEffect(() => {
    applyTheme(theme, { animate: false, persist: false });
    if (!window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const handleSystemChange = (event: MediaQueryListEvent) => {
      if (readSavedTheme() !== null) return;
      const next: ThemeMode = event.matches ? 'light' : 'dark';
      setTheme(next);
      applyTheme(next, { animate: false, persist: false });
    };
    media.addEventListener('change', handleSystemChange);
    return () => media.removeEventListener('change', handleSystemChange);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 8);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      if (approvalUndoTimerRef.current !== null) window.clearTimeout(approvalUndoTimerRef.current);
      if (emptyConflictsTimerRef.current !== null) window.clearTimeout(emptyConflictsTimerRef.current);
      followupAbortRef.current?.abort();
      scopeCheckAbortRef.current?.abort();
    };
  }, []);

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next, { animate: true, persist: true });
  };

  useEffect(() => {
    let active = true;
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AppConfig | null) => {
        if (active && data?.reviewModel && data?.fileModel) {
          setConfig(data);
        }
      })
      .catch(() => {
        // Keep default disclosure labels if config fetch fails.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (view === 'intake') {
      saveDraftText(text);
    }
  }, [text, view]);

  useEffect(() => {
    if (view !== 'workspace' || !review) return;
    const ok = saveWorkspaceDraft({
      version: 4,
      review,
      briefTitle,
      briefOverrides,
      checklist,
      askQuestions,
      railTab,
      pendingFollowup,
      lastScopeCheck,
    });
    setDraftSaved(ok);
  }, [
    view,
    review,
    briefTitle,
    briefOverrides,
    checklist,
    askQuestions,
    railTab,
    pendingFollowup,
    lastScopeCheck,
  ]);

  const submitReview = useCallback(
    async (overrideText?: string, options?: { keepWorkspace?: boolean }) => {
      if (inFlightRef.current) return;
      const candidate = (overrideText ?? text).trim();
      const keepWorkspace = Boolean(options?.keepWorkspace);
      setError(null);

      if (!candidate) {
        setError({ message: 'Paste a client request before starting the review.' });
        return;
      }

      if (candidate.length < MIN_REQUEST_LENGTH) {
        setError({
          message: `Add a little more context. Requests must be at least ${MIN_REQUEST_LENGTH} characters (currently ${candidate.length}).`,
        });
        return;
      }

      if (candidate.length > MAX_REQUEST_CHARS) {
        setError({
          message: `Shorten the request to ${MAX_REQUEST_CHARS.toLocaleString('en-US')} characters or fewer (currently ${candidate.length.toLocaleString('en-US')}).`,
        });
        return;
      }

      inFlightRef.current = true;
      setText(candidate);
      setFilter({ kind: 'all' });
      setActiveItemId(null);
      setHoveredItemId(null);
      setRemovedUndo(null);

      if (keepWorkspace) {
        setIsRerunning(true);
      } else {
        setView('loading');
      }
      setAnnouncement('Reading the request');

      try {
        const response = await fetch('/api/review', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: candidate }),
        });

        const parsed = await parseJsonResponse<ReviewResult>(response);

        if (!response.ok) {
          const message = buildHttpErrorMessage({
            status: response.status,
            payload: parsed.ok ? parsed.data : null,
            response,
            baseMessage: 'Could not review this request right now. Please try again.',
          });
          setError({ message, canRetry: response.status >= 429 || response.status >= 500 });
          if (!keepWorkspace) setView('intake');
          setAnnouncement('');
          return;
        }

        if (!parsed.ok || !Array.isArray(parsed.data.items)) {
          setError({
            message: formatApiErrorMessage(
              'Could not review this request right now. Please try again.',
              'E-BAD',
              response.headers.get('x-request-id')
            ),
            canRetry: true,
          });
          if (!keepWorkspace) setView('intake');
          setAnnouncement('');
          return;
        }

        const rawResult = parsed.data;
        const result: ReviewResult = {
          ...rawResult,
          sources: getReviewSources(rawResult),
          conflicts: Array.isArray(rawResult.conflicts) ? rawResult.conflicts : [],
          scope: emptyReviewScope(),
          items: rawResult.items.map((item) => ({
            ...item,
            sourceId: getItemSourceId(item),
            history: Array.isArray(item.history) ? item.history : [],
          })),
        };
        followupAbortRef.current?.abort();
        followupAbortRef.current = null;
        scopeCheckAbortRef.current?.abort();
        scopeCheckAbortRef.current = null;
        setComposerOpen(false);
        setComposerText('');
        setComposerLoading(false);
        setComposerError(null);
        setPendingFollowup(null);
        setLastScopeCheck(null);
        setScopeCheckText('');
        setScopeCheckLoading(false);
        setScopeCheckError(null);
        setApprovalUndo(null);
        setActiveConflictId(null);
        setCloseConflictSuggestion(null);
        setEmptyConflictsNotice(false);
        setScrollTarget(null);
        setReview(result);
        setRailTab('notes');
        setBriefTitle(DEFAULT_BRIEF_TITLE);
        setBriefOverrides({});
        setChecklist(syncChecklistWithItems([], result.items));
        setAskQuestions(initAskQuestions(result.questions));
        clearDraftText();
        setView('workspace');
        setAnnouncement(buildAnnouncement(result));

        if (!keepWorkspace) {
          requestAnimationFrame(() => {
            document.getElementById('workspace-verdict-heading')?.focus();
          });
        }
      } catch {
        setError({
          message: formatApiErrorMessage(
            'Network error while reaching the review service. Check your connection and try again.',
            'E-NET'
          ),
          canRetry: true,
        });
        if (!keepWorkspace) setView('intake');
        setAnnouncement('');
      } finally {
        inFlightRef.current = false;
        setIsRerunning(false);
      }
    },
    [text]
  );

  const handleNewRequest = () => {
    followupAbortRef.current?.abort();
    followupAbortRef.current = null;
    scopeCheckAbortRef.current?.abort();
    scopeCheckAbortRef.current = null;
    if (approvalUndoTimerRef.current !== null) window.clearTimeout(approvalUndoTimerRef.current);
    clearWorkspaceDraft();
    setDraftSaved(false);
    setView('intake');
    setReview(null);
    setError(null);
    setRailTab('notes');
    setBriefTitle(DEFAULT_BRIEF_TITLE);
    setBriefOverrides({});
    setChecklist([]);
    setAskQuestions([]);
    setFilter({ kind: 'all' });
    setActiveItemId(null);
    setHoveredItemId(null);
    setScrollToItemId(null);
    setScrollTarget(null);
    setRemovedUndo(null);
    setPendingFollowup(null);
    setLastScopeCheck(null);
    setScopeCheckText('');
    setScopeCheckLoading(false);
    setScopeCheckError(null);
    setComposerOpen(false);
    setComposerText('');
    setComposerLoading(false);
    setComposerError(null);
    setApprovalUndo(null);
    setActiveConflictId(null);
    setCloseConflictSuggestion(null);
    setEmptyConflictsNotice(false);
    setAnnouncement('');
  };

  const handleSelectMark = (itemId: string) => {
    setActiveItemId(itemId);
    setRailTab('notes');
  };

  const handleJumpToRequest = (itemId: string) => {
    if (!review) return;
    const item = review.items.find((i) => i.id === itemId);
    const sourceId = item ? getItemSourceId(item) : 'request';
    setActiveItemId(itemId);
    setScrollTarget({ sourceId, itemId, nonce: Date.now() });
  };

  const handleJumpToProposalQuote = (sourceId: string, start: number, end: number) => {
    setScrollTarget({ sourceId, start, end, nonce: Date.now() });
  };

  const handleOpenReplyComposer = useCallback(() => {
    if (view !== 'workspace' || !review) {
      scrollToSectionId('after-the-first-reply');
      return;
    }
    setComposerOpen(true);
    setComposerError(null);
    setComposerFocusId((prev) => prev + 1);
    requestAnimationFrame(() => {
      composerAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, [view, review]);

  const handleOpenConflictsNav = useCallback(() => {
    if (view !== 'workspace' || !review) {
      scrollToSectionId('tile-conflicts');
      return;
    }
    setRailTab('notes');
    const hasOpen = (review.conflicts ?? []).some((c) => c.status === 'open');
    if (!hasOpen) {
      if (emptyConflictsTimerRef.current !== null) {
        window.clearTimeout(emptyConflictsTimerRef.current);
      }
      setEmptyConflictsNotice(true);
      emptyConflictsTimerRef.current = window.setTimeout(() => {
        setEmptyConflictsNotice(false);
      }, 4000);
      requestAnimationFrame(() => {
        notesAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      return;
    }
    setEmptyConflictsNotice(false);
    requestAnimationFrame(() => {
      document.getElementById('notes-conflicts-group')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }, [view, review]);

  const handleOpenScopeNav = useCallback(() => {
    if (view !== 'workspace' || !review) {
      scrollToSectionId('tile-scope-lock');
      return;
    }
    setRailTab('scope');
    requestAnimationFrame(() => {
      notesAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, [view, review]);

  const handleCancelFollowupLoading = () => {
    followupAbortRef.current?.abort();
    followupAbortRef.current = null;
    setComposerLoading(false);
    setAnnouncement('Cancelled reading the reply.');
  };

  const handleCompareReply = async () => {
    if (!review || composerLoading) return;
    const replyText = composerText.trim();
    const existingReplies = getReplySources(review);

    if (!replyText) {
      setComposerError({ message: 'Paste the client reply before comparing.' });
      return;
    }
    if (replyText.length > MAX_REPLY_CHARS) {
      setComposerError({
        message: `Shorten the reply to ${MAX_REPLY_CHARS.toLocaleString('en-US')} characters or fewer.`,
      });
      return;
    }
    if (existingReplies.length >= MAX_REPLIES) {
      setComposerError({
        message: `You have reached the limit of ${MAX_REPLIES} replies for this request.`,
      });
      return;
    }

    followupAbortRef.current?.abort();
    const controller = new AbortController();
    followupAbortRef.current = controller;

    setComposerError(null);
    setComposerLoading(true);
    setAnnouncement('Reading the reply');

    const compactItems = review.items.slice(0, MAX_FOLLOWUP_ITEMS).map((item) => ({
      id: item.id,
      topic: item.topic,
      status: item.status,
      label: item.label.slice(0, 140),
      quote: item.quote ? item.quote.slice(0, 300) : null,
      sourceId: getItemSourceId(item),
    }));

    try {
      const response = await fetch('/api/followup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          originalText: review.requestText,
          newText: replyText,
          items: compactItems,
          replies: existingReplies.map((r) => r.text),
        }),
      });

      const parsed = await parseJsonResponse<FollowupResponse>(response);

      if (!response.ok) {
        const message = buildHttpErrorMessage({
          status: response.status,
          payload: parsed.ok ? parsed.data : null,
          response,
          baseMessage: 'Could not compare this reply right now. Please try again.',
        });
        setComposerError({ message, canRetry: response.status >= 429 || response.status >= 500 });
        return;
      }

      if (!parsed.ok || !Array.isArray(parsed.data.updates) || !Array.isArray(parsed.data.newItems)) {
        setComposerError({
          message: formatApiErrorMessage(
            'Could not compare this reply right now. Please try again.',
            'E-BAD',
            response.headers.get('x-request-id')
          ),
          canRetry: true,
        });
        return;
      }

      const data = parsed.data;
      const nextReplyNum = existingReplies.length + 1;
      const newSourceId = `reply-${nextReplyNum}`;
      const newSourceLabel = `Reply ${nextReplyNum}`;
      const newSource: ReviewSource = {
        id: newSourceId,
        kind: 'reply',
        label: newSourceLabel,
        text: replyText,
        addedAt: Date.now(),
      };

      const rekeyProposal = (p: FollowupProposal): FollowupProposal => ({
        ...p,
        sourceId: newSourceId,
      });
      const proposals: FollowupProposal[] = [
        ...data.updates.map(rekeyProposal),
        ...data.newItems.map(rekeyProposal),
      ];

      setReview((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sources: [...getReviewSources(prev), newSource],
        };
      });

      setPendingFollowup({
        sourceId: newSourceId,
        sourceLabel: newSourceLabel,
        proposals,
        droppedCount: data.droppedCount ?? 0,
        partial: Boolean(data.partial),
        partialReason: data.partialReason,
        conflicts: Array.isArray(data.conflicts) ? data.conflicts : [],
      });

      setComposerOpen(false);
      setComposerText('');
      setComposerError(null);
      setRailTab('notes');
      setAnnouncement(
        proposals.length > 0
          ? `${proposals.length} suggested ${proposals.length === 1 ? 'change' : 'changes'} from ${newSourceLabel}`
          : `${newSourceLabel} added. No new changes suggested.`
      );
      requestAnimationFrame(() => {
        notesAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setComposerError({
        message: formatApiErrorMessage(
          'Network error while reading the reply. Check your connection and try again.',
          'E-NET'
        ),
        canRetry: true,
      });
    } finally {
      if (followupAbortRef.current === controller) {
        followupAbortRef.current = null;
      }
      setComposerLoading(false);
    }
  };

  const applyProposalToItems = (
    currentItems: ReviewItem[],
    proposal: FollowupProposal,
    now: number
  ): ReviewItem[] => {
    if (proposal.kind === 'update') {
      return currentItems.map((item) => {
        if (item.id !== proposal.itemId) return item;
        const entry: ItemHistoryEntry = {
          at: now,
          from: item.status,
          to: proposal.toStatus,
          sourceId: proposal.sourceId,
          quote: proposal.quote,
          by: 'model',
        };
        return {
          ...item,
          status: proposal.toStatus,
          label: proposal.label || item.label,
          quote: proposal.quote,
          start: proposal.start,
          end: proposal.end,
          sourceId: proposal.sourceId,
          reason: proposal.reason,
          history: [...(item.history ?? []), entry],
        };
      });
    }

    const newItem: ReviewItem = {
      id: `followup-${now}-${Math.random().toString(36).slice(2, 7)}`,
      status: proposal.status,
      category: proposal.category,
      label: proposal.label,
      quote: proposal.quote,
      start: proposal.start,
      end: proposal.end,
      reason: proposal.reason,
      topic: proposal.topic,
      origin: 'model',
      sourceId: proposal.sourceId,
      history: [
        {
          at: now,
          from: null,
          to: proposal.status,
          sourceId: proposal.sourceId,
          quote: proposal.quote,
          by: 'model',
        },
      ],
    };
    return [...currentItems, newItem];
  };

  const scheduleApprovalUndo = (snapshot: ApprovalUndoSnapshot) => {
    if (approvalUndoTimerRef.current !== null) window.clearTimeout(approvalUndoTimerRef.current);
    setApprovalUndo(snapshot);
    approvalUndoTimerRef.current = window.setTimeout(() => {
      setApprovalUndo(null);
    }, 6000);
  };

  const mergeApprovedFollowupConflicts = (
    currentReview: ReviewResult,
    approvedProposals: FollowupProposal[],
    pendingConflicts: ReviewConflict[] | undefined,
    sourceLabel: string
  ): {
    nextConflicts: ReviewConflict[];
    addedQuestions: AskQuestionState[];
    suggestedClose: { conflictId: string; label: string } | null;
  } => {
    const existing = currentReview.conflicts ?? [];
    const nextConflicts = [...existing];
    const addedQuestions: AskQuestionState[] = [];

    for (const c of pendingConflicts ?? []) {
      const touchesApproved = approvedProposals.some(
        (p) =>
          p.topic === c.topic &&
          (p.kind === 'update' ? p.isContradiction : true)
      );
      if (!touchesApproved) continue;
      if (nextConflicts.some((ex) => ex.id === c.id)) continue;
      nextConflicts.push(c);
      addedQuestions.push({
        id: c.questionId,
        text: buildConflictQuestionText(c.a.quote, c.b.quote),
        priority: 1,
        topic: c.topic,
        itemIds: [],
        selected: true,
        edited: false,
        fromConflict: true,
      });
    }

    // If an approved follow-up update settled a topic that already has an open conflict,
    // offer a one-click "Close this conflict" suggestion.
    let suggestedClose: { conflictId: string; label: string } | null = null;
    for (const p of approvedProposals) {
      if (p.kind === 'update' && p.toStatus === 'confirmed') {
        const match = existing.find((c) => c.status === 'open' && c.topic === p.topic);
        if (match) {
          suggestedClose = { conflictId: match.id, label: sourceLabel };
          break;
        }
      }
    }

    return { nextConflicts, addedQuestions, suggestedClose };
  };

  const handleApproveProposal = (proposal: FollowupProposal) => {
    if (!review || !pendingFollowup) return;
    const snapshot: ApprovalUndoSnapshot = {
      label: `Approved: ${proposal.label}`,
      review,
      checklist,
      pendingFollowup,
    };
    const nextItems = sortReviewItems(applyProposalToItems(review.items, proposal, Date.now()));
    const remaining = pendingFollowup.proposals.filter((p) => p.id !== proposal.id);
    const { nextConflicts, addedQuestions, suggestedClose } = mergeApprovedFollowupConflicts(
      review,
      [proposal],
      pendingFollowup.conflicts,
      pendingFollowup.sourceLabel
    );

    setReview({ ...review, items: nextItems, conflicts: nextConflicts });
    if (addedQuestions.length > 0) {
      setAskQuestions((prev) => {
        const ids = new Set(prev.map((q) => q.id));
        return [...addedQuestions.filter((q) => !ids.has(q.id)), ...prev];
      });
    }
    if (suggestedClose) {
      setCloseConflictSuggestion(suggestedClose);
    }
    setChecklist((prev) => syncChecklistWithItems(prev, nextItems));
    setPendingFollowup(remaining.length > 0 ? { ...pendingFollowup, proposals: remaining } : null);
    scheduleApprovalUndo(snapshot);
    setAnnouncement(`Approved change: ${proposal.label}. Undo available for 6 seconds.`);
  };

  const handleSkipProposal = (proposalId: string) => {
    if (!pendingFollowup) return;
    const remaining = pendingFollowup.proposals.filter((p) => p.id !== proposalId);
    setPendingFollowup(remaining.length > 0 ? { ...pendingFollowup, proposals: remaining } : null);
  };

  const handleApproveAllProposals = () => {
    if (!review || !pendingFollowup || pendingFollowup.proposals.length === 0) return;
    const count = pendingFollowup.proposals.length;
    const snapshot: ApprovalUndoSnapshot = {
      label: `Approved ${count} ${count === 1 ? 'change' : 'changes'}.`,
      review,
      checklist,
      pendingFollowup,
    };
    const now = Date.now();
    let nextItems = review.items;
    pendingFollowup.proposals.forEach((proposal, idx) => {
      nextItems = applyProposalToItems(nextItems, proposal, now + idx);
    });
    const sorted = sortReviewItems(nextItems);
    const { nextConflicts, addedQuestions, suggestedClose } = mergeApprovedFollowupConflicts(
      review,
      pendingFollowup.proposals,
      pendingFollowup.conflicts,
      pendingFollowup.sourceLabel
    );

    setReview({ ...review, items: sorted, conflicts: nextConflicts });
    if (addedQuestions.length > 0) {
      setAskQuestions((prev) => {
        const ids = new Set(prev.map((q) => q.id));
        return [...addedQuestions.filter((q) => !ids.has(q.id)), ...prev];
      });
    }
    if (suggestedClose) {
      setCloseConflictSuggestion(suggestedClose);
    }
    setChecklist((prev) => syncChecklistWithItems(prev, sorted));
    setPendingFollowup(null);
    scheduleApprovalUndo(snapshot);
    setAnnouncement(`Approved ${count} changes. Undo available for 6 seconds.`);
  };

  const handleUndoApproval = () => {
    if (!approvalUndo) return;
    if (approvalUndoTimerRef.current !== null) window.clearTimeout(approvalUndoTimerRef.current);
    setReview(approvalUndo.review);
    setChecklist(approvalUndo.checklist);
    setPendingFollowup(approvalUndo.pendingFollowup);
    setApprovalUndo(null);
    setAnnouncement('Undid last approved change.');
  };

  const handleSelectTopic = (topic: DecisionTopic) => {
    setFilter((prev) =>
      prev.kind === 'topic' && prev.topic === topic
        ? { kind: 'all' }
        : { kind: 'topic', topic }
    );
    setRailTab('notes');
    notesAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleCreateUserAnnotation = (
    start: number,
    end: number,
    status: 'confirmed' | 'unclear',
    sourceId = 'request'
  ) => {
    if (!review) return;
    const sources = getReviewSources(review);
    const targetSource = sources.find((s) => s.id === sourceId) ?? sources[0];
    const baseItem = createUserItem({
      requestText: targetSource.text,
      start,
      end,
      status,
    });
    const newItem: ReviewItem = {
      ...baseItem,
      sourceId: targetSource.id,
      history: [
        {
          at: Date.now(),
          from: null,
          to: status,
          sourceId: targetSource.id,
          quote: baseItem.quote,
          by: 'user',
        },
      ],
    };
    const nextItems = sortReviewItems([...review.items, newItem]);
    setReview({ ...review, items: nextItems });
    setChecklist((prev) => syncChecklistWithItems(prev, nextItems));
    setActiveItemId(newItem.id);
    setFilter({ kind: 'all' });
    setAnnouncement(`Added ${status} note: ${humanizeNoteLabel(newItem)}`);
  };

  const handleChangeStatus = (itemId: string, nextStatus: ItemStatus) => {
    if (!review) return;
    const now = Date.now();
    const updated = sortReviewItems(
      review.items.map((item) => {
        if (item.id !== itemId) return item;
        const reason =
          nextStatus === 'unclear' && !item.reason
            ? 'Marked as needing clarification.'
            : nextStatus === 'missing' && !item.reason
              ? 'Marked as missing from the request.'
              : item.reason;
        const entry: ItemHistoryEntry = {
          at: now,
          from: item.status,
          to: nextStatus,
          sourceId: getItemSourceId(item),
          quote: nextStatus === 'missing' ? null : item.quote,
          by: 'user',
        };
        return {
          ...item,
          status: nextStatus,
          reason,
          edited: true,
          quote: nextStatus === 'missing' ? null : item.quote,
          start: nextStatus === 'missing' ? null : item.start,
          end: nextStatus === 'missing' ? null : item.end,
          history: [...(item.history ?? []), entry],
        };
      })
    );
    setReview({ ...review, items: updated });
    setChecklist((prev) => syncChecklistWithItems(prev, updated));
  };

  const handleUpdateLabel = (itemId: string, nextLabel: string) => {
    if (!review) return;
    const updated = review.items.map((item) =>
      item.id === itemId ? { ...item, label: nextLabel, edited: true } : item
    );
    setReview({ ...review, items: updated });
    setChecklist((prev) => syncChecklistWithItems(prev, updated));
  };

  const handleRemoveItem = (itemId: string) => {
    if (!review) return;
    const idx = review.items.findIndex((i) => i.id === itemId);
    if (idx < 0) return;
    const removed = review.items[idx];
    const updated = review.items.filter((item) => item.id !== itemId);
    setReview({ ...review, items: updated });
    setChecklist((prev) => syncChecklistWithItems(prev, updated));
    if (activeItemId === itemId) setActiveItemId(null);
    if (hoveredItemId === itemId) setHoveredItemId(null);

    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    setRemovedUndo({ item: removed, index: idx });
    undoTimerRef.current = window.setTimeout(() => {
      setRemovedUndo(null);
    }, 6000);
    setAnnouncement(`Removed ${humanizeNoteLabel(removed)}. Undo available for 6 seconds.`);
  };

  const handleUndoRemove = () => {
    if (!review || !removedUndo) return;
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    const nextItems = [...review.items];
    const insertAt = Math.min(removedUndo.index, nextItems.length);
    nextItems.splice(insertAt, 0, removedUndo.item);
    setReview({ ...review, items: nextItems });
    setChecklist((prev) => syncChecklistWithItems(prev, nextItems));
    setActiveItemId(removedUndo.item.id);
    setRemovedUndo(null);
  };

  const handleEditBriefField = (key: BriefFieldKey, value: string) => {
    setBriefOverrides((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetBriefField = (key: BriefFieldKey) => {
    setBriefOverrides((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleToggleChecklist = (id: string) => {
    setChecklist((prev) =>
      prev.map((row) => (row.id === id ? { ...row, checked: !row.checked } : row))
    );
  };

  const handleUpdateChecklistText = (id: string, textValue: string) => {
    setChecklist((prev) =>
      prev.map((row) => (row.id === id ? { ...row, text: textValue, edited: true } : row))
    );
  };

  const handleAddChecklistItem = (textValue: string) => {
    setChecklist((prev) => [
      ...prev,
      {
        id: `chk-user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: textValue,
        checked: false,
        origin: 'user',
        edited: true,
      },
    ]);
  };

  const handleRemoveChecklistItem = (id: string) => {
    setChecklist((prev) => prev.filter((row) => row.id !== id));
  };

  const handleToggleAskQuestion = (id: string) => {
    setAskQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, selected: !q.selected } : q))
    );
  };

  const handleUpdateAskQuestionText = (id: string, textValue: string) => {
    setAskQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, text: textValue, edited: true } : q))
    );
  };

  const handleResolveConflict = (conflictId: string) => {
    if (!review) return;
    const target = (review.conflicts ?? []).find((c) => c.id === conflictId);
    if (!target) return;
    const nextConflicts = (review.conflicts ?? []).map((c) =>
      c.id === conflictId ? { ...c, status: 'resolved' as const } : c
    );
    const nextItems = review.items.map((item) =>
      item.conflictId === conflictId ? { ...item, resolvedByUser: true } : item
    );
    setReview({ ...review, conflicts: nextConflicts, items: nextItems });
    setAskQuestions((prev) => prev.filter((q) => q.id !== target.questionId));
    if (closeConflictSuggestion?.conflictId === conflictId) {
      setCloseConflictSuggestion(null);
    }
    if (activeConflictId === conflictId) {
      setActiveConflictId(null);
    }
    setAnnouncement('Conflict marked as resolved.');
  };

  const handleDismissConflict = (conflictId: string) => {
    if (!review) return;
    const target = (review.conflicts ?? []).find((c) => c.id === conflictId);
    if (!target) return;
    const prevMap = target.previousItemStatuses ?? {};
    const nextConflicts = (review.conflicts ?? []).map((c) =>
      c.id === conflictId ? { ...c, status: 'dismissed' as const } : c
    );
    const nextItems = sortReviewItems(
      review.items.map((item) => {
        if (item.conflictId !== conflictId && !(item.id in prevMap)) return item;
        const restoredStatus = prevMap[item.id] ?? item.status;
        return {
          ...item,
          status: restoredStatus,
          conflictId: undefined,
          reason:
            item.reason === 'Conflicts with another statement'
              ? restoredStatus === 'confirmed'
                ? 'Stated directly in the request.'
                : item.reason
              : item.reason,
        };
      })
    );
    setReview({ ...review, conflicts: nextConflicts, items: nextItems });
    setChecklist((prev) => syncChecklistWithItems(prev, nextItems));
    setAskQuestions((prev) => prev.filter((q) => q.id !== target.questionId));
    if (closeConflictSuggestion?.conflictId === conflictId) {
      setCloseConflictSuggestion(null);
    }
    if (activeConflictId === conflictId) {
      setActiveConflictId(null);
    }
    setAnnouncement('Conflict dismissed and previous statuses restored.');
  };

  const handleLockScope = (options: {
    includeWording: boolean;
    format: MessageFormat;
    includePending: boolean;
  }) => {
    if (!review) return;
    const nextScope = createNextScopeVersion({
      existingScope: review.scope,
      items: review.items,
      conflicts: review.conflicts,
      includeWording: options.includeWording,
      format: options.format,
      includePending: options.includePending,
    });
    if (!nextScope) return;
    setReview({ ...review, scope: nextScope });
    const latest = getLatestScopeVersion(nextScope);
    if (latest) {
      setAnnouncement(`Scope v${latest.version} locked.`);
    }
  };

  const handleToggleClientConfirmed = (version: number, confirmed: boolean) => {
    if (!review || !review.scope) return;
    const nextVersions = review.scope.versions.map((ver) =>
      ver.version === version
        ? { ...ver, clientConfirmedAt: confirmed ? Date.now() : null }
        : ver
    );
    setReview({
      ...review,
      scope: {
        ...review.scope,
        versions: nextVersions,
      },
    });
  };

  const handleCheckScope = async () => {
    if (!review || scopeCheckLoading) return;
    const latest = getLatestScopeVersion(review.scope);
    if (!latest) {
      setScopeCheckError({
        message: 'Lock the scope first. Then you can check any new request against it.',
      });
      return;
    }

    const candidate = scopeCheckText.trim();
    if (!candidate) {
      setScopeCheckError({
        message: 'Paste a message from the client before checking against scope.',
      });
      return;
    }
    if (candidate.length > MAX_SCOPE_CHECK_CHARS) {
      setScopeCheckError({
        message: `Shorten the message to ${MAX_SCOPE_CHECK_CHARS.toLocaleString('en-US')} characters or fewer.`,
      });
      return;
    }

    scopeCheckAbortRef.current?.abort();
    const controller = new AbortController();
    scopeCheckAbortRef.current = controller;

    setScopeCheckError(null);
    setScopeCheckLoading(true);
    setAnnouncement('Checking message against locked scope');

    try {
      const response = await fetch('/api/scope-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          newText: candidate,
          lockedItems: latest.items.map((item) => ({
            id: item.id,
            label: item.label,
            topic: item.topic,
            quote: item.quote,
          })),
        }),
      });

      const parsed = await parseJsonResponse<ScopeCheckResponse>(response);
      if (!response.ok) {
        const message = buildHttpErrorMessage({
          status: response.status,
          payload: parsed.ok ? parsed.data : null,
          response,
          baseMessage: 'Could not check this message against scope right now. Please try again.',
        });
        setScopeCheckError({
          message,
          canRetry: response.status >= 429 || response.status >= 500,
        });
        return;
      }

      if (!parsed.ok || !Array.isArray(parsed.data.items)) {
        setScopeCheckError({
          message: formatApiErrorMessage(
            'Could not check this message against scope right now. Please try again.',
            'E-BAD',
            response.headers.get('x-request-id')
          ),
          canRetry: true,
        });
        return;
      }

      const data = parsed.data;
      setLastScopeCheck({
        newText: candidate,
        version: latest.version,
        checkedAt: Date.now(),
        items: Array.isArray(data.items) ? data.items : [],
        leftOutIds: [],
        partial: Boolean(data.partial),
        partialReason: data.partialReason,
      });
      setAnnouncement(
        data.items.length > 0
          ? `Found ${data.items.length} ${data.items.length === 1 ? 'ask' : 'asks'} checked against Scope v${latest.version}.`
          : 'No asks found in this message.'
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setScopeCheckError({
        message: formatApiErrorMessage(
          'Network error while checking against scope. Check your connection and try again.',
          'E-NET'
        ),
        canRetry: true,
      });
    } finally {
      if (scopeCheckAbortRef.current === controller) {
        scopeCheckAbortRef.current = null;
      }
      setScopeCheckLoading(false);
    }
  };

  const handleAddPendingScopeItem = (item: ScopeCheckItem, sourceText: string) => {
    if (!review) return;
    const scope = review.scope ?? emptyReviewScope();
    if (scope.pending.some((p) => p.label.toLowerCase() === item.ask.toLowerCase())) {
      return;
    }
    setReview({
      ...review,
      scope: {
        ...scope,
        pending: [
          ...scope.pending,
          {
            label: item.ask,
            topic: item.topic,
            quote: item.quote,
            sourceText,
          },
        ],
      },
    });
  };

  const handleRemovePendingScopeItem = (label: string) => {
    if (!review || !review.scope) return;
    setReview({
      ...review,
      scope: {
        ...review.scope,
        pending: review.scope.pending.filter(
          (p) => p.label.toLowerCase() !== label.toLowerCase()
        ),
      },
    });
  };

  const handleToggleLeftOutScopeCheck = (itemId: string) => {
    setLastScopeCheck((prev) => {
      if (!prev) return prev;
      const set = new Set(prev.leftOutIds);
      if (set.has(itemId)) set.delete(itemId);
      else set.add(itemId);
      return { ...prev, leftOutIds: Array.from(set) };
    });
  };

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

  const openQuestionCount = useMemo(() => {
    if (!review) return 0;
    return askQuestions.filter((q) => !isQuestionResolved(q, review.items)).length;
  }, [review, askQuestions]);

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

  const showWorkspaceShell = view === 'loading' || (view === 'workspace' && review !== null);

  // Track when the hero leaves the viewport so Header fades in the "Try it" pill.
  useEffect(() => {
    if (showWorkspaceShell) {
      setHeroExited(false);
      return;
    }
    const hero = document.getElementById('hero-intake');
    if (!hero) return;

    if (typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          setHeroExited(!entry.isIntersecting && entry.boundingClientRect.top < 0);
        },
        { threshold: 0, rootMargin: '-72px 0px 0px 0px' }
      );
      observer.observe(hero);
      return () => observer.disconnect();
    }

    const onScroll = () => {
      setHeroExited(hero.getBoundingClientRect().bottom <= 72);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [showWorkspaceShell]);

  // Keep document title and meta description in sync with the active route.
  useEffect(() => {
    syncDocumentMeta(route);
  }, [route]);

  const focusHeadingForRoute = useCallback(
    (targetRoute: AppRoute) => {
      const idMap: Record<AppRoute, string> = {
        tool: showWorkspaceShell ? 'workspace-verdict-heading' : '',
        organizers: 'organizers-heading',
        about: 'about-heading',
        contact: 'contact-heading',
        privacy: 'privacy-heading',
        terms: 'terms-heading',
        'not-found': 'not-found-heading',
      };
      const targetId = idMap[targetRoute];
      if (targetId) {
        document.getElementById(targetId)?.focus({ preventScroll: true });
      } else {
        organizersBtnRef.current?.focus({ preventScroll: true });
      }
    },
    [showWorkspaceShell]
  );

  const navigateRoute = useCallback(
    (
      nextRoute: AppRoute,
      options?: {
        push?: boolean;
        sourceEl?: HTMLElement | null;
        afterNavigate?: () => void;
      }
    ) => {
      if (routeTransitioningRef.current) return;
      const shouldPush = options?.push !== false;

      if (nextRoute === route) {
        options?.afterNavigate?.();
        return;
      }

      if (route === 'tool' && nextRoute !== 'tool') {
        savedToolScrollYRef.current = window.scrollY;
      }

      const useCircular = route === 'organizers' || nextRoute === 'organizers';
      const direction = nextRoute === 'organizers' ? 'open' : 'close';
      const applyRoute = () => {
        if (shouldPush && nextRoute !== 'not-found') {
          const targetPath = ROUTE_PATHS[nextRoute];
          if (window.location.pathname !== targetPath) {
            window.history.pushState({ route: nextRoute }, '', targetPath);
          }
        }
        setRoute(nextRoute);
        syncDocumentMeta(nextRoute);
        if (nextRoute === 'tool') {
          window.scrollTo({ top: savedToolScrollYRef.current, behavior: 'auto' });
        } else {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
      };

      const finishFocus = () => {
        routeTransitioningRef.current = false;
        if (options?.afterNavigate) {
          options.afterNavigate();
          return;
        }
        requestAnimationFrame(() => focusHeadingForRoute(nextRoute));
      };

      if (!useCircular) {
        applyRoute();
        finishFocus();
        return;
      }

      routeTransitioningRef.current = true;
      const started = runCircularRouteTransition({
        direction,
        sourceEl: options?.sourceEl,
        fallbackEl: organizersBtnRef.current,
        onUpdate: applyRoute,
        onDone: finishFocus,
      });

      if (!started) {
        routeTransitioningRef.current = false;
      }
    },
    [route, focusHeadingForRoute]
  );

  // Sync with browser Back / Forward buttons.
  useEffect(() => {
    const onPopState = () => {
      const next = getRouteFromPathname(window.location.pathname);
      if (next !== route) {
        navigateRoute(next, { push: false });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [route, navigateRoute]);

  const handleToggleOrganizers = useCallback(
    (sourceEl?: HTMLElement | null) => {
      navigateRoute(route === 'organizers' ? 'tool' : 'organizers', { sourceEl });
    },
    [navigateRoute, route]
  );

  const handleTryToolFromOrganizers = useCallback(
    (sampleText?: string) => {
      if (sampleText) {
        setText(sampleText);
        setError(null);
        setView('intake');
        savedToolScrollYRef.current = 0;
      }
      navigateRoute('tool', {
        sourceEl: organizersBtnRef.current,
        afterNavigate: () => {
          if (sampleText || !showWorkspaceShell) {
            scrollToTopAndFocusInput();
          } else {
            requestAnimationFrame(() => {
              document.getElementById('workspace-verdict-heading')?.focus();
            });
          }
        },
      });
    },
    [navigateRoute, showWorkspaceShell]
  );

  const handleNavigateHomeFromOrganizers = useCallback(
    (
      sourceEl?: HTMLElement | null,
      targetSection?: 'hero-intake' | 'how-it-works' | 'what-you-get' | 'after-the-first-reply' | 'trust'
    ) => {
      if (targetSection === 'hero-intake') {
        savedToolScrollYRef.current = 0;
      }
      navigateRoute('tool', {
        sourceEl,
        afterNavigate: () => {
          if (showWorkspaceShell) {
            window.scrollTo({ top: 0, behavior: 'auto' });
            requestAnimationFrame(() => {
              document.getElementById('workspace-verdict-heading')?.focus({ preventScroll: true });
            });
          } else if (targetSection === 'hero-intake') {
            scrollToTopAndFocusInput();
          } else if (targetSection) {
            window.setTimeout(() => scrollToSectionId(targetSection), 60);
          }
        },
      });
    },
    [navigateRoute, showWorkspaceShell]
  );

  const handleNavigatePage = useCallback(
    (
      targetRoute: Exclude<AppRoute, 'not-found'>,
      options?: { sourceEl?: HTMLElement | null; sectionId?: string }
    ) => {
      const sectionId = options?.sectionId;
      if (targetRoute === 'tool' && sectionId) {
        if (sectionId === 'hero-intake') {
          savedToolScrollYRef.current = 0;
        }
        if (route === 'tool') {
          if (showWorkspaceShell) {
            requestAnimationFrame(() => {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              document.getElementById('workspace-verdict-heading')?.focus({ preventScroll: true });
            });
          } else if (sectionId === 'hero-intake') {
            scrollToTopAndFocusInput();
          } else {
            scrollToSectionId(sectionId);
          }
          return;
        }
        navigateRoute('tool', {
          sourceEl: options?.sourceEl,
          afterNavigate: () => {
            if (showWorkspaceShell) {
              window.scrollTo({ top: 0, behavior: 'auto' });
              requestAnimationFrame(() => {
                document.getElementById('workspace-verdict-heading')?.focus({ preventScroll: true });
              });
            } else if (sectionId === 'hero-intake') {
              scrollToTopAndFocusInput();
            } else {
              window.setTimeout(() => scrollToSectionId(sectionId), 60);
            }
          },
        });
        return;
      }

      navigateRoute(targetRoute, { sourceEl: options?.sourceEl });
    },
    [navigateRoute, route, showWorkspaceShell]
  );

  const isOrganizersPage = route === 'organizers';
  const isToolPage = route === 'tool';

  return (
    <div id="app-shell" className="min-h-screen flex flex-col bg-canvas text-ink">
      <div id="top" className="relative min-h-screen flex flex-col bg-canvas text-ink">
        {isToolPage && !showWorkspaceShell && (
          <Suspense fallback={null}>
            <HomeShaderBackground theme={theme} />
          </Suspense>
        )}
        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </div>

      <Header
        showNewRequest={isToolPage && view === 'workspace'}
        onNewRequest={handleNewRequest}
        onOpenHowItDecides={() => setHowOpen(true)}
        onOpenFollowupComposer={handleOpenReplyComposer}
        onOpenConflicts={handleOpenConflictsNav}
        onOpenScope={handleOpenScopeNav}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        scrolled={scrolled}
        showTryIt={isToolPage && !showWorkspaceShell && heroExited}
        onTryIt={scrollToTopAndFocusInput}
        isOrganizersPage={isOrganizersPage}
        activeRoute={route}
        onNavigateRoute={handleNavigatePage}
        onToggleOrganizers={handleToggleOrganizers}
        onNavigateHomeFromOrganizers={handleNavigateHomeFromOrganizers}
        organizersBtnRef={organizersBtnRef}
      />

      {route !== 'tool' ? (
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center bg-canvas text-ink-3 text-sm pt-[88px]">
              Loading...
            </div>
          }
        >
          {route === 'organizers' ? (
            <Organizers
              onTryTool={handleTryToolFromOrganizers}
              onNavigate={handleNavigatePage}
              onOpenHowItDecides={() => setHowOpen(true)}
              theme={theme}
              onToggleTheme={handleToggleTheme}
            />
          ) : route === 'about' ? (
            <About
              onNavigate={handleNavigatePage}
              onOpenHowItDecides={() => setHowOpen(true)}
              theme={theme}
              onToggleTheme={handleToggleTheme}
            />
          ) : route === 'contact' ? (
            <Contact
              onNavigate={handleNavigatePage}
              onOpenHowItDecides={() => setHowOpen(true)}
              theme={theme}
              onToggleTheme={handleToggleTheme}
            />
          ) : route === 'privacy' ? (
            <Privacy
              onNavigate={handleNavigatePage}
              onOpenHowItDecides={() => setHowOpen(true)}
              theme={theme}
              onToggleTheme={handleToggleTheme}
            />
          ) : route === 'terms' ? (
            <Terms
              onNavigate={handleNavigatePage}
              onOpenHowItDecides={() => setHowOpen(true)}
              theme={theme}
              onToggleTheme={handleToggleTheme}
            />
          ) : (
            <NotFound
              onNavigate={handleNavigatePage}
              onOpenHowItDecides={() => setHowOpen(true)}
              theme={theme}
              onToggleTheme={handleToggleTheme}
            />
          )}
        </Suspense>
      ) : (
      <>
      <main className="relative flex-1 w-full pt-[88px]" aria-busy={view === 'loading'}>
        {!showWorkspaceShell ? (
          <>
            <IntakeView
              text={text}
              onTextChange={(value) => {
                setText(value);
                if (error) setError(null);
              }}
              onSubmit={submitReview}
              isLoading={false}
              error={error}
              onRetry={() => submitReview()}
            />
            <LandingSections
              theme={theme}
              onToggleTheme={handleToggleTheme}
              onOpenHowItDecides={() => setHowOpen(true)}
              onNavigate={handleNavigatePage}
            />
          </>
        ) : (
          <section className="w-full max-w-[1280px] mx-auto px-4 sm:px-8 lg:px-12 pt-6 sm:pt-8 pb-12">
            {/*
              Mobile order: Verdict (1) -> Paper (2) -> Decisions 2-col (3) -> Notes (4)
              Desktop order: Row 1 Verdict, Row 2 [Paper sticky 7 cols | Notes 5 cols] inside its own grid box, Row 3 Decisions 4x3
            */}
            <div className="flex flex-col gap-6 lg:gap-8">
              {/* Row 1: Full-width Verdict bento tile */}
              <div className="order-1">
                {view === 'loading' ? (
                  <div className="card-surface rounded-[24px] p-6 sm:p-8 space-y-3">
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
                      isRerunning={isRerunning}
                      questionCount={openQuestionCount}
                      latestReplyLabel={latestReplyLabel}
                      onOpenAsk={() => {
                        setRailTab('ask');
                        notesAnchorRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'nearest',
                        });
                      }}
                      onPrimaryAction={() => {
                        setFilter((prev) =>
                          prev.kind === verdict.ctaMode
                            ? { kind: 'all' }
                            : { kind: verdict.ctaMode }
                        );
                        setRailTab('notes');
                        notesAnchorRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'nearest',
                        });
                      }}
                      onRunAgain={() => submitReview(review.requestText, { keepWorkspace: true })}
                    />
                  )
                )}
              </div>

              {/* Row 2 on desktop: real grid container scopes lg:sticky Paper strictly to this row */}
              <div className="contents lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start lg:order-2">
                {/* Paper: Mobile #2, Desktop Row 2 left 7 cols (sticky within Row 2 only) */}
                <div className="order-2 lg:order-none lg:col-span-7 lg:sticky lg:top-[88px] min-w-0 space-y-4">
                  <AnnotatedPaper
                    requestText={review ? review.requestText : text}
                    sources={review ? reviewSources : undefined}
                    items={review ? review.items : []}
                    conflicts={review ? review.conflicts : undefined}
                    activeConflictId={activeConflictId}
                    onHoverConflict={setActiveConflictId}
                    onSelectConflict={(conflictId) => {
                      setActiveConflictId(conflictId);
                      setRailTab('notes');
                      requestAnimationFrame(() => {
                        document
                          .querySelector(`[data-conflict-id="${conflictId}"]`)
                          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      });
                    }}
                    isLoading={view === 'loading'}
                    matchingItemIds={matchingItemIds}
                    activeItemId={activeItemId}
                    hoveredItemId={hoveredItemId}
                    onSelectMark={handleSelectMark}
                    onHoverMark={setHoveredItemId}
                    onSelectMissingTopic={handleSelectTopic}
                    onCreateUserAnnotation={handleCreateUserAnnotation}
                    scrollToItemId={scrollToItemId}
                    scrollTarget={scrollTarget}
                    onScrollHandled={() => {
                      setScrollToItemId(null);
                      setScrollTarget(null);
                    }}
                    onOpenReplyComposer={view === 'workspace' ? handleOpenReplyComposer : undefined}
                    replyComposerOpen={composerOpen}
                    replyComposerDisabled={replySources.length >= MAX_REPLIES}
                  />

                  {view === 'workspace' && composerOpen && (
                    <div ref={composerAnchorRef}>
                      <Suspense fallback={null}>
                        <ReplyComposer
                          open={composerOpen}
                          replyNumber={replySources.length + 1}
                          replyCount={replySources.length}
                          text={composerText}
                          onTextChange={(val) => {
                            setComposerText(val);
                            if (composerError) setComposerError(null);
                          }}
                          isLoading={composerLoading}
                          error={composerError}
                          onCompare={handleCompareReply}
                          onCancelLoading={handleCancelFollowupLoading}
                          onClose={() => {
                            setComposerOpen(false);
                            setComposerError(null);
                          }}
                          focusRequestId={composerFocusId}
                        />
                      </Suspense>
                    </div>
                  )}
                </div>

                {/* Notes rail: Mobile #4, Desktop Row 2 right 5 cols */}
                <div
                  ref={notesAnchorRef}
                  className="order-4 lg:order-none lg:col-span-5 min-w-0"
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
                        onFocusConflict={setActiveConflictId}
                        onResolveConflict={handleResolveConflict}
                        onDismissConflict={handleDismissConflict}
                        closeConflictSuggestion={closeConflictSuggestion}
                        onDismissCloseConflictSuggestion={() => setCloseConflictSuggestion(null)}
                        emptyConflictsNotice={emptyConflictsNotice}
                        railTab={railTab}
                        onRailTabChange={setRailTab}
                        filter={filter}
                        onClearFilter={() => setFilter({ kind: 'all' })}
                        activeItemId={activeItemId}
                        hoveredItemId={hoveredItemId}
                        onSelectNote={setActiveItemId}
                        onFocusItem={setHoveredItemId}
                        onJumpToRequest={handleJumpToRequest}
                        onChangeStatus={handleChangeStatus}
                        onUpdateLabel={handleUpdateLabel}
                        onRemoveItem={handleRemoveItem}
                        removedItemLabel={removedUndo ? humanizeNoteLabel(removedUndo.item) : null}
                        onUndoRemove={handleUndoRemove}
                        pendingFollowup={pendingFollowup}
                        onApproveProposal={handleApproveProposal}
                        onSkipProposal={handleSkipProposal}
                        onApproveAllProposals={handleApproveAllProposals}
                        onDismissPendingFollowup={() => setPendingFollowup(null)}
                        onJumpToProposalQuote={handleJumpToProposalQuote}
                        approvalUndoLabel={approvalUndo ? approvalUndo.label : null}
                        onUndoApproval={handleUndoApproval}
                        briefTitle={briefTitle}
                        onBriefTitleChange={setBriefTitle}
                        briefOverrides={briefOverrides}
                        onEditBriefField={handleEditBriefField}
                        onResetBriefField={handleResetBriefField}
                        checklist={checklist}
                        onToggleChecklist={handleToggleChecklist}
                        onUpdateChecklistText={handleUpdateChecklistText}
                        onAddChecklistItem={handleAddChecklistItem}
                        onRemoveChecklistItem={handleRemoveChecklistItem}
                        askQuestions={askQuestions}
                        onToggleAskQuestion={handleToggleAskQuestion}
                        onUpdateAskQuestionText={handleUpdateAskQuestionText}
                        scope={review.scope}
                        lastScopeCheck={lastScopeCheck}
                        scopeCheckText={scopeCheckText}
                        onScopeCheckTextChange={(val) => {
                          setScopeCheckText(val);
                          if (scopeCheckError) setScopeCheckError(null);
                        }}
                        scopeCheckLoading={scopeCheckLoading}
                        scopeCheckError={scopeCheckError}
                        onLockScope={handleLockScope}
                        onToggleClientConfirmed={handleToggleClientConfirmed}
                        onCheckScope={handleCheckScope}
                        onAddPendingScopeItem={handleAddPendingScopeItem}
                        onRemovePendingScopeItem={handleRemovePendingScopeItem}
                        onToggleLeftOutScopeCheck={handleToggleLeftOutScopeCheck}
                        draftSaved={draftSaved}
                      />
                    )
                  )}
                </div>
              </div>

              {/* Decisions 12-tile bento grid: Mobile #3, Desktop Row 3 full width */}
              <div className="order-3 lg:order-3 min-w-0">
                {view === 'loading' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {Array.from({ length: 12 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-[84px] rounded-[16px] card-surface animate-skeleton"
                      />
                    ))}
                  </div>
                ) : (
                  <DecisionsGrid
                    decisions={decisions}
                    activeTopic={filter.kind === 'topic' ? filter.topic : null}
                    onSelectTopic={handleSelectTopic}
                  />
                )}
              </div>
            </div>
          </section>
        )}
      </main>

      {showWorkspaceShell && (
        <Footer
          onNavigate={handleNavigatePage}
          onOpenHowItDecides={() => setHowOpen(true)}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />
      )}
      </>
      )}

      <HowItDecidesSheet
        open={howOpen}
        onClose={() => setHowOpen(false)}
        config={config}
      />
      </div>
    </div>
  );
}
