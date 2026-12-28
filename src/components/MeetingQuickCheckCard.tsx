import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import type { MeetingSegment, MeetingStoredAudio } from '../types/meeting.ts';
import {
  buildTranscriptFromSegments,
  countEditedSegments,
  countUncertainSegments,
  formatAudioSize,
  formatTimestamp,
  getSpeakerPairs,
} from '../lib/meetingValidation.ts';

interface MeetingQuickCheckCardProps {
  file: MeetingStoredAudio;
  segments: MeetingSegment[];
  isSubmitting: boolean;
  defaultShowAll?: boolean;
  error?: { message: string; canRetry?: boolean } | null;
  onUpdateSegment: (segmentId: string, nextText: string) => void;
  onUndoSegment: (segmentId: string) => void;
  onRenameSpeaker: (originalSpeaker: string, nextName: string) => void;
  onUndoAll: () => void;
  onDeleteRecording: () => void;
  onGetResults: () => void;
}

export function MeetingQuickCheckCard({
  file,
  segments,
  isSubmitting,
  defaultShowAll = false,
  error = null,
  onUpdateSegment,
  onUndoSegment,
  onRenameSpeaker,
  onUndoAll,
  onDeleteRecording,
  onGetResults,
}: MeetingQuickCheckCardProps) {
  const [showAll, setShowAll] = useState(defaultShowAll);
  const [editingSegId, setEditingSegId] = useState<string | null>(null);
  const [playingSegmentId, setPlayingSegmentId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const stopAtRef = useRef<number | null>(null);

  const audioUrl = useMemo(() => {
    if (file.blob) return URL.createObjectURL(file.blob);
    return file.sampleUrl ?? '';
  }, [file.blob, file.sampleUrl]);

  useEffect(() => {
    const el = audioRef.current;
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
  }, [file.blob, audioUrl]);

  useEffect(() => {
    if (defaultShowAll) setShowAll(true);
  }, [defaultShowAll]);

  const uncertainSegments = useMemo(
    () =>
      segments.filter(
        (s) => s.uncertain || /\[unclear\]/i.test(s.originalText) || Boolean(s.note)
      ),
    [segments]
  );
  const remainingUncertainCount = useMemo(
    () => countUncertainSegments(segments),
    [segments]
  );
  const editedCount = useMemo(() => countEditedSegments(segments), [segments]);
  const speakerPairs = useMemo(() => getSpeakerPairs(segments), [segments]);
  const assembledTranscript = useMemo(
    () => buildTranscriptFromSegments(segments),
    [segments]
  );

  const handlePlaySegment = (seg: MeetingSegment) => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (playingSegmentId === seg.id && !el.paused) {
      el.pause();
      stopAtRef.current = null;
      setPlayingSegmentId(null);
      return;
    }
    try {
      stopAtRef.current = seg.end > seg.start ? seg.end : null;
      el.currentTime = Math.max(0, seg.start);
      setPlayingSegmentId(seg.id);
      void el.play().catch(() => setPlayingSegmentId(null));
    } catch {
      setPlayingSegmentId(null);
    }
  };

  const handleTimeUpdate = () => {
    const el = audioRef.current;
    if (!el || stopAtRef.current === null) return;
    if (el.currentTime >= stopAtRef.current) {
      el.pause();
      stopAtRef.current = null;
      setPlayingSegmentId(null);
    }
  };

  const renderedSegments = showAll ? segments : uncertainSegments;

  return (
    <div
      role="region"
      aria-label="Quick check meeting transcript"
      className="mt-4 rounded-[18px] border border-line-strong bg-surface-raised p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] leading-[22px] font-semibold text-ink">
              Quick check
            </h2>
            {remainingUncertainCount > 0 ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-unclear-border bg-unclear-bg text-[12px] font-medium text-unclear">
                <AlertTriangle size={12} aria-hidden="true" />
                <span>
                  {remainingUncertainCount}{' '}
                  {remainingUncertainCount === 1 ? 'uncertain line' : 'uncertain lines'}
                </span>
              </span>
            ) : segments.length > 0 ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-confirmed-border bg-confirmed-bg text-[12px] font-medium text-confirmed">
                <CheckCircle2 size={12} aria-hidden="true" />
                <span>Transcript looks clear</span>
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-[12px] leading-[18px] text-ink-3 truncate tabular-nums">
            {file.name}
            {file.size > 0 ? ` · ${formatAudioSize(file.size)}` : ''}
            {file.durationSec > 0 ? ` · ${formatTimestamp(file.durationSec)}` : ''}
            {file.isSample ? ' · Sample meeting' : ''}
            {editedCount > 0 ? ` · ${editedCount} edited` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {editedCount > 0 && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onUndoAll}
              className="min-h-[44px] px-3.5 rounded-full border border-line bg-surface text-ink-2 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer hover:text-ink hover:border-line-strong disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Undo all</span>
            </button>
          )}
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onDeleteRecording}
            className="min-h-[44px] px-3.5 rounded-full border border-line bg-surface text-ink-2 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer hover:text-conflict hover:border-conflict-border disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <Trash2 size={12} aria-hidden="true" />
            <span>Delete recording</span>
          </button>
        </div>
      </div>

      {/* Compact audio player */}
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          controls
          preload="metadata"
          onTimeUpdate={handleTimeUpdate}
          onPause={() => {
            if (stopAtRef.current !== null && audioRef.current?.paused) {
              setPlayingSegmentId(null);
            }
          }}
          onEnded={() => {
            stopAtRef.current = null;
            setPlayingSegmentId(null);
          }}
          className="w-full h-10"
        />
      )}

      {/* Editable speaker names */}
      {speakerPairs.length > 0 && (
        <div className="space-y-2">
          <p className="text-[12px] font-medium text-ink-2">Speakers</p>
          <div className="flex flex-wrap gap-2">
            {speakerPairs.map((pair) => (
              <div
                key={pair.originalSpeaker}
                className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 max-w-full"
              >
                <span className="text-[11px] text-ink-3 tabular-nums shrink-0">
                  {pair.count} {pair.count === 1 ? 'line' : 'lines'}
                </span>
                <input
                  type="text"
                  value={pair.speaker}
                  disabled={isSubmitting}
                  aria-label={`Rename ${pair.originalSpeaker}`}
                  onChange={(e) => onRenameSpeaker(pair.originalSpeaker, e.target.value)}
                  className="min-w-0 w-[130px] max-w-[45vw] bg-transparent text-[13px] font-medium text-ink focus:outline-none disabled:opacity-60"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty / silent recording state */}
      {segments.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-line-strong bg-surface p-5 text-center space-y-1">
          <p className="text-[14px] font-medium text-ink">No speech detected</p>
          <p className="text-[13px] text-ink-2">
            This recording appears silent or contained no clear speech. Try recording again closer to the mic.
          </p>
        </div>
      ) : renderedSegments.length > 0 ? (
        <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
          {!showAll && (
            <p className="text-[13px] leading-[19px] text-ink-2">
              Only uncertain moments are shown below. Play and edit them, or continue as-is.
            </p>
          )}
          {renderedSegments.map((seg) => {
            const isPlaying = playingSegmentId === seg.id;
            return (
              <div
                key={seg.id}
                className={`rounded-[12px] border p-3 space-y-1.5 transition-colors ${
                  seg.uncertain
                    ? 'border-unclear-border bg-unclear-bg'
                    : seg.edited
                      ? 'border-info-border bg-info-bg'
                      : 'border-line bg-surface'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => handlePlaySegment(seg)}
                      aria-label={
                        isPlaying
                          ? `Pause ${seg.speaker} at ${formatTimestamp(seg.start)}`
                          : `Play ${seg.speaker} at ${formatTimestamp(seg.start)}`
                      }
                      className="min-h-[36px] px-3 rounded-full border border-line-strong bg-surface text-ink text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-surface-sunk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    >
                      {isPlaying ? (
                        <>
                          <Square size={10} aria-hidden="true" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Play size={10} aria-hidden="true" />
                          <span>{formatTimestamp(seg.start)}</span>
                        </>
                      )}
                    </button>
                    <span className="text-[12px] font-medium text-ink">{seg.speaker}</span>
                    <span className="text-[12px] font-medium text-ink-3 tabular-nums">
                      {formatTimestamp(seg.start)} - {formatTimestamp(seg.end)}
                    </span>
                  </div>
                  {seg.edited && (
                    <button
                      type="button"
                      onClick={() => onUndoSegment(seg.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-2 hover:text-ink cursor-pointer"
                    >
                      <RotateCcw size={11} aria-hidden="true" />
                      <span>Undo</span>
                    </button>
                  )}
                </div>

                {seg.uncertain || editingSegId === seg.id ? (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={seg.text}
                      disabled={isSubmitting}
                      aria-label={`${seg.speaker} at ${formatTimestamp(seg.start)}`}
                      onChange={(e) => onUpdateSegment(seg.id, e.target.value)}
                      className="w-full rounded-[8px] border border-line bg-surface px-2.5 py-1.5 text-[14px] leading-[20px] text-ink focus:border-line-strong focus:outline-none disabled:opacity-60"
                    />
                    {!seg.uncertain && editingSegId === seg.id && (
                      <button
                        type="button"
                        onClick={() => setEditingSegId(null)}
                        className="text-[11px] font-medium text-ink-2 hover:text-ink underline underline-offset-4 cursor-pointer"
                      >
                        Done editing
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[14px] leading-[20px] text-ink min-w-0 break-words [overflow-wrap:anywhere]">
                      {seg.text}
                    </p>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setEditingSegId(seg.id)}
                      className="text-[11px] font-medium text-ink-3 hover:text-ink shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      Edit
                    </button>
                  </div>
                )}

                {seg.note && seg.uncertain && (
                  <p className="text-[12px] leading-[17px] text-unclear">{seg.note}</p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-[13px] leading-[19px] text-ink-2">
          No uncertain lines were flagged. You can go straight to results or view the full transcript first.
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-[12px] border border-conflict-border bg-conflict-bg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-conflict"
        >
          <span>{error.message}</span>
          {error.canRetry && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onGetResults}
              className="min-h-[44px] px-4 rounded-full border border-conflict-border bg-surface text-ink text-[12px] font-medium cursor-pointer hover:bg-surface-sunk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Footer action bar */}
      <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-3">
        {segments.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="min-h-[44px] text-[13px] font-medium text-ink-2 hover:text-ink inline-flex items-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {showAll ? (
              <ChevronUp size={15} aria-hidden="true" />
            ) : (
              <ChevronDown size={15} aria-hidden="true" />
            )}
            <span>{showAll ? 'Hide full transcript' : 'View full transcript'}</span>
          </button>
        ) : (
          <span />
        )}

        <button
          type="button"
          disabled={isSubmitting || assembledTranscript.trim().length === 0}
          onClick={onGetResults}
          className="min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <span>{isSubmitting ? 'Analysing...' : 'Get results'}</span>
          {!isSubmitting && <ArrowRight size={15} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
