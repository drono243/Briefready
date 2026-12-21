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
  const [confirmApproveAll, setConfirmApproveAll] = useState(false);

  useEffect(() => {
    setConfirmApproveAll(false);
  }, [proposals.length]);

  const count = proposals.length;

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
          <span className="text-[13px] leading-[18px] text-ink-3">{count}</span>
        </div>

        {count > 1 && (
          confirmApproveAll ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmApproveAll(false);
                  onApproveAll();
                }}
                className="min-h-[36px] px-3 rounded-full bg-primary-fill text-primary-text text-[13px] font-medium whitespace-nowrap cursor-pointer"
              >
                Approve all {count} changes?
              </button>
              <button
                type="button"
                onClick={() => setConfirmApproveAll(false)}
                className="min-h-[36px] px-2 text-[13px] text-ink-2 hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmApproveAll(true)}
              className="min-h-[36px] px-1 text-[13px] font-medium text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
            >
              Approve all
            </button>
          )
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
