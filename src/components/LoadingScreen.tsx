import { InfinitySquareSnake } from './InfinitySquareSnake.tsx';

export interface LoadingScreenProps {
  message?: string;
  fullScreen?: boolean;
  className?: string;
}

/**
 * Minimal BriefReady loading screen using the Infinity Square Snake indicator.
 * Matches dual-theme surface/ink tokens with zero glows, gradients, or extra chrome.
 */
export function LoadingScreen({
  message = 'Preparing your workspace...',
  fullScreen = false,
  className = '',
}: LoadingScreenProps) {
  const layoutClass = fullScreen
    ? 'min-h-screen'
    : 'min-h-screen pt-[88px]';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`${layoutClass} w-full flex flex-col items-center justify-center gap-5 px-6 bg-canvas text-ink animate-[loadingFadeIn_180ms_ease-out] motion-reduce:animate-none ${className}`.trim()}
    >
      <InfinitySquareSnake decorative className="text-xl text-ink" />
      <div className="flex flex-col items-center gap-1.5 text-center">
        <span className="font-display text-[17px] leading-[22px] font-medium tracking-[-0.02em] text-ink">
          BriefReady
        </span>
        <span className="text-[13px] leading-[20px] text-ink-3">
          {message}
        </span>
      </div>
    </div>
  );
}
