import { flushSync } from 'react-dom';

export type AppRoute = 'tool' | 'organizers';

export function getRouteFromPathname(pathname: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return normalized === '/organizers' ? 'organizers' : 'tool';
}

export function getDocumentTitle(route: AppRoute): string {
  return route === 'organizers'
    ? 'For organizers - BriefReady'
    : 'BriefReady - Read the request before you reply';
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
