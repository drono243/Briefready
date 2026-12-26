import { flushSync } from 'react-dom';

export type AppRoute =
  | 'tool'
  | 'projects'
  | 'organizers'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'signup'
  | 'login'
  | 'not-found';

export const ROUTE_PATHS: Record<Exclude<AppRoute, 'not-found'>, string> = {
  tool: '/',
  projects: '/projects',
  organizers: '/organizers',
  about: '/about',
  contact: '/contact',
  privacy: '/privacy',
  terms: '/terms',
  signup: '/signup',
  login: '/login',
};

const ROUTE_META: Record<AppRoute, { title: string; description: string }> = {
  tool: {
    title: 'BriefReady - Read the request before you reply',
    description:
      "Review a client request before replying. Sorts every point into Confirmed, Unclear, or Missing using only the client's exact words.",
  },
  projects: {
    title: 'My Projects - BriefReady',
    description:
      'Manage your client projects, review history, and local browser backups in BriefReady.',
  },
  organizers: {
    title: 'For organizers - BriefReady',
    description:
      'Architecture, evidence rules, Round 1 research, and build notes for BriefReady.',
  },
  about: {
    title: 'About - BriefReady',
    description:
      'How BriefReady helps freelancers turn vague client requests into evidence-backed requirements without inventing scope. Built by Team Iflixeditor.',
  },
  contact: {
    title: 'Contact & Support - BriefReady',
    description:
      'Get support, report a bug, share feedback, or reach out about partnerships with the BriefReady team.',
  },
  privacy: {
    title: 'Privacy Policy - BriefReady',
    description:
      'How BriefReady handles pasted text, browser-parsed files, Gemini API processing, local browser storage, logs, and cookies.',
  },
  terms: {
    title: 'Terms of Service - BriefReady',
    description:
      'Terms of use, AI output limitations, verification responsibilities, and acceptable use for BriefReady.',
  },
  signup: {
    title: 'Create your account | BriefReady',
    description:
      'Create an optional local browser account in BriefReady. No cloud account and no server calls.',
  },
  login: {
    title: 'Log in | BriefReady',
    description:
      'Log in to your optional local browser account in BriefReady.',
  },
  'not-found': {
    title: 'Page not found - BriefReady',
    description: 'The page you requested could not be found on BriefReady.',
  },
};

export function getRouteFromPathname(pathname: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  switch (normalized) {
    case '/':
      return 'tool';
    case '/projects':
      return 'projects';
    case '/organizers':
      return 'organizers';
    case '/about':
      return 'about';
    case '/contact':
      return 'contact';
    case '/privacy':
      return 'privacy';
    case '/terms':
      return 'terms';
    case '/signup':
      return 'signup';
    case '/login':
      return 'login';
    default:
      return 'not-found';
  }
}

export function getDocumentTitle(route: AppRoute): string {
  return ROUTE_META[route].title;
}

export function getDocumentDescription(route: AppRoute): string {
  return ROUTE_META[route].description;
}

export function syncDocumentMeta(route: AppRoute): void {
  if (typeof document === 'undefined') return;
  const meta = ROUTE_META[route];
  document.title = meta.title;

  const setMeta = (selector: string, content: string) => {
    const el = document.querySelector<HTMLMetaElement>(selector);
    if (el) el.setAttribute('content', content);
  };

  setMeta('meta[name="description"]', meta.description);
  setMeta('meta[property="og:title"]', meta.title);
  setMeta('meta[property="og:description"]', meta.description);
}

interface ViewTransitionLike {
  finished: Promise<void>;
}

type DocumentWithVT = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

function spawnGreenRing(x: number, y: number, radius: number, direction: 'open' | 'close'): () => void {
  if (typeof document === 'undefined' || typeof Element === 'undefined') return () => {};
  const ring = document.createElement('div');
  const diameter = radius * 2;
  ring.setAttribute('aria-hidden', 'true');
  ring.style.position = 'fixed';
  ring.style.left = `${x - radius}px`;
  ring.style.top = `${y - radius}px`;
  ring.style.width = `${diameter}px`;
  ring.style.height = `${diameter}px`;
  ring.style.borderRadius = '9999px';
  ring.style.border = '2px solid var(--status-confirmed)';
  ring.style.pointerEvents = 'none';
  ring.style.zIndex = '9999';
  ring.style.transformOrigin = 'center';
  ring.style.willChange = 'transform, opacity';
  ring.style.viewTransitionName = 'vt-ring';
  document.body.appendChild(ring);

  let anim: Animation | null = null;
  try {
    if (typeof ring.animate === 'function') {
      const fromScale = direction === 'open' ? 0 : 1;
      const toScale = direction === 'open' ? 1 : 0;
      anim = ring.animate(
        [
          { transform: `scale(${fromScale})`, opacity: 0.75 },
          { transform: `scale(${toScale})`, opacity: 0 },
        ],
        {
          duration: 600,
          easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
          fill: 'forwards',
        }
      );
    }
  } catch {
    // Ignore animation errors cleanly.
  }

  return () => {
    try {
      anim?.cancel();
    } catch {
      // Ignore cancel errors.
    }
    ring.remove();
  };
}

export function runCircularRouteTransition(options: {
  direction: 'open' | 'close';
  sourceEl?: HTMLElement | null;
  fallbackEl?: HTMLElement | null;
  onUpdate: () => void;
  onDone?: () => void;
}): boolean {
  const { direction, sourceEl, fallbackEl, onUpdate, onDone } = options;

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    onUpdate();
    onDone?.();
    return false;
  }

  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const doc = document as DocumentWithVT;

  if (reduced || typeof doc.startViewTransition !== 'function') {
    onUpdate();
    onDone?.();
    return false;
  }

  const target = sourceEl ?? fallbackEl ?? null;
  const rect = target ? target.getBoundingClientRect() : null;
  const x = rect && rect.width > 0 ? rect.left + rect.width / 2 : window.innerWidth * 0.6;
  const y = rect && rect.height > 0 ? rect.top + rect.height / 2 : 44;
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const root = document.documentElement;
  root.style.setProperty('--vt-x', `${x}px`);
  root.style.setProperty('--vt-y', `${y}px`);
  root.style.setProperty('--vt-r', `${radius}px`);
  root.dataset.vtDir = direction;

  let cleanupRing = () => {};
  const cleanupAll = () => {
    cleanupRing();
    delete root.dataset.vtDir;
    root.style.removeProperty('--vt-x');
    root.style.removeProperty('--vt-y');
    root.style.removeProperty('--vt-r');
    onDone?.();
  };

  try {
    const transition = doc.startViewTransition(() => {
      flushSync(() => {
        onUpdate();
      });
    });
    // Start subtle green ring slightly synced with the clip-path reveal.
    cleanupRing = spawnGreenRing(x, y, radius, direction);
    transition.finished.then(cleanupAll, cleanupAll);
    return true;
  } catch {
    onUpdate();
    cleanupAll();
    return false;
  }
}

export function runAuthMorphTransition(options: {
  sourceEl?: HTMLElement | null;
  targetSelector?: string;
  onUpdate: () => void;
  onDone?: () => void;
}): boolean {
  const { sourceEl, targetSelector = '[data-auth-frame="true"]', onUpdate, onDone } = options;

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    onUpdate();
    onDone?.();
    return false;
  }

  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const doc = document as DocumentWithVT;

  if (reduced || typeof doc.startViewTransition !== 'function') {
    onUpdate();
    onDone?.();
    return false;
  }

  const root = document.documentElement;
  root.dataset.vtAuth = 'morph';
  if (sourceEl) {
    sourceEl.style.viewTransitionName = 'auth-morph';
  }

  let morphedEl: HTMLElement | null = sourceEl ?? null;
  const cleanup = () => {
    delete root.dataset.vtAuth;
    if (morphedEl) {
      morphedEl.style.viewTransitionName = '';
      morphedEl = null;
    }
    const targetEl = document.querySelector<HTMLElement>(targetSelector);
    if (targetEl) {
      targetEl.style.viewTransitionName = '';
    }
    onDone?.();
  };

  try {
    const transition = doc.startViewTransition(() => {
      if (sourceEl) {
        sourceEl.style.viewTransitionName = '';
      }
      flushSync(() => {
        onUpdate();
      });
      const nextTarget = document.querySelector<HTMLElement>(targetSelector);
      if (nextTarget) {
        nextTarget.style.viewTransitionName = 'auth-morph';
        morphedEl = nextTarget;
      }
    });
    transition.finished.then(cleanup, cleanup);
    return true;
  } catch {
    onUpdate();
    cleanup();
    return false;
  }
}

