import { memo } from 'react';
import type { VerdictSummary } from '../lib/topics.ts';
import { AlertCircleIcon } from './ProofMarks.tsx';
import { StatusIcon } from './StatusChip.tsx';

interface VerdictTileProps {
  verdict: VerdictSummary;
  activeFilterMode: 'none' | 'blockers' | 'vague' | 'topic';
  partial: boolean;
  partialReason?: string;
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
  partialReason,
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

  const statusTone =
    verdict.blockerCount === 0 && verdict.conflictCount === 0
      ? 'confirmed'
      : verdict.blockerCount <= 2
        ? 'unclear'
        : 'missing';

  const fallbackReason =
    partialReason?.trim() ||
    'The AI review service did not reply, so this review relies on built-in wording rules only.';

  return (
    <section
      aria-label="Quote readiness verdict"
      className={`card-surface rounded-[24px] p-6 sm:p-8 ${
        partial ? 'border-unclear-border' : ''
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
        <div className="min-w-0 max-w-[760px]">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mb-2.5 text-[13px] leading-[18px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink-2">
              <StatusIcon status={statusTone} size={15} />
              <span>Quote readiness</span>
            </span>
            {partial && (
              <>
                <span aria-hidden="true" className="text-ink-3">
                  &middot;
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-unclear">
                  <AlertCircleIcon size={14} className="text-unclear" />
                  <span>Backup rules only</span>
                </span>
              </>
            )}
            {latestReplyLabel && (
              <>
                <span aria-hidden="true" className="text-ink-3">
                  &middot;
                </span>
                <span className="text-ink-3">Updated with {latestReplyLabel}</span>
              </>
            )}
          </div>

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

          <dl className="mt-5 pt-4 border-t border-line flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[13px] leading-[18px]">
            <div className="inline-flex items-center gap-2">
              <StatusIcon status="confirmed" size={14} />
              <dt className="text-ink-2">Settled</dt>
              <dd className="font-mono tabular-nums font-medium text-ink">
                {verdict.settledCount} of 12
              </dd>
            </div>
            <div className="inline-flex items-center gap-2">
              <StatusIcon status="unclear" size={14} />
              <dt className="text-ink-2">Vague</dt>
              <dd className="font-mono tabular-nums font-medium text-ink">
                {verdict.vagueCount}
              </dd>
            </div>
            <div className="inline-flex items-center gap-2">
              <StatusIcon status="missing" size={14} />
              <dt className="text-ink-2">Not mentioned</dt>
              <dd className="font-mono tabular-nums font-medium text-ink">
                {verdict.missingCount}
              </dd>
            </div>
            {verdict.conflictCount > 0 && (
              <div className="inline-flex items-center gap-2">
                <StatusIcon status="conflict" size={14} />
                <dt className="text-ink-2">Conflicts</dt>
                <dd className="font-mono tabular-nums font-medium text-conflict">
                  {verdict.conflictCount}
                </dd>
              </div>
            )}
          </dl>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
          {questionCount > 0 && onOpenAsk && (
            <button
              type="button"
              onClick={onOpenAsk}
              className="min-h-[44px] px-5 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium cursor-pointer transition-colors duration-200 hover:bg-surface-raised max-w-full"
            >
              {questionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onPrimaryAction}
            aria-pressed={isFilterActive}
            className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium cursor-pointer transition-opacity duration-200 hover:opacity-90 max-w-full"
          >
            {isFilterActive ? 'Showing filtered notes' : verdict.ctaLabel}
          </button>
        </div>
      </div>

      {partial && (
        <div
          role="status"
          aria-live="polite"
          className="mt-5 rounded-[16px] border border-unclear-border bg-unclear-bg px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircleIcon size={18} className="text-unclear mt-0.5 shrink-0" />
            <div className="space-y-0.5 min-w-0">
              <p className="text-[14px] leading-[20px] font-medium text-ink">
                AI review did not run &mdash; showing deterministic backup rules
              </p>
              <p className="text-[13px] leading-[19px] text-ink-2">
                {fallbackReason} Subtle phrasing, implied scope, or paraphrased requirements were not AI-analyzed.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRunAgain}
            disabled={isRerunning}
            className="min-h-[44px] px-5 rounded-full border border-line-strong bg-surface-raised text-ink text-[14px] font-medium whitespace-nowrap self-start sm:self-center cursor-pointer transition-colors duration-200 hover:bg-surface disabled:opacity-50 max-w-full"
          >
            {isRerunning ? 'Retrying AI review...' : 'Retry AI review'}
          </button>
        </div>
      )}
    </section>
  );
});

