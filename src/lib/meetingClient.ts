import {
  MAX_MEETING_DURATION_SEC,
  MAX_MEETING_FILE_BYTES,
  MEETING_FILE_ERROR_MESSAGES,
  isWavBufferSilent,
  validateMeetingAudioBytes,
} from './meetingValidation.ts';
import type {
  MeetingMimeType,
  MeetingSegment,
  MeetingStoredAudio,
} from '../types/meeting.ts';

export const MEETING_UPLOAD_ACCEPT =
  '.mp3,.wav,.m4a,.webm,.mp4,audio/mpeg,audio/wav,audio/mp4,audio/webm,video/mp4';

export class MeetingUploadError extends Error {
  readonly canRetry: boolean;

  constructor(message: string, canRetry = false) {
    super(message);
    this.name = 'MeetingUploadError';
    this.canRetry = canRetry;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Decodes audio in the browser to measure exact duration and detect silence.
 * Gracefully falls back when a codec cannot be decoded by Web Audio in this browser.
 */
export async function analyzeAudioBlob(blob: Blob): Promise<{
  durationSec: number;
  isSilent: boolean;
}> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Fast pure-JS WAV silence check before invoking Web Audio.
  if (bytes.byteLength >= 44 && isWavBufferSilent(bytes)) {
    return { durationSec: 0, isSilent: true };
  }

  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtx) {
    return { durationSec: 0, isSilent: false };
  }

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(buffer.slice(0));
    const durationSec = Number.isFinite(decoded.duration) ? decoded.duration : 0;
    let peak = 0;
    const channels = Math.min(decoded.numberOfChannels, 2);
    const totalSamples = decoded.length;
    const step = Math.max(1, Math.floor(totalSamples / 50_000));
    for (let ch = 0; ch < channels; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < data.length; i += step) {
        const amp = Math.abs(data[i]);
        if (amp > peak) {
          peak = amp;
          if (peak >= 0.004) break;
        }
      }
      if (peak >= 0.004) break;
    }
    return { durationSec, isSilent: peak < 0.004 };
  } catch {
    return { durationSec: 0, isSilent: false };
  } finally {
    if (ctx) {
      void ctx.close().catch(() => {});
    }
  }
}

export async function transcribeMeetingAudio(params: {
  blob: Blob;
  fileName: string;
  consentConfirmed: boolean;
  knownDurationSec?: number;
  signal: AbortSignal;
  onStatus: (status: string) => void;
}): Promise<{
  file: MeetingStoredAudio;
  segments: MeetingSegment[];
  modelUsed: string | null;
}> {
  const { blob, fileName, consentConfirmed, knownDurationSec, signal, onStatus } = params;

  if (!consentConfirmed) {
    throw new MeetingUploadError(
      'Confirm that all participants agreed to be recorded before transcribing.',
      false
    );
  }

  if (blob.size > MAX_MEETING_FILE_BYTES) {
    throw new MeetingUploadError(MEETING_FILE_ERROR_MESSAGES.TOO_LARGE, false);
  }
  onStatus('Checking audio...');
  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const check = validateMeetingAudioBytes(bytes, fileName);
  if (!check.ok || !check.mimeType) {
    throw new MeetingUploadError(check.message ?? MEETING_FILE_ERROR_MESSAGES.CORRUPT, false);
  }

  const analysis = await analyzeAudioBlob(blob);
  const durationSec = Math.max(knownDurationSec ?? 0, analysis.durationSec);
  if (durationSec > MAX_MEETING_DURATION_SEC + 2) {
    throw new MeetingUploadError(MEETING_FILE_ERROR_MESSAGES.DURATION_EXCEEDED, false);
  }
  if (analysis.isSilent) {
    throw new MeetingUploadError(MEETING_FILE_ERROR_MESSAGES.SILENT_OR_UNREADABLE, false);
  }

  onStatus('Transcribing meeting...');
  const base64Data = bytesToBase64(bytes);

  let response: Response;
  try {
    response = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: fileName || 'meeting-audio',
        mimeType: check.mimeType,
        dataBase64: base64Data,
        consentConfirmed: true,
        ...(durationSec > 0 ? { durationSec: Number(durationSec.toFixed(2)) } : {}),
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new MeetingUploadError(
      'Network error while transcribing audio. Check your connection and retry.',
      true
    );
  }

  let payload: {
    error?: string;
    segments?: MeetingSegment[];
    modelUsed?: string;
    mimeType?: MeetingMimeType;
  } | null = null;
  try {
    payload = (await response.json()) as {
      error?: string;
      segments?: MeetingSegment[];
      modelUsed?: string;
      mimeType?: MeetingMimeType;
    };
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const canRetry = response.status === 429 || response.status >= 500;
    const message =
      response.status === 429
        ? payload?.error || 'Too many transcriptions right now. Wait a moment and retry.'
        : response.status === 504
          ? payload?.error || 'Transcribing this recording timed out. Retry or try a shorter clip.'
          : response.status === 413
            ? payload?.error || MEETING_FILE_ERROR_MESSAGES.TOO_LARGE
            : payload?.error || 'Could not transcribe this recording right now. Please retry.';
    throw new MeetingUploadError(message, canRetry);
  }

  const segments = Array.isArray(payload?.segments) ? payload.segments : [];
  const storedBlob = new Blob([bytes], { type: check.mimeType });
  return {
    file: {
      name: fileName || 'meeting-recording',
      size: bytes.byteLength,
      mimeType: check.mimeType,
      durationSec: Number(durationSec.toFixed(2)),
      isSample: false,
      blob: storedBlob,
    },
    segments,
    modelUsed: typeof payload?.modelUsed === 'string' ? payload.modelUsed : null,
  };
}
