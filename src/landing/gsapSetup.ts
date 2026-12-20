import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

let registered = false;

export function ensureGsapRegistered(): void {
  if (registered || typeof window === 'undefined') return;
  gsap.registerPlugin(ScrollTrigger);
  registered = true;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function scrollToSectionId(id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
  target.scrollIntoView({ behavior, block: 'start' });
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

export { gsap, ScrollTrigger };
