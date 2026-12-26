import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Play } from 'lucide-react';
import type { ReviewConflict, ReviewSource } from '../types/review.ts';
import type { MeetingSegment, MeetingSourceLocation } from '../types/meeting.ts';
import { findSegmentForQuote, formatTimestamp } from '../lib/meetingValidation.ts';
import type { AskQuestionState } from '../lib/askBuilder.ts';
import { getJumpLabel, getSourceLabel } from '../lib/followup.ts';
import { CheckSmallIcon, MoreIcon } from './ProofMarks.tsx';

interface ConflictCardProps {
  conflict: ReviewConflict;
  badgeLabel: string;
  question: AskQuestionState | undefined;
  sources?: ReviewSource[];
  meetingSource?: { fileName: string; segments: MeetingSegment[] } | null;
  onViewMeetingSource?: (location: MeetingSourceLocation) => void;
  isActive: boolean;
  onFocusConflict: (conflictId: string | null) => void;
  onJumpToSide: (sourceId: string, start: number, end: number) => void;
  onUpdateQuestionText: (questionId: string, text: string) => void;
  onToggleQuestionSelected: (questionId: string) => void;
  onMarkResolved: (conflictId: string) => void;
  onDismissNotConflict: (conflictId: string) => void;
}

function AutoGrowQuestion({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(40, el.scrollHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      id={id}
      value={value}
      rows={2}
      onChange={(e) => onChange(e.target.value)}
      className="w-full resize-none overflow-hidden rounded-[10px] border border-line bg-surface-sunk focus:border-line-strong px-3 py-2 text-[14px] leading-[20px] text-ink transition-colors duration-150"
    />
  );
}

export default function ConflictCard({
  conflict,
  badgeLabel,
  question,
  sources,
  meetingSource = null,
  onViewMeetingSource,
  isActive,
  onFocusConflict,
  onJumpToSide,
  onUpdateQuestionText,
  onToggleQuestionSelected,
  onMarkResolved,
  onDismissNotConflict,
}: ConflictCardProps) {
  const meetingSegA = meetingSource
    ? findSegmentForQuote(meetingSource.segments, conflict.a.quote)
    : null;
  const meetingSegB = meetingSource
    ? findSegmentForQuote(meetingSource.segments, conflict.b.quote)
    : null;
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!menuOpen || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const width = 200;
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.right - width));
    const top = Math.min(window.innerHeight - 120, rect.bottom + 6);
    setCoords({ top, left });
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    };
    const onScroll = () => setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [menuOpen]);

  return (
    <li
      data-conflict-id={conflict.id}
      onMouseEnter={() => onFocusConflict(conflict.id)}
      onMouseLeave={() => onFocusConflict(null)}
      className={`group rounded-[18px] border bg-surface-raised p-4 space-y-3 transition-colors duration-150 animate-row-enter ${
        isActive ? 'border-ink' : 'border-line-strong'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="conflict-badge !ml-0 !align-middle shrink-0" aria-hidden="true">
            {badgeLabel}
          </span>
          <p className="text-[15px] leading-[21px] font-medium text-ink min-w-0">
            These two statements pull apart
          </p>
        </div>

        <button
          ref={triggerRef}
          type="button"
          aria-label={`Actions for conflict ${badgeLabel}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((prev) => !prev);
          }}
          className="w-9 h-9 -mt-1.5 -mr-1.5 rounded-full text-ink-3 hover:text-ink hover:bg-surface-sunk inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors duration-150"
        >
          <MoreIcon size={18} />
        </button>
      </div>

      {/* Stacked conflicting quotes */}
      <div className="space-y-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[12px] leading-[16px] font-medium text-ink-3">
              Says
              {conflict.a.sourceId !== 'request'
                ? ` (${getSourceLabel(conflict.a.sourceId, sources)})`
                : ''}
              {meetingSegA
                ? ` · ${meetingSegA.speaker} · ${formatTimestamp(meetingSegA.start)}`
                : ''}
            </span>
            <div className="flex items-center gap-2.5">
              {meetingSegA && meetingSource && onViewMeetingSource && (
                <button
                  type="button"
                  onClick={() =>
                    onViewMeetingSource({
                      fileName: meetingSource.fileName,
                      segmentId: meetingSegA.id,
                      speaker: meetingSegA.speaker,
                      start: meetingSegA.start,
                      end: meetingSegA.end,
                      text: meetingSegA.text,
                    })
                  }
                  className="inline-flex items-center gap-1 text-[12px] leading-[16px] font-medium text-ink underline underline-offset-4 hover:text-ink-2 cursor-pointer"
                >
                  <Play className="w-3 h-3" aria-hidden="true" />
                  Play {formatTimestamp(meetingSegA.start)}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onJumpToSide(conflict.a.sourceId, conflict.a.start, conflict.a.end)
                }
                className="text-[12px] leading-[16px] text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
              >
                {getJumpLabel(conflict.a.sourceId, sources)}
              </button>
            </div>
          </div>
          <blockquote className="pl-3 border-l-2 border-ink text-[14px] leading-[21px] text-ink">
            &ldquo;{conflict.a.quote}&rdquo;
          </blockquote>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[12px] leading-[16px] font-medium text-ink-3">
              Also says
              {conflict.b.sourceId !== 'request'
                ? ` (${getSourceLabel(conflict.b.sourceId, sources)})`
                : ''}
              {meetingSegB
                ? ` · ${meetingSegB.speaker} · ${formatTimestamp(meetingSegB.start)}`
                : ''}
            </span>
            <div className="flex items-center gap-2.5">
              {meetingSegB && meetingSource && onViewMeetingSource && (
                <button
                  type="button"
                  onClick={() =>
                    onViewMeetingSource({
                      fileName: meetingSource.fileName,
                      segmentId: meetingSegB.id,
                      speaker: meetingSegB.speaker,
                      start: meetingSegB.start,
                      end: meetingSegB.end,
                      text: meetingSegB.text,
                    })
                  }
                  className="inline-flex items-center gap-1 text-[12px] leading-[16px] font-medium text-ink underline underline-offset-4 hover:text-ink-2 cursor-pointer"
                >
                  <Play className="w-3 h-3" aria-hidden="true" />
                  Play {formatTimestamp(meetingSegB.start)}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onJumpToSide(conflict.b.sourceId, conflict.b.start, conflict.b.end)
                }
                className="text-[12px] leading-[16px] text-ink-2 underline underline-offset-4 hover:text-ink cursor-pointer"
              >
                {getJumpLabel(conflict.b.sourceId, sources)}
              </button>
            </div>
          </div>
          <blockquote className="pl-3 border-l-2 border-ink text-[14px] leading-[21px] text-ink">
            &ldquo;{conflict.b.quote}&rdquo;
          </blockquote>
        </div>
      </div>

      {/* One-line reason */}
      <p className="text-[13px] leading-[19px] text-ink-2">{conflict.reason}</p>

      {/* Editable Priority 1 question + include checkbox */}
      {question && (
        <div className="pt-2.5 border-t border-line space-y-2">
          <label
            htmlFor={`conflict-q-${conflict.id}`}
            className="text-[12px] leading-[16px] font-medium text-ink-3 block"
          >
            Question to send
          </label>
          <AutoGrowQuestion
            id={`conflict-q-${conflict.id}`}
            value={question.text}
            onChange={(val) => onUpdateQuestionText(question.id, val)}
          />
          <label className="inline-flex items-center gap-2.5 min-h-[36px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={question.selected}
              onChange={() => onToggleQuestionSelected(question.id)}
              className="sr-only peer"
            />
            <span
              aria-hidden="true"
              className={`w-4 h-4 rounded-[5px] border inline-flex items-center justify-center transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${
                question.selected
                  ? 'bg-primary-fill border-primary-fill text-primary-text'
                  : 'bg-surface-sunk border-line-strong text-transparent'
              }`}
            >
              <CheckSmallIcon size={11} />
            </span>
            <span className="text-[13px] leading-[18px] text-ink-2">
              In your questions
            </span>
          </label>
        </div>
      )}

      {menuOpen &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Conflict ${badgeLabel} options`}
            style={{ top: `${coords.top}px`, left: `${coords.left}px`, width: '200px' }}
            className="card-popover fixed z-50 rounded-[16px] p-1.5 animate-menu-enter"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onMarkResolved(conflict.id);
              }}
              className="w-full min-h-[40px] px-3 rounded-[10px] text-left text-[14px] leading-[20px] text-ink hover:bg-surface-sunk cursor-pointer transition-colors duration-150"
            >
              Mark as resolved
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onDismissNotConflict(conflict.id);
              }}
              className="w-full min-h-[40px] px-3 rounded-[10px] text-left text-[14px] leading-[20px] text-ink hover:bg-surface-sunk cursor-pointer transition-colors duration-150"
            >
              Not a conflict
            </button>
          </div>,
          document.body
        )}
    </li>
  );
}
