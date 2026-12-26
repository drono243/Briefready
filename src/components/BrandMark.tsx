import { useId } from 'react';

interface BrandMarkProps {
  size?: number;
  variant?: 'default' | 'on-shader';
  className?: string;
}

/**
 * Geometric BriefReady logo mark matching the site favicon.
 * Uses an SVG luminance mask so the upward chevron is a crisp cutout on any surface.
 */
export function BrandMark({
  size = 22,
  variant = 'default',
  className = '',
}: BrandMarkProps) {
  const maskId = useId();
  const fillClass = variant === 'on-shader' ? 'fill-on-shader' : 'fill-ink';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={`shrink-0 block ${className}`}
    >
      <defs>
        <mask id={maskId}>
          <rect width="32" height="32" fill="white" />
          <path
            d="M10 20L16 11L22 20"
            fill="none"
            stroke="black"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </mask>
      </defs>
      <circle cx="16" cy="16" r="15" className={fillClass} mask={`url(#${maskId})`} />
    </svg>
  );
}
