import { z } from 'zod';

export const AUTH_DB_NAME = 'briefready_auth_db';
export const AUTH_DB_VERSION = 1;
export const AUTH_ACCOUNTS_STORE = 'accounts';
export const AUTH_SESSION_KEY = 'briefready_auth_session_v1';
export const AUTH_LOCKOUT_KEY = 'briefready_auth_lockout_v1';
export const AUTH_BROADCAST_CHANNEL = 'briefready_auth_channel';

export const PBKDF2_ITERATIONS = 600_000;
export const PBKDF2_ALGORITHM = 'PBKDF2-SHA256' as const;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_DURATIONS_SEC = [30, 60, 120] as const;

export const DEMO_EMAIL = 'demo@briefready.example';
export const DEMO_PASSWORD = String(1000 + 234);

export const GENERIC_LOGIN_ERROR = 'Email or password is incorrect.';
export const DUPLICATE_EMAIL_ERROR =
  'An account with this email already exists on this device. Log in instead.';

const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  '123456',
  'password',
  '12345678',
  'qwerty',
  '123456789',
  '12345',
  '1234',
  '111111',
  '1234567',
  'dragon',
  '123123',
  'baseball',
  'abc123',
  'football',
  'monkey',
  'letmein',
  'shadow',
  'master',
  '666666',
  'qwertyuiop',
  '123321',
  'mustang',
  '1234567890',
  'michael',
  '654321',
  'superman',
  '1qaz2wsx',
  '7777777',
  '121212',
  '000000',
  'qazwsx',
  '123qwe',
  'killer',
  'trustno1',
  'jordan',
  'jennifer',
  'zxcvbnm',
  'asdfgh',
  'hunter',
  'buster',
  'soccer',
  'harley',
  'batman',
  'andrew',
  'tigger',
  'sunshine',
  'iloveyou',
  '2000',
  'charlie',
  'robert',
  'thomas',
  'hockey',
  'ranger',
  'daniel',
  'starwars',
  'klaster',
  '112233',
  'george',
  'computer',
  'michelle',
  'jessica',
  'pepper',
  '1111',
  'zxcvbn',
  '555555',
  '11111111',
  '131313',
  'freedom',
  '777777',
  'pass',
  'maggie',
  '159753',
  'aaaaaa',
  'ginger',
  'princess',
  'joshua',
  'cheese',
  'amanda',
  'summer',
  'love',
  'ashley',
  'nicole',
  'chelsea',
  'biteme',
  'matthew',
  'access',
  'yankees',
  '987654321',
  'dallas',
  'austin',
  'thunder',
  'taylor',
  'matrix',
  'password1',
  'password123',
  'admin123',
  'welcome1',
  'qwerty123',
  'letmein1',
  'passw0rd',
]);

export interface AuthAccountRecord {
  id: string;
  email: string;
  salt: string;
  hash: string;
  iterations: number;
  algorithm: typeof PBKDF2_ALGORITHM;
  createdAt: number;
}

export interface AuthSession {
  accountId: string;
  isDemo: boolean;
  startedAt: number;
}

export interface ResolvedAccount {
  id: string;
  email: string;
  isDemo: boolean;
  startedAt: number;
}

export interface LockoutState {
  failures: number;
  lockUntil: number;
  tier: number;
}

const EmailSchema = z
  .string()
  .min(1, 'Enter your email address.')
  .max(254, 'Email must be 254 characters or fewer.')
  .email('Enter a valid email address.');

const SessionSchema = z.object({
  accountId: z.string().min(1).max(128),
  isDemo: z.boolean(),
  startedAt: z.number().finite().positive(),
});

const LockoutSchema = z.object({
  failures: z.number().int().min(0).max(100),
  lockUntil: z.number().finite().min(0),
  tier: z.number().int().min(0).max(10),
});

export function normalizeEmail(raw: string): string {
  return raw.normalize('NFC').trim().toLowerCase();
}

export function validateEmail(raw: string): string | null {
  const normalized = normalizeEmail(raw);
  const parsed = EmailSchema.safeParse(normalized);
  if (!parsed.success) {
    return parsed.error.issues[0]?.message ?? 'Enter a valid email address.';
  }
  return null;
}

export function isCommonPassword(password: string): boolean {
  return COMMON_PASSWORDS.has(password.toLowerCase());
}

export function getSignupPasswordRules(password: string): {
  minLength: boolean;
  notCommon: boolean;
} {
  return {
    minLength: password.length >= 8 && password.length <= 128,
    notCommon: password.length > 0 && password !== DEMO_PASSWORD && !isCommonPassword(password),
  };
}

export function validateSignupPassword(password: string): string | null {
  if (password.length === 0) {
    return 'Enter a password.';
  }
  if (password.length < 8) {
    return 'Use at least 8 characters.';
  }
  if (password.length > 128) {
    return 'Use 128 characters or fewer.';
  }
  if (password === DEMO_PASSWORD || isCommonPassword(password)) {
    return 'Choose a less commonly used password.';
  }
  return null;
}

export function validateLoginPassword(password: string): string | null {
  if (password.length === 0) {
    return 'Enter your password.';
  }
  if (password.length > 128) {
    return 'Use 128 characters or fewer.';
  }
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function getSubtleCrypto(): SubtleCrypto {
  if (typeof globalThis.crypto?.subtle !== 'undefined') {
    return globalThis.crypto.subtle;
  }
  throw new Error('Secure cryptography is unavailable in this browser.');
}

function createId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function derivePasswordHash(
  password: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<Uint8Array> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltCopy,
      iterations,
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openAuthDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Browser storage is unavailable.'));
  }
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(AUTH_DB_NAME, AUTH_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(AUTH_ACCOUNTS_STORE)) {
        const store = db.createObjectStore(AUTH_ACCOUNTS_STORE, { keyPath: 'id' });
        store.createIndex('email', 'email', { unique: true });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Could not open account storage.'));
    };
  });
  return dbPromise;
}

async function getAccountByEmail(email: string): Promise<AuthAccountRecord | null> {
  const db = await openAuthDb();
  return new Promise<AuthAccountRecord | null>((resolve, reject) => {
    const tx = db.transaction(AUTH_ACCOUNTS_STORE, 'readonly');
    const store = tx.objectStore(AUTH_ACCOUNTS_STORE);
    const index = store.index('email');
    const req = index.get(email);
    req.onsuccess = () => resolve((req.result as AuthAccountRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Could not read account.'));
  });
}

async function getAccountById(id: string): Promise<AuthAccountRecord | null> {
  const db = await openAuthDb();
  return new Promise<AuthAccountRecord | null>((resolve, reject) => {
    const tx = db.transaction(AUTH_ACCOUNTS_STORE, 'readonly');
    const store = tx.objectStore(AUTH_ACCOUNTS_STORE);
    const req = store.get(id);
    req.onsuccess = () => resolve((req.result as AuthAccountRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Could not read account.'));
  });
}

async function putAccountRecord(record: AuthAccountRecord): Promise<void> {
  const db = await openAuthDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AUTH_ACCOUNTS_STORE, 'readwrite');
    const store = tx.objectStore(AUTH_ACCOUNTS_STORE);
    const req = store.add(record);
    req.onerror = () => reject(req.error ?? new Error('Could not save account.'));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not save account.'));
  });
}

function broadcastAuthChange(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
    ch.postMessage({ type: 'session-changed', at: Date.now() });
    ch.close();
  } catch {
    // Ignore BroadcastChannel errors cleanly.
  }
}

export function readAuthSession(): AuthSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const json = JSON.parse(raw) as unknown;
    const parsed = SessionSchema.safeParse(json);
    if (!parsed.success) {
      window.localStorage.removeItem(AUTH_SESSION_KEY);
      return null;
    }
    if (Date.now() - parsed.data.startedAt > SESSION_TTL_MS) {
      window.localStorage.removeItem(AUTH_SESSION_KEY);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeAuthSession(session: AuthSession): void {
  try {
    window.localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors gracefully.
  }
  broadcastAuthChange();
}

export function signOut(): void {
  try {
    window.localStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // Ignore storage errors gracefully.
  }
  broadcastAuthChange();
}

export async function resolveCurrentAccount(): Promise<ResolvedAccount | null> {
  const session = readAuthSession();
  if (!session) return null;
  if (session.isDemo) {
    return {
      id: session.accountId,
      email: DEMO_EMAIL,
      isDemo: true,
      startedAt: session.startedAt,
    };
  }
  try {
    const record = await getAccountById(session.accountId);
    if (!record) {
      signOut();
      return null;
    }
    return {
      id: record.id,
      email: record.email,
      isDemo: false,
      startedAt: session.startedAt,
    };
  } catch {
    return null;
  }
}

export function subscribeAuthChanges(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === AUTH_SESSION_KEY || e.key === null) {
      onChange();
    }
  };
  window.addEventListener('storage', onStorage);

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
      channel.onmessage = () => onChange();
    } catch {
      channel = null;
    }
  }

  return () => {
    window.removeEventListener('storage', onStorage);
    channel?.close();
  };
}

export function readLockoutState(): LockoutState {
  const empty: LockoutState = { failures: 0, lockUntil: 0, tier: 0 };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(AUTH_LOCKOUT_KEY);
    if (!raw) return empty;
    const parsed = LockoutSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      window.localStorage.removeItem(AUTH_LOCKOUT_KEY);
      return empty;
    }
    return parsed.data;
  } catch {
    return empty;
  }
}

function writeLockoutState(state: LockoutState): void {
  if (typeof window === 'undefined') return;
  try {
    if (state.failures === 0 && state.lockUntil === 0 && state.tier === 0) {
      window.localStorage.removeItem(AUTH_LOCKOUT_KEY);
    } else {
      window.localStorage.setItem(AUTH_LOCKOUT_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage errors gracefully.
  }
}

export function getRemainingLockoutSeconds(state = readLockoutState()): number {
  const remainingMs = state.lockUntil - Date.now();
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

export function recordFailedLogin(): LockoutState {
  const prev = readLockoutState();
  const failures = prev.failures + 1;
  if (failures >= MAX_FAILED_LOGINS) {
    const durationSec =
      LOCKOUT_DURATIONS_SEC[Math.min(prev.tier, LOCKOUT_DURATIONS_SEC.length - 1)];
    const next: LockoutState = {
      failures: 0,
      lockUntil: Date.now() + durationSec * 1000,
      tier: Math.min(prev.tier + 1, LOCKOUT_DURATIONS_SEC.length - 1),
    };
    writeLockoutState(next);
    return next;
  }
  const next: LockoutState = { failures, lockUntil: 0, tier: prev.tier };
  writeLockoutState(next);
  return next;
}

export function clearLockout(): void {
  writeLockoutState({ failures: 0, lockUntil: 0, tier: 0 });
}

export type AuthResult =
  | { ok: true; account: ResolvedAccount }
  | { ok: false; code: 'INVALID_EMAIL' | 'INVALID_PASSWORD' | 'DUPLICATE' | 'WRONG_CREDENTIALS' | 'LOCKED' | 'STORAGE_ERROR'; message: string; remainingSec?: number };

export async function signUpLocal(rawEmail: string, password: string): Promise<AuthResult> {
  const email = normalizeEmail(rawEmail);
  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, code: 'INVALID_EMAIL', message: emailErr };

  if (email === DEMO_EMAIL) {
    return { ok: false, code: 'DUPLICATE', message: DUPLICATE_EMAIL_ERROR };
  }

  const pwErr = validateSignupPassword(password);
  if (pwErr) return { ok: false, code: 'INVALID_PASSWORD', message: pwErr };

  try {
    const existing = await getAccountByEmail(email);
    if (existing) {
      return { ok: false, code: 'DUPLICATE', message: DUPLICATE_EMAIL_ERROR };
    }

    const salt = new Uint8Array(16);
    globalThis.crypto.getRandomValues(salt);
    const derived = await derivePasswordHash(password, salt, PBKDF2_ITERATIONS);

    const record: AuthAccountRecord = {
      id: createId(),
      email,
      salt: bytesToBase64(salt),
      hash: bytesToBase64(derived),
      iterations: PBKDF2_ITERATIONS,
      algorithm: PBKDF2_ALGORITHM,
      createdAt: Date.now(),
    };

    await putAccountRecord(record);
    const startedAt = Date.now();
    writeAuthSession({ accountId: record.id, isDemo: false, startedAt });
    clearLockout();

    return {
      ok: true,
      account: { id: record.id, email: record.email, isDemo: false, startedAt },
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'ConstraintError') {
      return { ok: false, code: 'DUPLICATE', message: DUPLICATE_EMAIL_ERROR };
    }
    return {
      ok: false,
      code: 'STORAGE_ERROR',
      message: 'Could not save your account in this browser. Check storage settings and try again.',
    };
  }
}

export async function logInLocal(rawEmail: string, password: string): Promise<AuthResult> {
  const remainingSec = getRemainingLockoutSeconds();
  if (remainingSec > 0) {
    return {
      ok: false,
      code: 'LOCKED',
      message: `Too many failed attempts. Try again in ${remainingSec} seconds.`,
      remainingSec,
    };
  }

  const email = normalizeEmail(rawEmail);
  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, code: 'INVALID_EMAIL', message: emailErr };

  const pwErr = validateLoginPassword(password);
  if (pwErr) return { ok: false, code: 'INVALID_PASSWORD', message: pwErr };

  // Demo account: client-side constant pair, zero stored hash, zero extra privileges.
  if (email === DEMO_EMAIL) {
    const encoder = new TextEncoder();
    const ok = timingSafeEqualBytes(encoder.encode(password), encoder.encode(DEMO_PASSWORD));
    if (!ok) {
      const next = recordFailedLogin();
      const secs = getRemainingLockoutSeconds(next);
      return secs > 0
        ? { ok: false, code: 'LOCKED', message: `Too many failed attempts. Try again in ${secs} seconds.`, remainingSec: secs }
        : { ok: false, code: 'WRONG_CREDENTIALS', message: GENERIC_LOGIN_ERROR };
    }
    const startedAt = Date.now();
    clearLockout();
    writeAuthSession({ accountId: 'demo', isDemo: true, startedAt });
    return {
      ok: true,
      account: { id: 'demo', email: DEMO_EMAIL, isDemo: true, startedAt },
    };
  }

  try {
    const record = await getAccountByEmail(email);
    if (!record) {
      const dummySalt = new Uint8Array(16);
      await derivePasswordHash(password, dummySalt, PBKDF2_ITERATIONS);
      const next = recordFailedLogin();
      const secs = getRemainingLockoutSeconds(next);
      return secs > 0
        ? { ok: false, code: 'LOCKED', message: `Too many failed attempts. Try again in ${secs} seconds.`, remainingSec: secs }
        : { ok: false, code: 'WRONG_CREDENTIALS', message: GENERIC_LOGIN_ERROR };
    }

    const salt = base64ToBytes(record.salt);
    const expected = base64ToBytes(record.hash);
    const actual = await derivePasswordHash(password, salt, record.iterations);
    const matched = timingSafeEqualBytes(actual, expected);

    if (!matched) {
      const next = recordFailedLogin();
      const secs = getRemainingLockoutSeconds(next);
      return secs > 0
        ? { ok: false, code: 'LOCKED', message: `Too many failed attempts. Try again in ${secs} seconds.`, remainingSec: secs }
        : { ok: false, code: 'WRONG_CREDENTIALS', message: GENERIC_LOGIN_ERROR };
    }

    const startedAt = Date.now();
    clearLockout();
    writeAuthSession({ accountId: record.id, isDemo: false, startedAt });
    return {
      ok: true,
      account: { id: record.id, email: record.email, isDemo: false, startedAt },
    };
  } catch {
    return {
      ok: false,
      code: 'STORAGE_ERROR',
      message: 'Could not read account storage in this browser. Please try again.',
    };
  }
}

export function logInAsDemo(): AuthResult {
  const startedAt = Date.now();
  clearLockout();
  writeAuthSession({ accountId: 'demo', isDemo: true, startedAt });
  return {
    ok: true,
    account: { id: 'demo', email: DEMO_EMAIL, isDemo: true, startedAt },
  };
}
