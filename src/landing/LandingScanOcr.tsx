import { useEffect, useRef, useState } from 'react';
import { ensureGsapRegistered, gsap, prefersReducedMotion, ScrollTrigger } from './gsapSetup.ts';

interface LandingScanOcrProps {
  onTrySampleScan?: () => void;
}

interface FileCardSpec {
  ext: string;
  route: 'browser' | 'gemini';
  note: string;
  offsetX: number;
  offsetY: number;
  rotate: number;
}

const FILE_CARDS: FileCardSpec[] = [
  { ext: 'PDF', route: 'browser', note: 'Text / Scan', offsetX: -34, offsetY: -18, rotate: -5 },
  { ext: 'DOCX', route: 'browser', note: 'Browser', offsetX: -18, offsetY: -28, rotate: -2 },
  { ext: 'TXT', route: 'browser', note: 'Browser', offsetX: -4, offsetY: -20, rotate: 2 },
  { ext: 'MD', route: 'browser', note: 'Browser', offsetX: 8, offsetY: -30, rotate: -3 },
  { ext: 'JPG', route: 'gemini', note: 'Scan', offsetX: 22, offsetY: -16, rotate: 4 },
  { ext: 'PNG', route: 'gemini', note: 'Scan', offsetX: 36, offsetY: -26, rotate: 6 },
];

interface ScanLineSpec {
  id: string;
  lineNum: number;
  text: string;
  uncertain?: boolean;
  note?: string;
}

const EXAMPLE_SCAN_LINES: ScanLineSpec[] = [
  {
    id: 's1',
    lineNum: 1,
    text: 'Client: Harborview Bakery (fictional sample)',
  },
  {
    id: 's2',
    lineNum: 2,
    text: 'We need a 5-page website with Home, Menu, Catering, About, Contact.',
  },
  {
    id: 's3',
    lineNum: 3,
    text: 'Include an online catering enquiry form for orders.',
  },
  {
    id: 's4',
    lineNum: 4,
    text: 'Estimated budget is around Rs. [unclear] including domain setup.',
    uncertain: true,
    note: 'Handwritten figure is smudged and cannot be read safely.',
  },
  {
    id: 's5',
    lineNum: 5,
    text: 'Customers should preferably see allergen labels on menu items.',
  },
];

export function LandingScanOcr({ onTrySampleScan }: LandingScanOcrProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [flaggedReady, setFlaggedReady] = useState(false);

  useEffect(() => {
    ensureGsapRegistered();
    const section = sectionRef.current;
    if (!section) return;

    if (prefersReducedMotion()) {
      setFlaggedReady(true);
      return;
    }

    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        // Editorial text entrance from left
        gsap.fromTo(
          '.scan-copy-in',
          { opacity: 0, y: 14 },
          {
            opacity: 1,
            y: 0,
            duration: 0.42,
            ease: 'power2.out',
            stagger: 0.08,
            scrollTrigger: {
              trigger: section,
              start: 'top 82%',
              once: true,
            },
          }
        );

        // Unique animation 1: 6 file cards slide into the drop zone
        const cards = section.querySelectorAll<HTMLElement>('.scan-file-card');
        cards.forEach((card, idx) => {
          const spec = FILE_CARDS[idx];
          gsap.fromTo(
            card,
            {
              opacity: 0,
              x: spec.offsetX,
              y: spec.offsetY,
              rotation: spec.rotate,
            },
            {
              opacity: 1,
              x: 0,
              y: 0,
              rotation: 0,
              duration: 0.5,
              ease: 'power3.out',
              delay: idx * 0.07,
              scrollTrigger: {
                trigger: '.scan-drop-zone',
                start: 'top 85%',
                once: true,
              },
            }
          );
        });

        // Unique animation 2: scan line passes down the page while text lines appear
        const page = section.querySelector<HTMLElement>('.scan-document-page');
        const beam = section.querySelector<HTMLElement>('.scan-beam');
        const textLines = section.querySelectorAll<HTMLElement>('.scan-doc-line');

        if (page && beam) {
          let isInView = true;
          const loopTween = gsap.timeline({
            repeat: -1,
            repeatDelay: 1.5,
            paused: true,
          });
          loopTween
            .fromTo(
              beam,
              { yPercent: -10, opacity: 0 },
              { yPercent: 15, opacity: 0.85, duration: 0.28, ease: 'power1.out' }
            )
            .to(beam, { yPercent: 255, duration: 1.9, ease: 'power1.inOut' })
            .to(beam, { opacity: 0, duration: 0.28, ease: 'power1.out' });

          const passTl = gsap.timeline({
            scrollTrigger: {
              trigger: page,
              start: 'top 80%',
              once: true,
            },
            onComplete: () => {
              if (isInView) loopTween.play();
            },
          });

          passTl
            .fromTo(
              beam,
              { yPercent: -10, opacity: 0 },
              { opacity: 1, duration: 0.16, ease: 'power1.out' }
            )
            .to(beam, { yPercent: 260, duration: 1.55, ease: 'power1.inOut' })
            .to(beam, { opacity: 0, duration: 0.25, ease: 'power1.out' });

          gsap.fromTo(
            textLines,
            { opacity: 0.18, y: 5 },
            {
              opacity: 1,
              y: 0,
              duration: 0.34,
              ease: 'power2.out',
              stagger: 0.19,
              delay: 0.12,
              scrollTrigger: {
                trigger: page,
                start: 'top 80%',
                once: true,
              },
              onComplete: () => setFlaggedReady(true),
            }
          );

          ScrollTrigger.create({
            trigger: section,
            start: 'top 90%',
            end: 'bottom 10%',
            onEnter: () => {
              isInView = true;
              if (passTl.progress() === 1) loopTween.play();
            },
            onEnterBack: () => {
              isInView = true;
              if (passTl.progress() === 1) loopTween.play();
            },
            onLeave: () => {
              isInView = false;
              loopTween.pause();
            },
            onLeaveBack: () => {
              isInView = false;
              loopTween.pause();
            },
          });
        }
      }, section);

      return () => ctx.revert();
    });

    return () => mm.revert();
  }, []);

  const handleTrySample = () => {
    onTrySampleScan?.();
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  };

  return (
    <section
      ref={sectionRef}
      id="drop-file-or-scan"
      aria-labelledby="scan-section-title"
      className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-20 lg:py-24 scroll-mt-[96px]"
    >
      <div className="border-t border-line pt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left editorial column (5 cols) — asymmetric side-by-side layout */}
        <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-[112px]">
          <div className="space-y-3">
            <span className="scan-copy-in inline-block text-[12px] leading-[16px] font-medium text-ink-3 tracking-[0.04em] uppercase">
              Example · Documents &amp; scans
            </span>
            <h2
              id="scan-section-title"
              className="scan-copy-in type-display text-[32px] leading-[36px] sm:text-[42px] sm:leading-[46px] tracking-[-0.025em] text-ink"
            >
              Drop in a file or a scan
            </h2>
            <p className="scan-copy-in text-[16px] leading-[25px] text-ink-2">
              Attach a typed brief, a Word file, or a phone photo of handwritten notes. Blurry or smudged lines stop at Quick check instead of being guessed.
            </p>
          </div>

          {/* Two clear processing paths */}
          <div className="scan-copy-in space-y-3 border-t border-line pt-5">
            <div className="rounded-[16px] border border-line bg-surface p-4 space-y-1">
              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <h3 className="text-[14px] leading-[20px] font-medium text-ink">
                  Text documents
                </h3>
                <span className="type-mono-counter text-[12px] text-ink-3 tabular-nums">
                  Up to 5 MB
                </span>
              </div>
              <p className="text-[13px] leading-[19px] text-ink-2">
                PDF, DOCX, TXT, and MD files with selectable text are read in the browser.
              </p>
            </div>

            <div className="rounded-[16px] border border-line bg-surface p-4 space-y-1">
              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <h3 className="text-[14px] leading-[20px] font-medium text-ink">
                  Scans and images
                </h3>
                <span className="type-mono-counter text-[12px] text-ink-3 tabular-nums">
                  Up to 3 MB
                </span>
              </div>
              <p className="text-[13px] leading-[19px] text-ink-2">
                Scanned PDF, JPG, and PNG files are sent to Gemini for reading, and unclear lines are flagged for Quick check.
              </p>
            </div>
          </div>

          <div className="scan-copy-in pt-1">
            <button
              type="button"
              onClick={handleTrySample}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] leading-[20px] font-medium transition-opacity duration-150 hover:opacity-90 cursor-pointer whitespace-nowrap w-full sm:w-auto"
            >
              <span>Try sample scan</span>
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
                <path d="M3.5 8h9M9 4.5L12.5 8 9 11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        {/* Right drop-zone + animated scanner stage (7 cols) */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          {/* Drop zone with sliding file type cards */}
          <div className="scan-drop-zone rounded-[22px] border border-dashed border-line-strong bg-surface-sunk p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
              <span className="inline-flex items-center gap-2 text-[13px] leading-[18px] font-medium text-ink">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 text-ink-2">
                  <path d="M8 10.5V3M8 3L5.25 5.75M8 3l2.75 2.75M3 11v1.5A1.25 1.25 0 0 0 4.25 13.75h7.5A1.25 1.25 0 0 0 13 12.5V11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Drop zone</span>
              </span>
              <span className="text-[12px] leading-[16px] text-ink-3">
                6 supported formats
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {FILE_CARDS.map((card) => (
                <div
                  key={card.ext}
                  className="scan-file-card rounded-[12px] border border-line bg-surface px-2.5 py-3 flex flex-col items-center text-center gap-1.5"
                >
                  <svg width="20" height="22" viewBox="0 0 20 22" fill="none" aria-hidden="true" className="text-ink-2">
                    <path d="M3.5 2.75A1.25 1.25 0 0 1 4.75 1.5h7.5l4.25 4.25v13.5a1.25 1.25 0 0 1-1.25 1.25H4.75a1.25 1.25 0 0 1-1.25-1.25V2.75Z" stroke="currentColor" strokeWidth="1.35" />
                    <path d="M12 1.75v4.25h4.25" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
                  </svg>
                  <span className="type-mono-counter text-[12px] leading-[15px] font-medium text-ink">
                    {card.ext}
                  </span>
                  <span className="text-[11px] leading-[13px] text-ink-3">
                    {card.note}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Animated scanned document preview matching Harborview Bakery sample */}
          <div className="scan-document-page relative rounded-[22px] border border-line bg-paper p-5 sm:p-7 overflow-hidden">
            {/* Scan line overlay (transform: translateY only, GPU-friendly) */}
            <div
              aria-hidden="true"
              className="scan-beam pointer-events-none absolute inset-x-0 top-0 h-20 opacity-0"
              style={{
                background:
                  'linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--text) 7%, transparent) 78%, color-mix(in srgb, var(--status-unclear) 45%, transparent) 100%)',
                borderBottom: '1.5px solid var(--status-unclear)',
              }}
            />

            <div className="flex items-baseline justify-between gap-2 flex-wrap pb-3.5 border-b border-line mb-4">
              <div className="min-w-0">
                <span className="text-[13px] leading-[18px] font-medium text-ink block truncate">
                  harborview-bakery-scan-sample.pdf
                </span>
                <span className="text-[12px] leading-[16px] text-ink-3">
                  Page 1 of 2 · Fictional example scan
                </span>
              </div>
              <span className="type-mono-counter text-[12px] text-unclear tabular-nums">
                1 line flagged
              </span>
            </div>

            <ol className="space-y-2.5 list-none p-0 m-0 relative z-10">
              {EXAMPLE_SCAN_LINES.map((line) => (
                <li
                  key={line.id}
                  className={`scan-doc-line rounded-[12px] px-3.5 py-2.5 border transition-colors duration-300 ${
                    line.uncertain && flaggedReady
                      ? 'border-unclear-border bg-unclear-bg'
                      : 'border-transparent bg-transparent'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span className="type-mono-counter text-[11px] leading-[21px] text-ink-3 tabular-nums shrink-0 w-4 text-right">
                      {line.lineNum}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[14px] leading-[21px] text-ink break-words">
                        {line.text}
                      </p>
                      {line.uncertain && line.note && (
                        <div className="flex items-start gap-1.5 text-[12px] leading-[17px] text-unclear">
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 16 16"
                            fill="none"
                            aria-hidden="true"
                            className="shrink-0 mt-0.5"
                          >
                            <path
                              d="M8 2.25 14 13H2L8 2.25Z"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M8 6.25v3M8 11h.01"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              strokeLinecap="round"
                            />
                          </svg>
                          <span>
                            Quick check: {line.note}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

export default LandingScanOcr;
