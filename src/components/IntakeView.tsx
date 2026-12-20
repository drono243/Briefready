import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { MAX_REQUEST_LENGTH, SAMPLE_REQUESTS } from '../types/review.ts';
import { ProofMarkIcon } from './ProofMarks.tsx';

interface IntakeViewProps {
  text: string;
  onTextChange: (value: string) => void;
  onSubmit: (overrideText?: string) => void;
  isLoading: boolean;
  error: { message: string; canRetry?: boolean } | null;
  onRetry: () => void;
}

export function IntakeView({
  text,
  onTextChange,
  onSubmit,
  isLoading,
  error,
  onRetry,
}: IntakeViewProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const length = text.length;
  const isOverLimit = length > MAX_REQUEST_LENGTH;

  // Auto-grow textarea between 220px and 55vh with no resize handle.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxPx = Math.max(220, Math.round(window.innerHeight * 0.55));
    const nextHeight = Math.min(Math.max(el.scrollHeight, 220), maxPx);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxPx ? 'auto' : 'hidden';
  }, [text]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onSubmit();
    }
  };

  const handleSampleClick = (sampleText: string) => {
    onTextChange(sampleText);
    textareaRef.current?.focus();
  };

  return (
    <section
      id="hero-intake"
      className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 pt-8 sm:pt-12 pb-10 min-h-[calc(100vh-88px)] scroll-mt-[96px]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-6 items-start">
        {/* Left 5 columns: Two-tone light-weight display headline + Example bento tile */}
        <div className="lg:col-span-5 space-y-8">
          <div>
            <h1 className="type-display text-[40px] leading-[44px] sm:text-[56px] sm:leading-[60px] text-ink">
              Read the request
              <span className="block text-ink-3">before you reply.</span>
            </h1>
            <p className="mt-5 text-[16px] leading-[24px] text-ink-2 max-w-[440px]">
              Paste one client message. BriefReady separates stated facts from vague wording and lists what was never decided.
            </p>
          </div>

          {/* Static miniature Example bento tile */}
          <div className="card-surface rounded-[24px] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] leading-[20px] font-medium text-ink-2">
                Example
              </h2>
            </div>

            <div className="rounded-[16px] bg-surface-raised border border-line px-4 py-4 text-[17px] leading-[28px] text-ink">
              Build a{' '}
              <span className="mark-unclear text-ink">modern</span>{' '}
              <span className="mark-confirmed text-ink">website</span>{' '}
              <span className="mark-unclear text-ink">quickly</span>
            </div>

            <ul className="space-y-3">
              <li className="flex items-start gap-3">
                <ProofMarkIcon status="confirmed" size={16} className="text-ink mt-1" />
                <p className="text-[14px] leading-[21px] text-ink-2">
                  <span className="font-medium text-ink">Confirmed:</span> &ldquo;website&rdquo; is stated directly.
                </p>
              </li>
              <li className="flex items-start gap-3">
                <ProofMarkIcon status="unclear" size={16} className="text-ink mt-1" />
                <p className="text-[14px] leading-[21px] text-ink-2">
                  <span className="font-medium text-ink">Unclear:</span> &ldquo;modern&rdquo; and &ldquo;quickly&rdquo; need plain definitions.
                </p>
              </li>
              <li className="flex items-start gap-3">
                <ProofMarkIcon status="missing" size={16} className="text-ink-3 mt-1" />
                <p className="text-[14px] leading-[21px] text-ink-2">
                  <span className="font-medium text-ink">Missing:</span> pages, features, deadline, budget, and finish line.
                </p>
              </li>
            </ul>
          </div>
        </div>

        {/* Right 7 columns: Ruled Paper input tile + 3 sample rows */}
        <div className="lg:col-span-7 space-y-6">
          <div className="card-surface rounded-[24px] p-6 sm:p-8 flex flex-col">
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <label
                htmlFor="client-request-input"
                className="text-[15px] leading-[22px] font-medium text-ink"
              >
                Client request
              </label>
              <span
                className={`type-mono-counter ${
                  isOverLimit ? 'text-ink font-medium' : 'text-ink-3'
                }`}
                aria-live="polite"
              >
                {length} / {MAX_REQUEST_LENGTH}
              </span>
            </div>

            <textarea
              ref={textareaRef}
              id="client-request-input"
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading}
              placeholder="Paste the client's email or chat message here..."
              className="paper-ruled w-full min-h-[220px] resize-none rounded-[12px] border border-line bg-surface-raised px-4 py-3 text-[16px] leading-[28px] text-ink placeholder:text-ink-3 transition-colors duration-200 focus:border-line-strong disabled:opacity-60"
            />

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-[16px] border border-line-strong bg-surface-sunk px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <p className="text-[14px] leading-[21px] text-ink">
                  {error.message}
                </p>
                {error.canRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="min-h-[44px] px-4 rounded-full border border-line-strong bg-surface-raised text-ink text-[14px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-200 hover:bg-surface"
                  >
                    Try again
                  </button>
                )}
              </div>
            )}

            <div className="mt-5 pt-5 border-t border-line flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => onSubmit()}
                disabled={isLoading}
                className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap cursor-pointer transition-opacity duration-200 hover:opacity-90 disabled:opacity-50"
              >
                {isLoading ? 'Reading...' : 'Review request'}
              </button>
              <span className="text-[13px] leading-[20px] text-ink-3">
                Ctrl or Cmd + Enter
              </span>
            </div>
          </div>

          {/* Three sample rows */}
          <div>
            <h2 className="text-[14px] leading-[20px] font-medium text-ink-2 mb-3">
              Or start from a sample
            </h2>
            <div className="card-surface rounded-[20px] overflow-hidden divide-y divide-line">
              {SAMPLE_REQUESTS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => handleSampleClick(sample.text)}
                  disabled={isLoading}
                  className="w-full min-h-[56px] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 text-left hover:bg-surface-raised transition-colors duration-150 cursor-pointer"
                >
                  <span className="min-w-0 flex-1 text-[14px] leading-[21px] text-ink truncate">
                    &ldquo;{sample.text}&rdquo;
                  </span>
                  <span className="self-start sm:self-center px-3 py-1 rounded-full border border-line-strong bg-surface-sunk text-[13px] leading-[18px] text-ink-2 whitespace-nowrap shrink-0">
                    {sample.tag}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <a
              href="#how-it-works"
              className="inline-flex items-center min-h-[40px] text-[14px] leading-[20px] text-ink-2 underline underline-offset-4 hover:text-ink transition-colors duration-200"
            >
              See how it works
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
