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
  buildReviewPath,
  getRouteFromPathname,
  parseLocation,
  ROUTE_PATHS,
  runAuthMorphTransition,
  runCircularRouteTransition,
  syncDocumentMeta,
  type AppRoute,
  type ReviewRouteStep,
} from './lib/routeTransition.ts';
import {
  cancelReviewTask,
  finishReviewTask,
  getActiveReviewTask,
  isReviewTaskCurrent,
  startReviewTask,
  subscribeReviewTasks,
  updateReviewTaskStatus,
} from './lib/reviewTaskRegistry.ts';
import type { ResolvedAccount } from './lib/auth.ts';
import { trackEvent } from './lib/analytics.ts';
import {
  buildHttpErrorMessage,
  fetchWithTimeout,
  formatApiErrorMessage,
  isTimeoutError,
  parseJsonResponse,
} from './lib/apiError.ts';
import { verifyRequirementEvidence } from './lib/evidenceVerify.ts';
import { getItemSourceId, getReplySources, getReviewSources } from './lib/followup.ts';
import type { OcrPage, OcrSourceLocation } from './types/ocr.ts';
import type { MeetingSegment, MeetingSourceLocation } from './types/meeting.ts';
import type { IntakeMeetingState, IntakeOcrState } from './components/IntakeView.tsx';

function buildConfirmedTextLocal(pages: OcrPage[]): string {
  const sections: string[] = [];
  for (const p of pages) {
    const lineTexts = p.lines
      .map((l) => l.text.trim())
      .filter((t) => t.length > 0);
    if (lineTexts.length > 0) {
      sections.push(lineTexts.join('\n'));
    }
  }
  return sections.join('\n\n').trim();
}

function formatMeetingTsLocal(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildMeetingTranscriptLocal(segments: MeetingSegment[]): string {
  return segments
    .filter((s) => s.text.trim().length > 0)
    .map((s) => `[${formatMeetingTsLocal(s.start)}] ${s.speaker}: ${s.text.trim()}`)
    .join('\n')
    .trim();
}

function generateLocalDraftId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `rev_${Date.now().toString(36)}_${rand}`;
}

type ReviewDraftStoreModule = typeof import('./lib/reviewDraftStore.ts');
let reviewDraftStorePromise: Promise<ReviewDraftStoreModule> | null = null;
const loadReviewDraftStore = (): Promise<ReviewDraftStoreModule> => {
  if (!reviewDraftStorePromise) {
    reviewDraftStorePromise = import('./lib/reviewDraftStore.ts');
  }
  return reviewDraftStorePromise;
};
import {
  createNextScopeVersion,
  emptyReviewScope,
  getLatestScopeVersion,
} from './lib/scopeBuilder.ts';
import {
  clearDraftText,
  createUserItem,
  loadDraftText,
  saveDraftText,
  sortReviewItems,
  buildAnnouncement,
} from './lib/workspaceState.ts';
import {
  DEFAULT_BRIEF_TITLE,
  syncChecklistWithItems,
  type BriefFieldKey,
  type BriefOverrides,
  type ChecklistItem,
} from './lib/briefBuilder.ts';
import {
  hasSavedWorkspaceDraft,
} from './lib/workspaceDraft.ts';
import {
  initAskQuestions,
  pruneResolvedQuestions,
  type AskQuestionState,
  type MessageFormat,
} from './lib/askBuilder.ts';
import type {
  CreateProjectInput,
  ProjectRecord,
  ProjectReviewRecord,
  ProjectReviewSummary,
  ProjectStatus,
} from './types/project.ts';
import { deriveProjectNameFromRequest, downloadProjectExport } from './lib/projectUtils.ts';
import type { NotesFilter, RailTab } from './lib/notesFilter.ts';
import { applyTheme, getInitialTheme, readSavedTheme, type ThemeMode } from './lib/theme.ts';
import { humanizeNoteLabel } from './lib/topics.ts';
import {
  scrollToSectionId,
  scrollToSectionWhenReady,
  scrollToTopAndFocusInput,
} from './lib/scroll.ts';
import { Header } from './components/Header.tsx';
import { IntakeView } from './components/IntakeView.tsx';
import { LoadingScreen } from './components/LoadingScreen.tsx';
import type { PaperScrollTarget } from './components/AnnotatedPaper.tsx';

const ACTIVE_PROJECT_FLAG_KEY = 'briefready_has_active_project_v1';
const LEGACY_MIGRATION_LOCAL_FLAG = 'briefready_legacy_migrated_flag_v1';

type ProjectStoreModule = typeof import('./lib/projectStore.ts');
let projectStorePromise: Promise<ProjectStoreModule> | null = null;
const loadProjectStore = (): Promise<ProjectStoreModule> => {
  if (!projectStorePromise) {
    projectStorePromise = import('./lib/projectStore.ts');
  }
  return projectStorePromise;
};

function hasPendingSectionHash(): boolean {
  if (typeof window === 'undefined') return false;
  const rawHash = window.location.hash.replace(/^#/, '');
  return Boolean(rawHash && rawHash !== 'hero-intake');
}

function shouldEnableHomeShader(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  const conn = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (conn?.saveData) return false;
  if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return false;
  if (window.matchMedia?.('(max-width: 767px) and (pointer: coarse)').matches) return false;
  const cores = navigator.hardwareConcurrency;
  if (typeof cores === 'number' && cores > 0 && cores <= 2) return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof mem === 'number' && mem > 0 && mem <= 2) return false;
  return true;
}

const loadLandingSections = () => import('./landing/LandingSections.tsx');
const loadWorkspaceView = () => import('./components/WorkspaceView.tsx');
const loadHowItDecidesSheet = () => import('./components/HowItDecidesSheet.tsx');

const LandingSections = lazy(loadLandingSections);
const WorkspaceView = lazy(loadWorkspaceView);
const HowItDecidesSheet = lazy(loadHowItDecidesSheet);
const HomeShaderBackground = lazy(() => import('./components/HomeShaderBackground.tsx'));
const Projects = lazy(() => import('./pages/Projects.tsx'));
const ProjectContextBar = lazy(() =>
  import('./components/ProjectContextBar.tsx').then((m) => ({ default: m.ProjectContextBar }))
);
const ProjectFormModal = lazy(() =>
  import('./components/ProjectModal.tsx').then((m) => ({ default: m.ProjectFormModal }))
);
const loadOrganizers = () => import('./pages/Organizers.tsx');
const Organizers = lazy(loadOrganizers);
const About = lazy(() => import('./pages/About.tsx'));
const Pricing = lazy(() => import('./pages/Pricing.tsx'));
const Contact = lazy(() => import('./pages/Contact.tsx'));
const Privacy = lazy(() => import('./pages/Privacy.tsx'));
const Terms = lazy(() => import('./pages/Terms.tsx'));
const Auth = lazy(() => import('./pages/Auth.tsx'));
const OcrSourceModal = lazy(() =>
  import('./components/OcrSourceModal.tsx').then((m) => ({ default: m.OcrSourceModal }))
);
const MeetingTranscriptModal = lazy(() =>
  import('./components/MeetingTranscriptModal.tsx').then((m) => ({
    default: m.MeetingTranscriptModal,
  }))
);
const ConfirmDialog = lazy(() =>
  import('./components/ConfirmDialog.tsx').then((m) => ({ default: m.ConfirmDialog }))
);
const NotFound = lazy(() => import('./pages/NotFound.tsx'));

const AUTH_SESSION_STORAGE_KEY = 'briefready_auth_session_v1';
const AUTH_CHANNEL_NAME = 'briefready_auth_channel';

type AuthModule = typeof import('./lib/auth.ts');
let authModulePromise: Promise<AuthModule> | null = null;
const loadAuthModule = (): Promise<AuthModule> => {
  if (!authModulePromise) {
    authModulePromise = import('./lib/auth.ts');
  }
  return authModulePromise;
};

type ViewMode = 'intake' | 'loading' | 'workspace';

interface RemovedItemUndo {
  item: ReviewItem;
  index: number;
}

interface ApprovalUndoSnapshot {
  label: string;
  review: ReviewResult;
  checklist: ChecklistItem[];
  askQuestions: AskQuestionState[];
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
  const initialLocRef = useRef<ReturnType<typeof parseLocation> | null>(null);
  if (initialLocRef.current === null) {
    initialLocRef.current =
      typeof window !== 'undefined'
        ? parseLocation(window.location.pathname)
        : { route: 'tool', reviewId: null, reviewStep: null, isNewReview: false };
  }
  const initialLoc = initialLocRef.current;

  const shouldHydrateOnBootRef = useRef<boolean | null>(null);
  const legacyMigrationPendingRef = useRef<boolean>(false);
  if (shouldHydrateOnBootRef.current === null) {
    if (typeof window === 'undefined') {
      shouldHydrateOnBootRef.current = false;
      legacyMigrationPendingRef.current = false;
    } else if (initialLoc.reviewId) {
      shouldHydrateOnBootRef.current = true;
      legacyMigrationPendingRef.current = false;
    } else if (initialLoc.isNewReview || initialLoc.route !== 'tool') {
      shouldHydrateOnBootRef.current = false;
      legacyMigrationPendingRef.current = false;
    } else {
      let hasFlag = false;
      let legacyPending = false;
      try {
        hasFlag = localStorage.getItem(ACTIVE_PROJECT_FLAG_KEY) === '1';
        legacyPending =
          hasSavedWorkspaceDraft() && !localStorage.getItem(LEGACY_MIGRATION_LOCAL_FLAG);
      } catch {
        hasFlag = false;
        legacyPending = false;
      }
      legacyMigrationPendingRef.current = legacyPending;
      shouldHydrateOnBootRef.current = hasFlag || legacyPending;
    }
  }

  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [route, setRoute] = useState<AppRoute>(() => initialLoc.route);
  const [currentDraftId, setCurrentDraftId] = useState<string>(() =>
    initialLoc.reviewId ?? generateLocalDraftId()
  );
  const currentDraftIdRef = useRef(currentDraftId);
  currentDraftIdRef.current = currentDraftId;
  const [draftHydrated, setDraftHydrated] = useState<boolean>(
    () => !initialLoc.reviewId && !shouldHydrateOnBootRef.current
  );
  const [, setTaskTick] = useState(0);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone?: 'default' | 'danger';
    action: 'start_over' | 'remove_ocr' | 'delete_meeting';
  } | null>(null);
  const organizersBtnRef = useRef<HTMLButtonElement>(null);
  const authBtnRef = useRef<HTMLAnchorElement>(null);
  const returnRouteRef = useRef<Exclude<AppRoute, 'not-found' | 'signup' | 'login'>>('tool');
  const routeTransitioningRef = useRef(false);
  const savedToolScrollYRef = useRef(0);
  const [account, setAccount] = useState<ResolvedAccount | null>(null);
  const [view, setView] = useState<ViewMode>(() =>
    shouldHydrateOnBootRef.current ? 'loading' : 'intake'
  );
  const [text, setText] = useState<string>(() =>
    shouldHydrateOnBootRef.current || initialLoc.isNewReview ? '' : loadDraftText()
  );
  const [review, setReview] = useState<ReviewResult | null>(null);
  const [error, setError] = useState<{ message: string; canRetry?: boolean } | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const [howMounted, setHowMounted] = useState(false);
  const [shaderReady, setShaderReady] = useState(false);
  const [shouldMountLanding, setShouldMountLanding] = useState<boolean>(() =>
    hasPendingSectionHash()
  );
  const landingSentinelRef = useRef<HTMLDivElement>(null);
  const cancelPendingSectionScrollRef = useRef<(() => void) | null>(null);
  const [config, setConfig] = useState<AppConfig>({
    reviewModel: 'gemini-3.5-flash-lite',
    fileModel: 'gemini-helium',
  });

  // Inline OCR Quick check & scan-source modal state (persisted per reviewId in IndexedDB).
  const [ocrState, setOcrState] = useState<IntakeOcrState | null>(null);
  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [ocrModalPage, setOcrModalPage] = useState(1);
  const [ocrModalLineId, setOcrModalLineId] = useState<string | null>(null);
  const ocrStateRef = useRef<IntakeOcrState | null>(null);
  ocrStateRef.current = ocrState;

  // Inline Meeting-to-Review Quick check & transcript modal state (persisted per reviewId in IndexedDB).
  const [meetingState, setMeetingState] = useState<IntakeMeetingState | null>(null);
  const [meetingModalOpen, setMeetingModalOpen] = useState(false);
  const [meetingModalSegmentId, setMeetingModalSegmentId] = useState<string | null>(null);
  const [meetingPlayNonce, setMeetingPlayNonce] = useState(0);
  const meetingStateRef = useRef<IntakeMeetingState | null>(null);
  meetingStateRef.current = meetingState;

  const syncReviewUrl = useCallback(
    (reviewId: string, step: ReviewRouteStep, mode: 'push' | 'replace' = 'push') => {
      if (typeof window === 'undefined') return;
      const target = buildReviewPath(reviewId, step);
      if (window.location.pathname === target) return;
      if (mode === 'replace') {
        window.history.replaceState({ route: 'tool', reviewId, step }, '', target);
      } else {
        window.history.pushState({ route: 'tool', reviewId, step }, '', target);
      }
    },
    []
  );

  useEffect(() => {
    return subscribeReviewTasks(() => setTaskTick((n) => n + 1));
  }, []);

  // Multi-project management state
  const [activeProject, setActiveProject] = useState<ProjectRecord | null>(null);
  const [activeReviewId, setActiveReviewId] = useState<string | null>(null);
  const [projectReviews, setProjectReviews] = useState<ProjectReviewSummary[]>([]);
  const [viewingReadOnlyReview, setViewingReadOnlyReview] = useState(false);
  const [creatingNewReview, setCreatingNewReview] = useState(false);
  const [editProjectModalOpen, setEditProjectModalOpen] = useState(false);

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
  const activeProjectIdRef = useRef<string | null>(null);
  activeProjectIdRef.current = activeProject?.id ?? null;
  const activeReviewIdRef = useRef<string | null>(null);
  activeReviewIdRef.current = activeReviewId;
  const viewingReadOnlyReviewRef = useRef(false);
  viewingReadOnlyReviewRef.current = viewingReadOnlyReview;
  const creatingNewReviewRef = useRef(false);
  creatingNewReviewRef.current = creatingNewReview;
  const workspaceSaveTimerRef = useRef<number | null>(null);
  const intakeSaveTimerRef = useRef<number | null>(null);

  const setActiveProjectFlag = useCallback((active: boolean) => {
    try {
      if (active) localStorage.setItem(ACTIVE_PROJECT_FLAG_KEY, '1');
      else localStorage.removeItem(ACTIVE_PROJECT_FLAG_KEY);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const resetTransientWorkspaceState = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    if (approvalUndoTimerRef.current !== null) {
      window.clearTimeout(approvalUndoTimerRef.current);
      approvalUndoTimerRef.current = null;
    }
    if (emptyConflictsTimerRef.current !== null) {
      window.clearTimeout(emptyConflictsTimerRef.current);
      emptyConflictsTimerRef.current = null;
    }
    followupAbortRef.current?.abort();
    followupAbortRef.current = null;
    scopeCheckAbortRef.current?.abort();
    scopeCheckAbortRef.current = null;
    setFilter({ kind: 'all' });
    setActiveItemId(null);
    setHoveredItemId(null);
    setScrollToItemId(null);
    setScrollTarget(null);
    setRemovedUndo(null);
    setComposerOpen(false);
    composerDraftRef.current = '';
    setComposerLoading(false);
    setComposerError(null);
    setApprovalUndo(null);
    setActiveConflictId(null);
    setCloseConflictSuggestion(null);
    setEmptyConflictsNotice(false);
    scopeCheckDraftRef.current = '';
    setScopeCheckResetToken((n) => n + 1);
    setScopeCheckLoading(false);
    setScopeCheckError(null);
    setOcrModalOpen(false);
    setMeetingModalOpen(false);
    setError(null);
  }, []);

  const hydrateReviewRecord = useCallback(
    (
      project: ProjectRecord,
      summaries: ProjectReviewSummary[],
      record: ProjectReviewRecord | null,
      options?: { readOnly?: boolean }
    ) => {
      resetTransientWorkspaceState();
      setActiveProject(project);
      setProjectReviews(summaries);
      setCreatingNewReview(false);
      setActiveProjectFlag(true);
      void loadProjectStore().then((store) => store.setActiveProjectId(project.id));

      if (!record) {
        setActiveReviewId(null);
        setViewingReadOnlyReview(false);
        setReview(null);
        setText(project.draftInputText ?? '');
        setBriefTitle(DEFAULT_BRIEF_TITLE);
        setBriefOverrides({});
        setChecklist([]);
        setAskQuestions([]);
        setPendingFollowup(null);
        setLastScopeCheck(null);
        setDraftSaved(false);
        setView('intake');
        return;
      }

      const isLatest = summaries.length === 0 || summaries[0].id === record.id;
      setActiveReviewId(record.id);
      setViewingReadOnlyReview(options?.readOnly ?? !isLatest);
      setText(record.review.requestText);
      setReview(record.review);
      setRailTab(record.railTab);
      setBriefTitle(record.briefTitle);
      setBriefOverrides(record.briefOverrides);
      setChecklist(record.checklist);
      const restoredQuestions =
        Array.isArray(record.askQuestions) && record.askQuestions.length > 0
          ? record.askQuestions
          : initAskQuestions(record.review.questions);
      setAskQuestions(pruneResolvedQuestions(restoredQuestions, record.review.items));
      setPendingFollowup(record.pendingFollowup ?? null);
      setLastScopeCheck(record.lastScopeCheck ?? null);
      setDraftSaved(true);
      setView('workspace');
    },
    [resetTransientWorkspaceState, setActiveProjectFlag]
  );

  const openReviewById = useCallback(
    async (
      targetId: string,
      requestedStep: ReviewRouteStep | null,
      options?: { replaceUrl?: boolean }
    ) => {
      resetTransientWorkspaceState();
      setCurrentDraftId(targetId);
      currentDraftIdRef.current = targetId;
      setView('loading');
      try {
        const [draftStore, projectStore] = await Promise.all([
          loadReviewDraftStore(),
          loadProjectStore(),
        ]);

        const rawDraft = await draftStore.loadReviewDraft(targetId);
        const runningTask = getActiveReviewTask(targetId);

        if (rawDraft) {
          const draft = draftStore.recoverInterruptedDraft(rawDraft, Boolean(runningTask));
          if (draft !== rawDraft) {
            void draftStore.saveReviewDraft(draft);
          }

          setOcrState(draft.ocr ?? null);
          setMeetingState(draft.meeting ?? null);
          setText(draft.text);
          setError(draft.lastError ?? null);

          if (draft.projectId) {
            const proj = await projectStore.getProject(draft.projectId);
            if (proj) {
              const summaries = await projectStore.listReviewSummaries(proj.id);
              setActiveProject(proj);
              setProjectReviews(summaries);
            }
          }

          if (currentDraftIdRef.current !== targetId) return;

          // Returning to a still-running analysis shows live progress without re-sending!
          if (runningTask && runningTask.kind === 'analyse') {
            setReview(null);
            setView('loading');
            setDraftHydrated(true);
            return;
          }

          // Returning to results (or draft already completed)
          if (
            draft.completedReviewId &&
            (requestedStep === 'results' || (requestedStep === null && draft.step === 'results'))
          ) {
            const rec = await projectStore.getReview(draft.completedReviewId);
            if (rec) {
              const proj = await projectStore.getProject(rec.projectId);
              if (proj) {
                const summaries = await projectStore.listReviewSummaries(proj.id);
                if (currentDraftIdRef.current !== targetId) return;
                void loadWorkspaceView();
                hydrateReviewRecord(proj, summaries, rec);
                setDraftHydrated(true);
                if (options?.replaceUrl) {
                  syncReviewUrl(targetId, 'results', 'replace');
                }
                return;
              }
            }
          }

          // Returning to source or quick check step
          setReview(null);
          setView('intake');
          setDraftHydrated(true);
          if (requestedStep === 'check' && !draft.ocr && !draft.meeting) {
            syncReviewUrl(targetId, 'source', 'replace');
          } else if (options?.replaceUrl) {
            syncReviewUrl(targetId, draft.ocr || draft.meeting ? 'check' : 'source', 'replace');
          }
          return;
        }

        // Fall back to direct completed ProjectReviewRecord ID (e.g. /reviews/rev_xxx/results)
        const directRecord = await projectStore.getReview(targetId);
        if (directRecord) {
          const project = await projectStore.getProject(directRecord.projectId);
          if (project) {
            const summaries = await projectStore.listReviewSummaries(project.id);
            const linkedDraft = await draftStore.findDraftByCompletedReviewId(directRecord.id);
            if (currentDraftIdRef.current !== targetId) return;
            setOcrState(linkedDraft?.ocr ?? null);
            setMeetingState(linkedDraft?.meeting ?? null);
            void loadWorkspaceView();
            hydrateReviewRecord(project, summaries, directRecord);
            setDraftHydrated(true);
            if (options?.replaceUrl || requestedStep !== 'results') {
              syncReviewUrl(targetId, 'results', 'replace');
            }
            return;
          }
        }

        // Neither draft nor completed review exists — show NotFound cleanly!
        if (currentDraftIdRef.current !== targetId) return;
        setDraftHydrated(true);
        setView('intake');
        setRoute('not-found');
        syncDocumentMeta('not-found');
      } catch {
        if (currentDraftIdRef.current !== targetId) return;
        setDraftHydrated(true);
        setView('intake');
      }
    },
    [hydrateReviewRecord, resetTransientWorkspaceState, syncReviewUrl]
  );

  // Boot hydration: honor explicit /reviews/:id or /reviews/new URLs first; otherwise restore active project on /.
  useEffect(() => {
    if (initialLoc.isNewReview) {
      const freshId = generateLocalDraftId();
      setCurrentDraftId(freshId);
      currentDraftIdRef.current = freshId;
      setDraftHydrated(true);
      syncReviewUrl(freshId, 'source', 'replace');
      return;
    }
    if (initialLoc.reviewId) {
      void openReviewById(initialLoc.reviewId, initialLoc.reviewStep);
      return;
    }
    if (!shouldHydrateOnBootRef.current) return;
    let active = true;
    const boot = async () => {
      try {
        const [store, draftStore] = await Promise.all([
          loadProjectStore(),
          loadReviewDraftStore(),
        ]);
        if (!active) return;

        const migration = legacyMigrationPendingRef.current
          ? await store.migrateLegacyWorkspaceDraftOnce()
          : { migrated: false, project: null };
        if (!active) return;

        const activeId =
          migration.migrated && migration.project
            ? migration.project.id
            : await store.getActiveProjectId();
        if (!active) return;

        if (!activeId) {
          setActiveProjectFlag(false);
          setView('intake');
          setText(loadDraftText());
          setDraftHydrated(true);
          return;
        }

        const project = await store.getProject(activeId);
        if (!active) return;
        if (!project) {
          setActiveProjectFlag(false);
          void store.setActiveProjectId(null);
          setView('intake');
          setText(loadDraftText());
          setDraftHydrated(true);
          return;
        }

        if (project.currentReviewId) {
          void loadWorkspaceView();
          const [summaries, latestReview, linkedDraft] = await Promise.all([
            store.listReviewSummaries(project.id),
            store.getReview(project.currentReviewId),
            draftStore.findDraftByCompletedReviewId(project.currentReviewId),
          ]);
          if (!active) return;
          if (latestReview) {
            const draftKey = linkedDraft?.reviewId ?? latestReview.id;
            setCurrentDraftId(draftKey);
            currentDraftIdRef.current = draftKey;
            setOcrState(linkedDraft?.ocr ?? null);
            setMeetingState(linkedDraft?.meeting ?? null);
            hydrateReviewRecord(project, summaries, latestReview);
            syncReviewUrl(draftKey, 'results', 'replace');
            setDraftHydrated(true);
            return;
          }
        }

        const summaries = await store.listReviewSummaries(project.id);
        if (!active) return;
        hydrateReviewRecord(project, summaries, null);
        setDraftHydrated(true);
      } catch {
        if (!active) return;
        setActiveProjectFlag(false);
        setView('intake');
        setText(loadDraftText());
        setDraftHydrated(true);
      }
    };
    void boot();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // Lazily resolve optional local browser account session and keep tabs synced.
  useEffect(() => {
    let active = true;
    const syncAccount = () => {
      let hasRawSession = false;
      try {
        hasRawSession = Boolean(window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY));
      } catch {
        hasRawSession = false;
      }
      if (!hasRawSession) {
        if (active) setAccount(null);
        return;
      }
      void loadAuthModule()
        .then((mod) => mod.resolveCurrentAccount())
        .then((resolved) => {
          if (active) setAccount(resolved);
        })
        .catch(() => {
          if (active) setAccount(null);
        });
    };

    syncAccount();

    const onStorage = (e: StorageEvent) => {
      if (e.key === AUTH_SESSION_STORAGE_KEY || e.key === null) {
        syncAccount();
      }
    };
    window.addEventListener('storage', onStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
        channel.onmessage = () => syncAccount();
      } catch {
        channel = null;
      }
    }

    return () => {
      active = false;
      window.removeEventListener('storage', onStorage);
      channel?.close();
    };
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
    let cancelTimer: (() => void) | null = null;
    const win = window as Window & {
      requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const fetchConfig = () => {
      if (!active) return;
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
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(fetchConfig, { timeout: 1800 });
      cancelTimer = () => win.cancelIdleCallback?.(id);
    } else {
      const id = window.setTimeout(fetchConfig, 800);
      cancelTimer = () => window.clearTimeout(id);
    }
    return () => {
      active = false;
      cancelTimer?.();
    };
  }, []);

  // Autosave per-review draft (text, OCR scan, audio recording Blob, edits, step, errors) in IndexedDB.
  useEffect(() => {
    if (!draftHydrated || view === 'loading') return;
    const hasContent =
      text.trim().length > 0 ||
      Boolean(ocrState) ||
      Boolean(meetingState) ||
      Boolean(review) ||
      Boolean(activeReviewId);
    if (!hasContent) return;

    const capturedDraftId = currentDraftIdRef.current;
    const capturedProjectId = activeProject?.id ?? null;
    const capturedCompletedId = activeReviewId ?? null;
    const capturedStep: ReviewRouteStep =
      view === 'workspace'
        ? 'results'
        : ocrState || meetingState
          ? 'check'
          : 'source';
    const capturedSourceKind = meetingState
      ? 'meeting'
      : ocrState
        ? 'document'
        : text.trim().length > 0
          ? 'text'
          : 'none';

    const persistDraft = () => {
      void loadReviewDraftStore()
        .then((store) =>
          store.patchReviewDraft(capturedDraftId, (prev) => ({
            ...prev,
            projectId: capturedProjectId,
            completedReviewId: capturedCompletedId,
            step: capturedStep,
            sourceKind: capturedSourceKind,
            text: textRef.current,
            ocr: ocrStateRef.current,
            meeting: meetingStateRef.current
              ? { ...meetingStateRef.current, consentConfirmed: true }
              : null,
            pendingOp: getActiveReviewTask(capturedDraftId)
              ? prev.pendingOp
              : null,
            lastError: error ? { message: error.message, canRetry: Boolean(error.canRetry) } : null,
          }))
        )
        .catch(() => {});
      if (view === 'intake' && capturedProjectId && !creatingNewReview) {
        void loadProjectStore()
          .then((store) => store.updateProject(capturedProjectId, { draftInputText: textRef.current }))
          .catch(() => {});
      } else if (view === 'intake' && !capturedProjectId) {
        saveDraftText(textRef.current);
      }
    };

    const timer = window.setTimeout(persistDraft, 250);
    intakeSaveTimerRef.current = timer;
    window.addEventListener('pagehide', persistDraft);
    return () => {
      window.clearTimeout(timer);
      if (intakeSaveTimerRef.current === timer) intakeSaveTimerRef.current = null;
      window.removeEventListener('pagehide', persistDraft);
    };
  }, [
    draftHydrated,
    view,
    text,
    ocrState,
    meetingState,
    review,
    error,
    activeProject?.id,
    activeReviewId,
    creatingNewReview,
  ]);

  // Debounce project-scoped review persistence so fast edits do not write IndexedDB on every keystroke.
  const latestWorkspaceStateRef = useRef({
    view,
    projectId: activeProject?.id ?? null,
    reviewId: activeReviewId,
    readOnly: viewingReadOnlyReview,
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
    projectId: activeProject?.id ?? null,
    reviewId: activeReviewId,
    readOnly: viewingReadOnlyReview,
    review,
    briefTitle,
    briefOverrides,
    checklist,
    askQuestions,
    railTab,
    pendingFollowup,
    lastScopeCheck,
  };

  const flushPendingWorkspaceSave = useCallback(async (): Promise<boolean> => {
    if (workspaceSaveTimerRef.current !== null) {
      window.clearTimeout(workspaceSaveTimerRef.current);
      workspaceSaveTimerRef.current = null;
    }
    const s = latestWorkspaceStateRef.current;
    if (s.view !== 'workspace' || !s.review || !s.projectId || !s.reviewId || s.readOnly) {
      return false;
    }
    try {
      const store = await loadProjectStore();
      const updated = await store.updateReview(s.projectId, s.reviewId, {
        review: s.review,
        briefTitle: s.briefTitle,
        briefOverrides: s.briefOverrides,
        checklist: s.checklist,
        askQuestions: s.askQuestions,
        railTab: s.railTab,
        pendingFollowup: s.pendingFollowup,
        lastScopeCheck: s.lastScopeCheck,
      });
      return Boolean(updated);
    } catch {
      return false;
    }
  }, []);

  const flushPendingIntakeSave = useCallback(async (): Promise<void> => {
    if (intakeSaveTimerRef.current !== null) {
      window.clearTimeout(intakeSaveTimerRef.current);
      intakeSaveTimerRef.current = null;
    }
    const targetProjectId = activeProjectIdRef.current;
    if (view !== 'intake') return;
    if (targetProjectId && !creatingNewReviewRef.current) {
      const store = await loadProjectStore();
      await store.updateProject(targetProjectId, { draftInputText: textRef.current }).catch(() => {});
    } else if (!targetProjectId) {
      saveDraftText(textRef.current);
    }
  }, [view]);

  useEffect(() => {
    if (
      view !== 'workspace' ||
      !review ||
      !activeProject?.id ||
      !activeReviewId ||
      viewingReadOnlyReview
    ) {
      return;
    }
    const capturedProjectId = activeProject.id;
    const capturedReviewId = activeReviewId;
    const snapshotPatch = {
      review,
      briefTitle,
      briefOverrides,
      checklist,
      askQuestions,
      railTab,
      pendingFollowup,
      lastScopeCheck,
    };

    const timer = window.setTimeout(() => {
      void loadProjectStore()
        .then((store) => store.updateReview(capturedProjectId, capturedReviewId, snapshotPatch))
        .then((saved) => {
          if (
            activeProjectIdRef.current === capturedProjectId &&
            activeReviewIdRef.current === capturedReviewId
          ) {
            setDraftSaved(Boolean(saved));
          }
        })
        .catch(() => {
          if (
            activeProjectIdRef.current === capturedProjectId &&
            activeReviewIdRef.current === capturedReviewId
          ) {
            setDraftSaved(false);
          }
        });
    }, 250);
    workspaceSaveTimerRef.current = timer;

    const flush = () => {
      void loadProjectStore()
        .then((store) => store.updateReview(capturedProjectId, capturedReviewId, snapshotPatch))
        .catch(() => {});
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearTimeout(timer);
      if (workspaceSaveTimerRef.current === timer) workspaceSaveTimerRef.current = null;
      window.removeEventListener('pagehide', flush);
    };
  }, [
    view,
    activeProject?.id,
    activeReviewId,
    viewingReadOnlyReview,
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
      const targetDraftId = currentDraftIdRef.current;
      const candidate = (overrideText ?? textRef.current).trim();
      const keepWorkspace = Boolean(options?.keepWorkspace);
      setError(null);

      if (!candidate) {
        setError({
          message: 'Paste a client message first, upload a file, or pick a sample below.',
        });
        return;
      }

      if (candidate.length < MIN_REQUEST_LENGTH) {
        setError({
          message: `This message is too short to review (${candidate.length} of ${MIN_REQUEST_LENGTH} characters). Paste the full message or add what the client wants, deadline, or budget.`,
        });
        return;
      }

      if (candidate.length > MAX_REQUEST_CHARS) {
        setError({
          message: `This message is too long (${candidate.length.toLocaleString('en-US')} characters). Shorten it to ${MAX_REQUEST_CHARS.toLocaleString('en-US')} characters or fewer, or remove older quoted replies.`,
        });
        return;
      }

      const task = startReviewTask(
        targetDraftId,
        'analyse',
        'Reading request...'
      );
      if (!task) return; // Block double-clicks for this exact review ID.

      const targetProjectId = activeProjectIdRef.current;
      const targetReviewId = activeReviewIdRef.current;
      const capturedOcr = ocrStateRef.current;
      const capturedMeeting = meetingStateRef.current;

      inFlightRef.current = true;
      void loadWorkspaceView();
      setText(candidate);
      setFilter({ kind: 'all' });
      setActiveItemId(null);
      setHoveredItemId(null);
      setRemovedUndo(null);

      // Persist pending operation so refresh can detect an interrupted request and offer Retry.
      void loadReviewDraftStore()
        .then((ds) =>
          ds.patchReviewDraft(targetDraftId, (prev) => ({
            ...prev,
            projectId: targetProjectId,
            step: 'loading',
            sourceKind: capturedMeeting ? 'meeting' : capturedOcr ? 'document' : 'text',
            text: candidate,
            ocr: capturedOcr,
            meeting: capturedMeeting ? { ...capturedMeeting, consentConfirmed: true } : null,
            pendingOp: {
              kind: 'analyse',
              startedAt: Date.now(),
              statusText: 'Reading and checking your request...',
            },
            lastError: null,
          }))
        )
        .catch(() => {});

      if (keepWorkspace) {
        setIsRerunning(true);
      } else {
        setView('loading');
        syncReviewUrl(targetDraftId, 'loading', 'push');
      }
      setAnnouncement('Reading request...');
      const stageTimer1 = window.setTimeout(() => {
        if (!isReviewTaskCurrent(targetDraftId, task.token)) return;
        updateReviewTaskStatus(targetDraftId, task.token, 'Matching exact quotes...');
        setAnnouncement('Matching exact quotes...');
      }, 1100);
      const stageTimer2 = window.setTimeout(() => {
        if (!isReviewTaskCurrent(targetDraftId, task.token)) return;
        updateReviewTaskStatus(targetDraftId, task.token, 'Checking quote blockers...');
        setAnnouncement('Checking quote blockers...');
      }, 2600);

      try {
        const response = await fetchWithTimeout('/api/review', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: candidate }),
          signal: task.controller.signal,
          timeoutMs: 45_000,
        });

        const parsed = await parseJsonResponse<ReviewResult>(response);

        // If user cancelled this review, discard late response completely.
        if (!isReviewTaskCurrent(targetDraftId, task.token)) {
          return;
        }

        if (!response.ok) {
          const message = buildHttpErrorMessage({
            status: response.status,
            payload: parsed.ok ? parsed.data : null,
            response,
            baseMessage: 'Could not review this request right now. Please try again.',
          });
          const errObj = { message, canRetry: response.status >= 429 || response.status >= 500 };
          void loadReviewDraftStore()
            .then((ds) =>
              ds.patchReviewDraft(targetDraftId, (prev) => ({
                ...prev,
                step: prev.ocr || prev.meeting ? 'check' : 'source',
                pendingOp: null,
                lastError: errObj,
              }))
            )
            .catch(() => {});
          if (currentDraftIdRef.current === targetDraftId) {
            setError(errObj);
            if (!keepWorkspace) {
              setView('intake');
              syncReviewUrl(targetDraftId, capturedOcr || capturedMeeting ? 'check' : 'source', 'replace');
            }
            setAnnouncement('');
          }
          return;
        }

        if (!parsed.ok || !Array.isArray(parsed.data.items)) {
          const errObj = {
            message: formatApiErrorMessage(
              'Could not review this request right now. Please try again.',
              'E-BAD',
              response.headers.get('x-request-id')
            ),
            canRetry: true,
          };
          void loadReviewDraftStore()
            .then((ds) =>
              ds.patchReviewDraft(targetDraftId, (prev) => ({
                ...prev,
                step: prev.ocr || prev.meeting ? 'check' : 'source',
                pendingOp: null,
                lastError: errObj,
              }))
            )
            .catch(() => {});
          if (currentDraftIdRef.current === targetDraftId) {
            setError(errObj);
            if (!keepWorkspace) {
              setView('intake');
              syncReviewUrl(targetDraftId, capturedOcr || capturedMeeting ? 'check' : 'source', 'replace');
            }
            setAnnouncement('');
          }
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
        const initialChecklist = syncChecklistWithItems([], result.items);
        const initialQuestions = initAskQuestions(result.questions);

        let nextProjectId = targetProjectId;
        let nextReviewId = targetReviewId;
        let savedProject: ProjectRecord | null = null;
        let savedSummaries: ProjectReviewSummary[] | null = null;

        const [store, draftStore] = await Promise.all([
          loadProjectStore(),
          loadReviewDraftStore(),
        ]);

        if (!isReviewTaskCurrent(targetDraftId, task.token)) {
          return;
        }

        if (!keepWorkspace) {
          if (!nextProjectId) {
            const autoProject = await store.createProject({
              name: deriveProjectNameFromRequest(candidate),
            });
            nextProjectId = autoProject.id;
          }
          const created = await store.createReviewForProject(nextProjectId, {
            review: result,
            briefTitle: DEFAULT_BRIEF_TITLE,
            briefOverrides: {},
            checklist: initialChecklist,
            askQuestions: initialQuestions,
            railTab: 'notes',
            pendingFollowup: null,
            lastScopeCheck: null,
          });
          savedProject = created.project;
          savedSummaries = await store.listReviewSummaries(nextProjectId);
          nextReviewId = created.review.id;
        } else if (nextProjectId && nextReviewId && !viewingReadOnlyReviewRef.current) {
          await store.updateReview(nextProjectId, nextReviewId, {
            review: result,
            briefTitle: DEFAULT_BRIEF_TITLE,
            briefOverrides: {},
            checklist: initialChecklist,
            askQuestions: initialQuestions,
            railTab: 'notes',
            pendingFollowup: null,
            lastScopeCheck: null,
          });
          savedSummaries = await store.listReviewSummaries(nextProjectId);
        }

        // Always persist completed result into the REQUESTING reviewId's draft!
        await draftStore.patchReviewDraft(targetDraftId, (prev) => ({
          ...prev,
          projectId: nextProjectId,
          completedReviewId: nextReviewId ?? prev.completedReviewId,
          step: 'results',
          text: candidate,
          ocr: capturedOcr,
          meeting: capturedMeeting ? { ...capturedMeeting, consentConfirmed: true } : null,
          pendingOp: null,
          lastError: null,
        }));

        // Late-response guard: NEVER mutate the currently open screen if user switched to another review!
        if (currentDraftIdRef.current !== targetDraftId) {
          return;
        }

        if (savedProject) {
          setActiveProject(savedProject);
          setActiveReviewId(nextReviewId);
          setViewingReadOnlyReview(false);
          setCreatingNewReview(false);
          setActiveProjectFlag(true);
          void store.setActiveProjectId(savedProject.id);
        }
        if (savedSummaries) {
          setProjectReviews(savedSummaries);
        }
        setDraftSaved(true);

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
        setChecklist(initialChecklist);
        setAskQuestions(initialQuestions);
        clearDraftText();
        setView('workspace');
        syncReviewUrl(targetDraftId, 'results', keepWorkspace ? 'replace' : 'push');
        setAnnouncement(buildAnnouncement(result));

        if (!keepWorkspace) {
          requestAnimationFrame(() => {
            document.getElementById('workspace-verdict-heading')?.focus();
          });
        }
      } catch (err) {
        if (!isReviewTaskCurrent(targetDraftId, task.token)) {
          return; // Cancelled by user — never touch anything.
        }
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const timedOut = isTimeoutError(err);
        const errObj = {
          message: formatApiErrorMessage(
            timedOut
              ? 'The review took too long and timed out. Tap Retry to try again — your text is still saved here.'
              : 'Could not connect to run the review. Check your internet connection and tap Retry. Your text is still saved here.',
            timedOut ? 'E-504' : 'E-NET'
          ),
          canRetry: true,
        };
        void loadReviewDraftStore()
          .then((ds) =>
            ds.patchReviewDraft(targetDraftId, (prev) => ({
              ...prev,
              step: prev.ocr || prev.meeting ? 'check' : 'source',
              pendingOp: null,
              lastError: errObj,
            }))
          )
          .catch(() => {});
        if (currentDraftIdRef.current === targetDraftId) {
          setError(errObj);
          if (!keepWorkspace) {
            setView('intake');
            syncReviewUrl(targetDraftId, capturedOcr || capturedMeeting ? 'check' : 'source', 'replace');
          }
          setAnnouncement('');
        }
      } finally {
        window.clearTimeout(stageTimer1);
        window.clearTimeout(stageTimer2);
        finishReviewTask(targetDraftId, task.token);
        inFlightRef.current = Boolean(getActiveReviewTask(currentDraftIdRef.current));
        if (currentDraftIdRef.current === targetDraftId) {
          setIsRerunning(false);
        }
      }
    },
    [setActiveProjectFlag, syncReviewUrl]
  );

  const handleCancelAnalysis = useCallback(() => {
    const targetDraftId = currentDraftIdRef.current;
    cancelReviewTask(targetDraftId);
    const hasQuickCheck = Boolean(ocrStateRef.current || meetingStateRef.current);
    void loadReviewDraftStore()
      .then((ds) =>
        ds.patchReviewDraft(targetDraftId, (prev) => ({
          ...prev,
          step: hasQuickCheck ? 'check' : 'source',
          pendingOp: null,
          lastError: null,
        }))
      )
      .catch(() => {});
    setError(null);
    setView('intake');
    setIsRerunning(false);
    syncReviewUrl(targetDraftId, hasQuickCheck ? 'check' : 'source', 'replace');
    setAnnouncement('Analysis cancelled.');
  }, [syncReviewUrl]);

  const handleRetrySubmit = useCallback(() => {
    void submitReview();
  }, [submitReview]);

  const handleRunAgain = useCallback(() => {
    if (viewingReadOnlyReviewRef.current) return;
    const current = reviewRef.current;
    if (current) {
      void submitReview(current.requestText, { keepWorkspace: true });
    }
  }, [submitReview]);

  // "New request" starts a brand-new isolated review ID WITHOUT deleting any prior review's saved sources.
  const executeNewRequest = useCallback(() => {
    void flushPendingWorkspaceSave();
    resetTransientWorkspaceState();
    const freshId = generateLocalDraftId();
    setCurrentDraftId(freshId);
    currentDraftIdRef.current = freshId;
    setActiveProject(null);
    setActiveReviewId(null);
    setProjectReviews([]);
    setViewingReadOnlyReview(false);
    setCreatingNewReview(false);
    setActiveProjectFlag(false);
    void loadProjectStore().then((store) => store.setActiveProjectId(null));
    setDraftSaved(false);
    setView('intake');
    setReview(null);
    setText('');
    setRailTab('notes');
    setBriefTitle(DEFAULT_BRIEF_TITLE);
    setBriefOverrides({});
    setChecklist([]);
    setAskQuestions([]);
    setPendingFollowup(null);
    setLastScopeCheck(null);
    setOcrState(null);
    setOcrModalOpen(false);
    setOcrModalLineId(null);
    setMeetingState(null);
    setMeetingModalOpen(false);
    setMeetingModalSegmentId(null);
    setAnnouncement('');
    clearDraftText();
    syncReviewUrl(freshId, 'source', 'push');
  }, [flushPendingWorkspaceSave, resetTransientWorkspaceState, setActiveProjectFlag, syncReviewUrl]);

  const handleNewRequest = useCallback(() => {
    const hasUnsavedOrActive =
      textRef.current.trim().length > 0 ||
      Boolean(ocrStateRef.current) ||
      Boolean(meetingStateRef.current);
    if (hasUnsavedOrActive && !reviewRef.current) {
      setConfirmState({
        title: 'Start over with a new review?',
        description:
          'Your current draft stays saved locally so you can return with browser Back. Starting over opens a blank review.',
        confirmLabel: 'Start new review',
        tone: 'default',
        action: 'start_over',
      });
      return;
    }
    executeNewRequest();
  }, [executeNewRequest]);

  const handleClearSourcesSilent = useCallback(() => {
    setOcrState(null);
    setOcrModalOpen(false);
    setOcrModalLineId(null);
    setMeetingState(null);
    setMeetingModalOpen(false);
    setMeetingModalSegmentId(null);
    const targetDraftId = currentDraftIdRef.current;
    void loadReviewDraftStore()
      .then((ds) =>
        ds.patchReviewDraft(targetDraftId, (prev) => ({
          ...prev,
          ocr: null,
          meeting: null,
          step: 'source',
        }))
      )
      .catch(() => {});
  }, []);

  const handleBackgroundTaskError = useCallback(
    (targetReviewId: string, errPayload: { message: string; canRetry: boolean }) => {
      void loadReviewDraftStore()
        .then((ds) =>
          ds.patchReviewDraft(targetReviewId, (prev) => ({
            ...prev,
            pendingOp: null,
            lastError: errPayload,
          }))
        )
        .catch(() => {});
    },
    []
  );

  const handleBackgroundTextExtracted = useCallback(
    (targetReviewId: string, extractedText: string) => {
      void loadReviewDraftStore()
        .then((ds) =>
          ds.patchReviewDraft(targetReviewId, (prev) => ({
            ...prev,
            text: extractedText,
            sourceKind: 'text',
            ocr: null,
            meeting: null,
            step: 'source',
            pendingOp: null,
          }))
        )
        .catch(() => {});
    },
    []
  );

  const handleOcrReady = useCallback(
    (next: IntakeOcrState, targetReviewId: string) => {
      // Always persist OCR result strictly to the requesting review's IndexedDB draft.
      void loadReviewDraftStore()
        .then((ds) =>
          ds.patchReviewDraft(targetReviewId, (prev) => ({
            ...prev,
            sourceKind: 'document',
            step: 'check',
            ocr: next,
            meeting: null,
            pendingOp: null,
            lastError: null,
          }))
        )
        .catch(() => {});

      if (currentDraftIdRef.current !== targetReviewId) {
        return; // Do not pollute whichever other review is currently open.
      }
      setError(null);
      setMeetingState(null);
      setMeetingModalOpen(false);
      setMeetingModalSegmentId(null);
      setOcrState(next);
      setOcrModalPage(next.pages[0]?.page ?? 1);
      setOcrModalLineId(null);
      syncReviewUrl(targetReviewId, 'check', 'push');
    },
    [syncReviewUrl]
  );

  const handleOcrUpdateLine = useCallback(
    (pageNum: number, lineId: string, nextText: string) => {
      setOcrState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.page !== pageNum
              ? p
              : {
                  ...p,
                  lines: p.lines.map((line) => {
                    if (line.id !== lineId) return line;
                    const edited = nextText !== line.originalText;
                    return {
                      ...line,
                      text: nextText,
                      edited,
                      uncertain: edited ? /\[unclear\]/i.test(nextText) : line.uncertain,
                    };
                  }),
                }
          ),
        };
      });
    },
    []
  );

  const handleOcrUndoLine = useCallback((pageNum: number, lineId: string) => {
    setOcrState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        pages: prev.pages.map((p) =>
          p.page !== pageNum
            ? p
            : {
                ...p,
                lines: p.lines.map((line) => {
                  if (line.id !== lineId) return line;
                  return {
                    ...line,
                    text: line.originalText,
                    edited: false,
                    uncertain: /\[unclear\]/i.test(line.originalText) || Boolean(line.note),
                  };
                }),
              }
        ),
      };
    });
  }, []);

  const handleOcrUndoAll = useCallback(() => {
    setOcrState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        pages: prev.pages.map((p) => ({
          ...p,
          lines: p.lines.map((line) => ({
            ...line,
            text: line.originalText,
            edited: false,
            uncertain: /\[unclear\]/i.test(line.originalText) || Boolean(line.note),
          })),
        })),
      };
    });
  }, []);

  const executeOcrRemove = useCallback(() => {
    const targetDraftId = currentDraftIdRef.current;
    setOcrState(null);
    setOcrModalOpen(false);
    setOcrModalLineId(null);
    setError(null);
    void loadReviewDraftStore()
      .then((ds) =>
        ds.patchReviewDraft(targetDraftId, (prev) => ({
          ...prev,
          ocr: null,
          sourceKind: prev.text.trim() ? 'text' : 'none',
          step: 'source',
        }))
      )
      .catch(() => {});
    if (view === 'intake') {
      syncReviewUrl(targetDraftId, 'source', 'replace');
    }
  }, [syncReviewUrl, view]);

  const handleOcrRemove = useCallback(() => {
    if (!ocrStateRef.current) return;
    setConfirmState({
      title: 'Remove uploaded document?',
      description:
        'This removes the scanned document and any text edits from this review. This cannot be undone.',
      confirmLabel: 'Remove file',
      tone: 'danger',
      action: 'remove_ocr',
    });
  }, []);

  const handleTrySampleScan = useCallback(() => {
    const targetDraftId = currentDraftIdRef.current;
    void import('./lib/ocrValidation.ts').then(({ createSampleOcrDocument }) => {
      if (currentDraftIdRef.current !== targetDraftId) return;
      const sample = createSampleOcrDocument();
      const next: IntakeOcrState = {
        file: sample.file,
        pages: sample.pages,
        modelUsed: 'Sample scan',
        editAllMode: false,
      };
      setError(null);
      setMeetingState(null);
      setMeetingModalOpen(false);
      setMeetingModalSegmentId(null);
      setOcrState(next);
      syncReviewUrl(targetDraftId, 'check', 'push');
    });
  }, [syncReviewUrl]);

  const handleOcrGetResults = useCallback(() => {
    const current = ocrStateRef.current;
    if (!current || getActiveReviewTask(currentDraftIdRef.current)) return;
    const confirmed = buildConfirmedTextLocal(current.pages);
    if (!confirmed.trim()) {
      setError({ message: 'There is no readable text to analyse yet.' });
      return;
    }
    setOcrState((prev) => (prev ? { ...prev, editAllMode: false } : prev));
    void submitReview(confirmed);
  }, [submitReview]);

  const handleOpenOcrSource = useCallback((location?: OcrSourceLocation) => {
    if (!ocrStateRef.current) return;
    if (location) {
      setOcrModalPage(location.page);
      setOcrModalLineId(location.lineId);
    } else {
      setOcrModalPage(ocrStateRef.current.pages[0]?.page ?? 1);
      setOcrModalLineId(null);
    }
    setOcrModalOpen(true);
  }, []);

  const handleEditOcrText = useCallback(() => {
    setOcrModalOpen(false);
    setOcrState((prev) => (prev ? { ...prev, editAllMode: true } : prev));
    setView('intake');
    syncReviewUrl(currentDraftIdRef.current, 'check', 'push');
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, [syncReviewUrl]);

  const handleMeetingReady = useCallback(
    (next: IntakeMeetingState, targetReviewId: string) => {
      // Always persist meeting recording & transcript strictly to the requesting review's IndexedDB draft.
      void loadReviewDraftStore()
        .then((ds) =>
          ds.patchReviewDraft(targetReviewId, (prev) => ({
            ...prev,
            sourceKind: 'meeting',
            step: 'check',
            meeting: { ...next, consentConfirmed: true },
            ocr: null,
            pendingOp: null,
            lastError: null,
          }))
        )
        .catch(() => {});

      if (currentDraftIdRef.current !== targetReviewId) {
        return; // Do not pollute whichever other review is currently open.
      }
      setError(null);
      setOcrState(null);
      setOcrModalOpen(false);
      setOcrModalLineId(null);
      setMeetingState(next);
      setMeetingModalSegmentId(next.segments[0]?.id ?? null);
      syncReviewUrl(targetReviewId, 'check', 'push');
    },
    [syncReviewUrl]
  );

  const handleMeetingUpdateSegment = useCallback((segmentId: string, nextText: string) => {
    setMeetingState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        segments: prev.segments.map((seg) => {
          if (seg.id !== segmentId) return seg;
          const edited =
            nextText !== seg.originalText || seg.speaker !== seg.originalSpeaker;
          return {
            ...seg,
            text: nextText,
            edited,
            uncertain:
              nextText !== seg.originalText
                ? /\[unclear\]/i.test(nextText)
                : seg.uncertain,
          };
        }),
      };
    });
  }, []);

  const handleMeetingUndoSegment = useCallback((segmentId: string) => {
    setMeetingState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        segments: prev.segments.map((seg) => {
          if (seg.id !== segmentId) return seg;
          return {
            ...seg,
            text: seg.originalText,
            speaker: seg.originalSpeaker,
            edited: false,
            uncertain: /\[unclear\]/i.test(seg.originalText) || Boolean(seg.note),
          };
        }),
      };
    });
  }, []);

  const handleMeetingRenameSpeaker = useCallback(
    (originalSpeaker: string, nextName: string) => {
      const trimmed = nextName.trim();
      const targetName = trimmed || originalSpeaker;
      setMeetingState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          segments: prev.segments.map((seg) => {
            if (seg.originalSpeaker !== originalSpeaker) return seg;
            return {
              ...seg,
              speaker: targetName,
              edited: seg.text !== seg.originalText || targetName !== seg.originalSpeaker,
            };
          }),
        };
      });
    },
    []
  );

  const handleMeetingUndoAll = useCallback(() => {
    setMeetingState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        segments: prev.segments.map((seg) => ({
          ...seg,
          text: seg.originalText,
          speaker: seg.originalSpeaker,
          edited: false,
          uncertain: /\[unclear\]/i.test(seg.originalText) || Boolean(seg.note),
        })),
      };
    });
  }, []);

  const executeMeetingDelete = useCallback(() => {
    const targetDraftId = currentDraftIdRef.current;
    setMeetingState(null);
    setMeetingModalOpen(false);
    setMeetingModalSegmentId(null);
    setError(null);
    void loadReviewDraftStore()
      .then((ds) =>
        ds.patchReviewDraft(targetDraftId, (prev) => ({
          ...prev,
          meeting: null,
          sourceKind: prev.text.trim() ? 'text' : 'none',
          step: prev.completedReviewId ? 'results' : 'source',
        }))
      )
      .catch(() => {});
    if (view === 'intake') {
      syncReviewUrl(targetDraftId, 'source', 'replace');
    }
  }, [syncReviewUrl, view]);

  const handleMeetingDelete = useCallback(() => {
    if (!meetingStateRef.current) return;
    setConfirmState({
      title: 'Delete this recording?',
      description:
        'This deletes the saved audio recording and transcript edits from this review. This cannot be undone.',
      confirmLabel: 'Delete recording',
      tone: 'danger',
      action: 'delete_meeting',
    });
  }, []);

  const handleTrySampleMeeting = useCallback(() => {
    const targetDraftId = currentDraftIdRef.current;
    void import('./lib/meetingValidation.ts').then(({ createSampleMeetingData }) => {
      if (currentDraftIdRef.current !== targetDraftId) return;
      const sample = createSampleMeetingData();
      setError(null);
      setOcrState(null);
      setOcrModalOpen(false);
      setOcrModalLineId(null);
      setMeetingState({
        file: sample.file,
        segments: sample.segments,
        modelUsed: 'Sample meeting',
        editAllMode: false,
      });
      syncReviewUrl(targetDraftId, 'check', 'push');
    });
  }, [syncReviewUrl]);

  const handleMeetingGetResults = useCallback(() => {
    const current = meetingStateRef.current;
    if (!current || getActiveReviewTask(currentDraftIdRef.current)) return;
    const transcript = buildMeetingTranscriptLocal(current.segments);
    if (!transcript.trim()) {
      setError({ message: 'There is no readable speech to analyse yet.' });
      return;
    }
    setMeetingState((prev) => (prev ? { ...prev, editAllMode: false } : prev));
    void submitReview(transcript);
  }, [submitReview]);

  const handleOpenMeetingSource = useCallback((location?: MeetingSourceLocation) => {
    if (!meetingStateRef.current) return;
    if (location) {
      setMeetingModalSegmentId(location.segmentId);
      setMeetingPlayNonce((n) => n + 1);
    } else {
      setMeetingModalSegmentId(meetingStateRef.current.segments[0]?.id ?? null);
    }
    setMeetingModalOpen(true);
  }, []);

  const handleEditMeetingText = useCallback(() => {
    setMeetingModalOpen(false);
    setMeetingState((prev) => (prev ? { ...prev, editAllMode: true } : prev));
    setView('intake');
    syncReviewUrl(currentDraftIdRef.current, 'check', 'push');
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, [syncReviewUrl]);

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
      if (!current || composerLoading || viewingReadOnlyReviewRef.current) return;
      const reqProjectId = activeProjectIdRef.current;
      const reqReviewId = activeReviewIdRef.current;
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
        const response = await fetchWithTimeout('/api/followup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          timeoutMs: 45_000,
          body: JSON.stringify({
            originalText: current.requestText,
            newText: replyText,
            items: compactItems,
            replies: existingReplies.map((r) => r.text),
          }),
        });

        const parsed = await parseJsonResponse<FollowupResponse>(response);

        // Guard against project/review switches while waiting for /api/followup.
        if (
          activeProjectIdRef.current !== reqProjectId ||
          activeReviewIdRef.current !== reqReviewId
        ) {
          return;
        }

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
        const timedOut = isTimeoutError(err);
        setComposerError({
          message: formatApiErrorMessage(
            timedOut
              ? 'Comparing this reply took too long and timed out. Tap Retry — your text is still here.'
              : 'Network error while reading the reply. Check your connection and try again.',
            timedOut ? 'E-504' : 'E-NET'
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
    const buildProposalEvidence = (
      targetStatus: ItemStatus,
      sourceId: string,
      quote: string,
      start: number | null,
      end: number | null,
      label: string
    ) => {
      const trimmedQuote = quote.trim();
      const hasExactSpan = trimmedQuote.length > 0 && start !== null && end !== null;
      const isDirect =
        hasExactSpan &&
        label.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') ===
          trimmedQuote.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
      return {
        evidenceType: (isDirect ? 'direct_quote' : 'paraphrase') as 'direct_quote' | 'paraphrase',
        evidenceLabel: (
          targetStatus === 'confirmed'
            ? isDirect
              ? 'direct_quote'
              : 'paraphrase'
            : 'uncertain'
        ) as 'direct_quote' | 'paraphrase' | 'uncertain',
        evidence: hasExactSpan
          ? [
              {
                sourceId,
                exactText: trimmedQuote,
                start,
                end,
                found: true,
              },
            ]
          : [],
        confidence: (targetStatus === 'confirmed' ? 'high' : 'medium') as 'high' | 'medium',
      };
    };

    const EXCLUSION_RE =
      /\b(no|not|without|exclude[sd]?|drop(?:ped)?|remove[sd]?|cut|defer(?:red)?|out of scope|phase\s*2\s*only|skip(?:ped)?|don['’]?t need|do not need)\b/i;
    const HEDGE_RE = /\b(not sure|not decided|not certain|not clear|not yet|not known|whether or not)\b/i;
    const STOP_WORDS = new Set([
      'no', 'not', 'without', 'need', 'needs', 'needed', 'want', 'wants', 'wanted',
      'include', 'included', 'includes', 'exclude', 'excluded', 'excludes',
      'phase', 'one', 'two', 'only', 'just', 'for', 'the', 'and', 'from', 'with',
      'this', 'that', 'will', 'are', 'have', 'has', 'had', 'client', 'said', 'says',
      'actually', 'maybe', 'keep', 'scope', 'out', 'drop', 'dropped', 'remove',
      'removed', 'cut', 'defer', 'deferred', 'skip', 'skipped', 'feature', 'features',
      'page', 'pages', 'item', 'items', 'add', 'added', 'build', 'site', 'website',
      'project', 'please', 'thanks', 'sorry', 'now', 'later', 'first', 'second',
      'version', 'mvp', 'confirmed', 'unclear', 'part', 'into', 'our', 'your', 'they',
      'them', 'their', 'about', 'after', 'before', 'during', 'also', 'can', 'could',
      'should', 'would', 'won', 'don', 'doesn', 'didn', 'isn', 'aren', 'wasn', 'weren',
    ]);
    const DISTINCTIVE_FEATURE_WORDS = new Set([
      'portal', 'chat', 'booking', 'bookings', 'payment', 'payments', 'checkout',
      'cart', 'ecommerce', 'store', 'shop', 'admin', 'cms', 'blog', 'forum',
      'dashboard', 'analytics', 'newsletter', 'search', 'calendar', 'login',
      'auth', 'account', 'accounts', 'notifications', 'multilingual', 'translation',
      'reviews', 'subscription', 'subscriptions', 'invoice', 'invoicing',
    ]);
    const extractKeywords = (raw: string): Set<string> => {
      const tokens = raw
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
      return new Set(tokens);
    };

    const reconcileExcludedConfirmedItems = (
      items: ReviewItem[],
      excludeItemId?: string
    ): ReviewItem[] => {
      const proposalTopic =
        proposal.kind === 'update'
          ? items.find((i) => i.id === proposal.itemId)?.topic
          : proposal.topic;
      const proposalCategory = proposal.kind === 'update' ? '' : (proposal.category ?? '');
      const isScopeLikeProposal =
        proposalTopic === 'features' ||
        proposalTopic === 'pages' ||
        /feature|scope|page|deliverable/i.test(proposalCategory);
      const combinedText = `${proposal.label ?? ''} ${proposal.quote ?? ''}`;
      const isExclusionProposal =
        isScopeLikeProposal &&
        EXCLUSION_RE.test(combinedText) &&
        !HEDGE_RE.test(combinedText);
      if (!isExclusionProposal) return items;

      const exclWords = extractKeywords(combinedText);
      if (exclWords.size === 0) return items;
      const supersededReason = `Superseded by follow-up exclusion: "${proposal.quote}"`;

      return items.map((item) => {
        if (excludeItemId && item.id === excludeItemId) return item;
        if (item.status !== 'confirmed') return item;
        if (EXCLUSION_RE.test(item.label) || EXCLUSION_RE.test(item.quote ?? '')) return item;
        const compatibleTopic =
          item.topic === proposalTopic ||
          item.topic === 'features' ||
          item.topic === 'pages' ||
          /feature|scope|page|deliverable/i.test(item.category ?? '');
        if (!compatibleTopic) return item;
        const itemWords = extractKeywords(item.label);
        if (itemWords.size === 0) return item;
        let overlap = 0;
        let matchedDistinctive = false;
        for (const word of itemWords) {
          if (exclWords.has(word)) {
            overlap += 1;
            if (DISTINCTIVE_FEATURE_WORDS.has(word)) matchedDistinctive = true;
          }
        }
        const matches =
          itemWords.size === 1
            ? overlap >= 1
            : overlap >= 2 || overlap / itemWords.size >= 0.6 || matchedDistinctive;
        if (!matches) return item;
        return {
          ...item,
          status: 'unclear' as const,
          reason: supersededReason,
          evidenceReason: supersededReason,
          history: [
            ...(item.history ?? []),
            {
              at: now,
              from: item.status,
              to: 'unclear' as const,
              sourceId: proposal.sourceId,
              quote: proposal.quote,
              by: 'model' as const,
            },
          ],
        };
      });
    };

    if (proposal.kind === 'update') {
      const updated = currentItems.map((item) => {
        if (item.id !== proposal.itemId) return item;
        const nextLabel = proposal.label || item.label;
        const ev = buildProposalEvidence(
          proposal.toStatus,
          proposal.sourceId,
          proposal.quote,
          proposal.start,
          proposal.end,
          nextLabel
        );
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
          label: nextLabel,
          statement: nextLabel,
          quote: proposal.quote,
          start: proposal.start,
          end: proposal.end,
          sourceId: proposal.sourceId,
          reason: proposal.reason,
          evidenceType: ev.evidenceType,
          evidenceLabel: ev.evidenceLabel,
          evidence: ev.evidence,
          confidence: ev.confidence,
          evidenceReason: proposal.reason,
          history: [...(item.history ?? []), entry],
        };
      });
      return reconcileExcludedConfirmedItems(updated, proposal.itemId);
    }

    const ev = buildProposalEvidence(
      proposal.status,
      proposal.sourceId,
      proposal.quote,
      proposal.start,
      proposal.end,
      proposal.label
    );

    const newItem: ReviewItem = {
      id: `followup-${now}-${Math.random().toString(36).slice(2, 7)}`,
      status: proposal.status,
      category: proposal.category,
      label: proposal.label,
      statement: proposal.label,
      quote: proposal.quote,
      start: proposal.start,
      end: proposal.end,
      reason: proposal.reason,
      topic: proposal.topic,
      origin: 'model',
      sourceId: proposal.sourceId,
      evidenceType: ev.evidenceType,
      evidenceLabel: ev.evidenceLabel,
      evidence: ev.evidence,
      confidence: ev.confidence,
      evidenceReason: proposal.reason,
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

    // Replace a stale "missing" placeholder for the same topic when adding a confirmed/unclear item.
    const filtered = currentItems.filter(
      (item) => !(item.topic === proposal.topic && item.status === 'missing')
    );

    // If an approved follow-up explicitly excludes a feature from scope/Phase 1,
    // mark any superseded confirmed positive feature note as unclear so both aren't active.
    const reconciled = reconcileExcludedConfirmedItems(filtered);

    return [...reconciled, newItem];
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
      if (viewingReadOnlyReviewRef.current) return;
      const currentReview = reviewRef.current;
      const currentPending = pendingFollowupRef.current;
      if (!currentReview || !currentPending) return;
      const snapshot: ApprovalUndoSnapshot = {
        label: `Approved: ${proposal.label}`,
        review: currentReview,
        checklist: checklistRef.current,
        askQuestions: askQuestions,
        pendingFollowup: currentPending,
      };
      const nextItems = sortReviewItems(
        applyProposalToItems(currentReview.items, proposal, Date.now())
      );
      const settledTopics = new Set<DecisionTopic>();
      const nextStatus = proposal.kind === 'update' ? proposal.toStatus : proposal.status;
      if (nextStatus === 'confirmed') {
        const resolvedTopic =
          proposal.kind === 'update'
            ? nextItems.find((i) => i.id === proposal.itemId)?.topic
            : proposal.topic;
        if (resolvedTopic) settledTopics.add(resolvedTopic);
      }
      const remaining = currentPending.proposals.filter((p) => p.id !== proposal.id);
      const { nextConflicts, addedQuestions, suggestedClose } = mergeApprovedFollowupConflicts(
        currentReview,
        [proposal],
        currentPending.conflicts,
        currentPending.sourceLabel
      );

      const nextReview: ReviewResult = { ...currentReview, items: nextItems, conflicts: nextConflicts };
      const nextAskQuestions = (() => {
        const ids = new Set(askQuestions.map((q) => q.id));
        const merged = [
          ...addedQuestions.filter((q) => !ids.has(q.id)),
          ...askQuestions,
        ];
        return pruneResolvedQuestions(merged, nextItems, settledTopics);
      })();
      const nextChecklist = syncChecklistWithItems(checklistRef.current, nextItems);
      const nextPending = remaining.length > 0 ? { ...currentPending, proposals: remaining } : null;

      setReview(nextReview);
      setAskQuestions(nextAskQuestions);
      if (suggestedClose) {
        setCloseConflictSuggestion(suggestedClose);
      }
      setChecklist(nextChecklist);
      setPendingFollowup(nextPending);
      if (activeProjectIdRef.current && activeReviewIdRef.current && !viewingReadOnlyReviewRef.current) {
        const pid = activeProjectIdRef.current;
        const rid = activeReviewIdRef.current;
        const latest = latestWorkspaceStateRef.current;
        void loadProjectStore()
          .then((store) =>
            store.updateReview(pid, rid, {
              review: nextReview,
              briefTitle: latest.briefTitle,
              briefOverrides: latest.briefOverrides,
              checklist: nextChecklist,
              askQuestions: nextAskQuestions,
              railTab: latest.railTab,
              pendingFollowup: nextPending,
              lastScopeCheck: latest.lastScopeCheck,
            })
          )
          .catch(() => {});
      }
      scheduleApprovalUndo(snapshot);
      setAnnouncement(`Approved change: ${proposal.label}. Undo available for 6 seconds.`);
    },
    [askQuestions, scheduleApprovalUndo]
  );

  const handleSkipProposal = useCallback((proposalId: string) => {
    if (viewingReadOnlyReviewRef.current) return;
    setPendingFollowup((prev) => {
      if (!prev) return null;
      const remaining = prev.proposals.filter((p) => p.id !== proposalId);
      return remaining.length > 0 ? { ...prev, proposals: remaining } : null;
    });
  }, []);

  const handleApproveAllProposals = useCallback(() => {
    if (viewingReadOnlyReviewRef.current) return;
    const currentReview = reviewRef.current;
    const currentPending = pendingFollowupRef.current;
    if (!currentReview || !currentPending || currentPending.proposals.length === 0) return;
    const count = currentPending.proposals.length;
    const snapshot: ApprovalUndoSnapshot = {
      label: `Approved ${count} ${count === 1 ? 'change' : 'changes'}.`,
      review: currentReview,
      checklist: checklistRef.current,
      askQuestions: askQuestions,
      pendingFollowup: currentPending,
    };
    const now = Date.now();
    let nextItems = currentReview.items;
    const settledTopics = new Set<DecisionTopic>();
    currentPending.proposals.forEach((proposal, idx) => {
      nextItems = applyProposalToItems(nextItems, proposal, now + idx);
      const nextStatus = proposal.kind === 'update' ? proposal.toStatus : proposal.status;
      if (nextStatus === 'confirmed') {
        const resolvedTopic =
          proposal.kind === 'update'
            ? nextItems.find((i) => i.id === proposal.itemId)?.topic
            : proposal.topic;
        if (resolvedTopic) settledTopics.add(resolvedTopic);
      }
    });
    const sorted = sortReviewItems(nextItems);
    const { nextConflicts, addedQuestions, suggestedClose } = mergeApprovedFollowupConflicts(
      currentReview,
      currentPending.proposals,
      currentPending.conflicts,
      currentPending.sourceLabel
    );

    const nextReview: ReviewResult = { ...currentReview, items: sorted, conflicts: nextConflicts };
    const nextAskQuestions = (() => {
      const ids = new Set(askQuestions.map((q) => q.id));
      const merged = [
        ...addedQuestions.filter((q) => !ids.has(q.id)),
        ...askQuestions,
      ];
      return pruneResolvedQuestions(merged, sorted, settledTopics);
    })();
    const nextChecklist = syncChecklistWithItems(checklistRef.current, sorted);

    // Clear any queued debounced save and persist atomically to IndexedDB immediately.
    if (workspaceSaveTimerRef.current !== null) {
      window.clearTimeout(workspaceSaveTimerRef.current);
      workspaceSaveTimerRef.current = null;
    }

    reviewRef.current = nextReview;
    checklistRef.current = nextChecklist;
    pendingFollowupRef.current = null;

    setReview(nextReview);
    setAskQuestions(nextAskQuestions);
    if (suggestedClose) {
      setCloseConflictSuggestion(suggestedClose);
    }
    setChecklist(nextChecklist);
    setPendingFollowup(null);

    if (activeProjectIdRef.current && activeReviewIdRef.current && !viewingReadOnlyReviewRef.current) {
      const pid = activeProjectIdRef.current;
      const rid = activeReviewIdRef.current;
      const latest = latestWorkspaceStateRef.current;
      void loadProjectStore()
        .then((store) =>
          store.updateReview(pid, rid, {
            review: nextReview,
            briefTitle: latest.briefTitle,
            briefOverrides: latest.briefOverrides,
            checklist: nextChecklist,
            askQuestions: nextAskQuestions,
            railTab: latest.railTab,
            pendingFollowup: null,
            lastScopeCheck: latest.lastScopeCheck,
          })
        )
        .then((saved) => {
          if (
            activeProjectIdRef.current === pid &&
            activeReviewIdRef.current === rid
          ) {
            setDraftSaved(Boolean(saved));
          }
        })
        .catch(() => {
          if (
            activeProjectIdRef.current === pid &&
            activeReviewIdRef.current === rid
          ) {
            setDraftSaved(false);
          }
        });
    }

    scheduleApprovalUndo(snapshot);
    setAnnouncement(`Approved ${count} ${count === 1 ? 'change' : 'changes'}. Undo available for 6 seconds.`);
  }, [askQuestions, scheduleApprovalUndo]);

  const handleUndoApproval = useCallback(() => {
    if (viewingReadOnlyReviewRef.current) return;
    setApprovalUndo((prev) => {
      if (!prev) return null;
      if (approvalUndoTimerRef.current !== null) window.clearTimeout(approvalUndoTimerRef.current);
      reviewRef.current = prev.review;
      checklistRef.current = prev.checklist;
      pendingFollowupRef.current = prev.pendingFollowup;
      setReview(prev.review);
      setChecklist(prev.checklist);
      setAskQuestions(prev.askQuestions);
      setPendingFollowup(prev.pendingFollowup);
      if (activeProjectIdRef.current && activeReviewIdRef.current && !viewingReadOnlyReviewRef.current) {
        const pid = activeProjectIdRef.current;
        const rid = activeReviewIdRef.current;
        const latest = latestWorkspaceStateRef.current;
        void loadProjectStore()
          .then((store) =>
            store.updateReview(pid, rid, {
              review: prev.review,
              briefTitle: latest.briefTitle,
              briefOverrides: latest.briefOverrides,
              checklist: prev.checklist,
              askQuestions: prev.askQuestions,
              railTab: latest.railTab,
              pendingFollowup: prev.pendingFollowup,
              lastScopeCheck: latest.lastScopeCheck,
            })
          )
          .catch(() => {});
      }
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
      if (viewingReadOnlyReviewRef.current) return;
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
    if (viewingReadOnlyReviewRef.current) return;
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
    if (viewingReadOnlyReviewRef.current) return;
    setReview((prev) => {
      if (!prev) return prev;
      const sources = getReviewSources(prev);
      const updated = prev.items.map((item) => {
        if (item.id !== itemId) return item;
        const verified = verifyRequirementEvidence({
          statement: nextLabel,
          evidenceType: item.evidenceType ?? (item.status === 'missing' ? 'assumption' : 'paraphrase'),
          evidence:
            item.evidence && item.evidence.length > 0
              ? item.evidence.map((e) => ({ sourceId: e.sourceId, exactText: e.exactText }))
              : item.quote
                ? [{ sourceId: item.sourceId || 'request', exactText: item.quote }]
                : [],
          confidence: item.confidence ?? 'medium',
          reason: item.evidenceReason ?? item.reason,
          sources,
          hasConflict: item.hasConflict,
        });
        return {
          ...item,
          label: nextLabel,
          statement: nextLabel,
          edited: true,
          editedByUser: true,
          evidenceType: verified.evidenceType,
          evidenceLabel: verified.evidenceLabel,
          evidence: verified.evidence,
          confidence: verified.confidence,
          evidenceReason: verified.evidenceReason,
          quote:
            verified.primaryMatch && verified.allowQuotationStyle
              ? verified.primaryMatch.matchedText
              : verified.evidenceLabel === 'assumption' && !verified.primaryMatch
                ? null
                : item.quote,
          start:
            verified.primaryMatch && verified.allowQuotationStyle
              ? verified.primaryMatch.start
              : verified.evidenceLabel === 'unsupported' ||
                  (verified.evidenceLabel === 'assumption' && !verified.primaryMatch)
                ? null
                : item.start,
          end:
            verified.primaryMatch && verified.allowQuotationStyle
              ? verified.primaryMatch.end
              : verified.evidenceLabel === 'unsupported' ||
                  (verified.evidenceLabel === 'assumption' && !verified.primaryMatch)
                ? null
                : item.end,
        };
      });
      setChecklist((prevList) => syncChecklistWithItems(prevList, updated));
      return { ...prev, items: updated };
    });
  }, []);

  const handleVerifyItem = useCallback(
    (itemId: string, action: 'confirm' | 'reject' | 'restore') => {
      if (viewingReadOnlyReviewRef.current) return;
      const current = reviewRef.current;
      if (!current) return;
      const updated = current.items.map((item) => {
        if (item.id !== itemId) return item;
        if (action === 'confirm') {
          // Confirming records Verified by user while KEEPING the evidence label intact.
          return {
            ...item,
            verifiedByUser: true,
            verificationState: 'confirmed' as const,
          };
        }
        if (action === 'reject') {
          return {
            ...item,
            verificationState: 'rejected' as const,
          };
        }
        return {
          ...item,
          verificationState: undefined,
        };
      });
      setReview({ ...current, items: updated });
      setChecklist((prevList) => syncChecklistWithItems(prevList, updated));
      if (action === 'confirm') {
        setAnnouncement('Verified by user. Evidence label kept.');
      } else if (action === 'reject') {
        setAnnouncement('Item rejected and excluded from brief and exports.');
      } else {
        setAnnouncement('Item restored.');
      }
    },
    []
  );

  const handleRemoveItem = useCallback((itemId: string) => {
    if (viewingReadOnlyReviewRef.current) return;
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
    if (viewingReadOnlyReviewRef.current) return;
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
    if (viewingReadOnlyReviewRef.current) return;
    setBriefOverrides((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleResetBriefField = useCallback((key: BriefFieldKey) => {
    if (viewingReadOnlyReviewRef.current) return;
    setBriefOverrides((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const handleToggleChecklist = useCallback((id: string) => {
    if (viewingReadOnlyReviewRef.current) return;
    setChecklist((prev) =>
      prev.map((row) => (row.id === id ? { ...row, checked: !row.checked } : row))
    );
  }, []);

  const handleUpdateChecklistText = useCallback((id: string, textValue: string) => {
    if (viewingReadOnlyReviewRef.current) return;
    setChecklist((prev) =>
      prev.map((row) => (row.id === id ? { ...row, text: textValue, edited: true } : row))
    );
  }, []);

  const handleAddChecklistItem = useCallback((textValue: string) => {
    if (viewingReadOnlyReviewRef.current) return;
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
    if (viewingReadOnlyReviewRef.current) return;
    setChecklist((prev) => prev.filter((row) => row.id !== id));
  }, []);

  const handleToggleAskQuestion = useCallback((id: string) => {
    if (viewingReadOnlyReviewRef.current) return;
    setAskQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, selected: !q.selected } : q))
    );
  }, []);

  const handleUpdateAskQuestionText = useCallback((id: string, textValue: string) => {
    if (viewingReadOnlyReviewRef.current) return;
    setAskQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, text: textValue, edited: true } : q))
    );
  }, []);

  const handleResolveConflict = useCallback((conflictId: string) => {
    if (viewingReadOnlyReviewRef.current) return;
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
    if (viewingReadOnlyReviewRef.current) return;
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
      if (viewingReadOnlyReviewRef.current) return;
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
        trackEvent('scope_locked', { version: latest.version });
      }
    },
    []
  );

  const handleToggleClientConfirmed = useCallback((version: number, confirmed: boolean) => {
    if (viewingReadOnlyReviewRef.current) return;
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
      if (!current || scopeCheckLoading || viewingReadOnlyReviewRef.current) return;
      const reqProjectId = activeProjectIdRef.current;
      const reqReviewId = activeReviewIdRef.current;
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
        const response = await fetchWithTimeout('/api/scope-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          timeoutMs: 45_000,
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
        if (
          activeProjectIdRef.current !== reqProjectId ||
          activeReviewIdRef.current !== reqReviewId
        ) {
          return;
        }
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
        const timedOut = isTimeoutError(err);
        setScopeCheckError({
          message: formatApiErrorMessage(
            timedOut
              ? 'Scope check took too long and timed out. Tap Retry — your message is still here.'
              : 'Network error while checking against scope. Check your connection and try again.',
            timedOut ? 'E-504' : 'E-NET'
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
    if (viewingReadOnlyReviewRef.current) return;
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
    if (viewingReadOnlyReviewRef.current) return;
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
    if (viewingReadOnlyReviewRef.current) return;
    setLastScopeCheck((prev) => {
      if (!prev) return prev;
      const set = new Set(prev.leftOutIds);
      if (set.has(itemId)) set.delete(itemId);
      else set.add(itemId);
      return { ...prev, leftOutIds: Array.from(set) };
    });
  }, []);

  const handleDismissPendingFollowup = useCallback(() => {
    if (viewingReadOnlyReviewRef.current) return;
    setPendingFollowup(null);
  }, []);

  const handleDismissCloseConflictSuggestion = useCallback(() => {
    setCloseConflictSuggestion(null);
  }, []);

  const showWorkspaceShell = view === 'loading' || (view === 'workspace' && review !== null);
  const isOrganizersPage = route === 'organizers';
  const isToolPage = route === 'tool';

  // Defer WebGL shader chunk fetch until after window.load + idle, and skip it on mobile/low-end/reduced-motion devices.
  useEffect(() => {
    if (!isToolPage || showWorkspaceShell || shaderReady) return;
    if (!shouldEnableHomeShader()) return;
    let cancelled = false;
    let cancelIdle: (() => void) | null = null;
    const win = window as Window & {
      requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const scheduleShader = () => {
      if (cancelled) return;
      if (typeof win.requestIdleCallback === 'function') {
        const id = win.requestIdleCallback(
          () => {
            if (!cancelled) setShaderReady(true);
          },
          { timeout: 1500 }
        );
        cancelIdle = () => win.cancelIdleCallback?.(id);
      } else {
        const id = window.setTimeout(() => {
          if (!cancelled) setShaderReady(true);
        }, 700);
        cancelIdle = () => window.clearTimeout(id);
      }
    };
    if (document.readyState === 'complete') {
      scheduleShader();
      return () => {
        cancelled = true;
        cancelIdle?.();
      };
    }
    window.addEventListener('load', scheduleShader, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('load', scheduleShader);
      cancelIdle?.();
    };
  }, [isToolPage, showWorkspaceShell, shaderReady]);

  // Mount below-the-fold LandingSections on demand (near scroll, section hash, or relaxed idle) so hero paints cleanly first.
  useEffect(() => {
    if (!isToolPage || showWorkspaceShell || shouldMountLanding) return;
    if (hasPendingSectionHash()) {
      setShouldMountLanding(true);
      return;
    }

    let cancelled = false;
    const mountLanding = () => {
      if (!cancelled) setShouldMountLanding(true);
    };

    const onHashChange = () => {
      if (hasPendingSectionHash()) mountLanding();
    };
    window.addEventListener('hashchange', onHashChange);

    let observer: IntersectionObserver | null = null;
    const sentinel = landingSentinelRef.current;
    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            mountLanding();
          }
        },
        { rootMargin: '500px 0px' }
      );
      observer.observe(sentinel);
    }

    const win = window as Window & {
      requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let cancelIdle: (() => void) | null = null;
    const schedulePrefetch = () => {
      if (cancelled) return;
      if (typeof win.requestIdleCallback === 'function') {
        const id = win.requestIdleCallback(mountLanding, { timeout: 2800 });
        cancelIdle = () => win.cancelIdleCallback?.(id);
      } else {
        const id = window.setTimeout(mountLanding, 2200);
        cancelIdle = () => window.clearTimeout(id);
      }
    };
    if (document.readyState === 'complete') {
      schedulePrefetch();
    } else {
      window.addEventListener('load', schedulePrefetch, { once: true });
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('load', schedulePrefetch);
      cancelIdle?.();
    };
  }, [isToolPage, showWorkspaceShell, shouldMountLanding]);

  // If landing loaded directly with a section hash (e.g. /#how-it-works), scroll once the section mounts.
  useEffect(() => {
    if (!isToolPage || showWorkspaceShell) return;
    const rawHash = window.location.hash.replace(/^#/, '');
    if (!rawHash || rawHash === 'hero-intake') return;
    setShouldMountLanding(true);
    void loadLandingSections();
    if (rawHash === 'meeting-to-brief') {
      void import('./landing/LandingMeeting.tsx');
    }
    return scrollToSectionWhenReady(rawHash);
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
        projects: 'projects-heading',
        organizers: 'organizers-heading',
        about: 'about-heading',
        pricing: 'pricing-heading',
        contact: 'contact-heading',
        privacy: 'privacy-heading',
        terms: 'terms-heading',
        signup: 'auth-heading',
        login: 'auth-heading',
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

      const isEnteringAuth =
        (nextRoute === 'signup' || nextRoute === 'login') &&
        route !== 'signup' &&
        route !== 'login';
      const isLeavingAuth =
        (route === 'signup' || route === 'login') &&
        nextRoute !== 'signup' &&
        nextRoute !== 'login';

      if (isEnteringAuth && route !== 'not-found') {
        returnRouteRef.current = route;
      }

      const useCircular =
        !isEnteringAuth &&
        !isLeavingAuth &&
        (route === 'organizers' || nextRoute === 'organizers');
      const useAuthMorph = isEnteringAuth || isLeavingAuth;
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

      if (useAuthMorph) {
        routeTransitioningRef.current = true;
        const started = runAuthMorphTransition({
          sourceEl: isEnteringAuth ? (options?.sourceEl ?? authBtnRef.current) : null,
          onUpdate: applyRoute,
          onDone: finishFocus,
        });
        if (!started) {
          routeTransitioningRef.current = false;
        }
        return;
      }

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

  const handleSignOut = useCallback(() => {
    void loadAuthModule().then((mod) => {
      mod.signOut();
      setAccount(null);
    });
  }, []);

  const handleSwitchAuthMode = useCallback((nextMode: 'signup' | 'login') => {
    const targetPath = ROUTE_PATHS[nextMode];
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ route: nextMode }, '', targetPath);
    }
    setRoute(nextMode);
    syncDocumentMeta(nextMode);
  }, []);

  const handleAuthSuccess = useCallback(
    (resolved: ResolvedAccount) => {
      setAccount(resolved);
      trackEvent(
        resolved.isDemo ? 'demo_login' : route === 'signup' ? 'auth_signup' : 'auth_login'
      );
      const destination = returnRouteRef.current || 'tool';
      navigateRoute(destination, { push: true });
    },
    [navigateRoute, route]
  );

  const handleContinueWithoutAccount = useCallback(() => {
    navigateRoute('tool', { push: true });
  }, [navigateRoute]);

  // Close audio/scan modals whenever navigating away from tool page.
  useEffect(() => {
    if (route !== 'tool') {
      setOcrModalOpen(false);
      setMeetingModalOpen(false);
    }
  }, [route]);

  // Sync with browser Back / Forward buttons across both top-level routes and /reviews/:id/* steps.
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseLocation(window.location.pathname);
      setOcrModalOpen(false);
      setMeetingModalOpen(false);
      if (parsed.route !== route) {
        if (parsed.route === 'tool') {
          if (parsed.isNewReview) {
            executeNewRequest();
          } else if (parsed.reviewId) {
            void openReviewById(parsed.reviewId, parsed.reviewStep);
          }
        }
        navigateRoute(parsed.route, { push: false });
        return;
      }
      if (parsed.route === 'tool') {
        if (parsed.isNewReview) {
          executeNewRequest();
        } else if (parsed.reviewId) {
          void openReviewById(parsed.reviewId, parsed.reviewStep);
        } else {
          // Back to root "/": show intake without wiping saved reviews.
          setView('intake');
          setReview(null);
          setActiveReviewId(null);
          setActiveProject(null);
          setProjectReviews([]);
          setOcrState(null);
          setMeetingState(null);
          setError(null);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [route, navigateRoute, openReviewById, executeNewRequest]);

  const handlePrefetchOrganizers = useCallback(() => {
    void loadOrganizers();
  }, []);

  const handleToggleOrganizers = useCallback(
    (sourceEl?: HTMLElement | null) => {
      if (route === 'organizers') {
        navigateRoute('tool', { sourceEl });
        return;
      }
      // Preload chunk before circular view transition so stale page text never lingers underneath.
      void loadOrganizers().finally(() => {
        navigateRoute('organizers', { sourceEl });
      });
    },
    [navigateRoute, route]
  );

  const handleGoHome = useCallback(
    (sourceEl?: HTMLElement | null) => {
      void flushPendingWorkspaceSave();
      void flushPendingIntakeSave();
      const leavingReviewOrProject = Boolean(
        reviewRef.current ||
          activeReviewIdRef.current ||
          activeProjectIdRef.current ||
          ocrStateRef.current ||
          meetingStateRef.current
      );
      resetTransientWorkspaceState();
      savedToolScrollYRef.current = 0;

      if (leavingReviewOrProject) {
        const freshId = generateLocalDraftId();
        setCurrentDraftId(freshId);
        currentDraftIdRef.current = freshId;
        setText('');
        setOcrState(null);
        setMeetingState(null);
      }
      setView('intake');
      setReview(null);
      setActiveReviewId(null);
      setActiveProject(null);
      setProjectReviews([]);
      setViewingReadOnlyReview(false);
      setCreatingNewReview(false);
      setActiveProjectFlag(false);
      setError(null);
      setDraftSaved(false);
      setAnnouncement('');

      const syncRootUrl = () => {
        if (window.location.pathname !== '/' || window.location.hash) {
          window.history.pushState({ route: 'tool' }, '', '/');
        }
        setRoute('tool');
        syncDocumentMeta('tool');
        window.scrollTo({ top: 0, behavior: 'auto' });
      };

      if (route === 'organizers') {
        navigateRoute('tool', {
          sourceEl: sourceEl ?? organizersBtnRef.current,
          push: false,
          afterNavigate: syncRootUrl,
        });
        return;
      }

      syncRootUrl();
      requestAnimationFrame(() => {
        document.getElementById('client-request-input')?.focus({ preventScroll: true });
      });
    },
    [
      flushPendingIntakeSave,
      flushPendingWorkspaceSave,
      navigateRoute,
      resetTransientWorkspaceState,
      route,
      setActiveProjectFlag,
    ]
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

  const handlePrefetchHomeSection = useCallback((sectionId: string) => {
    void loadLandingSections();
    if (sectionId === 'meeting-to-brief') {
      void import('./landing/LandingMeeting.tsx');
    }
  }, []);

  const queueScrollToHomeSection = useCallback(
    (sectionId: string) => {
      cancelPendingSectionScrollRef.current?.();
      setShouldMountLanding(true);
      handlePrefetchHomeSection(sectionId);
      const nextUrl = `/#${sectionId}`;
      if (`${window.location.pathname}${window.location.hash}` !== nextUrl) {
        window.history.pushState({ route: 'tool' }, '', nextUrl);
      }
      cancelPendingSectionScrollRef.current = scrollToSectionWhenReady(sectionId);
    },
    [handlePrefetchHomeSection]
  );

  const exitWorkspaceForHomeSection = useCallback(() => {
    void flushPendingWorkspaceSave();
    void flushPendingIntakeSave();
    resetTransientWorkspaceState();
    savedToolScrollYRef.current = 0;
    setView('intake');
    setReview(null);
    setActiveReviewId(null);
    setActiveProject(null);
    setProjectReviews([]);
    setViewingReadOnlyReview(false);
    setCreatingNewReview(false);
    setActiveProjectFlag(false);
    setError(null);
    setDraftSaved(false);
    setAnnouncement('');
  }, [
    flushPendingIntakeSave,
    flushPendingWorkspaceSave,
    resetTransientWorkspaceState,
    setActiveProjectFlag,
  ]);

  const handleNavigateHomeFromOrganizers = useCallback(
    (
      sourceEl?: HTMLElement | null,
      targetSection?:
        | 'hero-intake'
        | 'how-it-works'
        | 'meeting-to-brief'
        | 'tutorial'
        | 'what-you-get'
        | 'after-the-first-reply'
        | 'trust'
    ) => {
      if (targetSection === 'hero-intake') {
        savedToolScrollYRef.current = 0;
      } else if (targetSection) {
        setShouldMountLanding(true);
        handlePrefetchHomeSection(targetSection);
      }
      navigateRoute('tool', {
        sourceEl,
        afterNavigate: () => {
          if (showWorkspaceShell) {
            exitWorkspaceForHomeSection();
          }
          if (targetSection === 'hero-intake') {
            scrollToTopAndFocusInput();
          } else if (targetSection) {
            queueScrollToHomeSection(targetSection);
          }
        },
      });
    },
    [
      exitWorkspaceForHomeSection,
      handlePrefetchHomeSection,
      navigateRoute,
      queueScrollToHomeSection,
      showWorkspaceShell,
    ]
  );

  const handleNavigatePage = useCallback(
    (
      targetRoute: Exclude<AppRoute, 'not-found'>,
      options?: { sourceEl?: HTMLElement | null; sectionId?: string }
    ) => {
      const sectionId = options?.sectionId;
      if (targetRoute === 'tool' && sectionId === 'hero-intake') {
        cancelPendingSectionScrollRef.current?.();
        handleGoHome(options?.sourceEl);
        return;
      }
      if (targetRoute === 'tool' && sectionId) {
        setShouldMountLanding(true);
        handlePrefetchHomeSection(sectionId);
        if (route === 'tool') {
          if (showWorkspaceShell) {
            exitWorkspaceForHomeSection();
          }
          queueScrollToHomeSection(sectionId);
          return;
        }
        navigateRoute('tool', {
          sourceEl: options?.sourceEl,
          afterNavigate: () => {
            if (showWorkspaceShell) {
              exitWorkspaceForHomeSection();
            }
            queueScrollToHomeSection(sectionId);
          },
        });
        return;
      }

      cancelPendingSectionScrollRef.current?.();
      navigateRoute(targetRoute, { sourceEl: options?.sourceEl });
    },
    [
      exitWorkspaceForHomeSection,
      handleGoHome,
      handlePrefetchHomeSection,
      navigateRoute,
      queueScrollToHomeSection,
      route,
      showWorkspaceShell,
    ]
  );

  const handleOpenProject = useCallback(
    async (projectId: string) => {
      await flushPendingWorkspaceSave();
      await flushPendingIntakeSave();
      resetTransientWorkspaceState();
      setView('loading');
      try {
        const [store, draftStore] = await Promise.all([
          loadProjectStore(),
          loadReviewDraftStore(),
        ]);
        const project =
          (await store.touchProjectOpened(projectId)) ?? (await store.getProject(projectId));
        if (!project) {
          setView('intake');
          return;
        }
        const summaries = await store.listReviewSummaries(project.id);
        const targetReview = project.currentReviewId
          ? await store.getReview(project.currentReviewId)
          : null;
        if (targetReview) {
          const linkedDraft = await draftStore.findDraftByCompletedReviewId(targetReview.id);
          const draftKey = linkedDraft?.reviewId ?? targetReview.id;
          setCurrentDraftId(draftKey);
          currentDraftIdRef.current = draftKey;
          setOcrState(linkedDraft?.ocr ?? null);
          setMeetingState(linkedDraft?.meeting ?? null);
          void loadWorkspaceView();
          hydrateReviewRecord(project, summaries, targetReview);
          syncReviewUrl(draftKey, 'results', 'push');
        } else {
          const freshId = generateLocalDraftId();
          setCurrentDraftId(freshId);
          currentDraftIdRef.current = freshId;
          setOcrState(null);
          setMeetingState(null);
          hydrateReviewRecord(project, summaries, null);
          syncReviewUrl(freshId, 'source', 'push');
        }
        savedToolScrollYRef.current = 0;
        navigateRoute('tool', {
          push: false,
          afterNavigate: () => {
            window.scrollTo({ top: 0, behavior: 'auto' });
            requestAnimationFrame(() => {
              document
                .getElementById(targetReview ? 'workspace-verdict-heading' : 'client-request-input')
                ?.focus({ preventScroll: true });
            });
          },
        });
      } catch {
        setView('intake');
      }
    },
    [
      flushPendingIntakeSave,
      flushPendingWorkspaceSave,
      hydrateReviewRecord,
      navigateRoute,
      resetTransientWorkspaceState,
      syncReviewUrl,
    ]
  );

  const handleProjectCreated = useCallback(
    (project: ProjectRecord) => {
      void flushPendingWorkspaceSave();
      void flushPendingIntakeSave();
      const freshId = generateLocalDraftId();
      setCurrentDraftId(freshId);
      currentDraftIdRef.current = freshId;
      setOcrState(null);
      setMeetingState(null);
      hydrateReviewRecord(project, [], null);
      savedToolScrollYRef.current = 0;
      syncReviewUrl(freshId, 'source', 'push');
      navigateRoute('tool', {
        push: false,
        afterNavigate: () => {
          window.scrollTo({ top: 0, behavior: 'auto' });
          requestAnimationFrame(() => {
            document.getElementById('client-request-input')?.focus({ preventScroll: true });
          });
        },
      });
    },
    [
      flushPendingIntakeSave,
      flushPendingWorkspaceSave,
      hydrateReviewRecord,
      navigateRoute,
      syncReviewUrl,
    ]
  );

  const handleProjectMutated = useCallback((project: ProjectRecord) => {
    setActiveProject((prev) => (prev && prev.id === project.id ? project : prev));
  }, []);

  const handleProjectDeleted = useCallback(
    (projectId: string) => {
      if (activeProjectIdRef.current !== projectId) return;
      resetTransientWorkspaceState();
      const freshId = generateLocalDraftId();
      setCurrentDraftId(freshId);
      currentDraftIdRef.current = freshId;
      setActiveProject(null);
      setActiveReviewId(null);
      setProjectReviews([]);
      setViewingReadOnlyReview(false);
      setCreatingNewReview(false);
      setActiveProjectFlag(false);
      void loadProjectStore().then((store) => store.setActiveProjectId(null));
      setOcrState(null);
      setMeetingState(null);
      setReview(null);
      setText('');
      setDraftSaved(false);
      setView('intake');
    },
    [resetTransientWorkspaceState, setActiveProjectFlag]
  );

  const handleSelectReview = useCallback(
    async (reviewId: string) => {
      const currentProject = activeProject;
      if (!currentProject || reviewId === activeReviewIdRef.current) return;
      await flushPendingWorkspaceSave();
      resetTransientWorkspaceState();
      try {
        const [store, draftStore] = await Promise.all([
          loadProjectStore(),
          loadReviewDraftStore(),
        ]);
        const record = await store.getReview(reviewId);
        if (!record || record.projectId !== currentProject.id) return;
        const summaries = await store.listReviewSummaries(currentProject.id);
        const linkedDraft = await draftStore.findDraftByCompletedReviewId(record.id);
        const draftKey = linkedDraft?.reviewId ?? record.id;
        setCurrentDraftId(draftKey);
        currentDraftIdRef.current = draftKey;
        setOcrState(linkedDraft?.ocr ?? null);
        setMeetingState(linkedDraft?.meeting ?? null);
        hydrateReviewRecord(currentProject, summaries, record);
        syncReviewUrl(draftKey, 'results', 'push');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // Keep current view if read fails.
      }
    },
    [
      activeProject,
      flushPendingWorkspaceSave,
      hydrateReviewRecord,
      resetTransientWorkspaceState,
      syncReviewUrl,
    ]
  );

  const handleStartNewReview = useCallback(async () => {
    if (!activeProject) return;
    await flushPendingWorkspaceSave();
    resetTransientWorkspaceState();
    const freshId = generateLocalDraftId();
    setCurrentDraftId(freshId);
    currentDraftIdRef.current = freshId;
    setOcrState(null);
    setMeetingState(null);
    setCreatingNewReview(true);
    setViewingReadOnlyReview(false);
    setActiveReviewId(null);
    setReview(null);
    setText('');
    setView('intake');
    syncReviewUrl(freshId, 'source', 'push');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    requestAnimationFrame(() => {
      document.getElementById('client-request-input')?.focus({ preventScroll: true });
    });
  }, [activeProject, flushPendingWorkspaceSave, resetTransientWorkspaceState, syncReviewUrl]);

  const handleCancelNewReview = useCallback(async () => {
    if (!activeProject?.currentReviewId) {
      setCreatingNewReview(false);
      return;
    }
    const [store, draftStore] = await Promise.all([
      loadProjectStore(),
      loadReviewDraftStore(),
    ]);
    const record = await store.getReview(activeProject.currentReviewId);
    const summaries = await store.listReviewSummaries(activeProject.id);
    if (record) {
      const linkedDraft = await draftStore.findDraftByCompletedReviewId(record.id);
      const draftKey = linkedDraft?.reviewId ?? record.id;
      setCurrentDraftId(draftKey);
      currentDraftIdRef.current = draftKey;
      setOcrState(linkedDraft?.ocr ?? null);
      setMeetingState(linkedDraft?.meeting ?? null);
      hydrateReviewRecord(activeProject, summaries, record);
      syncReviewUrl(draftKey, 'results', 'push');
    } else {
      setCreatingNewReview(false);
    }
  }, [activeProject, hydrateReviewRecord, syncReviewUrl]);

  const handleChangeProjectStatus = useCallback(
    async (nextStatus: ProjectStatus) => {
      if (!activeProject) return;
      try {
        const store = await loadProjectStore();
        const updated = await store.updateProject(activeProject.id, { status: nextStatus });
        if (updated) {
          setActiveProject(updated);
          setAnnouncement(`Project status set to ${nextStatus.replace('_', ' ')}.`);
        }
      } catch {
        // Non-fatal UI status update error.
      }
    },
    [activeProject]
  );

  const handleExportActiveProject = useCallback(async () => {
    if (!activeProject) return;
    await flushPendingWorkspaceSave();
    try {
      const store = await loadProjectStore();
      const bundle = await store.exportProjectBundle(activeProject.id);
      if (bundle) {
        downloadProjectExport(bundle);
        setAnnouncement(`Exported backup for ${activeProject.name}.`);
      }
    } catch {
      setAnnouncement('Could not export project backup.');
    }
  }, [activeProject, flushPendingWorkspaceSave]);

  const handleEditActiveProjectSubmit = useCallback(
    async (input: CreateProjectInput) => {
      if (!activeProject) return;
      const store = await loadProjectStore();
      const updated = await store.updateProject(activeProject.id, input);
      if (!updated) throw new Error('Project could not be found.');
      setActiveProject(updated);
      setEditProjectModalOpen(false);
      setAnnouncement(`Updated project details for ${updated.name}.`);
    },
    [activeProject]
  );

  const handleBackToProjects = useCallback(() => {
    void flushPendingWorkspaceSave();
    void flushPendingIntakeSave();
    handleNavigatePage('projects');
  }, [flushPendingIntakeSave, flushPendingWorkspaceSave, handleNavigatePage]);

  const projectContextBarNode = activeProject ? (
    <Suspense fallback={null}>
      <ProjectContextBar
        project={activeProject}
        reviewSummaries={projectReviews}
        activeReviewId={activeReviewId}
        viewingReadOnlyReview={viewingReadOnlyReview}
        creatingNewReview={creatingNewReview}
        onBackToProjects={handleBackToProjects}
        onRenameProject={() => setEditProjectModalOpen(true)}
        onChangeStatus={(status) => void handleChangeProjectStatus(status)}
        onSelectReview={(id) => void handleSelectReview(id)}
        onStartNewReview={() => void handleStartNewReview()}
        onCancelNewReview={() => void handleCancelNewReview()}
        onExportProject={() => void handleExportActiveProject()}
      />
    </Suspense>
  ) : undefined;

  return (
    <div id="app-shell" className="min-h-screen flex flex-col bg-canvas text-ink">
      <div id="top" className="relative min-h-screen flex flex-col bg-canvas text-ink">
        {isToolPage && !showWorkspaceShell && (
          <div
            aria-hidden="true"
            className="home-ambient-bg fixed inset-0 z-0 pointer-events-none select-none"
          />
        )}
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
          onGoHome={handleGoHome}
          onPrefetchOrganizers={handlePrefetchOrganizers}
          onPrefetchHomeSection={handlePrefetchHomeSection}
          organizersBtnRef={organizersBtnRef}
          account={account}
          onSignOut={handleSignOut}
          authBtnRef={authBtnRef}
        />

        {route !== 'tool' ? (
          <Suspense
            fallback={
              <LoadingScreen
                message={
                  route === 'projects'
                    ? 'Loading your projects...'
                    : route === 'organizers'
                      ? 'Loading organizer notes...'
                      : route === 'login' || route === 'signup'
                        ? 'Loading account...'
                        : 'Loading page...'
                }
              />
            }
          >
            {route === 'projects' ? (
              <Projects
                activeProjectId={activeProject?.id ?? null}
                onOpenProject={(id) => void handleOpenProject(id)}
                onProjectCreated={handleProjectCreated}
                onProjectMutated={handleProjectMutated}
                onProjectDeleted={handleProjectDeleted}
                onNavigate={handleNavigatePage}
                onOpenHowItDecides={handleOpenHowItDecides}
                theme={theme}
                onToggleTheme={handleToggleTheme}
              />
            ) : route === 'organizers' ? (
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
            ) : route === 'pricing' ? (
              <Pricing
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
            ) : route === 'signup' || route === 'login' ? (
              <Auth
                mode={route}
                theme={theme}
                onSwitchMode={handleSwitchAuthMode}
                onAuthSuccess={handleAuthSuccess}
                onNavigate={handleNavigatePage}
                onContinueWithoutAccount={handleContinueWithoutAccount}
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
          <main className="relative flex-1 w-full pt-[96px] sm:pt-[104px]" aria-busy={view === 'loading'}>
            {!showWorkspaceShell ? (
              <>
                <IntakeView
                  reviewId={currentDraftId}
                  text={text}
                  onTextChange={handleIntakeTextChange}
                  onSubmit={submitReview}
                  isLoading={Boolean(getActiveReviewTask(currentDraftId)?.kind === 'analyse')}
                  error={error}
                  onRetry={handleRetrySubmit}
                  ocrState={ocrState}
                  onOcrReady={handleOcrReady}
                  onOcrUpdateLine={handleOcrUpdateLine}
                  onOcrUndoLine={handleOcrUndoLine}
                  onOcrUndoAll={handleOcrUndoAll}
                  onOcrRemove={handleOcrRemove}
                  onOcrGetResults={handleOcrGetResults}
                  onTrySampleScan={handleTrySampleScan}
                  meetingState={meetingState}
                  onMeetingReady={handleMeetingReady}
                  onMeetingUpdateSegment={handleMeetingUpdateSegment}
                  onMeetingUndoSegment={handleMeetingUndoSegment}
                  onMeetingRenameSpeaker={handleMeetingRenameSpeaker}
                  onMeetingUndoAll={handleMeetingUndoAll}
                  onMeetingDelete={handleMeetingDelete}
                  onMeetingGetResults={handleMeetingGetResults}
                  onTrySampleMeeting={handleTrySampleMeeting}
                  onBackgroundTaskError={handleBackgroundTaskError}
                  onBackgroundTextExtracted={handleBackgroundTextExtracted}
                  onClearSourcesSilent={handleClearSourcesSilent}
                  projectHeaderSlot={projectContextBarNode}
                  onNavigatePrivacy={(sourceEl) => handleNavigatePage('privacy', { sourceEl })}
                />
                {shouldMountLanding ? (
                  <Suspense fallback={<div className="min-h-[1200px]" aria-hidden="true" />}>
                    <LandingSections
                      theme={theme}
                      onToggleTheme={handleToggleTheme}
                      onOpenHowItDecides={handleOpenHowItDecides}
                      onTrySampleMeeting={handleTrySampleMeeting}
                      onTrySampleScan={handleTrySampleScan}
                      onNavigate={handleNavigatePage}
                    />
                  </Suspense>
                ) : (
                  <div
                    ref={landingSentinelRef}
                    className="min-h-[480px]"
                    aria-hidden="true"
                  />
                )}
              </>
            ) : (
              <Suspense fallback={<WorkspaceLoadingSkeleton />}>
                <WorkspaceView
                  key={activeReviewId ?? activeProject?.id ?? 'workspace'}
                  view={view === 'loading' ? 'loading' : 'workspace'}
                  text={text}
                  review={review}
                  filter={filter}
                  onChangeFilter={setFilter}
                  railTab={railTab}
                  onRailTabChange={setRailTab}
                  isRerunning={isRerunning}
                  onRunAgain={handleRunAgain}
                  loadingStatusText={getActiveReviewTask(currentDraftId)?.status}
                  onCancelAnalysis={handleCancelAnalysis}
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
                  onVerifyItem={handleVerifyItem}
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
                  onBriefTitleChange={(nextTitle) => {
                    if (!viewingReadOnlyReviewRef.current) setBriefTitle(nextTitle);
                  }}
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
                  projectContextBar={projectContextBarNode}
                  readOnlyReview={viewingReadOnlyReview}
                  ocrSource={
                    ocrState &&
                    review &&
                    review.requestText.trim() ===
                      buildConfirmedTextLocal(ocrState.pages).trim()
                      ? { file: ocrState.file, pages: ocrState.pages }
                      : null
                  }
                  onOpenOcrSource={handleOpenOcrSource}
                  onEditOcrText={handleEditOcrText}
                  meetingSource={
                    meetingState &&
                    review &&
                    review.requestText.trim() ===
                      buildMeetingTranscriptLocal(meetingState.segments).trim()
                      ? { file: meetingState.file, segments: meetingState.segments }
                      : null
                  }
                  onOpenMeetingSource={handleOpenMeetingSource}
                  onEditMeetingText={handleEditMeetingText}
                  onDeleteMeeting={handleMeetingDelete}
                  theme={theme}
                  onToggleTheme={handleToggleTheme}
                  onOpenHowItDecides={handleOpenHowItDecides}
                  onNavigateRoute={handleNavigatePage}
                />
              </Suspense>
            )}
          </main>
        )}

        {ocrModalOpen && ocrState && (
          <Suspense fallback={null}>
            <OcrSourceModal
              open={ocrModalOpen}
              file={ocrState.file}
              pages={ocrState.pages}
              activePage={ocrModalPage}
              highlightedLineId={ocrModalLineId}
              onPageChange={(nextPage) => {
                setOcrModalPage(nextPage);
                setOcrModalLineId(null);
              }}
              onClose={() => setOcrModalOpen(false)}
              onEditAndReanalyse={viewingReadOnlyReview ? undefined : handleEditOcrText}
            />
          </Suspense>
        )}

        {meetingModalOpen && meetingState && (
          <Suspense fallback={null}>
            <MeetingTranscriptModal
              open={meetingModalOpen}
              file={meetingState.file}
              segments={meetingState.segments}
              highlightedSegmentId={meetingModalSegmentId}
              autoPlayNonce={meetingPlayNonce}
              onSelectSegment={(segId) => setMeetingModalSegmentId(segId)}
              onClose={() => setMeetingModalOpen(false)}
              onEditAndReanalyse={viewingReadOnlyReview ? undefined : handleEditMeetingText}
              onDeleteRecording={handleMeetingDelete}
            />
          </Suspense>
        )}

        {editProjectModalOpen && activeProject && (
          <Suspense fallback={null}>
            <ProjectFormModal
              open={editProjectModalOpen}
              mode="edit"
              initialProject={activeProject}
              onClose={() => setEditProjectModalOpen(false)}
              onSubmit={handleEditActiveProjectSubmit}
            />
          </Suspense>
        )}

        {confirmState && (
          <Suspense fallback={null}>
            <ConfirmDialog
              open={Boolean(confirmState)}
              title={confirmState.title}
              description={confirmState.description}
              confirmLabel={confirmState.confirmLabel}
              tone={confirmState.tone}
              onCancel={() => setConfirmState(null)}
              onConfirm={() => {
                const action = confirmState.action;
                setConfirmState(null);
                if (action === 'start_over') executeNewRequest();
                else if (action === 'remove_ocr') executeOcrRemove();
                else if (action === 'delete_meeting') executeMeetingDelete();
              }}
            />
          </Suspense>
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
