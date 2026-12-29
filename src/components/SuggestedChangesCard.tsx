import { useEffect, useState } from 'react';
import type { FollowupProposal, ReviewSource } from '../types/review.ts';
import { SuggestedChangeRow } from './SuggestedChangeRow.tsx';

interface SuggestedChangesCardProps {
  sourceLabel: string;
  sourceId: string;
  proposals: FollowupProposal[];
  droppedCount: number;
  partial?: boolean;
  partialReason?: string;
  sources?: ReviewSource[];
  onApprove: (proposal: FollowupProposal) => void;
  onSkip: (proposalId: string) => void;
  onApproveAll: () => void;
  onJumpToQuote: (sourceId: string, start: number, end: number) => void;
  onDismissCard?: () => void;
}

export function SuggestedChangesCard({
  sourceLabel,
  sourceId: _sourceId,
  proposals,
  droppedCount,
  partial = false,
  partialReason,
  sources,
  onApprove,
  onSkip,
  onApproveAll,
  onJumpToQuote,
  onDismissCard,
}: SuggestedChangesCardProps) {
  const [applyingAll, setApplyingAll] = useState(false);

  useEffect(() => {
    setApplyingAll(false);
  }, [proposals]);

  const count = proposals.length;

  const handleApproveAllClick = () => {
    if (applyingAll || count === 0) return;
    setApplyingAll(true);
    onApproveAll();
  };

  return (
    <section
      aria-label={`Suggested changes from ${sourceLabel}`}
      className="card-raised rounded-[20px] p-4 space-y-3.5 border border-line-strong"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h3 className="text-[15px] leading-[22px] font-medium text-ink">
            Suggested changes from {sourceLabel}
          </h3>
          <span className="text-[13px] leading-[18px] text-ink-3 tabular-nums">{count}</span>
        </div>

        {count > 1 && (
          <button
            type="button"
            disabled={applyingAll}
            onClick={handleApproveAllClick}
            className="min-h-[36px] px-3.5 rounded-full bg-primary-fill text-primary-text text-[13px] font-medium whitespace-nowrap cursor-pointer transition-opacity duration-150 hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {applyingAll ? 'Applying...' : 'Approve all'}
          </button>
        )}
      </div>

      {partial && partialReason && (
        <p className="text-[13px] leading-[19px] text-ink-2">{partialReason}</p>
      )}

      {count === 0 ? (
        <div className="space-y-3">
          <p className="text-[14px] leading-[21px] text-ink-2">
            This reply does not settle anything new. You can still keep it with the request.
          </p>
          {onDismissCard && (
            <button
              type="button"
              onClick={onDismissCard}
              className="min-h-[36px] px-3 rounded-full border border-line-strong text-[13px] font-medium text-ink hover:bg-surface-sunk cursor-pointer"
            >
              Dismiss
            </button>
          )}
        </div>
      ) : (
        <ul className="space-y-2.5">
          {proposals.map((proposal) => (
            <SuggestedChangeRow
              key={proposal.id}
              proposal={proposal}
              sourceLabel={sourceLabel}
              sources={sources}
              onApprove={onApprove}
              onSkip={onSkip}
              onJumpToQuote={onJumpToQuote}
            />
          ))}
        </ul>
      )}

      {droppedCount > 0 && (
        <p className="text-[13px] leading-[18px] text-ink-3">
          {droppedCount}{' '}
          {droppedCount === 1
            ? 'suggestion was dropped because its wording could not be located'
            : 'suggestions were dropped because their wording could not be located'}
        </p>
      )}
    </section>
  );
}

export default SuggestedChangesCard;
