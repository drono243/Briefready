import {
  CircleCheck,
  CircleDashed,
  CircleQuestionMark,
  GitCompareArrows,
  type LucideIcon,
} from 'lucide-react';
import type { ItemStatus } from '../types/review.ts';

export type StatusKind = ItemStatus | 'conflict';

interface StatusMeta {
  label: string;
  Icon: LucideIcon;
  chipClass: string;
  textClass: string;
}

export const STATUS_META: Record<StatusKind, StatusMeta> = {
  confirmed: {
    label: 'Confirmed',
    Icon: CircleCheck,
    chipClass: 'bg-confirmed-bg text-confirmed border-confirmed-border',
    textClass: 'text-confirmed',
  },
  unclear: {
    label: 'Unclear',
    Icon: CircleQuestionMark,
    chipClass: 'bg-unclear-bg text-unclear border-unclear-border',
    textClass: 'text-unclear',
  },
  missing: {
    label: 'Missing',
    Icon: CircleDashed,
    chipClass: 'bg-missing-bg text-missing border-missing-border',
    textClass: 'text-missing',
  },
  conflict: {
    label: 'Conflict',
    Icon: GitCompareArrows,
    chipClass: 'bg-conflict-bg text-conflict border-conflict-border',
    textClass: 'text-conflict',
  },
};

export interface StatusIconProps {
  status: StatusKind;
  size?: number;
  className?: string;
}

export function StatusIcon({ status, size = 14, className = '' }: StatusIconProps) {
  const { Icon, textClass } = STATUS_META[status];
  return (
    <Icon
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${textClass} ${className}`}
    />
  );
}

export interface StatusChipProps {
  status: StatusKind;
  label?: string;
  count?: number;
  size?: 'sm' | 'md';
  className?: string;
}

export function StatusChip({
  status,
  label,
  count,
  size = 'sm',
  className = '',
}: StatusChipProps) {
  const { Icon, label: defaultLabel, chipClass } = STATUS_META[status];
  const displayLabel = label ?? defaultLabel;
  const iconSize = size === 'md' ? 15 : 14;
  const sizeClass =
    size === 'md'
      ? 'h-7 px-2.5 gap-1.5 text-[13px] leading-4'
      : 'h-6 px-2 gap-1.5 text-xs leading-4';

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-lg border font-medium ${chipClass} ${sizeClass} ${className}`}
    >
      <Icon size={iconSize} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
      <span>{displayLabel}</span>
      {typeof count === 'number' && (
        <span className="tabular-nums opacity-90">{count}</span>
      )}
    </span>
  );
}
