import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ensureGsapRegistered, gsap, prefersReducedMotion, ScrollTrigger } from './gsapSetup.ts';

interface LandingMeetingProps {
  onTrySampleMeeting?: () => void;
}

type MeetingTabId = 'record' | 'online' | 'upload';

interface MeetingTabConfig {
  id: MeetingTabId;
  label: string;
  shortLabel: string;
  heading: string;
  detail: string;
  footnote: string;
}

const MEETING_TABS: MeetingTabConfig[] = [
  {
    id: 'record',
    label: 'Record live',
    shortLabel: 'Record',
    heading: 'Capture from your microphone',
    detail: 'Records speech directly in the browser at 32 kbps with a live level meter and pause or resume controls.',
    footnote: 'Auto-stops safely before the 3 MB / 10-minute limit.',
  },
  {
    id: 'online',
    label: 'Online meeting',
    shortLabel: 'Online',
    heading: 'Capture tab audio and your mic',
    detail: 'Mixes meeting tab audio with your echo-cancelled microphone. Audio only — screen video is never recorded.',
    footnote: 'Online capture works on desktop Chrome or Edge only.',
  },
  {
    id: 'upload',
    label: 'Upload audio',
    shortLabel: 'Upload',
    heading: 'Drop in an existing call recording',
    detail: 'Upload MP3, WAV, M4A, WEBM, or MP4 recordings up to 10 minutes and 3 MB to extract speaker segments.',
    footnote: 'Files are checked by audio signature before transcription.',
  },
];

interface SampleTranscriptRow {
  id: string;
  time: string;
  speaker: string;
  text: string;
  conflictAmount?: string;
}

const EXAMPLE_TRANSCRIPT: SampleTranscriptRow[] = [
  {
    id: 'm1',
    time: '00:00',
    speaker: 'Maya (Client)',
    text: 'Hi Arjun, thanks for joining.',
  },
  {
    id: 'm2',
    time: '00:02',
    speaker: 'Maya (Client)',
    text: 'We need a four-page website for Greenleaf Studio with Home, Work, About, and Contact.',
  },
  {
    id: 'm3',
    time: '00:12',
    speaker: 'Maya (Client)',
    text: 'Yes, our budget is $3,500 for the whole redesign.',
    conflictAmount: '$3,500',
  },
  {
    id: 'm4',
    time: '00:18',
    speaker: 'Maya (Client)',
    text: 'We want to launch by May 15 before the summer market.',
  },
  {
    id: 'm5',
    time: '00:26',
    speaker: 'Maya (Client)',
    text: 'Actually, after checking with my partner, our max budget is $3,200 instead.',
    conflictAmount: '$3,200',
  },
];

const WAVE_BARS = [
  0.28, 0.56, 0.42, 0.84, 0.62, 0.36, 0.92, 0.74, 0.46, 0.68,
  0.96, 0.54, 0.32, 0.78, 0.64, 0.44, 0.88, 0.52, 0.38, 0.72,
  0.60, 0.82, 0.48, 0.34,
];

function TabIcon({ id }: { id: MeetingTabId }) {
  if (id === 'record') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
        <rect x="5.5" y="2" width="5" height="7.5" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
        <path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2M5.75 14h4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'online') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
        <rect x="2" y="2.75" width="12" height="8.5" rx="1.75" stroke="currentColor" strokeWidth="1.4" />
        <path d="M5.5 13.75h5M8 11.25v2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M8 10.5V3M8 3L5.25 5.75M8 3l2.75 2.75M3 10.5v1.75A1.25 1.25 0 0 0 4.25 13.5h7.5A1.25 1.25 0 0 0 13 12.25V10.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function renderTranscriptText(row: SampleTranscriptRow, conflictHighlighted: boolean) {
  if (!row.conflictAmount) return row.text;
  const idx = row.text.indexOf(row.conflictAmount);
  if (idx === -1) return row.text;
  const before = row.text.slice(0, idx);
  const after = row.text.slice(idx + row.conflictAmount.length);
  return (
    <>
      {before}
      <mark
        className={`rounded-[5px] py-0.5 text-ink border transition-colors duration-300 ${
          conflictHighlighted
            ? 'px-1 bg-conflict-bg border-conflict-border underline decoration-conflict-border underline-offset-4'
            : 'px-0 bg-transparent border-transparent'
        }`}
      >
        {row.conflictAmount}
      </mark>
      {after}
    </>
  );
}

export function LandingMeeting({ onTrySampleMeeting }: LandingMeetingProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const waveTweensRef = useRef<gsap.core.Tween[]>([]);
  const [activeTab, setActiveTab] = useState<MeetingTabId>('record');
  const [isVisible, setIsVisible] = useState(false);
  const [conflictActive, setConflictActive] = useState(false);
  const tabPanelId = useId();
  const baseId = useId();

  const currentTab = MEETING_TABS.find((t) => t.id === activeTab) ?? MEETING_TABS[0];

  useEffect(() => {
    ensureGsapRegistered();
    const section = sectionRef.current;
    if (!section) return;

    const reduced = prefersReducedMotion();
    if (reduced) {
      setConflictActive(true);
      setIsVisible(true);
      return;
    }

    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        // Unique entrance: gentle horizontal slide for console chrome
        gsap.fromTo(
          '.meeting-header-in',
          { opacity: 0, y: 16 },
          {
            opacity: 1,
            y: 0,
            duration: 0.45,
            ease: 'power2.out',
            stagger: 0.08,
            scrollTrigger: {
              trigger: section,
              start: 'top 84%',
              once: true,
            },
          }
        );

        // Transcript sequential reveal + conflict highlight trigger
        const rows = section.querySelectorAll('.meeting-transcript-row');
        const seqTl = gsap.timeline({
          scrollTrigger: {
            trigger: '.meeting-console-stage',
            start: 'top 78%',
            once: true,
          },
          onComplete: () => {
            setConflictActive(true);
          },
        });

        seqTl
          .fromTo(
            rows,
            { opacity: 0, x: -12 },
            {
              opacity: 1,
              x: 0,
              duration: 0.36,
              ease: 'power2.out',
              stagger: 0.16,
            }
          )
          .fromTo(
            '.meeting-conflict-callout',
            { opacity: 0, y: 8 },
            {
              opacity: 1,
              y: 0,
              duration: 0.35,
              ease: 'power2.out',
              onStart: () => setConflictActive(true),
            },
            '+=0.15'
          );

        // Continuous waveform bars driven by transform: scaleY only, paused when off-screen
        const bars = section.querySelectorAll<HTMLElement>('.meeting-wave-bar');
        const tweens: gsap.core.Tween[] = [];
        bars.forEach((bar, i) => {
          const base = WAVE_BARS[i % WAVE_BARS.length];
          const peak = Math.min(1, base + 0.25);
          const trough = Math.max(0.16, base * 0.42);
          const tw = gsap.fromTo(
            bar,
            { scaleY: trough },
            {
              scaleY: peak,
              duration: 0.55 + (i % 5) * 0.11,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
              delay: (i % 6) * 0.08,
              paused: true,
            }
          );
          tweens.push(tw);
        });
        waveTweensRef.current = tweens;

        ScrollTrigger.create({
          trigger: section,
          start: 'top 95%',
          end: 'bottom 5%',
          onEnter: () => {
            setIsVisible(true);
            tweens.forEach((tw) => tw.play());
          },
          onEnterBack: () => {
            setIsVisible(true);
            tweens.forEach((tw) => tw.play());
          },
          onLeave: () => {
            setIsVisible(false);
            tweens.forEach((tw) => tw.pause());
          },
          onLeaveBack: () => {
            setIsVisible(false);
            tweens.forEach((tw) => tw.pause());
          },
        });
      }, section);

      return () => {
        waveTweensRef.current = [];
        ctx.revert();
      };
    });

    return () => mm.revert();
  }, []);

  // Subtle tab-switch emphasis when user changes mode
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const panel = sectionRef.current?.querySelector('.meeting-mode-detail');
    if (!panel) return;
    const tween = gsap.fromTo(
      panel,
      { opacity: 0, y: 6 },
      { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out' }
    );
    return () => {
      tween.kill();
    };
  }, [activeTab]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % MEETING_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + MEETING_TABS.length) % MEETING_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = MEETING_TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      setActiveTab(MEETING_TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const handleTrySample = () => {
    onTrySampleMeeting?.();
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  };

  return (
    <section
      ref={sectionRef}
      id="meeting-to-brief"
      aria-labelledby="meeting-section-title"
      className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-20 lg:py-24 scroll-mt-[96px]"
    >
      {/* Centered editorial header — distinct from Bento's split row */}
      <div className="border-t border-line pt-10 flex flex-col items-center text-center max-w-[680px] mx-auto">
        <span className="meeting-header-in text-[12px] leading-[16px] font-medium text-ink-3 tracking-[0.04em] uppercase">
          Example · Meeting audio
        </span>
        <h2
          id="meeting-section-title"
          className="meeting-header-in mt-3 type-display text-[32px] leading-[36px] sm:text-[42px] sm:leading-[46px] tracking-[-0.025em] text-ink"
        >
          From meeting to brief
        </h2>
        <p className="meeting-header-in mt-3 text-[16px] leading-[25px] text-ink-2">
          Turn a client kickoff call into speaker-labelled timestamps, ready for the same quote-readiness check — including changed numbers.
        </p>
      </div>

      {/* Centered horizontal mode switcher */}
      <div className="meeting-header-in mt-8 flex justify-center">
        <div
          role="tablist"
          aria-label="Meeting capture modes"
          className="inline-flex flex-wrap justify-center gap-1 rounded-[14px] border border-line bg-surface-sunk p-1 max-w-full"
        >
          {MEETING_TABS.map((tab, idx) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`${baseId}-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={tabPanelId}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 sm:px-4 rounded-[10px] text-[13px] sm:text-[14px] leading-[18px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                  selected
                    ? 'bg-surface text-ink border border-line-strong shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'bg-transparent text-ink-2 border border-transparent hover:text-ink'
                }`}
              >
                <TabIcon id={tab.id} />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Unified console stage */}
      <div
        id={tabPanelId}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeTab}`}
        className="meeting-console-stage mt-6 rounded-[24px] border border-line bg-surface overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left recorder / mode deck */}
          <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6 border-b lg:border-b-0 lg:border-r border-line bg-surface-raised">
            <div className="meeting-mode-detail space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-2 text-[13px] leading-[18px] font-medium text-ink">
                  <TabIcon id={currentTab.id} />
                  <span>{currentTab.label}</span>
                </span>
                <span className="type-mono-counter text-[12px] text-ink-3 tabular-nums">
                  {activeTab === 'online' ? 'Chrome / Edge' : 'Max 10 min · 3 MB'}
                </span>
              </div>

              <h3 className="text-[20px] leading-[26px] font-medium tracking-[-0.015em] text-ink">
                {currentTab.heading}
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-2">{currentTab.detail}</p>
            </div>

            {/* Waveform visualization (inline CSS bars, transform: scaleY only) */}
            <div className="rounded-[16px] border border-line bg-surface-sunk px-4 py-5 space-y-3">
              <div className="flex items-center justify-between gap-2 text-[12px] leading-[16px] text-ink-3">
                <span>
                  {activeTab === 'upload'
                    ? 'greenleaf-studio-kickoff-sample.wav'
                    : activeTab === 'online'
                    ? 'Tab audio + microphone'
                    : 'Microphone level'}
                </span>
                <span className="type-mono-counter text-[12px] tabular-nums">00:35</span>
              </div>

              <div
                aria-hidden="true"
                data-animating={isVisible ? 'true' : 'false'}
                className="flex items-center justify-between gap-[3px] sm:gap-1 h-12"
              >
                {WAVE_BARS.map((height, i) => (
                  <span
                    key={i}
                    className={`meeting-wave-bar block flex-1 h-full rounded-full origin-center ${
                      i >= 18 && conflictActive ? 'bg-conflict' : 'bg-ink'
                    }`}
                    style={{
                      opacity: activeTab === 'upload' ? 0.55 + (height * 0.45) : 0.35 + (height * 0.65),
                      transform: `scaleY(${height})`,
                    }}
                  />
                ))}
              </div>
              <p className="text-[12px] leading-[17px] text-ink-3">{currentTab.footnote}</p>
            </div>

            {/* Real app requirements — plain rows, no pill clutter */}
            <div className="space-y-2.5 pt-2 border-t border-line text-[13px] leading-[19px] text-ink-2">
              <div className="flex items-start gap-2.5">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 mt-0.5 text-confirmed">
                  <rect x="2.5" y="2.5" width="11" height="11" rx="3" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M5.25 8.1L7.1 9.95L10.9 6.15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Participant consent required before recording or transcribing.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 mt-0.5 text-ink-3">
                  <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M8 5v3.25l2 1.25" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Limit: 10 minutes / 3 MB (MP3, WAV, M4A, WEBM, MP4).</span>
              </div>
              <div className="flex items-start gap-2.5">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 mt-0.5 text-ink-3">
                  <rect x="2" y="2.75" width="12" height="8.5" rx="1.75" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M5.5 13.75h5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
                <span>Online capture on desktop Chrome or Edge only.</span>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={handleTrySample}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] leading-[20px] font-medium transition-opacity duration-150 hover:opacity-90 cursor-pointer whitespace-nowrap w-full sm:w-auto"
              >
                <span>Try sample meeting</span>
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
                  <path d="M3.5 8h9M9 4.5L12.5 8 9 11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
          </div>

          {/* Right timed transcript feed */}
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5">
            <div className="flex items-baseline justify-between gap-3 flex-wrap pb-3 border-b border-line">
              <span className="text-[13px] leading-[18px] font-medium text-ink">
                Transcript preview · Greenleaf Studio (example)
              </span>
              <span className="type-mono-counter text-[12px] text-ink-3 tabular-nums">
                5 of 10 segments
              </span>
            </div>

            <ol className="space-y-3 list-none p-0 m-0">
              {EXAMPLE_TRANSCRIPT.map((row) => {
                const isConflictRow = Boolean(row.conflictAmount);
                return (
                  <li
                    key={row.id}
                    className={`meeting-transcript-row rounded-[14px] border px-4 py-3 transition-colors duration-300 ${
                      isConflictRow && conflictActive
                        ? 'border-conflict-border bg-conflict-bg/40'
                        : 'border-line bg-surface-raised'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 flex-wrap mb-1">
                      <span className="type-mono-counter text-[12px] text-ink-3 tabular-nums">
                        {row.time}
                      </span>
                      <span className="text-[13px] leading-[18px] font-medium text-ink">
                        {row.speaker}
                      </span>
                    </div>
                    <p className="text-[14px] leading-[22px] text-ink-2 break-words">
                      {renderTranscriptText(row, conflictActive)}
                    </p>
                  </li>
                );
              })}
            </ol>

            {/* Conflict detection callout */}
            <div className="meeting-conflict-callout rounded-[16px] border border-conflict-border bg-conflict-bg p-4 flex items-start gap-3">
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="shrink-0 mt-0.5 text-conflict"
              >
                <path
                  d="M2.5 5.5h8.5l-2-2M13.5 10.5H5l2 2"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="min-w-0 space-y-0.5">
                <p className="text-[13px] leading-[18px] font-medium text-ink">
                  Conflict flagged: budget changed during the call
                </p>
                <p className="text-[13px] leading-[19px] text-ink-2 tabular-nums">
                  At 00:12 Maya stated $3,500, then at 00:26 updated the max budget to $3,200. Both quotes are kept so you can confirm which figure applies.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default LandingMeeting;
