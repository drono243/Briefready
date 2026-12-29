import { useState } from 'react';

const TUTORIAL_STEPS = [
  {
    number: '1',
    title: 'Paste',
    description: 'Paste a client message, drop a file or scan, or bring in a meeting recording.',
  },
  {
    number: '2',
    title: 'Review',
    description: 'Check every point marked stated, vague, or never decided with exact client quotes.',
  },
  {
    number: '3',
    title: 'Copy questions',
    description: 'Pick the questions that matter for your price and deadline, then copy them as plain text.',
  },
  {
    number: '4',
    title: 'Add reply',
    description: 'Paste the client follow-up and approve suggested updates with Undo.',
  },
  {
    number: '5',
    title: 'Lock scope',
    description: 'Save a locked snapshot so later asks can be checked against what was agreed.',
  },
] as const;

export function LandingTutorial() {
  const [videoFailed, setVideoFailed] = useState(false);

  return (
    <section
      id="tutorial"
      aria-labelledby="tutorial-section-title"
      className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-14 sm:py-16 lg:py-20 scroll-mt-[108px]"
    >
      <div className="border-t border-line pt-10 flex flex-col items-center text-center max-w-[680px] mx-auto">
        <h2
          id="tutorial-section-title"
          className="type-display text-[32px] leading-[36px] sm:text-[42px] sm:leading-[46px] tracking-[-0.025em] text-ink"
        >
          See how it works
        </h2>
        <p className="mt-3 text-[16px] leading-[25px] text-ink-2">
          Watch a short walkthrough from raw client message to locked scope.
        </p>
      </div>

      {!videoFailed && (
        <div className="mt-8 sm:mt-10 mx-auto max-w-[1040px]">
          <div className="aspect-video w-full rounded-[24px] border border-line bg-surface-sunk overflow-hidden">
            <video
              controls
              playsInline
              preload="metadata"
              src="/tutorial.mp4"
              aria-label="BriefReady walkthrough video"
              onError={() => setVideoFailed(true)}
              className="w-full h-full object-contain bg-surface-sunk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Your browser does not support embedded video playback.
            </video>
          </div>
        </div>
      )}

      <ol className="mt-8 sm:mt-10 mx-auto max-w-[1040px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 list-none p-0 m-0">
        {TUTORIAL_STEPS.map((step) => (
          <li
            key={step.number}
            className="rounded-[18px] border border-line bg-surface p-5 flex flex-col gap-2 min-w-0"
          >
            <span className="type-counter text-[13px] leading-[18px] font-medium text-ink-3 tabular-nums">
              {step.number}
            </span>
            <h3 className="text-[16px] leading-[22px] font-medium tracking-[-0.01em] text-ink">
              {step.title}
            </h3>
            <p className="text-[14px] leading-[21px] text-ink-2">
              {step.description}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default LandingTutorial;
