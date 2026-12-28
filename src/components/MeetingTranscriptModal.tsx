import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Play, Square, X } from 'lucide-react';
import type { MeetingSegment, MeetingStoredAudio } from '../types/meeting.ts';
import { formatTimestamp } from '../lib/meetingValidation.ts';

interface MeetingTranscriptModalProps {
  open: boolean;
  file: MeetingStoredAudio;
  segments: MeetingSegment[];
  highlightedSegmentId: string | null;
  autoPlayNonce?: number;
  onSelectSegment: (segmentId: string) => void;
  onClose: () => void;
  onEditAndReanalyse?: () => void;
  onDeleteRecording?: () => void;
}

export function MeetingTranscriptModal({
  open,
  file,
  segments,
  highlightedSegmentId,
  autoPlayNonce = 0,
  onSelectSegment,
  onClose,
  onEditAndReanalyse,
  onDeleteRecording,
}: MeetingTranscriptModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const segRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const stopAtRef = useRef<number | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const audioUrl = useMemo(() => {
    if (!open) return '';
    if (file.blob) return URL.createObjectURL(file.blob);
    return file.sampleUrl ?? '';
  }, [open, file.blob, file.sampleUrl]);

  useEffect(() => {
    const el = audioRef.current;
    if (!open && el) {
      try {
        el.pause();
      } catch {
        // Ignore pause error.
      }
      stopAtRef.current = null;
      setPlayingId(null);
    }
    return () => {
      if (el) {
        try {
          el.pause();
        } catch {
          // Ignore pause error.
        }
      }
      stopAtRef.current = null;
      if (file.blob && audioUrl.startsWith('blob:')) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [open, file.blob, audioUrl]);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Seek, highlight, and auto-play the requested moment when opened from a requirement.
  useEffect(() => {
    if (!open || !highlightedSegmentId || !audioUrl) return;
    const target = segments.find((s) => s.id === highlightedSegmentId);
    if (!target) return;

    const raf = window.requestAnimationFrame(() => {
      segRefs.current[target.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    const el = audioRef.current;
    if (el && autoPlayNonce > 0) {
      const seekAndPlay = () => {
        try {
          stopAtRef.current = target.end > target.start ? target.end : null;
          el.currentTime = Math.max(0, target.start);
          setPlayingId(target.id);
          void el.play().catch(() => setPlayingId(null));
        } catch {
          setPlayingId(null);
        }
      };
      if (el.readyState >= 1) {
        seekAndPlay();
      } else {
        el.addEventListener('loadedmetadata', seekAndPlay, { once: true });
      }
    }

    return () => window.cancelAnimationFrame(raf);
  }, [open, highlightedSegmentId, autoPlayNonce, audioUrl, segments]);

  const handleTogglePlay = (seg: MeetingSegment) => {
    onSelectSegment(seg.id);
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (playingId === seg.id && !el.paused) {
      el.pause();
      stopAtRef.current = null;
      setPlayingId(null);
      return;
    }
    try {
      stopAtRef.current = seg.end > seg.start ? seg.end : null;
      el.currentTime = Math.max(0, seg.start);
      setPlayingId(seg.id);
      void el.play().catch(() => setPlayingId(null));
    } catch {
      setPlayingId(null);
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Meeting recording: ${file.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
      />
      <div className="relative z-10 w-full max-w-[760px] max-h-[88dvh] rounded-[24px] border border-line-strong bg-surface shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0 min-w-0">
          <div className="flex items-start justify-between gap-3 min-w-0 flex-1">
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold text-ink truncate">{file.name}</h2>
              <p className="text-[12px] text-ink-3 tabular-nums">
                {segments.length} {segments.length === 1 ? 'segment' : 'segments'}
                {file.durationSec > 0 ? ` · ${formatTimestamp(file.durationSec)}` : ''}
                {file.isSample ? ' · Sample meeting' : ''}
              </p>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close meeting transcript"
              className="sm:hidden w-9 h-9 rounded-full border border-line bg-surface-raised text-ink inline-flex items-center justify-center shrink-0 cursor-pointer hover:border-line-strong"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            {onEditAndReanalyse && (
              <button
                type="button"
                onClick={onEditAndReanalyse}
                className="min-h-[34px] px-3.5 rounded-full border border-line-strong bg-surface-raised text-ink text-[12px] font-medium cursor-pointer hover:bg-surface-sunk max-w-full"
              >
                Edit transcript and re-analyse
              </button>
            )}
            {onDeleteRecording && (
              <button
                type="button"
                onClick={onDeleteRecording}
                className="min-h-[34px] px-3 rounded-full border border-line bg-surface-raised text-ink-2 text-[12px] font-medium cursor-pointer hover:text-conflict hover:border-conflict-border max-w-full"
              >
                Delete recording
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close meeting transcript"
              className="hidden sm:inline-flex w-9 h-9 rounded-full border border-line bg-surface-raised text-ink items-center justify-center shrink-0 cursor-pointer hover:border-line-strong"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Audio bar */}
        {audioUrl && (
          <div className="px-5 py-3 border-b border-line bg-surface-raised">
            <audio
              ref={audioRef}
              src={audioUrl}
              controls
              preload="metadata"
              onTimeUpdate={() => {
                const el = audioRef.current;
                if (!el) return;
                if (stopAtRef.current !== null && el.currentTime >= stopAtRef.current) {
                  el.pause();
                  stopAtRef.current = null;
                  setPlayingId(null);
                }
              }}
              onEnded={() => {
                stopAtRef.current = null;
                setPlayingId(null);
              }}
              className="w-full h-10"
            />
          </div>
        )}

        {/* Transcript list */}
        <div className="p-5 overflow-y-auto space-y-2.5">
          {segments.map((seg) => {
            const isHighlighted = highlightedSegmentId === seg.id;
            const isPlaying = playingId === seg.id;
            return (
              <button
                key={seg.id}
                ref={(el) => {
                  segRefs.current[seg.id] = el;
                }}
                type="button"
                onClick={() => handleTogglePlay(seg)}
                className={`w-full text-left rounded-[12px] border px-3.5 py-3 transition-colors cursor-pointer ${
                  isHighlighted
                    ? 'border-ink bg-confirmed-bg ring-2 ring-ink/30'
                    : seg.uncertain
                      ? 'border-unclear-border bg-unclear-bg hover:border-ink/40'
                      : 'border-line bg-surface-raised hover:border-line-strong'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-line-strong bg-surface text-[12px] font-medium text-ink tabular-nums">
                    {isPlaying ? <Square size={9} aria-hidden="true" /> : <Play size={9} aria-hidden="true" />}
                    <span>{formatTimestamp(seg.start)}</span>
                  </span>
                  <span className="text-[12px] font-semibold text-ink">{seg.speaker}</span>
                  {seg.uncertain && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-unclear">
                      <AlertTriangle size={11} aria-hidden="true" />
                      <span>Uncertain</span>
                    </span>
                  )}
                  {seg.edited && <span className="text-[11px] font-medium text-info">Edited</span>}
                </div>
                <p className="text-[14px] leading-[21px] text-ink">{seg.text}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}
