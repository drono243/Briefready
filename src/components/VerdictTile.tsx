import { memo } from 'react';
import type { VerdictSummary } from '../lib/topics.ts';
import { AlertCircleIcon, CheckSmallIcon, CopyIcon } from './ProofMarks.tsx';
import { StatusIcon } from './StatusChip.tsx';

interface VerdictTileProps {
  verdict: VerdictSummary;
  activeFilterMode: 'none' | 'blockers' | 'vague' | 'topic';
  partial: boolean;
  partialReason?: string;
  isRerunning?: boolean;
  questionCount?: number;
  selectedQuestionCount?: number;
  questionsCopied?: boolean;
  latestReplyLabel?: string | null;
  onCopyQuestions?: () => void;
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
  selectedQuestionCount = 0,
  questionsCopied = false,
  latestReplyLabel = null,
  onCopyQuestions,
  onOpenAsk,
  onPrimaryAction,
  onRunAgain,
}: VerdictTileProps) {
  const isFilterActive = activeFilterMode === verdict.ctaMode;
  const copyCount = selectedQuestionCount > 0 ? selectedQuestionCount : questionCount;
  const copyLabel =
    questionsCopied
      ? 'Copied questions'
      : copyCount === 1
        ? 'Copy 1 question'
        : `Copy ${copyCount} questions`;
  const reviewLabel =
    questionCount === 1 ? 'Pick & edit (1)' : `Pick & edit (${questionCount})`;

  const statusTone =
    verdict.blockerCount === 0 && verdict.conflictCount === 0
      ? 'confirmed'
      : verdict.blockerCount <= 2
        ? 'unclear'
        : 'missing';

  const fallbackReason =
    partialReason?.trim() ||
    'The AI review could not respond, so this summary uses basic wording checks only.';

  const hasCopyAction = questionCount > 0 && Boolean(onCopyQuestions);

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
                  <span>Basic checks only</span>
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
          <p className="mt-1.5 text-[14px] leading-[21px] text-ink">
            <span className="font-medium">Next step:</span> {verdict.nextStep}
          </p>

          <dl className="mt-5 pt-4 border-t border-line flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[13px] leading-[18px]">
            <div className="inline-flex items-center gap-2">
              <StatusIcon status="confirmed" size={14} />
              <dt className="text-ink-2">Confirmed</dt>
              <dd className="tabular-nums font-medium text-ink">
                {verdict.settledCount} of 12
              </dd>
            </div>
            <div className="inline-flex items-center gap-2">
              <StatusIcon status="unclear" size={14} />
              <dt className="text-ink-2">Unclear</dt>
              <dd className="tabular-nums font-medium text-ink">
                {verdict.vagueCount}
              </dd>
            </div>
            <div className="inline-flex items-center gap-2">
              <StatusIcon status="missing" size={14} />
              <dt className="text-ink-2">Missing</dt>
              <dd className="tabular-nums font-medium text-ink">
                {verdict.missingCount}
              </dd>
            </div>
            {verdict.conflictCount > 0 && (
              <div className="inline-flex items-center gap-2">
                <StatusIcon status="conflict" size={14} />
                <dt className="text-ink-2">Conflicts</dt>
                <dd className="tabular-nums font-medium text-conflict">
                  {verdict.conflictCount}
                </dd>
              </div>
            )}
          </dl>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
          {hasCopyAction && (
            <button
              type="button"
              onClick={onCopyQuestions}
              className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-opacity duration-200 hover:opacity-90 max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {questionsCopied ? <CheckSmallIcon size={15} /> : <CopyIcon size={15} />}
              <span>{copyLabel}</span>
            </button>
          )}
          {questionCount > 0 && onOpenAsk && (
            <button
              type="button"
              onClick={onOpenAsk}
              className="min-h-[44px] px-5 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium cursor-pointer transition-colors duration-200 hover:bg-surface-raised max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {reviewLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onPrimaryAction}
            aria-pressed={isFilterActive}
            className={`min-h-[44px] px-5 rounded-full text-[14px] font-medium cursor-pointer transition-colors duration-200 max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
              hasCopyAction
                ? isFilterActive
                  ? 'border border-ink bg-surface-sunk text-ink'
                  : 'border border-line bg-transparent text-ink-2 hover:text-ink hover:border-line-strong hover:bg-surface-raised'
                : 'bg-primary-fill text-primary-text hover:opacity-90'
            }`}
          >
            {isFilterActive ? 'Showing filtered notes' : verdict.ctaLabel}
          </button>
        </div>
      </div>

      {questionsCopied && (
        <span role="status" aria-live="polite" className="sr-only">
          Client questions copied to clipboard
        </span>
      )}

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
                AI review did not run &mdash; showing basic text checks
              </p>
              <p className="text-[13px] leading-[19px] text-ink-2">
                {fallbackReason} Subtle wording, implied scope, or rephrased requirements may be missed until you retry.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRunAgain}
            disabled={isRerunning}
            className="min-h-[44px] px-5 rounded-full border border-line-strong bg-surface-raised text-ink text-[14px] font-medium whitespace-nowrap self-start sm:self-center cursor-pointer transition-colors duration-200 hover:bg-surface disabled:opacity-50 max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {isRerunning ? 'Retrying AI review...' : 'Retry AI review'}
          </button>
        </div>
      )}
    </section>
  );
});

