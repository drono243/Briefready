import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ItemStatus } from '../types/review.ts';
import { CheckSmallIcon, EditIcon, HistoryIcon, ProofMarkIcon, TrashIcon } from './ProofMarks.tsx';

interface NoteMenuPortalProps {
  open: boolean;
  anchorEl: HTMLButtonElement | null;
  currentStatus: ItemStatus;
  onClose: () => void;
  onSetStatus: (status: 'confirmed' | 'unclear') => void;
  onEditLabel: () => void;
  onSeeHistory?: () => void;
  onRemove: () => void;
}

interface MenuItemDef {
  id: string;
  label: string;
  action: () => void;
  checked?: boolean;
  kind: 'confirmed' | 'unclear' | 'edit' | 'history' | 'remove';
}

export function NoteMenuPortal({
  open,
  anchorEl,
  currentStatus,
  onClose,
  onSetStatus,
  onEditLabel,
  onSeeHistory,
  onRemove,
}: NoteMenuPortalProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const actions: MenuItemDef[] = [
    {
      id: 'mark-confirmed',
      label: 'Mark as Confirmed',
      kind: 'confirmed',
      checked: currentStatus === 'confirmed',
      action: () => {
        onSetStatus('confirmed');
        onClose();
      },
    },
    {
      id: 'mark-unclear',
      label: 'Mark as Unclear',
      kind: 'unclear',
      checked: currentStatus === 'unclear',
      action: () => {
        onSetStatus('unclear');
        onClose();
      },
    },
    {
      id: 'edit-label',
      label: 'Edit label',
      kind: 'edit',
      action: () => {
        onClose();
        onEditLabel();
      },
    },
    ...(onSeeHistory
      ? [
          {
            id: 'see-history',
            label: 'See history',
            kind: 'history' as const,
            action: () => {
              onClose();
              onSeeHistory();
            },
          },
        ]
      : []),
    {
      id: 'remove',
      label: 'Remove',
      kind: 'remove',
      action: () => {
        onClose();
        onRemove();
      },
    },
  ];

  const actionCount = actions.length;

  useLayoutEffect(() => {
    if (!open || !anchorEl) {
      setCoords(null);
      return;
    }

    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const menuWidth = 240;
      const estimatedHeight = actionCount * 42 + 28;
      const margin = 8;

      let left = rect.right - menuWidth;
      if (left < margin) left = margin;
      if (left + menuWidth > window.innerWidth - margin) {
        left = window.innerWidth - menuWidth - margin;
      }

      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow >= estimatedHeight + margin || rect.top < estimatedHeight + margin
          ? rect.bottom + 6
          : rect.top - estimatedHeight - 6;

      setCoords({
        top: Math.max(margin, Math.min(top, window.innerHeight - estimatedHeight - margin)),
        left,
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, anchorEl, actionCount]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const frame = requestAnimationFrame(() => {
      itemRefs.current[0]?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        anchorEl?.focus();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => {
          const next = (prev + 1) % actionCount;
          itemRefs.current[next]?.focus();
          return next;
        });
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) => {
          const next = (prev - 1 + actionCount) % actionCount;
          itemRefs.current[next]?.focus();
          return next;
        });
      } else if (event.key === 'Home') {
        event.preventDefault();
        setActiveIndex(0);
        itemRefs.current[0]?.focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        const last = actionCount - 1;
        setActiveIndex(last);
        itemRefs.current[last]?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, anchorEl, onClose, actionCount]);

  if (!open || !coords) return null;

  const renderRow = (item: MenuItemDef, idx: number) => {
    const isActive = activeIndex === idx;
    return (
      <button
        key={item.id}
        ref={(el) => {
          itemRefs.current[idx] = el;
        }}
        type="button"
        role="menuitem"
        onMouseEnter={() => setActiveIndex(idx)}
        onClick={item.action}
        className={`w-full h-10 px-3 rounded-[10px] flex items-center justify-between gap-2.5 text-[14px] leading-[20px] text-left cursor-pointer transition-colors duration-150 ${
          isActive ? 'bg-surface-sunk text-ink' : 'text-ink hover:bg-surface-sunk'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          {item.kind === 'confirmed' && (
            <ProofMarkIcon status="confirmed" size={15} className="text-ink-2" />
          )}
          {item.kind === 'unclear' && (
            <ProofMarkIcon status="unclear" size={15} className="text-ink-2" />
          )}
          {item.kind === 'edit' && <EditIcon size={15} className="text-ink-2" />}
          {item.kind === 'history' && <HistoryIcon size={15} className="text-ink-2" />}
          {item.kind === 'remove' && <TrashIcon size={15} className="text-ink-2" />}
          <span className="truncate">{item.label}</span>
        </span>
        {item.checked && <CheckSmallIcon size={15} className="text-ink shrink-0" />}
      </button>
    );
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="Note actions"
      style={{
        position: 'fixed',
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        width: '240px',
        zIndex: 70,
      }}
      className="card-popover rounded-[16px] p-1.5 animate-menu-enter"
    >
      <div className="flex flex-col gap-0.5">
        {renderRow(actions[0], 0)}
        {renderRow(actions[1], 1)}
      </div>
      <div className="my-1.5 h-px bg-line mx-2" role="separator" />
      <div className="flex flex-col gap-0.5">
        {actions.slice(2).map((item, offset) => renderRow(item, offset + 2))}
      </div>
    </div>,
    document.body
  );
}

