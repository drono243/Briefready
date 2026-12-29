export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function scrollToSectionId(id: string): boolean {
  const target = document.getElementById(id);
  if (!target) return false;
  const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
  target.scrollIntoView({ behavior, block: 'start' });
  return true;
}

export function scrollToSectionWhenReady(id: string, timeoutMs = 4000): () => void {
  let cancelled = false;
  let rafId: number | null = null;
  let timerId: number | null = null;
  const deadline = performance.now() + timeoutMs;

  const cleanup = () => {
    cancelled = true;
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    if (timerId !== null) window.clearTimeout(timerId);
    window.removeEventListener('briefready:landing-mounted', attempt);
  };

  const attempt = () => {
    if (cancelled) return;
    const target = document.getElementById(id);
    if (target) {
      cleanup();
      const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
      target.scrollIntoView({ behavior, block: 'start' });
      return;
    }
    if (performance.now() >= deadline) {
      cleanup();
      return;
    }
    rafId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(attempt, 40);
    });
  };

  window.addEventListener('briefready:landing-mounted', attempt);
  attempt();
  return cleanup;
}

export function scrollToTopAndFocusInput(): void {
  const focusInput = () => {
    const input = document.getElementById('client-request-input') as HTMLTextAreaElement | null;
    if (input) {
      input.focus({ preventScroll: true });
    }
  };

  if (prefersReducedMotion() || window.scrollY <= 4) {
    window.scrollTo({ top: 0, behavior: 'auto' });
    requestAnimationFrame(focusInput);
    return;
  }

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    window.removeEventListener('scroll', onScroll);
    window.clearTimeout(fallbackTimer);
    focusInput();
  };

  const onScroll = () => {
    if (window.scrollY <= 4) finish();
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  const fallbackTimer = window.setTimeout(finish, 900);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
