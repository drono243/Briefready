import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipCardProps {
  anchorRect: DOMRect | null;
  heading: string;
  body: string;
  meta?: string;
}

export function TooltipCard({ anchorRect, heading, body, meta }: TooltipCardProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !anchorRect) return null;

  const width = Math.min(280, window.innerWidth - 24);
  const margin = 10;
  let left = anchorRect.left + anchorRect.width / 2 - width / 2;
  left = Math.max(12, Math.min(left, window.innerWidth - width - 12));

  const placeAbove = anchorRect.top > 120;
  const top = placeAbove ? anchorRect.top - margin : anchorRect.bottom + margin;

  return createPortal(
    <div
      role="tooltip"
      style={{
        position: 'fixed',
        top: `${top}px`,
        left: `${left}px`,
        width: `${width}px`,
        transform: placeAbove ? 'translateY(-100%)' : 'translateY(0)',
        zIndex: 60,
        pointerEvents: 'none',
      }}
      className="card-popover rounded-[14px] px-3.5 py-2.5 text-left animate-menu-enter"
    >
      {meta && (
        <p className="text-[13px] leading-[18px] text-ink-3 mb-0.5">{meta}</p>
      )}
      <p className="text-[14px] leading-[20px] font-medium text-ink">{heading}</p>
      {body && (
        <p className="text-[13px] leading-[18px] text-ink-2 mt-1">{body}</p>
      )}
    </div>,
    document.body
  );
}
