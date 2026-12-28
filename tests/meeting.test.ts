import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { app } from '../server/app.ts';
import { buildPartialReview } from '../server/rules.ts';
import { detectConflictRules } from '../src/lib/conflicts.ts';
import { deserializeMeetingState } from '../src/lib/meetingStore.ts';
import {
  INLINE_AUDIO_MAX_BYTES,
  MAX_MEETING_FILE_BYTES,
  MeetingTranscriptionPayloadSchema,
  SAMPLE_MEETING_DURATION_SEC,
  buildTranscriptFromSegments,
  countEditedSegments,
  countUncertainSegments,
  createSampleMeetingData,
  detectMeetingAudioType,
  findSegmentForQuote,
  formatTimestamp,
  getSpeakerPairs,
  isWavBufferSilent,
  normalizeTranscribedSegments,
  renameSpeakerInSegments,
  validateMeetingAudioBytes,
} from '../src/lib/meetingValidation.ts';
import {
  ONLINE_MEETING_STEPS,
  classifyOnlineMeetingError,
  detectOnlineMeetingSupport,
  hasDisplayAudioTrack,
} from '../src/lib/onlineMeetingAudio.ts';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok - ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL - ${name}`);
    console.error(err);
  }
}

function makeSilentWav(durationSec = 1, sampleRate = 16000): Uint8Array {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  // PCM bytes are already zero (silence)
  return new Uint8Array(buf);
}

function makeMinimalMp3(): Uint8Array {
  return new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfb]);
}

function makeMinimalWebm(): Uint8Array {
  return new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81]);
}

function makeMinimalM4a(): Uint8Array {
  return new Uint8Array([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, // ftyp
    0x4d, 0x34, 0x41, 0x20, // M4A 
    0x00, 0x00, 0x00, 0x00,
    0x4d, 0x34, 0x41, 0x20,
    0x69, 0x73, 0x6f, 0x6d,
  ]);
}

function makeMinimalMp4(): Uint8Array {
  return new Uint8Array([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, // ftyp
    0x69, 0x73, 0x6f, 0x6d, // isom
    0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d,
    0x6d, 0x70, 0x34, 0x32,
  ]);
}

function readWavDurationSec(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const byteRate = view.getUint32(28, true);
  // Find 'data' chunk
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const id = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const size = view.getUint32(offset + 4, true);
    if (id === 'data') return size / byteRate;
    offset += 8 + size;
  }
  return 0;
}

async function runTests() {
  console.log('Meeting-to-Review tests');

  await test('1. validates magic bytes for MP3, WAV, M4A, WEBM, MP4 and rejects invalid files', () => {
    assert.equal(detectMeetingAudioType(makeMinimalMp3()), 'mp3');
    assert.equal(detectMeetingAudioType(makeSilentWav(0.2)), 'wav');
    assert.equal(detectMeetingAudioType(makeMinimalM4a()), 'm4a');
    assert.equal(detectMeetingAudioType(makeMinimalWebm()), 'webm');
    assert.equal(detectMeetingAudioType(makeMinimalMp4()), 'mp4');

    // Valid upload
    assert.equal(validateMeetingAudioBytes(makeMinimalMp3(), 'call.mp3').ok, true);
    assert.equal(validateMeetingAudioBytes(makeSilentWav(0.2), 'call.wav').ok, true);
    assert.equal(validateMeetingAudioBytes(makeMinimalM4a(), 'call.m4a').ok, true);
    assert.equal(validateMeetingAudioBytes(makeMinimalWebm(), 'call.webm').ok, true);
    assert.equal(validateMeetingAudioBytes(makeMinimalMp4(), 'call.mp4').ok, true);

    // Reject empty
    const empty = validateMeetingAudioBytes(new Uint8Array(0), 'empty.wav');
    assert.equal(empty.ok, false);
    if (!empty.ok) assert.equal(empty.errorCode, 'EMPTY');

    // Reject unsupported extension
    const wrongExt = validateMeetingAudioBytes(new TextEncoder().encode('hello'), 'notes.txt');
    assert.equal(wrongExt.ok, false);
    if (!wrongExt.ok) assert.equal(wrongExt.errorCode, 'UNSUPPORTED_TYPE');

    // Reject spoofed content (valid ext, non-audio bytes -> CORRUPT)
    const spoofed = validateMeetingAudioBytes(new TextEncoder().encode('not an audio file at all'), 'fake.mp3');
    assert.equal(spoofed.ok, false);
    if (!spoofed.ok) assert.equal(spoofed.errorCode, 'CORRUPT');

    // Reject oversized (>3 MB)
    assert.equal(MAX_MEETING_FILE_BYTES, 3 * 1024 * 1024);
    assert.equal(INLINE_AUDIO_MAX_BYTES, 8 * 1024 * 1024);
    const oversizedAudio = new Uint8Array(MAX_MEETING_FILE_BYTES + 1);
    const oversizedCheck = validateMeetingAudioBytes(oversizedAudio, 'huge.mp3');
    assert.equal(oversizedCheck.ok, false);
    if (!oversizedCheck.ok) {
      assert.equal(oversizedCheck.errorCode, 'TOO_LARGE');
      assert.match(oversizedCheck.message ?? '', /3 MB/);
    }
  });

  await test('2. detects silent WAV buffers and passes real sample meeting WAV', () => {
    const silent = makeSilentWav(1.0);
    assert.equal(isWavBufferSilent(silent), true);

    const samplePath = path.resolve('public/sample-meeting.wav');
    assert.equal(fs.existsSync(samplePath), true, 'public/sample-meeting.wav must exist');
    const sampleBytes = new Uint8Array(fs.readFileSync(samplePath));
    assert.equal(detectMeetingAudioType(sampleBytes), 'wav');
    assert.equal(isWavBufferSilent(sampleBytes), false);

    const duration = readWavDurationSec(sampleBytes);
    assert.ok(
      Math.abs(duration - SAMPLE_MEETING_DURATION_SEC) < 0.5,
      `Expected ~${SAMPLE_MEETING_DURATION_SEC}s WAV duration, got ${duration.toFixed(2)}s`
    );
  });

  await test('3. normalizes schema, renames speakers everywhere, edits/undoes, and maps quotes to timestamps', () => {
    const sample = createSampleMeetingData();
    assert.equal(sample.file.isSample, true);
    assert.equal(sample.file.sampleUrl, '/sample-meeting.wav');
    assert.ok(sample.segments.length >= 4);

    // Ensure changed budget is present verbatim in sample transcript
    const transcript = buildTranscriptFromSegments(sample.segments);
    assert.match(transcript, /\$3,500/);
    assert.match(transcript, /\$3,200/);

    // Speaker pair listing and renaming propagation
    const pairs = getSpeakerPairs(sample.segments);
    assert.equal(pairs.length, 2);
    const originalFirst = pairs[0].originalSpeaker;
    const renamed = renameSpeakerInSegments(sample.segments, originalFirst, 'Client Lead');
    assert.ok(renamed.some((s) => s.speaker === 'Client Lead'));
    assert.equal(
      renamed.filter((s) => s.originalSpeaker === originalFirst).every((s) => s.speaker === 'Client Lead'),
      true
    );
    assert.ok(countEditedSegments(renamed) >= 1);

    // Quote mapping to timestamp & speaker
    const hit = findSegmentForQuote(sample.segments, '$3,200');
    assert.ok(hit, 'Expected to locate $3,200 segment');
    assert.ok(hit.start > 0);
    assert.equal(formatTimestamp(hit.start), '00:26');

    // Schema validation + uncertain counter
    const parsed = MeetingTranscriptionPayloadSchema.parse({
      segments: [
        { start: 0, end: 4.5, speaker: 'Speaker 1', text: 'Budget is [unclear] maybe three thousand.', uncertain: true, note: 'Background noise' },
        { start: 4.5, end: 9.0, speaker: 'Speaker 2', text: 'Launch by May 15.', uncertain: false },
      ],
    });
    const normalized = normalizeTranscribedSegments(parsed);
    assert.equal(countUncertainSegments(normalized), 1);
  });

  await test('4. IndexedDB state serialization round-trip preserves segments, edits, and consent', () => {
    const sample = createSampleMeetingData();
    const renamed = renameSpeakerInSegments(sample.segments, 'Maya (Client)', 'Maya Patel');
    const serialized = JSON.stringify({
      version: 1,
      file: sample.file,
      segments: renamed,
      modelUsed: 'gemini-3.5-flash-lite',
      consentConfirmed: true,
      updatedAt: 1700000000000,
    });
    const restored = deserializeMeetingState(serialized);
    assert.ok(restored);
    assert.equal(restored.consentConfirmed, true);
    assert.equal(restored.file.name, sample.file.name);
    assert.equal(restored.segments[0].speaker, 'Maya Patel');
    assert.equal(deserializeMeetingState('{bad json'), null);
    assert.equal(deserializeMeetingState({ version: 2 }), null);
  });

  await test('5. changed budget in sample meeting transcript is detected as a conflict', () => {
    const sample = createSampleMeetingData();
    const transcript = buildTranscriptFromSegments(sample.segments);
    const conflicts = detectConflictRules(transcript, 'request');
    assert.ok(
      conflicts.length > 0,
      `Expected at least one conflict for $3,500 vs $3,200 in transcript:\n${transcript}`
    );
    const partial = buildPartialReview(transcript);
    const partialConflicts = partial.conflicts ?? [];
    assert.ok(
      partialConflicts.length > 0,
      `Expected buildPartialReview to surface changed-budget conflict, got ${partialConflicts.length}`
    );
    const joinedQuotes = partialConflicts
      .map((c) => `${c.a.quote} || ${c.b.quote}`)
      .join(' ; ');
    assert.match(joinedQuotes, /3,500/);
    assert.match(joinedQuotes, /3,200/);
  });

  await test('6. POST /api/transcribe enforces consent, content-type, origin, audio magic bytes, and silence rejection', async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const validWavB64 = Buffer.from(makeMinimalMp3()).toString('base64');
      const silentWavB64 = Buffer.from(makeSilentWav(0.5)).toString('base64');

      // Missing consent -> 400 CONSENT_REQUIRED
      const noConsentRes = await fetch(`${baseUrl}/api/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'call.mp3',
          mimeType: 'audio/mpeg',
          dataBase64: validWavB64,
          consentConfirmed: false,
        }),
      });
      assert.equal(noConsentRes.status, 400);
      const noConsentJson = (await noConsentRes.json()) as { code?: string };
      assert.equal(noConsentJson.code, 'CONSENT_REQUIRED');

      // Wrong Content-Type -> 415
      const wrongCtRes = await fetch(`${baseUrl}/api/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: 'hello',
      });
      assert.equal(wrongCtRes.status, 415);

      // Foreign Origin -> 403
      const foreignOriginRes = await fetch(`${baseUrl}/api/transcribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil.example.com',
        },
        body: JSON.stringify({
          fileName: 'call.mp3',
          mimeType: 'audio/mpeg',
          dataBase64: validWavB64,
          consentConfirmed: true,
        }),
      });
      assert.equal(foreignOriginRes.status, 403);

      // Spoofed audio bytes -> 415 or 400
      const spoofedRes = await fetch(`${baseUrl}/api/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'fake.mp3',
          mimeType: 'audio/mpeg',
          dataBase64: Buffer.from('not real audio data').toString('base64'),
          consentConfirmed: true,
        }),
      });
      assert.ok(spoofedRes.status === 415 || spoofedRes.status === 400);

      // Silent WAV -> 400 SILENT_OR_UNREADABLE
      const silentRes = await fetch(`${baseUrl}/api/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'quiet.wav',
          mimeType: 'audio/wav',
          dataBase64: silentWavB64,
          consentConfirmed: true,
        }),
      });
      assert.equal(silentRes.status, 400);
      const silentJson = (await silentRes.json()) as { code?: string };
      assert.equal(silentJson.code, 'SILENT_OR_UNREADABLE');

      // Oversized JSON body (> 4.2 MB) -> 413 TOO_LARGE with 3 MB message
      const bigBody = JSON.stringify({
        fileName: 'huge.mp3',
        mimeType: 'audio/mpeg',
        dataBase64: 'A'.repeat(4_500_000),
        consentConfirmed: true,
      });
      const r413 = await fetch(`${baseUrl}/api/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bigBody,
      });
      assert.equal(r413.status, 413);
      const body413 = (await r413.json()) as { code?: string; error?: string };
      assert.equal(body413.code, 'TOO_LARGE');
      assert.match(body413.error ?? '', /3 MB/);

      // Security headers allow microphone=(self), display-capture=(self), and media-src blob: (enforced in production mode)
      const serverAppSrc = fs.readFileSync(path.resolve('server/app.ts'), 'utf8');
      assert.match(serverAppSrc, /microphone=\(self\)/);
      assert.match(serverAppSrc, /display-capture=\(self\)/);
      assert.match(serverAppSrc, /media-src 'self' blob: data:/);

      const isProd = process.env.NODE_ENV === 'production';
      const assertApiSecurityHeaders = (res: Response) => {
        assert.match(res.headers.get('cache-control') ?? '', /no-store/i);
        assert.ok((res.headers.get('x-request-id') ?? '').length > 0);
        const permissionsPolicy = res.headers.get('permissions-policy') ?? '';
        if (isProd || permissionsPolicy) {
          assert.match(permissionsPolicy, /microphone=\(self\)/i);
          assert.match(permissionsPolicy, /display-capture=\(self\)/i);
        }
        const csp = res.headers.get('content-security-policy') ?? '';
        if (isProd || csp) {
          assert.match(csp, /media-src[^;]*blob:/i);
        }
      };

      // Always-available endpoint (never calls Gemini) verifies security headers at HTTP 200
      const configRes = await fetch(`${baseUrl}/api/config`);
      assert.equal(configRes.status, 200);
      assertApiSecurityHeaders(configRes);

      // /api/health legitimately returns 503 when GEMINI_API_KEY is unset or Gemini is unavailable
      const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assertApiSecurityHeaders(healthRes);
      assert.ok(
        healthRes.status === 200 || healthRes.status === 503,
        `Expected /api/health status 200 or 503, got ${healthRes.status}`
      );
      const healthJson = (await healthRes.json()) as {
        ok?: boolean;
        model?: string | null;
        errorCode?: string | null;
      };
      if (isProd) {
        assert.deepEqual(Object.keys(healthJson), ['ok']);
      }
      if (!hasGeminiKey) {
        assert.equal(healthRes.status, 503);
        assert.equal(healthJson.ok, false);
        if (!isProd) {
          assert.equal(healthJson.errorCode, 'MISSING_KEY');
        }
      } else if (healthRes.status === 200) {
        assert.equal(healthJson.ok, true);
      } else {
        assert.equal(healthJson.ok, false);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  await test('7. Record online meeting checks browser support, tab audio, errors, mixing, cleanup, and display-capture header', () => {
    const chromeWinUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const edgeWinUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
    const firefoxUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0';
    const safariUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
    const androidChromeUa =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

    const fullApis = {
      isMobile: false,
      hasGetDisplayMedia: true,
      hasGetUserMedia: true,
      hasMediaRecorder: true,
      hasAudioContext: true,
    };

    assert.equal(detectOnlineMeetingSupport({ ...fullApis, userAgent: chromeWinUa }).supported, true);
    assert.equal(detectOnlineMeetingSupport({ ...fullApis, userAgent: edgeWinUa }).supported, true);
    assert.equal(detectOnlineMeetingSupport({ ...fullApis, userAgent: firefoxUa }).supported, false);
    assert.equal(detectOnlineMeetingSupport({ ...fullApis, userAgent: safariUa }).supported, false);
    assert.equal(detectOnlineMeetingSupport({ ...fullApis, userAgent: androidChromeUa }).supported, false);
    assert.equal(detectOnlineMeetingSupport({ ...fullApis, userAgent: chromeWinUa, isMobile: true }).supported, false);
    assert.equal(
      detectOnlineMeetingSupport({ ...fullApis, userAgent: chromeWinUa, hasGetDisplayMedia: false }).supported,
      false
    );

    assert.equal(ONLINE_MEETING_STEPS.length, 3);
    assert.ok(ONLINE_MEETING_STEPS.some((s) => s.text.includes('Share tab audio')));

    assert.equal(hasDisplayAudioTrack({ getAudioTracks: () => [] }), false);
    assert.equal(hasDisplayAudioTrack({ getAudioTracks: () => [{ readyState: 'ended' }] }), false);
    assert.equal(hasDisplayAudioTrack({ getAudioTracks: () => [{ readyState: 'live' }] }), true);

    const cancelled = classifyOnlineMeetingError(Object.assign(new Error('cancelled by user'), { name: 'AbortError' }), 'display');
    assert.equal(cancelled.code, 'PICKER_CANCELLED');
    assert.equal(cancelled.canRetry, true);

    const displayDenied = classifyOnlineMeetingError(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }), 'display');
    assert.equal(displayDenied.code, 'DISPLAY_DENIED');
    assert.equal(displayDenied.canRetry, true);

    const micDenied = classifyOnlineMeetingError(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }), 'mic');
    assert.equal(micDenied.code, 'MIC_DENIED');
    assert.equal(micDenied.canRetry, true);

    const micBusy = classifyOnlineMeetingError(Object.assign(new Error('busy'), { name: 'NotReadableError' }), 'mic');
    assert.equal(micBusy.code, 'MIC_BUSY');
    assert.equal(micBusy.canRetry, true);

    const helperSrc = fs.readFileSync(path.resolve('src/lib/onlineMeetingAudio.ts'), 'utf8');
    assert.match(helperSrc, /getDisplayMedia/);
    assert.match(helperSrc, /video:\s*true/);
    assert.match(helperSrc, /echoCancellation:\s*true/);
    assert.match(helperSrc, /createMediaStreamDestination/);
    assert.match(helperSrc, /destination\.stream\.getAudioTracks\(\)/);
    assert.match(helperSrc, /NO_TAB_AUDIO/);
    assert.match(helperSrc, /addEventListener\('ended'/);

    const modalSrc = fs.readFileSync(path.resolve('src/components/MeetingRecorderModal.tsx'), 'utf8');
    assert.match(modalSrc, /Online meeting/);
    assert.match(modalSrc, /Record online meeting/);
    assert.match(modalSrc, /Meeting audio/);
    assert.match(modalSrc, /Your mic/);
    assert.match(modalSrc, /pagehide/);
    assert.match(modalSrc, /stopRecorderCleanlyRef\.current\(false\)/);
    assert.match(modalSrc, /Record live/);
    assert.match(modalSrc, /Upload audio/);
    assert.match(modalSrc, /RECORDING_BITRATE_BPS\s*=\s*32_000/);
    assert.match(modalSrc, /audioBitsPerSecond:\s*RECORDING_BITRATE_BPS/);
    assert.match(modalSrc, /bytesRef\.current\s*\+\s*ev\.data\.size\s*>\s*MAX_MEETING_FILE_BYTES/);
    assert.match(modalSrc, /3 MB/);

    const serverAppSrc = fs.readFileSync(path.resolve('server/app.ts'), 'utf8');
    assert.match(serverAppSrc, /display-capture=\(self\)/);
    assert.match(serverAppSrc, /limit:\s*'4\.2mb'/);
  });

  await test('8. GET /api/health returns 503 with ok:false and preserves security headers when GEMINI_API_KEY is missing', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const isProd = process.env.NODE_ENV === 'production';
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      assert.equal(res.status, 503);
      assert.match(res.headers.get('cache-control') ?? '', /no-store/i);
      assert.ok((res.headers.get('x-request-id') ?? '').length > 0);
      const permissionsPolicy = res.headers.get('permissions-policy') ?? '';
      if (isProd || permissionsPolicy) {
        assert.match(permissionsPolicy, /microphone=\(self\)/i);
        assert.match(permissionsPolicy, /display-capture=\(self\)/i);
      }
      const csp = res.headers.get('content-security-policy') ?? '';
      if (isProd || csp) {
        assert.match(csp, /media-src[^;]*blob:/i);
      }
      const body = (await res.json()) as {
        ok?: boolean;
        model?: string | null;
        errorCode?: string | null;
      };
      assert.equal(body.ok, false);
      if (isProd) {
        assert.deepEqual(Object.keys(body), ['ok']);
      } else {
        assert.equal(body.model, null);
        assert.equal(body.errorCode, 'MISSING_KEY');
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if (prevKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void runTests();
