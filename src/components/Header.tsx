import type { ThemeMode } from '../lib/theme.ts';
import { ThemeToggle } from './ThemeToggle.tsx';

interface HeaderProps {
  showNewRequest: boolean;
  onNewRequest: () => void;
  onOpenHowItDecides: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function Header({
  showNewRequest,
  onNewRequest,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: HeaderProps) {
  return (
    <header className="w-full h-[72px] border-b border-line bg-canvas shrink-0">
      <div className="w-full h-full max-w-[1280px] mx-auto px-4 sm:px-8 lg:px-12 flex items-center justify-between gap-3">
        <a
          href="#top"
          onClick={(e) => {
            if (showNewRequest) {
              e.preventDefault();
              onNewRequest();
            }
          }}
          className="text-[18px] leading-[24px] font-medium tracking-[-0.02em] text-ink whitespace-nowrap rounded-full px-1 py-1"
        >
          BriefReady
        </a>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {showNewRequest && (
            <button
              type="button"
              onClick={onNewRequest}
              className="min-h-[44px] px-4 sm:px-5 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-200 hover:bg-surface"
            >
              New request
            </button>
          )}
          <button
            type="button"
            onClick={onOpenHowItDecides}
            className="min-h-[44px] px-3 sm:px-4 rounded-full bg-transparent text-ink-2 text-[14px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-200 hover:bg-surface hover:text-ink"
          >
            How it decides
          </button>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>
      </div>
    </header>
  );
}
