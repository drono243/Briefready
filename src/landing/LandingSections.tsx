import { lazy, memo, Suspense, useEffect, useRef } from 'react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import type { FooterNavigateOptions } from '../components/Footer.tsx';
import { ensureGsapRegistered, ScrollTrigger } from './gsapSetup.ts';
import { LandingTutorial } from './LandingTutorial.tsx';
import { LandingStory } from './LandingStory.tsx';
import { LandingBento } from './LandingBento.tsx';
import { LandingFollowup } from './LandingFollowup.tsx';
import { LandingTrust } from './LandingTrust.tsx';
import { LandingClosing } from './LandingClosing.tsx';

export const loadLandingMeeting = () => import('./LandingMeeting.tsx');
const LandingMeeting = lazy(loadLandingMeeting);
const LandingScanOcr = lazy(() => import('./LandingScanOcr.tsx'));
const LandingEvidence = lazy(() => import('./LandingEvidence.tsx'));

interface LandingSectionsProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenHowItDecides: () => void;
  onTrySampleMeeting?: () => void;
  onTrySampleScan?: () => void;
  onNavigate?: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: FooterNavigateOptions
  ) => void;
}

export const LandingSections = memo(function LandingSections({
  theme,
  onToggleTheme,
  onOpenHowItDecides,
  onTrySampleMeeting,
  onTrySampleScan,
  onNavigate,
}: LandingSectionsProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ensureGsapRegistered();

    // Refresh ScrollTrigger once mounted (covers returning from workspace), after fonts load, and on resize.
    const raf = requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });

    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        ScrollTrigger.refresh();
      });
    }

    let resizeTimer: number | null = null;
    const scheduleRefresh = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        ScrollTrigger.refresh();
      }, 150);
    };

    const ro =
      typeof ResizeObserver !== 'undefined' && wrapperRef.current
        ? new ResizeObserver(scheduleRefresh)
        : null;
    if (ro && wrapperRef.current) ro.observe(wrapperRef.current);

    window.dispatchEvent(new Event('briefready:landing-mounted'));
    window.addEventListener('resize', scheduleRefresh, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      ro?.disconnect();
      window.removeEventListener('resize', scheduleRefresh);
    };
  }, []);

  return (
    <div ref={wrapperRef} className="w-full">
      <LandingTutorial />
      <Suspense fallback={<div id="meeting-to-brief" className="min-h-[620px] scroll-mt-[108px]" aria-hidden="true" />}>
        <LandingMeeting onTrySampleMeeting={onTrySampleMeeting} />
      </Suspense>
      <LandingStory />
      <LandingBento />
      <Suspense fallback={<div className="min-h-[620px]" aria-hidden="true" />}>
        <LandingScanOcr onTrySampleScan={onTrySampleScan} />
      </Suspense>
      <Suspense fallback={<div className="min-h-[680px]" aria-hidden="true" />}>
        <LandingEvidence />
      </Suspense>
      <LandingFollowup />
      <LandingTrust />
      <LandingClosing
        theme={theme}
        onToggleTheme={onToggleTheme}
        onOpenHowItDecides={onOpenHowItDecides}
        onNavigate={onNavigate}
      />
    </div>
  );
});

export default LandingSections;
