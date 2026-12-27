import type { OcrPage, OcrStoredFile } from '../types/ocr.ts';
import type { MeetingSegment, MeetingStoredAudio } from '../types/meeting.ts';
import type { ReviewTaskKind } from './reviewTaskRegistry.ts';

export type ReviewFlowStep = 'source' | 'loading' | 'check' | 'results';
export type ReviewSourceKind = 'none' | 'text' | 'document' | 'meeting';

export interface ReviewOcrDraft {
  file: OcrStoredFile;
  pages: OcrPage[];
  modelUsed: string | null;
  editAllMode?: boolean;
}

export interface ReviewMeetingDraft {
  file: MeetingStoredAudio;
  segments: MeetingSegment[];
  modelUsed: string | null;
  editAllMode?: boolean;
  consentConfirmed?: boolean;
}

export interface ReviewPendingOp {
  kind: ReviewTaskKind;
  startedAt: number;
  statusText: string;
}

export interface ReviewDraftRecord {
  version: 1;
  reviewId: string;
  projectId: string | null;
  /** Once analysed, points to the immutable/versioned ProjectReviewRecord ID in projectStore. */
  completedReviewId: string | null;
  step: ReviewFlowStep;
  sourceKind: ReviewSourceKind;
  text: string;
  ocr: ReviewOcrDraft | null;
  meeting: ReviewMeetingDraft | null;
  pendingOp: ReviewPendingOp | null;
  lastError: { message: string; canRetry: boolean } | null;
  createdAt: number;
  updatedAt: number;
}

const DB_NAME = 'briefready_review_drafts_db';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';

let idCounter = 0;

export function generateReviewDraftId(): string {
  idCounter += 1;
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `rev_${Date.now().toString(36)}_${rand}_${idCounter}`;
}

export function createEmptyReviewDraft(
  reviewId?: string,
  projectId: string | null = null
): ReviewDraftRecord {
  const now = Date.now();
  return {
    version: 1,
    reviewId: reviewId ?? generateReviewDraftId(),
    projectId,
    completedReviewId: null,
    step: 'source',
    sourceKind: 'none',
    text: '',
    ocr: null,
    meeting: null,
    pendingOp: null,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function deserializeReviewDraft(raw: unknown): ReviewDraftRecord | null {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    const c = parsed as Partial<ReviewDraftRecord>;
    if (c.version !== 1 || typeof c.reviewId !== 'string' || !c.reviewId.trim()) {
      return null;
    }
    const validSteps = new Set<ReviewFlowStep>(['source', 'loading', 'check', 'results']);
    const validKinds = new Set<ReviewSourceKind>(['none', 'text', 'document', 'meeting']);
    const step: ReviewFlowStep = c.step && validSteps.has(c.step) ? c.step : 'source';
    const sourceKind: ReviewSourceKind =
      c.sourceKind && validKinds.has(c.sourceKind) ? c.sourceKind : 'none';
    return {
      version: 1,
      reviewId: c.reviewId,
      projectId: typeof c.projectId === 'string' ? c.projectId : null,
      completedReviewId: typeof c.completedReviewId === 'string' ? c.completedReviewId : null,
      step,
      sourceKind,
      text: typeof c.text === 'string' ? c.text : '',
      ocr: c.ocr && typeof c.ocr === 'object' ? c.ocr : null,
      meeting: c.meeting && typeof c.meeting === 'object' ? c.meeting : null,
      pendingOp:
        c.pendingOp && typeof c.pendingOp === 'object' && typeof c.pendingOp.kind === 'string'
          ? {
              kind: c.pendingOp.kind,
              startedAt:
                typeof c.pendingOp.startedAt === 'number' ? c.pendingOp.startedAt : Date.now(),
              statusText:
                typeof c.pendingOp.statusText === 'string' ? c.pendingOp.statusText : 'Working...',
            }
          : null,
      lastError:
        c.lastError &&
        typeof c.lastError === 'object' &&
        typeof c.lastError.message === 'string'
          ? {
              message: c.lastError.message,
              canRetry: Boolean(c.lastError.canRetry),
            }
          : null,
      createdAt: typeof c.createdAt === 'number' ? c.createdAt : Date.now(),
      updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function recoverInterruptedDraft(
  draft: ReviewDraftRecord,
  isStillRunning: boolean
): ReviewDraftRecord {
  if (draft.step !== 'loading' && !draft.pendingOp) {
    return draft;
  }
  if (isStillRunning) {
    return draft;
  }
  const hasQuickCheck = Boolean(draft.ocr || draft.meeting);
  const nextStep: ReviewFlowStep = hasQuickCheck ? 'check' : 'source';
  return {
    ...draft,
    step: nextStep,
    pendingOp: null,
    lastError: {
      message: 'Your previous request was interrupted by a refresh or disconnect. Retry to continue.',
      canRetry: true,
    },
    updatedAt: Date.now(),
  };
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'reviewId' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
        store.createIndex('completedReviewId', 'completedReviewId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open review drafts DB'));
  });
}

export async function loadReviewDraft(reviewId: string): Promise<ReviewDraftRecord | null> {
  if (!reviewId || !isIndexedDbAvailable()) return null;
  try {
    const db = await openDraftDb();
    try {
      const raw = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(reviewId);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error ?? new Error('Read failed'));
      });
      return deserializeReviewDraft(raw);
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function findDraftByCompletedReviewId(
  completedReviewId: string
): Promise<ReviewDraftRecord | null> {
  if (!completedReviewId || !isIndexedDbAvailable()) return null;
  try {
    const db = await openDraftDb();
    try {
      const raw = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const index = tx.objectStore(STORE_NAME).index('completedReviewId');
        const req = index.get(completedReviewId);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error ?? new Error('Read failed'));
      });
      return deserializeReviewDraft(raw);
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function saveReviewDraft(draft: ReviewDraftRecord): Promise<boolean> {
  if (!draft.reviewId || !isIndexedDbAvailable()) return false;
  try {
    const db = await openDraftDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).put({
          ...draft,
          version: 1,
          updatedAt: Date.now(),
        });
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error('Write failed'));
      });
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

export async function patchReviewDraft(
  reviewId: string,
  updater: (prev: ReviewDraftRecord) => ReviewDraftRecord
): Promise<ReviewDraftRecord | null> {
  if (!reviewId || !isIndexedDbAvailable()) return null;
  const existing = (await loadReviewDraft(reviewId)) ?? createEmptyReviewDraft(reviewId);
  const next = { ...updater(existing), reviewId, version: 1 as const, updatedAt: Date.now() };
  const ok = await saveReviewDraft(next);
  return ok ? next : null;
}

export async function deleteReviewDraft(reviewId: string): Promise<void> {
  if (!reviewId || !isIndexedDbAvailable()) return;
  try {
    const db = await openDraftDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).delete(reviewId);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error('Delete failed'));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore cleanup errors cleanly.
  }
}
