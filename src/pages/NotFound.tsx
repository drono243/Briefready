import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { isPlainLeftClick } from '../lib/siteConfig.ts';
import { Footer } from '../components/Footer.tsx';

interface NotFoundProps {
  onNavigate: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: { sourceEl?: HTMLElement | null; sectionId?: string }
  ) => void;
  onOpenHowItDecides?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

export default function NotFound({
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: NotFoundProps) {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col overflow-x-clip">
      <main className="flex-1 w-full max-w-[680px] mx-auto px-5 sm:px-8 pt-[140px] sm:pt-[160px] pb-24 flex flex-col justify-center">
        <p className="text-[13px] leading-[18px] font-medium text-ink-3 tabular-nums">
          404 &middot; Page not found
        </p>
        <h1
          id="not-found-heading"
          tabIndex={-1}
          className="mt-3 type-display text-[36px] leading-[40px] sm:text-[48px] sm:leading-[52px] tracking-[-0.025em] text-ink focus:outline-none"
        >
          This page does not exist.
        </h1>
        <p className="mt-4 text-[16px] leading-[25px] text-ink-2">
          The link you opened may be outdated or mistyped. You can head back to the review tool or
          check the supporting pages below.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a
            href="/"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onNavigate('tool', { sourceEl: e.currentTarget, sectionId: 'hero-intake' });
            }}
            className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap transition-opacity duration-150 hover:opacity-90"
          >
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Back to BriefReady</span>
          </a>
          <a
            href="/about"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onNavigate('about', { sourceEl: e.currentTarget });
            }}
            className="min-h-[44px] px-5 rounded-full border border-line-strong bg-surface text-ink text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors duration-150 hover:bg-surface-sunk"
          >
            <span>About</span>
            <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
          </a>
          <a
            href="/contact"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onNavigate('contact', { sourceEl: e.currentTarget });
            }}
            className="min-h-[44px] px-5 rounded-full border border-line bg-transparent text-ink-2 text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors duration-150 hover:text-ink hover:border-line-strong hover:bg-surface"
          >
            <span>Contact</span>
          </a>
        </div>
      </main>

      <Footer
        onNavigate={onNavigate}
        onOpenHowItDecides={onOpenHowItDecides}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />
    </div>
  );
}
