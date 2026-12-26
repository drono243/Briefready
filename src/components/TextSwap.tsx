import { useEffect, useRef, useState, type ReactNode } from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function SwapText({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(text);
  const first = useRef(true);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (text === shown) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      ref.current?.classList.remove('is-exit', 'is-enter-start');
      return;
    }
    if (prefersReducedMotion()) {
      setShown(text);
      return;
    }
    const el = ref.current;
    if (!el) {
      setShown(text);
      return;
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    el.classList.remove('is-enter-start');
    el.classList.add('is-exit');
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setShown(text);
      el.classList.remove('is-exit');
      el.classList.add('is-enter-start');
      void el.offsetHeight;
      el.classList.remove('is-enter-start');
    }, 150);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      el.classList.remove('is-exit', 'is-enter-start');
    };
  }, [text, shown]);

  return (
    <span ref={ref} className="t-text-swap">
      {shown}
    </span>
  );
}

export function IconSwap({
  state,
  iconA,
  iconB,
  iconC,
  className = '',
}: {
  state: 'a' | 'b' | 'c';
  iconA: ReactNode;
  iconB: ReactNode;
  iconC?: ReactNode;
  className?: string;
}) {
  return (
    <span className={`t-icon-swap ${className}`} data-state={state} aria-hidden="true">
      <span className="t-icon" data-icon="a">
        {iconA}
      </span>
      <span className="t-icon" data-icon="b">
        {iconB}
      </span>
      {iconC !== undefined && (
        <span className="t-icon" data-icon="c">
          {iconC}
        </span>
      )}
    </span>
  );
}
