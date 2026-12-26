import {
  AlertTriangle,
  HelpCircle,
  MessageSquareQuote,
  Quote,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { EVIDENCE_LABELS, type EvidenceLabel } from '../types/review.ts';

interface EvidenceBadgeProps {
  label: EvidenceLabel;
  compact?: boolean;
}

const BADGE_STYLE: Record<EvidenceLabel, string> = {
  direct_quote: 'text-confirmed bg-confirmed-bg border-confirmed-border',
  paraphrase: 'text-info bg-info-bg border-info-border',
  assumption: 'text-missing bg-missing-bg border-missing-border border-dashed',
  uncertain: 'text-unclear bg-unclear-bg border-unclear-border',
  unsupported: 'text-conflict bg-conflict-bg border-conflict-border',
  unverified: 'text-ink-2 bg-surface-sunk border-line-strong',
};

function EvidenceIcon({ label }: { label: EvidenceLabel }) {
  const props = { size: 12, className: 'shrink-0', 'aria-hidden': true as const };
  switch (label) {
    case 'direct_quote':
      return <Quote {...props} />;
    case 'paraphrase':
      return <MessageSquareQuote {...props} />;
    case 'assumption':
      return <Sparkles {...props} />;
    case 'uncertain':
      return <AlertTriangle {...props} />;
    case 'unsupported':
      return <ShieldAlert {...props} />;
    case 'unverified':
    default:
      return <HelpCircle {...props} />;
  }
}

export function EvidenceBadge({ label, compact = false }: EvidenceBadgeProps) {
  return (
    <span
      data-evidence-label={label}
      className={`inline-flex items-center gap-1 rounded-full border font-medium whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[11px] leading-[14px]' : 'px-2.5 py-0.5 text-[12px] leading-[16px]'
      } ${BADGE_STYLE[label]}`}
    >
      <EvidenceIcon label={label} />
      <span>{EVIDENCE_LABELS[label]}</span>
    </span>
  );
}
