import { memo } from 'react';
import type { VerdictSummary } from '../lib/topics.ts';

interface VerdictTileProps {
  verdict: VerdictSummary;
  activeFilterMode: 'none' | 'blockers' | 'vague' | 'topic';
  partial: boolean;
  isRerunning?: boolean;
  questionCount?: number;
  latestReplyLabel?: string | null;
  onOpenAsk?: () => void;
  onPrimaryAction: () => void;
  onRunAgain: () => void;
}

export const VerdictTile = memo(function VerdictTile({
  verdict,
  activeFilterMode,
  partial,
  isRerunning = false,
  questionCount = 0,
  latestReplyLabel = null,
  onOpenAsk,
  onPrimaryAction,
  onRunAgain,
}: VerdictTileProps) {
  const isFilterActive = activeFilterMode === verdict.ctaMode;
  const questionLabel =
    questionCount === 1 ? 'Review 1 question' : `Review ${questionCount} questions`;

  return (
    <section
      aria-label="Quote readiness verdict"
      className="card-surface rounded-[24px] p-6 sm:p-8"
    >
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
        <div className="min-w-0 max-w-[700px]">
          <h1
            tabIndex={-1}
            id="workspace-verdict-heading"
            className="type-display text-[32px] leading-[36px] sm:text-[42px] sm:leading-[46px] text-ink outline-none"
          >
            {verdict.headline}
          </h1>
          <p className="mt-2.5 text-[16px] leading-[24px] text-ink-2">
            {verdict.support}
          </p>
          <p className="mt-3 text-[13px] leading-[20px] text-ink-3">
            {verdict.statsLine}
            {latestReplyLabel ? ` \u00B7 Updated with ${latestReplyLabel}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {questionCount > 0 && onOpenAsk && (
            <button
              type="button"
              onClick={onOpenAsk}
              className="min-h-[44px] px-5 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-200 hover:bg-surface-raised"
            >
              {questionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onPrimaryAction}
            aria-pressed={isFilterActive}
            className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap cursor-pointer transition-opacity duration-200 hover:opacity-90"
          >
            {isFilterActive ? 'Showing filtered notes' : verdict.ctaLabel}
          </button>
        </div>
      </div>

      {partial && (
        <div
          role="status"
          className="mt-5 pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-[13px] leading-[20px] text-ink-2">
            Used backup rules because the review service did not reply. Missing points and vague words are still flagged.
          </p>
          <button
            type="button"
            onClick={onRunAgain}
            disabled={isRerunning}
            className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-200 hover:bg-surface-sunk disabled:opacity-50"
          >
            {isRerunning ? 'Running...' : 'Run again'}
          </button>
        </div>
      )}
    </section>
  );
});
