import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

// Minimal in-memory window/localStorage mock for Node unit tests.
const store = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => {
    store.set(key, String(value));
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
};

(globalThis as unknown as { window: { localStorage: typeof mockLocalStorage } }).window = {
  localStorage: mockLocalStorage,
};

import {
  AUTH_LOCKOUT_KEY,
  AUTH_SESSION_KEY,
  DEMO_EMAIL,
  DEMO_PASSWORD,
  DUPLICATE_EMAIL_ERROR,
  GENERIC_LOGIN_ERROR,
  PBKDF2_ITERATIONS,
  SESSION_TTL_MS,
  clearLockout,
  derivePasswordHash,
  getRemainingLockoutSeconds,
  getSignupPasswordRules,
  isCommonPassword,
  logInAsDemo,
  logInLocal,
  normalizeEmail,
  readAuthSession,
  readLockoutState,
  recordFailedLogin,
  signOut,
  signUpLocal,
  timingSafeEqualBytes,
  validateEmail,
  validateLoginPassword,
  validateSignupPassword,
} from '../src/lib/auth.ts';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${name}`);
    console.error(err);
  }
}

await test('COMMON_PASSWORDS has 100 unique entries', () => {
  const src = readFileSync('src/lib/auth.ts', 'utf8');
  const match = src.match(/COMMON_PASSWORDS:[\s\S]*?new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(match, 'COMMON_PASSWORDS block not found');
  const entries = [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.equal(entries.length, 100, `Expected 100 entries, found ${entries.length}`);
  assert.equal(new Set(entries).size, 100, 'Duplicate entries found in COMMON_PASSWORDS');
});

await test('Email normalization handles NFC, trim, lowercase, and max length', () => {
  assert.equal(normalizeEmail('  Alice@Example.COM \t'), 'alice@example.com');
  assert.equal(normalizeEmail('e\u0301@example.com'), '\u00e9@example.com');
  assert.equal(validateEmail('valid@example.com'), null);
  assert.notEqual(validateEmail(''), null);
  assert.notEqual(validateEmail('not-an-email'), null);
  const longLocal = `${'a'.repeat(250)}@b.co`;
  assert.notEqual(validateEmail(longLocal), null);
});

await test('Signup password validation enforces length, untrimmed handling, and blocklist', () => {
  assert.equal(validateSignupPassword('short7!'), 'Use at least 8 characters.');
  assert.equal(validateSignupPassword('        '), null); // 8 spaces are valid length and not trimmed
  assert.equal(validateSignupPassword('a'.repeat(129)), 'Use 128 characters or fewer.');
  assert.notEqual(validateSignupPassword('password123'), null);
  assert.notEqual(validateSignupPassword('Password123'), null);
  assert.notEqual(validateSignupPassword(DEMO_PASSWORD), null);
  assert.equal(isCommonPassword('qwerty123'), true);
  assert.equal(isCommonPassword('MyUnique!Pass9'), false);
  assert.equal(validateSignupPassword('MyUnique!Pass9'), null);

  const rulesOk = getSignupPasswordRules('MyUnique!Pass9');
  assert.deepEqual(rulesOk, { minLength: true, notCommon: true });
  const rulesCommon = getSignupPasswordRules('password123');
  assert.deepEqual(rulesCommon, { minLength: true, notCommon: false });
});

await test('Login password validation rejects empty and >128 chars only', () => {
  assert.notEqual(validateLoginPassword(''), null);
  assert.notEqual(validateLoginPassword('x'.repeat(129)), null);
  assert.equal(validateLoginPassword('1234'), null);
});

await test('Demo account rejected on sign-up and accepted on demo login', async () => {
  mockLocalStorage.clear();
  const signUpRes = await signUpLocal(DEMO_EMAIL, 'MyUnique!Pass9');
  assert.equal(signUpRes.ok, false);
  if (!signUpRes.ok) {
    assert.equal(signUpRes.code, 'DUPLICATE');
    assert.equal(signUpRes.message, DUPLICATE_EMAIL_ERROR);
  }

  const wrongRes = await logInLocal(DEMO_EMAIL, 'wrong');
  assert.equal(wrongRes.ok, false);
  if (!wrongRes.ok) {
    assert.equal(wrongRes.message, GENERIC_LOGIN_ERROR);
  }

  const demoRes = logInAsDemo();
  assert.equal(demoRes.ok, true);
  if (demoRes.ok) {
    assert.equal(demoRes.account.email, DEMO_EMAIL);
    assert.equal(demoRes.account.isDemo, true);
  }
  const session = readAuthSession();
  assert.ok(session);
  assert.equal(session.isDemo, true);
  signOut();
  assert.equal(readAuthSession(), null);
});

await test('PBKDF2-SHA256 600k derivation, match, mismatch, and timing measurement', async () => {
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const t0 = performance.now();
  const hashA = await derivePasswordHash('CorrectHorseBattery9!', salt, PBKDF2_ITERATIONS);
  const elapsedMs = performance.now() - t0;
  const hashB = await derivePasswordHash('CorrectHorseBattery9!', salt, PBKDF2_ITERATIONS);
  const hashWrong = await derivePasswordHash('CorrectHorseBattery8!', salt, PBKDF2_ITERATIONS);

  assert.equal(hashA.length, 32);
  assert.equal(timingSafeEqualBytes(hashA, hashB), true);
  assert.equal(timingSafeEqualBytes(hashA, hashWrong), false);
  assert.equal(timingSafeEqualBytes(hashA, new Uint8Array(16)), false);
  console.log(`INFO PBKDF2-SHA256 (${PBKDF2_ITERATIONS} iters): ${elapsedMs.toFixed(1)} ms in Node ${process.version}`);
});

await test('Session validation discards malformed and expired records silently', () => {
  mockLocalStorage.clear();
  mockLocalStorage.setItem(AUTH_SESSION_KEY, '{not-json');
  assert.equal(readAuthSession(), null);

  mockLocalStorage.setItem(AUTH_SESSION_KEY, JSON.stringify({ accountId: 123, isDemo: 'yes' }));
  assert.equal(readAuthSession(), null);
  assert.equal(mockLocalStorage.getItem(AUTH_SESSION_KEY), null);

  mockLocalStorage.setItem(
    AUTH_SESSION_KEY,
    JSON.stringify({ accountId: 'demo', isDemo: true, startedAt: Date.now() - SESSION_TTL_MS - 1000 })
  );
  assert.equal(readAuthSession(), null);
  assert.equal(mockLocalStorage.getItem(AUTH_SESSION_KEY), null);
});

await test('Failed login lockout progresses 5 -> 30s -> 60s -> 120s and clears', () => {
  mockLocalStorage.clear();
  for (let i = 0; i < 4; i++) {
    const s = recordFailedLogin();
    assert.equal(s.failures, i + 1);
    assert.equal(getRemainingLockoutSeconds(s), 0);
  }
  const lock1 = recordFailedLogin();
  const rem1 = getRemainingLockoutSeconds(lock1);
  assert.ok(rem1 > 20 && rem1 <= 30, `Expected ~30s lockout, got ${rem1}s`);

  // Simulate timer expired for next tier
  mockLocalStorage.setItem(
    AUTH_LOCKOUT_KEY,
    JSON.stringify({ failures: 4, lockUntil: 0, tier: 1 })
  );
  const lock2 = recordFailedLogin();
  const rem2 = getRemainingLockoutSeconds(lock2);
  assert.ok(rem2 > 50 && rem2 <= 60, `Expected ~60s lockout, got ${rem2}s`);

  mockLocalStorage.setItem(
    AUTH_LOCKOUT_KEY,
    JSON.stringify({ failures: 4, lockUntil: 0, tier: 2 })
  );
  const lock3 = recordFailedLogin();
  const rem3 = getRemainingLockoutSeconds(lock3);
  assert.ok(rem3 > 110 && rem3 <= 120, `Expected ~120s lockout, got ${rem3}s`);

  clearLockout();
  assert.deepEqual(readLockoutState(), { failures: 0, lockUntil: 0, tier: 0 });
});

console.log(`SUMMARY passed=${passed} failed=${failed}`);
if (failed > 0) {
  process.exit(1);
}
