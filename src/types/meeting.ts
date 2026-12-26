export type MeetingMimeType =
  | 'audio/mpeg'
  | 'audio/wav'
  | 'audio/mp4'
  | 'audio/webm'
  | 'video/mp4';

export type MeetingFileErrorCode =
  | 'EMPTY'
  | 'TOO_LARGE'
  | 'UNSUPPORTED_TYPE'
  | 'CORRUPT'
  | 'SILENT_OR_UNREADABLE'
  | 'DURATION_EXCEEDED';

export interface MeetingSegment {
  id: string;
  start: number;
  end: number;
  speaker: string;
  originalSpeaker: string;
  text: string;
  originalText: string;
  uncertain: boolean;
  note?: string;
  edited: boolean;
}

export interface MeetingStoredAudio {
  name: string;
  size: number;
  mimeType: MeetingMimeType;
  durationSec: number;
  isSample?: boolean;
  sampleUrl?: string;
  /** Stored directly in IndexedDB for recordings/uploads so refresh preserves playback. */
  blob?: Blob;
}

export interface MeetingSourceLocation {
  fileName: string;
  segmentId: string;
  speaker: string;
  start: number;
  end: number;
  text: string;
}

export interface MeetingWorkspaceState {
  version: 1;
  file: MeetingStoredAudio;
  segments: MeetingSegment[];
  modelUsed: string | null;
  consentConfirmed: boolean;
  updatedAt: number;
}

export interface MeetingTranscriptionPayload {
  segments: Array<{
    start: number;
    end: number;
    speaker: string;
    text: string;
    uncertain: boolean;
    note?: string;
  }>;
}
