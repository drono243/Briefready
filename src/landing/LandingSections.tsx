import { memo, useEffect } from 'react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import type { FooterNavigateOptions } from '../components/Footer.tsx';
import { ensureGsapRegistered, ScrollTrigger } from './gsapSetup.ts';
import { LandingStory } from './LandingStory.tsx';
import { LandingBento } from './LandingBento.tsx';
import { LandingFollowup } from './LandingFollowup.tsx';
import { LandingTrust } from './LandingTrust.tsx';
import { LandingClosing } from './LandingClosing.tsx';

interface LandingSectionsProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenHowItDecides: () => void;
  onNavigate?: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: FooterNavigateOptions
  ) => void;
}

export const LandingSections = memo(function LandingSections({
  theme,
  onToggleTheme,
  onOpenHowItDecides,
  onNavigate,
}: LandingSectionsProps) {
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
    const onResize = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        ScrollTrigger.refresh();
      }, 150);
    };

    window.dispatchEvent(new Event('briefready:landing-mounted'));
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <div className="w-full">
      <LandingStory />
      <LandingBento />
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
