import crypto from 'crypto';

const MINUTE_WINDOW_MS = 60_000;
const HOUR_WINDOW_MS = 60 * 60_000;
const MINUTE_MAX = 12;
const HOUR_MAX = 60;
const HEALTH_MINUTE_MAX = 10;
const MAX_CONCURRENT_PER_IP = 2;

const minuteStore = new Map<string, number[]>();
const hourStore = new Map<string, number[]>();
const healthStore = new Map<string, number[]>();
const inFlightStore = new Map<string, number>();

let dailyBucket = getUtcDayKey(Date.now());
let dailyCount = 0;

function getUtcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function secondsUntilUtcMidnight(nowMs: number): number {
  const now = new Date(nowMs);
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(1, Math.ceil((nextMidnight - nowMs) / 1000));
}

export function getDailyReviewCap(): number {
  const raw = process.env.DAILY_REVIEW_CAP?.trim();
  if (!raw) return 1500;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 1500;
  return parsed;
}

export function hashClientIp(ip: string): string {
  return crypto
    .createHash('sha256')
    .update(ip || 'unknown')
    .digest('hex')
    .slice(0, 12);
}

function pruneMap(map: Map<string, number[]>, cutoff: number): void {
  for (const [key, timestamps] of map.entries()) {
    const active = timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      map.delete(key);
    } else {
      map.set(key, active);
    }
  }
}

// Periodically clear stale buckets so memory stays bounded.
setInterval(() => {
  const now = Date.now();
  pruneMap(minuteStore, now - MINUTE_WINDOW_MS);
  pruneMap(hourStore, now - HOUR_WINDOW_MS);
  pruneMap(healthStore, now - MINUTE_WINDOW_MS);
  const currentDay = getUtcDayKey(now);
  if (currentDay !== dailyBucket) {
    dailyBucket = currentDay;
    dailyCount = 0;
  }
}, 60_000).unref();

export type RateLimitDecision =
  | { allowed: true; retryAfterSeconds: 0; code: null }
  | {
      allowed: false;
      retryAfterSeconds: number;
      code: 'RATE_LIMITED' | 'DAILY_LIMIT' | 'CONCURRENT_LIMIT';
    };

function checkSlidingWindow(
  store: Map<string, number[]>,
  key: string,
  windowMs: number,
  max: number,
  now: number
): { allowed: boolean; retryAfterSeconds: number; updated: number[] } {
  const cutoff = now - windowMs;
  const existing = store.get(key) ?? [];
  const active = existing.filter((ts) => ts > cutoff);
  if (active.length >= max) {
    const oldest = active[0];
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
      updated: active,
    };
  }
  active.push(now);
  return { allowed: true, retryAfterSeconds: 0, updated: active };
}

export function checkHealthRateLimit(ip: string): RateLimitDecision {
  const now = Date.now();
  const key = ip || 'unknown';
  const min = checkSlidingWindow(healthStore, key, MINUTE_WINDOW_MS, HEALTH_MINUTE_MAX, now);
  healthStore.set(key, min.updated);
  if (!min.allowed) {
    return { allowed: false, retryAfterSeconds: min.retryAfterSeconds, code: 'RATE_LIMITED' };
  }
  return { allowed: true, retryAfterSeconds: 0, code: null };
}

/**
 * Checks per-IP minute (12), per-IP hour (60), global daily cap (DAILY_REVIEW_CAP),
 * and per-IP concurrency (max 2 in flight). Records usage atomically when allowed.
 * Note: in-memory state is per server instance.
 */
export function acquireReviewLimit(ip: string): {
  decision: RateLimitDecision;
  release: () => void;
} {
  const noop = () => {};
  const now = Date.now();
  const key = ip || 'unknown';

  const currentDay = getUtcDayKey(now);
  if (currentDay !== dailyBucket) {
    dailyBucket = currentDay;
    dailyCount = 0;
  }

  // 1. Check global daily cap.
  if (dailyCount >= getDailyReviewCap()) {
    return {
      decision: {
        allowed: false,
        retryAfterSeconds: secondsUntilUtcMidnight(now),
        code: 'DAILY_LIMIT',
      },
      release: noop,
    };
  }

  // 2. Check per-IP concurrency cap (max 2 in flight).
  const activeCount = inFlightStore.get(key) ?? 0;
  if (activeCount >= MAX_CONCURRENT_PER_IP) {
    return {
      decision: {
        allowed: false,
        retryAfterSeconds: 5,
        code: 'CONCURRENT_LIMIT',
      },
      release: noop,
    };
  }

  // 3. Check minute and hour sliding windows without consuming if either rejects.
  const minCutoff = now - MINUTE_WINDOW_MS;
  const minRecent = (minuteStore.get(key) ?? []).filter((ts) => ts > minCutoff);
  if (minRecent.length >= MINUTE_MAX) {
    minuteStore.set(key, minRecent);
    return {
      decision: {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((minRecent[0] + MINUTE_WINDOW_MS - now) / 1000)),
        code: 'RATE_LIMITED',
      },
      release: noop,
    };
  }

  const hourCutoff = now - HOUR_WINDOW_MS;
  const hourRecent = (hourStore.get(key) ?? []).filter((ts) => ts > hourCutoff);
  if (hourRecent.length >= HOUR_MAX) {
    hourStore.set(key, hourRecent);
    return {
      decision: {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((hourRecent[0] + HOUR_WINDOW_MS - now) / 1000)),
        code: 'RATE_LIMITED',
      },
      release: noop,
    };
  }

  // Record counters now that all limits passed.
  minRecent.push(now);
  hourRecent.push(now);
  minuteStore.set(key, minRecent);
  hourStore.set(key, hourRecent);
  dailyCount += 1;
  inFlightStore.set(key, activeCount + 1);

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const current = inFlightStore.get(key) ?? 1;
    if (current <= 1) {
      inFlightStore.delete(key);
    } else {
      inFlightStore.set(key, current - 1);
    }
  };

  return {
    decision: { allowed: true, retryAfterSeconds: 0, code: null },
    release,
  };
}
