import type { OcrWorkspaceState } from '../types/ocr.ts';

const DB_NAME = 'briefready_ocr_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const CURRENT_KEY = 'current';

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openOcrDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open OCR database'));
  });
}

export function serializeOcrState(state: OcrWorkspaceState): string {
  return JSON.stringify(state);
}

export function deserializeOcrState(raw: unknown): OcrWorkspaceState | null {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    const candidate = parsed as Partial<OcrWorkspaceState>;
    if (candidate.version !== 1) return null;
    const validSteps = new Set(['upload', 'extract', 'review', 'confirm', 'analyse']);
    if (!candidate.step || !validSteps.has(candidate.step)) return null;
    return {
      version: 1,
      step: candidate.step,
      file: candidate.file ?? null,
      pages: Array.isArray(candidate.pages) ? candidate.pages : [],
      modelUsed: typeof candidate.modelUsed === 'string' ? candidate.modelUsed : null,
      confirmedText: typeof candidate.confirmedText === 'string' ? candidate.confirmedText : null,
      confirmedPagesSnapshot: Array.isArray(candidate.confirmedPagesSnapshot)
        ? candidate.confirmedPagesSnapshot
        : null,
      review: candidate.review ?? null,
      resultsOutdated: Boolean(candidate.resultsOutdated),
      updatedAt: typeof candidate.updatedAt === 'number' ? candidate.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export async function loadOcrState(): Promise<OcrWorkspaceState | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openOcrDb();
    try {
      const value = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(CURRENT_KEY);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error ?? new Error('Read failed'));
      });
      return deserializeOcrState(value);
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function saveOcrState(state: OcrWorkspaceState): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    const db = await openOcrDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(state, CURRENT_KEY);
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

export async function clearOcrState(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openOcrDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(CURRENT_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error('Delete failed'));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore storage cleanup errors cleanly.
  }
}
