import { memo, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { ArrowLeft, Award, CreditCard, FolderOpen, Info, LogIn, LogOut, UserPlus } from 'lucide-react';
import type { ResolvedAccount } from '../lib/auth.ts';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { isPlainLeftClick } from '../lib/siteConfig.ts';
import { ThemeToggle } from './ThemeToggle.tsx';
import { BrandMark } from './BrandMark.tsx';
import { prefersReducedMotion, scrollToSectionId, scrollToTopAndFocusInput } from '../lib/scroll.ts';

type SpySectionId =
  | 'hero-intake'
  | 'tutorial'
  | 'meeting-to-brief'
  | 'how-it-works'
  | 'what-you-get'
  | 'after-the-first-reply'
  | 'trust';

interface HeaderProps {
  showNewRequest: boolean;
  onNewRequest: () => void;
  onOpenHowItDecides: () => void;
  onOpenFollowupComposer?: () => void;
  onOpenConflicts?: () => void;
  onOpenScope?: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  scrolled?: boolean;
  showTryIt?: boolean;
  onTryIt?: () => void;
  isOrganizersPage?: boolean;
  activeRoute?: AppRoute;
  onNavigateRoute?: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: { sourceEl?: HTMLElement | null; sectionId?: string }
  ) => void;
  onToggleOrganizers?: (sourceEl?: HTMLElement | null) => void;
  onNavigateHomeFromOrganizers?: (sourceEl?: HTMLElement | null, targetSection?: SpySectionId) => void;
  onGoHome?: (sourceEl?: HTMLElement | null) => void;
  onPrefetchOrganizers?: () => void;
  onPrefetchHomeSection?: (sectionId: string) => void;
  organizersBtnRef?: RefObject<HTMLButtonElement | null>;
  account?: ResolvedAccount | null;
  onSignOut?: () => void;
  authBtnRef?: RefObject<HTMLAnchorElement | null>;
}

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

type ThumbKind =
  | 'try'
  | 'tutorial'
  | 'meeting'
  | 'story'
  | 'bento'
  | 'followup'
  | 'conflicts'
  | 'scope'
  | 'trust'
  | 'rules';

function RowThumbnail({ kind }: { kind: ThumbKind }) {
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

  if (kind === 'tutorial') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3.5" y="5.5" width="17" height="13" rx="3" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10.25 9.25L15.25 12L10.25 14.75V9.25Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    );
  }

  if (kind === 'meeting') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path className="nav-thumb-line" d="M5 10V14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path className="nav-thumb-line" d="M9 7V17" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path className="nav-thumb-line" d="M13 9.5V14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path className="nav-thumb-line" d="M17 6.5V17.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path className="nav-thumb-line" d="M20.5 10.5V13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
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

  if (kind === 'followup') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="4" width="12" height="13" rx="2.5" stroke="currentColor" strokeWidth="1.5" opacity="0.55" />
        <path
          className="nav-thumb-line"
          d="M5.5 9.5C6.8 8.3 8 8.3 9.2 9.5C10.4 10.7 11.4 10.7 12.5 9.5"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          opacity="0.7"
        />
        <rect x="9" y="7" width="12" height="13" rx="2.5" fill="var(--surface-sunk)" stroke="currentColor" strokeWidth="1.5" />
        <path className="nav-thumb-line" d="M12 12H18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path className="nav-thumb-line" d="M12 15.5H16.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (kind === 'conflicts') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path className="nav-thumb-line" d="M4.5 7.5H11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path className="nav-thumb-line" d="M4.5 10.5H11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        <path className="nav-thumb-line" d="M13 13.5H19.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path className="nav-thumb-line" d="M13 16.5H19.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        <path d="M11 9L13 15" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      </svg>
    );
  }

  if (kind === 'scope') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M8.5 10.5V8.5a3.5 3.5 0 0 1 7 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="6.5" y="10.5" width="11" height="7" rx="2" stroke="currentColor" strokeWidth="1.5" />
        <path className="nav-thumb-line" d="M5.5 20.5H18.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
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
  kind: ThumbKind;
  href?: string;
  spyId?: SpySectionId;
  primary?: boolean;
}

export const NAV_FEATURE_ROWS: NavRowItem[] = [
  {
    id: 'row-followup',
    label: 'Follow-up update',
    description: 'Update the brief from a reply',
    kind: 'followup',
    href: '/#after-the-first-reply',
    spyId: 'after-the-first-reply',
  },
  {
    id: 'row-conflicts',
    label: 'Conflict warnings',
    description: 'Catch requests that clash',
    kind: 'conflicts',
    href: '/#tile-conflicts',
  },
  {
    id: 'row-scope-lock',
    label: 'Scope lock',
    description: 'Lock it, then check changes',
    kind: 'scope',
    href: '/#tile-scope-lock',
  },
];

const NAV_ROWS: NavRowItem[] = [
  {
    id: 'row-try',
    label: 'Try the tool',
    description: 'Paste a client request',
    kind: 'try',
    href: '/#hero-intake',
    spyId: 'hero-intake',
    primary: true,
  },
  {
    id: 'row-tutorial',
    label: 'Tutorial',
    description: 'Watch the short walkthrough',
    kind: 'tutorial',
    href: '/#tutorial',
    spyId: 'tutorial',
  },
  {
    id: 'row-meetings',
    label: 'Meetings',
    description: 'From call audio to brief',
    kind: 'meeting',
    href: '/#meeting-to-brief',
    spyId: 'meeting-to-brief',
  },
  {
    id: 'row-how',
    label: 'How it works',
    description: 'One message in three steps',
    kind: 'story',
    href: '/#how-it-works',
    spyId: 'how-it-works',
  },
  {
    id: 'row-bento',
    label: 'What you get',
    description: 'Brief, checklist, questions',
    kind: 'bento',
    href: '/#what-you-get',
    spyId: 'what-you-get',
  },
  ...NAV_FEATURE_ROWS,
  {
    id: 'row-trust',
    label: 'Why you can trust it',
    description: 'Quotes checked by code',
    kind: 'trust',
    href: '/#trust',
    spyId: 'trust',
  },
  {
    id: 'row-rules',
    label: 'How it decides',
    description: 'The rules, in plain words',
    kind: 'rules',
  },
];

export const Header = memo(function Header({
  showNewRequest,
  onNewRequest,
  onOpenHowItDecides,
  onOpenFollowupComposer,
  onOpenConflicts,
  onOpenScope,
  theme,
  onToggleTheme,
  scrolled = false,
  showTryIt = false,
  onTryIt,
  isOrganizersPage = false,
  activeRoute = 'tool',
  onNavigateRoute,
  onToggleOrganizers,
  onNavigateHomeFromOrganizers,
  onGoHome,
  onPrefetchOrganizers,
  onPrefetchHomeSection,
  organizersBtnRef,
  account = null,
  onSignOut,
  authBtnRef,
}: HeaderProps) {
  const isAuthPage = activeRoute === 'signup' || activeRoute === 'login';
  const isSubpage = isOrganizersPage || activeRoute !== 'tool';
  const [rendered, setRendered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [desktopLeft, setDesktopLeft] = useState<number>(16);
  const [activeSection, setActiveSection] = useState<SpySectionId | null>('hero-intake');

  const triggerDesktopRef = useRef<HTMLButtonElement>(null);
  const triggerMobileRef = useRef<HTMLButtonElement>(null);
  const accountTriggerRef = useRef<HTMLButtonElement>(null);
  const accountPanelRef = useRef<HTMLDivElement>(null);
  const accountItemRefs = useRef<Array<HTMLElement | null>>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Array<HTMLElement | null>>([]);
  const openScrollYRef = useRef(0);
  const closeTimerRef = useRef<number | null>(null);
  const savedBodyScrollRef = useRef<number | null>(null);

  const isOpen = rendered && !closing;

  const finishClose = (returnFocus = false, afterClose?: () => void) => {
    if (afterClose) {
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

  // Account dropdown: Escape, outside click, and focus first item on open.
  useEffect(() => {
    if (!accountMenuOpen) return;
    const focusFrame = window.requestAnimationFrame(() => {
      accountItemRefs.current[0]?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setAccountMenuOpen(false);
        accountTriggerRef.current?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (accountPanelRef.current?.contains(target)) return;
      if (accountTriggerRef.current?.contains(target)) return;
      setAccountMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [accountMenuOpen]);

  // Close account menu when account signs out or changes.
  useEffect(() => {
    if (!account) setAccountMenuOpen(false);
  }, [account]);

  // Scroll spy tracking active home page section using IntersectionObserver.
  useEffect(() => {
    if (showNewRequest || isSubpage) {
      setActiveSection(null);
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
      return;
    }

    const ids: SpySectionId[] = [
      'hero-intake',
      'tutorial',
      'meeting-to-brief',
      'how-it-works',
      'what-you-get',
      'after-the-first-reply',
      'trust',
    ];
    let observer: IntersectionObserver | null = null;

    const attach = () => {
      observer?.disconnect();
      const elements = ids
        .map((id) => document.getElementById(id))
        .filter((el): el is HTMLElement => Boolean(el));

      if (elements.length === 0) return;

      const visibleMap = new Map<SpySectionId, number>();

      observer = new IntersectionObserver(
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

      elements.forEach((el) => observer?.observe(el));
    };

    attach();
    window.addEventListener('briefready:landing-mounted', attach);
    return () => {
      window.removeEventListener('briefready:landing-mounted', attach);
      observer?.disconnect();
    };
  }, [showNewRequest, isSubpage]);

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

    if (row.kind === 'followup') {
      if (showNewRequest && onOpenFollowupComposer) {
        closeMenu(false, () => onOpenFollowupComposer());
      } else if (onNavigateRoute) {
        closeMenu(false, () => onNavigateRoute('tool', { sectionId: 'after-the-first-reply' }));
      } else {
        closeMenu(false, () => scrollToSectionId('after-the-first-reply'));
      }
      return;
    }

    if (row.kind === 'conflicts') {
      if (onOpenConflicts) {
        closeMenu(false, () => onOpenConflicts());
      } else if (onNavigateRoute) {
        closeMenu(false, () => onNavigateRoute('tool', { sectionId: 'tile-conflicts' }));
      } else {
        closeMenu(false, () => scrollToSectionId('tile-conflicts'));
      }
      return;
    }

    if (row.kind === 'scope') {
      if (onOpenScope) {
        closeMenu(false, () => onOpenScope());
      } else if (onNavigateRoute) {
        closeMenu(false, () => onNavigateRoute('tool', { sectionId: 'tile-scope-lock' }));
      } else {
        closeMenu(false, () => scrollToSectionId('tile-scope-lock'));
      }
      return;
    }

    if (row.spyId && row.spyId !== 'hero-intake') {
      onPrefetchHomeSection?.(row.spyId);
    }

    if (showNewRequest) {
      closeMenu(false, () => {
        if (onNavigateRoute && row.spyId && row.spyId !== 'hero-intake') {
          onNavigateRoute('tool', { sectionId: row.spyId });
          return;
        }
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

    if (isSubpage) {
      closeMenu(false, () => {
        if (onNavigateRoute) {
          onNavigateRoute('tool', {
            sectionId: row.kind === 'try' ? 'hero-intake' : row.spyId,
          });
        } else if (onNavigateHomeFromOrganizers) {
          onNavigateHomeFromOrganizers(
            window.innerWidth >= 768 ? organizersBtnRef?.current : triggerMobileRef.current,
            row.kind === 'try' ? 'hero-intake' : row.spyId
          );
        } else {
          onToggleOrganizers?.();
        }
      });
      return;
    }

    closeMenu(false, () => {
      if (row.kind === 'try') {
        scrollToTopAndFocusInput();
      } else if (row.spyId && onNavigateRoute) {
        onNavigateRoute('tool', { sectionId: row.spyId });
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
        {/* Desktop Floating Capsule (>= 768px) — all controls merged into one centered pill */}
        <div className="hidden md:block fixed top-4 left-1/2 -translate-x-1/2 z-[45] max-w-[calc(100vw-2rem)]">
          <div
            className={`flex h-[56px] rounded-full py-2 pr-2 pl-5 items-center gap-2 lg:gap-2.5 capsule-surface transition-[border-color] duration-200 ${
              scrolled ? 'capsule-surface-scrolled' : ''
            }`}
          >
            <a
              href="/"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                closeMenu(false);
                if (onGoHome) {
                  onGoHome(e.currentTarget);
                } else if (isOrganizersPage && onToggleOrganizers) {
                  onToggleOrganizers(organizersBtnRef?.current ?? e.currentTarget);
                } else if (isSubpage && onNavigateRoute) {
                  onNavigateRoute('tool', { sourceEl: e.currentTarget, sectionId: 'hero-intake' });
                } else if (showNewRequest) {
                  onNewRequest();
                } else {
                  scrollToTopAndFocusInput();
                }
              }}
              className="inline-flex items-center gap-2 text-[16px] leading-[22px] font-medium tracking-[-0.02em] text-ink whitespace-nowrap rounded-full py-1 shrink-0"
            >
              <BrandMark size={22} />
              <span>BriefReady</span>
            </a>

            {onNavigateRoute && (
              <>
                <a
                  href="/about"
                  aria-current={activeRoute === 'about' ? 'page' : undefined}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    closeMenu(false);
                    onNavigateRoute('about', { sourceEl: e.currentTarget });
                  }}
                  className={`hidden lg:inline-flex items-center h-[36px] px-2.5 rounded-full text-[14px] whitespace-nowrap transition-colors duration-150 shrink-0 ${
                    activeRoute === 'about'
                      ? 'text-ink font-medium'
                      : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  About
                </a>
                <a
                  href="/pricing"
                  aria-current={activeRoute === 'pricing' ? 'page' : undefined}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    closeMenu(false);
                    onNavigateRoute('pricing', { sourceEl: e.currentTarget });
                  }}
                  className={`hidden lg:inline-flex items-center h-[36px] px-2.5 rounded-full text-[14px] whitespace-nowrap transition-colors duration-150 shrink-0 ${
                    activeRoute === 'pricing'
                      ? 'text-ink font-medium'
                      : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  Pricing
                </a>
              </>
            )}

            <button
              ref={triggerDesktopRef}
              type="button"
              onClick={toggleMenu}
              aria-expanded={isOpen}
              aria-controls="explore-nav-panel"
              className="h-[40px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-2.5 cursor-pointer transition-colors duration-200 hover:bg-surface-sunk shrink-0"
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
                className="h-[40px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-200 hover:bg-surface-sunk shrink-0"
              >
                New request
              </button>
            ) : (
              <div
                className={`overflow-hidden transition-[max-width,opacity,margin] duration-200 ease-out motion-reduce:transition-none shrink-0 ${
                  showTryIt && !isOrganizersPage
                    ? 'max-w-[110px] opacity-100 ml-0'
                    : 'max-w-0 opacity-0 -ml-2 lg:-ml-2.5 pointer-events-none'
                }`}
                aria-hidden={!showTryIt || isOrganizersPage}
              >
                <button
                  type="button"
                  tabIndex={showTryIt && !isOrganizersPage ? 0 : -1}
                  onClick={handleTryItClick}
                  className="h-[40px] px-4 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap cursor-pointer transition-opacity duration-200 hover:opacity-90"
                >
                  Try it
                </button>
              </div>
            )}

            <span aria-hidden="true" className="h-5 w-px bg-line-strong shrink-0 mx-0.5" />

            {onToggleOrganizers && (
              <button
                ref={organizersBtnRef}
                type="button"
                onMouseEnter={() => onPrefetchOrganizers?.()}
                onFocus={() => onPrefetchOrganizers?.()}
                onClick={(e) => {
                  closeMenu(false);
                  setAccountMenuOpen(false);
                  onToggleOrganizers(e.currentTarget);
                }}
                aria-current={isOrganizersPage ? 'page' : undefined}
                className="capsule-organizers capsule-organizers-inline h-[40px] px-3.5 lg:px-4 rounded-full text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-2 cursor-pointer shrink-0"
              >
                {isOrganizersPage ? (
                  <>
                    <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                    <span>Back to tool</span>
                  </>
                ) : (
                  <>
                    <Award size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                    <span>For organizers</span>
                  </>
                )}
              </button>
            )}

            <ThemeToggle theme={theme} onToggle={onToggleTheme} />

            {onNavigateRoute && !account && !isAuthPage && (
              <a
                ref={authBtnRef}
                href="/signup"
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  closeMenu(false);
                  onNavigateRoute('signup', { sourceEl: e.currentTarget });
                }}
                className="h-[40px] px-3.5 lg:px-4 rounded-full border border-line-strong bg-surface-sunk text-[14px] font-medium text-ink whitespace-nowrap inline-flex items-center cursor-pointer transition-colors duration-150 hover:bg-surface shrink-0"
              >
                Sign up
              </a>
            )}

            {account && (
              <div className="relative flex items-center shrink-0">
                <button
                  ref={accountTriggerRef}
                  type="button"
                  aria-label={`Account menu for ${account.email}${account.isDemo ? ' (Demo)' : ''}`}
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  aria-controls={accountMenuOpen ? 'header-account-menu' : undefined}
                  onClick={() => {
                    closeMenu(false);
                    setAccountMenuOpen((prev) => !prev);
                  }}
                  className={`h-[40px] rounded-full border border-line-strong bg-surface-sunk text-ink inline-flex items-center justify-center cursor-pointer transition-colors duration-150 hover:bg-surface shrink-0 ${
                    account.isDemo ? 'pl-1 pr-3 gap-2' : 'w-[40px]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`rounded-full text-[13px] font-semibold inline-flex items-center justify-center ${
                      account.isDemo
                        ? 'w-[30px] h-[30px] bg-surface border border-line text-ink'
                        : 'text-[14px] font-medium'
                    }`}
                  >
                    {account.email.charAt(0).toUpperCase()}
                  </span>
                  {account.isDemo && (
                    <span className="text-[12px] leading-none font-medium text-ink-2 whitespace-nowrap">
                      Demo
                    </span>
                  )}
                </button>

                {accountMenuOpen && (
                  <div
                    ref={accountPanelRef}
                    id="header-account-menu"
                    role="menu"
                    aria-label="Account"
                    className="absolute right-0 top-[52px] w-[248px] z-50"
                  >
                    <ul className="flex flex-col gap-2 list-none p-0 m-0">
                      <li className={`rounded-[16px] capsule-surface px-4 py-3 ${reduced ? '' : 'animate-nav-row-enter'}`}>
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="text-[13px] leading-[18px] text-ink-2 truncate">
                            {account.email}
                          </span>
                          {account.isDemo && (
                            <span className="shrink-0 rounded-full border border-line-strong bg-surface-sunk px-2 py-0.5 text-[11px] leading-[14px] font-medium text-ink-2">
                              Demo
                            </span>
                          )}
                        </div>
                      </li>
                      <li>
                        <a
                          ref={(el) => {
                            accountItemRefs.current[0] = el;
                          }}
                          href="/projects"
                          role="menuitem"
                          onKeyDown={(e) => {
                            if (e.key === 'ArrowDown' || e.key === 'End' || e.key === 'ArrowUp' || e.key === 'Home') {
                              e.preventDefault();
                              accountItemRefs.current[1]?.focus();
                            }
                          }}
                          onClick={(e) => {
                            if (!isPlainLeftClick(e)) return;
                            e.preventDefault();
                            setAccountMenuOpen(false);
                            onNavigateRoute?.('projects', { sourceEl: e.currentTarget });
                          }}
                          className={`nav-stack-row w-full h-[52px] rounded-[16px] capsule-surface px-4 flex items-center gap-3 text-[14px] font-medium text-ink cursor-pointer transition-[border-color] duration-150 hover:border-line-strong ${
                            reduced ? '' : 'animate-nav-row-enter'
                          }`}
                          style={{ animationDelay: reduced ? '0ms' : '40ms' }}
                        >
                          <FolderOpen size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                          <span>My projects</span>
                        </a>
                      </li>
                      <li>
                        <button
                          ref={(el) => {
                            accountItemRefs.current[1] = el;
                          }}
                          type="button"
                          role="menuitem"
                          onKeyDown={(e) => {
                            if (e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'ArrowDown' || e.key === 'End') {
                              e.preventDefault();
                              accountItemRefs.current[0]?.focus();
                            }
                          }}
                          onClick={() => {
                            setAccountMenuOpen(false);
                            onSignOut?.();
                          }}
                          className={`nav-stack-row w-full h-[52px] rounded-[16px] capsule-surface px-4 flex items-center gap-3 text-[14px] font-medium text-ink cursor-pointer transition-[border-color] duration-150 hover:border-line-strong ${
                            reduced ? '' : 'animate-nav-row-enter'
                          }`}
                          style={{ animationDelay: reduced ? '0ms' : '80ms' }}
                        >
                          <LogOut size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                          <span>Sign out</span>
                        </button>
                      </li>
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile Floating Capsule (< 768px) */}
        <div
          className={`md:hidden fixed top-4 left-5 right-5 z-[45] h-[52px] rounded-full py-1.5 pr-1.5 pl-4 flex items-center justify-between gap-2 capsule-surface transition-[border-color] duration-200 ${
            scrolled ? 'capsule-surface-scrolled' : ''
          }`}
        >
          <a
            href="/"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              closeMenu(false);
              if (onGoHome) {
                onGoHome(e.currentTarget);
              } else if (isOrganizersPage && onToggleOrganizers) {
                onToggleOrganizers(e.currentTarget);
              } else if (isSubpage && onNavigateRoute) {
                onNavigateRoute('tool', { sourceEl: e.currentTarget, sectionId: 'hero-intake' });
              } else if (showNewRequest) {
                onNewRequest();
              } else {
                scrollToTopAndFocusInput();
              }
            }}
            className="inline-flex items-center gap-2 text-[16px] leading-[22px] font-medium tracking-[-0.02em] text-ink whitespace-nowrap"
          >
            <BrandMark size={22} />
            <span>BriefReady</span>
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

        {/* Mobile opaque-tinted scrim */}
        {rendered && (
          <div
            aria-hidden="true"
            onClick={() => closeMenu(false)}
            className="md:hidden fixed inset-0 z-40 backdrop-blur-[4px]"
            style={{ backgroundColor: 'var(--capsule-scrim)' }}
          />
        )}

        {/* Stacked Dropdown Rows (solid opaque surface on mobile, frosted capsule on desktop) */}
        {rendered && (
          <div
            ref={panelRef}
            id="explore-nav-panel"
            style={{
              ['--nav-desktop-left' as string]: `${desktopLeft}px`,
            }}
            className="fixed z-50 top-[76px] bottom-0 left-0 right-0 px-5 pt-4 pb-8 md:top-[80px] md:bottom-auto md:left-[var(--nav-desktop-left)] md:right-auto md:px-0 md:pt-0 md:pb-0 md:w-[288px] md:max-h-[calc(100vh-96px)] overflow-y-auto md:overflow-visible"
          >
            <ul className="flex flex-col gap-2 list-none p-0 m-0">
              {onNavigateRoute && !account && !isAuthPage && (
                <>
                  <li
                    className={`md:hidden ${
                      closing ? 'animate-nav-row-exit' : reduced ? '' : 'animate-nav-row-enter'
                    }`}
                  >
                    <a
                      href="/signup"
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        const el = e.currentTarget;
                        closeMenu(false, () => onNavigateRoute('signup', { sourceEl: el }));
                      }}
                      className="nav-stack-row w-full h-[52px] rounded-[16px] capsule-surface px-4 flex items-center gap-3 text-[15px] font-medium text-ink cursor-pointer transition-[border-color] duration-150 hover:border-line-strong"
                    >
                      <UserPlus size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                      <span>Sign up</span>
                    </a>
                  </li>
                  <li
                    className={`md:hidden ${
                      closing ? 'animate-nav-row-exit' : reduced ? '' : 'animate-nav-row-enter'
                    }`}
                  >
                    <a
                      href="/login"
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        const el = e.currentTarget;
                        closeMenu(false, () => onNavigateRoute('login', { sourceEl: el }));
                      }}
                      className="nav-stack-row w-full h-[52px] rounded-[16px] capsule-surface px-4 flex items-center gap-3 text-[15px] font-medium text-ink cursor-pointer transition-[border-color] duration-150 hover:border-line-strong"
                    >
                      <LogIn size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                      <span>Log in</span>
                    </a>
                  </li>
                </>
              )}

              {account && (
                <>
                  <li
                    className={`md:hidden rounded-[16px] capsule-surface px-4 py-3 ${
                      closing ? 'animate-nav-row-exit' : reduced ? '' : 'animate-nav-row-enter'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-[14px] leading-[20px] text-ink-2 truncate">
                        {account.email}
                      </span>
                      {account.isDemo && (
                        <span className="shrink-0 rounded-full border border-line-strong bg-surface-sunk px-2 py-0.5 text-[11px] leading-[14px] font-medium text-ink-2">
                          Demo
                        </span>
                      )}
                    </div>
                  </li>
                  {onNavigateRoute && (
                    <li
                      className={`md:hidden ${
                        closing ? 'animate-nav-row-exit' : reduced ? '' : 'animate-nav-row-enter'
                      }`}
                    >
                      <a
                        href="/projects"
                        aria-current={activeRoute === 'projects' ? 'page' : undefined}
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          const el = e.currentTarget;
                          closeMenu(false, () => onNavigateRoute('projects', { sourceEl: el }));
                        }}
                        className={`nav-stack-row w-full h-[52px] rounded-[16px] capsule-surface px-4 flex items-center gap-3 text-[15px] font-medium cursor-pointer transition-[border-color] duration-150 ${
                          activeRoute === 'projects' ? 'border-ink text-ink' : 'text-ink hover:border-line-strong'
                        }`}
                      >
                        <FolderOpen size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                        <span>My projects</span>
                      </a>
                    </li>
                  )}
                  <li
                    className={`md:hidden ${
                      closing ? 'animate-nav-row-exit' : reduced ? '' : 'animate-nav-row-enter'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        closeMenu(false, () => onSignOut?.());
                      }}
                      className="nav-stack-row w-full h-[52px] rounded-[16px] capsule-surface px-4 flex items-center gap-3 text-[15px] font-medium text-ink cursor-pointer transition-[border-color] duration-150 hover:border-line-strong"
                    >
                      <LogOut size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                      <span>Sign out</span>
                    </button>
                  </li>
                </>
              )}

              {onToggleOrganizers && (
                <li
                  className={`md:hidden ${
                    closing ? 'animate-nav-row-exit' : reduced ? '' : 'animate-nav-row-enter'
                  }`}
                >
                  <button
                    type="button"
                    onMouseEnter={() => onPrefetchOrganizers?.()}
                    onFocus={() => onPrefetchOrganizers?.()}
                    onClick={(e) => {
                      const el = e.currentTarget;
                      closeMenu(false, () => onToggleOrganizers(el));
                    }}
                    aria-current={isOrganizersPage ? 'page' : undefined}
                    className="capsule-organizers nav-stack-row w-full h-[52px] rounded-full px-5 flex items-center justify-center gap-2 text-[15px] font-medium cursor-pointer"
                  >
                    {isOrganizersPage ? (
                      <>
                        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                        <span>Back to tool</span>
                      </>
                    ) : (
                      <>
                        <Award size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                        <span>For organizers</span>
                      </>
                    )}
                  </button>
                </li>
              )}

              {onNavigateRoute && (
                <>
                  <li
                    className={`lg:hidden ${
                      closing ? 'animate-nav-row-exit' : reduced ? '' : 'animate-nav-row-enter'
                    }`}
                  >
                    <a
                      href="/about"
                      aria-current={activeRoute === 'about' ? 'page' : undefined}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        const el = e.currentTarget;
                        closeMenu(false, () => onNavigateRoute('about', { sourceEl: el }));
                      }}
                      className={`nav-stack-row w-full h-[52px] rounded-[16px] capsule-surface px-4 flex items-center gap-3 text-[15px] font-medium cursor-pointer transition-[border-color] duration-150 ${
                        activeRoute === 'about' ? 'border-ink text-ink' : 'text-ink hover:border-line-strong'
                      }`}
                    >
                      <Info size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                      <span>About</span>
                    </a>
                  </li>
                  <li
                    className={`lg:hidden ${
                      closing ? 'animate-nav-row-exit' : reduced ? '' : 'animate-nav-row-enter'
                    }`}
                  >
                    <a
                      href="/pricing"
                      aria-current={activeRoute === 'pricing' ? 'page' : undefined}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        const el = e.currentTarget;
                        closeMenu(false, () => onNavigateRoute('pricing', { sourceEl: el }));
                      }}
                      className={`nav-stack-row w-full h-[52px] rounded-[16px] capsule-surface px-4 flex items-center gap-3 text-[15px] font-medium cursor-pointer transition-[border-color] duration-150 ${
                        activeRoute === 'pricing' ? 'border-ink text-ink' : 'text-ink hover:border-line-strong'
                      }`}
                    >
                      <CreditCard size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                      <span>Pricing</span>
                    </a>
                  </li>
                </>
              )}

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
                const delayMs = closing || reduced ? 0 : idx * 35;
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
                        onMouseEnter={() => {
                          if (row.spyId && row.spyId !== 'hero-intake') onPrefetchHomeSection?.(row.spyId);
                        }}
                        onFocus={() => {
                          if (row.spyId && row.spyId !== 'hero-intake') onPrefetchHomeSection?.(row.spyId);
                        }}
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
});
