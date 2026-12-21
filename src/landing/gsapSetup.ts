import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { prefersReducedMotion, scrollToSectionId, scrollToTopAndFocusInput } from '../lib/scroll.ts';

let registered = false;

export function ensureGsapRegistered(): void {
  if (registered || typeof window === 'undefined') return;
  gsap.registerPlugin(ScrollTrigger);
  registered = true;
}

export { gsap, ScrollTrigger, prefersReducedMotion, scrollToSectionId, scrollToTopAndFocusInput };
