import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { FollowupProposal } from '../types/review.ts';
import { SuggestedChangeRow } from '../components/SuggestedChangesCard.tsx';
import { CheckSmallIcon } from '../components/ProofMarks.tsx';
import { ensureGsapRegistered, gsap } from './gsapSetup.ts';
import exampleData from './exampleFollowup.json';
import exampleConflict from './exampleConflict.json';
import exampleScope from './exampleScope.json';

interface FeatureTileDef {
  id: string;
  title: string;
  body: string;
  tag?: string;
  srDescription: string;
  visual: ReactNode;
}

function getTileSpanClass(count: number, index: number): string {
  if (count === 1) return 'lg:col-span-12';
  if (count === 2) return index === 0 ? 'lg:col-span-7' : 'lg:col-span-5';
  if (index === 0) return 'lg:col-span-7';
  if (index === 1) return 'lg:col-span-5';
  return 'lg:col-span-12';
}

function ExampleReplySheet({
  text,
  ranges,
}: {
  text: string;
  ranges: Array<{ start: number; end: number }>;
}) {
  const sorted = useMemo(
    () =>
      [...ranges]
        .filter((r) => r.start >= 0 && r.end <= text.length && r.start < r.end)
        .sort((a, b) => a.start - b.start),
    [text, ranges]
  );

  const pieces: Array<{ text: string; marked: boolean }> = [];
  let cursor = 0;
  for (const r of sorted) {
    if (r.start > cursor) {
      pieces.push({ text: text.slice(cursor, r.start), marked: false });
    }
    const start = Math.max(cursor, r.start);
    if (r.end > start) {
      pieces.push({ text: text.slice(start, r.end), marked: true });
      cursor = r.end;
    }
  }
  if (cursor < text.length) {
    pieces.push({ text: text.slice(cursor), marked: false });
  }

  return (
    <div className="rounded-[18px] border border-line bg-surface-raised p-4 sm:p-5 space-y-3 h-full">
      <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-line">
        <span className="text-[13px] leading-[18px] font-medium text-ink">Reply 1</span>
        <span className="type-mono-counter text-ink-3">{text.length} chars</span>
      </div>
      <div className="paper-ruled rounded-[12px] border border-line bg-surface p-4 text-[15px] leading-[26px] text-ink">
        {pieces.map((p, idx) =>
          p.marked ? (
            <mark key={idx} className="text-ink bg-transparent mark-confirmed">
              {p.text}
            </mark>
          ) : (
            <span key={idx}>{p.text}</span>
          )
        )}
      </div>
    </div>
  );
}

const EXAMPLE_PROPOSALS: FollowupProposal[] = [
  ...(exampleData.updates as FollowupProposal[]),
  ...(exampleData.newItems as FollowupProposal[]),
];

const EXAMPLE_RANGES = EXAMPLE_PROPOSALS.map((p) => ({
  start: p.start,
  end: p.end,
}));

const FEATURE_TILES: FeatureTileDef[] = [
  {
    id: 'tile-followup',
    title: 'Client replied? Paste it in.',
    body: 'Answers move points from Unclear to Confirmed. Every change is shown as old and new, and nothing moves until you approve it.',
    tag: 'Example',
    srDescription:
      'Example follow-up reply reading: Budget is 40,000 rupees. We need it live by 15 January 2027. Just the menu page and the contact form, no online ordering. Alongside three suggested change rows for budget, timeline, and excluding online ordering.',
    visual: (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5">
          <ExampleReplySheet text={exampleData.replyText} ranges={EXAMPLE_RANGES} />
        </div>
        <ul className="lg:col-span-7 space-y-2.5 list-none p-0 m-0">
          {EXAMPLE_PROPOSALS.map((proposal) => (
            <SuggestedChangeRow
              key={proposal.id}
              proposal={proposal}
              sourceLabel="Reply 1"
              isStatic
            />
          ))}
        </ul>
      </div>
    ),
  },
  {
    id: 'tile-conflicts',
    title: 'Spots conflicting requests.',
    body: 'When client requests contradict each other, both are quoted and a question is ready to send. BriefReady never picks a side.',
    tag: 'Example',
    srDescription:
      'Example conflict warning comparing “just a landing page” against “create accounts, pay online and chat with support”, alongside the Priority 1 question ready to send.',
    visual: (
      <div className="space-y-4">
        <div className="rounded-[18px] border border-line-strong bg-surface-raised p-4 space-y-3.5">
          <div className="space-y-1">
            <span className="text-[12px] leading-[16px] font-medium text-ink-3 block">
              Says
            </span>
            <p className="text-[15px] leading-[26px] text-ink">
              <mark className="inline rounded-[6px] bg-conflict-bg px-1.5 py-0.5 text-ink underline decoration-conflict-border underline-offset-4">
                &ldquo;{exampleConflict.conflict.a.quote}&rdquo;
              </mark>
              <span className="ml-1.5 font-mono text-[11px] leading-[14px] font-medium text-conflict align-middle">
                C1
              </span>
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-[12px] leading-[16px] font-medium text-ink-3 block">
              Also says
            </span>
            <p className="text-[15px] leading-[26px] text-ink">
              <mark className="inline rounded-[6px] bg-conflict-bg px-1.5 py-0.5 text-ink underline decoration-conflict-border underline-offset-4">
                &ldquo;{exampleConflict.conflict.b.quote}&rdquo;
              </mark>
              <span className="ml-1.5 font-mono text-[11px] leading-[14px] font-medium text-conflict align-middle">
                C1
              </span>
            </p>
          </div>
        </div>

        <div className="rounded-[18px] border border-line bg-surface-raised p-4 space-y-2">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full border border-line-strong bg-surface-sunk text-[12px] leading-[16px] font-medium text-ink-2">
              Priority 1
            </span>
            <span className="text-[12px] leading-[16px] text-ink-3">
              From a conflict
            </span>
          </div>
          <p className="text-[14px] leading-[21px] text-ink">
            {exampleConflict.question.text}
          </p>
        </div>
      </div>
    ),
  },
  {
    id: 'tile-scope-lock',
    title: 'Lock what was agreed. Check every new ask.',
    body: 'Send a short \u201Cis this what we agreed?\u201D message built only from confirmed points. Later, paste a new request and see what is inside the scope, what is new, and what changes a locked point.',
    tag: 'Example',
    srDescription:
      'Example locked Scope v1 card listing Menu page, Contact form, Client supplies photos, and No online ordering with Hosting and Maintenance not agreed yet. Alongside a change-check result for “Can you also add online ordering and a Hindi version?” flagging Online ordering as changing what was agreed and Hindi version as new work.',
    visual: (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-6 rounded-[18px] border border-line bg-surface-raised p-4 sm:p-5 space-y-3.5 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-line">
              <span className="text-[13px] leading-[18px] font-medium text-ink">
                Scope v{exampleScope.version}
              </span>
              <span className="text-[12px] leading-[16px] text-ink-3">Locked</span>
            </div>

            <ul className="space-y-2 list-none p-0 m-0">
              {exampleScope.lockedItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2 text-[14px] leading-[20px] text-ink"
                >
                  <CheckSmallIcon size={14} className="text-ink shrink-0" />
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>

            <p className="text-[13px] leading-[19px] text-ink-2 pt-1">
              <span className="font-medium text-ink">Not agreed yet:</span>{' '}
              {exampleScope.notAgreedTopics.join(', ')}
            </p>
          </div>

          <pre className="rounded-[12px] border border-line bg-surface p-3.5 text-[12px] leading-[18px] text-ink-2 font-sans whitespace-pre-wrap break-words m-0">
            {exampleScope.chatPreviewStart}
          </pre>
        </div>

        <div className="lg:col-span-6 rounded-[18px] border border-line bg-surface-raised p-4 sm:p-5 space-y-3.5 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-line">
              <span className="text-[13px] leading-[18px] font-medium text-ink">
                Change check
              </span>
              <span className="text-[12px] leading-[16px] text-ink-3">
                Against v{exampleScope.version}
              </span>
            </div>

            <blockquote className="pl-3 border-l-2 border-line-strong text-[14px] leading-[21px] text-ink m-0">
              &ldquo;{exampleScope.checkMessage}&rdquo;
            </blockquote>
          </div>

          <ul className="space-y-2.5 list-none p-0 m-0">
            {exampleScope.results.map((res) => {
              const isChange = res.verdict === 'changes';
              return (
                <li
                  key={res.id}
                  className="rounded-[14px] border border-line-strong bg-surface p-3.5 space-y-1"
                >
                  <div className="flex items-center gap-2 text-[14px] leading-[20px] text-ink">
                    {isChange ? (
                      <svg
                        width={15}
                        height={15}
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                        className="shrink-0 text-ink"
                      >
                        <path
                          d="M2 7H14M2 10.5H14"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                        />
                      </svg>
                    ) : (
                      <svg
                        width={15}
                        height={15}
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                        className="shrink-0 text-ink"
                      >
                        <path
                          d="M3.5 11L8 5L12.5 11"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                    <span
                      className={`font-medium ${
                        isChange ? 'underline decoration-double underline-offset-4' : ''
                      }`}
                    >
                      {isChange ? 'Changes what was agreed' : 'New work'}:{' '}
                      {res.ask.replace(/^Add\s+(?:a\s+)?/i, '')}
                    </span>
                  </div>
                  {isChange && res.lockedQuote && (
                    <p className="pl-[23px] text-[13px] leading-[18px] text-ink-2">
                      You agreed: {res.lockedQuote}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    ),
  },
];

export function LandingFollowup() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    ensureGsapRegistered();
    const section = sectionRef.current;
    if (!section) return;

    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        const tiles = section.querySelectorAll('.followup-reveal');
        gsap.fromTo(
          tiles,
          { opacity: 0, y: 12 },
          {
            opacity: 1,
            y: 0,
            duration: 0.35,
            ease: 'power1.out',
            stagger: 0.06,
            scrollTrigger: {
              trigger: section,
              start: 'top 88%',
              once: true,
            },
          }
        );
      }, section);
      return () => ctx.revert();
    });

    return () => mm.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      id="after-the-first-reply"
      aria-labelledby="followup-section-title"
      className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-14 sm:py-16 lg:py-20 scroll-mt-[96px]"
    >
      <div className="border-t border-line pt-10 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-baseline">
        <h2
          id="followup-section-title"
          className="lg:col-span-6 type-display text-[32px] leading-[36px] sm:text-[40px] sm:leading-[44px] tracking-[-0.02em] text-ink"
        >
          The conversation does not stop at the first message
        </h2>
        <p className="lg:col-start-8 lg:col-span-5 text-[16px] leading-[24px] text-ink-2">
          Clients reply, change their minds and ask for more. BriefReady keeps up, and you stay in control.
        </p>
      </div>

      <div className="mt-10 lg:mt-12 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {FEATURE_TILES.map((tile, idx) => (
          <article
            key={tile.id}
            id={tile.id}
            className={`followup-reveal ${getTileSpanClass(
              FEATURE_TILES.length,
              idx
            )} rounded-[24px] border border-line bg-surface p-6 lg:p-8 flex flex-col justify-between gap-6 transition-colors duration-200 hover:border-line-strong scroll-mt-[96px]`}
          >
            <div className="flex flex-nowrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1 max-w-[680px]">
                <h3 className="text-[20px] leading-[26px] font-medium tracking-[-0.01em] text-ink">
                  {tile.title}
                </h3>
                <p className="mt-1.5 text-[15px] leading-[22px] text-ink-2">{tile.body}</p>
              </div>
              {tile.tag && (
                <span className="px-2.5 py-1 rounded-full border border-line-strong bg-surface-raised text-[12px] leading-[16px] font-medium text-ink-2 shrink-0 self-start">
                  {tile.tag}
                </span>
              )}
            </div>

            <p className="sr-only">{tile.srDescription}</p>
            <div aria-hidden="true">{tile.visual}</div>
          </article>
        ))}
      </div>
    </section>
  );
}
