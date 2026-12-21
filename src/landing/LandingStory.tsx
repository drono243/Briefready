import { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { ensureGsapRegistered, gsap, prefersReducedMotion, ScrollTrigger } from './gsapSetup.ts';
import {
  ExampleBriefCard,
  ExampleMarkedPaper,
  ExampleQuestionList,
  ExampleTag,
  ExampleVerdictLine,
  EXAMPLE_SEGMENTS,
} from './ExampleVisuals.tsx';

const STORY_STEPS = [
  {
    id: 0,
    title: 'Paste it as it arrived.',
    body: 'A chat message, an email or a marketplace post. No template, and nothing for the client to fill in.',
    progressTarget: 0.14,
  },
  {
    id: 1,
    title: 'Every point gets a mark.',
    body: "Stated, vague or never decided. Stated and vague points keep the client's own words as evidence.",
    progressTarget: 0.52,
  },
  {
    id: 2,
    title: 'Get your brief and questions.',
    body: 'A brief built only from what was stated, a checklist, and the questions to send, ranked by their impact on your price and deadline.',
    progressTarget: 0.9,
  },
];

export function LandingStory() {
  const sectionRef = useRef<HTMLElement>(null);
  const railFillRef = useRef<HTMLDivElement>(null);
  const paperLayerRef = useRef<HTMLDivElement>(null);
  const markOverlayRef = useRef<HTMLDivElement>(null);
  const verdictRef = useRef<HTMLDivElement>(null);
  const briefRef = useRef<HTMLDivElement>(null);
  const questionsRef = useRef<HTMLDivElement>(null);
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    ensureGsapRegistered();
    const section = sectionRef.current;
    if (!section) return;

    const mm = gsap.matchMedia();

    mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        if (railFillRef.current) {
          gsap.set(railFillRef.current, { scaleY: 0, transformOrigin: 'top center' });
        }
        if (markOverlayRef.current) {
          gsap.set(markOverlayRef.current, { opacity: 0 });
        }
        if (verdictRef.current) {
          gsap.set(verdictRef.current, { opacity: 0, y: 8 });
        }
        if (paperLayerRef.current) {
          gsap.set(paperLayerRef.current, { x: 0, scale: 1 });
        }
        if (briefRef.current) {
          gsap.set(briefRef.current, { opacity: 0, x: 24 });
        }
        if (questionsRef.current) {
          gsap.set(questionsRef.current, { opacity: 0, y: 12 });
        }

        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: section,
            start: 'top top',
            end: 'bottom bottom',
            scrub: 0.4,
            onUpdate: (self) => {
              const p = self.progress;
              const nextStep = p < 0.33 ? 0 : p < 0.66 ? 1 : 2;
              setActiveStep((prev) => (prev === nextStep ? prev : nextStep));
            },
          },
        });

        // Rail fills smoothly across full timeline (0 -> 1).
        if (railFillRef.current) {
          tl.to(railFillRef.current, { scaleY: 1, duration: 1, ease: 'none' }, 0);
        }

        // 0.33 to 0.66: marks draw in + verdict line appears.
        const markLines = markOverlayRef.current?.querySelectorAll<SVGPathElement>('.story-mark-line');
        if (markOverlayRef.current) {
          tl.to(markOverlayRef.current, { opacity: 1, duration: 0.14, ease: 'power1.out' }, 0.32);
        }
        if (markLines && markLines.length > 0) {
          markLines.forEach((line) => {
            const len = line.getTotalLength();
            gsap.set(line, { strokeDasharray: len, strokeDashoffset: len });
          });
          tl.to(
            markLines,
            { strokeDashoffset: 0, duration: 0.2, stagger: 0.015, ease: 'power1.out' },
            0.34
          );
        }
        if (verdictRef.current) {
          tl.to(verdictRef.current, { opacity: 1, y: 0, duration: 0.12, ease: 'power1.out' }, 0.52);
        }

        // 0.66 to 1: paper shifts left 16px and scales to 0.97; brief slides in from right 24px; questions fade in.
        if (paperLayerRef.current) {
          tl.to(
            paperLayerRef.current,
            { x: -16, scale: 0.97, duration: 0.28, ease: 'power1.out' },
            0.66
          );
        }
        if (briefRef.current) {
          tl.to(briefRef.current, { opacity: 1, x: 0, duration: 0.24, ease: 'power1.out' }, 0.68);
        }
        if (questionsRef.current) {
          tl.to(questionsRef.current, { opacity: 1, y: 0, duration: 0.2, ease: 'power1.out' }, 0.78);
        }
      }, section);

      return () => ctx.revert();
    });

    // Reduced motion or mobile/tablet: final states visible immediately.
    mm.add('(prefers-reduced-motion: reduce)', () => {
      setActiveStep(2);
      if (railFillRef.current) gsap.set(railFillRef.current, { scaleY: 1 });
      if (markOverlayRef.current) gsap.set(markOverlayRef.current, { opacity: 1 });
      if (verdictRef.current) gsap.set(verdictRef.current, { opacity: 1, y: 0 });
      if (paperLayerRef.current) gsap.set(paperLayerRef.current, { x: -16, scale: 0.97 });
      if (briefRef.current) gsap.set(briefRef.current, { opacity: 1, x: 0 });
      if (questionsRef.current) gsap.set(questionsRef.current, { opacity: 1, y: 0 });
    });

    return () => {
      mm.revert();
      ScrollTrigger.getAll().forEach((st) => {
        if (st.trigger === section) st.kill();
      });
    };
  }, []);

  const handleStepClick = (progressTarget: number) => {
    const section = sectionRef.current;
    if (!section) return;
    const rect = section.getBoundingClientRect();
    const sectionTop = rect.top + window.scrollY;
    const scrollable = Math.max(0, section.offsetHeight - window.innerHeight);
    const targetY = sectionTop + scrollable * progressTarget;
    window.scrollTo({
      top: targetY,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  };

  const handleSkipToTool = () => {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  };

  return (
    <section
      ref={sectionRef}
      id="how-it-works"
      className="relative w-full lg:h-[140vh] scroll-mt-[96px]"
    >
      {/* Desktop: sticky container inside 140vh outer section (no GSAP pin) */}
      <div className="hidden lg:block lg:sticky lg:top-[96px] lg:h-[calc(100vh-120px)]">
        <div className="w-full h-full max-w-[1280px] mx-auto px-12 flex flex-col justify-between">
          <div className="w-full">
            <div className="border-t border-line pt-10 grid grid-cols-12 gap-6 items-baseline">
              <h2 className="col-span-6 type-display text-[40px] leading-[44px] tracking-[-0.02em] text-ink">
                What happens to one message
              </h2>
              <p className="col-start-8 col-span-5 text-[16px] leading-[24px] text-ink-2">
                Take a real request. This is what BriefReady does with it, in three steps.
              </p>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-12 gap-6 items-center flex-1 min-h-0">
            {/* Left cols 1-5: 3 vertical step buttons with 2px progress rail */}
            <div className="col-span-5 space-y-6">
              <div className="relative pl-6">
                <div
                  aria-hidden="true"
                  className="absolute left-0 top-1 bottom-1 w-[2px] rounded-full bg-line overflow-hidden"
                >
                  <div
                    ref={railFillRef}
                    className="w-full h-full bg-ink origin-top"
                  />
                </div>

                <div className="space-y-6">
                  {STORY_STEPS.map((step) => {
                    const isActive = activeStep === step.id;
                    return (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => handleStepClick(step.progressTarget)}
                        aria-current={isActive ? 'step' : undefined}
                        className="block w-full text-left cursor-pointer rounded-[12px] py-1 transition-colors duration-200"
                      >
                        <p
                          className={`text-[18px] leading-[24px] font-medium transition-colors duration-200 ${
                            isActive ? 'text-ink' : 'text-ink-3'
                          }`}
                        >
                          {step.title}
                        </p>
                        <p
                          className={`mt-1.5 text-[14px] leading-[21px] transition-colors duration-200 ${
                            isActive ? 'text-ink-2' : 'text-ink-3'
                          }`}
                        >
                          {step.body}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={handleSkipToTool}
                  className="min-h-[42px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] leading-[20px] font-medium inline-flex items-center gap-2 hover:opacity-90 transition-opacity duration-200 cursor-pointer"
                >
                  <ArrowUp size={15} strokeWidth={1.75} aria-hidden="true" />
                  <span>Try the tool</span>
                </button>
              </div>
            </div>

            {/* Right cols 6-12: Scroll-driven stage card */}
            <div className="col-span-7">
              <div className="card-surface rounded-[24px] p-8 aspect-[16/10] max-h-[520px] w-full flex flex-col justify-between overflow-hidden">
                <p className="sr-only">
                  Example review of the bakery request showing how BriefReady marks stated and vague phrases, displays the verdict, builds a brief with unresolved fields set to To be confirmed, and ranks client questions.
                </p>

                <div
                  aria-hidden="true"
                  className="relative flex-1 grid grid-cols-12 gap-4 items-center"
                >
                  {/* Paper layer with plain text + mark overlay */}
                  <div ref={paperLayerRef} className="col-span-7 space-y-3 min-w-0">
                    <div className="relative rounded-[16px] border border-line bg-surface-raised p-5">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className="text-[13px] leading-[18px] text-ink-3">Client message</span>
                        <ExampleTag />
                      </div>

                      <div className="relative text-[15px] leading-[26px] text-ink">
                        <p>
                          {EXAMPLE_SEGMENTS.map((seg, idx) => (
                            <span key={idx}>{seg.text}</span>
                          ))}
                        </p>

                        <div
                          ref={markOverlayRef}
                          className="absolute inset-0 pointer-events-none"
                        >
                          <p>
                            {EXAMPLE_SEGMENTS.map((seg, idx) => {
                              if (!seg.primaryStatus) {
                                return (
                                  <span key={idx} className="text-transparent">
                                    {seg.text}
                                  </span>
                                );
                              }
                              const isUnclear = seg.primaryStatus === 'unclear';
                              return (
                                <span
                                  key={`${seg.start}-${idx}`}
                                  className="relative inline rounded-[4px] text-ink"
                                  style={{
                                    backgroundColor: isUnclear
                                      ? 'var(--mark-unclear)'
                                      : 'var(--mark-confirmed)',
                                  }}
                                >
                                  {seg.text}
                                  <svg
                                    aria-hidden="true"
                                    viewBox="0 0 100 6"
                                    preserveAspectRatio="none"
                                    className="absolute left-0 right-0 -bottom-[2px] w-full h-[5px] text-ink pointer-events-none"
                                  >
                                    <path
                                      className="story-mark-line"
                                      d={
                                        isUnclear
                                          ? 'M0 3 Q12.5 0.5 25 3 T50 3 T75 3 T100 3'
                                          : 'M0 3 L100 3'
                                      }
                                      stroke="currentColor"
                                      strokeWidth="1.5"
                                      strokeLinecap="round"
                                      fill="none"
                                      vectorEffect="non-scaling-stroke"
                                    />
                                  </svg>
                                </span>
                              );
                            })}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div ref={verdictRef}>
                      <ExampleVerdictLine />
                    </div>
                  </div>

                  {/* Right paperwork column: Brief card + 2 ranked questions */}
                  <div className="col-span-5 space-y-3 min-w-0">
                    <div ref={briefRef}>
                      <ExampleBriefCard compact />
                    </div>
                    <div ref={questionsRef}>
                      <ExampleQuestionList count={2} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile and tablet (< 1024px): stacked final-state step cards, no sticky */}
      <div className="lg:hidden w-full max-w-[1280px] mx-auto px-5 sm:px-8 pt-12 pb-10 sm:pt-14 sm:pb-12 space-y-10">
        <div className="border-t border-line pt-10 space-y-4">
          <h2 className="type-display text-[32px] leading-[36px] sm:text-[40px] sm:leading-[44px] tracking-[-0.02em] text-ink">
            What happens to one message
          </h2>
          <p className="text-[16px] leading-[24px] text-ink-2">
            Take a real request. This is what BriefReady does with it, in three steps.
          </p>
        </div>

        <div className="space-y-6">
          <div className="card-surface rounded-[24px] p-6 space-y-4">
            <div>
              <h3 className="text-[18px] leading-[24px] font-medium text-ink">
                {STORY_STEPS[0].title}
              </h3>
              <p className="mt-1.5 text-[14px] leading-[21px] text-ink-2">
                {STORY_STEPS[0].body}
              </p>
            </div>
            <p className="sr-only">Example plain bakery request before markup.</p>
            <div aria-hidden="true">
              <ExampleMarkedPaper showMarks={false} />
            </div>
          </div>

          <div className="card-surface rounded-[24px] p-6 space-y-4">
            <div>
              <h3 className="text-[18px] leading-[24px] font-medium text-ink">
                {STORY_STEPS[1].title}
              </h3>
              <p className="mt-1.5 text-[14px] leading-[21px] text-ink-2">
                {STORY_STEPS[1].body}
              </p>
            </div>
            <p className="sr-only">Example bakery request marked with confirmed and unclear phrases plus the verdict line.</p>
            <div aria-hidden="true" className="space-y-3">
              <ExampleMarkedPaper showMarks />
              <ExampleVerdictLine />
            </div>
          </div>

          <div className="card-surface rounded-[24px] p-6 space-y-4">
            <div>
              <h3 className="text-[18px] leading-[24px] font-medium text-ink">
                {STORY_STEPS[2].title}
              </h3>
              <p className="mt-1.5 text-[14px] leading-[21px] text-ink-2">
                {STORY_STEPS[2].body}
              </p>
            </div>
            <p className="sr-only">Example project brief and two ranked questions generated from the bakery request.</p>
            <div aria-hidden="true" className="space-y-3">
              <ExampleBriefCard compact />
              <ExampleQuestionList count={2} />
            </div>
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={handleSkipToTool}
            className="min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 hover:opacity-90 transition-opacity duration-200 cursor-pointer"
          >
            <ArrowUp size={15} strokeWidth={1.75} aria-hidden="true" />
            <span>Try the tool</span>
          </button>
        </div>
      </div>
    </section>
  );
}
