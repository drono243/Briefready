import { memo } from 'react';
import type { DecisionTopic } from '../types/review.ts';
import type { TopicDecision } from '../lib/topics.ts';
import { ProofMarkIcon } from './ProofMarks.tsx';
import { StatusIcon } from './StatusChip.tsx';

interface DecisionsGridProps {
  decisions: TopicDecision[];
  activeTopic: DecisionTopic | null;
  onSelectTopic: (topic: DecisionTopic) => void;
}

export const DecisionsGrid = memo(function DecisionsGrid({
  decisions,
  activeTopic,
  onSelectTopic,
}: DecisionsGridProps) {
  const settledCount = decisions.filter((d) => d.state === 'settled').length;
  const openCount = decisions.length - settledCount;

  return (
    <section aria-label="12 project decisions" className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="text-[15px] leading-[22px] font-medium text-ink">
            12 project decisions
          </h2>
          <span className="text-[13px] leading-[20px] text-ink-3 tabular-nums">
            {settledCount} confirmed &middot; {openCount} open
          </span>
        </div>
        {activeTopic && (
          <button
            type="button"
            onClick={() => onSelectTopic(activeTopic)}
            className="text-[13px] leading-[20px] font-medium text-ink underline underline-offset-4 cursor-pointer min-h-[44px] px-2 -mr-2 inline-flex items-center hover:opacity-80 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Clear filter
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
        {decisions.map((d) => {
          const isSelected = activeTopic === d.topic;
          const markStatus =
            d.state === 'settled'
              ? 'confirmed'
              : d.state === 'vague'
                ? 'unclear'
                : 'missing';

          const surfaceClass = isSelected
            ? 'card-raised border-ink ring-1 ring-ink'
            : d.hasConflict
              ? 'card-raised border-conflict-border hover:border-ink'
              : d.state === 'missing'
                ? 'border border-dashed border-line-strong bg-surface hover:bg-surface-raised'
                : 'card-surface hover:bg-surface-raised';

          const stateTextClass = d.hasConflict
            ? 'font-medium text-conflict'
            : d.state === 'settled'
              ? 'font-medium text-confirmed'
              : d.state === 'vague'
                ? 'font-medium text-unclear'
                : 'text-ink-3';

          return (
            <button
              key={d.topic}
              type="button"
              onClick={() => onSelectTopic(d.topic)}
              aria-pressed={isSelected}
              className={`rounded-[16px] p-3.5 sm:p-4 text-left flex flex-col justify-between gap-2.5 min-h-[86px] cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${surfaceClass}`}
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <span className="text-[14px] leading-[20px] font-medium text-ink">
                  {d.name}
                </span>
                {d.hasConflict ? (
                  <StatusIcon status="conflict" size={15} className="mt-0.5" />
                ) : (
                  <ProofMarkIcon
                    status={markStatus}
                    size={15}
                    className="mt-0.5"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 w-full">
                <span className={`text-[13px] leading-[18px] ${stateTextClass}`}>
                  {d.stateLabel}
                </span>
                {d.isBlocker && d.state !== 'settled' && (
                  <span className="text-[11px] leading-[16px] text-ink-3">
                    Blocks quote
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
});

