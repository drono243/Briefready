import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ensureGsapRegistered, gsap, prefersReducedMotion } from './gsapSetup.ts';

type DemoEvidenceLabel =
  | 'direct_quote'
  | 'paraphrase'
  | 'assumption'
  | 'uncertain'
  | 'unsupported'
  | 'unverified';

interface DemoPoint {
  id: string;
  label: DemoEvidenceLabel;
  labelText: string;
  statement: string;
  timestamp?: string;
  sourceLineIds: string[];
  explanation: string;
}

interface DemoSourceLine {
  id: string;
  time: string;
  speaker: string;
  text: string;
}

const BADGE_CLASS: Record<DemoEvidenceLabel, string> = {
  direct_quote: 'text-confirmed bg-confirmed-bg border-confirmed-border',
  paraphrase: 'text-info bg-info-bg border-info-border',
  assumption: 'text-missing bg-missing-bg border-missing-border border-dashed',
  uncertain: 'text-unclear bg-unclear-bg border-unclear-border',
  unsupported: 'text-conflict bg-conflict-bg border-conflict-border',
  unverified: 'text-ink-2 bg-surface-sunk border-line-strong',
};

const LINE_HIGHLIGHT_CLASS: Record<DemoEvidenceLabel, string> = {
  direct_quote: 'border-confirmed-border bg-confirmed-bg',
  paraphrase: 'border-line-strong bg-surface-sunk',
  assumption: 'border-missing-border bg-missing-bg',
  uncertain: 'border-unclear-border bg-unclear-bg',
  unsupported: 'border-conflict-border bg-conflict-bg',
  unverified: 'border-line-strong bg-surface-sunk',
};

const CONNECTOR_STROKE: Record<DemoEvidenceLabel, string> = {
  direct_quote: 'var(--status-confirmed)',
  paraphrase: 'var(--text-2)',
  assumption: 'var(--status-missing)',
  uncertain: 'var(--status-unclear)',
  unsupported: 'var(--status-conflict)',
  unverified: 'var(--text-3)',
};

const SOURCE_LINES: DemoSourceLine[] = [
  {
    id: 'ev-s1',
    time: '00:02',
    speaker: 'Maya (Client)',
    text: 'We need a four-page website for Greenleaf Studio with Home, Work, About, and Contact.',
  },
  {
    id: 'ev-s2',
    time: '00:12',
    speaker: 'Maya (Client)',
    text: 'Yes, our budget is $3,500 for the whole redesign.',
  },
  {
    id: 'ev-s3',
    time: '00:18',
    speaker: 'Maya (Client)',
    text: 'We want to launch by May 15 before the summer market.',
  },
  {
    id: 'ev-s4',
    time: '00:22',
    speaker: 'Maya (Client)',
    text: 'Oh, and no online store is needed for phase one.',
  },
  {
    id: 'ev-s5',
    time: '00:26',
    speaker: 'Maya (Client)',
    text: 'Actually, after checking with my partner, our max budget is $3,200 instead.',
  },
];

const DEMO_POINTS: DemoPoint[] = [
  {
    id: 'pt-direct',
    label: 'direct_quote',
    labelText: 'Direct quote',
    statement: '“no online store is needed for phase one”',
    timestamp: '00:22',
    sourceLineIds: ['ev-s4'],
    explanation: 'Matches the speaker’s exact wording in the transcript at 00:22.',
  },
  {
    id: 'pt-paraphrase',
    label: 'paraphrase',
    labelText: 'Paraphrase',
    statement: 'Four-page marketing site: Home, Work, About, and Contact.',
    timestamp: '00:02',
    sourceLineIds: ['ev-s1'],
    explanation: 'Summarized from the cited sentence rather than copied word for word.',
  },
  {
    id: 'pt-assumption',
    label: 'assumption',
    labelText: 'Assumption',
    statement: 'Hosting and monthly maintenance are handled by the client.',
    sourceLineIds: [],
    explanation: 'Not stated by the client. Kept clearly marked so it is never shown as a quote.',
  },
  {
    id: 'pt-uncertain',
    label: 'uncertain',
    labelText: 'Uncertain',
    statement: 'Redesign budget changed between $3,500 and $3,200.',
    timestamp: '00:12 · 00:26',
    sourceLineIds: ['ev-s2', 'ev-s5'],
    explanation: 'Two source passages disagree on the amount, so it is flagged for checking.',
  },
  {
    id: 'pt-unsupported',
    label: 'unsupported',
    labelText: 'Unsupported',
    statement: '“Client confirmed a 20% rush fee for May 15.”',
    sourceLineIds: [],
    explanation: 'No matching passage exists in the source. Quote styling is removed automatically.',
  },
  {
    id: 'pt-unverified',
    label: 'unverified',
    labelText: 'Unverified',
    statement: 'Keep existing brand typography across new pages.',
    sourceLineIds: [],
    explanation: 'Saved without linked source spans (for example, an older imported review).',
  },
];

function EvidenceIcon({ label }: { label: DemoEvidenceLabel }) {
  const cls = 'shrink-0';
  switch (label) {
    case 'direct_quote':
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <path d="M6.5 4.5H3.75v3.75h2.75V11H4.25M12.25 4.5H9.5v3.75h2.75V11H10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'paraphrase':
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <path d="M3 4.25h10M3 8h7.5M3 11.75h5.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'assumption':
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <path d="M8 2.25l1.3 3.45 3.45 1.3-3.45 1.3L8 11.75 6.7 8.3 3.25 7l3.45-1.3L8 2.25Z" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
        </svg>
      );
    case 'uncertain':
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <path d="M8 2.5 13.75 13H2.25L8 2.5Z" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M8 6.5v2.75M8 11h.01" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
        </svg>
      );
    case 'unsupported':
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.35" />
          <path d="M4.25 11.75l7.5-7.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
        </svg>
      );
    case 'unverified':
    default:
      return (
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.35" />
          <path d="M6.5 6.25a1.6 1.6 0 1 1 2.5 1.3c-.65.4-1 .8-1 1.45M8 11h.01" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
        </svg>
      );
  }
}

interface ConnectorGeometry {
  d: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export function LandingEvidence() {
  const sectionRef = useRef<HTMLElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const pointRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const lineRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const svgRef = useRef<SVGSVGElement>(null);

  const [activePointId, setActivePointId] = useState<string>('pt-direct');
  const [connectors, setConnectors] = useState<ConnectorGeometry[]>([]);
  const [svgSize, setSvgSize] = useState<{ width: number; height: number }>({ width: 1, height: 1 });

  const activePoint = DEMO_POINTS.find((p) => p.id === activePointId) ?? DEMO_POINTS[0];

  const recomputeConnectors = useCallback(() => {
    const board = boardRef.current;
    const fromEl = pointRefs.current[activePoint.id];
    if (!board || !fromEl || activePoint.sourceLineIds.length === 0) {
      setConnectors([]);
      return;
    }

    const boardRect = board.getBoundingClientRect();
    setSvgSize({
      width: Math.max(1, boardRect.width),
      height: Math.max(1, boardRect.height),
    });

    const fromRect = fromEl.getBoundingClientRect();
    const startX = fromRect.right - boardRect.left;
    const startY = fromRect.top + fromRect.height / 2 - boardRect.top;

    const next: ConnectorGeometry[] = [];
    for (const lineId of activePoint.sourceLineIds) {
      const toEl = lineRefs.current[lineId];
      if (!toEl) continue;
      const toRect = toEl.getBoundingClientRect();
      const endX = toRect.left - boardRect.left;
      const endY = toRect.top + toRect.height / 2 - boardRect.top;
      const dx = Math.max(28, (endX - startX) * 0.52);
      const d = `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${(startX + dx).toFixed(1)} ${startY.toFixed(1)}, ${(endX - dx).toFixed(1)} ${endY.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;
      next.push({ d, startX, startY, endX, endY });
    }
    setConnectors(next);
  }, [activePoint]);

  useLayoutEffect(() => {
    recomputeConnectors();
  }, [recomputeConnectors]);

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;

    const onResize = () => recomputeConnectors();
    window.addEventListener('resize', onResize, { passive: true });
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => recomputeConnectors())
        : null;
    if (ro) ro.observe(board);

    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
    };
  }, [recomputeConnectors]);

  // Animate connector line stroke draw when user selects a new point
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const paths = svgRef.current?.querySelectorAll<SVGPathElement>('.ev-connector-path');
    if (!paths || paths.length === 0) return;

    paths.forEach((path) => {
      const len = path.getTotalLength();
      path.style.strokeDasharray = `${len}`;
      path.style.strokeDashoffset = `${len}`;
      gsap.to(path, {
        strokeDashoffset: 0,
        duration: 0.42,
        ease: 'power2.out',
      });
    });
  }, [connectors]);

  // Unique section scroll animation: left and right panes open symmetrically outward
  useEffect(() => {
    ensureGsapRegistered();
    const section = sectionRef.current;
    if (!section || prefersReducedMotion()) return;

    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        gsap.fromTo(
          '.ev-head-in',
          { opacity: 0, y: 12 },
          {
            opacity: 1,
            y: 0,
            duration: 0.4,
            ease: 'power2.out',
            stagger: 0.07,
            scrollTrigger: { trigger: section, start: 'top 84%', once: true },
          }
        );

        gsap.fromTo(
          '.ev-pane-left',
          { opacity: 0, x: -16 },
          {
            opacity: 1,
            x: 0,
            duration: 0.46,
            ease: 'power2.out',
            onComplete: () => recomputeConnectors(),
            scrollTrigger: {
              trigger: '.ev-workbench',
              start: 'top 82%',
              once: true,
            },
          }
        );

        gsap.fromTo(
          '.ev-pane-right',
          { opacity: 0, x: 16 },
          {
            opacity: 1,
            x: 0,
            duration: 0.46,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: '.ev-workbench',
              start: 'top 82%',
              once: true,
            },
          }
        );
      }, section);

      return () => ctx.revert();
    });

    return () => mm.revert();
  }, [recomputeConnectors]);

  const handlePointKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % DEMO_POINTS.length;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + DEMO_POINTS.length) % DEMO_POINTS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = DEMO_POINTS.length - 1;
    }

    if (nextIdx !== null) {
      e.preventDefault();
      const target = DEMO_POINTS[nextIdx];
      setActivePointId(target.id);
      pointRefs.current[target.id]?.focus();
    }
  };

  const hasSourceMatch = activePoint.sourceLineIds.length > 0;

  return (
    <section
      ref={sectionRef}
      id="evidence-links"
      aria-labelledby="evidence-section-title"
      className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-20 lg:py-24 scroll-mt-[96px]"
    >
      {/* Left-aligned compact editorial header — distinct from Sections A & B */}
      <div className="border-t border-line pt-10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="max-w-[620px]">
          <span className="ev-head-in inline-block text-[12px] leading-[16px] font-medium text-ink-3 tracking-[0.04em] uppercase">
            Example · Evidence verification
          </span>
          <h2
            id="evidence-section-title"
            className="ev-head-in mt-2.5 type-display text-[32px] leading-[36px] sm:text-[42px] sm:leading-[46px] tracking-[-0.025em] text-ink"
          >
            See where every point came from
          </h2>
        </div>
        <p className="ev-head-in text-[15px] leading-[23px] text-ink-2 max-w-[420px]">
          Select any extracted point to trace it back to the exact line and meeting timestamp — or see clearly when nothing in the source supports it.
        </p>
      </div>

      {/* Real 6-label legend */}
      <div
        className="ev-head-in mt-6 flex flex-wrap items-center gap-2"
        aria-label="Evidence verification labels"
      >
        {DEMO_POINTS.map((pt) => {
          const isSelected = pt.id === activePointId;
          return (
            <button
              key={`legend-${pt.id}`}
              type="button"
              onClick={() => setActivePointId(pt.id)}
              aria-pressed={isSelected}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] leading-[16px] font-medium transition-opacity duration-150 cursor-pointer whitespace-nowrap ${
                BADGE_CLASS[pt.label]
              } ${isSelected ? 'opacity-100 ring-1 ring-ink/40' : 'opacity-75 hover:opacity-100'}`}
            >
              <EvidenceIcon label={pt.label} />
              <span>{pt.labelText}</span>
            </button>
          );
        })}
      </div>

      {/* Split-pane interactive workbench with measured SVG connectors */}
      <div
        ref={boardRef}
        className="ev-workbench relative mt-6 rounded-[24px] border border-line bg-surface p-4 sm:p-6 lg:p-8"
      >
        {/* Desktop inline SVG connector overlay */}
        <svg
          ref={svgRef}
          width={svgSize.width}
          height={svgSize.height}
          viewBox={`0 0 ${svgSize.width} ${svgSize.height}`}
          fill="none"
          aria-hidden="true"
          className="hidden lg:block pointer-events-none absolute inset-0 z-20 overflow-visible"
        >
          {connectors.map((c, idx) => (
            <g key={`${activePointId}-${idx}`}>
              <path
                className="ev-connector-path"
                d={c.d}
                stroke={CONNECTOR_STROKE[activePoint.label]}
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle
                cx={c.startX}
                cy={c.startY}
                r="4"
                fill="var(--surface)"
                stroke={CONNECTOR_STROKE[activePoint.label]}
                strokeWidth="2"
              />
              <circle
                cx={c.endX}
                cy={c.endY}
                r="4"
                fill={CONNECTOR_STROKE[activePoint.label]}
              />
            </g>
          ))}
        </svg>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-14 items-start relative z-10">
          {/* Left column: Extracted points */}
          <div className="ev-pane-left lg:col-span-6 space-y-2.5 min-w-0">
            <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-line">
              <span className="text-[13px] leading-[18px] font-medium text-ink">
                Extracted points
              </span>
              <span className="text-[12px] leading-[16px] text-ink-3">
                Tap a point to trace
              </span>
            </div>

            <div role="group" aria-label="Example extracted points" className="space-y-2.5">
              {DEMO_POINTS.map((pt, idx) => {
                const selected = pt.id === activePointId;
                return (
                  <button
                    key={pt.id}
                    ref={(el) => {
                      pointRefs.current[pt.id] = el;
                    }}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setActivePointId(pt.id)}
                    onKeyDown={(e) => handlePointKeyDown(e, idx)}
                    className={`w-full text-left rounded-[14px] border p-3.5 transition-colors duration-150 cursor-pointer space-y-1.5 ${
                      selected
                        ? 'border-line-strong bg-surface-raised shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                        : 'border-line bg-surface hover:border-line-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-[14px] font-medium whitespace-nowrap ${BADGE_CLASS[pt.label]}`}
                      >
                        <EvidenceIcon label={pt.label} />
                        <span>{pt.labelText}</span>
                      </span>
                      {pt.timestamp ? (
                        <span className="type-mono-counter text-[11px] text-ink-3 tabular-nums">
                          {pt.timestamp}
                        </span>
                      ) : (
                        <span className="text-[11px] leading-[14px] text-ink-3">
                          No source link
                        </span>
                      )}
                    </div>

                    <p className="text-[14px] leading-[20px] text-ink break-words">
                      {pt.statement}
                    </p>

                    {selected && (
                      <p className="text-[12px] leading-[17px] text-ink-2 pt-0.5">
                        {pt.explanation}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right column: Source excerpt with highlighted target lines */}
          <div className="ev-pane-right lg:col-span-6 space-y-3 min-w-0">
            <div className="flex items-baseline justify-between gap-2 flex-wrap pb-2.5 border-b border-line">
              <span className="text-[13px] leading-[18px] font-medium text-ink">
                Source · Meeting transcript (example)
              </span>
              <span className="type-mono-counter text-[12px] text-ink-3 tabular-nums">
                {activePoint.timestamp ? `At ${activePoint.timestamp}` : 'No match'}
              </span>
            </div>

            <ol className="space-y-2.5 list-none p-0 m-0">
              {SOURCE_LINES.map((line) => {
                const isTarget = activePoint.sourceLineIds.includes(line.id);
                return (
                  <li
                    key={line.id}
                    ref={(el) => {
                      lineRefs.current[line.id] = el;
                    }}
                    className={`rounded-[14px] border px-3.5 py-3 transition-colors duration-200 ${
                      isTarget
                        ? LINE_HIGHLIGHT_CLASS[activePoint.label]
                        : 'border-line bg-paper opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                      <div className="flex items-center gap-2">
                        <span className="type-mono-counter text-[11px] text-ink-3 tabular-nums">
                          {line.time}
                        </span>
                        <span className="text-[12px] leading-[16px] font-medium text-ink">
                          {line.speaker}
                        </span>
                      </div>
                      {isTarget && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] leading-[13px] font-medium whitespace-nowrap ${BADGE_CLASS[activePoint.label]}`}
                        >
                          {activePoint.labelText}
                        </span>
                      )}
                    </div>
                    <p className="text-[14px] leading-[21px] text-ink break-words">
                      {line.text}
                    </p>
                  </li>
                );
              })}
            </ol>

            {/* Clear explanation when selected point has no source span */}
            {!hasSourceMatch && (
              <div
                className={`rounded-[14px] border p-3.5 text-[13px] leading-[19px] text-ink ${LINE_HIGHLIGHT_CLASS[activePoint.label]}`}
              >
                <span className="font-medium">{activePoint.labelText}:</span>{' '}
                <span className="text-ink-2">{activePoint.explanation}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default LandingEvidence;
