import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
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
  hasSavedWorkspaceDraft,
  loadWorkspaceDraftAsync,
  saveWorkspaceDraft,
} from './lib/workspaceDraft.ts';
import {
  initAskQuestions,
  type AskQuestionState,
  type MessageFormat,
} from './lib/askBuilder.ts';
import type { NotesFilter, RailTab } from './lib/notesFilter.ts';
import { applyTheme, getInitialTheme, readSavedTheme, type ThemeMode } from './lib/theme.ts';
import { humanizeNoteLabel } from './lib/topics.ts';
import { scrollToSectionId, scrollToTopAndFocusInput } from './lib/scroll.ts';
import { Header } from './components/Header.tsx';
import { IntakeView } from './components/IntakeView.tsx';
import type { PaperScrollTarget } from './components/AnnotatedPaper.tsx';

const loadLandingSections = () => import('./landing/LandingSections.tsx');
const loadWorkspaceView = () => import('./components/WorkspaceView.tsx');
const loadHowItDecidesSheet = () => import('./components/HowItDecidesSheet.tsx');

const LandingSections = lazy(loadLandingSections);
const WorkspaceView = lazy(loadWorkspaceView);
const HowItDecidesSheet = lazy(loadHowItDecidesSheet);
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

function WorkspaceLoadingSkeleton() {
  return (
    <section className="w-full max-w-[1280px] mx-auto px-4 sm:px-8 lg:px-12 pt-6 sm:pt-8 pb-12">
      <div className="flex flex-col gap-6 lg:gap-8">
        <div className="card-surface rounded-[24px] p-6 sm:p-8 space-y-3">
          <div className="h-4 w-32 rounded-full bg-surface-sunk animate-skeleton" />
          <div className="h-9 w-64 rounded-full bg-surface-sunk animate-skeleton" />
          <div className="h-5 w-[72%] max-w-[540px] rounded-full bg-surface-sunk animate-skeleton" />
          <div className="h-4 w-56 rounded-full bg-surface-sunk animate-skeleton" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          <div className="lg:col-span-7 space-y-6">
            <div className="card-surface rounded-[24px] p-6 sm:p-8 space-y-4">
              <div className="h-5 w-36 rounded-full bg-surface-sunk animate-skeleton" />
              <div className="h-4 w-[92%] rounded-full bg-surface-sunk animate-skeleton" />
              <div className="h-4 w-[84%] rounded-full bg-surface-sunk animate-skeleton" />
              <div className="h-4 w-[62%] rounded-full bg-surface-sunk animate-skeleton" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="h-[86px] rounded-[16px] card-surface animate-skeleton" />
              ))}
            </div>
          </div>
          <div className="lg:col-span-5 card-surface rounded-[24px] p-6 space-y-4">
            <div className="h-11 w-full rounded-full bg-surface-sunk animate-skeleton" />
            <div className="h-24 w-full rounded-[18px] bg-surface-raised border border-line animate-skeleton" />
            <div className="h-24 w-full rounded-[18px] bg-surface-raised border border-line animate-skeleton" />
          </div>
        </div>
      </div>
    </section>
  );
}

export default function App() {
  const hasSavedDraftRef = useRef<boolean | null>(null);
  if (hasSavedDraftRef.current === null) {
    hasSavedDraftRef.current = typeof window !== 'undefined' ? hasSavedWorkspaceDraft() : false;
  }

  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? getRouteFromPathname(window.location.pathname) : 'tool'
  );
  const organizersBtnRef = useRef<HTMLButtonElement>(null);
  const routeTransitioningRef = useRef(false);
  const savedToolScrollYRef = useRef(0);
  const [view, setView] = useState<ViewMode>(() =>
    hasSavedDraftRef.current ? 'loading' : 'intake'
  );
  const [text, setText] = useState<string>(() =>
    hasSavedDraftRef.current ? '' : loadDraftText()
  );
  const [review, setReview] = useState<ReviewResult | null>(null);
  const [error, setError] = useState<{ message: string; canRetry?: boolean } | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const [howMounted, setHowMounted] = useState(false);
  const [shaderReady, setShaderReady] = useState(false);
  const [config, setConfig] = useState<AppConfig>({
    reviewModel: 'gemini-3.5-flash-lite',
    fileModel: 'gemini-helium',
  });

  // Workspace state
  const [railTab, setRailTab] = useState<RailTab>('notes');
  const [filter, setFilter] = useState<NotesFilter>({ kind: 'all' });
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [scrollToItemId, setScrollToItemId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [briefTitle, setBriefTitle] = useState<string>(DEFAULT_BRIEF_TITLE);
  const [briefOverrides, setBriefOverrides] = useState<BriefOverrides>({});
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [askQuestions, setAskQuestions] = useState<AskQuestionState[]>([]);
  const [draftSaved, setDraftSaved] = useState<boolean>(false);
  const [isRerunning, setIsRerunning] = useState(false);
  const [removedUndo, setRemovedUndo] = useState<RemovedItemUndo | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [heroExited, setHeroExited] = useState(false);

  // Follow-up update state (draft text stored in ref to avoid re-rendering workspace on keystrokes)
  const [pendingFollowup, setPendingFollowup] = useState<PendingFollowupState | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const composerDraftRef = useRef('');
  const [composerLoading, setComposerLoading] = useState(false);
  const [composerError, setComposerError] = useState<{ message: string; canRetry?: boolean } | null>(
    null
  );
  const [composerFocusId, setComposerFocusId] = useState(0);
  const [scrollTarget, setScrollTarget] = useState<PaperScrollTarget | null>(null);
  const [approvalUndo, setApprovalUndo] = useState<ApprovalUndoSnapshot | null>(null);
  const [activeConflictId, setActiveConflictId] = useState<string | null>(null);
  const [closeConflictSuggestion, setCloseConflictSuggestion] = useState<{
    conflictId: string;
    label: string;
  } | null>(null);
  const [emptyConflictsNotice, setEmptyConflictsNotice] = useState(false);

  // Scope lock & change check state (draft text stored in ref to avoid workspace re-renders)
  const [lastScopeCheck, setLastScopeCheck] = useState<LastScopeCheckState | null>(null);
  const scopeCheckDraftRef = useRef('');
  const [scopeCheckResetToken, setScopeCheckResetToken] = useState(0);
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
  const reviewRef = useRef<ReviewResult | null>(null);
  reviewRef.current = review;
  const textRef = useRef(text);
  textRef.current = text;
  const checklistRef = useRef(checklist);
  checklistRef.current = checklist;
  const pendingFollowupRef = useRef(pendingFollowup);
  pendingFollowupRef.current = pendingFollowup;

  // Hydrate saved workspace draft asynchronously (loads Zod schema only when needed).
  useEffect(() => {
    if (!hasSavedDraftRef.current) return;
    let active = true;
    void loadWorkspaceView();
    loadWorkspaceDraftAsync().then((draft) => {
      if (!active) return;
      if (!draft) {
        setView('intake');
        setText(loadDraftText());
        return;
      }
      setText(draft.review.requestText);
      setReview(draft.review);
      setRailTab(draft.railTab);
      setBriefTitle(draft.briefTitle);
      setBriefOverrides(draft.briefOverrides);
      setChecklist(draft.checklist);
      setAskQuestions(
        Array.isArray(draft.askQuestions) && draft.askQuestions.length > 0
          ? draft.askQuestions
          : initAskQuestions(draft.review.questions)
      );
      setPendingFollowup(draft.pendingFollowup ?? null);
      setLastScopeCheck(draft.lastScopeCheck ?? null);
      setDraftSaved(true);
      setView('workspace');
    });
    return () => {
      active = false;
    };
  }, []);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      applyTheme(next, { animate: true, persist: true });
      return next;
    });
  }, []);

  const handleOpenHowItDecides = useCallback(() => {
    setHowMounted(true);
    setHowOpen(true);
  }, []);

  const handleCloseHowItDecides = useCallback(() => {
    setHowOpen(false);
  }, []);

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

  // Debounce unsubmitted intake draft persistence so typing does not write localStorage on every keystroke.
  useEffect(() => {
    if (view !== 'intake') return;
    const timer = window.setTimeout(() => {
      saveDraftText(text);
    }, 250);
    const flush = () => {
      saveDraftText(textRef.current);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
    };
  }, [text, view]);

  // Debounce workspace draft persistence so fast edits do not re-serialize JSON on every keystroke.
  const latestWorkspaceStateRef = useRef({
    view,
    review,
    briefTitle,
    briefOverrides,
    checklist,
    askQuestions,
    railTab,
    pendingFollowup,
    lastScopeCheck,
  });
  latestWorkspaceStateRef.current = {
    view,
    review,
    briefTitle,
    briefOverrides,
    checklist,
    askQuestions,
    railTab,
    pendingFollowup,
    lastScopeCheck,
  };

  useEffect(() => {
    if (view !== 'workspace' || !review) return;
    const persistNow = () => {
      const s = latestWorkspaceStateRef.current;
      if (s.view !== 'workspace' || !s.review) return false;
      return saveWorkspaceDraft({
        version: 4,
        review: s.review,
        briefTitle: s.briefTitle,
        briefOverrides: s.briefOverrides,
        checklist: s.checklist,
        askQuestions: s.askQuestions,
        railTab: s.railTab,
        pendingFollowup: s.pendingFollowup,
        lastScopeCheck: s.lastScopeCheck,
      });
    };
    const timer = window.setTimeout(() => {
      setDraftSaved(persistNow());
    }, 250);
    const flush = () => {
      persistNow();
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
    };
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

  const handleIntakeTextChange = useCallback((value: string) => {
    setText(value);
    setError((prev) => (prev ? null : prev));
  }, []);

  const submitReview = useCallback(
    async (overrideText?: string, options?: { keepWorkspace?: boolean }) => {
      if (inFlightRef.current) return;
      const candidate = (overrideText ?? textRef.current).trim();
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
      void loadWorkspaceView();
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
        composerDraftRef.current = '';
        setComposerLoading(false);
        setComposerError(null);
        setPendingFollowup(null);
        setLastScopeCheck(null);
        scopeCheckDraftRef.current = '';
        setScopeCheckResetToken((n) => n + 1);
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
    []
  );

  const handleRetrySubmit = useCallback(() => {
    void submitReview();
  }, [submitReview]);

  const handleRunAgain = useCallback(() => {
    const current = reviewRef.current;
    if (current) {
      void submitReview(current.requestText, { keepWorkspace: true });
    }
  }, [submitReview]);

  const handleNewRequest = useCallback(() => {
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
    scopeCheckDraftRef.current = '';
    setScopeCheckResetToken((n) => n + 1);
    setScopeCheckLoading(false);
    setScopeCheckError(null);
    setComposerOpen(false);
    composerDraftRef.current = '';
    setComposerLoading(false);
    setComposerError(null);
    setApprovalUndo(null);
    setActiveConflictId(null);
    setCloseConflictSuggestion(null);
    setEmptyConflictsNotice(false);
    setAnnouncement('');
  }, []);

  const handleSelectMark = useCallback((itemId: string) => {
    setActiveItemId(itemId);
    setRailTab('notes');
  }, []);

  const handleJumpToRequest = useCallback((itemId: string) => {
    const current = reviewRef.current;
    if (!current) return;
    const item = current.items.find((i) => i.id === itemId);
    const sourceId = item ? getItemSourceId(item) : 'request';
    setActiveItemId(itemId);
    setScrollTarget({ sourceId, itemId, nonce: Date.now() });
  }, []);

  const handleJumpToProposalQuote = useCallback((sourceId: string, start: number, end: number) => {
    setScrollTarget({ sourceId, start, end, nonce: Date.now() });
  }, []);

  const handleScrollHandled = useCallback(() => {
    setScrollToItemId(null);
    setScrollTarget(null);
  }, []);

  const handleOpenReplyComposer = useCallback(() => {
    if (view !== 'workspace' || !reviewRef.current) {
      scrollToSectionId('after-the-first-reply');
      return;
    }
    setComposerOpen(true);
    setComposerError(null);
    setComposerFocusId((prev) => prev + 1);
    requestAnimationFrame(() => {
      composerAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, [view]);

  const handleOpenConflictsNav = useCallback(() => {
    const current = reviewRef.current;
    if (view !== 'workspace' || !current) {
      scrollToSectionId('tile-conflicts');
      return;
    }
    setRailTab('notes');
    const hasOpen = (current.conflicts ?? []).some((c) => c.status === 'open');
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
  }, [view]);

  const handleOpenScopeNav = useCallback(() => {
    if (view !== 'workspace' || !reviewRef.current) {
      scrollToSectionId('tile-scope-lock');
      return;
    }
    setRailTab('scope');
    requestAnimationFrame(() => {
      notesAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, [view]);

  const handleCancelFollowupLoading = useCallback(() => {
    followupAbortRef.current?.abort();
    followupAbortRef.current = null;
    setComposerLoading(false);
    setAnnouncement('Cancelled reading the reply.');
  }, []);

  const handleCloseComposer = useCallback(() => {
    setComposerOpen(false);
    setComposerError(null);
  }, []);

  const handleClearComposerError = useCallback(() => {
    setComposerError(null);
  }, []);

  const handleComposerDraftChange = useCallback((val: string) => {
    composerDraftRef.current = val;
  }, []);

  const handleScopeCheckDraftChange = useCallback((val: string) => {
    scopeCheckDraftRef.current = val;
  }, []);

  const handleClearScopeCheckError = useCallback(() => {
    setScopeCheckError(null);
  }, []);

  const handleCompareReply = useCallback(
    async (rawReplyText: string) => {
      const current = reviewRef.current;
      if (!current || composerLoading) return;
      const replyText = rawReplyText.trim();
      const existingReplies = getReplySources(current);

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

      const compactItems = current.items.slice(0, MAX_FOLLOWUP_ITEMS).map((item) => ({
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
            originalText: current.requestText,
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
        composerDraftRef.current = '';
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
    },
    [composerLoading]
  );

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

  const scheduleApprovalUndo = useCallback((snapshot: ApprovalUndoSnapshot) => {
    if (approvalUndoTimerRef.current !== null) window.clearTimeout(approvalUndoTimerRef.current);
    setApprovalUndo(snapshot);
    approvalUndoTimerRef.current = window.setTimeout(() => {
      setApprovalUndo(null);
    }, 6000);
  }, []);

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

  const handleApproveProposal = useCallback(
    (proposal: FollowupProposal) => {
      const currentReview = reviewRef.current;
      const currentPending = pendingFollowupRef.current;
      if (!currentReview || !currentPending) return;
      const snapshot: ApprovalUndoSnapshot = {
        label: `Approved: ${proposal.label}`,
        review: currentReview,
        checklist: checklistRef.current,
        pendingFollowup: currentPending,
      };
      const nextItems = sortReviewItems(
        applyProposalToItems(currentReview.items, proposal, Date.now())
      );
      const remaining = currentPending.proposals.filter((p) => p.id !== proposal.id);
      const { nextConflicts, addedQuestions, suggestedClose } = mergeApprovedFollowupConflicts(
        currentReview,
        [proposal],
        currentPending.conflicts,
        currentPending.sourceLabel
      );

      setReview({ ...currentReview, items: nextItems, conflicts: nextConflicts });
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
      setPendingFollowup(remaining.length > 0 ? { ...currentPending, proposals: remaining } : null);
      scheduleApprovalUndo(snapshot);
      setAnnouncement(`Approved change: ${proposal.label}. Undo available for 6 seconds.`);
    },
    [scheduleApprovalUndo]
  );

  const handleSkipProposal = useCallback((proposalId: string) => {
    setPendingFollowup((prev) => {
      if (!prev) return null;
      const remaining = prev.proposals.filter((p) => p.id !== proposalId);
      return remaining.length > 0 ? { ...prev, proposals: remaining } : null;
    });
  }, []);

  const handleApproveAllProposals = useCallback(() => {
    const currentReview = reviewRef.current;
    const currentPending = pendingFollowupRef.current;
    if (!currentReview || !currentPending || currentPending.proposals.length === 0) return;
    const count = currentPending.proposals.length;
    const snapshot: ApprovalUndoSnapshot = {
      label: `Approved ${count} ${count === 1 ? 'change' : 'changes'}.`,
      review: currentReview,
      checklist: checklistRef.current,
      pendingFollowup: currentPending,
    };
    const now = Date.now();
    let nextItems = currentReview.items;
    currentPending.proposals.forEach((proposal, idx) => {
      nextItems = applyProposalToItems(nextItems, proposal, now + idx);
    });
    const sorted = sortReviewItems(nextItems);
    const { nextConflicts, addedQuestions, suggestedClose } = mergeApprovedFollowupConflicts(
      currentReview,
      currentPending.proposals,
      currentPending.conflicts,
      currentPending.sourceLabel
    );

    setReview({ ...currentReview, items: sorted, conflicts: nextConflicts });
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
  }, [scheduleApprovalUndo]);

  const handleUndoApproval = useCallback(() => {
    setApprovalUndo((prev) => {
      if (!prev) return null;
      if (approvalUndoTimerRef.current !== null) window.clearTimeout(approvalUndoTimerRef.current);
      setReview(prev.review);
      setChecklist(prev.checklist);
      setPendingFollowup(prev.pendingFollowup);
      setAnnouncement('Undid last approved change.');
      return null;
    });
  }, []);

  const handleSelectTopic = useCallback((topic: DecisionTopic) => {
    setFilter((prev) =>
      prev.kind === 'topic' && prev.topic === topic ? { kind: 'all' } : { kind: 'topic', topic }
    );
    setRailTab('notes');
    notesAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  const handleCreateUserAnnotation = useCallback(
    (start: number, end: number, status: 'confirmed' | 'unclear', sourceId = 'request') => {
      const current = reviewRef.current;
      if (!current) return;
      const sources = getReviewSources(current);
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
      const nextItems = sortReviewItems([...current.items, newItem]);
      setReview({ ...current, items: nextItems });
      setChecklist((prev) => syncChecklistWithItems(prev, nextItems));
      setActiveItemId(newItem.id);
      setFilter({ kind: 'all' });
      setAnnouncement(`Added ${status} note: ${humanizeNoteLabel(newItem)}`);
    },
    []
  );

  const handleChangeStatus = useCallback((itemId: string, nextStatus: ItemStatus) => {
    const current = reviewRef.current;
    if (!current) return;
    const now = Date.now();
    const updated = sortReviewItems(
      current.items.map((item) => {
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
    setReview({ ...current, items: updated });
    setChecklist((prev) => syncChecklistWithItems(prev, updated));
  }, []);

  const handleUpdateLabel = useCallback((itemId: string, nextLabel: string) => {
    setReview((prev) => {
      if (!prev) return prev;
      const updated = prev.items.map((item) =>
        item.id === itemId ? { ...item, label: nextLabel, edited: true } : item
      );
      setChecklist((prevList) => syncChecklistWithItems(prevList, updated));
      return { ...prev, items: updated };
    });
  }, []);

  const handleRemoveItem = useCallback((itemId: string) => {
    const current = reviewRef.current;
    if (!current) return;
    const idx = current.items.findIndex((i) => i.id === itemId);
    if (idx < 0) return;
    const removed = current.items[idx];
    const updated = current.items.filter((item) => item.id !== itemId);
    setReview({ ...current, items: updated });
    setChecklist((prev) => syncChecklistWithItems(prev, updated));
    setActiveItemId((prev) => (prev === itemId ? null : prev));
    setHoveredItemId((prev) => (prev === itemId ? null : prev));

    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    setRemovedUndo({ item: removed, index: idx });
    undoTimerRef.current = window.setTimeout(() => {
      setRemovedUndo(null);
    }, 6000);
    setAnnouncement(`Removed ${humanizeNoteLabel(removed)}. Undo available for 6 seconds.`);
  }, []);

  const handleUndoRemove = useCallback(() => {
    const current = reviewRef.current;
    if (!current) return;
    setRemovedUndo((prevUndo) => {
      if (!prevUndo) return null;
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      const nextItems = [...current.items];
      const insertAt = Math.min(prevUndo.index, nextItems.length);
      nextItems.splice(insertAt, 0, prevUndo.item);
      setReview({ ...current, items: nextItems });
      setChecklist((prev) => syncChecklistWithItems(prev, nextItems));
      setActiveItemId(prevUndo.item.id);
      return null;
    });
  }, []);

  const handleEditBriefField = useCallback((key: BriefFieldKey, value: string) => {
    setBriefOverrides((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleResetBriefField = useCallback((key: BriefFieldKey) => {
    setBriefOverrides((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const handleToggleChecklist = useCallback((id: string) => {
    setChecklist((prev) =>
      prev.map((row) => (row.id === id ? { ...row, checked: !row.checked } : row))
    );
  }, []);

  const handleUpdateChecklistText = useCallback((id: string, textValue: string) => {
    setChecklist((prev) =>
      prev.map((row) => (row.id === id ? { ...row, text: textValue, edited: true } : row))
    );
  }, []);

  const handleAddChecklistItem = useCallback((textValue: string) => {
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
  }, []);

  const handleRemoveChecklistItem = useCallback((id: string) => {
    setChecklist((prev) => prev.filter((row) => row.id !== id));
  }, []);

  const handleToggleAskQuestion = useCallback((id: string) => {
    setAskQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, selected: !q.selected } : q))
    );
  }, []);

  const handleUpdateAskQuestionText = useCallback((id: string, textValue: string) => {
    setAskQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, text: textValue, edited: true } : q))
    );
  }, []);

  const handleResolveConflict = useCallback((conflictId: string) => {
    const current = reviewRef.current;
    if (!current) return;
    const target = (current.conflicts ?? []).find((c) => c.id === conflictId);
    if (!target) return;
    const nextConflicts = (current.conflicts ?? []).map((c) =>
      c.id === conflictId ? { ...c, status: 'resolved' as const } : c
    );
    const nextItems = current.items.map((item) =>
      item.conflictId === conflictId ? { ...item, resolvedByUser: true } : item
    );
    setReview({ ...current, conflicts: nextConflicts, items: nextItems });
    setAskQuestions((prev) => prev.filter((q) => q.id !== target.questionId));
    setCloseConflictSuggestion((prev) => (prev?.conflictId === conflictId ? null : prev));
    setActiveConflictId((prev) => (prev === conflictId ? null : prev));
    setAnnouncement('Conflict marked as resolved.');
  }, []);

  const handleDismissConflict = useCallback((conflictId: string) => {
    const current = reviewRef.current;
    if (!current) return;
    const target = (current.conflicts ?? []).find((c) => c.id === conflictId);
    if (!target) return;
    const prevMap = target.previousItemStatuses ?? {};
    const nextConflicts = (current.conflicts ?? []).map((c) =>
      c.id === conflictId ? { ...c, status: 'dismissed' as const } : c
    );
    const nextItems = sortReviewItems(
      current.items.map((item) => {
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
    setReview({ ...current, conflicts: nextConflicts, items: nextItems });
    setChecklist((prev) => syncChecklistWithItems(prev, nextItems));
    setAskQuestions((prev) => prev.filter((q) => q.id !== target.questionId));
    setCloseConflictSuggestion((prev) => (prev?.conflictId === conflictId ? null : prev));
    setActiveConflictId((prev) => (prev === conflictId ? null : prev));
    setAnnouncement('Conflict dismissed and previous statuses restored.');
  }, []);

  const handleLockScope = useCallback(
    (options: { includeWording: boolean; format: MessageFormat; includePending: boolean }) => {
      const current = reviewRef.current;
      if (!current) return;
      const nextScope = createNextScopeVersion({
        existingScope: current.scope,
        items: current.items,
        conflicts: current.conflicts,
        includeWording: options.includeWording,
        format: options.format,
        includePending: options.includePending,
      });
      if (!nextScope) return;
      setReview({ ...current, scope: nextScope });
      const latest = getLatestScopeVersion(nextScope);
      if (latest) {
        setAnnouncement(`Scope v${latest.version} locked.`);
      }
    },
    []
  );

  const handleToggleClientConfirmed = useCallback((version: number, confirmed: boolean) => {
    setReview((prev) => {
      if (!prev || !prev.scope) return prev;
      const nextVersions = prev.scope.versions.map((ver) =>
        ver.version === version ? { ...ver, clientConfirmedAt: confirmed ? Date.now() : null } : ver
      );
      return {
        ...prev,
        scope: {
          ...prev.scope,
          versions: nextVersions,
        },
      };
    });
  }, []);

  const handleCheckScope = useCallback(
    async (rawCandidateText: string) => {
      const current = reviewRef.current;
      if (!current || scopeCheckLoading) return;
      const latest = getLatestScopeVersion(current.scope);
      if (!latest) {
        setScopeCheckError({
          message: 'Lock the scope first. Then you can check any new request against it.',
        });
        return;
      }

      const candidate = rawCandidateText.trim();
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
            baseMessage:
              'Could not check this message against scope right now. Please try again.',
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
    },
    [scopeCheckLoading]
  );

  const handleAddPendingScopeItem = useCallback((item: ScopeCheckItem, sourceText: string) => {
    setReview((prev) => {
      if (!prev) return prev;
      const scope = prev.scope ?? emptyReviewScope();
      if (scope.pending.some((p) => p.label.toLowerCase() === item.ask.toLowerCase())) {
        return prev;
      }
      return {
        ...prev,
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
      };
    });
  }, []);

  const handleRemovePendingScopeItem = useCallback((label: string) => {
    setReview((prev) => {
      if (!prev || !prev.scope) return prev;
      return {
        ...prev,
        scope: {
          ...prev.scope,
          pending: prev.scope.pending.filter(
            (p) => p.label.toLowerCase() !== label.toLowerCase()
          ),
        },
      };
    });
  }, []);

  const handleToggleLeftOutScopeCheck = useCallback((itemId: string) => {
    setLastScopeCheck((prev) => {
      if (!prev) return prev;
      const set = new Set(prev.leftOutIds);
      if (set.has(itemId)) set.delete(itemId);
      else set.add(itemId);
      return { ...prev, leftOutIds: Array.from(set) };
    });
  }, []);

  const handleDismissPendingFollowup = useCallback(() => {
    setPendingFollowup(null);
  }, []);

  const handleDismissCloseConflictSuggestion = useCallback(() => {
    setCloseConflictSuggestion(null);
  }, []);

  const showWorkspaceShell = view === 'loading' || (view === 'workspace' && review !== null);
  const isOrganizersPage = route === 'organizers';
  const isToolPage = route === 'tool';

  // Defer LandingSections + WebGL shader chunk fetch until right after first paint of IntakeView.
  useEffect(() => {
    if (!isToolPage || showWorkspaceShell) return;
    let cancelled = false;
    const scheduleIdle = (cb: () => void) => {
      const win = window as Window & {
        requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === 'function') {
        const id = win.requestIdleCallback(cb, { timeout: 250 });
        return () => win.cancelIdleCallback?.(id);
      }
      const id = window.setTimeout(cb, 16);
      return () => window.clearTimeout(id);
    };
    const cancel = scheduleIdle(() => {
      if (cancelled) return;
      void loadLandingSections();
      setShaderReady(true);
    });
    return () => {
      cancelled = true;
      cancel();
    };
  }, [isToolPage, showWorkspaceShell]);

  // If landing loaded directly with a section hash (e.g. /#how-it-works), scroll once LandingSections mounts.
  useEffect(() => {
    if (!isToolPage || showWorkspaceShell) return;
    const rawHash = window.location.hash.replace(/^#/, '');
    if (!rawHash || rawHash === 'hero-intake') return;
    const scrollToHash = () => scrollToSectionId(rawHash);
    if (document.getElementById(rawHash)) {
      scrollToHash();
      return;
    }
    window.addEventListener('briefready:landing-mounted', scrollToHash, { once: true });
    return () => window.removeEventListener('briefready:landing-mounted', scrollToHash);
  }, [isToolPage, showWorkspaceShell]);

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
      targetSection?:
        | 'hero-intake'
        | 'how-it-works'
        | 'what-you-get'
        | 'after-the-first-reply'
        | 'trust'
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

  return (
    <div id="app-shell" className="min-h-screen flex flex-col bg-canvas text-ink">
      <div id="top" className="relative min-h-screen flex flex-col bg-canvas text-ink">
        {shaderReady && isToolPage && !showWorkspaceShell && (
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
          onOpenHowItDecides={handleOpenHowItDecides}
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
                onOpenHowItDecides={handleOpenHowItDecides}
                theme={theme}
                onToggleTheme={handleToggleTheme}
              />
            ) : route === 'about' ? (
              <About
                onNavigate={handleNavigatePage}
                onOpenHowItDecides={handleOpenHowItDecides}
                theme={theme}
                onToggleTheme={handleToggleTheme}
              />
            ) : route === 'contact' ? (
              <Contact
                onNavigate={handleNavigatePage}
                onOpenHowItDecides={handleOpenHowItDecides}
                theme={theme}
                onToggleTheme={handleToggleTheme}
              />
            ) : route === 'privacy' ? (
              <Privacy
                onNavigate={handleNavigatePage}
                onOpenHowItDecides={handleOpenHowItDecides}
                theme={theme}
                onToggleTheme={handleToggleTheme}
              />
            ) : route === 'terms' ? (
              <Terms
                onNavigate={handleNavigatePage}
                onOpenHowItDecides={handleOpenHowItDecides}
                theme={theme}
                onToggleTheme={handleToggleTheme}
              />
            ) : (
              <NotFound
                onNavigate={handleNavigatePage}
                onOpenHowItDecides={handleOpenHowItDecides}
                theme={theme}
                onToggleTheme={handleToggleTheme}
              />
            )}
          </Suspense>
        ) : (
          <main className="relative flex-1 w-full pt-[88px]" aria-busy={view === 'loading'}>
            {!showWorkspaceShell ? (
              <>
                <IntakeView
                  text={text}
                  onTextChange={handleIntakeTextChange}
                  onSubmit={submitReview}
                  isLoading={false}
                  error={error}
                  onRetry={handleRetrySubmit}
                />
                <Suspense fallback={<div className="min-h-[1200px]" aria-hidden="true" />}>
                  <LandingSections
                    theme={theme}
                    onToggleTheme={handleToggleTheme}
                    onOpenHowItDecides={handleOpenHowItDecides}
                    onNavigate={handleNavigatePage}
                  />
                </Suspense>
              </>
            ) : (
              <Suspense fallback={<WorkspaceLoadingSkeleton />}>
                <WorkspaceView
                  view={view === 'loading' ? 'loading' : 'workspace'}
                  text={text}
                  review={review}
                  filter={filter}
                  onChangeFilter={setFilter}
                  railTab={railTab}
                  onRailTabChange={setRailTab}
                  isRerunning={isRerunning}
                  onRunAgain={handleRunAgain}
                  onSubmitReview={submitReview}
                  activeItemId={activeItemId}
                  onSelectNote={setActiveItemId}
                  hoveredItemId={hoveredItemId}
                  onHoverItem={setHoveredItemId}
                  scrollToItemId={scrollToItemId}
                  scrollTarget={scrollTarget}
                  onScrollHandled={handleScrollHandled}
                  activeConflictId={activeConflictId}
                  onFocusConflict={setActiveConflictId}
                  onResolveConflict={handleResolveConflict}
                  onDismissConflict={handleDismissConflict}
                  closeConflictSuggestion={closeConflictSuggestion}
                  onDismissCloseConflictSuggestion={handleDismissCloseConflictSuggestion}
                  emptyConflictsNotice={emptyConflictsNotice}
                  onSelectMark={handleSelectMark}
                  onSelectTopic={handleSelectTopic}
                  onCreateUserAnnotation={handleCreateUserAnnotation}
                  onJumpToRequest={handleJumpToRequest}
                  onChangeStatus={handleChangeStatus}
                  onUpdateLabel={handleUpdateLabel}
                  onRemoveItem={handleRemoveItem}
                  removedUndo={removedUndo}
                  onUndoRemove={handleUndoRemove}
                  composerOpen={composerOpen}
                  composerInitialText={composerDraftRef.current}
                  onComposerDraftChange={handleComposerDraftChange}
                  composerLoading={composerLoading}
                  composerError={composerError}
                  onClearComposerError={handleClearComposerError}
                  composerFocusId={composerFocusId}
                  composerAnchorRef={composerAnchorRef}
                  notesAnchorRef={notesAnchorRef}
                  onOpenReplyComposer={handleOpenReplyComposer}
                  onCompareReply={handleCompareReply}
                  onCancelFollowupLoading={handleCancelFollowupLoading}
                  onCloseComposer={handleCloseComposer}
                  pendingFollowup={pendingFollowup}
                  onApproveProposal={handleApproveProposal}
                  onSkipProposal={handleSkipProposal}
                  onApproveAllProposals={handleApproveAllProposals}
                  onDismissPendingFollowup={handleDismissPendingFollowup}
                  onJumpToProposalQuote={handleJumpToProposalQuote}
                  approvalUndo={approvalUndo}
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
                  lastScopeCheck={lastScopeCheck}
                  scopeCheckInitialText={scopeCheckDraftRef.current}
                  scopeCheckResetToken={scopeCheckResetToken}
                  onScopeCheckDraftChange={handleScopeCheckDraftChange}
                  scopeCheckLoading={scopeCheckLoading}
                  scopeCheckError={scopeCheckError}
                  onClearScopeCheckError={handleClearScopeCheckError}
                  onLockScope={handleLockScope}
                  onToggleClientConfirmed={handleToggleClientConfirmed}
                  onCheckScope={handleCheckScope}
                  onAddPendingScopeItem={handleAddPendingScopeItem}
                  onRemovePendingScopeItem={handleRemovePendingScopeItem}
                  onToggleLeftOutScopeCheck={handleToggleLeftOutScopeCheck}
                  draftSaved={draftSaved}
                  theme={theme}
                  onToggleTheme={handleToggleTheme}
                  onOpenHowItDecides={handleOpenHowItDecides}
                  onNavigateRoute={handleNavigatePage}
                />
              </Suspense>
            )}
          </main>
        )}

        {howMounted && (
          <Suspense fallback={null}>
            <HowItDecidesSheet
              open={howOpen}
              onClose={handleCloseHowItDecides}
              config={config}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
