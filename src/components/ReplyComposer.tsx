import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { MAX_REPLIES, MAX_REPLY_CHARS } from '../types/review.ts';
import { UploadIcon } from './ProofMarks.tsx';

const loadUploadModal = () => import('./UploadModal.tsx');
const UploadModal = lazy(loadUploadModal);

interface ReplyComposerProps {
  open: boolean;
  replyNumber: number;
  replyCount: number;
  initialText?: string;
  onDraftChange?: (value: string) => void;
  isLoading: boolean;
  error: { message: string; canRetry?: boolean } | null;
  onClearError?: () => void;
  onCompare: (replyText: string) => void;
  onCancelLoading: () => void;
  onClose: () => void;
  focusRequestId?: number;
}

export const ReplyComposer = memo(function ReplyComposer({
  open,
  replyNumber,
  replyCount,
  initialText = '',
  onDraftChange,
  isLoading,
  error,
  onClearError,
  onCompare,
  onCancelLoading,
  onClose,
  focusRequestId = 0,
}: ReplyComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const uploadBtnRef = useRef<HTMLButtonElement>(null);
  const [text, setText] = useState(initialText);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMounted, setUploadMounted] = useState(false);
  const [loadingStage, setLoadingStage] = useState('Reading the reply...');

  useEffect(() => {
    if (!isLoading) {
      setLoadingStage('Reading the reply...');
      return;
    }
    setLoadingStage('Reading the reply...');
    const t1 = window.setTimeout(() => {
      setLoadingStage('Comparing against current brief...');
    }, 1100);
    const t2 = window.setTimeout(() => {
      setLoadingStage('Checking conflicts and updates...');
    }, 2400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isLoading]);

  // Sync local text when replyNumber changes (e.g. a reply was just submitted) or reopened with a reset draft.
  useEffect(() => {
    setText(initialText);
  }, [initialText, replyNumber]);

  const atMaxReplies = replyCount >= MAX_REPLIES;
  const trimmedLen = text.trim().length;
  const isOverLimit = text.length > MAX_REPLY_CHARS;
  const overBy = text.length - MAX_REPLY_CHARS;

  const updateText = useCallback(
    (next: string) => {
      setText(next);
      onDraftChange?.(next);
      if (error) onClearError?.();
    },
    [onDraftChange, error, onClearError]
  );

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 120), 320);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 320 ? 'auto' : 'hidden';
  }, [text, open]);

  useEffect(() => {
    if (!open || isLoading) return;
    const raf = requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [open, focusRequestId, isLoading]);

  const handleCloseUpload = useCallback(() => {
    setUploadOpen(false);
  }, []);

  const handleUseFileText = useCallback(
    (extractedText: string) => {
      updateText(extractedText);
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(extractedText.length, extractedText.length);
      });
    },
    [updateText]
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!isLoading && !atMaxReplies && trimmedLen > 0 && !isOverLimit) {
        onCompare(text);
      }
    } else if (e.key === 'Escape' && !isLoading) {
      e.preventDefault();
      onClose();
    }
  };

  if (!open) return null;

  return (
    <section
      aria-label={`Add client reply ${replyNumber}`}
      className="card-surface rounded-[24px] p-5 sm:p-6 space-y-4 animate-nav-row-enter scroll-mt-[120px]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[15px] leading-[22px] font-medium text-ink">
          Reply {replyNumber}
        </h3>
        <span
          className={`type-counter ${isOverLimit ? 'text-ink font-medium' : 'text-ink-3'}`}
        >
          {text.length.toLocaleString('en-US')} / {MAX_REPLY_CHARS.toLocaleString('en-US')}
        </span>
      </div>

      {isLoading ? (
        <div role="status" aria-live="polite" className="space-y-4 py-1">
          <p className="text-[15px] leading-[22px] text-ink-2">{loadingStage}</p>
          <div className="space-y-3">
            <div className="h-4 rounded-full bg-surface-sunk w-[88%] animate-skeleton" />
            <div className="h-4 rounded-full bg-surface-sunk w-[72%] animate-skeleton" />
            <div className="h-4 rounded-full bg-surface-sunk w-[56%] animate-skeleton" />
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={onCancelLoading}
              className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium cursor-pointer hover:bg-surface-raised transition-colors duration-150"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <label htmlFor="followup-reply-textarea" className="sr-only">
              Paste the client&apos;s reply
            </label>
            <textarea
              ref={textareaRef}
              id="followup-reply-textarea"
              value={text}
              onChange={(e) => updateText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Paste the client's reply here..."
              aria-invalid={isOverLimit || Boolean(error)}
              className="w-full min-h-[120px] resize-none rounded-[14px] border border-line bg-surface-raised px-4 py-3 text-[15px] leading-[24px] text-ink placeholder:text-ink-3 focus:border-line-strong"
            />
            {isOverLimit && (
              <p role="alert" className="text-[13px] leading-[19px] text-ink">
                Reply is {overBy.toLocaleString('en-US')} characters over the{' '}
                {MAX_REPLY_CHARS.toLocaleString('en-US')} character limit.
              </p>
            )}
            {atMaxReplies && (
              <p role="alert" className="text-[13px] leading-[19px] text-ink-2">
                You have reached the limit of {MAX_REPLIES} replies for this request.
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[14px] border border-line-strong bg-surface-sunk px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <p className="text-[14px] leading-[20px] text-ink min-w-0 flex-1">
                {error.message}
              </p>
              {error.canRetry && (
                <button
                  type="button"
                  onClick={() => onCompare(text)}
                  className="min-h-[36px] px-4 rounded-full border border-line-strong bg-surface-raised text-[13px] font-medium text-ink whitespace-nowrap cursor-pointer hover:bg-surface"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={atMaxReplies || trimmedLen === 0 || isOverLimit}
                onClick={() => onCompare(text)}
                className="min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity duration-150 cursor-pointer"
              >
                Compare with the brief
              </button>
              <button
                ref={uploadBtnRef}
                type="button"
                disabled={atMaxReplies}
                onMouseEnter={() => void loadUploadModal()}
                onFocus={() => void loadUploadModal()}
                onClick={() => {
                  setUploadMounted(true);
                  setUploadOpen(true);
                }}
                className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium whitespace-nowrap inline-flex items-center gap-2 hover:bg-surface-raised disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-150 cursor-pointer"
              >
                <UploadIcon size={15} />
                <span>Upload file</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-3 text-[14px] font-medium text-ink-2 hover:text-ink cursor-pointer transition-colors duration-150"
            >
              Cancel
            </button>
          </div>
        </>
      )}

      {uploadMounted && (
        <Suspense fallback={null}>
          <UploadModal
            open={uploadOpen}
            hasExistingText={text.trim().length > 0}
            incomingBatch={null}
            openerRef={uploadBtnRef}
            onClose={handleCloseUpload}
            onUseText={handleUseFileText}
          />
        </Suspense>
      )}
    </section>
  );
});

export default ReplyComposer;
