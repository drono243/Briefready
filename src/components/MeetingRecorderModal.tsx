import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import { Mic, Monitor, Pause, Play, RefreshCw, Square, Trash2, Upload, X } from 'lucide-react';
import {
  MAX_MEETING_DURATION_SEC,
  MAX_MEETING_FILE_BYTES,
  MEETING_FILE_ERROR_MESSAGES,
  formatAudioSize,
  formatTimestamp,
} from '../lib/meetingValidation.ts';
import { MEETING_UPLOAD_ACCEPT } from '../lib/meetingClient.ts';
import {
  ONLINE_MEETING_STEPS,
  OnlineMeetingCaptureError,
  detectOnlineMeetingSupport,
  startOnlineMeetingCapture,
  type OnlineMeetingCapture,
} from '../lib/onlineMeetingAudio.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface MeetingRecorderModalProps {
  open: boolean;
  onClose: () => void;
  onAudioReady: (payload: {
    blob: Blob;
    fileName: string;
    consentConfirmed: boolean;
    durationSec: number;
  }) => void;
  onTrySampleMeeting: () => void;
}

type RecorderPhase = 'idle' | 'recording' | 'paused';
type ModalTab = 'record' | 'online' | 'upload';

const RECORDING_BITRATE_BPS = 32_000; // 32 kbps (~2.4 MB for a full 10-minute call)
const SAFE_RECORD_BYTES_LIMIT = MAX_MEETING_FILE_BYTES - 256 * 1024; // 2.75 MB (auto-stop safely before 3 MB)

function pickRecordingMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return undefined;
}

function extensionForMime(mime: string): string {
  if (mime.includes('mp4')) return 'm4a';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  return 'webm';
}

export function MeetingRecorderModal({
  open,
  onClose,
  onAudioReady,
  onTrySampleMeeting,
}: MeetingRecorderModalProps) {
  const [tab, setTab] = useState<ModalTab>('record');
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedBytes, setRecordedBytes] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [meetingLevel, setMeetingLevel] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCanRetry, setErrorCanRetry] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [starting, setStarting] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<'record' | 'online'>('record');

  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onlineCaptureRef = useRef<OnlineMeetingCapture | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const bytesRef = useRef(0);
  const discardOnStopRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const phaseRef = useRef<RecorderPhase>('idle');
  phaseRef.current = phase;
  const stopRecorderCleanlyRef = useRef<(discard: boolean) => void>(() => {});

  const isMicSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const onlineSupport = detectOnlineMeetingSupport();

  const cleanupResources = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (onlineCaptureRef.current) {
      onlineCaptureRef.current.stopAll();
      onlineCaptureRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setAudioLevel(0);
    setMeetingLevel(0);
    setMicLevel(0);
  }, []);

  const stopRecorderCleanly = useCallback(
    (discard: boolean) => {
      discardOnStopRef.current = discard;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          cleanupResources();
          setPhase('idle');
          setElapsedSec(0);
          setRecordedBytes(0);
          chunksRef.current = [];
        }
      } else {
        cleanupResources();
        setPhase('idle');
        if (discard) {
          setElapsedSec(0);
          setRecordedBytes(0);
          chunksRef.current = [];
          elapsedRef.current = 0;
          bytesRef.current = 0;
        }
      }
    },
    [cleanupResources]
  );
  stopRecorderCleanlyRef.current = stopRecorderCleanly;

  // Warn user before leaving/refreshing and stop all tracks on pagehide while active.
  useEffect(() => {
    if (phase === 'idle') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const onPageHide = () => {
      discardOnStopRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore teardown error.
        }
      }
      cleanupResources();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [phase, cleanupResources]);

  // Stop mic and tab share immediately if modal closes (e.g., route change or Back/Forward).
  useEffect(() => {
    if (open) return;
    if (phaseRef.current !== 'idle') {
      stopRecorderCleanly(true);
    } else {
      cleanupResources();
    }
    setConfirmDiscardOpen(false);
    setErrorCanRetry(false);
  }, [open, cleanupResources, stopRecorderCleanly]);

  // Escape handling and initial focus.
  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setErrorCanRetry(false);
    closeBtnRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDiscardOpen) return;
        e.preventDefault();
        if (phaseRef.current !== 'idle') {
          setConfirmDiscardOpen(true);
          return;
        }
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, confirmDiscardOpen, onClose]);

  // Clean up tracks if modal unmounts unexpectedly.
  useEffect(() => {
    return () => {
      discardOnStopRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore teardown error.
        }
      }
      cleanupResources();
    };
  }, [cleanupResources]);

  const startTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      if (phaseRef.current !== 'recording') return;
      elapsedRef.current += 1;
      setElapsedSec(elapsedRef.current);
      if (elapsedRef.current >= MAX_MEETING_DURATION_SEC) {
        stopRecorderCleanly(false);
      }
    }, 1000);
  }, [stopRecorderCleanly]);

  const handleStartRecording = async () => {
    if (!consent || starting || phase !== 'idle') return;
    if (!isMicSupported) {
      setErrorMsg('Your browser does not support microphone recording. Upload an audio file instead.');
      return;
    }

    setStarting(true);
    setErrorMsg(null);
    setErrorCanRetry(false);
    setActiveMode('record');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // Setup live RMS level meter for visual feedback.
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const buf = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!audioCtxRef.current) return;
            analyser.getByteTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i++) {
              const v = (buf[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / buf.length);
            setAudioLevel(phaseRef.current === 'recording' ? Math.min(1, rms * 4.5) : 0);
            rafRef.current = window.requestAnimationFrame(tick);
          };
          rafRef.current = window.requestAnimationFrame(tick);
        } catch {
          // Level meter is optional.
        }
      }

      const chosenMime = pickRecordingMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime, audioBitsPerSecond: RECORDING_BITRATE_BPS })
        : new MediaRecorder(stream, { audioBitsPerSecond: RECORDING_BITRATE_BPS });
      recorderRef.current = recorder;
      chunksRef.current = [];
      elapsedRef.current = 0;
      bytesRef.current = 0;
      discardOnStopRef.current = false;
      setElapsedSec(0);
      setRecordedBytes(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          if (bytesRef.current + ev.data.size > MAX_MEETING_FILE_BYTES) {
            stopRecorderCleanly(false);
            return;
          }
          chunksRef.current.push(ev.data);
          bytesRef.current += ev.data.size;
          setRecordedBytes(bytesRef.current);
          if (bytesRef.current >= SAFE_RECORD_BYTES_LIMIT) {
            stopRecorderCleanly(false);
          }
        }
      };

      recorder.onstop = () => {
        const shouldDiscard = discardOnStopRef.current;
        const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
        const finalDuration = elapsedRef.current;
        const blobs = [...chunksRef.current];
        cleanupResources();
        recorderRef.current = null;
        chunksRef.current = [];
        elapsedRef.current = 0;
        bytesRef.current = 0;
        setPhase('idle');
        setElapsedSec(0);
        setRecordedBytes(0);

        if (shouldDiscard) return;

        const combined = new Blob(blobs, { type: mimeType });
        if (combined.size === 0) {
          setErrorMsg('No audio was captured. Check your microphone and try again.');
          return;
        }
        const ext = extensionForMime(mimeType);
        const stamp = new Date().toISOString().slice(11, 16).replace(':', '');
        onAudioReady({
          blob: combined,
          fileName: `meeting-recording-${stamp}.${ext}`,
          consentConfirmed: true,
          durationSec: Math.max(1, finalDuration),
        });
      };

      recorder.start(1000);
      setPhase('recording');
      startTimer();
    } catch (err) {
      cleanupResources();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg(
          'Microphone access was denied. Allow microphone permission in your browser settings, or upload an audio file instead.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMsg('No microphone was found on this device. You can upload an audio file instead.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setErrorMsg('Your microphone is in use by another app. Close it and try again.');
      } else {
        setErrorMsg('Could not start recording. Check microphone permissions or upload an audio file.');
      }
    } finally {
      setStarting(false);
    }
  };

  const handleStartOnlineRecording = async () => {
    if (!consent || starting || phase !== 'idle') return;
    if (!onlineSupport.supported) {
      setErrorMsg(
        onlineSupport.reason ?? 'Online meeting recording requires desktop Chrome or Edge.'
      );
      setErrorCanRetry(false);
      return;
    }

    setStarting(true);
    setErrorMsg(null);
    setErrorCanRetry(false);
    setActiveMode('online');

    try {
      const capture = await startOnlineMeetingCapture({
        onShareEnded: () => {
          // User ended tab sharing from browser UI: keep everything recorded so far.
          stopRecorderCleanlyRef.current(false);
        },
      });
      onlineCaptureRef.current = capture;

      const tickLevels = () => {
        if (!onlineCaptureRef.current) return;
        if (phaseRef.current === 'recording') {
          const levels = onlineCaptureRef.current.getLevels();
          setMeetingLevel(levels.meetingLevel);
          setMicLevel(levels.micLevel);
        } else {
          setMeetingLevel(0);
          setMicLevel(0);
        }
        rafRef.current = window.requestAnimationFrame(tickLevels);
      };
      rafRef.current = window.requestAnimationFrame(tickLevels);

      const chosenMime = pickRecordingMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(capture.mixedStream, { mimeType: chosenMime, audioBitsPerSecond: RECORDING_BITRATE_BPS })
        : new MediaRecorder(capture.mixedStream, { audioBitsPerSecond: RECORDING_BITRATE_BPS });
      recorderRef.current = recorder;
      chunksRef.current = [];
      elapsedRef.current = 0;
      bytesRef.current = 0;
      discardOnStopRef.current = false;
      setElapsedSec(0);
      setRecordedBytes(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          if (bytesRef.current + ev.data.size > MAX_MEETING_FILE_BYTES) {
            stopRecorderCleanly(false);
            return;
          }
          chunksRef.current.push(ev.data);
          bytesRef.current += ev.data.size;
          setRecordedBytes(bytesRef.current);
          if (bytesRef.current >= SAFE_RECORD_BYTES_LIMIT) {
            stopRecorderCleanly(false);
          }
        }
      };

      recorder.onstop = () => {
        const shouldDiscard = discardOnStopRef.current;
        const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
        const finalDuration = elapsedRef.current;
        const blobs = [...chunksRef.current];
        cleanupResources();
        recorderRef.current = null;
        chunksRef.current = [];
        elapsedRef.current = 0;
        bytesRef.current = 0;
        setPhase('idle');
        setElapsedSec(0);
        setRecordedBytes(0);

        if (shouldDiscard) return;

        const combined = new Blob(blobs, { type: mimeType });
        if (combined.size === 0) {
          setErrorMsg(
            'No audio was captured. Make sure "Share tab audio" is enabled and your mic is working, then retry.'
          );
          setErrorCanRetry(true);
          return;
        }
        const ext = extensionForMime(mimeType);
        const stamp = new Date().toISOString().slice(11, 16).replace(':', '');
        onAudioReady({
          blob: combined,
          fileName: `online-meeting-${stamp}.${ext}`,
          consentConfirmed: true,
          durationSec: Math.max(1, finalDuration),
        });
      };

      recorder.start(1000);
      setPhase('recording');
      startTimer();
    } catch (err) {
      cleanupResources();
      if (err instanceof OnlineMeetingCaptureError) {
        setErrorMsg(err.message);
        setErrorCanRetry(err.canRetry);
      } else {
        setErrorMsg('Could not start online meeting recording. Please retry.');
        setErrorCanRetry(true);
      }
    } finally {
      setStarting(false);
    }
  };

  const handlePauseToggle = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    try {
      if (phase === 'recording' && recorder.state === 'recording') {
        recorder.pause();
        setPhase('paused');
        setAudioLevel(0);
        setMeetingLevel(0);
        setMicLevel(0);
      } else if (phase === 'paused' && recorder.state === 'paused') {
        recorder.resume();
        setPhase('recording');
      }
    } catch {
      setErrorMsg('Could not pause or resume recording in this browser.');
    }
  };

  const handleStopAndUse = () => {
    if (phase === 'idle') return;
    stopRecorderCleanly(false);
  };

  const handleDiscard = () => {
    if (phase === 'idle') return;
    setConfirmDiscardOpen(true);
  };

  const handleRequestClose = () => {
    if (phase !== 'idle') {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  };

  const handleConfirmDiscard = () => {
    setConfirmDiscardOpen(false);
    stopRecorderCleanly(true);
    onClose();
  };

  const handleFileChosen = (file: File) => {
    setErrorMsg(null);
    if (!consent) {
      setErrorMsg('Confirm that all participants agreed to be recorded before uploading.');
      return;
    }
    if (file.size === 0) {
      setErrorMsg('This audio file is empty. Please choose a valid recording.');
      return;
    }
    if (file.size > MAX_MEETING_FILE_BYTES) {
      setErrorMsg(MEETING_FILE_ERROR_MESSAGES.TOO_LARGE);
      return;
    }
    onAudioReady({
      blob: file,
      fileName: file.name || 'meeting-audio',
      consentConfirmed: true,
      durationSec: 0,
    });
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (!consent) {
      setErrorMsg('Confirm that all participants agreed to be recorded before uploading.');
      return;
    }
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      handleFileChosen(dropped);
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Record or upload meeting audio"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
    >
      <div
        aria-hidden="true"
        onClick={handleRequestClose}
        className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
      />
      <div className="relative z-10 w-full max-w-[560px] max-h-[90dvh] rounded-[24px] border border-line-strong bg-surface shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-ink">Record meeting</h2>
            <p className="text-[12px] text-ink-3">
              Max 10 minutes or 3 MB · MP3, WAV, M4A, WEBM, MP4
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={handleRequestClose}
            aria-label="Close meeting recorder"
            className="w-9 h-9 rounded-full border border-line bg-surface-raised text-ink inline-flex items-center justify-center shrink-0 cursor-pointer hover:border-line-strong"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5 overflow-y-auto min-w-0">
          {/* Mandatory consent confirmation */}
          <label className="flex items-start gap-3 rounded-[14px] border border-line-strong bg-surface-raised px-3.5 py-3 cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              disabled={phase !== 'idle'}
              onChange={(e) => {
                setConsent(e.target.checked);
                if (e.target.checked) setErrorMsg(null);
              }}
              className="mt-0.5 h-4 w-4 accent-ink shrink-0"
            />
            <span className="text-[13px] leading-[19px] text-ink font-medium">
              All participants agreed to be recorded
              <span className="block text-[12px] font-normal text-ink-3 mt-0.5">
                Required before starting a recording or transcribing an uploaded file.
              </span>
            </span>
          </label>

          {/* Mode switch */}
          <div role="tablist" aria-label="Audio input method" className="grid grid-cols-3 gap-1 p-1 rounded-full border border-line bg-surface-sunk w-full min-w-0">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'record'}
              disabled={phase !== 'idle'}
              onClick={() => {
                setTab('record');
                setErrorMsg(null);
                setErrorCanRetry(false);
              }}
              className={`min-h-[36px] min-w-0 px-1.5 sm:px-2 rounded-full text-[12px] sm:text-[13px] font-medium inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                tab === 'record' ? 'bg-primary-fill text-primary-text' : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Mic size={14} aria-hidden="true" className="shrink-0" />
              <span className="truncate sm:hidden">Live</span>
              <span className="hidden sm:inline">Record live</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'online'}
              disabled={phase !== 'idle'}
              onClick={() => {
                setTab('online');
                setErrorMsg(null);
                setErrorCanRetry(false);
              }}
              className={`min-h-[36px] min-w-0 px-1.5 sm:px-2 rounded-full text-[12px] sm:text-[13px] font-medium inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                tab === 'online' ? 'bg-primary-fill text-primary-text' : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Monitor size={14} aria-hidden="true" className="shrink-0" />
              <span className="truncate sm:hidden">Online</span>
              <span className="hidden sm:inline">Online meeting</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'upload'}
              disabled={phase !== 'idle'}
              onClick={() => {
                setTab('upload');
                setErrorMsg(null);
                setErrorCanRetry(false);
              }}
              className={`min-h-[36px] min-w-0 px-1.5 sm:px-2 rounded-full text-[12px] sm:text-[13px] font-medium inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                tab === 'upload' ? 'bg-primary-fill text-primary-text' : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Upload size={14} aria-hidden="true" className="shrink-0" />
              <span className="truncate sm:hidden">Upload</span>
              <span className="hidden sm:inline">Upload audio</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-[12px] border border-conflict-border bg-conflict-bg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-[13px] leading-[19px] text-conflict"
            >
              <p className="min-w-0 flex-1">{errorMsg}</p>
              {tab === 'online' && errorCanRetry && onlineSupport.supported && phase === 'idle' && (
                <button
                  type="button"
                  disabled={!consent || starting}
                  onClick={() => void handleStartOnlineRecording()}
                  className="min-h-[32px] px-3 rounded-full border border-conflict-border bg-surface text-ink text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:bg-surface-sunk disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          {tab === 'record' ? (
            <div className="rounded-[18px] border border-line bg-surface-raised p-5 text-center space-y-4">
              {!isMicSupported ? (
                <div className="space-y-2 py-2">
                  <p className="text-[14px] font-medium text-ink">
                    Live recording is not supported in this browser
                  </p>
                  <p className="text-[13px] text-ink-2">
                    Switch to Upload audio to transcribe an MP3, WAV, M4A, WEBM, or MP4 file.
                  </p>
                </div>
              ) : phase === 'idle' ? (
                <div className="space-y-3 py-2">
                  <p className="text-[14px] text-ink-2">
                    Click Start recording when everyone is ready. Recording stops automatically at 10:00.
                  </p>
                  <button
                    type="button"
                    disabled={!consent || starting}
                    onClick={() => void handleStartRecording()}
                    className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Mic size={16} aria-hidden="true" />
                    <span>{starting ? 'Starting microphone...' : 'Start recording'}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <p className="text-[30px] leading-[36px] font-medium text-ink tabular-nums">
                      {formatTimestamp(elapsedSec)}
                      <span className="text-[14px] text-ink-3 font-normal"> / 10:00</span>
                    </p>
                    <p className="text-[12px] text-ink-2">
                      {phase === 'recording' ? 'Recording in progress' : 'Recording paused'} ·{' '}
                      {formatAudioSize(recordedBytes)}
                    </p>
                  </div>

                  {/* Subtle live audio level bar */}
                  <div className="h-2 w-full max-w-[260px] mx-auto rounded-full bg-surface-sunk overflow-hidden">
                    <div
                      className="h-full rounded-full bg-ink transition-[width] duration-75"
                      style={{ width: `${Math.max(4, Math.round(audioLevel * 100))}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={handlePauseToggle}
                      className="min-h-[40px] px-4 rounded-full border border-line-strong bg-surface text-ink text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-surface-sunk"
                    >
                      {phase === 'recording' ? (
                        <>
                          <Pause size={14} aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play size={14} aria-hidden="true" />
                          <span>Resume</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleStopAndUse}
                      className="min-h-[40px] px-5 rounded-full bg-primary-fill text-primary-text text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                    >
                      <Square size={13} aria-hidden="true" />
                      <span>Stop and transcribe</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscard}
                      className="min-h-[40px] px-4 rounded-full border border-line bg-transparent text-ink-2 text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:text-conflict hover:border-conflict-border"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>Discard</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : tab === 'online' ? (
            <div className="rounded-[18px] border border-line bg-surface-raised p-5 space-y-4">
              {!onlineSupport.supported ? (
                <div className="text-center space-y-2 py-2">
                  <p className="text-[14px] font-medium text-ink">
                    Record online meeting is not supported in this browser
                  </p>
                  <p className="text-[13px] leading-[19px] text-ink-2">
                    {onlineSupport.reason ??
                      'Use desktop Chrome or Edge to capture tab audio and your microphone.'}
                  </p>
                </div>
              ) : phase === 'idle' ? (
                <div className="space-y-4">
                  <div className="space-y-1 text-center">
                    <p className="text-[14px] font-medium text-ink">
                      Record online meeting
                    </p>
                    <p className="text-[12px] text-ink-3">
                      Captures both tab audio and your mic with echo cancellation. Screen video is never saved.
                    </p>
                  </div>

                  <ol className="rounded-[14px] border border-line bg-surface px-4 py-3 space-y-2 text-left text-[13px] leading-[19px] text-ink-2">
                    {ONLINE_MEETING_STEPS.map((step) => (
                      <li key={step.number} className="flex items-start gap-2.5">
                        <span className="mt-[1px] inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface-sunk text-[11px] font-medium text-ink">
                          {step.number}
                        </span>
                        <span>{step.text}</span>
                      </li>
                    ))}
                  </ol>

                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      disabled={!consent || starting}
                      onClick={() => void handleStartOnlineRecording()}
                      className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Monitor size={16} aria-hidden="true" />
                      <span>
                        {starting ? 'Waiting for tab & mic...' : 'Start recording'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 text-center">
                  <div className="space-y-1">
                    <p className="text-[30px] leading-[36px] font-medium text-ink tabular-nums">
                      {formatTimestamp(elapsedSec)}
                      <span className="text-[14px] text-ink-3 font-normal"> / 10:00</span>
                    </p>
                    <p className="text-[12px] text-ink-2">
                      {phase === 'recording'
                        ? activeMode === 'online'
                          ? 'Recording online meeting'
                          : 'Recording in progress'
                        : 'Recording paused'}{' '}
                      · {formatAudioSize(recordedBytes)}
                    </p>
                  </div>

                  {/* Dual audio level indicators for meeting tab audio and local mic */}
                  <div className="w-full max-w-[320px] mx-auto space-y-2.5 text-left">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[12px] text-ink-2">
                        <span>Meeting audio</span>
                        <span className="text-ink-3 tabular-nums">
                          {phase === 'recording' && meetingLevel > 0.04 ? 'Active' : 'Quiet'}
                        </span>
                      </div>
                      <div
                        role="meter"
                        aria-label="Meeting audio"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(meetingLevel * 100)}
                        className="h-2 w-full rounded-full bg-surface-sunk overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full bg-ink transition-[width] duration-75"
                          style={{ width: `${Math.max(3, Math.round(meetingLevel * 100))}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[12px] text-ink-2">
                        <span>Your mic</span>
                        <span className="text-ink-3 tabular-nums">
                          {phase === 'recording' && micLevel > 0.04 ? 'Active' : 'Quiet'}
                        </span>
                      </div>
                      <div
                        role="meter"
                        aria-label="Your mic"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(micLevel * 100)}
                        className="h-2 w-full rounded-full bg-surface-sunk overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full bg-ink transition-[width] duration-75"
                          style={{ width: `${Math.max(3, Math.round(micLevel * 100))}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-[12px] text-ink-3">
                    Only mixed audio is recorded. Ending tab sharing saves what was recorded so far.
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={handlePauseToggle}
                      className="min-h-[40px] px-4 rounded-full border border-line-strong bg-surface text-ink text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-surface-sunk"
                    >
                      {phase === 'recording' ? (
                        <>
                          <Pause size={14} aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play size={14} aria-hidden="true" />
                          <span>Resume</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleStopAndUse}
                      className="min-h-[40px] px-5 rounded-full bg-primary-fill text-primary-text text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                    >
                      <Square size={13} aria-hidden="true" />
                      <span>Stop and transcribe</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscard}
                      className="min-h-[40px] px-4 rounded-full border border-line bg-transparent text-ink-2 text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:text-conflict hover:border-conflict-border"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>Discard</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (consent) setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`rounded-[18px] border border-dashed p-6 text-center space-y-3 transition-colors ${
                dragOver
                  ? 'border-ink bg-surface-raised'
                  : 'border-line-strong bg-surface-raised'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={MEETING_UPLOAD_ACCEPT}
                className="sr-only"
                aria-label="Choose audio recording"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) handleFileChosen(chosen);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
              />
              <p className="text-[14px] text-ink">
                Drop a meeting recording here, or choose a file
              </p>
              <p className="text-[12px] text-ink-3">
                MP3, WAV, M4A, WEBM, or MP4 · up to 3 MB and 10 minutes
              </p>
              <button
                type="button"
                disabled={!consent}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Upload size={15} aria-hidden="true" />
                <span>Choose audio file</span>
              </button>
            </div>
          )}

          {/* Footer helper */}
          <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2 sm:gap-3">
            <span className="text-[12px] text-ink-3">
              Audio stays stored locally in your browser until deleted.
            </span>
            <button
              type="button"
              disabled={phase !== 'idle'}
              onClick={onTrySampleMeeting}
              className="text-[13px] font-medium text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer whitespace-nowrap disabled:opacity-45"
            >
              Try sample meeting
            </button>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={confirmDiscardOpen}
        title="Discard this recording?"
        description="Your current recording has not been transcribed yet. Discarding it will delete the captured audio."
        confirmLabel="Discard recording"
        cancelLabel="Keep recording"
        tone="danger"
        onConfirm={handleConfirmDiscard}
        onCancel={() => setConfirmDiscardOpen(false)}
      />
    </div>,
    document.body
  );
}
