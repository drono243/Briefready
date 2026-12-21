import exampleReviewJson from './exampleReview.json';
import type { ReviewItem, ReviewResult } from '../types/review.ts';
import { buildAnnotatedSegments } from '../lib/workspaceState.ts';
import { computeTopicDecisions, computeVerdict, DISPLAY_TOPIC_NAMES, humanizeNoteLabel } from '../lib/topics.ts';
import { buildBriefFields } from '../lib/briefBuilder.ts';
import { formatChatMessage, initAskQuestions } from '../lib/askBuilder.ts';
import { CheckSmallIcon, CopyIcon, ProofMarkIcon } from '../components/ProofMarks.tsx';

export const EXAMPLE_REVIEW = exampleReviewJson as ReviewResult;
export const EXAMPLE_TEXT = EXAMPLE_REVIEW.requestText;
export const EXAMPLE_SEGMENTS = buildAnnotatedSegments(EXAMPLE_TEXT, EXAMPLE_REVIEW.items);
export const EXAMPLE_DECISIONS = computeTopicDecisions(EXAMPLE_REVIEW.items);
export const EXAMPLE_VERDICT = computeVerdict(EXAMPLE_DECISIONS);
export const EXAMPLE_BRIEF_FIELDS = buildBriefFields(EXAMPLE_REVIEW.items);
export const EXAMPLE_QUESTIONS = initAskQuestions(EXAMPLE_REVIEW.questions);

const EXAMPLE_BRIEF_SAMPLE = [
  EXAMPLE_BRIEF_FIELDS.find((f) => f.key === 'projectType'),
  EXAMPLE_BRIEF_FIELDS.find((f) => f.key === 'pages'),
  EXAMPLE_BRIEF_FIELDS.find((f) => f.key === 'timeline'),
  EXAMPLE_BRIEF_FIELDS.find((f) => f.key === 'budget'),
].filter((f): f is NonNullable<typeof f> => Boolean(f));

const EXAMPLE_THREE_QUESTIONS = [
  EXAMPLE_QUESTIONS.find((q) => q.priority === 1),
  EXAMPLE_QUESTIONS.find((q) => q.priority === 2),
  EXAMPLE_QUESTIONS.find((q) => q.priority === 3),
].filter((q): q is NonNullable<typeof q> => Boolean(q));

const EXAMPLE_CHAT_MESSAGE = formatChatMessage(EXAMPLE_QUESTIONS.slice(0, 3));

export function ExampleTag() {
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-line-strong bg-surface-sunk text-[13px] leading-[18px] text-ink-2 shrink-0">
      Example
    </span>
  );
}

export function ExampleMarkedPaper({
  showMarks = true,
  showTooltip = false,
  className = '',
}: {
  showMarks?: boolean;
  showTooltip?: boolean;
  className?: string;
}) {
  const asapItem = EXAMPLE_REVIEW.items.find(
    (i: ReviewItem) => i.status === 'unclear' && i.quote?.toLowerCase() === 'asap'
  );

  return (
    <div className={`relative rounded-[16px] border border-line bg-surface-raised p-4 sm:p-5 ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="text-[13px] leading-[18px] text-ink-3">Original request</span>
        <ExampleTag />
      </div>
      <p className="text-[15px] leading-[26px] text-ink">
        {EXAMPLE_SEGMENTS.map((seg, idx) => {
          if (!showMarks || !seg.primaryStatus) {
            return <span key={idx}>{seg.text}</span>;
          }
          const cls = seg.primaryStatus === 'confirmed' ? 'mark-confirmed' : 'mark-unclear';
          return (
            <span
              key={`${seg.start}-${idx}`}
              className={`${cls} text-ink`}
              data-mark-status={seg.primaryStatus}
            >
              {seg.text}
            </span>
          );
        })}
      </p>

      {showTooltip && asapItem && (
        <div className="mt-4 rounded-[12px] border border-line-strong bg-surface p-3 max-w-[320px]">
          <p className="text-[13px] leading-[18px] text-ink-3">
            Unclear / {DISPLAY_TOPIC_NAMES[asapItem.topic]}
          </p>
          <p className="text-[14px] leading-[20px] font-medium text-ink mt-0.5">
            {humanizeNoteLabel(asapItem)}
          </p>
          <p className="text-[13px] leading-[18px] text-ink-2 mt-0.5">
            {asapItem.reason}
          </p>
        </div>
      )}
    </div>
  );
}

export function ExampleBriefCard({ compact = false }: { compact?: boolean }) {
  const fields = compact ? EXAMPLE_BRIEF_SAMPLE.slice(0, 4) : EXAMPLE_BRIEF_SAMPLE;

  return (
    <div className="rounded-[16px] border border-line bg-surface-raised p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-line">
        <span className="text-[13px] leading-[18px] font-medium text-ink">Project brief</span>
        <ExampleTag />
      </div>
      <dl className="divide-y divide-line">
        {fields.map((field) => {
          const displayValue = !field.hasConfirmed
            ? 'To be confirmed'
            : field.key === 'pages'
              ? 'Menu, contact form'
              : field.value.split('\n')[0];
          return (
            <div key={field.key} className="py-2 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3">
              <dt className="text-[13px] leading-[18px] text-ink-2 shrink-0">{field.label}</dt>
              <dd
                className={`text-[13px] leading-[18px] text-right truncate ${
                  field.hasConfirmed ? 'text-ink font-medium' : 'text-ink-3'
                }`}
              >
                {displayValue}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function ExampleQuestionList({ count = 3 }: { count?: 2 | 3 }) {
  const list = count === 2 ? EXAMPLE_THREE_QUESTIONS.slice(0, 2) : EXAMPLE_THREE_QUESTIONS;
  const labelMap: Record<1 | 2 | 3, string> = {
    1: 'Priority 1',
    2: 'Priority 2',
    3: 'Priority 3',
  };

  return (
    <div className="rounded-[16px] border border-line bg-surface-raised p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-line">
        <span className="text-[13px] leading-[18px] font-medium text-ink">Questions to send</span>
        <ExampleTag />
      </div>
      <ul className="space-y-2">
        {list.map((q) => (
          <li
            key={q.id}
            className="flex items-start gap-2.5 rounded-[12px] border border-line bg-surface p-2.5"
          >
            <span
              className={`mt-0.5 w-4 h-4 rounded-[4px] border inline-flex items-center justify-center shrink-0 ${
                q.selected
                  ? 'bg-primary-fill border-primary-fill text-primary-text'
                  : 'bg-surface-sunk border-line-strong text-transparent'
              }`}
            >
              <CheckSmallIcon size={11} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-[18px] text-ink truncate">{q.text}</p>
              <p className="text-[13px] leading-[18px] text-ink-3 mt-0.5">
                {labelMap[q.priority]} / {DISPLAY_TOPIC_NAMES[q.topic]}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ExampleChatPreview() {
  return (
    <div className="rounded-[16px] border border-line bg-surface-raised p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-full border border-line bg-surface-sunk">
          <span className="px-3 py-1 rounded-full bg-primary-fill text-primary-text text-[13px] leading-[18px] font-medium">
            Chat
          </span>
          <span className="px-3 py-1 rounded-full text-ink-2 text-[13px] leading-[18px]">
            Email
          </span>
        </div>
        <ExampleTag />
      </div>

      <pre className="rounded-[12px] border border-line bg-surface p-3.5 text-[13px] leading-[20px] text-ink font-sans whitespace-pre-wrap break-words">
        {EXAMPLE_CHAT_MESSAGE}
      </pre>

      <div className="flex flex-wrap items-center gap-2 pointer-events-none select-none">
        <span className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-full border border-line bg-surface-sunk text-ink-2 text-[13px] font-medium">
          <CopyIcon size={14} />
          <span>Copy message</span>
        </span>
        <span className="inline-flex items-center min-h-[36px] px-3.5 rounded-full border border-line bg-transparent text-ink-3 text-[13px]">
          Open in WhatsApp
        </span>
      </div>
      <p className="text-[12px] leading-[16px] text-ink-3">
        Preview of the copy and share controls inside the app.
      </p>
    </div>
  );
}

export function ExampleVerdictLine() {
  return (
    <div className="rounded-[12px] border border-line bg-surface-raised px-4 py-3 flex items-start gap-3">
      <ProofMarkIcon status="unclear" size={16} className="text-ink mt-0.5" />
      <div className="min-w-0">
        <p className="text-[14px] leading-[20px] font-medium text-ink">
          {EXAMPLE_VERDICT.headline}
        </p>
        <p className="text-[13px] leading-[18px] text-ink-2 mt-0.5">
          {EXAMPLE_VERDICT.statsLine}
        </p>
      </div>
    </div>
  );
}
