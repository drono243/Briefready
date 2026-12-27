import { z } from 'zod';
import { findExactTextInSource } from './evidenceVerify.ts';
import type { EvidenceSpan } from '../types/review.ts';
import type {
  MeetingFileErrorCode,
  MeetingMimeType,
  MeetingSegment,
  MeetingStoredAudio,
  MeetingTranscriptionPayload,
} from '../types/meeting.ts';

export const MAX_MEETING_FILE_BYTES = 3 * 1024 * 1024; // 3 MB (fits Vercel 4.5 MB limit after base64)
export const MAX_MEETING_DURATION_SEC = 10 * 60; // 10 minutes
export const INLINE_AUDIO_MAX_BYTES = 8 * 1024 * 1024; // 8 MB inline threshold (3 MB uploads always go inline)
export const MAX_MEETING_SEGMENTS = 1000;
export const MAX_MEETING_SEGMENT_TEXT = 2000;
export const MAX_MEETING_SPEAKER_LEN = 80;
export const MAX_MEETING_NOTE_LEN = 300;
// Base64 overhead (~33%) for a 3 MB binary file is ~4.00 MB (4,194,304 bytes).
export const MAX_MEETING_BASE64_LENGTH = Math.ceil((MAX_MEETING_FILE_BYTES * 4) / 3) + 2048;

export const MEETING_ALLOWED_EXTENSIONS = new Set(['mp3', 'wav', 'm4a', 'webm', 'mp4']);

export const MEETING_FILE_ERROR_MESSAGES: Record<MeetingFileErrorCode, string> = {
  EMPTY: 'This audio file is empty. Please record or upload a valid recording.',
  TOO_LARGE: 'This file is larger than 3 MB. Please upload a shorter or compressed recording.',
  UNSUPPORTED_TYPE: 'Unsupported format. Upload an MP3, WAV, M4A, WEBM, or MP4 file.',
  CORRUPT: 'This audio file appears damaged or unreadable. Please export a fresh copy and retry.',
  SILENT_OR_UNREADABLE:
    'This recording appears silent or contains no audible speech. Check your microphone and try again.',
  DURATION_EXCEEDED: 'Recordings must be 10 minutes or shorter. Please trim the file and try again.',
};

export interface MeetingFileValidationResult {
  ok: boolean;
  detectedType?: 'mp3' | 'wav' | 'm4a' | 'webm' | 'mp4';
  mimeType?: MeetingMimeType;
  errorCode?: MeetingFileErrorCode;
  message?: string;
}

export const MeetingSegmentSchema = z.object({
  start: z.number().finite().min(0).max(3600),
  end: z.number().finite().min(0).max(3600),
  speaker: z.string().max(MAX_MEETING_SPEAKER_LEN),
  text: z.string().max(MAX_MEETING_SEGMENT_TEXT),
  uncertain: z.boolean(),
  note: z.string().max(MAX_MEETING_NOTE_LEN).optional(),
});

export const MeetingTranscriptionPayloadSchema = z.object({
  segments: z.array(MeetingSegmentSchema).max(MAX_MEETING_SEGMENTS),
});

export const MeetingTranscribeBodySchema = z
  .object({
    fileName: z.string().trim().min(1).max(200),
    mimeType: z.enum(['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/webm', 'video/mp4']),
    dataBase64: z.string().min(1).max(MAX_MEETING_BASE64_LENGTH),
    consentConfirmed: z.literal(true),
    durationSec: z.number().finite().min(0).max(MAX_MEETING_DURATION_SEC + 5).optional(),
  })
  .strict();

export function getAudioExtension(fileName: string): string {
  const parts = fileName.trim().toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
}

function asciiAt(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  for (let i = start; i < start + len && i < bytes.byteLength; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Magic-byte detection for MP3, WAV, M4A, WEBM, and MP4.
 * Never trusts file extension or client MIME header alone.
 */
export function detectMeetingAudioType(
  bytes: Uint8Array,
  fileName?: string
): 'mp3' | 'wav' | 'm4a' | 'webm' | 'mp4' | null {
  if (bytes.byteLength >= 12) {
    // WAV: RIFF....WAVE
    if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WAVE') {
      return 'wav';
    }
    // MP4 / M4A: ISO BMFF 'ftyp' box at bytes 4..7
    if (asciiAt(bytes, 4, 4) === 'ftyp') {
      const majorBrand = asciiAt(bytes, 8, 4).toLowerCase();
      const ext = fileName ? getAudioExtension(fileName) : '';
      if (majorBrand.startsWith('m4a') || majorBrand.startsWith('m4b') || ext === 'm4a') {
        return 'm4a';
      }
      return 'mp4';
    }
  }
  if (bytes.byteLength >= 4) {
    // WEBM / Matroska EBML header: 1A 45 DF A3
    if (
      bytes[0] === 0x1a &&
      bytes[1] === 0x45 &&
      bytes[2] === 0xdf &&
      bytes[3] === 0xa3
    ) {
      return 'webm';
    }
    // MP3 with ID3v2 tag
    if (asciiAt(bytes, 0, 3) === 'ID3') {
      return 'mp3';
    }
    // MP3 raw frame sync: 11 set bits (FF E0..FF)
    if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0x00) {
      return 'mp3';
    }
  }
  return null;
}

export function audioKindToMime(kind: 'mp3' | 'wav' | 'm4a' | 'webm' | 'mp4'): MeetingMimeType {
  if (kind === 'wav') return 'audio/wav';
  if (kind === 'mp3') return 'audio/mpeg';
  if (kind === 'm4a') return 'audio/mp4';
  if (kind === 'webm') return 'audio/webm';
  return 'video/mp4';
}

export function validateMeetingAudioBytes(
  bytes: Uint8Array,
  fileName?: string
): MeetingFileValidationResult {
  if (bytes.byteLength === 0) {
    return {
      ok: false,
      errorCode: 'EMPTY',
      message: MEETING_FILE_ERROR_MESSAGES.EMPTY,
    };
  }
  if (bytes.byteLength > MAX_MEETING_FILE_BYTES) {
    return {
      ok: false,
      errorCode: 'TOO_LARGE',
      message: MEETING_FILE_ERROR_MESSAGES.TOO_LARGE,
    };
  }

  const detectedType = detectMeetingAudioType(bytes, fileName);
  if (!detectedType) {
    const ext = fileName ? getAudioExtension(fileName) : '';
    if (ext && MEETING_ALLOWED_EXTENSIONS.has(ext)) {
      return {
        ok: false,
        errorCode: 'CORRUPT',
        message: MEETING_FILE_ERROR_MESSAGES.CORRUPT,
      };
    }
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_TYPE',
      message: MEETING_FILE_ERROR_MESSAGES.UNSUPPORTED_TYPE,
    };
  }

  if (detectedType === 'wav' && bytes.byteLength <= 44) {
    return {
      ok: false,
      errorCode: 'EMPTY',
      message: MEETING_FILE_ERROR_MESSAGES.EMPTY,
    };
  }

  return {
    ok: true,
    detectedType,
    mimeType: audioKindToMime(detectedType),
  };
}

export function isWavBufferSilent(bytes: Uint8Array, threshold = 0.004): boolean {
  if (bytes.byteLength <= 44) return true;
  if (asciiAt(bytes, 0, 4) !== 'RIFF' || asciiAt(bytes, 8, 4) !== 'WAVE') return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let bitsPerSample = 16;
  while (offset + 8 <= bytes.byteLength) {
    const chunkId = asciiAt(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'fmt ' && chunkSize >= 16 && offset + 24 <= bytes.byteLength) {
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (chunkId === 'data') {
      const dataStart = offset + 8;
      const dataEnd = Math.min(bytes.byteLength, dataStart + chunkSize);
      if (dataEnd <= dataStart) return true;
      if (bitsPerSample === 16) {
        let maxAbs = 0;
        for (let i = dataStart; i + 1 < dataEnd; i += 2) {
          const sample = Math.abs(view.getInt16(i, true)) / 32768;
          if (sample > maxAbs) {
            maxAbs = sample;
            if (maxAbs >= threshold) return false;
          }
        }
        return true;
      }
      return false;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  return false;
}

export function formatTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatAudioSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function normalizeTranscribedSegments(
  payload: MeetingTranscriptionPayload
): MeetingSegment[] {
  const result: MeetingSegment[] = [];
  for (let i = 0; i < payload.segments.length; i++) {
    const seg = payload.segments[i];
    const text = seg.text.replace(/\r?\n/g, ' ').trim();
    if (!text) continue;
    const speaker = seg.speaker.replace(/\r?\n/g, ' ').trim() || 'Speaker 1';
    const start = Math.max(0, Number(seg.start.toFixed(2)));
    const end = Math.max(start, Number(seg.end.toFixed(2)));
    const note = seg.note?.trim();
    result.push({
      id: `seg-${i + 1}`,
      start,
      end,
      speaker,
      originalSpeaker: speaker,
      text,
      originalText: text,
      uncertain: Boolean(seg.uncertain) || /\[unclear\]/i.test(text),
      ...(note ? { note } : {}),
      edited: false,
    });
  }
  return result;
}

export function buildTranscriptFromSegments(segments: MeetingSegment[]): string {
  return segments
    .filter((seg) => seg.text.trim().length > 0)
    .map((seg) => `[${formatTimestamp(seg.start)}] ${seg.speaker.trim() || 'Speaker'}: ${seg.text.trim()}`)
    .join('\n')
    .trim();
}

export function countUncertainSegments(segments: MeetingSegment[]): number {
  let count = 0;
  for (const s of segments) {
    if (s.uncertain) count += 1;
  }
  return count;
}

export function countEditedSegments(segments: MeetingSegment[]): number {
  let count = 0;
  for (const s of segments) {
    if (s.edited) count += 1;
  }
  return count;
}

export function getUniqueSpeakers(segments: MeetingSegment[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of segments) {
    const key = s.originalSpeaker || s.speaker;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(s.speaker);
    }
  }
  return out;
}

export function getSpeakerPairs(
  segments: MeetingSegment[]
): Array<{ originalSpeaker: string; speaker: string; count: number }> {
  const map = new Map<string, { speaker: string; count: number }>();
  for (const s of segments) {
    const key = s.originalSpeaker || s.speaker;
    const prev = map.get(key);
    if (prev) {
      prev.count += 1;
      prev.speaker = s.speaker;
    } else {
      map.set(key, { speaker: s.speaker, count: 1 });
    }
  }
  return Array.from(map.entries()).map(([originalSpeaker, info]) => ({
    originalSpeaker,
    speaker: info.speaker,
    count: info.count,
  }));
}

export function renameSpeakerInSegments(
  segments: MeetingSegment[],
  originalSpeaker: string,
  nextName: string
): MeetingSegment[] {
  const trimmed = nextName.slice(0, MAX_MEETING_SPEAKER_LEN);
  return segments.map((s) => {
    if ((s.originalSpeaker || s.speaker) !== originalSpeaker) return s;
    const finalSpeaker = trimmed;
    const edited = s.text !== s.originalText || finalSpeaker !== s.originalSpeaker;
    return {
      ...s,
      speaker: finalSpeaker,
      edited,
    };
  });
}

export function findSegmentForQuote(
  segments: MeetingSegment[],
  quote: string | null | undefined,
  evidenceSpans?: EvidenceSpan[]
): MeetingSegment | null {
  const candidates: string[] = [];
  if (evidenceSpans && evidenceSpans.length > 0) {
    for (const span of evidenceSpans) {
      if (span.found && span.exactText.trim()) {
        candidates.push(span.exactText.trim());
      }
    }
  }
  if (quote && quote.trim()) {
    candidates.push(quote.trim());
  }

  for (const needle of candidates) {
    // 1. Direct match inside segment text.
    for (const seg of segments) {
      if (findExactTextInSource(seg.text, needle)) {
        return seg;
      }
    }
    // 2. Match against full formatted line "[MM:SS] Speaker: text".
    for (const seg of segments) {
      const formatted = `[${formatTimestamp(seg.start)}] ${seg.speaker}: ${seg.text}`;
      if (findExactTextInSource(formatted, needle)) {
        return seg;
      }
    }
    // 3. Multi-segment match when quote spans adjacent turns.
    const joined = segments
      .map((s) => `[${formatTimestamp(s.start)}] ${s.speaker}: ${s.text}`)
      .join('\n');
    const match = findExactTextInSource(joined, needle);
    if (match) {
      let cursor = 0;
      for (const seg of segments) {
        const line = `[${formatTimestamp(seg.start)}] ${seg.speaker}: ${seg.text}`;
        const lineEnd = cursor + line.length;
        if (match.start <= lineEnd) {
          return seg;
        }
        cursor = lineEnd + 1;
      }
    }
  }

  return null;
}

export interface SampleSegmentSpec {
  start: number;
  end: number;
  speaker: string;
  text: string;
  uncertain?: boolean;
  note?: string;
}

/**
 * Single source of truth for the fictional Greenleaf Studio sample meeting.
 * Timestamps and words match /public/sample-meeting.wav verbatim, including
 * the changed budget conflict ($3,500 vs $3,200).
 */
export const SAMPLE_MEETING_SPEC: SampleSegmentSpec[] = [
  {
    start: 0.09,
    end: 1.77,
    speaker: 'Maya (Client)',
    text: 'Hi Arjun, thanks for joining.',
  },
  {
    start: 2.15,
    end: 8.02,
    speaker: 'Maya (Client)',
    text: 'We need a four-page website for Greenleaf Studio with Home, Work, About, and Contact.',
  },
  {
    start: 8.91,
    end: 11.53,
    speaker: 'Arjun (Designer)',
    text: 'Got it. Do you have a budget in mind for the whole redesign?',
  },
  {
    start: 12.16,
    end: 15.65,
    speaker: 'Maya (Client)',
    text: 'Yes, our budget is $3,500 for the whole redesign.',
  },
  {
    start: 16.43,
    end: 17.66,
    speaker: 'Arjun (Designer)',
    text: 'Great, and when do you want to launch?',
  },
  {
    start: 18.73,
    end: 21.64,
    speaker: 'Maya (Client)',
    text: 'We want to launch by May 15 before the summer market.',
  },
  {
    start: 22.31,
    end: 25.32,
    speaker: 'Maya (Client)',
    text: 'Oh, and no online store is needed for phase one.',
  },
  {
    start: 26.27,
    end: 30.64,
    speaker: 'Maya (Client)',
    text: 'Actually, after checking with my partner, our max budget is $3,200 instead.',
  },
  {
    start: 31.47,
    end: 32.55,
    speaker: 'Arjun (Designer)',
    text: 'Understood.',
  },
  {
    start: 32.96,
    end: 35.15,
    speaker: 'Arjun (Designer)',
    text: 'Should we keep your existing brand font or pick a new one?',
  },
];

export const SAMPLE_MEETING_DURATION_SEC = 35.81;

export function createSampleMeetingData(): {
  file: MeetingStoredAudio;
  segments: MeetingSegment[];
} {
  const segments: MeetingSegment[] = SAMPLE_MEETING_SPEC.map((spec, idx) => ({
    id: `seg-${idx + 1}`,
    start: spec.start,
    end: spec.end,
    speaker: spec.speaker,
    originalSpeaker: spec.speaker,
    text: spec.text,
    originalText: spec.text,
    uncertain: Boolean(spec.uncertain),
    ...(spec.note ? { note: spec.note } : {}),
    edited: false,
  }));

  return {
    file: {
      name: 'greenleaf-studio-kickoff-sample.wav',
      size: 0,
      mimeType: 'audio/wav',
      durationSec: SAMPLE_MEETING_DURATION_SEC,
      isSample: true,
      sampleUrl: '/sample-meeting.wav',
    },
    segments,
  };
}
