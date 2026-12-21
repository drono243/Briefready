import type { SVGProps } from 'react';
import {
  Check,
  CircleCheck,
  CircleDashed,
  CircleQuestionMark,
  Copy,
  Download,
  Ellipsis,
  FileText,
  History,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import type { ItemStatus } from '../types/review.ts';

interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

const STATUS_COLOR_CLASS: Record<ItemStatus, string> = {
  confirmed: 'text-confirmed',
  unclear: 'text-unclear',
  missing: 'text-missing',
};

function stripLegacyInkClass(className: string): string {
  return className
    .split(/\s+/)
    .filter((cls) => cls && cls !== 'text-ink' && cls !== 'text-ink-2' && cls !== 'text-ink-3')
    .join(' ');
}

export function ProofMarkIcon({
  status,
  size = 16,
  className = '',
}: {
  status: ItemStatus;
  size?: number;
  className?: string;
}) {
  const cleaned = stripLegacyInkClass(className);
  const iconClass = `shrink-0 ${STATUS_COLOR_CLASS[status]} ${cleaned}`.trim();

  if (status === 'confirmed') {
    return <CircleCheck size={size} strokeWidth={1.75} aria-hidden="true" className={iconClass} />;
  }

  if (status === 'unclear') {
    return (
      <CircleQuestionMark size={size} strokeWidth={1.75} aria-hidden="true" className={iconClass} />
    );
  }

  return <CircleDashed size={size} strokeWidth={1.75} aria-hidden="true" className={iconClass} />;
}

export function SunIcon({ size = 18, className = '', ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    >
      <circle cx="10" cy="10" r="3.5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M10 2.5V4.2M10 15.8V17.5M2.5 10H4.2M15.8 10H17.5M4.7 4.7L5.9 5.9M14.1 14.1L15.3 15.3M15.3 4.7L14.1 5.9M5.9 14.1L4.7 15.3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MoonIcon({ size = 18, className = '', ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    >
      <path
        d="M15.8 12.6A6.5 6.5 0 0 1 7.4 4.2a6.5 6.5 0 1 0 8.4 8.4Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MoreIcon({ size = 18, className = '', ...props }: IconProps) {
  return (
    <Ellipsis
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function CheckSmallIcon({ size = 16, className = '', ...props }: IconProps) {
  return (
    <Check
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function EditIcon({ size = 16, className = '', ...props }: IconProps) {
  return (
    <Pencil
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function TrashIcon({ size = 16, className = '', ...props }: IconProps) {
  return (
    <Trash2
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function CloseIcon({ size = 18, className = '', ...props }: IconProps) {
  return (
    <X
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function PlusIcon({ size = 16, className = '', ...props }: IconProps) {
  return (
    <Plus
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function CopyIcon({ size = 16, className = '', ...props }: IconProps) {
  return (
    <Copy
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function DownloadIcon({ size = 16, className = '', ...props }: IconProps) {
  return (
    <Download
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function UploadIcon({ size = 16, className = '', ...props }: IconProps) {
  return (
    <Upload
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function FileIcon({ size = 18, className = '', ...props }: IconProps) {
  return (
    <FileText
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function AlertCircleIcon({ size = 18, className = '', ...props }: IconProps) {
  return (
    <TriangleAlert
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}

export function HistoryIcon({ size = 16, className = '', ...props }: IconProps) {
  return (
    <History
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    />
  );
}
