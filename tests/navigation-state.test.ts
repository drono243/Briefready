import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildReviewPath,
  getRouteFromPathname,
  parseLocation,
} from '../src/lib/routeTransition.ts';
import {
  createEmptyReviewDraft,
  deserializeReviewDraft,
  generateReviewDraftId,
  recoverInterruptedDraft,
} from '../src/lib/reviewDraftStore.ts';
import {
  cancelReviewTask,
  clearAllReviewTasksForTest,
  finishReviewTask,
  getActiveReviewTask,
  isReviewTaskActive,
  isReviewTaskCurrent,
  startReviewTask,
  subscribeReviewTasks,
  updateReviewTaskStatus,
} from '../src/lib/reviewTaskRegistry.ts';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${name}`);
    console.error(err);
  }
}

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

test('parseLocation and buildReviewPath map valid review and page URLs', () => {
  assert.deepEqual(parseLocation('/'), {
    route: 'tool',
    reviewId: null,
    reviewStep: null,
    isNewReview: false,
  });
  assert.deepEqual(parseLocation('/reviews/new'), {
    route: 'tool',
    reviewId: null,
    reviewStep: 'source',
    isNewReview: true,
  });
  assert.deepEqual(parseLocation('/reviews/rev_abc123_xyz'), {
    route: 'tool',
    reviewId: 'rev_abc123_xyz',
    reviewStep: 'source',
    isNewReview: false,
  });
  assert.deepEqual(parseLocation('/reviews/rev_abc123_xyz/loading'), {
    route: 'tool',
    reviewId: 'rev_abc123_xyz',
    reviewStep: 'loading',
    isNewReview: false,
  });
  assert.deepEqual(parseLocation('/reviews/rev_abc123_xyz/check/'), {
    route: 'tool',
    reviewId: 'rev_abc123_xyz',
    reviewStep: 'check',
    isNewReview: false,
  });
  assert.deepEqual(parseLocation('/reviews/rev_abc123_xyz/results'), {
    route: 'tool',
    reviewId: 'rev_abc123_xyz',
    reviewStep: 'results',
    isNewReview: false,
  });
  assert.equal(getRouteFromPathname('/projects'), 'projects');
  assert.equal(getRouteFromPathname('/about'), 'about');
  assert.equal(buildReviewPath('rev_123', 'source'), '/reviews/rev_123');
  assert.equal(buildReviewPath('rev_123', 'loading'), '/reviews/rev_123/loading');
  assert.equal(buildReviewPath('rev_123', 'check'), '/reviews/rev_123/check');
  assert.equal(buildReviewPath('rev_123', 'results'), '/reviews/rev_123/results');
});

test('parseLocation returns not-found for malformed review IDs and unknown paths', () => {
  for (const bad of [
    '/reviews/',
    '/reviews/a',
    '/reviews/bad%20id!',
    '/reviews/rev_abc123/bogus',
    '/reviews/rev_abc123/results/extra',
    '/reviews/%E0%A4%A',
    '/definitely-not-a-page',
  ]) {
    const parsed = parseLocation(bad);
    assert.equal(parsed.route, 'not-found', `Expected not-found for ${bad}`);
    assert.equal(parsed.reviewId, null);
    assert.equal(parsed.reviewStep, null);
  }
});

test('reviewDraftStore keeps distinct review drafts isolated and rejects malformed data', () => {
  const idA = generateReviewDraftId();
  const idB = generateReviewDraftId();
  assert.notEqual(idA, idB);

  const draftA = createEmptyReviewDraft(idA, 'proj_1');
  draftA.text = 'Client A wants a landing page.';
  draftA.sourceKind = 'text';
  draftA.step = 'results';
  draftA.completedReviewId = 'completed_A';

  const draftB = createEmptyReviewDraft(idB, 'proj_2');
  draftB.text = '';
  draftB.sourceKind = 'document';
  draftB.step = 'check';

  const restoredA = deserializeReviewDraft(JSON.stringify(draftA));
  const restoredB = deserializeReviewDraft(JSON.stringify(draftB));
  assert.ok(restoredA && restoredB);
  assert.equal(restoredA.reviewId, idA);
  assert.equal(restoredA.text, 'Client A wants a landing page.');
  assert.equal(restoredA.step, 'results');
  assert.equal(restoredA.completedReviewId, 'completed_A');
  assert.equal(restoredB.reviewId, idB);
  assert.equal(restoredB.text, '');
  assert.equal(restoredB.sourceKind, 'document');
  assert.equal(restoredB.step, 'check');

  assert.equal(deserializeReviewDraft(null), null);
  assert.equal(deserializeReviewDraft({ version: 2, reviewId: 'x' }), null);
  assert.equal(deserializeReviewDraft({ version: 1, reviewId: '' }), null);
  assert.equal(deserializeReviewDraft('not-json'), null);
});

test('recoverInterruptedDraft keeps live tasks loading and turns lost tasks into retryable state', () => {
  const textDraft = createEmptyReviewDraft('rev_text_lost');
  textDraft.step = 'loading';
  textDraft.sourceKind = 'text';
  textDraft.text = 'Need a brand kit by Friday.';
  textDraft.pendingOp = { kind: 'analyse', startedAt: Date.now(), statusText: 'Analysing...' };

  const stillLive = recoverInterruptedDraft(textDraft, true);
  assert.equal(stillLive.step, 'loading');
  assert.ok(stillLive.pendingOp);

  const lostText = recoverInterruptedDraft(textDraft, false);
  assert.equal(lostText.step, 'source');
  assert.equal(lostText.pendingOp, null);
  assert.equal(lostText.lastError?.canRetry, true);

  const ocrDraft = createEmptyReviewDraft('rev_ocr_lost');
  ocrDraft.step = 'loading';
  ocrDraft.sourceKind = 'document';
  ocrDraft.ocr = {
    file: {
      name: 'brief.png',
      size: 1200,
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      pageCount: 1,
    },
    pages: [{ page: 1, lines: [{ id: 'l1', text: 'Deliver logo', originalText: 'Deliver logo', uncertain: false, note: '', edited: false }] }],
    modelUsed: null,
  };
  ocrDraft.pendingOp = { kind: 'analyse', startedAt: Date.now(), statusText: 'Analysing...' };

  const lostOcr = recoverInterruptedDraft(ocrDraft, false);
  assert.equal(lostOcr.step, 'check');
  assert.equal(lostOcr.pendingOp, null);
  assert.equal(lostOcr.lastError?.canRetry, true);
  assert.equal(lostOcr.ocr?.file.name, 'brief.png');
});

test('reviewTaskRegistry prevents duplicate submits, isolates concurrent reviews, and honours cancel', () => {
  clearAllReviewTasksForTest();
  let notifications = 0;
  const unsub = subscribeReviewTasks(() => {
    notifications += 1;
  });

  try {
    const taskA = startReviewTask('rev_A', 'analyse', 'Reading brief...');
    assert.ok(taskA);
    assert.equal(startReviewTask('rev_A', 'analyse', 'Duplicate attempt'), null);
    assert.equal(isReviewTaskActive('rev_A'), true);
    assert.equal(isReviewTaskCurrent('rev_A', taskA.token), true);

    const taskB = startReviewTask('rev_B', 'transcribe', 'Transcribing audio...');
    assert.ok(taskB);
    assert.notEqual(taskA.token, taskB.token);

    updateReviewTaskStatus('rev_A', taskA.token, 'Checking evidence...');
    assert.equal(getActiveReviewTask('rev_A')?.status, 'Checking evidence...');
    assert.equal(getActiveReviewTask('rev_B')?.status, 'Transcribing audio...');

    assert.equal(cancelReviewTask('rev_A'), true);
    assert.equal(taskA.controller.signal.aborted, true);
    assert.equal(isReviewTaskCurrent('rev_A', taskA.token), false);
    assert.equal(isReviewTaskActive('rev_A'), false);
    // Task B stays untouched when A is cancelled.
    assert.equal(isReviewTaskCurrent('rev_B', taskB.token), true);
    assert.equal(getActiveReviewTask('rev_B')?.status, 'Transcribing audio...');

    finishReviewTask('rev_B', taskB.token);
    assert.equal(isReviewTaskActive('rev_B'), false);
    assert.ok(notifications >= 4);
  } finally {
    unsub();
    clearAllReviewTasksForTest();
  }
});

test('media components clean up mic and audio without window.confirm, and SPA fallback covers /reviews/*', () => {
  const recorderSrc = readSrc('src/components/MeetingRecorderModal.tsx');
  assert.ok(!recorderSrc.includes('window.confirm'), 'MeetingRecorderModal must not use window.confirm');
  assert.ok(recorderSrc.includes('ConfirmDialog'), 'MeetingRecorderModal should use ConfirmDialog');
  assert.ok(recorderSrc.includes('stopRecorderCleanly'), 'MeetingRecorderModal must stop mic on close');
  assert.ok(recorderSrc.includes('beforeunload'), 'MeetingRecorderModal must warn before unload while recording');

  const quickCheckSrc = readSrc('src/components/MeetingQuickCheckCard.tsx');
  assert.ok(quickCheckSrc.includes('.pause()'), 'MeetingQuickCheckCard must pause audio on cleanup');

  const transcriptSrc = readSrc('src/components/MeetingTranscriptModal.tsx');
  assert.ok(transcriptSrc.includes('.pause()'), 'MeetingTranscriptModal must pause audio on cleanup');

  const serverSrc = readSrc('server.ts');
  assert.ok(serverSrc.includes("app.get('*'"), 'server.ts must serve index.html for deep review links');

  const vercelSrc = readSrc('vercel.json');
  assert.ok(vercelSrc.includes('/index.html'), 'vercel.json must rewrite non-API paths to index.html');

  const appSrc = readSrc('src/App.tsx');
  assert.ok(appSrc.includes('reviewDraftStore'), 'App.tsx must persist per-review drafts');
  assert.ok(appSrc.includes('ConfirmDialog'), 'App.tsx must confirm destructive actions with ConfirmDialog');
  assert.ok(appSrc.includes('syncReviewUrl'), 'App.tsx must keep review URLs in sync');

  const intakeSrc = readSrc('src/components/IntakeView.tsx');
  assert.ok(intakeSrc.includes('reviewTaskRegistry'), 'IntakeView must coordinate uploads/transcription per reviewId');
  assert.ok(intakeSrc.includes('Get results'), 'IntakeView should use unified "Get results" CTA');
  assert.ok(!intakeSrc.includes('Review request'), 'IntakeView should not keep inconsistent "Review request" button label');
});

console.log(`SUMMARY passed=${passed} failed=${failed}`);
if (failed > 0) process.exit(1);
