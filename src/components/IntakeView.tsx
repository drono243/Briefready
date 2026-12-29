import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { ChevronRight, Loader2, Mic, RefreshCw } from 'lucide-react';
import { MAX_REQUEST_CHARS, SAMPLE_REQUESTS } from '../types/review.ts';
import type { OcrPage, OcrStoredFile } from '../types/ocr.ts';
import type { MeetingSegment, MeetingStoredAudio } from '../types/meeting.ts';
import { ProofMarkIcon, UploadIcon } from './ProofMarks.tsx';
import { isPlainLeftClick } from '../lib/siteConfig.ts';
import {
  cancelReviewTask,
  finishReviewTask,
  getActiveReviewTask,
  isReviewTaskCurrent,
  startReviewTask,
  subscribeReviewTasks,
  updateReviewTaskStatus,
} from '../lib/reviewTaskRegistry.ts';

const UNIFIED_UPLOAD_ACCEPT =
  '.pdf,.docx,.txt,.md,.jpg,.jpeg,.png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,image/jpeg,image/png';

const OcrQuickCheckCard = lazy(() =>
  import('./OcrQuickCheckCard.tsx').then((m) => ({ default: m.OcrQuickCheckCard }))
);
const MeetingRecorderModal = lazy(() =>
  import('./MeetingRecorderModal.tsx').then((m) => ({ default: m.MeetingRecorderModal }))
);
const MeetingQuickCheckCard = lazy(() =>
  import('./MeetingQuickCheckCard.tsx').then((m) => ({ default: m.MeetingQuickCheckCard }))
);

export interface IntakeMeetingState {
  file: MeetingStoredAudio;
  segments: MeetingSegment[];
  modelUsed: string | null;
  editAllMode?: boolean;
}

export interface IntakeOcrState {
  file: OcrStoredFile;
  pages: OcrPage[];
  modelUsed: string | null;
  editAllMode?: boolean;
}

interface IntakeViewProps {
  reviewId: string;
  text: string;
  onTextChange: (value: string) => void;
  onSubmit: (overrideText?: string) => void;
  isLoading: boolean;
  error: { message: string; canRetry?: boolean } | null;
  onRetry: () => void;
  ocrState: IntakeOcrState | null;
  onOcrReady: (state: IntakeOcrState, targetReviewId: string) => void;
  onOcrUpdateLine: (pageNum: number, lineId: string, nextText: string) => void;
  onOcrUndoLine: (pageNum: number, lineId: string) => void;
  onOcrUndoAll: () => void;
  onOcrRemove: () => void;
  onOcrGetResults: () => void;
  onTrySampleScan: () => void;
  meetingState: IntakeMeetingState | null;
  onMeetingReady: (state: IntakeMeetingState, targetReviewId: string) => void;
  onMeetingUpdateSegment: (segmentId: string, nextText: string) => void;
  onMeetingUndoSegment: (segmentId: string) => void;
  onMeetingRenameSpeaker: (originalSpeaker: string, nextName: string) => void;
  onMeetingUndoAll: () => void;
  onMeetingDelete: () => void;
  onMeetingGetResults: () => void;
  onTrySampleMeeting: () => void;
  onBackgroundTaskError?: (
    targetReviewId: string,
    error: { message: string; canRetry: boolean }
  ) => void;
  onBackgroundTextExtracted?: (targetReviewId: string, text: string) => void;
  onClearSourcesSilent?: () => void;
  projectHeaderSlot?: React.ReactNode;
  onNavigatePrivacy?: (sourceEl?: HTMLElement | null) => void;
}

export const IntakeView = memo(function IntakeView({
  reviewId,
  text,
  onTextChange,
  onSubmit,
  isLoading,
  error,
  onRetry,
  ocrState,
  onOcrReady,
  onOcrUpdateLine,
  onOcrUndoLine,
  onOcrUndoAll,
  onOcrRemove,
  onOcrGetResults,
  onTrySampleScan,
  meetingState,
  onMeetingReady,
  onMeetingUpdateSegment,
  onMeetingUndoSegment,
  onMeetingRenameSpeaker,
  onMeetingUndoAll,
  onMeetingDelete,
  onMeetingGetResults,
  onTrySampleMeeting,
  onBackgroundTaskError,
  onBackgroundTextExtracted,
  onClearSourcesSilent,
  projectHeaderSlot,
  onNavigatePrivacy,
}: IntakeViewProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeReviewIdRef = useRef(reviewId);
  activeReviewIdRef.current = reviewId;
  const lastFileByReviewRef = useRef<Map<string, File>>(new Map());
  const lastAudioByReviewRef = useRef<
    Map<
      string,
      {
        blob: Blob;
        fileName: string;
        consentConfirmed: boolean;
        durationSec: number;
      }
    >
  >(new Map());
  const paperDragDepthRef = useRef(0);

  const [paperDragOver, setPaperDragOver] = useState(false);
  const [, setTaskVersion] = useState(0);
  const [uploadError, setUploadError] = useState<{ message: string; canRetry: boolean } | null>(null);
  const [recorderOpen, setRecorderOpen] = useState(false);
  const [fileAnnouncement, setFileAnnouncement] = useState('');

  // Re-render whenever any task status updates for this review ID.
  useEffect(() => {
    return subscribeReviewTasks(() => {
      setTaskVersion((v) => v + 1);
    });
  }, []);

  // Close recorder (stops mic) and clear transient upload error when switching reviews.
  useEffect(() => {
    setRecorderOpen(false);
    setUploadError(null);
    setPaperDragOver(false);
  }, [reviewId]);

  const activeTask = getActiveReviewTask(reviewId);
  const uploading = Boolean(activeTask && (activeTask.kind === 'extract' || activeTask.kind === 'transcribe'));
  const uploadStatus = uploading ? activeTask?.status ?? '' : '';
  const hasRetryableSource =
    lastFileByReviewRef.current.has(reviewId) || lastAudioByReviewRef.current.has(reviewId);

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
      if (!isOverLimit && !uploading) {
        onSubmit();
      }
    }
  };

  const handleSampleClick = (sampleText: string) => {
    onClearSourcesSilent?.();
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

  const runFile = useCallback(
    async (file: File) => {
      const targetReviewId = activeReviewIdRef.current;
      if (isLoading) return;
      const task = startReviewTask(targetReviewId, 'extract', 'Reading file...');
      if (!task) return; // Block double-clicks for the same review ID.

      lastAudioByReviewRef.current.delete(targetReviewId);
      lastFileByReviewRef.current.set(targetReviewId, file);
      setUploadError(null);
      setFileAnnouncement(`Reading ${file.name}`);

      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        task.controller.abort();
      }, 55_000);

      try {
        const { processUploadedFile } = await import('../lib/ocrClient.ts');
        const outcome = await processUploadedFile(file, {
          signal: task.controller.signal,
          onStatus: (status) => updateReviewTaskStatus(targetReviewId, task.token, status),
        });

        if (!isReviewTaskCurrent(targetReviewId, task.token)) {
          return; // Cancelled — never update anything.
        }

        if (outcome.kind === 'text') {
          if (activeReviewIdRef.current === targetReviewId) {
            setFileAnnouncement(`Text from ${outcome.fileName} extracted. Analysing.`);
            onClearSourcesSilent?.();
            onTextChange(outcome.text);
            finishReviewTask(targetReviewId, task.token);
            onSubmit(outcome.text);
          } else {
            finishReviewTask(targetReviewId, task.token);
            onBackgroundTextExtracted?.(targetReviewId, outcome.text);
          }
          return;
        }

        if (activeReviewIdRef.current === targetReviewId) {
          setFileAnnouncement(`Text extracted from ${outcome.file.name}. Quick check ready.`);
        }
        onOcrReady(
          {
            file: outcome.file,
            pages: outcome.pages,
            modelUsed: outcome.modelUsed,
            editAllMode: false,
          },
          targetReviewId
        );
      } catch (err) {
        if (!isReviewTaskCurrent(targetReviewId, task.token)) {
          return; // Cancelled by user — ignore late error.
        }
        const payload =
          err instanceof DOMException && err.name === 'AbortError'
            ? {
                message: timedOut
                  ? 'Reading this file timed out. Retry or try a smaller file.'
                  : 'Reading this file was cancelled.',
                canRetry: timedOut,
              }
            : err &&
                typeof err === 'object' &&
                'name' in err &&
                err.name === 'UnifiedUploadError'
              ? {
                  message:
                    (err as { message?: string }).message ||
                    'Could not read this file right now. Please retry.',
                  canRetry: Boolean((err as { canRetry?: boolean }).canRetry),
                }
              : {
                  message: 'Could not read this file right now. Please retry.',
                  canRetry: true,
                };

        if (activeReviewIdRef.current === targetReviewId) {
          setUploadError(payload);
        } else {
          onBackgroundTaskError?.(targetReviewId, payload);
        }
      } finally {
        window.clearTimeout(timeoutId);
        finishReviewTask(targetReviewId, task.token);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [
      isLoading,
      onBackgroundTaskError,
      onBackgroundTextExtracted,
      onMeetingDelete,
      onOcrReady,
      onOcrRemove,
      onSubmit,
      onTextChange,
    ]
  );

  const runAudio = useCallback(
    async (payload: {
      blob: Blob;
      fileName: string;
      consentConfirmed: boolean;
      durationSec: number;
    }) => {
      const targetReviewId = activeReviewIdRef.current;
      if (isLoading) return;
      const task = startReviewTask(targetReviewId, 'transcribe', 'Checking audio...');
      if (!task) return; // Block double-clicks for the same review ID.

      lastFileByReviewRef.current.delete(targetReviewId);
      lastAudioByReviewRef.current.set(targetReviewId, payload);
      setRecorderOpen(false);
      setUploadError(null);
      setFileAnnouncement(`Transcribing ${payload.fileName}`);

      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        task.controller.abort();
      }, 95_000);

      try {
        const { transcribeMeetingAudio } = await import('../lib/meetingClient.ts');
        const result = await transcribeMeetingAudio({
          blob: payload.blob,
          fileName: payload.fileName,
          consentConfirmed: payload.consentConfirmed,
          knownDurationSec: payload.durationSec,
          signal: task.controller.signal,
          onStatus: (status) => updateReviewTaskStatus(targetReviewId, task.token, status),
        });

        if (!isReviewTaskCurrent(targetReviewId, task.token)) {
          return; // Cancelled — never update anything.
        }

        if (activeReviewIdRef.current === targetReviewId) {
          setFileAnnouncement(`Transcript ready for ${result.file.name}. Quick check open.`);
        }
        onMeetingReady(
          {
            file: result.file,
            segments: result.segments,
            modelUsed: result.modelUsed,
            editAllMode: false,
          },
          targetReviewId
        );
      } catch (err) {
        if (!isReviewTaskCurrent(targetReviewId, task.token)) {
          return; // Cancelled by user — ignore late error.
        }
        const errPayload =
          err instanceof DOMException && err.name === 'AbortError'
            ? {
                message: timedOut
                  ? 'Transcribing this recording timed out. Retry without losing your recording.'
                  : 'Transcription was cancelled.',
                canRetry: timedOut,
              }
            : err &&
                typeof err === 'object' &&
                'name' in err &&
                err.name === 'MeetingUploadError'
              ? {
                  message:
                    (err as { message?: string }).message ||
                    'Could not transcribe this recording right now.',
                  canRetry: Boolean((err as { canRetry?: boolean }).canRetry),
                }
              : {
                  message: 'Could not transcribe this recording right now. Please retry.',
                  canRetry: true,
                };

        if (activeReviewIdRef.current === targetReviewId) {
          setUploadError(errPayload);
        } else {
          onBackgroundTaskError?.(targetReviewId, errPayload);
        }
      } finally {
        window.clearTimeout(timeoutId);
        finishReviewTask(targetReviewId, task.token);
      }
    },
    [isLoading, onBackgroundTaskError, onMeetingReady]
  );

  const handleCancelUpload = () => {
    cancelReviewTask(activeReviewIdRef.current);
    setFileAnnouncement('Cancelled.');
  };

  const handleRetryUpload = () => {
    const targetId = activeReviewIdRef.current;
    const audio = lastAudioByReviewRef.current.get(targetId);
    if (audio) {
      void runAudio(audio);
      return;
    }
    const file = lastFileByReviewRef.current.get(targetId);
    if (file) {
      void runFile(file);
    }
  };

  const hasDraggedFiles = (event: DragEvent<HTMLElement>): boolean => {
    return Array.from(event.dataTransfer?.types ?? []).includes('Files');
  };

  const handlePaperDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event) || isLoading || uploading) return;
    event.preventDefault();
    paperDragDepthRef.current += 1;
    setPaperDragOver(true);
  };

  const handlePaperDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event) || isLoading || uploading) return;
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
    if (!hasDraggedFiles(event) || isLoading || uploading) return;
    event.preventDefault();
    paperDragDepthRef.current = 0;
    setPaperDragOver(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) {
      void runFile(dropped);
    }
  };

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
              Paste one client message or drop a file. BriefReady separates stated facts from vague wording and lists what was never decided.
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

        {/* Right 7 columns: Single unified upload + Ruled Paper input tile + Quick check card */}
        <div className="lg:col-span-7 min-w-0 space-y-6">
          <div
            onDragEnter={handlePaperDragEnter}
            onDragOver={handlePaperDragOver}
            onDragLeave={handlePaperDragLeave}
            onDrop={handlePaperDrop}
            className={`hero-enter hero-enter-input card-surface rounded-[24px] p-6 sm:p-8 flex flex-col transition-colors duration-150 ${
              paperDragOver ? 'border-dashed border-line-strong bg-surface-raised' : ''
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={UNIFIED_UPLOAD_ACCEPT}
              className="sr-only"
              aria-label="Upload PDF, DOCX, TXT, MD, JPG, or PNG file"
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                if (chosen) void runFile(chosen);
              }}
            />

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
                    className="min-h-[44px] px-1 inline-flex items-center text-[13px] leading-[20px] font-medium text-ink underline underline-offset-4 hover:opacity-80 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    Keep the first {MAX_REQUEST_CHARS.toLocaleString('en-US')} characters
                  </button>
                )}
                <span
                  className={`type-counter ${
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
              disabled={isLoading || uploading}
              placeholder="Paste the client's email or message here, or drop a PDF, DOCX, TXT, MD, JPG, or PNG..."
              className="paper-ruled w-full min-h-[220px] resize-none rounded-[12px] border border-line bg-surface-raised px-4 py-3 text-[16px] leading-[28px] text-ink placeholder:text-ink-3 transition-colors duration-200 focus:border-line-strong disabled:opacity-60"
            />

            {uploading && (
              <div
                role="status"
                aria-live="polite"
                className="mt-4 rounded-[14px] border border-line bg-surface-raised px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <Loader2 size={18} className="animate-spin text-ink shrink-0" aria-hidden="true" />
                  <span className="text-[14px] leading-[20px] font-medium text-ink">
                    {uploadStatus || 'Reading file...'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCancelUpload}
                  className="min-h-[44px] px-4 rounded-full border border-line-strong bg-surface text-ink text-[13px] font-medium cursor-pointer hover:bg-surface-sunk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  Cancel
                </button>
              </div>
            )}

            {uploadError && !uploading && (
              <div
                role="alert"
                className="mt-4 rounded-[16px] border border-conflict-border bg-conflict-bg px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <p className="text-[14px] leading-[21px] text-conflict">
                  {uploadError.message}
                </p>
                {uploadError.canRetry && hasRetryableSource && (
                  <button
                    type="button"
                    onClick={handleRetryUpload}
                    className="min-h-[44px] px-4 rounded-full border border-conflict-border bg-surface text-ink text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:bg-surface-sunk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            )}

            {ocrState && !uploading && (
              <Suspense
                fallback={
                  <div className="mt-4 h-24 rounded-[18px] bg-surface-raised border border-line animate-skeleton" />
                }
              >
                <OcrQuickCheckCard
                  file={ocrState.file}
                  pages={ocrState.pages}
                  isSubmitting={isLoading}
                  defaultShowAll={ocrState.editAllMode}
                  error={error}
                  onUpdateLine={onOcrUpdateLine}
                  onUndoLine={onOcrUndoLine}
                  onUndoAll={onOcrUndoAll}
                  onRemove={() => {
                    onOcrRemove();
                  }}
                  onGetResults={onOcrGetResults}
                />
              </Suspense>
            )}

            {meetingState && !uploading && (
              <Suspense
                fallback={
                  <div className="mt-4 h-24 rounded-[18px] bg-surface-raised border border-line animate-skeleton" />
                }
              >
                <MeetingQuickCheckCard
                  file={meetingState.file}
                  segments={meetingState.segments}
                  isSubmitting={isLoading}
                  defaultShowAll={meetingState.editAllMode}
                  error={error}
                  onUpdateSegment={onMeetingUpdateSegment}
                  onUndoSegment={onMeetingUndoSegment}
                  onRenameSpeaker={onMeetingRenameSpeaker}
                  onUndoAll={onMeetingUndoAll}
                  onDeleteRecording={() => {
                    onMeetingDelete();
                  }}
                  onGetResults={onMeetingGetResults}
                />
              </Suspense>
            )}

            {error && !ocrState && !meetingState && (
              <div
                role="alert"
                className="mt-4 rounded-[16px] border border-conflict-border bg-conflict-bg px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <p className="text-[14px] leading-[21px] text-conflict">
                  {error.message}
                </p>
                {error.canRetry && (
                  <button
                    type="button"
                    disabled={isLoading || uploading}
                    onClick={onRetry}
                    className="min-h-[44px] px-4 rounded-full border border-conflict-border bg-surface text-ink text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-200 hover:bg-surface-sunk disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            )}

            <div className="mt-5 pt-5 border-t border-line flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3 min-w-0 max-w-full">
                {!ocrState && !meetingState && (
                  <button
                    type="button"
                    onClick={() => onSubmit()}
                    disabled={isLoading || uploading || isOverLimit}
                    className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium whitespace-nowrap cursor-pointer transition-opacity duration-200 hover:opacity-90 disabled:opacity-50 disabled:cursor-default"
                  >
                    {isLoading ? 'Analysing...' : 'Get results'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading || uploading}
                  className="min-h-[44px] px-5 rounded-full border border-line/70 bg-transparent text-ink-3 text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors duration-200 hover:text-ink-2 hover:border-line hover:bg-surface-raised disabled:opacity-50"
                >
                  <UploadIcon size={16} />
                  Upload file
                </button>
                <button
                  type="button"
                  onClick={() => setRecorderOpen(true)}
                  disabled={isLoading || uploading}
                  className="min-h-[44px] px-5 rounded-full border border-line bg-transparent text-ink-2 text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors duration-200 hover:text-ink hover:border-line-strong hover:bg-surface-raised disabled:opacity-50"
                >
                  <Mic size={16} aria-hidden="true" />
                  Record meeting
                </button>
              </div>
              <span className="text-[13px] leading-[20px] text-ink-3">
                Docs (PDF, DOCX, TXT, MD up to 5 MB) · Scans/images (PDF, JPG, PNG) &amp; audio (MP3, WAV, M4A, WEBM, MP4) up to 3 MB
              </span>
            </div>
          </div>

          <p className="hero-enter hero-enter-input -mt-3 px-1 text-[12px] sm:text-[13px] leading-[19px] text-ink-3">
            Submitted text, scans, and audio go to Gemini via our server. Projects stay saved in this browser.{' '}
            <a
              href="/privacy"
              onClick={(e) => {
                if (!onNavigatePrivacy || !isPlainLeftClick(e)) return;
                e.preventDefault();
                onNavigatePrivacy(e.currentTarget);
              }}
              className="text-ink-2 underline underline-offset-4 hover:text-ink transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink rounded-sm"
            >
              Privacy
            </a>
          </p>

          {recorderOpen && (
            <Suspense fallback={null}>
              <MeetingRecorderModal
                open={recorderOpen}
                onClose={() => setRecorderOpen(false)}
                onAudioReady={(payload) => void runAudio(payload)}
                onTrySampleMeeting={() => {
                  setRecorderOpen(false);
                  lastAudioByReviewRef.current.delete(activeReviewIdRef.current);
                  setUploadError(null);
                  onTrySampleMeeting();
                }}
              />
            </Suspense>
          )}

          {/* Sample rows + quiet sample scan & meeting links */}
          <div className="hero-enter hero-enter-samples">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h2 className="text-[14px] leading-[20px] font-medium text-ink-2">
                Or start from a sample
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <button
                  type="button"
                  disabled={isLoading || uploading}
                  onClick={onTrySampleMeeting}
                  className="min-h-[44px] inline-flex items-center text-[13px] leading-[20px] font-medium text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  Try sample meeting
                </button>
                <button
                  type="button"
                  disabled={isLoading || uploading}
                  onClick={onTrySampleScan}
                  className="min-h-[44px] inline-flex items-center text-[13px] leading-[20px] font-medium text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  Try sample scan
                </button>
              </div>
            </div>
            <div className="card-surface rounded-[20px] overflow-hidden divide-y divide-line">
              {SAMPLE_REQUESTS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => handleSampleClick(sample.text)}
                  disabled={isLoading || uploading}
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
              className="inline-flex items-center min-h-[44px] text-[14px] leading-[20px] text-ink-2 underline underline-offset-4 hover:text-ink transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              See how it works
            </a>
          </div>
        </div>
      </div>
    </section>
  );
});
