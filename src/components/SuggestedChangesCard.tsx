import { useEffect, useState } from 'react';
import type { FollowupProposal } from '../types/review.ts';
import { getSourceLabel, getStatusLabel } from '../lib/followup.ts';
import { DISPLAY_TOPIC_NAMES } from '../lib/topics.ts';
import type { ReviewSource } from '../types/review.ts';
import { ProofMarkIcon } from './ProofMarks.tsx';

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

export function SuggestedChangeRow({
  proposal,
  sourceLabel,
  sources,
  onApprove,
  onSkip,
  onJumpToQuote,
  isStatic = false,
}: {
  proposal: FollowupProposal;
  sourceLabel: string;
  sources?: ReviewSource[];
  onApprove?: (proposal: FollowupProposal) => void;
  onSkip?: (proposalId: string) => void;
  onJumpToQuote?: (sourceId: string, start: number, end: number) => void;
  isStatic?: boolean;
}) {
  const isUpdate = proposal.kind === 'update';
  const update = isUpdate ? proposal : null;
  const isContradiction = Boolean(update?.isContradiction);

  const fromStatus = update ? update.fromStatus : null;
  const toStatus = proposal.kind === 'update' ? proposal.toStatus : proposal.status;
  const topicName = DISPLAY_TOPIC_NAMES[proposal.topic] ?? proposal.topic;
  const jumpLabel = `Show in ${sourceLabel.toLowerCase()}`;

  return (
    <li className="rounded-[18px] border border-line bg-surface-raised p-4 space-y-3 animate-row-enter">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {!isUpdate && (
              <span className="px-2 py-0.5 rounded-full border border-line-strong bg-surface-sunk text-[12px] leading-[16px] font-medium text-ink">
                New
              </span>
            )}
            <p className="text-[15px] leading-[21px] font-medium text-ink min-w-0">
              {proposal.label}
            </p>
          </div>
          <p className="text-[13px] leading-[18px] text-ink-3">{topicName}</p>
        </div>

        {/* Status change written out with both mark icons */}
        <div className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] text-ink-2 shrink-0">
          {fromStatus ? (
            <>
              <ProofMarkIcon status={fromStatus} size={14} className="text-ink-3" />
              <span>{getStatusLabel(fromStatus)}</span>
              <span aria-hidden="true" className="text-ink-3">to</span>
              <ProofMarkIcon status={toStatus} size={14} className="text-ink" />
              <span className="font-medium text-ink">{getStatusLabel(toStatus)}</span>
            </>
          ) : (
            <>
              <ProofMarkIcon status={toStatus} size={14} className="text-ink" />
              <span className="font-medium text-ink">{getStatusLabel(toStatus)}</span>
            </>
          )}
        </div>
      </div>

      {/* Quotes: contradictions show old and new together */}
      {isContradiction && update ? (
        <div className="space-y-2">
          <div className="pl-3 border-l-2 border-line text-[13px] leading-[20px] text-ink-2 space-y-0.5">
            <span className="block text-[12px] text-ink-3">
              Old ({getSourceLabel(update.oldSourceId, sources)})
            </span>
            <p>&ldquo;{update.oldQuote || 'Previously confirmed'}&rdquo;</p>
          </div>
          <div className="pl-3 border-l-2 border-ink text-[14px] leading-[21px] text-ink space-y-0.5">
            <span className="block text-[12px] text-ink-3">New ({sourceLabel})</span>
            <p>&ldquo;{proposal.quote}&rdquo;</p>
          </div>
        </div>
      ) : (
        <blockquote className="pl-3 border-l-2 border-line-strong text-[14px] leading-[21px] text-ink-2">
          &ldquo;{proposal.quote}&rdquo;
        </blockquote>
      )}

      <p className="text-[13px] leading-[19px] text-ink-2">{proposal.reason}</p>

      {!isStatic && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => onJumpToQuote?.(proposal.sourceId, proposal.start, proposal.end)}
            className="text-[13px] leading-[18px] text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
          >
            {jumpLabel}
          </button>

          <div className="flex items-center gap-2">
            {isContradiction ? (
              <>
                <button
                  type="button"
                  onClick={() => onSkip?.(proposal.id)}
                  className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap hover:bg-surface-sunk transition-colors duration-150 cursor-pointer"
                >
                  Keep old
                </button>
                <button
                  type="button"
                  onClick={() => onApprove?.(proposal)}
                  className="min-h-[44px] px-4 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap hover:opacity-90 transition-opacity duration-150 cursor-pointer"
                >
                  Use new
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSkip?.(proposal.id)}
                  className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap hover:bg-surface-sunk transition-colors duration-150 cursor-pointer"
                >
                  Skip
                </button>
                <button
                  type="button"
                  onClick={() => onApprove?.(proposal)}
                  className="min-h-[44px] px-4 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap hover:opacity-90 transition-opacity duration-150 cursor-pointer"
                >
                  Approve
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </li>
  );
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
