import { useEffect, useRef } from 'react';
import { ensureGsapRegistered, gsap } from './gsapSetup.ts';
import {
  ExampleBriefCard,
  ExampleChatPreview,
  ExampleMarkedPaper,
  ExampleQuestionList,
} from './ExampleVisuals.tsx';

export function LandingBento() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    ensureGsapRegistered();
    const section = sectionRef.current;
    if (!section) return;

    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        const tiles = section.querySelectorAll('.bento-reveal');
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
      id="what-you-get"
      aria-labelledby="bento-section-title"
      className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 pt-8 sm:pt-10 lg:pt-10 pb-16 sm:pb-[88px] lg:pb-20 scroll-mt-[96px]"
    >
      <div className="border-t border-line pt-10 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-baseline">
        <h2
          id="bento-section-title"
          className="lg:col-span-6 type-display text-[32px] leading-[36px] sm:text-[40px] sm:leading-[44px] tracking-[-0.02em] text-ink"
        >
          Four things from the same message
        </h2>
        <p className="lg:col-start-8 lg:col-span-5 text-[16px] leading-[24px] text-ink-2">
          Everything below is generated from the request itself, and nothing is added from outside it.
        </p>
      </div>

      {/* Row 1: 7 + 5 columns | Row 2: 5 + 7 columns */}
      <div className="mt-10 lg:mt-12 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Tile A (7) */}
        <article className="bento-reveal lg:col-span-7 rounded-[24px] border border-line bg-surface p-6 lg:p-8 flex flex-col justify-between gap-5 transition-colors duration-200 hover:border-line-strong">
          <div>
            <h3 className="text-[20px] leading-[26px] font-medium tracking-[-0.01em] text-ink">
              Your client&apos;s words, marked in place.
            </h3>
            <p className="mt-1.5 text-[15px] leading-[22px] text-ink-2">
              Hover a mark to see why it is stated or vague.
            </p>
          </div>
          <p className="sr-only">
            Example bakery request showing inline confirmed and unclear marks with an open tooltip explaining why ASAP is unclear.
          </p>
          <div aria-hidden="true">
            <ExampleMarkedPaper showMarks showTooltip />
          </div>
        </article>

        {/* Tile B (5) */}
        <article className="bento-reveal lg:col-span-5 rounded-[24px] border border-line bg-surface p-6 lg:p-8 flex flex-col justify-between gap-5 transition-colors duration-200 hover:border-line-strong">
          <div>
            <h3 className="text-[20px] leading-[26px] font-medium tracking-[-0.01em] text-ink">
              A brief with no guesses.
            </h3>
            <p className="mt-1.5 text-[15px] leading-[22px] text-ink-2">
              Anything the client did not state reads &quot;To be confirmed&quot;.
            </p>
          </div>
          <p className="sr-only">
            Example project brief fields showing stated project type and pages alongside Deadline and Budget marked To be confirmed.
          </p>
          <div aria-hidden="true">
            <ExampleBriefCard />
          </div>
        </article>

        {/* Tile C (5) */}
        <article className="bento-reveal lg:col-span-5 rounded-[24px] border border-line bg-surface p-6 lg:p-8 flex flex-col justify-between gap-5 transition-colors duration-200 hover:border-line-strong">
          <div>
            <h3 className="text-[20px] leading-[26px] font-medium tracking-[-0.01em] text-ink">
              Questions ranked by what they change.
            </h3>
            <p className="mt-1.5 text-[15px] leading-[22px] text-ink-2">
              Price and deadline come first, preferences last.
            </p>
          </div>
          <p className="sr-only">
            Example list of three ranked client questions labeled Priority 1, Priority 2, and Priority 3.
          </p>
          <div aria-hidden="true">
            <ExampleQuestionList count={3} />
          </div>
        </article>

        {/* Tile D (7) */}
        <article className="bento-reveal lg:col-span-7 rounded-[24px] border border-line bg-surface p-6 lg:p-8 flex flex-col justify-between gap-5 transition-colors duration-200 hover:border-line-strong">
          <div>
            <h3 className="text-[20px] leading-[26px] font-medium tracking-[-0.01em] text-ink">
              Send it where the conversation already is.
            </h3>
            <p className="mt-1.5 text-[15px] leading-[22px] text-ink-2">
              Copy as chat, email or Markdown.
            </p>
          </div>
          <p className="sr-only">
            Example chat message preview with Chat and Email toggle, Copy message button, and WhatsApp link.
          </p>
          <div aria-hidden="true">
            <ExampleChatPreview />
          </div>
        </article>
      </div>
    </section>
  );
}
