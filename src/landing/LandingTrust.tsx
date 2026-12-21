import { useEffect, useRef } from 'react';
import { ensureGsapRegistered, gsap } from './gsapSetup.ts';

const TRUST_ROWS = [
  {
    num: '01',
    title: 'Quotes are checked by code.',
    body: 'After the model answers, the server looks for each quoted phrase in your original text. If it is not there, the point cannot be Confirmed.',
  },
  {
    num: '02',
    title: 'The brief stays inside the evidence.',
    body: 'It is assembled only from verified points. Everything else is marked "To be confirmed".',
  },
  {
    num: '03',
    title: 'You have the last word.',
    body: 'Change any status, edit any line, or add your own. Any lines you edit are clearly marked as yours.',
  },
];

export function LandingTrust() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    ensureGsapRegistered();
    const section = sectionRef.current;
    if (!section) return;

    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        const paths = section.querySelectorAll<SVGElement>('.trust-draw');
        paths.forEach((el) => {
          const geometry = el as SVGGeometryElement;
          if (typeof geometry.getTotalLength === 'function') {
            const len = geometry.getTotalLength();
            gsap.set(el, { strokeDasharray: len, strokeDashoffset: len });
          }
        });

        gsap.to(paths, {
          strokeDashoffset: 0,
          duration: 0.6,
          ease: 'power1.out',
          stagger: 0.06,
          scrollTrigger: {
            trigger: section,
            start: 'top 82%',
            once: true,
          },
        });

        const rows = section.querySelectorAll('.trust-row');
        gsap.fromTo(
          rows,
          { opacity: 0, y: 12 },
          {
            opacity: 1,
            y: 0,
            duration: 0.35,
            ease: 'power1.out',
            stagger: 0.06,
            scrollTrigger: {
              trigger: section,
              start: 'top 82%',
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
      id="trust"
      aria-labelledby="trust-section-title"
      className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-[88px] lg:py-20 scroll-mt-[96px]"
    >
      <div className="border-t border-line pt-10 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-baseline">
        <h2
          id="trust-section-title"
          className="lg:col-span-6 type-display text-[32px] leading-[36px] sm:text-[40px] sm:leading-[44px] tracking-[-0.02em] text-ink"
        >
          It only writes what the client wrote
        </h2>
        <p className="lg:col-start-8 lg:col-span-5 text-[16px] leading-[24px] text-ink-2">
          A language model reads the message. Ordinary code checks its work.
        </p>
      </div>

      <div className="mt-10 lg:mt-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-6 items-start">
        {/* Left cols 1-6: Hand-built SVG flow diagram in currentColor 1.5px */}
        <div className="lg:col-span-6">
          <div className="card-surface rounded-[24px] p-6 sm:p-8 aspect-[16/10] flex items-center justify-center">
            <p className="sr-only">
              Diagram: Client message goes to Model reads it, then into a decision diamond asking if the quote is found in the original. Yes means it can be Confirmed. No means it becomes Unclear.
            </p>
            <svg
              aria-hidden="true"
              viewBox="0 0 540 300"
              fill="none"
              className="w-full h-full text-ink"
            >
              {/* Client message box */}
              <rect
                className="trust-draw"
                x="16"
                y="112"
                width="126"
                height="52"
                rx="14"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <text
                x="79"
                y="143"
                textAnchor="middle"
                fill="currentColor"
                className="text-[13px] font-sans"
              >
                Client message
              </text>

              {/* Arrow 1 */}
              <path
                className="trust-draw"
                d="M142 138 H172"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                className="trust-draw"
                d="M166 132 L173 138 L166 144"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Model reads it box */}
              <rect
                className="trust-draw"
                x="176"
                y="112"
                width="120"
                height="52"
                rx="14"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <text
                x="236"
                y="143"
                textAnchor="middle"
                fill="currentColor"
                className="text-[13px] font-sans"
              >
                Model reads it
              </text>

              {/* Arrow 2 */}
              <path
                className="trust-draw"
                d="M296 138 H326"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                className="trust-draw"
                d="M320 132 L327 138 L320 144"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Decision diamond */}
              <polygon
                className="trust-draw"
                points="414,66 504,138 414,210 324,138"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <text
                x="414"
                y="133"
                textAnchor="middle"
                fill="currentColor"
                className="text-[13px] font-sans"
              >
                Quote found
              </text>
              <text
                x="414"
                y="150"
                textAnchor="middle"
                fill="currentColor"
                className="text-[13px] font-sans"
              >
                in the original?
              </text>

              {/* Top exit: Yes */}
              <path
                className="trust-draw"
                d="M414 66 V40"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                className="trust-draw"
                d="M408 46 L414 39 L420 46"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <text
                x="414"
                y="24"
                textAnchor="middle"
                fill="currentColor"
                className="text-[13px] font-sans font-medium"
              >
                Yes: can be Confirmed
              </text>

              {/* Bottom exit: No */}
              <path
                className="trust-draw"
                d="M414 210 V238"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                className="trust-draw"
                d="M408 232 L414 239 L420 232"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <text
                x="414"
                y="264"
                textAnchor="middle"
                fill="currentColor"
                className="text-[13px] font-sans"
              >
                No: becomes Unclear
              </text>
            </svg>
          </div>
        </div>

        {/* Right cols 8-12: Three numbered rows separated by hairlines */}
        <div className="lg:col-start-8 lg:col-span-5 flex flex-col justify-between">
          <ol className="divide-y divide-line border-t border-b border-line">
            {TRUST_ROWS.map((row) => (
              <li key={row.num} className="trust-row py-5 flex items-start gap-4">
                <span className="type-mono-counter text-ink-3 pt-0.5 shrink-0">
                  {row.num}
                </span>
                <div className="space-y-1">
                  <h3 className="text-[16px] leading-[22px] font-medium text-ink">
                    {row.title}
                  </h3>
                  <p className="text-[14px] leading-[21px] text-ink-2">
                    {row.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <p className="mt-5 text-[13px] leading-[20px] text-ink-3">
            Request text is sent to the Gemini API to be reviewed. BriefReady does not store it.
          </p>
        </div>
      </div>
    </section>
  );
}
