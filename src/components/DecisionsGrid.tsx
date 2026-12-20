import type { DecisionTopic } from '../types/review.ts';
import type { TopicDecision } from '../lib/topics.ts';
import { ProofMarkIcon } from './ProofMarks.tsx';

interface DecisionsGridProps {
  decisions: TopicDecision[];
  activeTopic: DecisionTopic | null;
  onSelectTopic: (topic: DecisionTopic) => void;
}

export function DecisionsGrid({
  decisions,
  activeTopic,
  onSelectTopic,
}: DecisionsGridProps) {
  return (
    <section aria-label="12 project decisions" className="w-full">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-[14px] leading-[20px] font-medium text-ink-2">
          12 project decisions
        </h2>
        {activeTopic && (
          <button
            type="button"
            onClick={() => onSelectTopic(activeTopic)}
            className="text-[13px] leading-[20px] text-ink underline underline-offset-4 cursor-pointer min-h-[44px] px-2 -mr-2 inline-flex items-center"
          >
            Clear filter
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {decisions.map((d) => {
          const isSelected = activeTopic === d.topic;
          const markStatus =
            d.state === 'settled'
              ? 'confirmed'
              : d.state === 'vague'
                ? 'unclear'
                : 'missing';

          return (
            <button
              key={d.topic}
              type="button"
              onClick={() => onSelectTopic(d.topic)}
              aria-pressed={isSelected}
              className={`rounded-[16px] p-4 text-left flex flex-col gap-2.5 min-h-[84px] cursor-pointer transition-colors duration-200 ${
                isSelected
                  ? 'card-raised border-ink'
                  : 'card-surface hover:bg-surface-raised'
              }`}
              style={isSelected ? { borderColor: 'var(--text)' } : undefined}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[14px] leading-[20px] font-medium text-ink">
                  {d.name}
                </span>
                {d.hasConflict ? (
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    className="text-ink mt-0.5 shrink-0"
                  >
                    <line x1="2" y1="6.5" x2="14" y2="6.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    <line x1="2" y1="10.5" x2="14" y2="10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                ) : (
                  <ProofMarkIcon
                    status={markStatus}
                    size={15}
                    className={d.state === 'missing' ? 'text-ink-3 mt-0.5' : 'text-ink mt-0.5'}
                  />
                )}
              </div>
              <span
                className={`text-[13px] leading-[18px] ${
                  d.hasConflict
                    ? 'font-medium text-ink'
                    : d.state === 'missing'
                      ? 'text-ink-3'
                      : 'text-ink-2'
                }`}
              >
                {d.stateLabel}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
