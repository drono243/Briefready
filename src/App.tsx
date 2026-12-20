import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_REQUEST_CHARS,
  MIN_REQUEST_LENGTH,
  type AppConfig,
  type DecisionTopic,
  type ItemStatus,
  type ReviewItem,
  type ReviewResult,
} from './types/review.ts';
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
} from './lib/askBuilder.ts';
import { applyTheme, getInitialTheme, readSavedTheme, type ThemeMode } from './lib/theme.ts';
import { computeTopicDecisions, computeVerdict, humanizeNoteLabel } from './lib/topics.ts';
import { Header } from './components/Header.tsx';
import { Footer } from './components/Footer.tsx';
import { HowItDecidesSheet } from './components/HowItDecidesSheet.tsx';
import { IntakeView } from './components/IntakeView.tsx';
import { VerdictTile } from './components/VerdictTile.tsx';
import { DecisionsGrid } from './components/DecisionsGrid.tsx';
import { AnnotatedPaper } from './components/AnnotatedPaper.tsx';
import { LandingSections } from './landing/LandingSections.tsx';
import { scrollToTopAndFocusInput } from './landing/gsapSetup.ts';
import {
  NotesRail,
  filterNoteItems,
  type NotesFilter,
  type RailTab,
} from './components/NotesRail.tsx';

type ViewMode = 'intake' | 'loading' | 'workspace';

interface RemovedItemUndo {
  item: ReviewItem;
  index: number;
}

export default function App() {
  const initialDraftRef = useRef<ReturnType<typeof loadWorkspaceDraft> | undefined>(undefined);
  if (initialDraftRef.current === undefined) {
    initialDraftRef.current = loadWorkspaceDraft();
  }
  const initialDraft = initialDraftRef.current;

  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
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

  const inFlightRef = useRef(false);
  const undoTimerRef = useRef<number | null>(null);
  const notesAnchorRef = useRef<HTMLDivElement>(null);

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
      version: 1,
      review,
      briefTitle,
      briefOverrides,
      checklist,
      askQuestions,
      railTab,
    });
    setDraftSaved(ok);
  }, [view, review, briefTitle, briefOverrides, checklist, askQuestions, railTab]);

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

        const payload = await response.json().catch(() => null);

        if (!response.ok) {
          let message: string;
          if (response.status === 429) {
            if (payload && payload.code === 'DAILY_LIMIT') {
              message = 'The review service has reached its daily limit. Please try again later.';
            } else {
              const headerSeconds = Number.parseInt(response.headers.get('Retry-After') ?? '', 10);
              const bodySeconds =
                payload && typeof payload.retryAfterSeconds === 'number'
                  ? payload.retryAfterSeconds
                  : NaN;
              const waitSeconds = Number.isFinite(bodySeconds) && bodySeconds > 0
                ? Math.ceil(bodySeconds)
                : Number.isFinite(headerSeconds) && headerSeconds > 0
                  ? headerSeconds
                  : 60;
              message = `Too many reviews right now. Please try again in ${waitSeconds} seconds.`;
            }
          } else {
            message =
              payload && typeof payload.error === 'string'
                ? payload.error
                : 'Could not review this request right now. Please try again.';
          }
          setError({ message, canRetry: response.status >= 429 || response.status >= 500 });
          if (!keepWorkspace) setView('intake');
          setAnnouncement('');
          return;
        }

        const result = payload as ReviewResult;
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
          message: 'Network error while reaching the review service. Check your connection and try again.',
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
    setRemovedUndo(null);
    setAnnouncement('');
  };

  const handleSelectMark = (itemId: string) => {
    setActiveItemId(itemId);
    setRailTab('notes');
  };

  const handleJumpToRequest = (itemId: string) => {
    setActiveItemId(itemId);
    setScrollToItemId(itemId);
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
    status: 'confirmed' | 'unclear'
  ) => {
    if (!review) return;
    const newItem = createUserItem({
      requestText: review.requestText,
      start,
      end,
      status,
    });
    const nextItems = sortReviewItems([...review.items, newItem]);
    setReview({ ...review, items: nextItems });
    setChecklist((prev) => syncChecklistWithItems(prev, nextItems));
    setActiveItemId(newItem.id);
    setFilter({ kind: 'all' });
    setAnnouncement(`Added ${status} note: ${humanizeNoteLabel(newItem)}`);
  };

  const handleChangeStatus = (itemId: string, nextStatus: ItemStatus) => {
    if (!review) return;
    const updated = sortReviewItems(
      review.items.map((item) => {
        if (item.id !== itemId) return item;
        const reason =
          nextStatus === 'unclear' && !item.reason
            ? 'Marked as needing clarification.'
            : nextStatus === 'missing' && !item.reason
              ? 'Marked as missing from the request.'
              : item.reason;
        return {
          ...item,
          status: nextStatus,
          reason,
          edited: true,
          quote: nextStatus === 'missing' ? null : item.quote,
          start: nextStatus === 'missing' ? null : item.start,
          end: nextStatus === 'missing' ? null : item.end,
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

  const decisions = useMemo(
    () => (review ? computeTopicDecisions(review.items) : []),
    [review]
  );
  const verdict = useMemo(
    () => (review ? computeVerdict(decisions) : null),
    [review, decisions]
  );

  const matchingItemIds = useMemo(() => {
    if (!review || filter.kind === 'all') return null;
    return new Set(filterNoteItems(review.items, filter).map((i) => i.id));
  }, [review, filter]);

  const openQuestionCount = useMemo(() => {
    if (!review) return 0;
    return askQuestions.filter((q) => !isQuestionResolved(q, review.items)).length;
  }, [review, askQuestions]);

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

  return (
    <div id="app-shell" className="min-h-screen flex flex-col bg-canvas text-ink">
      <div id="top" className="min-h-screen flex flex-col bg-canvas text-ink">
        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </div>

      <Header
        showNewRequest={view === 'workspace'}
        onNewRequest={handleNewRequest}
        onOpenHowItDecides={() => setHowOpen(true)}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        scrolled={scrolled}
        showTryIt={!showWorkspaceShell && heroExited}
        onTryIt={scrollToTopAndFocusInput}
      />

      <main className="flex-1 w-full pt-[88px]" aria-busy={view === 'loading'}>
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
                <div className="order-2 lg:order-none lg:col-span-7 lg:sticky lg:top-[88px] min-w-0">
                  <AnnotatedPaper
                    requestText={review ? review.requestText : text}
                    items={review ? review.items : []}
                    isLoading={view === 'loading'}
                    matchingItemIds={matchingItemIds}
                    activeItemId={activeItemId}
                    hoveredItemId={hoveredItemId}
                    onSelectMark={handleSelectMark}
                    onHoverMark={setHoveredItemId}
                    onSelectMissingTopic={handleSelectTopic}
                    onCreateUserAnnotation={handleCreateUserAnnotation}
                    scrollToItemId={scrollToItemId}
                    onScrollHandled={() => setScrollToItemId(null)}
                  />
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
                        items={review.items}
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

      {showWorkspaceShell && <Footer />}

      <HowItDecidesSheet
        open={howOpen}
        onClose={() => setHowOpen(false)}
        config={config}
      />
      </div>
    </div>
  );
}
