import type { ItemStatus, ReviewItem, ReviewResult } from '../types/review.ts';
import { isRejectedItem } from './evidenceVerify.ts';

import { MAX_DRAFT_AGE_MS, MAX_DRAFT_BYTES, sanitizePlainText } from './limits.ts';

const DRAFT_STORAGE_KEY = 'briefready_draft_v1';

function draftByteLength(value: string): number {
  try {
    return new TextEncoder().encode(value).byteLength;
  } catch {
    return value.length * 2;
  }
}

export function saveDraftText(text: string): void {
  try {
    const cleaned = sanitizePlainText(text);
    if (!cleaned) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      return;
    }
    const serialized = JSON.stringify({
      version: 1,
      savedAt: Date.now(),
      text: cleaned,
    });
    if (draftByteLength(serialized) > MAX_DRAFT_BYTES) {
      return;
    }
    localStorage.setItem(DRAFT_STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function loadDraftText(): string {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return '';
    if (draftByteLength(raw) > MAX_DRAFT_BYTES) {
      clearDraftText();
      return '';
    }
    // Support current versioned JSON envelope; discard invalid or expired values.
    const parsed = JSON.parse(raw) as { version?: unknown; savedAt?: unknown; text?: unknown } | null;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.savedAt !== 'number' ||
      !Number.isFinite(parsed.savedAt) ||
      typeof parsed.text !== 'string'
    ) {
      clearDraftText();
      return '';
    }
    const now = Date.now();
    if (now - parsed.savedAt > MAX_DRAFT_AGE_MS || parsed.savedAt > now + 60_000) {
      clearDraftText();
      return '';
    }
    return sanitizePlainText(parsed.text);
  } catch {
    clearDraftText();
    return '';
  }
}

export function clearDraftText(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export interface ReviewCounts {
  confirmed: number;
  unclear: number;
  missing: number;
  total: number;
}

export function computeCounts(items: ReviewItem[]): ReviewCounts {
  let confirmed = 0;
  let unclear = 0;
  let missing = 0;
  for (const item of items) {
    if (isRejectedItem(item)) continue;
    if (item.status === 'confirmed') confirmed++;
    else if (item.status === 'unclear') unclear++;
    else missing++;
  }
  return {
    confirmed,
    unclear,
    missing,
    total: confirmed + unclear + missing,
  };
}

/**
 * Pure selector prepared for Step 5 (editable brief built strictly from confirmed items).
 * Rejected items are always excluded from briefs, checklists, and exports.
 */
export function getConfirmedItems(items: ReviewItem[]): ReviewItem[] {
  return items.filter((item) => item.status === 'confirmed' && !isRejectedItem(item));
}

export function sortReviewItems(items: ReviewItem[]): ReviewItem[] {
  const rank: Record<ItemStatus, number> = { confirmed: 0, unclear: 1, missing: 2 };
  return [...items].sort((a, b) => {
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    const aStart = a.start ?? Number.MAX_SAFE_INTEGER;
    const bStart = b.start ?? Number.MAX_SAFE_INTEGER;
    if (aStart !== bStart) return aStart - bStart;
    return a.label.localeCompare(b.label);
  });
}

export function createUserItem(params: {
  requestText: string;
  start: number;
  end: number;
  status: 'confirmed' | 'unclear';
}): ReviewItem {
  const quote = params.requestText.slice(params.start, params.end).trim();
  const shortLabel = quote.length > 44 ? `${quote.slice(0, 41).trim()}...` : quote;
  return {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    status: params.status,
    category: 'Added by you',
    label: shortLabel || (params.status === 'confirmed' ? 'Confirmed note' : 'Needs clarity'),
    quote: params.requestText.slice(params.start, params.end),
    start: params.start,
    end: params.end,
    reason:
      params.status === 'confirmed'
        ? 'Marked as stated directly in the request.'
        : 'Marked as needing clarification before replying.',
    topic: 'features',
    origin: 'user',
    edited: true,
  };
}

export function formatOffset(start: number | null, end: number | null): string {
  if (start === null || end === null) return '';
  return `${start}:${end}`;
}

export interface TextSegment {
  text: string;
  start: number;
  end: number;
  /** Primary status to paint if multiple spans overlap (unclear takes visual precedence over confirmed). */
  primaryStatus: 'confirmed' | 'unclear' | null;
  itemIds: string[];
  /** Index used to stagger draw-in animation by 35ms steps. */
  orderIndex: number;
}

/**
 * Splits requestText into non-overlapping contiguous segments so overlapping
 * Confirmed and Unclear spans (for example "modern website" vs "modern") both
 * render cleanly without broken nesting.
 */
export function buildAnnotatedSegments(requestText: string, items: ReviewItem[]): TextSegment[] {
  const anchored = items.filter(
    (item): item is ReviewItem & { start: number; end: number; status: 'confirmed' | 'unclear' } =>
      !isRejectedItem(item) &&
      (item.status === 'confirmed' || item.status === 'unclear') &&
      item.start !== null &&
      item.end !== null &&
      item.start >= 0 &&
      item.end <= requestText.length &&
      item.start < item.end
  );

  if (anchored.length === 0) {
    return [
      {
        text: requestText,
        start: 0,
        end: requestText.length,
        primaryStatus: null,
        itemIds: [],
        orderIndex: 0,
      },
    ];
  }

  const boundaries = new Set<number>([0, requestText.length]);
  for (const item of anchored) {
    boundaries.add(item.start);
    boundaries.add(item.end);
  }
  const sortedBounds = Array.from(boundaries).sort((a, b) => a - b);

  // Order items by position to assign staggered animation indices.
  const orderMap = new Map<string, number>();
  [...anchored]
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .forEach((item, idx) => orderMap.set(item.id, idx));

  const segments: TextSegment[] = [];
  for (let i = 0; i < sortedBounds.length - 1; i++) {
    const start = sortedBounds[i];
    const end = sortedBounds[i + 1];
    if (start >= end) continue;
    const covering = anchored.filter((item) => item.start <= start && item.end >= end);
    let primaryStatus: 'confirmed' | 'unclear' | null = null;
    if (covering.some((c) => c.status === 'unclear')) {
      primaryStatus = 'unclear';
    } else if (covering.some((c) => c.status === 'confirmed')) {
      primaryStatus = 'confirmed';
    }
    const orderIndex =
      covering.length > 0 ? Math.min(...covering.map((c) => orderMap.get(c.id) ?? 0)) : 0;

    segments.push({
      text: requestText.slice(start, end),
      start,
      end,
      primaryStatus,
      itemIds: covering.map((c) => c.id),
      orderIndex,
    });
  }

  return segments;
}

export function buildAnnouncement(review: ReviewResult): string {
  const counts = computeCounts(review.items);
  return `Review ready, ${counts.confirmed} confirmed, ${counts.unclear} unclear, ${counts.missing} missing`;
}
