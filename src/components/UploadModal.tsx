import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  FILE_MESSAGES,
  FileExtractError,
  extractTextFromFile,
  formatFileSize,
  truncateMiddle,
  type FileExtractResult,
} from '../lib/fileExtract.ts';
import {
  AlertCircleIcon,
  CheckSmallIcon,
  CloseIcon,
  FileIcon,
  UploadIcon,
} from './ProofMarks.tsx';

import { SwapText } from './TextSwap.tsx';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

type ModalState = 'closed' | 'open' | 'closing';
type ModalPhase = 'idle' | 'reading' | 'done' | 'error';

export interface IncomingFileBatch {
  id: number;
  file: File;
  multipleDropped: boolean;
}

interface UploadModalProps {
  open: boolean;
  hasExistingText: boolean;
  incomingBatch: IncomingFileBatch | null;
  openerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onUseText: (text: string, fileName: string) => void;
  onAfterUseText?: () => void;
  onOpenScan?: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function UploadModal({
  open,
  hasExistingText,
  incomingBatch,
  openerRef,
  onClose,
  onUseText,
  onAfterUseText,
  onOpenScan,
}: UploadModalProps) {
  const [modalState, setModalState] = useState<ModalState>('closed');
  const [phase, setPhase] = useState<ModalPhase>('idle');
  const [pct, setPct] = useState(0);
  const [liveStatus, setLiveStatus] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [result, setResult] = useState<FileExtractResult | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [multipleNotice, setMultipleNotice] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const modalRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);
  const skipRestoreFocusRef = useRef(false);
  const handledBatchIdRef = useRef<number | null>(null);
  const activeRunIdRef = useRef(0);
  const savedScrollYRef = useRef<number | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const abortActiveRead = useCallback(() => {
    activeRunIdRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const resetToIdle = useCallback(() => {
    abortActiveRead();
    setPhase('idle');
    setPct(0);
    setLiveStatus('');
    setFileName('');
    setFileSize(0);
    setResult(null);
    setErrorMessage('');
    setErrorCode(null);
    setMultipleNotice(false);
    setDragOver(false);
    dragDepthRef.current = 0;
  }, [abortActiveRead]);

  const startFile = useCallback(
    async (file: File, multipleDropped: boolean) => {
      abortActiveRead();
      const runId = activeRunIdRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      setFileName(file.name || 'document');
      setFileSize(file.size);
      setResult(null);
      setErrorMessage('');
      setErrorCode(null);
      setMultipleNotice(multipleDropped);
      setPct(0);
      setLiveStatus('Reading');
      setPhase('reading');

      try {
        const extracted = await extractTextFromFile(file, {
          signal: controller.signal,
          onProgress: ({ percent, statusText }) => {
            if (activeRunIdRef.current !== runId) return;
            setPct(Math.max(0, Math.min(100, Math.round(percent))));
            setLiveStatus(statusText);
          },
        });

        if (activeRunIdRef.current !== runId) return;
        abortRef.current = null;
        setPct(100);
        setResult(extracted);
        setPhase('done');
        const wordsLabel = `${extracted.wordCount.toLocaleString('en-US')} ${
          extracted.wordCount === 1 ? 'word' : 'words'
        }`;
        const pagesLabel =
          extracted.pageCount !== undefined
            ? `, ${extracted.pageCount} ${extracted.pageCount === 1 ? 'page' : 'pages'}`
            : '';
        setLiveStatus(`Ready. ${wordsLabel}${pagesLabel}.`);
      } catch (err) {
        if (activeRunIdRef.current !== runId) return;
        abortRef.current = null;
        if (err instanceof FileExtractError && err.code === 'ABORTED') {
          return;
        }
        const message =
          err instanceof FileExtractError
            ? err.message
            : FILE_MESSAGES.DAMAGED;
        setErrorCode(err instanceof FileExtractError ? err.code : 'DAMAGED');
        setErrorMessage(message);
        setLiveStatus(message);
        setPhase('error');
      }
    },
    [abortActiveRead]
  );

  // Sync open prop with transitions.dev state machine ("closed" -> "open" -> "closing" -> "closed").
  useEffect(() => {
    if (open) {
      clearCloseTimer();
      skipRestoreFocusRef.current = false;
      if (modalState === 'closed') {
        previousFocusRef.current = document.activeElement as HTMLElement | null;
      }
      // Force transition frame when reopening immediately from closed.
      const raf = window.requestAnimationFrame(() => {
        setModalState('open');
      });
      return () => window.cancelAnimationFrame(raf);
    }

    if (modalState === 'open') {
      abortActiveRead();
      setModalState('closing');
      const delay = prefersReducedMotion() ? 0 : 150;
      clearCloseTimer();
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        setModalState('closed');
        resetToIdle();
      }, delay);
    } else if (modalState === 'closing') {
      // Closing timer already scheduled.
    }
  }, [open, modalState, abortActiveRead, clearCloseTimer, resetToIdle]);

  // Trigger dropped file extraction when opened with a dropped batch.
  useEffect(() => {
    if (!open || !incomingBatch) return;
    if (handledBatchIdRef.current === incomingBatch.id) return;
    handledBatchIdRef.current = incomingBatch.id;
    void startFile(incomingBatch.file, incomingBatch.multipleDropped);
  }, [open, incomingBatch, startFile]);

  // Make background shell inert and scroll-lock body while modal is visible.
  useEffect(() => {
    if (modalState === 'closed') return;

    const shell = document.getElementById('app-shell');
    if (shell) {
      shell.setAttribute('inert', '');
      shell.setAttribute('aria-hidden', 'true');
    }

    const scrollY = window.scrollY;
    savedScrollYRef.current = scrollY;
    const body = document.body;
    const prevPosition = body.style.position;
    const prevTop = body.style.top;
    const prevLeft = body.style.left;
    const prevRight = body.style.right;
    const prevWidth = body.style.width;
    const prevOverflow = body.style.overflow;

    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';

    return () => {
      if (shell) {
        shell.removeAttribute('inert');
        shell.removeAttribute('aria-hidden');
      }
      body.style.position = prevPosition;
      body.style.top = prevTop;
      body.style.left = prevLeft;
      body.style.right = prevRight;
      body.style.width = prevWidth;
      body.style.overflow = prevOverflow;

      const restoreY = savedScrollYRef.current;
      savedScrollYRef.current = null;
      if (restoreY !== null) {
        window.scrollTo({ top: restoreY, behavior: 'instant' as ScrollBehavior });
      }
    };
  }, [modalState]);

  // Move focus into dialog on open; restore focus to opener when closing without "Use text".
  useEffect(() => {
    if (modalState === 'open') {
      const raf = window.requestAnimationFrame(() => {
        const dialog = modalRef.current;
        if (!dialog) return;
        const focusables = dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
        const preferred = dialog.querySelector<HTMLElement>('.up-btn:not(.is-secondary):not([disabled])');
        (preferred ?? focusables[0] ?? dialog).focus();
      });
      return () => window.cancelAnimationFrame(raf);
    }

    if (modalState === 'closed') {
      if (skipRestoreFocusRef.current) {
        skipRestoreFocusRef.current = false;
        previousFocusRef.current = null;
        if (onAfterUseText) {
          window.requestAnimationFrame(() => onAfterUseText());
        }
        return;
      }
      const target = openerRef.current ?? previousFocusRef.current;
      if (target && typeof target.focus === 'function' && document.contains(target)) {
        previousFocusRef.current = null;
        window.requestAnimationFrame(() => target.focus());
      }
    }
  }, [modalState, openerRef, onAfterUseText]);

  // Focus trap + Escape key handling while modal is open.
  useEffect(() => {
    if (modalState !== 'open') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        abortActiveRead();
        onClose();
        return;
      }

      if (event.key === 'Tab') {
        const dialog = modalRef.current;
        if (!dialog) return;
        const focusables = Array.from(
          dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) {
          event.preventDefault();
          dialog.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || active === first || !dialog.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else {
          if (!active || active === last || !dialog.contains(active)) {
            event.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalState, abortActiveRead, onClose]);

  // Clean up any timers and active workers/abort controllers on unmount.
  useEffect(() => {
    return () => {
      clearCloseTimer();
      abortActiveRead();
    };
  }, [clearCloseTimer, abortActiveRead]);

  const handleClose = () => {
    abortActiveRead();
    onClose();
  };

  const handlePrimaryClick = () => {
    if (phase === 'idle' || phase === 'error') {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
        fileInputRef.current.click();
      }
      return;
    }
    if (phase === 'done' && result) {
      skipRestoreFocusRef.current = true;
      const textToInsert = result.text;
      const chosenName = fileName;
      onClose();
      onUseText(textToInsert, chosenName);
    }
  };

  const handleFileChange = () => {
    const files = fileInputRef.current?.files;
    if (!files || files.length === 0) return;
    void startFile(files[0], files.length > 1);
  };

  const hasDraggedFiles = (event: DragEvent<HTMLElement>): boolean => {
    return Array.from(event.dataTransfer?.types ?? []).includes('Files');
  };

  const handleZoneDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event) || phase === 'reading') return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    setDragOver(true);
  };

  const handleZoneDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event) || phase === 'reading') return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleZoneDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragOver(false);
    }
  };

  const handleZoneDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event) || phase === 'reading') return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setDragOver(false);
    const files = event.dataTransfer.files;
    if (!files || files.length === 0) return;
    void startFile(files[0], files.length > 1);
  };

  if (typeof document === 'undefined' || (!open && modalState === 'closed')) {
    return null;
  }

  const iconState = phase === 'done' ? 'b' : phase === 'error' ? 'c' : 'a';
  const primaryLabel =
    phase === 'idle'
      ? 'Choose file'
      : phase === 'reading'
        ? 'Reading'
        : phase === 'done'
          ? 'Use text'
          : 'Try another file';
  const statusLabel =
    phase === 'done'
      ? 'Ready'
      : phase === 'error'
        ? 'Could not read'
        : 'Reading';

  const resultMeta =
    result !== null
      ? `${result.wordCount.toLocaleString('en-US')} ${result.wordCount === 1 ? 'word' : 'words'}${
          result.pageCount !== undefined
            ? ` · ${result.pageCount} ${result.pageCount === 1 ? 'page' : 'pages'}`
            : ''
        }`
      : '';

  const shownFileName = truncateMiddle(fileName, 30);

  return createPortal(
    <div
      className={'up-scrim' + (modalState === 'open' ? ' is-open' : '')}
      onClick={handleClose}
      style={{ visibility: modalState !== 'closed' ? 'visible' : 'hidden' }}
    >
      <div
        ref={modalRef}
        className={
          'up-modal' +
          (modalState === 'open'
            ? ' is-open'
            : modalState === 'closing'
              ? ' is-closing'
              : '')
        }
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-modal-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt,.md"
          onChange={handleFileChange}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
        />

        <div className="up-head">
          <div className="up-head-txt">
            <h2 id="upload-modal-title" className="up-title">
              Upload file
            </h2>
            <p className="up-meta">PDF, DOCX, TXT or MD, up to 5 MB</p>
          </div>
          <button
            type="button"
            className="up-x"
            aria-label="Close"
            onClick={handleClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div
          className={'up-zone' + (dragOver ? ' is-drag-over' : '')}
          data-phase={phase}
          onDragEnter={handleZoneDragEnter}
          onDragOver={handleZoneDragOver}
          onDragLeave={handleZoneDragLeave}
          onDrop={handleZoneDrop}
        >
          <div className="up-drop">
            <UploadIcon size={24} className="text-ink-2" />
            <p className="text-[14px] leading-[20px] text-ink">
              Drop a file here or choose one
            </p>
            {hasExistingText && (
              <p className="up-meta">This will replace the text in the box.</p>
            )}
          </div>

          <div className="up-file">
            <div className="up-row">
              <div className="up-ico" aria-hidden="true">
                <div className="t-icon-swap" data-state={iconState}>
                  <span className="t-icon" data-icon="a">
                    <FileIcon size={18} />
                  </span>
                  <span className="t-icon" data-icon="b">
                    <CheckSmallIcon size={18} />
                  </span>
                  <span className="t-icon" data-icon="c">
                    <AlertCircleIcon size={18} />
                  </span>
                </div>
              </div>
              <div className="up-row-txt">
                <div className="up-name">{shownFileName}</div>
                <div className="up-meta">
                  <SwapText text={statusLabel} /> · {formatFileSize(fileSize)}
                </div>
              </div>
              {phase !== 'error' && <span className="up-pct">{pct}%</span>}
            </div>

            {phase === 'reading' && (
              <>
                <div
                  className="up-bar"
                  role="progressbar"
                  aria-label="Reading progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct}
                >
                  <div
                    className="up-fill"
                    style={{ transform: `scaleX(${pct / 100})` }}
                  />
                </div>
                {liveStatus && liveStatus !== 'Reading' && (
                  <p className="up-meta">{liveStatus}</p>
                )}
              </>
            )}

            {phase === 'done' && (
              <>
                <div
                  className="up-bar"
                  role="progressbar"
                  aria-label="Reading progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={100}
                >
                  <div className="up-fill" style={{ transform: 'scaleX(1)' }} />
                </div>
                <p className="up-meta">{resultMeta}</p>
              </>
            )}

            {phase === 'error' && (
              <div className="space-y-2">
                <p className="up-error-text">{errorMessage}</p>
                {errorCode === 'NO_TEXT' && onOpenScan && (
                  <button
                    type="button"
                    onClick={() => {
                      abortActiveRead();
                      skipRestoreFocusRef.current = true;
                      onClose();
                      onOpenScan();
                    }}
                    className="min-h-[34px] px-3.5 rounded-full border border-line-strong bg-surface text-ink text-[12px] font-medium cursor-pointer hover:bg-surface-sunk"
                  >
                    Open OCR scanner
                  </button>
                )}
              </div>
            )}

            {multipleNotice && (
              <p className="up-meta">Only the first file was used.</p>
            )}
          </div>
        </div>

        <p aria-live="polite" className="sr-only">
          {liveStatus}
        </p>

        <p className="up-privacy">
          Files are read in your browser. Only the text is sent for review.
        </p>

        <div className="up-foot">
          <button
            type="button"
            className="up-btn is-secondary"
            onClick={handleClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="up-btn"
            onClick={handlePrimaryClick}
            disabled={phase === 'reading'}
          >
            <SwapText text={primaryLabel} />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default UploadModal;
