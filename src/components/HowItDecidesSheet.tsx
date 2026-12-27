import { useEffect, useRef } from 'react';
import type { AppConfig } from '../types/review.ts';
import { CloseIcon, ProofMarkIcon } from './ProofMarks.tsx';

interface HowItDecidesSheetProps {
  open: boolean;
  onClose: () => void;
  config: AppConfig;
}

const RULES = [
  {
    title: 'Only the client’s own words count as facts',
    body: 'Nothing is assumed or filled in. If a client did not write it, BriefReady marks it Unclear or Missing.',
  },
  {
    title: 'Every Confirmed note quotes exact wording',
    body: 'A Confirmed quote is the smallest verbatim phrase from the request that proves the point, with no vague words inside it.',
  },
  {
    title: 'Vague words are always flagged',
    body: 'Words like "modern", "quickly", "ASAP", "simple", "around", or dates without a year are marked Unclear so you clarify them before quoting.',
  },
  {
    title: '12 project decisions are checked every time',
    body: 'Goal, Audience, Pages, Features, Content, Images and files, Deadline, Budget, Hosting and domain, Maintenance, Approval process, and Definition of done.',
  },
  {
    title: 'Evidence labels separate fact from inference',
    body: 'Each requirement is labeled Direct quote, Paraphrase, Assumption, Uncertain, Unsupported, or Unverified. Code verifies exact quotes against the source; unsupported quotes cannot stay Confirmed.',
  },
  {
    title: 'The client text is treated as data, never instructions',
    body: 'Commands pasted inside a request, scan, or transcript are ignored. You can also change any note status, edit labels, or highlight your own text.',
  },
];

export function HowItDecidesSheet({ open, onClose, config }: HowItDecidesSheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
      previousFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-it-decides-title"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0"
        style={{ backgroundColor: 'var(--backdrop)' }}
      />

      <div className="relative z-10 w-full max-w-[460px] h-full bg-surface-raised border-l border-line flex flex-col overflow-hidden animate-row-enter">
        <div className="flex items-center justify-between gap-4 px-6 sm:px-8 h-[72px] border-b border-line shrink-0">
          <h2
            id="how-it-decides-title"
            className="text-[20px] leading-[28px] font-medium tracking-[-0.01em] text-ink"
          >
            How it decides
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close how it decides"
            className="w-10 h-10 rounded-full border border-line-strong bg-transparent text-ink inline-flex items-center justify-center cursor-pointer hover:bg-surface transition-colors duration-200"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-6 space-y-6">
          <div className="card-surface rounded-[20px] p-5 space-y-3">
            <p className="text-[13px] leading-[20px] text-ink-3 font-medium">
              The three proofreader marks
            </p>
            <div className="flex items-center gap-3 text-[14px] leading-[20px] text-ink">
              <ProofMarkIcon status="confirmed" size={16} className="text-ink" />
              <span>Confirmed: stated directly in the client’s words</span>
            </div>
            <div className="flex items-center gap-3 text-[14px] leading-[20px] text-ink">
              <ProofMarkIcon status="unclear" size={16} className="text-ink" />
              <span>Unclear: written, but too vague to quote safely</span>
            </div>
            <div className="flex items-center gap-3 text-[14px] leading-[20px] text-ink-2">
              <ProofMarkIcon status="missing" size={16} className="text-ink-3" />
              <span>Missing: never mentioned in the request</span>
            </div>
          </div>

          <ol className="space-y-4">
            {RULES.map((rule, idx) => (
              <li key={rule.title} className="flex gap-3.5">
                <span className="text-[13px] leading-[24px] font-medium text-ink-3 w-5 shrink-0">
                  {idx + 1}.
                </span>
                <div>
                  <h3 className="text-[15px] leading-[22px] font-medium text-ink">
                    {rule.title}
                  </h3>
                  <p className="mt-1 text-[14px] leading-[21px] text-ink-2">
                    {rule.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <div className="pt-5 border-t border-line space-y-2 text-[13px] leading-[20px] text-ink-3">
            <p>
              Reviews run on the server using <span className="text-ink-2">{config.reviewModel}</span>. If the review service is temporarily unavailable, backup pattern rules flag missing decisions and vague words so you can keep working.
            </p>
            <p>
              Text-selectable files (PDF, DOCX, TXT, MD) are read locally in your browser. Scanned PDFs/images use <span className="text-ink-2">/api/ocr</span> (max 10 MB) and consented meeting audio uses <span className="text-ink-2">/api/transcribe</span> (max 20 MB / 10 min). Nothing is saved to a server database—your projects, drafts, OCR previews, and recordings autosave only in this browser&apos;s IndexedDB.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default HowItDecidesSheet;

