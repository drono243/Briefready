import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

interface PopoverCoords {
  top: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function useAnimatedPresence(open: boolean, exitDurationMs = 110): {
  mounted: boolean;
  closing: boolean;
} {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    if (prefersReducedMotion()) {
      setClosing(false);
      setMounted(false);
      return;
    }
    setClosing(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, exitDurationMs);
    return () => window.clearTimeout(timer);
  }, [open, mounted, exitDurationMs]);

  return { mounted, closing };
}

function usePopoverPosition(
  active: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  menuRef: RefObject<HTMLElement | null>,
  options: {
    align: 'left' | 'right';
    minWidth?: number;
    maxWidth?: number;
    matchTriggerWidth?: boolean;
    gap?: number;
    margin?: number;
    itemCount: number;
  }
): PopoverCoords | null {
  const {
    align,
    minWidth = 180,
    maxWidth = 340,
    matchTriggerWidth = false,
    gap = 6,
    margin = 10,
    itemCount,
  } = options;
  const [coords, setCoords] = useState<PopoverCoords | null>(null);

  useLayoutEffect(() => {
    if (!active || !anchorRef.current) {
      setCoords(null);
      return;
    }

    let rafId: number | null = null;

    const compute = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const availableW = Math.max(160, viewportW - margin * 2);

      const resolvedMinW = Math.min(
        availableW,
        matchTriggerWidth ? Math.max(minWidth, Math.round(rect.width)) : minWidth
      );
      const resolvedMaxW = Math.min(availableW, Math.max(resolvedMinW, maxWidth));

      const measuredW = menuRef.current?.offsetWidth ?? resolvedMinW;
      const menuW = Math.min(resolvedMaxW, Math.max(resolvedMinW, measuredW));

      const fallbackH = Math.min(320, itemCount * 42 + 16);
      const measuredH = menuRef.current?.offsetHeight || fallbackH;

      const spaceBelow = viewportH - rect.bottom - margin - gap;
      const spaceAbove = rect.top - margin - gap;
      const shouldFlip = spaceBelow < Math.min(measuredH, 220) && spaceAbove > spaceBelow;
      const placement: 'bottom' | 'top' = shouldFlip ? 'top' : 'bottom';
      const availableH = Math.max(120, Math.min(340, placement === 'bottom' ? spaceBelow : spaceAbove));
      const clampedH = Math.min(measuredH, availableH);

      let left = align === 'right' ? rect.right - menuW : rect.left;
      if (left + menuW > viewportW - margin) {
        left = viewportW - margin - menuW;
      }
      if (left < margin) left = margin;

      const rawTop =
        placement === 'bottom'
          ? rect.bottom + gap
          : rect.top - gap - clampedH;
      const top = Math.max(margin, Math.min(rawTop, viewportH - margin - clampedH));

      setCoords((prev) => {
        if (
          prev &&
          prev.top === top &&
          prev.left === left &&
          prev.minWidth === resolvedMinW &&
          prev.maxWidth === resolvedMaxW &&
          prev.maxHeight === availableH &&
          prev.placement === placement
        ) {
          return prev;
        }
        return {
          top,
          left,
          minWidth: resolvedMinW,
          maxWidth: resolvedMaxW,
          maxHeight: availableH,
          placement,
        };
      });
    };

    compute();
    const remeasureRaf = window.requestAnimationFrame(compute);

    const scheduleCompute = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        compute();
      });
    };

    window.addEventListener('resize', scheduleCompute);
    window.addEventListener('scroll', scheduleCompute, true);
    return () => {
      window.cancelAnimationFrame(remeasureRaf);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleCompute);
      window.removeEventListener('scroll', scheduleCompute, true);
    };
  }, [active, anchorRef, menuRef, align, minWidth, maxWidth, matchTriggerWidth, gap, margin, itemCount]);

  return coords;
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  badge?: string;
  icon?: ReactNode;
}

interface SelectDropdownProps<T extends string> {
  id?: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  leadingIcon?: ReactNode;
  renderValue?: (option: SelectOption<T>) => ReactNode;
  size?: 'xs' | 'sm' | 'md';
  align?: 'left' | 'right';
  minMenuWidth?: number;
  maxMenuWidth?: number;
  matchTriggerWidth?: boolean;
  fullWidthOnMobile?: boolean;
  triggerClassName?: string;
  menuLabel?: string;
}

const TRIGGER_SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'h-[30px] pl-2.5 pr-2 gap-1.5 text-[12px] leading-[16px]',
  sm: 'h-[36px] pl-3 pr-2.5 gap-2 text-[13px] leading-[18px]',
  md: 'h-[42px] pl-3.5 pr-3 gap-2 text-[13px] leading-[18px]',
};

export function SelectDropdown<T extends string>({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  leadingIcon,
  renderValue,
  size = 'md',
  align = 'right',
  minMenuWidth = 196,
  maxMenuWidth = 320,
  matchTriggerWidth = true,
  fullWidthOnMobile = false,
  triggerClassName = '',
  menuLabel,
}: SelectDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const { mounted, closing } = useAnimatedPresence(open, 110);
  const coords = usePopoverPosition(mounted, triggerRef, menuRef, {
    align,
    minWidth: minMenuWidth,
    maxWidth: maxMenuWidth,
    matchTriggerWidth,
    itemCount: options.length,
  });

  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );
  const selectedOption = options[selectedIndex];

  const closeMenu = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) {
      window.requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    }
  }, []);

  const openMenuAt = useCallback((index: number) => {
    const safeIdx = Math.max(0, Math.min(index, options.length - 1));
    setActiveIndex(safeIdx);
    setOpen(true);
  }, [options.length]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      optionRefs.current[activeIndex]?.focus({ preventScroll: true });
      optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (prev + 1) % options.length);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      } else if (event.key === 'Home') {
        event.preventDefault();
        setActiveIndex(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        setActiveIndex(options.length - 1);
      } else if (event.key === 'Tab') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, options.length, closeMenu]);

  const handleSelect = (optionValue: T) => {
    if (optionValue !== value) {
      onChange(optionValue);
    }
    closeMenu(true);
  };

  if (!selectedOption) return null;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={mounted ? listboxId : undefined}
        onClick={() => {
          if (open) {
            setOpen(false);
          } else {
            openMenuAt(selectedIndex);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            openMenuAt(selectedIndex);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            openMenuAt(selectedIndex);
          } else if (event.key === 'Home') {
            event.preventDefault();
            openMenuAt(0);
          } else if (event.key === 'End') {
            event.preventDefault();
            openMenuAt(options.length - 1);
          }
        }}
        className={`inline-flex items-center justify-between rounded-full border font-medium text-ink whitespace-nowrap cursor-pointer select-none transition-[background-color,border-color,color,box-shadow] duration-150 ${
          TRIGGER_SIZE_CLASSES[size]
        } ${
          open
            ? 'border-line-strong bg-surface-raised shadow-[var(--shadow-card)]'
            : 'border-line bg-surface-raised hover:border-line-strong'
        } ${fullWidthOnMobile ? 'w-full sm:w-auto' : ''} ${triggerClassName}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate">
          {leadingIcon && (
            <span className="text-ink-3 shrink-0 inline-flex items-center" aria-hidden="true">
              {leadingIcon}
            </span>
          )}
          <span className="truncate">
            {renderValue ? renderValue(selectedOption) : selectedOption.label}
          </span>
        </span>
        <ChevronDown
          size={14}
          strokeWidth={1.75}
          aria-hidden="true"
          className={`shrink-0 text-ink-3 transition-transform duration-150 ease-out ${
            open ? 'rotate-180 text-ink-2' : ''
          }`}
        />
      </button>

      {mounted &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={menuLabel ?? ariaLabel}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              minWidth: `${coords.minWidth}px`,
              maxWidth: `${coords.maxWidth}px`,
              maxHeight: `${coords.maxHeight}px`,
              zIndex: 70,
              transformOrigin: coords.placement === 'top' ? 'bottom center' : 'top center',
              pointerEvents: closing ? 'none' : 'auto',
            }}
            className={`card-popover overflow-y-auto overscroll-contain rounded-[16px] p-1.5 flex flex-col gap-0.5 ${
              closing ? 'animate-menu-exit' : 'animate-menu-enter'
            }`}
          >
            {options.map((option, idx) => {
              const isSelected = option.value === value;
              const isActive = activeIndex === idx;
              return (
                <button
                  key={option.value}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={isActive ? 0 : -1}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect(option.value)}
                  className={`w-full min-h-[40px] sm:min-h-[38px] px-3 py-1.5 rounded-[10px] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors duration-150 focus-visible:outline-none ${
                    isActive
                      ? 'bg-surface-sunk text-ink'
                      : isSelected
                        ? 'bg-surface-sunk/60 text-ink'
                        : 'text-ink-2 hover:bg-surface-sunk hover:text-ink'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {option.icon && (
                      <span className="shrink-0 inline-flex items-center" aria-hidden="true">
                        {option.icon}
                      </span>
                    )}
                    <span className="min-w-0 flex flex-col">
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[13.5px] leading-[18px] truncate ${
                            isSelected ? 'font-medium text-ink' : 'font-normal'
                          }`}
                        >
                          {option.label}
                        </span>
                        {option.badge && (
                          <span className="shrink-0 rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] leading-[13px] font-medium text-ink-3">
                            {option.badge}
                          </span>
                        )}
                      </span>
                      {option.description && (
                        <span className="text-[12px] leading-[16px] text-ink-3 truncate mt-0.5">
                          {option.description}
                        </span>
                      )}
                    </span>
                  </span>
                  <Check
                    size={15}
                    strokeWidth={2}
                    aria-hidden="true"
                    className={`shrink-0 transition-opacity duration-150 ${
                      isSelected ? 'opacity-100 text-ink' : 'opacity-0'
                    }`}
                  />
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  tone?: 'default' | 'danger';
  dividerBefore?: boolean;
  onSelect: () => void;
}

interface DropdownActionMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ariaLabel: string;
  menuLabel?: string;
  triggerIcon: ReactNode;
  items: ActionMenuItem[];
  align?: 'left' | 'right';
  minMenuWidth?: number;
  triggerClassName?: string;
}

export function DropdownActionMenu({
  open,
  onOpenChange,
  ariaLabel,
  menuLabel,
  triggerIcon,
  items,
  align = 'right',
  minMenuWidth = 196,
  triggerClassName = '',
}: DropdownActionMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const menuId = useId();

  const { mounted, closing } = useAnimatedPresence(open, 110);
  const coords = usePopoverPosition(mounted, triggerRef, menuRef, {
    align,
    minWidth: minMenuWidth,
    maxWidth: 260,
    itemCount: items.length,
  });

  const closeMenu = useCallback(
    (returnFocus: boolean) => {
      onOpenChange(false);
      if (returnFocus) {
        window.requestAnimationFrame(() => {
          triggerRef.current?.focus();
        });
      }
    },
    [onOpenChange]
  );

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => {
      itemRefs.current[0]?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      onOpenChange(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => {
          const next = (prev + 1) % items.length;
          itemRefs.current[next]?.focus({ preventScroll: true });
          return next;
        });
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) => {
          const next = (prev - 1 + items.length) % items.length;
          itemRefs.current[next]?.focus({ preventScroll: true });
          return next;
        });
      } else if (event.key === 'Home') {
        event.preventDefault();
        setActiveIndex(0);
        itemRefs.current[0]?.focus({ preventScroll: true });
      } else if (event.key === 'End') {
        event.preventDefault();
        const last = items.length - 1;
        setActiveIndex(last);
        itemRefs.current[last]?.focus({ preventScroll: true });
      } else if (event.key === 'Tab') {
        onOpenChange(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, items.length, closeMenu, onOpenChange]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={mounted ? menuId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          onOpenChange(!open);
        }}
        className={`w-9 h-9 sm:w-8 sm:h-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-[background-color,border-color,color] duration-150 ${
          open
            ? 'border-line bg-surface-sunk text-ink'
            : 'border-transparent text-ink-3 hover:text-ink hover:bg-surface-sunk'
        } ${triggerClassName}`}
      >
        {triggerIcon}
      </button>

      {mounted &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={menuLabel ?? ariaLabel}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              minWidth: `${coords.minWidth}px`,
              maxWidth: `${coords.maxWidth}px`,
              maxHeight: `${coords.maxHeight}px`,
              zIndex: 70,
              transformOrigin: coords.placement === 'top' ? 'bottom right' : 'top right',
              pointerEvents: closing ? 'none' : 'auto',
            }}
            className={`card-popover overflow-y-auto overscroll-contain rounded-[16px] p-1.5 ${
              closing ? 'animate-menu-exit' : 'animate-menu-enter'
            }`}
          >
            {items.map((item, idx) => {
              const isDanger = item.tone === 'danger';
              const isActive = activeIndex === idx;
              return (
                <div key={item.id}>
                  {item.dividerBefore && (
                    <div className="my-1.5 h-px bg-line mx-2" role="separator" />
                  )}
                  <button
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    role="menuitem"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenChange(false);
                      item.onSelect();
                    }}
                    className={`w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-[10px] text-[13.5px] leading-[20px] font-medium flex items-center gap-2.5 text-left cursor-pointer transition-colors duration-150 focus-visible:outline-none ${
                      isDanger
                        ? isActive
                          ? 'bg-missing-bg text-missing'
                          : 'text-missing hover:bg-missing-bg'
                        : isActive
                          ? 'bg-surface-sunk text-ink'
                          : 'text-ink-2 hover:bg-surface-sunk hover:text-ink'
                    }`}
                  >
                    {item.icon && (
                      <span
                        className={`shrink-0 inline-flex items-center ${
                          isDanger ? 'text-missing' : 'text-ink-3'
                        }`}
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                    )}
                    <span className="truncate">{item.label}</span>
                  </button>
                </div>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
