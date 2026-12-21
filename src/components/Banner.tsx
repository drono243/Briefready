import type { ReactNode } from 'react';
import {
  CircleCheck,
  Info,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react';

export type BannerVariant = 'info' | 'warning' | 'error' | 'success';

interface BannerStyle {
  Icon: LucideIcon;
  containerClass: string;
  iconClass: string;
  role: 'status' | 'alert';
}

const BANNER_STYLES: Record<BannerVariant, BannerStyle> = {
  info: {
    Icon: Info,
    containerClass: 'bg-info-bg border-info-border text-ink',
    iconClass: 'text-info',
    role: 'status',
  },
  warning: {
    Icon: TriangleAlert,
    containerClass: 'bg-unclear-bg border-unclear-border text-ink',
    iconClass: 'text-unclear',
    role: 'status',
  },
  error: {
    Icon: TriangleAlert,
    containerClass: 'bg-missing-bg border-missing-border text-ink',
    iconClass: 'text-missing',
    role: 'alert',
  },
  success: {
    Icon: CircleCheck,
    containerClass: 'bg-confirmed-bg border-confirmed-border text-ink',
    iconClass: 'text-confirmed',
    role: 'status',
  },
};

export interface BannerAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export interface BannerProps {
  variant: BannerVariant;
  title: string;
  message?: string;
  action?: BannerAction | ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  className?: string;
}

function isBannerAction(value: BannerAction | ReactNode): value is BannerAction {
  return (
    typeof value === 'object' &&
    value !== null &&
    'label' in value &&
    typeof (value as BannerAction).label === 'string' &&
    'onClick' in value &&
    typeof (value as BannerAction).onClick === 'function'
  );
}

export function Banner({
  variant,
  title,
  message,
  action,
  onDismiss,
  dismissLabel = 'Dismiss notice',
  className = '',
}: BannerProps) {
  const { Icon, containerClass, iconClass, role } = BANNER_STYLES[variant];

  return (
    <div
      role={role}
      className={`flex flex-wrap items-start gap-3 rounded-xl border p-4 sm:flex-nowrap sm:items-center ${containerClass} ${className}`}
    >
      <Icon
        size={18}
        strokeWidth={1.75}
        aria-hidden="true"
        className={`mt-0.5 shrink-0 sm:mt-0 ${iconClass}`}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-5 text-ink">{title}</p>
        {message && (
          <p className="mt-0.5 text-sm leading-5 text-ink-2">{message}</p>
        )}
      </div>
      {(action || onDismiss) && (
        <div className="flex shrink-0 items-center gap-2 self-center">
          {action &&
            (isBannerAction(action) ? (
              <button
                type="button"
                onClick={action.onClick}
                disabled={action.disabled}
                className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-sunk active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {action.label}
              </button>
            ) : (
              action
            ))}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={dismissLabel}
              className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-2 transition-colors duration-150 hover:bg-surface hover:text-ink active:scale-[0.98]"
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
