import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { ChevronRight } from 'lucide-react';
import { MAX_REQUEST_CHARS, SAMPLE_REQUESTS } from '../types/review.ts';
import { ProofMarkIcon, UploadIcon } from './ProofMarks.tsx';
import type { IncomingFileBatch } from './UploadModal.tsx';

const loadUploadModal = () => import('./UploadModal.tsx');
const UploadModal = lazy(loadUploadModal);

interface IntakeViewProps {
  text: string;
  onTextChange: (value: string) => void;
  onSubmit: (overrideText?: string) => void;
  isLoading: boolean;
  error: { message: string; canRetry?: boolean } | null;
  onRetry: () => void;
  projectHeaderSlot?: React.ReactNode;
}

export const IntakeView = memo(function IntakeView({
  text,
  onTextChange,
  onSubmit,
  isLoading,
  error,
  onRetry,
  projectHeaderSlot,
}: IntakeViewProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const uploadButtonRef = useRef<HTMLButtonElement>(null);
  const paperDragDepthRef = useRef(0);
  const batchIdRef = useRef(0);
  const pendingCaretAtEndRef = useRef(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMounted, setUploadMounted] = useState(false);
  const [incomingBatch, setIncomingBatch] = useState<IncomingFileBatch | null>(null);
  const [paperDragOver, setPaperDragOver] = useState(false);
  const [fileAnnouncement, setFileAnnouncement] = useState('');

  const length = text.length;
  const isOverLimit = length > MAX_REQUEST_CHARS;
  const overBy = length - MAX_REQUEST_CHARS;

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
      if (!isOverLimit) {
        onSubmit();
      }
    }
  };

  const handleSampleClick = (sampleText: string) => {
    onTextChange(sampleText);
    textareaRef.current?.focus();
  };

  const handleTrimToLimit = () => {
    const trimmed = text.slice(0, MAX_REQUEST_CHARS);
    onTextChange(trimmed);
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(trimmed.length, trimmed.length);
    });
  };

  const hasDraggedFiles = (event: DragEvent<HTMLElement>): boolean => {
    return Array.from(event.dataTransfer?.types ?? []).includes('Files');
  };

  const handlePaperDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event) || isLoading) return;
    event.preventDefault();
    void loadUploadModal();
    paperDragDepthRef.current += 1;
    setPaperDragOver(true);
  };

  const handlePaperDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event) || isLoading) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handlePaperDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    paperDragDepthRef.current = Math.max(0, paperDragDepthRef.current - 1);
    if (paperDragDepthRef.current === 0) {
      setPaperDragOver(false);
    }
  };

  const handlePaperDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event) || isLoading) return;
    event.preventDefault();
    paperDragDepthRef.current = 0;
    setPaperDragOver(false);
    const files = event.dataTransfer.files;
    if (!files || files.length === 0) return;
    batchIdRef.current += 1;
    setIncomingBatch({
      id: batchIdRef.current,
      file: files[0],
      multipleDropped: files.length > 1,
    });
    setUploadMounted(true);
    setUploadOpen(true);
  };

  const handleOpenUpload = () => {
    setIncomingBatch(null);
    setUploadMounted(true);
    setUploadOpen(true);
  };

  const handleCloseUpload = useCallback(() => {
    setUploadOpen(false);
  }, []);

  const handleUseText = useCallback(
    (extractedText: string, sourceFileName: string) => {
      pendingCaretAtEndRef.current = true;
      onTextChange(extractedText);
      setFileAnnouncement(`Text from ${sourceFileName} added`);
    },
    [onTextChange]
  );

  const handleAfterUseText = useCallback(() => {
    if (!pendingCaretAtEndRef.current) return;
    pendingCaretAtEndRef.current = false;
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    const end = el.value.length;
    el.setSelectionRange(end, end);
  }, []);

  return (
    <section
      id="hero-intake"
      className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 pt-8 sm:pt-12 pb-10 min-h-[calc(100vh-88px)] scroll-mt-[96px]"
    >
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {fileAnnouncement}
      </div>

      {projectHeaderSlot && <div className="mb-6">{projectHeaderSlot}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-6 items-start">
        {/* Left 5 columns: Two-tone light-weight display headline + Example bento tile */}
        <div className="lg:col-span-5 space-y-8">
          <div className="hero-enter hero-enter-headline">
            <h1 className="type-display text-[40px] leading-[44px] sm:text-[56px] sm:leading-[60px] text-ink">
              Read the request
              <span className="block text-ink-3">before you reply.</span>
            </h1>
            <p className="mt-5 text-[16px] leading-[24px] text-ink-2 max-w-[440px]">
              Paste one client message. BriefReady separates stated facts from vague wording and lists what was never decided.
            </p>
          </div>

          {/* Static miniature Example bento tile */}
          <div className="hero-enter hero-enter-example card-surface rounded-[24px] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] leading-[20px] font-medium text-ink-2">
                Example
              </h2>
            </div>

            <div className="rounded-[16px] bg-surface-raised border border-line px-4 py-4 text-[17px] leading-[28px] text-ink">
              Build a{' '}
              <span className="mark-unclear animate-mark-unclear hero-mark-delay-1 text-ink">modern</span>{' '}
              <span className="mark-confirmed animate-mark-confirmed hero-mark-delay-2 text-ink">website</span>{' '}
              <span className="mark-unclear animate-mark-unclear hero-mark-delay-3 text-ink">quickly</span>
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
                  <span className="font-medium text-ink">Missing:</span> pages, features, deadline, budget, and scope.
                </p>
              </li>
            </ul>
          </div>
        </div>

        {/* Right 7 columns: Ruled Paper input tile + 3 sample rows */}
        <div className="lg:col-span-7 space-y-6">
          <div
            onDragEnter={handlePaperDragEnter}
            onDragOver={handlePaperDragOver}
            onDragLeave={handlePaperDragLeave}
            onDrop={handlePaperDrop}
            className={`hero-enter hero-enter-input card-surface rounded-[24px] p-6 sm:p-8 flex flex-col transition-colors duration-150 ${
              paperDragOver ? 'border-dashed border-line-strong' : ''
            }`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
              <label
                htmlFor="client-request-input"
                className="text-[15px] leading-[22px] font-medium text-ink"
              >
                Client request
              </label>
              <div className="flex flex-wrap items-baseline gap-3">
                {isOverLimit && (
                  <button
                    type="button"
                    onClick={handleTrimToLimit}
                    className="text-[13px] leading-[20px] font-medium text-ink underline underline-offset-4 hover:opacity-80 cursor-pointer"
                  >
                    Keep the first {MAX_REQUEST_CHARS.toLocaleString('en-US')} characters
                  </button>
                )}
                <span
                  className={`type-mono-counter ${
                    isOverLimit ? 'text-ink font-medium' : 'text-ink-3'
                  }`}
                  aria-live="polite"
                >
                  {isOverLimit
                    ? `Over by ${overBy.toLocaleString('en-US')} ${overBy === 1 ? 'character' : 'characters'}`
                    : `${length.toLocaleString('en-US')} / ${MAX_REQUEST_CHARS.toLocaleString('en-US')}`}
                </span>
              </div>
            </div>

            <textarea
              ref={textareaRef}
              id="client-request-input"
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading}
              placeholder="Paste the client's email or chat message here, or drop a file..."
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
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onSubmit()}
                  disabled={isLoading || isOverLimit}
                  className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap cursor-pointer transition-opacity duration-200 hover:opacity-90 disabled:opacity-50 disabled:cursor-default"
                >
                  {isLoading ? 'Reading...' : 'Review request'}
                </button>
                <button
                  ref={uploadButtonRef}
                  type="button"
                  onMouseEnter={() => void loadUploadModal()}
                  onFocus={() => void loadUploadModal()}
                  onClick={handleOpenUpload}
                  disabled={isLoading}
                  className="min-h-[44px] px-5 rounded-full border border-line bg-transparent text-ink-2 text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors duration-200 hover:text-ink hover:border-line-strong hover:bg-surface-raised disabled:opacity-50"
                >
                  <UploadIcon size={16} />
                  Upload file
                </button>
              </div>
              <span className="text-[13px] leading-[20px] text-ink-3">
                Ctrl or Cmd + Enter
              </span>
            </div>
          </div>

          {/* Three sample rows */}
          <div className="hero-enter hero-enter-samples">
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
                  className="group w-full min-h-[56px] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 text-left hover:bg-surface-raised transition-colors duration-150 cursor-pointer"
                >
                  <span className="min-w-0 flex-1 text-[14px] leading-[21px] text-ink truncate">
                    &ldquo;{sample.text}&rdquo;
                  </span>
                  <span className="self-start sm:self-center inline-flex items-center gap-2 shrink-0">
                    <span className="px-3 py-1 rounded-full border border-line-strong bg-surface-sunk text-[13px] leading-[18px] text-ink-2 whitespace-nowrap">
                      {sample.tag}
                    </span>
                    <ChevronRight
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="text-ink-3 transition-transform duration-150 group-hover:text-ink group-hover:translate-x-0.5"
                    />
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="hero-enter hero-enter-link">
            <a
              href="#how-it-works"
              className="inline-flex items-center min-h-[40px] text-[14px] leading-[20px] text-ink-2 underline underline-offset-4 hover:text-ink transition-colors duration-200"
            >
              See how it works
            </a>
          </div>
        </div>
      </div>

      {uploadMounted && (
        <Suspense fallback={null}>
          <UploadModal
            open={uploadOpen}
            hasExistingText={text.trim().length > 0}
            incomingBatch={incomingBatch}
            openerRef={uploadButtonRef}
            onClose={handleCloseUpload}
            onUseText={handleUseText}
            onAfterUseText={handleAfterUseText}
          />
        </Suspense>
      )}
    </section>
  );
});

