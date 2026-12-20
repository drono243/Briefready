import type {
  ConflictKind,
  DecisionTopic,
  ReviewConflict,
  ReviewItem,
} from '../types/review.ts';

export interface LocatedConflictSpan {
  start: number;
  end: number;
  matchedText: string;
}

export interface RawConflictCandidate {
  kind: ConflictKind;
  topic: DecisionTopic;
  a: { sourceId: string; start: number; end: number; quote: string };
  b: { sourceId: string; start: number; end: number; quote: string };
  reason: string;
}

export interface ChunkDiscrepancyInput {
  topic: DecisionTopic;
  quoteA: string;
  quoteB: string;
  reason?: string;
}

export const CONFLICT_MAX_REASON_CHARS = 200;
export const CONFLICT_MAX_QUOTE_WORDS = 15;
export const CONFLICT_MAX_COUNT = 8;

/**
 * Counts whitespace-separated words in a string.
 */
export function countWords(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Shortens a quote to at most maxWords words without adding awkward trailing punctuation.
 */
export function shortenQuoteToWords(quote: string, maxWords = 8): string {
  const cleaned = quote.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/\s+/g, ' ').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return cleaned;
  return `${words.slice(0, maxWords).join(' ').replace(/[,;:.]+$/, '')}...`;
}

/**
 * Builds the deterministic Priority 1 question text for a conflict.
 */
export function buildConflictQuestionText(quoteA: string, quoteB: string): string {
  const shortA = shortenQuoteToWords(quoteA, 8);
  const shortB = shortenQuoteToWords(quoteB, 8);
  return `You mentioned \u201C${shortA}\u201D and also \u201C${shortB}\u201D. Which should we plan for?`;
}

/**
 * Case-insensitive, whitespace-normalized verbatim substring locator returning
 * exact [start, end) offsets in the original text.
 */
export function locateQuoteInSource(
  text: string,
  quote: string | null | undefined
): LocatedConflictSpan | null {
  if (!quote || !text) return null;
  const trimmedQuote = quote.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  if (!trimmedQuote) return null;

  let normText = '';
  const origStarts: number[] = [];
  const origEnds: number[] = [];
  let prevWasSpace = true;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      if (!prevWasSpace) {
        normText += ' ';
        origStarts.push(i);
        origEnds.push(i + 1);
        prevWasSpace = true;
      } else if (origEnds.length > 0) {
        origEnds[origEnds.length - 1] = i + 1;
      }
    } else {
      normText += ch.toLowerCase();
      origStarts.push(i);
      origEnds.push(i + 1);
      prevWasSpace = false;
    }
  }
  if (normText.endsWith(' ')) {
    normText = normText.slice(0, -1);
    origStarts.pop();
    origEnds.pop();
  }

  const normQuote = trimmedQuote.replace(/\s+/g, ' ').toLowerCase();
  if (!normQuote) return null;

  const idx = normText.indexOf(normQuote);
  if (idx === -1) return null;

  const start = origStarts[idx];
  const end = origEnds[idx + normQuote.length - 1];
  return {
    start,
    end,
    matchedText: text.slice(start, end),
  };
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function clampReason(reason: string): string {
  const cleaned = reason.replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= CONFLICT_MAX_REASON_CHARS) return cleaned;
  return cleaned.slice(0, CONFLICT_MAX_REASON_CHARS - 1).trim() + '.';
}

function trimSpan(text: string, rawStart: number, rawEnd: number): LocatedConflictSpan | null {
  const slice = text.slice(rawStart, rawEnd);
  const trimmed = slice.trim().replace(/^[,.;:!?()]+|[,.;:!?()]+$/g, '').trim();
  if (!trimmed) return null;
  const rel = slice.indexOf(trimmed);
  if (rel < 0) return null;
  const start = rawStart + rel;
  const end = start + trimmed.length;
  return { start, end, matchedText: text.slice(start, end) };
}

function capSpanWords(text: string, start: number, end: number, maxWords = 15): LocatedConflictSpan | null {
  const trimmed = trimSpan(text, start, end);
  if (!trimmed) return null;
  if (countWords(trimmed.matchedText) <= maxWords) return trimmed;
  const words = trimmed.matchedText.split(/\s+/).slice(0, maxWords);
  const prefix = words.join(' ');
  const endAdj = trimmed.start + prefix.length;
  return trimSpan(text, trimmed.start, Math.min(text.length, endAdj));
}

// ---------------------------------------------------------------------------
// Layer 1: Deterministic conflict detection rules (pure, shared client/server)
// ---------------------------------------------------------------------------

// Ordered with multi-word phrases first so "just a landing page" wins over bare "simple".
const SIMPLICITY_PHRASE_PATTERNS: RegExp[] = [
  /\bjust\s+a\s+landing\s+page\b/gi,
  /\blanding\s+page\s+only\b/gi,
  /\bjust\s+a\s+(?:simple\s+)?(?:one[-\s]?page\s+)?(?:site|website|page|app)\b/gi,
  /\bone[-\s]?page\b/gi,
  /\bsimple\b/gi,
  /\bminimal\b/gi,
  /\bbasic\b/gi,
  /\blightweight\b/gi,
  /\bsmall\b/gi,
  /\bcheap\b/gi,
];

interface ComplexityDef {
  id: string;
  pattern: RegExp;
}

const COMPLEXITY_DEFS: ComplexityDef[] = [
  { id: 'accounts', pattern: /\b(?:create\s+)?accounts?\b/gi },
  { id: 'login', pattern: /\blog\s?in|sign\s?in|auth(?:entication)?\b/gi },
  { id: 'pay online', pattern: /\bpay\s+online\b/gi },
  { id: 'payments', pattern: /\bonline\s+payments?|payments?|accept\s+payments?\b/gi },
  { id: 'checkout', pattern: /\bcheck\s?out\b/gi },
  { id: 'cart', pattern: /\bshopping\s+cart|cart\b/gi },
  { id: 'shop', pattern: /\bonline\s+shop|online\s+store|e-?commerce|shop\b/gi },
  { id: 'chat', pattern: /\bchat\s+with\s+support|live\s+chat|support\s+chat|chat\b/gi },
  { id: 'booking', pattern: /\bbookings?|reservations?|appointment\s+scheduling\b/gi },
  { id: 'dashboard', pattern: /\bdashboards?\b/gi },
  { id: 'admin', pattern: /\badmin\s+panel|admin\s+dashboard|admin\b/gi },
  { id: 'multiple languages', pattern: /\bmultiple\s+languages?|multi[-\s]?lingual|translations?\b/gi },
  { id: 'integration', pattern: /\bintegrations?|integrate\s+with\b/gi },
  { id: 'API', pattern: /\bAPI\b/g },
  { id: 'database', pattern: /\bdatabases?\b/gi },
  { id: 'app', pattern: /\bmobile\s+app|web\s+app|\bapp\b/gi },
];

// Normalize payment aliases so "pay online" + "payments" don't count as two separate complexity terms.
const COMPLEXITY_GROUP: Record<string, string> = {
  accounts: 'accounts',
  login: 'accounts',
  'pay online': 'payments',
  payments: 'payments',
  checkout: 'payments',
  cart: 'commerce',
  shop: 'commerce',
  chat: 'chat',
  booking: 'booking',
  dashboard: 'dashboard',
  admin: 'admin',
  'multiple languages': 'i18n',
  integration: 'api',
  API: 'api',
  database: 'database',
  app: 'app',
};

function detectScopeConflicts(text: string, sourceId: string): RawConflictCandidate[] {
  const results: RawConflictCandidate[] = [];

  // Find best simplicity span (prefer explicit "just a landing page" / "landing page only").
  let bestSimplicity: LocatedConflictSpan | null = null;
  for (let i = 0; i < SIMPLICITY_PHRASE_PATTERNS.length; i++) {
    const rx = new RegExp(SIMPLICITY_PHRASE_PATTERNS[i].source, SIMPLICITY_PHRASE_PATTERNS[i].flags);
    const m = rx.exec(text);
    if (m) {
      bestSimplicity = trimSpan(text, m.index, m.index + m[0].length);
      if (bestSimplicity) break;
    }
  }
  if (!bestSimplicity) return results;

  // Find distinct complexity groups.
  const hits: Array<{ group: string; start: number; end: number }> = [];
  const seenGroups = new Set<string>();
  for (const def of COMPLEXITY_DEFS) {
    const rx = new RegExp(def.pattern.source, def.pattern.flags);
    let m: RegExpExecArray | null;
    while ((m = rx.exec(text)) !== null) {
      const group = COMPLEXITY_GROUP[def.id] ?? def.id;
      const start = m.index;
      const end = start + m[0].length;
      if (overlaps(start, end, bestSimplicity.start, bestSimplicity.end)) continue;
      if (!seenGroups.has(group)) {
        seenGroups.add(group);
        hits.push({ group, start, end });
      }
      break;
    }
  }

  // Strictly require at least TWO different complexity terms.
  if (hits.length < 2) return results;

  hits.sort((a, b) => a.start - b.start);
  const first = hits[0];
  const last = hits[hits.length - 1];

  // Try to quote a clean contiguous phrase spanning the complexity hits (<= 15 words).
  let complexSpan: LocatedConflictSpan | null = null;
  const fullSpan = capSpanWords(text, first.start, last.end, CONFLICT_MAX_QUOTE_WORDS);
  if (fullSpan && countWords(text.slice(first.start, last.end)) <= CONFLICT_MAX_QUOTE_WORDS) {
    complexSpan = fullSpan;
  } else {
    // Fall back to spanning the first two hits.
    const twoSpanText = text.slice(first.start, hits[1].end);
    if (countWords(twoSpanText) <= CONFLICT_MAX_QUOTE_WORDS) {
      complexSpan = trimSpan(text, first.start, hits[1].end);
    } else {
      complexSpan = trimSpan(text, first.start, first.end);
    }
  }

  if (!complexSpan) return results;

  results.push({
    kind: 'scope',
    topic: 'features',
    a: {
      sourceId,
      start: bestSimplicity.start,
      end: bestSimplicity.end,
      quote: bestSimplicity.matchedText,
    },
    b: {
      sourceId,
      start: complexSpan.start,
      end: complexSpan.end,
      quote: complexSpan.matchedText,
    },
    reason: clampReason(
      `Describes a small scope alongside ${hits.length} complex features (${hits
        .slice(0, 3)
        .map((h) => h.group)
        .join(', ')}).`
    ),
  });

  return results;
}

const MONTH_MAP: Record<string, number> = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

const DATE_VALUE_PATTERN =
  /\b(?:(?:live|launch(?:ing)?|ready|delivered|done|deadline|due|target)\s+(?:by|on|before)\s+)?(?:(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s*,?\s*(\d{4}))?|(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?|(\d{4})-(\d{2})-(\d{2}))\b/gi;

const BUDGET_VALUE_PATTERN =
  /(?:\b(?:budget(?:\s+(?:is|of|around|about|approx\.?|roughly|capped\s+at|max(?:imum)?))?|price|cost|spend|up\s+to)\s+)?([$£€₹¥]\s*\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?|\b\d[\d,]*(?:\.\d+)?\s*(?:k|m|usd|inr|eur|gbp|aud|cad|sgd|rs\.?|rupees?|dollars?|pounds?|euros?)\b)/gi;

const PAGE_COUNT_PATTERN = /\b(\d{1,3})\s*(?:-|\s)?pages?\b/gi;

function parseBudgetKey(raw: string): string | null {
  const cleaned = raw.toLowerCase().replace(/,/g, '').trim();
  const numMatch = /(\d+(?:\.\d+)?)\s*([km])?/.exec(cleaned);
  if (!numMatch) return null;
  let value = Number.parseFloat(numMatch[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (numMatch[2] === 'k') value *= 1_000;
  if (numMatch[2] === 'm') value *= 1_000_000;
  // Filter out tiny stray numbers like "1k" unless paired with currency or budget keyword
  if (value < 50 && !/[$£€₹¥]|usd|inr|eur|gbp|aud|cad|sgd|rs|rupee|dollar|pound|euro|k\b|m\b/i.test(cleaned)) {
    return null;
  }
  return String(Math.round(value));
}

function detectValueConflicts(text: string, sourceId: string): RawConflictCandidate[] {
  const results: RawConflictCandidate[] = [];

  // 1. Conflicting dates
  const dates: Array<{ key: string; span: LocatedConflictSpan }> = [];
  DATE_VALUE_PATTERN.lastIndex = 0;
  let dm: RegExpExecArray | null;
  while ((dm = DATE_VALUE_PATTERN.exec(text)) !== null) {
    let key = '';
    if (dm[1] && dm[2]) {
      const day = Number.parseInt(dm[1], 10);
      const month = MONTH_MAP[dm[2].toLowerCase()];
      const year = dm[3] ?? '';
      if (day >= 1 && day <= 31 && month) key = `${year}-${month}-${day}`;
    } else if (dm[4] && dm[5]) {
      const month = MONTH_MAP[dm[4].toLowerCase()];
      const day = Number.parseInt(dm[5], 10);
      const year = dm[6] ?? '';
      if (day >= 1 && day <= 31 && month) key = `${year}-${month}-${day}`;
    } else if (dm[7] && dm[8] && dm[9]) {
      key = `${dm[7]}-${Number.parseInt(dm[8], 10)}-${Number.parseInt(dm[9], 10)}`;
    }
    if (!key) continue;
    const span = capSpanWords(text, dm.index, dm.index + dm[0].length, CONFLICT_MAX_QUOTE_WORDS);
    if (!span) continue;
    if (!dates.some((d) => d.key === key)) {
      dates.push({ key, span });
    }
  }
  if (dates.length >= 2) {
    results.push({
      kind: 'value',
      topic: 'timeline',
      a: { sourceId, ...dates[0].span, quote: dates[0].span.matchedText },
      b: { sourceId, ...dates[1].span, quote: dates[1].span.matchedText },
      reason: clampReason('Two different target dates appear in this text.'),
    });
  }

  // 2. Conflicting budgets
  const budgets: Array<{ key: string; span: LocatedConflictSpan }> = [];
  BUDGET_VALUE_PATTERN.lastIndex = 0;
  let bm: RegExpExecArray | null;
  while ((bm = BUDGET_VALUE_PATTERN.exec(text)) !== null) {
    const rawMatch = bm[0];
    const start = bm.index;
    const end = start + rawMatch.length;
    const key = parseBudgetKey(bm[1] ?? rawMatch);
    if (!key) continue;
    // Skip matches like "2027" year strings or plain words without budget context
    const hasCurrencyOrK = /[$£€₹¥]|\b(?:usd|inr|eur|gbp|aud|cad|sgd|rs\.?|rupees?|dollars?|pounds?|euros?)\b|\d[km]\b/i.test(rawMatch);
    const hasBudgetCue = /\b(?:budget|price|cost|spend|up\s+to)\b/i.test(rawMatch);
    if (!hasCurrencyOrK && !hasBudgetCue) continue;
    const span = capSpanWords(text, start, end, CONFLICT_MAX_QUOTE_WORDS);
    if (!span) continue;
    if (!budgets.some((b) => b.key === key)) {
      budgets.push({ key, span });
    }
  }
  if (budgets.length >= 2) {
    results.push({
      kind: 'value',
      topic: 'budget',
      a: { sourceId, ...budgets[0].span, quote: budgets[0].span.matchedText },
      b: { sourceId, ...budgets[1].span, quote: budgets[1].span.matchedText },
      reason: clampReason('Two different budget figures appear in this text.'),
    });
  }

  // 3. Conflicting page counts
  const pageCounts: Array<{ count: number; span: LocatedConflictSpan }> = [];
  PAGE_COUNT_PATTERN.lastIndex = 0;
  let pm: RegExpExecArray | null;
  while ((pm = PAGE_COUNT_PATTERN.exec(text)) !== null) {
    const count = Number.parseInt(pm[1], 10);
    if (!Number.isFinite(count) || count <= 0 || count > 500) continue;
    const span = capSpanWords(text, pm.index, pm.index + pm[0].length, CONFLICT_MAX_QUOTE_WORDS);
    if (!span) continue;
    if (!pageCounts.some((p) => p.count === count)) {
      pageCounts.push({ count, span });
    }
  }
  if (pageCounts.length >= 2) {
    results.push({
      kind: 'value',
      topic: 'pages',
      a: { sourceId, ...pageCounts[0].span, quote: pageCounts[0].span.matchedText },
      b: { sourceId, ...pageCounts[1].span, quote: pageCounts[1].span.matchedText },
      reason: clampReason('Two different page counts appear in this text.'),
    });
  }

  return results;
}

const EXCLUSION_STOPWORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'for',
  'with',
  'to',
  'of',
  'in',
  'on',
  'at',
  'by',
  'is',
  'are',
  'be',
  'any',
  'extra',
  'more',
  'just',
  'only',
  'need',
  'needed',
  'want',
  'please',
  'really',
]);

function stemToken(token: string): string {
  const lower = token.toLowerCase();
  if (lower.length > 4 && lower.endsWith('ing')) return lower.slice(0, -3);
  if (lower.length > 4 && lower.endsWith('ies')) return `${lower.slice(0, -3)}y`;
  if (lower.length > 3 && lower.endsWith('es')) return lower.slice(0, -2);
  if (lower.length > 3 && lower.endsWith('s') && !lower.endsWith('ss')) return lower.slice(0, -1);
  return lower;
}

function getContentStems(phrase: string): string[] {
  const tokens = phrase.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const stems: string[] = [];
  for (const tok of tokens) {
    if (EXCLUSION_STOPWORDS.has(tok) || tok.length < 3) continue;
    stems.push(stemToken(tok));
  }
  return Array.from(new Set(stems));
}

const EXCLUSION_PATTERN =
  /\b(no|without|exclude|excluding|skip|don['’]?t\s+(?:want|need|include))\s+([a-z0-9][a-z0-9\s-]{1,40}?)(?=[.,;!\n]|(?:\s+(?:and|but|or|just|only|please|for|to|we|customers|users|if|when)\b)|$)/gi;

function findPositiveMatchForStems(
  text: string,
  stems: string[],
  searchFromIndex: number
): LocatedConflictSpan | null {
  if (stems.length === 0) return null;
  const tail = text.slice(searchFromIndex);
  // Split into sentence/clause windows so quotes stay tight and verbatim.
  const clauseRegex = /[^.!?\n;]+/g;
  let cm: RegExpExecArray | null;
  while ((cm = clauseRegex.exec(tail)) !== null) {
    const clause = cm[0];
    const clauseStart = searchFromIndex + cm.index;
    const lowerClause = clause.toLowerCase();
    // Skip clauses that negate again right before the concept.
    if (/\b(?:no|without|exclude|excluding|skip|don['’]?t\s+(?:want|need|include))\b/i.test(lowerClause)) {
      continue;
    }
    const wordMatches = [...clause.matchAll(/[a-z0-9]+/gi)];
    const clauseStems = wordMatches.map((m) => ({
      stem: stemToken(m[0]),
      index: m.index ?? 0,
      end: (m.index ?? 0) + m[0].length,
    }));

    const matchedPositions: Array<{ index: number; end: number }> = [];
    let allFound = true;
    for (const s of stems) {
      const hit = clauseStems.find((cs) => cs.stem === s);
      if (!hit) {
        allFound = false;
        break;
      }
      matchedPositions.push({ index: hit.index, end: hit.end });
    }
    if (!allFound) continue;

    // Require positive request context or tight phrasing.
    const wantsIt =
      /\b(?:should|need|needs|want|wants|include|add|must|enable|allow|let|actually|please|with)\b/i.test(
        lowerClause
      );
    if (!wantsIt && matchedPositions.length < 2) continue;

    const minPos = Math.min(...matchedPositions.map((p) => p.index));
    const maxPos = Math.max(...matchedPositions.map((p) => p.end));
    // Expand slightly to keep readable subject if short (e.g., "customers should order online").
    const trimmedClause = clause.trim();
    if (countWords(trimmedClause) <= 8) {
      const span = trimSpan(text, clauseStart, clauseStart + clause.length);
      if (span) return span;
    }
    return capSpanWords(text, clauseStart + minPos, clauseStart + maxPos, CONFLICT_MAX_QUOTE_WORDS);
  }
  return null;
}

function inferExclusionTopic(phrase: string): DecisionTopic {
  const lower = phrase.toLowerCase();
  if (/page|blog|gallery|portfolio|section/.test(lower)) return 'pages';
  if (/host|domain|server/.test(lower)) return 'hosting';
  if (/maint|support|update/.test(lower)) return 'maintenance';
  if (/photo|image|logo|video|asset/.test(lower)) return 'assets';
  if (/copy|text|content/.test(lower)) return 'content';
  return 'features';
}

function detectExclusionConflicts(text: string, sourceId: string): RawConflictCandidate[] {
  const results: RawConflictCandidate[] = [];
  EXCLUSION_PATTERN.lastIndex = 0;
  let em: RegExpExecArray | null;

  while ((em = EXCLUSION_PATTERN.exec(text)) !== null) {
    const rawPhrase = em[2].trim();
    const stems = getContentStems(rawPhrase);
    if (stems.length === 0) continue;

    // Avoid false positives on generic words like "no worries", "no problem", "no preference".
    if (stems.length === 1 && /^(problem|worry|worries|issue|preference|idea|rush|hurry|budget|date|deadline|info|detail)$/.test(stems[0])) {
      continue;
    }

    const negStart = em.index;
    const negEnd = em.index + em[0].length;
    const negSpan = capSpanWords(text, negStart, negEnd, CONFLICT_MAX_QUOTE_WORDS);
    if (!negSpan) continue;

    const laterHit = findPositiveMatchForStems(text, stems, negEnd);
    if (!laterHit) continue;

    results.push({
      kind: 'exclusion',
      topic: inferExclusionTopic(rawPhrase),
      a: {
        sourceId,
        start: negSpan.start,
        end: negSpan.end,
        quote: negSpan.matchedText,
      },
      b: {
        sourceId,
        start: laterHit.start,
        end: laterHit.end,
        quote: laterHit.matchedText,
      },
      reason: clampReason(`First excludes "${rawPhrase}", then asks for it later.`),
    });
  }

  return results;
}

/**
 * Pure deterministic conflict detector shared by server rules and unit tests.
 */
export function detectConflictRules(text: string, sourceId = 'request'): RawConflictCandidate[] {
  if (!text || text.trim().length < 10) return [];
  const all = [
    ...detectScopeConflicts(text, sourceId),
    ...detectValueConflicts(text, sourceId),
    ...detectExclusionConflicts(text, sourceId),
  ];
  return dedupeRawConflicts(all).slice(0, CONFLICT_MAX_COUNT);
}

/**
 * De-duplicates conflicts that overlap heavily on both sides or share the same normalized quote pair.
 */
export function dedupeRawConflicts(candidates: RawConflictCandidate[]): RawConflictCandidate[] {
  const out: RawConflictCandidate[] = [];
  for (const c of candidates) {
    const aNorm = c.a.quote.toLowerCase().replace(/\s+/g, ' ').trim();
    const bNorm = c.b.quote.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!aNorm || !bNorm || aNorm === bNorm) continue;

    const isDup = out.some((existing) => {
      if (existing.kind !== c.kind) return false;
      const ea = existing.a.quote.toLowerCase().replace(/\s+/g, ' ').trim();
      const eb = existing.b.quote.toLowerCase().replace(/\s+/g, ' ').trim();
      if ((ea === aNorm && eb === bNorm) || (ea === bNorm && eb === aNorm)) return true;
      if (
        existing.a.sourceId === c.a.sourceId &&
        existing.b.sourceId === c.b.sourceId &&
        overlaps(existing.a.start, existing.a.end, c.a.start, c.a.end) &&
        overlaps(existing.b.start, existing.b.end, c.b.start, c.b.end)
      ) {
        return true;
      }
      if (
        existing.topic === c.topic &&
        existing.kind === 'scope' &&
        c.kind === 'scope'
      ) {
        return true;
      }
      return false;
    });

    if (!isDup) out.push(c);
  }
  return out;
}

/**
 * Converts raw conflict candidates into ReviewConflict objects with deterministic IDs.
 */
export function materializeConflicts(
  candidates: RawConflictCandidate[],
  idPrefix = 'conflict'
): ReviewConflict[] {
  return dedupeRawConflicts(candidates)
    .slice(0, CONFLICT_MAX_COUNT)
    .map((c, idx) => {
      const id = `${idPrefix}-${idx + 1}`;
      return {
        id,
        kind: c.kind,
        topic: c.topic,
        a: c.a,
        b: c.b,
        reason: clampReason(c.reason),
        questionId: `q-${id}`,
        status: 'open' as const,
      };
    });
}

/**
 * Layer 3 helper: converts chunked-document "Different values appear in this document"
 * discrepancies into conflict objects and merges with full-text rule detections.
 */
export function mergeChunkConflicts(params: {
  fullText: string;
  sourceId?: string;
  discrepancies?: ChunkDiscrepancyInput[];
  existingCandidates?: RawConflictCandidate[];
}): RawConflictCandidate[] {
  const sourceId = params.sourceId ?? 'request';
  const candidates: RawConflictCandidate[] = [...(params.existingCandidates ?? [])];

  for (const d of params.discrepancies ?? []) {
    const locA = locateQuoteInSource(params.fullText, d.quoteA);
    const locB = locateQuoteInSource(params.fullText, d.quoteB);
    if (!locA || !locB) continue;
    if (countWords(locA.matchedText) > CONFLICT_MAX_QUOTE_WORDS) continue;
    if (countWords(locB.matchedText) > CONFLICT_MAX_QUOTE_WORDS) continue;
    candidates.push({
      kind: 'value',
      topic: d.topic,
      a: { sourceId, start: locA.start, end: locA.end, quote: locA.matchedText },
      b: { sourceId, start: locB.start, end: locB.end, quote: locB.matchedText },
      reason: clampReason(d.reason || 'Different values appear in this document.'),
    });
  }

  candidates.push(...detectConflictRules(params.fullText, sourceId));
  return dedupeRawConflicts(candidates).slice(0, CONFLICT_MAX_COUNT);
}

/**
 * Detects conflicts between a new follow-up reply and already Confirmed brief items.
 */
export function detectReplyConflicts(params: {
  newText: string;
  sourceId: string;
  confirmedItems: Array<{
    id: string;
    topic: DecisionTopic;
    status: string;
    label: string;
    quote: string | null;
    sourceId: string;
    start?: number | null;
    end?: number | null;
  }>;
}): ReviewConflict[] {
  const candidates: RawConflictCandidate[] = [];
  const confirmed = params.confirmedItems.filter(
    (item) => item.status === 'confirmed' && item.quote && item.quote.trim().length > 0
  );

  for (const item of confirmed) {
    const oldQuote = item.quote!.trim();
    const negMatch =
      /^(?:no|without|exclude|excluding|skip|don['’]?t\s+(?:want|need|include))\s+(.+)$/i.exec(
        oldQuote
      );
    if (negMatch) {
      const stems = getContentStems(negMatch[1]);
      const laterHit = findPositiveMatchForStems(params.newText, stems, 0);
      if (laterHit) {
        candidates.push({
          kind: 'exclusion',
          topic: item.topic,
          a: {
            sourceId: item.sourceId || 'request',
            start: item.start ?? 0,
            end: item.end ?? oldQuote.length,
            quote: oldQuote,
          },
          b: {
            sourceId: params.sourceId,
            start: laterHit.start,
            end: laterHit.end,
            quote: laterHit.matchedText,
          },
          reason: clampReason(`Previously confirmed "${oldQuote}", while this reply asks for it.`),
        });
      }
      continue;
    }

    // Also check if the reply explicitly negates a confirmed item.
    const itemStems = getContentStems(oldQuote);
    if (itemStems.length > 0) {
      EXCLUSION_PATTERN.lastIndex = 0;
      let em: RegExpExecArray | null;
      while ((em = EXCLUSION_PATTERN.exec(params.newText)) !== null) {
        const negStems = getContentStems(em[2]);
        const overlap = itemStems.every((s) => negStems.includes(s));
        if (overlap) {
          const span = capSpanWords(
            params.newText,
            em.index,
            em.index + em[0].length,
            CONFLICT_MAX_QUOTE_WORDS
          );
          if (span) {
            candidates.push({
              kind: 'exclusion',
              topic: item.topic,
              a: {
                sourceId: item.sourceId || 'request',
                start: item.start ?? 0,
                end: item.end ?? oldQuote.length,
                quote: oldQuote,
              },
              b: {
                sourceId: params.sourceId,
                start: span.start,
                end: span.end,
                quote: span.matchedText,
              },
              reason: clampReason(`Previously confirmed "${oldQuote}", while this reply excludes it.`),
            });
          }
          break;
        }
      }
    }
  }

  return materializeConflicts(candidates, `conflict-${params.sourceId}`);
}

/**
 * Helper to check whether an item overlaps either span of a conflict in the same source.
 */
export function itemOverlapsConflict(item: ReviewItem, conflict: ReviewConflict): boolean {
  if (item.start === null || item.end === null || item.status === 'missing') return false;
  const itemSrc = item.sourceId && item.sourceId.trim() ? item.sourceId : 'request';
  if (
    conflict.a.sourceId === itemSrc &&
    overlaps(item.start, item.end, conflict.a.start, conflict.a.end)
  ) {
    return true;
  }
  if (
    conflict.b.sourceId === itemSrc &&
    overlaps(item.start, item.end, conflict.b.start, conflict.b.end)
  ) {
    return true;
  }
  return false;
}
