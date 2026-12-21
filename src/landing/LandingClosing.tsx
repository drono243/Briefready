import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { Footer, type FooterNavigateOptions } from '../components/Footer.tsx';
import { scrollToTopAndFocusInput } from '../lib/scroll.ts';

interface LandingClosingProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenHowItDecides: () => void;
  onNavigate?: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: FooterNavigateOptions
  ) => void;
}

export function LandingClosing({
  theme,
  onToggleTheme,
  onOpenHowItDecides,
  onNavigate,
}: LandingClosingProps) {
  return (
    <div className="w-full">
      {/* Section 5: Closing */}
      <section className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-20">
        <div className="border-t border-line pt-12 space-y-8 text-center">
          <h2 className="type-display text-[40px] leading-[44px] sm:text-[56px] sm:leading-[60px] tracking-[-0.025em] text-ink max-w-[780px] mx-auto">
            Try it on the last message
            <span className="block text-ink-3">a client sent you.</span>
          </h2>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={scrollToTopAndFocusInput}
              className="min-h-[48px] px-7 rounded-full bg-primary-fill text-primary-text text-[15px] font-medium whitespace-nowrap cursor-pointer transition-opacity duration-200 hover:opacity-90"
            >
              Paste a request
            </button>
          </div>
        </div>
      </section>

      <Footer
        onNavigate={onNavigate}
        onOpenHowItDecides={onOpenHowItDecides}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />
    </div>
  );
}
