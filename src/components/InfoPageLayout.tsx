import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { isPlainLeftClick } from '../lib/siteConfig.ts';
import { Footer } from './Footer.tsx';

export interface TocItem {
  id: string;
  label: string;
}

interface InfoPageLayoutProps {
  headingId: string;
  kicker?: string;
  title: string;
  subtitle?: string;
  metaLine?: string;
  toc?: TocItem[];
  onNavigate: (route: Exclude<AppRoute, 'not-found'>, options?: { sourceEl?: HTMLElement | null; sectionId?: string }) => void;
  onOpenHowItDecides?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  children: ReactNode;
}

export function InfoSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-[104px] space-y-3.5">
      <h2 className="font-display text-[22px] leading-[28px] sm:text-[24px] sm:leading-[30px] font-medium tracking-[-0.015em] text-ink">
        {title}
      </h2>
      <div className="space-y-3.5 text-[15px] leading-[25px] text-ink-2">
        {children}
      </div>
    </section>
  );
}

export function InfoCallout({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line-strong bg-surface p-5 space-y-1.5">
      {title && (
        <p className="text-[14px] leading-[20px] font-medium text-ink">{title}</p>
      )}
      <div className="text-[14px] leading-[22px] text-ink-2 space-y-2">
        {children}
      </div>
    </div>
  );
}

export function InfoPageLayout({
  headingId,
  kicker,
  title,
  subtitle,
  metaLine,
  toc,
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
  children,
}: InfoPageLayoutProps) {
  const hasToc = Boolean(toc && toc.length > 0);
  const [activeId, setActiveId] = useState<string>(toc?.[0]?.id ?? '');

  useEffect(() => {
    if (!toc || toc.length === 0) return;
    setActiveId(toc[0].id);
    try {
      if (typeof IntersectionObserver === 'undefined') return;
      const els = toc
        .map((item) => document.getElementById(item.id))
        .filter((el): el is HTMLElement => Boolean(el));
      if (els.length === 0) return;

      const visible = new Map<string, number>();
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) visible.set(entry.target.id, entry.intersectionRatio);
            else visible.delete(entry.target.id);
          }
          if (visible.size === 0) return;
          let bestId = toc[0].id;
          let bestDist = Infinity;
          for (const id of visible.keys()) {
            const el = document.getElementById(id);
            if (!el) continue;
            const dist = Math.abs(el.getBoundingClientRect().top - 120);
            if (dist < bestDist) {
              bestDist = dist;
              bestId = id;
            }
          }
          setActiveId(bestId);
        },
        { rootMargin: '-96px 0px -45% 0px', threshold: [0, 0.25, 0.6] }
      );

      els.forEach((el) => observer.observe(el));
      return () => observer.disconnect();
    } catch {
      return;
    }
  }, [toc]);

  const handleJump = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    let reduced = false;
    try {
      reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    } catch {
      reduced = false;
    }
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    setActiveId(id);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col overflow-x-clip">
      <main
        className={`flex-1 w-full mx-auto px-5 sm:px-8 pt-[104px] sm:pt-[116px] pb-20 ${
          hasToc ? 'max-w-[1000px]' : 'max-w-[760px]'
        }`}
      >
        <div className="mb-8">
          <a
            href="/"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onNavigate('tool', { sourceEl: e.currentTarget });
            }}
            className="inline-flex items-center gap-2 text-[14px] leading-[20px] text-ink-3 hover:text-ink transition-colors duration-150 rounded-md py-1"
          >
            <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
            <span>Back to BriefReady</span>
          </a>
        </div>

        <header className="pb-10 border-b border-line space-y-3">
          {kicker && (
            <p className="text-[13px] leading-[18px] font-medium text-ink-3">
              {kicker}
            </p>
          )}
          <h1
            id={headingId}
            tabIndex={-1}
            className="type-display text-[36px] leading-[40px] sm:text-[48px] sm:leading-[52px] tracking-[-0.025em] text-ink focus:outline-none"
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-[17px] leading-[27px] text-ink-2 max-w-[640px]">
              {subtitle}
            </p>
          )}
          {metaLine && (
            <p className="pt-1 text-[13px] leading-[18px] font-medium text-ink-3 tabular-nums">
              {metaLine}
            </p>
          )}
        </header>

        {hasToc && toc && (
          <>
            <nav
              aria-label="On this page"
              className="lg:hidden py-4 border-b border-line flex items-center gap-2 overflow-x-auto max-w-full"
            >
              {toc.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleJump(item.id)}
                  className={`shrink-0 min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
                    activeId === item.id
                      ? 'bg-primary-fill text-primary-text border-primary-fill'
                      : 'bg-surface text-ink-2 border-line hover:text-ink hover:border-line-strong'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="mt-10 lg:mt-12 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-12 items-start">
              <aside className="hidden lg:block sticky top-[112px]">
                <nav aria-label="On this page" className="space-y-0.5">
                  <p className="px-3 pb-2 text-[13px] leading-[18px] font-medium text-ink-3">
                    On this page
                  </p>
                  {toc.map((item) => {
                    const isActive = activeId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleJump(item.id)}
                        aria-current={isActive ? 'location' : undefined}
                        className={`w-full text-left px-3 py-1.5 rounded-lg text-[13px] leading-[18px] cursor-pointer transition-colors duration-150 ${
                          isActive
                            ? 'bg-surface-sunk text-ink font-medium'
                            : 'text-ink-3 hover:text-ink hover:bg-surface'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </nav>
              </aside>

              <article className="min-w-0 max-w-[680px] space-y-12">
                {children}
              </article>
            </div>
          </>
        )}

        {!hasToc && (
          <article className="mt-10 sm:mt-12 space-y-12">
            {children}
          </article>
        )}
      </main>

      <Footer
        onNavigate={onNavigate}
        onOpenHowItDecides={onOpenHowItDecides}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />
    </div>
  );
}
