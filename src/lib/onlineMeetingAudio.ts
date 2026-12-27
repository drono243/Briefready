export interface OnlineMeetingStep {
  number: number;
  text: string;
}

export const ONLINE_MEETING_STEPS: OnlineMeetingStep[] = [
  { number: 1, text: 'Open the meeting in another Chrome or Edge tab.' },
  { number: 2, text: 'Click Start recording and choose that tab.' },
  { number: 3, text: 'Turn on "Share tab audio" in the picker.' },
];

export type OnlineMeetingErrorCode =
  | 'UNSUPPORTED_BROWSER'
  | 'NO_TAB_AUDIO'
  | 'PICKER_CANCELLED'
  | 'DISPLAY_DENIED'
  | 'MIC_DENIED'
  | 'MIC_NOT_FOUND'
  | 'MIC_BUSY'
  | 'CAPTURE_FAILED';

export interface OnlineMeetingErrorInfo {
  code: OnlineMeetingErrorCode;
  message: string;
  canRetry: boolean;
}

export interface OnlineMeetingSupportEnv {
  userAgent?: string;
  isMobile?: boolean;
  hasGetDisplayMedia?: boolean;
  hasGetUserMedia?: boolean;
  hasMediaRecorder?: boolean;
  hasAudioContext?: boolean;
}

export interface OnlineMeetingSupportResult {
  supported: boolean;
  reason?: string;
}

export function detectOnlineMeetingSupport(
  env?: OnlineMeetingSupportEnv
): OnlineMeetingSupportResult {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const win = typeof window !== 'undefined' ? window : undefined;

  const userAgent = env?.userAgent ?? nav?.userAgent ?? '';
  const uaDataMobile =
    env?.isMobile ??
    Boolean(
      nav &&
        'userAgentData' in nav &&
        (nav as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile
    );

  const hasGetDisplayMedia =
    env?.hasGetDisplayMedia ?? Boolean(nav?.mediaDevices?.getDisplayMedia);
  const hasGetUserMedia =
    env?.hasGetUserMedia ?? Boolean(nav?.mediaDevices?.getUserMedia);
  const hasMediaRecorder =
    env?.hasMediaRecorder ?? typeof MediaRecorder !== 'undefined';
  const hasAudioContext =
    env?.hasAudioContext ??
    Boolean(
      win &&
        (win.AudioContext ||
          (win as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
    );

  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile|CriOS|EdgiOS|EdgA|FxiOS/i.test(userAgent);
  if (uaDataMobile || isMobileUa) {
    return {
      supported: false,
      reason:
        'Online meeting recording works on desktop Chrome or Edge only. Switch to Record live or Upload audio on mobile.',
    };
  }

  const isExcludedChromium = /OPR\/|Opera|SamsungBrowser|Brave\/|Vivaldi/i.test(userAgent);
  const isFirefox = /Firefox\//i.test(userAgent);
  const isEdge = /Edg\//i.test(userAgent);
  const isChrome = /(?:Chrome|Chromium)\//i.test(userAgent) && !isEdge && !isExcludedChromium;
  const isSafari = /Safari\//i.test(userAgent) && !isChrome && !isEdge && !isExcludedChromium;

  if (isFirefox || isSafari || (!isChrome && !isEdge)) {
    return {
      supported: false,
      reason:
        'Online meeting recording requires desktop Chrome or Edge. You can still use Record live or Upload audio.',
    };
  }

  if (!hasGetDisplayMedia || !hasGetUserMedia || !hasMediaRecorder || !hasAudioContext) {
    return {
      supported: false,
      reason:
        'This browser version does not support tab audio recording. Update Chrome or Edge, or upload an audio file instead.',
    };
  }

  return { supported: true };
}

export function hasDisplayAudioTrack(
  stream: { getAudioTracks(): Array<{ readyState?: string }> } | null | undefined
): boolean {
  if (!stream) return false;
  return stream.getAudioTracks().some((t) => t.readyState !== 'ended');
}

export function classifyOnlineMeetingError(
  err: unknown,
  stage: 'display' | 'mic'
): OnlineMeetingErrorInfo {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : '';

  if (stage === 'display') {
    if (name === 'AbortError' || msg.includes('cancel') || msg.includes('dismiss')) {
      return {
        code: 'PICKER_CANCELLED',
        message:
          'Tab sharing was cancelled. Click Retry, choose your meeting tab, and turn on "Share tab audio".',
        canRetry: true,
      };
    }
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return {
        code: 'DISPLAY_DENIED',
        message:
          'Tab sharing permission was denied or cancelled. Allow sharing the meeting tab with "Share tab audio" enabled, then retry.',
        canRetry: true,
      };
    }
    if (name === 'NotFoundError' || name === 'NotSupportedError') {
      return {
        code: 'UNSUPPORTED_BROWSER',
        message:
          'Tab audio sharing is not available here. Use desktop Chrome or Edge and choose a browser tab with "Share tab audio" on.',
        canRetry: true,
      };
    }
    return {
      code: 'CAPTURE_FAILED',
      message: 'Could not capture the meeting tab audio. Make sure the tab is open and retry.',
      canRetry: true,
    };
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'MIC_DENIED',
      message:
        'Microphone access was denied. Allow microphone permission in Chrome or Edge settings, then retry.',
      canRetry: true,
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'MIC_NOT_FOUND',
      message:
        'No microphone was found on this device. Connect a microphone and retry, or upload a recording instead.',
      canRetry: true,
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'MIC_BUSY',
      message: 'Your microphone is busy in another app. Close it and retry.',
      canRetry: true,
    };
  }
  return {
    code: 'CAPTURE_FAILED',
    message: 'Could not start your microphone. Check microphone permissions and retry.',
    canRetry: true,
  };
}

export class OnlineMeetingCaptureError extends Error {
  readonly code: OnlineMeetingErrorCode;
  readonly canRetry: boolean;

  constructor(info: OnlineMeetingErrorInfo) {
    super(info.message);
    this.name = 'OnlineMeetingCaptureError';
    this.code = info.code;
    this.canRetry = info.canRetry;
  }
}

export interface OnlineMeetingCapture {
  /** Audio-only mixed MediaStream (tab audio + mic). Never contains screen video. */
  mixedStream: MediaStream;
  /** Reads normalized RMS levels (0..1) for both sources. */
  getLevels: () => { meetingLevel: number; micLevel: number };
  /** Stops all display (video + audio) and mic tracks and closes Web Audio context. */
  stopAll: () => void;
}

function computeRmsLevel(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buffer);
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    const v = (buffer[i] - 128) / 128;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / buffer.length);
  return Math.min(1, rms * 4.5);
}

/**
 * Captures browser tab audio (getDisplayMedia with video+audio) and local mic
 * (getUserMedia with echo cancellation), mixes them into an audio-only MediaStream
 * via Web Audio API, and never records the screen video track.
 *
 * The display video track stays live only while capturing because Chrome/Edge
 * terminates tab audio sharing immediately if the video track is stopped early.
 */
export async function startOnlineMeetingCapture(options: {
  onShareEnded: () => void;
}): Promise<OnlineMeetingCapture> {
  const support = detectOnlineMeetingSupport();
  if (!support.supported) {
    throw new OnlineMeetingCaptureError({
      code: 'UNSUPPORTED_BROWSER',
      message: support.reason ?? 'Online meeting recording requires desktop Chrome or Edge.',
      canRetry: false,
    });
  }

  let displayStream: MediaStream;
  try {
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (innerErr) {
      const innerName = innerErr instanceof Error ? innerErr.name : '';
      // Retry with simple audio:true only if constraints were rejected, never on cancel/deny.
      if (innerName === 'OverconstrainedError' || innerName === 'TypeError') {
        displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
      } else {
        throw innerErr;
      }
    }
  } catch (err) {
    throw new OnlineMeetingCaptureError(classifyOnlineMeetingError(err, 'display'));
  }

  if (!hasDisplayAudioTrack(displayStream)) {
    displayStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // Ignore stop failure.
      }
    });
    throw new OnlineMeetingCaptureError({
      code: 'NO_TAB_AUDIO',
      message:
        'No tab audio was shared. Click Retry, choose your meeting tab in Chrome or Edge, and turn on "Share tab audio" at the bottom of the picker.',
      canRetry: true,
    });
  }

  let micStream: MediaStream;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    displayStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // Ignore stop failure.
      }
    });
    throw new OnlineMeetingCaptureError(classifyOnlineMeetingError(err, 'mic'));
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    displayStream.getTracks().forEach((t) => t.stop());
    micStream.getTracks().forEach((t) => t.stop());
    throw new OnlineMeetingCaptureError({
      code: 'UNSUPPORTED_BROWSER',
      message: 'Web Audio API is unavailable in this browser. Use desktop Chrome or Edge.',
      canRetry: false,
    });
  }

  let audioCtx: AudioContext | null = null;
  let cleanedUp = false;
  let shareEndHandled = false;
  const cleanupListeners: Array<() => void> = [];

  const stopAll = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    for (const detach of cleanupListeners) {
      detach();
    }
    cleanupListeners.length = 0;

    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    displayStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // Ignore stop failure.
      }
    });
    micStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // Ignore stop failure.
      }
    });
  };

  try {
    audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }

    const destination = audioCtx.createMediaStreamDestination();

    const tabAudioOnly = new MediaStream(displayStream.getAudioTracks());
    const tabSource = audioCtx.createMediaStreamSource(tabAudioOnly);
    const tabGain = audioCtx.createGain();
    tabGain.gain.value = 1;
    const tabAnalyser = audioCtx.createAnalyser();
    tabAnalyser.fftSize = 256;
    tabSource.connect(tabGain);
    tabGain.connect(tabAnalyser);
    tabGain.connect(destination);

    const micSource = audioCtx.createMediaStreamSource(micStream);
    const micGain = audioCtx.createGain();
    micGain.gain.value = 1;
    const micAnalyser = audioCtx.createAnalyser();
    micAnalyser.fftSize = 256;
    micSource.connect(micGain);
    micGain.connect(micAnalyser);
    micGain.connect(destination);

    const tabBuffer = new Uint8Array(new ArrayBuffer(tabAnalyser.frequencyBinCount));
    const micBuffer = new Uint8Array(new ArrayBuffer(micAnalyser.frequencyBinCount));

    const handleEnded = () => {
      if (cleanedUp || shareEndHandled) return;
      shareEndHandled = true;
      options.onShareEnded();
    };

    // Detect Chrome/Edge "Stop sharing" button from either video or audio display track.
    for (const track of displayStream.getTracks()) {
      track.addEventListener('ended', handleEnded);
      cleanupListeners.push(() => track.removeEventListener('ended', handleEnded));
    }

    // Ensure mixed stream carries strictly audio tracks, never screen video.
    const audioOnlyMixed = new MediaStream(destination.stream.getAudioTracks());

    return {
      mixedStream: audioOnlyMixed,
      getLevels: () => {
        if (cleanedUp || !audioCtx) {
          return { meetingLevel: 0, micLevel: 0 };
        }
        return {
          meetingLevel: computeRmsLevel(tabAnalyser, tabBuffer),
          micLevel: computeRmsLevel(micAnalyser, micBuffer),
        };
      },
      stopAll,
    };
  } catch (err) {
    stopAll();
    throw new OnlineMeetingCaptureError({
      code: 'CAPTURE_FAILED',
      message:
        err instanceof Error && err.message
          ? `Could not mix meeting audio: ${err.message}`
          : 'Could not mix meeting and microphone audio. Please retry.',
      canRetry: true,
    });
  }
}
