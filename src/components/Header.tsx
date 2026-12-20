import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { ThemeMode } from '../lib/theme.ts';
import { ThemeToggle } from './ThemeToggle.tsx';
import { prefersReducedMotion, scrollToSectionId, scrollToTopAndFocusInput } from '../landing/gsapSetup.ts';

interface HeaderProps {
  showNewRequest: boolean;
  onNewRequest: () => void;
  onOpenHowItDecides: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  scrolled?: boolean;
  showTryIt?: boolean;
  onTryIt?: () => void;
}

type SpySectionId = 'hero-intake' | 'how-it-works' | 'what-you-get' | 'trust';

function MorphMenuIcon({ open }: { open: boolean }) {
  return (
    <span aria-hidden="true" className="relative inline-flex flex-col items-center justify-center w-3 h-3 shrink-0">
      <span
        className={`absolute w-3 h-[1.5px] rounded-full bg-current transition-transform duration-200 ease-out motion-reduce:transition-none ${
          open ? 'translate-y-0 rotate-45' : '-translate-y-[3px] rotate-0'
        }`}
      />
      <span
        className={`absolute w-3 h-[1.5px] rounded-full bg-current transition-transform duration-200 ease-out motion-reduce:transition-none ${
          open ? 'translate-y-0 -rotate-45' : 'translate-y-[3px] rotate-0'
        }`}
      />
    </span>
  );
}

function RowThumbnail({ kind }: { kind: 'try' | 'story' | 'bento' | 'trust' | 'rules' }) {
  if (kind === 'try') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="4" y="3" width="16" height="18" rx="3" stroke="currentColor" strokeWidth="1.5" />
        <path className="nav-thumb-line" d="M8 8.5H16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path className="nav-thumb-line" d="M8 12.5H14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path className="nav-thumb-line" d="M8 16.5H11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M13.5 17.5L15 15L16.5 17.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  if (kind === 'story') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path className="nav-thumb-line" d="M5 12H19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="5" cy="12" r="2" fill="currentColor" />
        <circle cx="12" cy="12" r="2" fill="currentColor" />
        <circle cx="19" cy="12" r="2" fill="currentColor" />
      </svg>
    );
  }

  if (kind === 'bento') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  }

  if (kind === 'trust') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path className="nav-thumb-line" d="M4.5 12H8.5M15.5 12H19.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="4" cy="12" r="1.8" fill="currentColor" />
        <polygon points="12,8 16,12 12,16 8,12" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="20" cy="12" r="1.8" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path className="nav-thumb-line" d="M5 7H19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path
        className="nav-thumb-line"
        d="M5 12.5C7 10.5 9 10.5 11 12.5C13 14.5 15 14.5 17 12.5C18 11.5 18.5 11.5 19 12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        className="nav-thumb-line"
        d="M5 17.5H19"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray="3 3"
      />
    </svg>
  );
}

interface NavRowItem {
  id: string;
  label: string;
  description: string;
  kind: 'try' | 'story' | 'bento' | 'trust' | 'rules';
  href?: string;
  spyId?: SpySectionId;
  primary?: boolean;
}

const NAV_ROWS: NavRowItem[] = [
  {
    id: 'row-try',
    label: 'Try the tool',
    description: 'Paste a client request',
    kind: 'try',
    href: '#hero-intake',
    spyId: 'hero-intake',
    primary: true,
  },
  {
    id: 'row-how',
    label: 'How it works',
    description: 'One message in three steps',
    kind: 'story',
    href: '#how-it-works',
    spyId: 'how-it-works',
  },
  {
    id: 'row-bento',
    label: 'What you get',
    description: 'Brief, checklist, questions',
    kind: 'bento',
    href: '#what-you-get',
    spyId: 'what-you-get',
  },
  {
    id: 'row-trust',
    label: 'Why you can trust it',
    description: 'Quotes checked by code',
    kind: 'trust',
    href: '#trust',
    spyId: 'trust',
  },
  {
    id: 'row-rules',
    label: 'How it decides',
    description: 'The rules, in plain words',
    kind: 'rules',
  },
];

export function Header({
  showNewRequest,
  onNewRequest,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
  scrolled = false,
  showTryIt = false,
  onTryIt,
}: HeaderProps) {
  const [rendered, setRendered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [desktopLeft, setDesktopLeft] = useState<number>(16);
  const [activeSection, setActiveSection] = useState<SpySectionId | null>('hero-intake');

  const triggerDesktopRef = useRef<HTMLButtonElement>(null);
  const triggerMobileRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Array<HTMLElement | null>>([]);
  const openScrollYRef = useRef(0);
  const closeTimerRef = useRef<number | null>(null);
  const savedBodyScrollRef = useRef<number | null>(null);

  const isOpen = rendered && !closing;

  const finishClose = (returnFocus = false, afterClose?: () => void) => {
    if (afterClose) {
      // Navigating to a new target: do not snap back to the pre-open scroll position.
      savedBodyScrollRef.current = null;
    }
    setRendered(false);
    setClosing(false);
    if (returnFocus) {
      if (window.innerWidth >= 768) {
        triggerDesktopRef.current?.focus();
      } else {
        triggerMobileRef.current?.focus();
      }
    }
    if (afterClose) {
      requestAnimationFrame(() => afterClose());
    }
  };

  const closeMenu = (returnFocus = false, afterClose?: () => void) => {
    if (!rendered || closing) {
      afterClose?.();
      return;
    }
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);

    if (prefersReducedMotion()) {
      finishClose(returnFocus, afterClose);
      return;
    }

    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      finishClose(returnFocus, afterClose);
    }, 120);
  };

  const openMenu = () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    openScrollYRef.current = window.scrollY;
    setClosing(false);
    setRendered(true);
  };

  const toggleMenu = () => {
    if (isOpen) {
      closeMenu(false);
    } else {
      openMenu();
    }
  };

  // Position desktop stack aligned to the left edge of Explore trigger, clamped inside viewport.
  useLayoutEffect(() => {
    if (!rendered) return;
    const updateLeft = () => {
      const trigger = triggerDesktopRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const width = 288;
      const margin = 16;
      const clamped = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
      setDesktopLeft(clamped);
    };
    updateLeft();
    window.addEventListener('resize', updateLeft);
    return () => window.removeEventListener('resize', updateLeft);
  }, [rendered, showTryIt, showNewRequest]);

  // Body scroll lock on mobile (< 768px) preserving exact page scroll position.
  useEffect(() => {
    if (!rendered) return;
    const isMobile = window.innerWidth < 768;
    if (!isMobile) return;

    const currentY = window.scrollY;
    savedBodyScrollRef.current = currentY;
    const prevPosition = document.body.style.position;
    const prevTop = document.body.style.top;
    const prevWidth = document.body.style.width;
    const prevOverflow = document.body.style.overflow;

    document.body.style.position = 'fixed';
    document.body.style.top = `-${currentY}px`;
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.position = prevPosition;
      document.body.style.top = prevTop;
      document.body.style.width = prevWidth;
      document.body.style.overflow = prevOverflow;
      if (savedBodyScrollRef.current !== null) {
        window.scrollTo({ top: savedBodyScrollRef.current, behavior: 'auto' });
        savedBodyScrollRef.current = null;
      }
    };
  }, [rendered]);

  // Close on Escape, outside click, or scrolling > 80px (desktop).
  useEffect(() => {
    if (!rendered) return;

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
      }
    };

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (triggerDesktopRef.current?.contains(target)) return;
      if (triggerMobileRef.current?.contains(target)) return;
      closeMenu(false);
    };

    const onScroll = () => {
      if (window.innerWidth < 768) return;
      if (Math.abs(window.scrollY - openScrollYRef.current) > 80) {
        closeMenu(false);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('scroll', onScroll);
    };
  }, [rendered, closing]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Scroll spy tracking active home page section using IntersectionObserver.
  useEffect(() => {
    if (showNewRequest) {
      setActiveSection(null);
      return;
    }

    const ids: SpySectionId[] = ['hero-intake', 'how-it-works', 'what-you-get', 'trust'];
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0 || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const visibleMap = new Map<SpySectionId, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id as SpySectionId;
          if (entry.isIntersecting) {
            visibleMap.set(id, entry.intersectionRatio);
          } else {
            visibleMap.delete(id);
          }
        }

        if (visibleMap.size === 0) return;

        // Pick the section whose top is closest to the reading anchor (~180px from top) or highest ratio.
        let bestId: SpySectionId | null = null;
        let bestScore = -Infinity;
        for (const [id, ratio] of visibleMap.entries()) {
          const el = document.getElementById(id);
          const topDist = el ? Math.abs(el.getBoundingClientRect().top - 140) : 9999;
          const score = ratio * 100 - topDist * 0.05;
          if (score > bestScore) {
            bestScore = score;
            bestId = id;
          }
        }
        if (bestId) setActiveSection(bestId);
      },
      {
        rootMargin: '-96px 0px -30% 0px',
        threshold: [0, 0.15, 0.4, 0.7],
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [showNewRequest]);

  const handleRowKeyDown = (e: KeyboardEvent<HTMLElement>, index: number) => {
    const count = NAV_ROWS.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      rowRefs.current[(index + 1) % count]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      rowRefs.current[(index - 1 + count) % count]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      rowRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      rowRefs.current[count - 1]?.focus();
    }
  };

  const handleRowActivate = (row: NavRowItem) => {
    if (row.kind === 'rules') {
      closeMenu(false, () => onOpenHowItDecides());
      return;
    }

    if (showNewRequest) {
      closeMenu(false, () => {
        onNewRequest();
        if (row.kind === 'try') {
          requestAnimationFrame(() => scrollToTopAndFocusInput());
        } else if (row.spyId) {
          requestAnimationFrame(() => {
            window.setTimeout(() => scrollToSectionId(row.spyId!), 60);
          });
        }
      });
      return;
    }

    closeMenu(false, () => {
      if (row.kind === 'try') {
        scrollToTopAndFocusInput();
      } else if (row.spyId) {
        scrollToSectionId(row.spyId);
      }
    });
  };

  const handleTryItClick = () => {
    closeMenu(false);
    if (onTryIt) {
      onTryIt();
    } else {
      scrollToTopAndFocusInput();
    }
  };

  const reduced = prefersReducedMotion();

  return (
    <>
      <nav aria-label="Primary" className="contents">
        {/* Desktop Floating Capsule (>= 768px) */}
        <div
          className={`hidden md:flex fixed top-4 left-1/2 -translate-x-1/2 z-40 h-[56px] rounded-full py-2 pr-2 pl-5 items-center gap-3 capsule-surface transition-[border-color] duration-200 ${
            scrolled ? 'capsule-surface-scrolled' : ''
          }`}
        >
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              closeMenu(false);
              if (showNewRequest) {
                onNewRequest();
              } else {
                scrollToTopAndFocusInput();
              }
            }}
            className="text-[16px] leading-[22px] font-medium tracking-[-0.02em] text-ink whitespace-nowrap rounded-full py-1"
          >
            BriefReady
          </a>

          <button
            ref={triggerDesktopRef}
            type="button"
            onClick={toggleMenu}
            aria-expanded={isOpen}
            aria-controls="explore-nav-panel"
            className="h-[40px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-2.5 cursor-pointer transition-colors duration-200 hover:bg-surface-sunk"
          >
            <span>Explore</span>
            <MorphMenuIcon open={isOpen} />
          </button>

          {showNewRequest ? (
            <button
              type="button"
              onClick={() => {
                closeMenu(false);
                onNewRequest();
              }}
              className="h-[40px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-200 hover:bg-surface-sunk"
            >
              New request
            </button>
          ) : (
            <div
              className={`overflow-hidden transition-[max-width,opacity,margin] duration-200 ease-out motion-reduce:transition-none ${
                showTryIt
                  ? 'max-w-[110px] opacity-100 ml-0'
                  : 'max-w-0 opacity-0 -ml-3 pointer-events-none'
              }`}
              aria-hidden={!showTryIt}
            >
              <button
                type="button"
                tabIndex={showTryIt ? 0 : -1}
                onClick={handleTryItClick}
                className="h-[40px] px-4 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap cursor-pointer transition-opacity duration-200 hover:opacity-90"
              >
                Try it
              </button>
            </div>
          )}

          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>

        {/* Mobile Floating Capsule (< 768px) */}
        <div
          className={`md:hidden fixed top-4 left-5 right-5 z-40 h-[52px] rounded-full py-1.5 pr-1.5 pl-4 flex items-center justify-between gap-2 capsule-surface transition-[border-color] duration-200 ${
            scrolled ? 'capsule-surface-scrolled' : ''
          }`}
        >
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              closeMenu(false);
              if (showNewRequest) {
                onNewRequest();
              } else {
                scrollToTopAndFocusInput();
              }
            }}
            className="text-[16px] leading-[22px] font-medium tracking-[-0.02em] text-ink whitespace-nowrap"
          >
            BriefReady
          </a>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <button
              ref={triggerMobileRef}
              type="button"
              onClick={toggleMenu}
              aria-expanded={isOpen}
              aria-controls="explore-nav-panel"
              className="h-[40px] px-3.5 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-2 cursor-pointer transition-colors duration-200 hover:bg-surface-sunk"
            >
              <span>Menu</span>
              <MorphMenuIcon open={isOpen} />
            </button>
          </div>
        </div>

        {/* Mobile 40% background-token scrim */}
        {rendered && (
          <div
            aria-hidden="true"
            onClick={() => closeMenu(false)}
            className="md:hidden fixed inset-0 z-30"
            style={{ backgroundColor: 'var(--capsule-scrim)' }}
          />
        )}

        {/* Stacked Dropdown Rows (no container background) */}
        {rendered && (
          <div
            ref={panelRef}
            id="explore-nav-panel"
            style={{
              ['--nav-desktop-left' as string]: `${desktopLeft}px`,
            }}
            className="fixed z-50 top-[76px] left-5 right-5 md:top-[80px] md:left-[var(--nav-desktop-left)] md:right-auto md:w-[288px] max-h-[calc(100vh-96px)] overflow-y-auto md:overflow-visible"
          >
            <ul className="flex flex-col gap-2 list-none p-0 m-0">
              {showNewRequest && (
                <li
                  className={`md:hidden ${
                    closing ? 'animate-nav-row-exit' : reduced ? '' : 'animate-nav-row-enter'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      closeMenu(false);
                      onNewRequest();
                    }}
                    className="nav-stack-row w-full h-[56px] rounded-[16px] capsule-surface px-4 flex items-center justify-center text-[15px] font-medium text-ink cursor-pointer hover:border-line-strong transition-colors duration-150"
                  >
                    New request
                  </button>
                </li>
              )}

              {NAV_ROWS.map((row, idx) => {
                const isActive = Boolean(!showNewRequest && row.spyId && activeSection === row.spyId);
                const delayMs = closing || reduced ? 0 : idx * 40;
                const rowClass = `nav-stack-row w-full h-[64px] rounded-[16px] capsule-surface p-[10px] pr-4 flex items-center gap-3 text-left cursor-pointer transition-[border-color] duration-150 ${
                  row.primary ? 'border-ink' : 'hover:border-line-strong'
                } ${closing ? 'animate-nav-row-exit' : reduced ? '' : 'animate-nav-row-enter'}`;

                const innerContent = (
                  <>
                    <span
                      aria-hidden="true"
                      className="w-[44px] h-[44px] rounded-[10px] bg-surface-sunk border border-line text-ink inline-flex items-center justify-center shrink-0"
                    >
                      <RowThumbnail kind={row.kind} />
                    </span>
                    <span className="min-w-0 flex-1 flex flex-col">
                      <span className="text-[15px] leading-[20px] font-medium text-ink truncate">
                        {row.label}
                      </span>
                      <span className="text-[13px] leading-[18px] text-ink-3 truncate">
                        {row.description}
                      </span>
                    </span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full bg-ink shrink-0"
                      />
                    )}
                  </>
                );

                return (
                  <li key={row.id}>
                    {row.href ? (
                      <a
                        ref={(el) => {
                          rowRefs.current[idx] = el;
                        }}
                        href={row.href}
                        aria-current={isActive ? 'location' : undefined}
                        onKeyDown={(e) => {
                          if (e.key === ' ') {
                            e.preventDefault();
                            handleRowActivate(row);
                            return;
                          }
                          handleRowKeyDown(e, idx);
                        }}
                        onClick={(e) => {
                          e.preventDefault();
                          handleRowActivate(row);
                        }}
                        style={{ animationDelay: `${delayMs}ms` }}
                        className={rowClass}
                      >
                        {innerContent}
                      </a>
                    ) : (
                      <button
                        ref={(el) => {
                          rowRefs.current[idx] = el;
                        }}
                        type="button"
                        onKeyDown={(e) => handleRowKeyDown(e, idx)}
                        onClick={() => handleRowActivate(row)}
                        style={{ animationDelay: `${delayMs}ms` }}
                        className={rowClass}
                      >
                        {innerContent}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </nav>
    </>
  );
}
