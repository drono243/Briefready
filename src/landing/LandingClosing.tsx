import type { ThemeMode } from '../lib/theme.ts';
import { ThemeToggle } from '../components/ThemeToggle.tsx';
import { scrollToSectionId, scrollToTopAndFocusInput } from './gsapSetup.ts';

interface LandingClosingProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenHowItDecides: () => void;
}

export function LandingClosing({
  theme,
  onToggleTheme,
  onOpenHowItDecides,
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

      {/* Landing footer band */}
      <footer className="w-full border-t border-line bg-canvas">
        <div className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-8">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                scrollToTopAndFocusInput();
              }}
              className="text-[18px] leading-[24px] font-medium tracking-[-0.02em] text-ink whitespace-nowrap"
            >
              BriefReady
            </a>

            <nav aria-label="Footer" className="flex flex-wrap items-center gap-5">
              <a
                href="#how-it-works"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSectionId('how-it-works');
                }}
                className="text-[14px] leading-[20px] text-ink-2 hover:text-ink transition-colors duration-200"
              >
                How it works
              </a>
              <a
                href="#trust"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSectionId('trust');
                }}
                className="text-[14px] leading-[20px] text-ink-2 hover:text-ink transition-colors duration-200"
              >
                Why you can trust it
              </a>
              <button
                type="button"
                onClick={onOpenHowItDecides}
                className="text-[14px] leading-[20px] text-ink-2 hover:text-ink transition-colors duration-200 cursor-pointer"
              >
                How it decides
              </button>
            </nav>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-5">
            <p className="text-[13px] leading-[20px] text-ink-3">
              Files are read in your browser. Only the text is sent for review, never stored, and no account is needed.
            </p>
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          </div>
        </div>
      </footer>
    </div>
  );
}
