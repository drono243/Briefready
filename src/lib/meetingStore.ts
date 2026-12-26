import type { MeetingWorkspaceState } from '../types/meeting.ts';

const DB_NAME = 'briefready_meeting_db';
const DB_VERSION = 1;
const STORE_NAME = 'meeting';
const CURRENT_KEY = 'current';

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openMeetingDb(): Promise<IDBDatabase> {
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
    request.onerror = () => reject(request.error ?? new Error('Could not open meeting database'));
  });
}

export function deserializeMeetingState(raw: unknown): MeetingWorkspaceState | null {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    const candidate = parsed as Partial<MeetingWorkspaceState>;
    if (candidate.version !== 1 || !candidate.file || !Array.isArray(candidate.segments)) {
      return null;
    }
    return {
      version: 1,
      file: candidate.file,
      segments: candidate.segments,
      modelUsed: typeof candidate.modelUsed === 'string' ? candidate.modelUsed : null,
      consentConfirmed: Boolean(candidate.consentConfirmed),
      updatedAt: typeof candidate.updatedAt === 'number' ? candidate.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export async function loadMeetingState(): Promise<MeetingWorkspaceState | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openMeetingDb();
    try {
      const value = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(CURRENT_KEY);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error ?? new Error('Read failed'));
      });
      return deserializeMeetingState(value);
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function saveMeetingState(state: MeetingWorkspaceState): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    const db = await openMeetingDb();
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

export async function clearMeetingState(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openMeetingDb();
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
