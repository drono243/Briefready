import type {
  ConflictKind,
  DecisionTopic,
  ReviewConflict,
  ReviewItem,
  UncertaintyClassification,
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

export interface PairRelationAssessment {
  classification: UncertaintyClassification;
  reason: string;
  suggestedQuestion?: string;
}

export interface UncertaintySignal {
  classification: Exclude<UncertaintyClassification, 'actual_conflict' | 'compatible'>;
  topic: DecisionTopic;
  quote: string;
  start: number;
  end: number;
  reason: string;
  question: string;
  priority: 1 | 2 | 3;
}

export interface BudgetMention {
  amount: number;
  currency: string | null;
  role: 'total' | 'cap' | 'sub_budget' | 'optional' | 'recurring' | 'historical' | 'general';
  subject: string | null;
  isRangePart: boolean;
  span: LocatedConflictSpan;
}

export interface DateMention {
  key: string;
  role: 'milestone' | 'tentative' | 'final';
  kind: 'campaign' | 'completion' | 'general';
  phase: string;
  dayOrdinal: number | null;
  year: number | null;
  isRangePart: boolean;
  span: LocatedConflictSpan;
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
 * Builds the deterministic Priority 1 question text for an actual conflict.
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

function getClauseBounds(text: string, start: number, end: number): { start: number; end: number; clause: string } {
  let cStart = start;
  while (cStart > 0 && !/[.!?\n;]/.test(text[cStart - 1])) cStart--;
  let cEnd = end;
  while (cEnd < text.length && !/[.!?\n;]/.test(text[cEnd])) cEnd++;
  return { start: cStart, end: cEnd, clause: text.slice(cStart, cEnd).trim() };
}

function getSentenceWindows(text: string): Array<{ start: number; end: number; clause: string }> {
  const windows: Array<{ start: number; end: number; clause: string }> = [];
  const sentenceRegex = /[^.!?\n;—–]+/g;
  let m: RegExpExecArray | null;
  while ((m = sentenceRegex.exec(text)) !== null) {
    const raw = m[0];
    if (raw.trim().length < 3) continue;
    // Split compound sentences only at strong discourse boundaries so lists and currency commas stay intact.
    const splitBoundary =
      /,\s+(?=(?:however|but|also|meanwhile|whereas|plus|and\s+(?:we\s+|they\s+|the\s+client\s+|who\s+|hosting\b|domain\b|trainer\b|content\b|copy\b|photos?\b|images?\b|bios?\b|biograph|revisions?\b|unlimited\b))|while\s+)/gi;
    let lastIndex = 0;
    let sm: RegExpExecArray | null;
    while ((sm = splitBoundary.exec(raw)) !== null) {
      const part = raw.slice(lastIndex, sm.index);
      const trimmed = part.trim();
      if (trimmed.length >= 3) {
        const rel = part.indexOf(trimmed);
        windows.push({
          start: m.index + lastIndex + rel,
          end: m.index + lastIndex + rel + trimmed.length,
          clause: trimmed,
        });
      }
      lastIndex = sm.index + sm[0].length;
    }
    const tail = raw.slice(lastIndex);
    const tailTrimmed = tail.trim();
    if (tailTrimmed.length >= 3) {
      const rel = tail.indexOf(tailTrimmed);
      windows.push({
        start: m.index + lastIndex + rel,
        end: m.index + lastIndex + rel + tailTrimmed.length,
        clause: tailTrimmed,
      });
    }
  }
  return windows;
}

function formatCurrencyAmount(amount: number, currency: string | null): string {
  const formatted = amount.toLocaleString('en-IN');
  if (currency === 'INR') return `₹${formatted}`;
  if (currency === 'USD') return `$${formatted}`;
  if (currency === 'EUR') return `€${formatted}`;
  if (currency === 'GBP') return `£${formatted}`;
  if (currency === 'JPY') return `¥${formatted}`;
  return currency ? `${currency} ${formatted}` : formatted;
}

// ---------------------------------------------------------------------------
// Design preferences vs. hard scope restrictions
// ---------------------------------------------------------------------------

// Only explicit functional/structural caps count as hard scope restrictions.
// Aesthetic words ("minimal", "clean", "modern", "sleek", "simple design", "lightweight")
// are design preferences and are compatible with functional features like carts or payments.
const HARD_SCOPE_RESTRICTION_PATTERNS: RegExp[] = [
  /\bjust\s+a\s+(?:simple\s+|minimal\s+|basic\s+)?(?:one[-\s]?page\s+)?landing\s+page\b/gi,
  /\blanding\s+page\s+only\b/gi,
  /\bonly\s+a\s+(?:simple\s+|basic\s+)?landing\s+page\b/gi,
  /\b(?:just\s+a|only\s+a|strictly)\s+(?:one|single)[-\s]?page\s+(?:site|website|page)\b/gi,
  /\b(?:one|single)[-\s]?page\s+only\b/gi,
  /\bstatic\s+(?:brochure\s+)?(?:site|website|page)s?\s+only\b/gi,
  /\bbrochure\s+(?:site|website)\s+only\b/gi,
  /\binformational\s+(?:site|website)\s+only\b/gi,
  /\bread[-\s]?only\s+(?:site|website|app)\b/gi,
  /\bno\s+(?:backend|database|server[-\s]?side|interactive\s+features?|e[-\s]?commerce|payments?)\b/gi,
];

const DESIGN_PREFERENCE_ONLY_PATTERN =
  /^\s*(?:keep\s+(?:it|the\s+(?:site|website|design|ui|look|layout|page|app))\s+)?(?:very\s+|super\s+|clean\s+and\s+|simple\s+and\s+|minimal\s+and\s+)?(?:minimal(?:ist|istic)?|clean|modern|sleek|simple|uncluttered|lightweight|compact|airy|flat|basic|fresh|elegant|premium|polished|contemporary|subtle|quiet|refined)(?:\s+(?:design|look|feel|aesthetic|style|ui|ux|layout|theme|interface|vibe|branding|approach|website|site|page))?\s*$/i;

const COMPLEXITY_DEFS: Array<{ id: string; pattern: RegExp }> = [
  { id: 'accounts', pattern: /\b(?:create\s+)?accounts?\b/gi },
  { id: 'login', pattern: /\blog\s?in|sign\s?in|auth(?:entication)?\b/gi },
  { id: 'pay online', pattern: /\bpay\s+online\b/gi },
  { id: 'payments', pattern: /\bonline\s+payments?|payment\s+gateway|payments?|accept\s+payments?\b/gi },
  { id: 'checkout', pattern: /\bcheck\s?out\b/gi },
  { id: 'cart', pattern: /\bshopping\s+cart|cart\b/gi },
  { id: 'shop', pattern: /\bonline\s+shop|online\s+store|e-?commerce|product\s+pages?\b/gi },
  { id: 'chat', pattern: /\bchat\s+with\s+support|live\s+chat|support\s+chat|chat\b/gi },
  { id: 'booking', pattern: /\bbookings?|reservations?|appointment\s+scheduling\b/gi },
  { id: 'dashboard', pattern: /\bdashboards?\b/gi },
  { id: 'admin', pattern: /\badmin\s+panel|admin\s+dashboard|admin\b/gi },
  { id: 'multiple languages', pattern: /\bmultiple\s+languages?|multi[-\s]?lingual|translations?\b/gi },
  { id: 'integration', pattern: /\bintegrations?|integrate\s+with\b/gi },
  { id: 'API', pattern: /\bAPI\b/g },
  { id: 'database', pattern: /\bdatabases?\b/gi },
  { id: 'app', pattern: /\bmobile\s+app|web\s+app\b/gi },
];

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

function isDesignPreferencePhrase(quote: string): boolean {
  const cleaned = quote.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/[.,;!?]+$/g, '').trim();
  if (!cleaned) return false;
  if (HARD_SCOPE_RESTRICTION_PATTERNS.some((rx) => new RegExp(rx.source, rx.flags.replace('g', '')).test(cleaned))) {
    return false;
  }
  return DESIGN_PREFERENCE_ONLY_PATTERN.test(cleaned);
}

function isHardScopeRestriction(quote: string): boolean {
  return HARD_SCOPE_RESTRICTION_PATTERNS.some((rx) =>
    new RegExp(rx.source, rx.flags.replace('g', '')).test(quote)
  );
}

function isFunctionalFeaturePhrase(quote: string): boolean {
  return COMPLEXITY_DEFS.some((def) =>
    new RegExp(def.pattern.source, def.pattern.flags.replace('g', '')).test(quote)
  );
}

function detectScopeConflicts(text: string, sourceId: string): RawConflictCandidate[] {
  const results: RawConflictCandidate[] = [];

  let bestRestriction: LocatedConflictSpan | null = null;
  for (const pattern of HARD_SCOPE_RESTRICTION_PATTERNS) {
    const rx = new RegExp(pattern.source, pattern.flags);
    const m = rx.exec(text);
    if (m) {
      bestRestriction = trimSpan(text, m.index, m.index + m[0].length);
      if (bestRestriction) break;
    }
  }
  if (!bestRestriction) return results;

  const hits: Array<{ group: string; start: number; end: number }> = [];
  const seenGroups = new Set<string>();
  for (const def of COMPLEXITY_DEFS) {
    const rx = new RegExp(def.pattern.source, def.pattern.flags);
    let m: RegExpExecArray | null;
    while ((m = rx.exec(text)) !== null) {
      const group = COMPLEXITY_GROUP[def.id] ?? def.id;
      const start = m.index;
      const end = start + m[0].length;
      if (overlaps(start, end, bestRestriction.start, bestRestriction.end)) continue;
      if (!seenGroups.has(group)) {
        seenGroups.add(group);
        hits.push({ group, start, end });
      }
      break;
    }
  }

  // A hard restriction like "no backend" conflicts with even 1 dynamic backend feature;
  // structural caps like "just a landing page" require 2+ distinct interactive feature groups.
  const isExplicitNoExclusion = /^no\s+/i.test(bestRestriction.matchedText);
  if (hits.length < (isExplicitNoExclusion ? 1 : 2)) return results;

  hits.sort((a, b) => a.start - b.start);
  const first = hits[0];
  const last = hits[hits.length - 1];

  let complexSpan: LocatedConflictSpan | null = null;
  if (hits.length === 1) {
    complexSpan = trimSpan(text, first.start, first.end);
  } else {
    const fullSpan = capSpanWords(text, first.start, last.end, CONFLICT_MAX_QUOTE_WORDS);
    if (fullSpan && countWords(text.slice(first.start, last.end)) <= CONFLICT_MAX_QUOTE_WORDS) {
      complexSpan = fullSpan;
    } else if (countWords(text.slice(first.start, hits[1].end)) <= CONFLICT_MAX_QUOTE_WORDS) {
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
      start: bestRestriction.start,
      end: bestRestriction.end,
      quote: bestRestriction.matchedText,
    },
    b: {
      sourceId,
      start: complexSpan.start,
      end: complexSpan.end,
      quote: complexSpan.matchedText,
    },
    reason: clampReason(
      `States a scope limit ("${shortenQuoteToWords(bestRestriction.matchedText, 6)}") alongside ${hits
        .slice(0, 3)
        .map((h) => h.group)
        .join(', ')}.`
    ),
  });

  return results;
}

// ---------------------------------------------------------------------------
// Context-aware budget relationship reasoning
// ---------------------------------------------------------------------------

const CURRENCY_MAP: Array<{ pattern: RegExp; code: string }> = [
  { pattern: /₹|\binr\b|\brs\.?\b|\brupees?\b/i, code: 'INR' },
  { pattern: /\$|\busd\b|\bdollars?\b/i, code: 'USD' },
  { pattern: /€|\beur\b|\beuros?\b/i, code: 'EUR' },
  { pattern: /£|\bgbp\b|\bpounds?\b/i, code: 'GBP' },
  { pattern: /¥|\bjpy\b/i, code: 'JPY' },
  { pattern: /\baud\b/i, code: 'AUD' },
  { pattern: /\bcad\b/i, code: 'CAD' },
  { pattern: /\bsgd\b/i, code: 'SGD' },
];

const BUDGET_AMOUNT_PATTERN =
  /([$£€₹¥]\s*\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?|\b\d[\d,]*(?:\.\d+)?\s*(?:k|m|lakh|lakhs|cr|crore|usd|inr|eur|gbp|aud|cad|sgd|rs\.?|rupees?|dollars?|pounds?|euros?)\b|\b(?:rs\.?|inr|usd|eur|gbp|aud|cad|sgd)\s*\d[\d,]*(?:\.\d+)?(?:\s*[kKmM]|lakh|lakhs)?\b)/gi;

const TOTAL_BUDGET_PATTERN =
  /\b(?:total|overall|entire|whole|combined|all[-\s]?in(?:clusive)?|grand\s+total|full\s+project|complete\s+project)\b/i;

const CAP_BUDGET_PATTERN =
  /\b(?:limit|cap|capped\s+at|max(?:imum)?|ceiling|no\s+more\s+than|not\s+exceed|up\s+to|at\s+most)\b/i;

const OPTIONAL_BUDGET_PATTERN =
  /\b(?:optional|add[-\s]?on|addon|extra|additional|outside\s+(?:the\s+)?original|not\s+in\s+(?:the\s+)?original|separate(?:ly)?|nice\s+to\s+have|if\s+we\s+add|later\s+phase|future\s+phase|bonus|maybe|might)\b/i;

const RECURRING_BUDGET_PATTERN =
  /(?:\/\s*(?:mo|month|yr|year|annum)|\b(?:per\s+month|monthly|per\s+year|yearly|annual(?:ly)?|subscription|recurring|retainer|license|licensing|third[-\s]?party|transaction\s+fee|renewal|domain\s+renewal|hosting\s+fee|hosting\s+cost)\b)/i;

const HISTORICAL_BUDGET_PATTERN =
  /\b(?:previous(?:ly)?|last\s+year|old\s+(?:site|website)|spent\s+before|already\s+paid|earlier\s+paid|used\s+to\s+pay|currently\s+paying|paid\s+last)\b/i;

const BUDGET_SUBJECT_PATTERNS: Array<{ subject: string; pattern: RegExp }> = [
  { subject: 'website', pattern: /\b(?:website|site|web\s+build|web\s+dev(?:elopment)?|landing\s+page)\b/i },
  { subject: 'app', pattern: /\b(?:mobile\s+app|ios\s+app|android\s+app|web\s+app|\bapp\b)\b/i },
  { subject: 'design', pattern: /\b(?:design|ui\/?ux|wireframe|branding|visuals?)\b/i },
  { subject: 'development', pattern: /\b(?:development|dev|coding|build|backend|frontend)\b/i },
  { subject: 'video', pattern: /\b(?:video|intro\s+video|founder\s+video|animation|motion)\b/i },
  { subject: 'photography', pattern: /\b(?:photo(?:graphy|shoot|s)?|product\s+images?)\b/i },
  { subject: 'content', pattern: /\b(?:copy(?:writing)?|content|writing|blog)\b/i },
  { subject: 'seo', pattern: /\b(?:seo|search\s+engine)\b/i },
  { subject: 'marketing', pattern: /\b(?:marketing|ads|advertising|campaigns?|social\s+media|launch\s+ads?)\b/i },
  { subject: 'branding', pattern: /\b(?:logo|brand(?:ing)?|identity)\b/i },
  { subject: 'hosting', pattern: /\b(?:hosting|domain|server|ssl|cloud|infrastructure)\b/i },
  { subject: 'maintenance', pattern: /\b(?:maintenance|support|retainer|updates?)\b/i },
  { subject: 'store', pattern: /\b(?:e-?commerce|shopify|store|shop|payment\s+gateway)\b/i },
  { subject: 'phase 1', pattern: /\bphase\s*1|mvp\b/i },
  { subject: 'phase 2', pattern: /\bphase\s*2\b/i },
];

const BUDGET_RANGE_BEFORE_PATTERN = /\b(?:between|from)\s*$/i;
const BUDGET_RANGE_BETWEEN_PATTERN = /^\s*(?:-|–|—|to|and)\s*$/i;

function parseBudgetNumber(raw: string): number | null {
  const cleaned = raw.toLowerCase().replace(/,/g, '').trim();
  const numMatch = /(\d+(?:\.\d+)?)\s*(lakhs?|cr|crore|[km])?/.exec(cleaned);
  if (!numMatch) return null;
  let value = Number.parseFloat(numMatch[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const suffix = numMatch[2] ?? '';
  if (suffix === 'k') value *= 1_000;
  else if (suffix === 'm') value *= 1_000_000;
  else if (suffix === 'lakh' || suffix === 'lakhs') value *= 100_000;
  else if (suffix === 'cr' || suffix === 'crore') value *= 10_000_000;
  return Math.round(value);
}

function detectCurrency(raw: string): string | null {
  for (const entry of CURRENCY_MAP) {
    if (entry.pattern.test(raw)) return entry.code;
  }
  return null;
}

function extractBudgetSubject(localContext: string): string | null {
  for (const entry of BUDGET_SUBJECT_PATTERNS) {
    if (entry.pattern.test(localContext)) return entry.subject;
  }
  return null;
}

function classifyBudgetClauseRole(
  localContext: string,
  subject: string | null,
  hasTotalCue: boolean
): BudgetMention['role'] {
  if (HISTORICAL_BUDGET_PATTERN.test(localContext)) return 'historical';
  if (RECURRING_BUDGET_PATTERN.test(localContext)) return 'recurring';
  if (OPTIONAL_BUDGET_PATTERN.test(localContext)) return 'optional';
  if (hasTotalCue && !subject) return 'total';
  if (subject && !hasTotalCue) return 'sub_budget';
  if (subject && /\b(?:total|overall)\s+project\b/i.test(localContext) && !new RegExp(`\\b${subject}\\s+(?:budget|limit|cap)\\b`, 'i').test(localContext)) {
    return 'total';
  }
  if (subject && new RegExp(`\\b${subject}\\s+(?:budget|limit|cap|cost|spend)\\b`, 'i').test(localContext)) {
    return 'sub_budget';
  }
  if (hasTotalCue) return 'total';
  if (CAP_BUDGET_PATTERN.test(localContext)) return 'cap';
  return 'general';
}

function findBudgetContextSnippet(text: string, matchStart: number, matchEnd: number): {
  context: string;
  quoteSpan: LocatedConflictSpan;
} {
  const bounds = getClauseBounds(text, matchStart, matchEnd);
  // Also split on coordinating conjunctions when two amounts live in the same sentence
  // e.g. "Total project budget is ₹40,000, and website budget limit is ₹25,000"
  const subClauseRaw = bounds.clause;
  const relStart = matchStart - bounds.start;
  const relEnd = matchEnd - bounds.start;

  // Find nearest comma / "and" / "but" / "while" / "+" boundary around this match.
  const sepRegex =
    /(?:,\s+(?=(?:and|but|while|with|however|plus|for|the|website|site|video|design|dev|development|hosting|marketing|seo|photo|photography|content|branding|total|overall|project|app|store|optional)\b)|;\s*|\s*\+\s*|\s+\b(?:and|but|while|however|plus)\b\s+(?=(?:the\s+|a\s+|an\s+)?(?:website|site|video|design|dev|development|hosting|marketing|seo|photo|photography|content|branding|total|overall|project|app|store|optional|limit|cap|remaining)\b))/gi;
  let segStart = 0;
  let segEnd = subClauseRaw.length;
  let sm: RegExpExecArray | null;
  while ((sm = sepRegex.exec(subClauseRaw)) !== null) {
    const sEnd = sm.index + sm[0].length;
    if (sEnd <= relStart) segStart = sEnd;
    else if (sm.index >= relEnd && sm.index < segEnd) {
      segEnd = sm.index;
      break;
    }
  }

  const localSlice = subClauseRaw.slice(segStart, segEnd).trim();
  const context = localSlice.length >= 4 ? localSlice : subClauseRaw;
  const absStart = bounds.start + subClauseRaw.indexOf(context, segStart);
  const absEnd = absStart + context.length;

  const quoteSpan =
    countWords(context) <= CONFLICT_MAX_QUOTE_WORDS
      ? trimSpan(text, Math.max(0, absStart), Math.min(text.length, absEnd)) ?? trimSpan(text, matchStart, matchEnd)!
      : capSpanWords(text, Math.max(0, matchStart - 24), Math.min(text.length, matchEnd + 16), CONFLICT_MAX_QUOTE_WORDS) ??
        trimSpan(text, matchStart, matchEnd)!;

  return { context, quoteSpan };
}

export function analyzeBudgetMentions(text: string): BudgetMention[] {
  const mentions: BudgetMention[] = [];
  BUDGET_AMOUNT_PATTERN.lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = BUDGET_AMOUNT_PATTERN.exec(text)) !== null) {
    const raw = m[0];
    const start = m.index;
    const end = start + raw.length;
    const amount = parseBudgetNumber(raw);
    if (!amount) continue;

    // Ignore plain 4-digit years with no currency or budget keyword (e.g., 2027)
    const currency = detectCurrency(raw);
    const hasKM = /\d\s*(?:k|m|lakhs?|cr|crore)\b/i.test(raw);
    if (!currency && !hasKM) continue;

    // Ignore budget tiers listed as contact-form dropdown/select options (e.g., "Below ₹25,000, ₹25,000–₹50,000, Above ₹1,00,000").
    const enclosingClause = getClauseBounds(text, start, end).clause;
    if (
      /\b(?:offer\s+(?:these\s+)?options?|dropdown|select\s+options?|form\s+(?:field|option)|budget\s+options?|budgets?\s+(?:below|under|above|over))\b/i.test(
        enclosingClause
      ) ||
      (/\bbelow\s+[$£€₹¥]/i.test(enclosingClause) && /\babove\s+[$£€₹¥]/i.test(enclosingClause))
    ) {
      continue;
    }

    // Ignore payment-schedule installment tranches (e.g., "50% advance (₹37,500)", "50% final (₹37,500)", "deposit").
    if (
      /\b(?:advance(?:\s+payment)?|installments?|tranches?|deposit|down\s+payment|final\s+payment|milestone\s+payment|payment\s+terms?|50%|25%|30%|40%|60%|70%|75%)\b/i.test(
        enclosingClause
      ) &&
      !/\b(?:total\s+budget|approved\s+.*fee|development\s+fee)\b/i.test(enclosingClause)
    ) {
      continue;
    }

    const { context, quoteSpan } = findBudgetContextSnippet(text, start, end);
    const before = text.slice(Math.max(0, start - 14), start);
    const isRangeBefore = BUDGET_RANGE_BEFORE_PATTERN.test(before);
    const hasTotalCue = TOTAL_BUDGET_PATTERN.test(context);
    const subject = hasTotalCue && !/\b(?:website|video|design|dev|hosting|marketing|seo|photo|branding)\s+(?:budget|limit|cap|cost)\b/i.test(context)
      ? null
      : extractBudgetSubject(context);
    const role = classifyBudgetClauseRole(context, subject, hasTotalCue);

    // Check whether this mention connects directly to the previous mention as a numeric range ("₹25k to ₹40k")
    let isRangePart = isRangeBefore;
    if (mentions.length > 0) {
      const prev = mentions[mentions.length - 1];
      const between = text.slice(prev.span.end, start);
      const rawBetween = text.slice(
        Math.min(text.length, prev.span.end),
        Math.max(prev.span.end, start)
      );
      if (BUDGET_RANGE_BETWEEN_PATTERN.test(between) || BUDGET_RANGE_BETWEEN_PATTERN.test(rawBetween)) {
        prev.isRangePart = true;
        isRangePart = true;
      }
      // Also handle "between ₹25,000 and ₹40,000" where prev had span covering "between ..."
      if (/\bbetween\s+/i.test(text.slice(Math.max(0, start - 32), start)) && /\band\s*$/i.test(before)) {
        prev.isRangePart = true;
        isRangePart = true;
      }
    }

    mentions.push({
      amount,
      currency,
      role,
      subject,
      isRangePart,
      span: quoteSpan,
    });
  }

  return mentions;
}

function compareBudgetPair(a: BudgetMention, b: BudgetMention): PairRelationAssessment {
  if (a.amount === b.amount) {
    return { classification: 'compatible', reason: 'Both mentions refer to the same amount.' };
  }
  if (a.isRangePart && b.isRangePart) {
    return { classification: 'compatible', reason: 'These figures form a budget range.' };
  }
  if (a.role === 'historical' || b.role === 'historical') {
    return { classification: 'compatible', reason: 'One figure refers to past spending rather than this project.' };
  }
  if (a.role === 'recurring' || b.role === 'recurring') {
    if (a.role !== b.role) {
      return {
        classification: 'compatible',
        reason: 'One figure is a recurring or third-party cost and the other is a one-time budget.',
      };
    }
  }
  if (a.role === 'optional' || b.role === 'optional') {
    return {
      classification: 'scope_uncertainty',
      reason: 'An optional or out-of-scope expense should be confirmed separately from the agreed budget.',
      suggestedQuestion: 'Should the optional or additional item be quoted separately from the main budget?',
    };
  }
  if (a.currency && b.currency && a.currency !== b.currency) {
    return {
      classification: 'missing_decision',
      reason: `Amounts are given in different currencies (${a.currency} and ${b.currency}).`,
      suggestedQuestion: `Which currency (${a.currency} or ${b.currency}) should we use for the final quote?`,
    };
  }

  // Total vs. component sub-budget / cap
  const aIsTotal = a.role === 'total';
  const bIsTotal = b.role === 'total';
  const aIsSub = a.role === 'sub_budget' || (a.role === 'cap' && a.subject !== null);
  const bIsSub = b.role === 'sub_budget' || (b.role === 'cap' && b.subject !== null);

  if ((aIsTotal && bIsSub) || (bIsTotal && aIsSub)) {
    const total = aIsTotal ? a : b;
    const sub = aIsTotal ? b : a;
    if (sub.amount <= total.amount) {
      const remainder = total.amount - sub.amount;
      const currency = total.currency ?? sub.currency;
      const subLabel = sub.subject ?? 'this part';
      return {
        classification: 'compatible',
        reason:
          remainder > 0
            ? `The ${subLabel} limit fits inside the overall budget, leaving ${formatCurrencyAmount(remainder, currency)} unallocated.`
            : `The ${subLabel} limit uses the full overall budget.`,
        suggestedQuestion:
          remainder > 0
            ? `With ${formatCurrencyAmount(sub.amount, currency)} capped for the ${subLabel} out of ${formatCurrencyAmount(total.amount, currency)} total, how should the remaining ${formatCurrencyAmount(remainder, currency)} be allocated?`
            : undefined,
      };
    }
    return {
      classification: 'actual_conflict',
      reason: `The ${sub.subject ?? 'component'} budget (${formatCurrencyAmount(sub.amount, sub.currency)}) exceeds the stated total budget (${formatCurrencyAmount(total.amount, total.currency)}).`,
    };
  }

  // Two sub-budgets for different deliverables are compatible (checked against total separately).
  if (aIsSub && bIsSub && a.subject && b.subject && a.subject !== b.subject) {
    return {
      classification: 'compatible',
      reason: `These budgets apply to different parts of the project (${a.subject} and ${b.subject}).`,
    };
  }

  // A general budget plus a clearly scoped sub-budget where sub <= general is also compatible.
  if (
    ((a.role === 'general' && bIsSub) || (b.role === 'general' && aIsSub))
  ) {
    const overall = a.role === 'general' ? a : b;
    const sub = a.role === 'general' ? b : a;
    if (sub.amount <= overall.amount) {
      const remainder = overall.amount - sub.amount;
      const currency = overall.currency ?? sub.currency;
      return {
        classification: 'compatible',
        reason: `The ${sub.subject ?? 'item'} limit fits inside the larger budget figure.`,
        suggestedQuestion:
          remainder > 0
            ? `Does the ${formatCurrencyAmount(sub.amount, currency)} ${sub.subject ?? 'item'} limit sit inside the ${formatCurrencyAmount(overall.amount, currency)} budget, and what should the remaining ${formatCurrencyAmount(remainder, currency)} cover?`
            : undefined,
      };
    }
  }

  return {
    classification: 'actual_conflict',
    reason: 'Two conflicting budget figures apply to the same scope.',
  };
}

// ---------------------------------------------------------------------------
// Context-aware timeline / date relationship reasoning
// ---------------------------------------------------------------------------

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
  /\b(?:(?:live|launch(?:ing)?|ready|delivered|delivery|done|deadline|due|target|complet(?:e|ed|ion)|finish(?:ed)?|campaign|event|opening|starts?|begins?)\s+(?:by|on|before|for|from)?\s+)?(?:(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s*,?\s*(\d{4}))?|(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?|(\d{4})-(\d{2})-(\d{2}))\b/gi;

// Day-of-month commitments when paired with launch/delivery/deadline verbs (e.g. "launch on 10th ... launch on 20th").
const ORDINAL_COMMITMENT_PATTERN =
  /\b(?:live|launch(?:ing)?|ready|deliver(?:ed|y)?|done|deadline|due|go\s+live|changed\s+to|moved\s+to|shifted\s+to|complet(?:e|ed|ion)|finish(?:ed)?)\s+(?:by|on|before|to)?\s*(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/gi;

const EVENT_OR_CAMPAIGN_DATE_PATTERN =
  /\b(?:campaign|promo(?:tion)?|event|grand\s+opening|opening|ads?\s+(?:go\s+live|start|begin|run)|marketing\s+(?:starts?|begins?|launches?|campaign))\b/i;

const COMPLETION_DATE_PATTERN =
  /\b(?:complet(?:e|ed|ion)|finish(?:ed)?|deliver(?:ed|y)?|ready\s+(?:by|on)|handover|hand[-\s]?off|done\s+(?:by|on))\b/i;

const MILESTONE_DATE_PATTERN =
  /\b(?:draft|mockup|wireframe|prototype|first\s+version|v1|homepage\s+design|design(?:\s+hand[-\s]?off)?|ui\/?ux|frontend|backend|api|development|coding|integration|content\s+ready|copywriting|copy\s+by|photos?\s+by|images?\s+by|assets?\s+by|logo\s+by|review|approval|approve|sign[-\s]?off|kickoff|kick[-\s]?off|deposit|milestone|phase\s*1|beta|staging|demo|testing|qa|uat|soft\s+launch|feedback)\b/i;

const FINAL_DELIVERY_EXPLICIT_PATTERN =
  /\b(?:final\s+launch|final\s+delivery|hard\s+deadline|go\s+live|live\s+(?:on|by)|launch\s+(?:date|on|by)|final\s+date)\b/i;

const TENTATIVE_DATE_PATTERN =
  /\b(?:ideally|hopefully|prefer(?:red|ably)?|maybe|might|could|tentative(?:ly)?|rough(?:ly)?|approx(?:imate(?:ly)?)?|aim(?:ing)?\s+for|around|if\s+possible|suggest(?:ed)?|would\s+be\s+nice|flexible|not\s+fixed|target)\b/i;

const FINAL_DATE_PATTERN =
  /\b(?:deadline|hard\s+deadline|final|fixed\s+(?:date|delivery|deadline)|must|launch|go\s+live|live\s+(?:on|by)|deliver(?:ed|y)?|due\s+(?:on|by)|changed\s+to|moved\s+to|shifted\s+to|pushed\s+to|complet(?:e|ed|ion)|finish(?:ed)?|ready\s+(?:by|on)|campaign|event|promo(?:tion)?|opening|ship(?:ping|ped)?)\b/i;

const DATE_PHASE_PATTERNS: Array<{ phase: string; pattern: RegExp }> = [
  { phase: 'campaign', pattern: EVENT_OR_CAMPAIGN_DATE_PATTERN },
  { phase: 'wireframes', pattern: /\b(?:wireframes?|sitemap)\b/i },
  { phase: 'mockup', pattern: /\b(?:mockups?|prototypes?|first\s+version)\b/i },
  { phase: 'design_preview', pattern: /\b(?:initial\s+design|design\s+preview|first\s+draft|draft)\b/i },
  { phase: 'design_approval', pattern: /\b(?:design\s+approval|final\s+design|sign[-\s]?off|approval|approve)\b/i },
  { phase: 'design', pattern: /\b(?:design|ui\/?ux|visuals?|branding)\b/i },
  { phase: 'frontend', pattern: /\b(?:front[-\s]?end)\b/i },
  { phase: 'backend', pattern: /\b(?:back[-\s]?end|api|database|server)\b/i },
  { phase: 'development', pattern: /\b(?:development|coding|build|integration|implementation)\b/i },
  { phase: 'content', pattern: /\b(?:copywriting|copy|content|text|articles?)\b/i },
  { phase: 'assets', pattern: /\b(?:photos?|images?|logo|brand\s+assets?|assets?|videos?)\b/i },
  { phase: 'qa', pattern: /\b(?:qa|uat|testing|beta|staging|demo|review|bug\s+fixes?)\b/i },
  { phase: 'phase1', pattern: /\b(?:phase\s*1|mvp|soft\s+launch)\b/i },
];

function classifyDatePhase(localClause: string): string {
  for (const entry of DATE_PHASE_PATTERNS) {
    if (entry.pattern.test(localClause)) return entry.phase;
  }
  return 'final_delivery';
}

function getLocalDateClause(text: string, start: number, end: number): string {
  const bounds = getClauseBounds(text, start, end);
  // Split at commas and coordinating transitions ("and", "but", "while") so
  // "campaign starts on 15 January, but website completed by 20 January" keeps distinct roles/kinds.
  const relStart = start - bounds.start;
  const relEnd = end - bounds.start;
  const clauseText = text.slice(bounds.start, bounds.end);
  const splitRegex = /(?:,\s+|\s+(?:but|while|whereas|and|yet)\s+)/gi;
  let segStart = 0;
  let sm: RegExpExecArray | null;
  while ((sm = splitRegex.exec(clauseText)) !== null) {
    const segEnd = sm.index;
    if (relStart >= segStart && relEnd <= segEnd) {
      return clauseText.slice(segStart, segEnd).trim();
    }
    segStart = sm.index + sm[0].length;
  }
  return clauseText.slice(segStart).trim();
}

function classifyDateRole(localClause: string): DateMention['role'] {
  if (
    MILESTONE_DATE_PATTERN.test(localClause) &&
    !EVENT_OR_CAMPAIGN_DATE_PATTERN.test(localClause) &&
    !FINAL_DELIVERY_EXPLICIT_PATTERN.test(localClause)
  ) {
    return 'milestone';
  }
  if (TENTATIVE_DATE_PATTERN.test(localClause)) return 'tentative';
  if (EVENT_OR_CAMPAIGN_DATE_PATTERN.test(localClause)) return 'final';
  if (FINAL_DATE_PATTERN.test(localClause)) return 'final';
  return 'tentative';
}

function classifyDateKind(localClause: string): DateMention['kind'] {
  if (EVENT_OR_CAMPAIGN_DATE_PATTERN.test(localClause)) return 'campaign';
  if (COMPLETION_DATE_PATTERN.test(localClause)) return 'completion';
  return 'general';
}

export function analyzeDateMentions(text: string): DateMention[] {
  const dates: DateMention[] = [];

  const pushDate = (
    key: string,
    start: number,
    end: number,
    dayOrdinal: number | null,
    year: number | null
  ) => {
    const localClause = getLocalDateClause(text, start, end);
    const fullClause = getClauseBounds(text, start, end).clause;
    // Inherit event/completion cues from the enclosing window when the local slice is just the bare date.
    const roleSource =
      localClause.split(/\s+/).length <= 3 && !FINAL_DATE_PATTERN.test(localClause)
        ? fullClause
        : localClause;
    const role = classifyDateRole(roleSource);
    const kind = classifyDateKind(roleSource);
    const phase = classifyDatePhase(roleSource);
    const before = text.slice(Math.max(0, start - 14), start);
    const isRangePart = BUDGET_RANGE_BEFORE_PATTERN.test(before);
    const span = capSpanWords(text, start, end, CONFLICT_MAX_QUOTE_WORDS);
    if (!span) return;
    if (dates.some((d) => overlaps(d.span.start, d.span.end, span.start, span.end))) return;
    if (dates.length > 0) {
      const prev = dates[dates.length - 1];
      const between = text.slice(prev.span.end, start);
      if (BUDGET_RANGE_BETWEEN_PATTERN.test(between)) {
        prev.isRangePart = true;
      }
    }
    dates.push({ key, role, kind, phase, dayOrdinal, year, isRangePart, span });
  };

  DATE_VALUE_PATTERN.lastIndex = 0;
  let dm: RegExpExecArray | null;
  while ((dm = DATE_VALUE_PATTERN.exec(text)) !== null) {
    let key = '';
    let dayOrdinal: number | null = null;
    let yearNum: number | null = null;
    if (dm[1] && dm[2]) {
      const day = Number.parseInt(dm[1], 10);
      const month = MONTH_MAP[dm[2].toLowerCase()];
      const year = dm[3] ?? '';
      if (day >= 1 && day <= 31 && month) {
        key = `${year}-${month}-${day}`;
        dayOrdinal = month * 100 + day;
        yearNum = year ? Number.parseInt(year, 10) : null;
      }
    } else if (dm[4] && dm[5]) {
      const month = MONTH_MAP[dm[4].toLowerCase()];
      const day = Number.parseInt(dm[5], 10);
      const year = dm[6] ?? '';
      if (day >= 1 && day <= 31 && month) {
        key = `${year}-${month}-${day}`;
        dayOrdinal = month * 100 + day;
        yearNum = year ? Number.parseInt(year, 10) : null;
      }
    } else if (dm[7] && dm[8] && dm[9]) {
      const y = Number.parseInt(dm[7], 10);
      const m = Number.parseInt(dm[8], 10);
      const d = Number.parseInt(dm[9], 10);
      key = `${dm[7]}-${m}-${d}`;
      dayOrdinal = m * 100 + d;
      yearNum = y;
    }
    if (!key) continue;
    pushDate(key, dm.index, dm.index + dm[0].length, dayOrdinal, yearNum);
  }

  ORDINAL_COMMITMENT_PATTERN.lastIndex = 0;
  let om: RegExpExecArray | null;
  while ((om = ORDINAL_COMMITMENT_PATTERN.exec(text)) !== null) {
    const day = Number.parseInt(om[1], 10);
    if (!Number.isFinite(day) || day < 1 || day > 31) continue;
    // Skip ordinals that are already part of a full date match like "launch on 10th January"
    const alreadyCovered = dates.some((d) => overlaps(d.span.start, d.span.end, om!.index, om!.index + om![0].length));
    if (alreadyCovered) continue;
    pushDate(`day-${day}`, om.index, om.index + om[0].length, day, null);
  }

  return dates;
}

function compareDateOrder(a: DateMention, b: DateMention): number | null {
  if (a.dayOrdinal === null || b.dayOrdinal === null) return null;
  if (a.year !== null && b.year !== null && a.year !== b.year) {
    return a.year - b.year;
  }
  return a.dayOrdinal - b.dayOrdinal;
}

function hasConcreteCalendarDate(clause: string): boolean {
  if (/\b(?:soon|later|shortly|eventually|tbd|to\s+be\s+confirmed|tbc|next\s+week)\b/i.test(clause)) {
    return false;
  }
  const dates = analyzeDateMentions(clause);
  return dates.some((d) => d.dayOrdinal !== null && !d.key.startsWith('day-'));
}

function compareDatePair(a: DateMention, b: DateMention): PairRelationAssessment {
  if (
    a.key === b.key ||
    (a.dayOrdinal !== null &&
      b.dayOrdinal !== null &&
      !a.key.startsWith('day-') &&
      !b.key.startsWith('day-') &&
      a.dayOrdinal === b.dayOrdinal &&
      (a.year === null || b.year === null))
  ) {
    return { classification: 'compatible', reason: 'Both mentions refer to the same date.' };
  }
  if (a.isRangePart && b.isRangePart) {
    return { classification: 'compatible', reason: 'These dates form a delivery window.' };
  }
  // Campaign/event date vs completion/delivery date: conflict only if campaign begins before completion.
  if (
    (a.kind === 'campaign' && b.kind === 'completion') ||
    (a.kind === 'completion' && b.kind === 'campaign')
  ) {
    const campaign = a.kind === 'campaign' ? a : b;
    const completion = a.kind === 'completion' ? a : b;
    const cmp = compareDateOrder(campaign, completion);
    if (cmp !== null && cmp < 0) {
      return {
        classification: 'actual_conflict',
        reason: 'The campaign or event date falls before the stated completion date, so work would not be ready in time.',
      };
    }
    if (cmp !== null && cmp >= 0) {
      return {
        classification: 'compatible',
        reason: 'The completion date is on or before the campaign or event date.',
      };
    }
  }
  // Separate interim milestones (e.g., wireframes vs design vs development vs launch) are compatible unless a milestone falls after final launch.
  if (a.role === 'milestone' || b.role === 'milestone') {
    if (a.phase !== b.phase) {
      const milestone = a.role === 'milestone' ? a : b;
      const other = a.role === 'milestone' ? b : a;
      if (other.phase === 'final_delivery' && other.role === 'final') {
        const cmp = compareDateOrder(milestone, other);
        if (cmp !== null && cmp > 0) {
          return {
            classification: 'actual_conflict',
            reason: `The ${milestone.phase} milestone falls after the final launch or delivery date.`,
          };
        }
      }
      return {
        classification: 'compatible',
        reason: 'These dates belong to separate project milestones or deliverables.',
      };
    }
  }
  if (a.role === 'tentative' && b.role === 'tentative') {
    return {
      classification: 'missing_decision',
      reason: 'Multiple suggested dates appear without a confirmed final deadline.',
      suggestedQuestion: 'Which date should be treated as the confirmed delivery deadline?',
    };
  }
  if (a.role === 'tentative' || b.role === 'tentative') {
    return {
      classification: 'missing_decision',
      reason: 'One date reads as a suggestion or preference rather than a confirmed deadline.',
      suggestedQuestion: 'Should we plan for the suggested date or the firmer deadline stated here?',
    };
  }
  return {
    classification: 'actual_conflict',
    reason: 'Two different final delivery or launch dates appear without confirming which one holds.',
  };
}

// ---------------------------------------------------------------------------
// Context-aware value conflict detection
// ---------------------------------------------------------------------------

const PAGE_COUNT_PATTERN = /\b(\d{1,3})\s*(?:-|\s)?pages?\b/gi;
const PAGE_RANGE_PATTERN = /\b\d{1,3}\s*(?:-|–|to)\s*\d{1,3}\s*pages?\b/i;

function detectValueConflicts(text: string, sourceId: string): RawConflictCandidate[] {
  const results: RawConflictCandidate[] = [];

  // 1. Conflicting final dates
  const dates = analyzeDateMentions(text);
  for (let i = 0; i < dates.length; i++) {
    let found = false;
    for (let j = i + 1; j < dates.length; j++) {
      if (dates[i].key === dates[j].key) continue;
      const assessment = compareDatePair(dates[i], dates[j]);
      if (assessment.classification === 'actual_conflict') {
        results.push({
          kind: 'value',
          topic: 'timeline',
          a: { sourceId, ...dates[i].span, quote: dates[i].span.matchedText },
          b: { sourceId, ...dates[j].span, quote: dates[j].span.matchedText },
          reason: clampReason(assessment.reason),
        });
        found = true;
        break;
      }
    }
    if (found) break;
  }

  // 2. Context-aware budget conflicts (sub-budget <= total is COMPATIBLE, never a conflict)
  const budgets = analyzeBudgetMentions(text);
  const distinctTotals = budgets.filter((b) => b.role === 'total' && !b.isRangePart);
  const subs = budgets.filter(
    (b) => (b.role === 'sub_budget' || (b.role === 'cap' && b.subject !== null)) && !b.isRangePart
  );

  // Pairwise budget conflict checks
  let budgetConflictAdded = false;
  for (let i = 0; i < budgets.length && !budgetConflictAdded; i++) {
    for (let j = i + 1; j < budgets.length; j++) {
      if (budgets[i].amount === budgets[j].amount) continue;
      const assessment = compareBudgetPair(budgets[i], budgets[j]);
      if (assessment.classification === 'actual_conflict') {
        results.push({
          kind: 'value',
          topic: 'budget',
          a: { sourceId, ...budgets[i].span, quote: budgets[i].span.matchedText },
          b: { sourceId, ...budgets[j].span, quote: budgets[j].span.matchedText },
          reason: clampReason(assessment.reason),
        });
        budgetConflictAdded = true;
        break;
      }
    }
  }

  // Also check if distinct non-overlapping deliverable sub-budgets exceed an explicit total budget
  if (!budgetConflictAdded && distinctTotals.length > 0 && subs.length >= 2) {
    const total = distinctTotals[0];
    const bySubject = new Map<string, BudgetMention>();
    for (const sub of subs) {
      if (!sub.subject) continue;
      if (total.currency && sub.currency && total.currency !== sub.currency) continue;
      if (!bySubject.has(sub.subject)) bySubject.set(sub.subject, sub);
    }
    if (bySubject.size >= 2) {
      const sum = Array.from(bySubject.values()).reduce((acc, s) => acc + s.amount, 0);
      if (sum > total.amount) {
        const subItems = Array.from(bySubject.values());
        results.push({
          kind: 'value',
          topic: 'budget',
          a: { sourceId, ...total.span, quote: total.span.matchedText },
          b: {
            sourceId,
            start: Math.min(subItems[0].span.start, subItems[1].span.start),
            end: Math.max(subItems[0].span.end, subItems[1].span.end),
            quote:
              countWords(
                text.slice(
                  Math.min(subItems[0].span.start, subItems[1].span.start),
                  Math.max(subItems[0].span.end, subItems[1].span.end)
                )
              ) <= CONFLICT_MAX_QUOTE_WORDS
                ? text
                    .slice(
                      Math.min(subItems[0].span.start, subItems[1].span.start),
                      Math.max(subItems[0].span.end, subItems[1].span.end)
                    )
                    .trim()
                : subItems[0].span.matchedText,
          },
          reason: clampReason(
            `Component budgets total ${formatCurrencyAmount(sum, total.currency)}, exceeding the ${formatCurrencyAmount(total.amount, total.currency)} total budget.`
          ),
        });
      }
    }
  }

  // 3. Conflicting page counts (skip ranges, historical counts, and separate deliverables like brochure/PDF)
  const pageCounts: Array<{ count: number; span: LocatedConflictSpan; subject: string }> = [];
  PAGE_COUNT_PATTERN.lastIndex = 0;
  let pm: RegExpExecArray | null;
  while ((pm = PAGE_COUNT_PATTERN.exec(text)) !== null) {
    const bounds = getClauseBounds(text, pm.index, pm.index + pm[0].length);
    if (PAGE_RANGE_PATTERN.test(bounds.clause)) continue;
    if (/\b(?:currently|existing|old|previous|right\s+now|used\s+to)\b/i.test(bounds.clause)) continue;
    const count = Number.parseInt(pm[1], 10);
    if (!Number.isFinite(count) || count <= 0 || count > 500) continue;
    const after = text.slice(pm.index, Math.min(text.length, pm.index + pm[0].length + 20)).toLowerCase();
    const subject = /\b(brochure|pdf|deck|guide|flyer|document|doc|report|ebook)\b/.test(after)
      ? 'document'
      : 'website';
    const span = capSpanWords(text, pm.index, pm.index + pm[0].length, CONFLICT_MAX_QUOTE_WORDS);
    if (!span) continue;
    if (!pageCounts.some((p) => p.count === count && p.subject === subject)) {
      pageCounts.push({ count, span, subject });
    }
  }
  const websitePageCounts = pageCounts.filter((p) => p.subject === 'website');
  if (websitePageCounts.length >= 2) {
    results.push({
      kind: 'value',
      topic: 'pages',
      a: { sourceId, ...websitePageCounts[0].span, quote: websitePageCounts[0].span.matchedText },
      b: { sourceId, ...websitePageCounts[1].span, quote: websitePageCounts[1].span.matchedText },
      reason: clampReason('Two different page counts appear for the website.'),
    });
  }

  return results;
}

// ---------------------------------------------------------------------------
// Exclusion conflicts (hard exclusions only — NOT "outside original scope")
// ---------------------------------------------------------------------------

const EXCLUSION_STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'for', 'with', 'to', 'of', 'in', 'on', 'at', 'by',
  'is', 'are', 'be', 'any', 'extra', 'more', 'just', 'only', 'need', 'needed', 'want',
  'please', 'really',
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

const FUTURE_POSSIBILITY_CUE_PATTERN =
  /\b(?:future(?:\s+(?:phase|version|release|enhancement|feature|idea|update|roadmap|addition))?|later\s+(?:phase|version|release|on|date)|phase\s*[2-9]|v[2-9]\b|next\s+(?:phase|version|release)|down\s+the\s+road|someday|eventually|roadmap|after\s+launch|post[-\s]?launch|in\s+the\s+future|maybe\s+(?:later|in\s+(?:the\s+)?future|phase\s*[2-9]))\b/i;

const ADDITIONAL_SCOPE_CUE_PATTERN =
  /\b(?:outside\s+(?:the\s+)?original|not\s+in\s+(?:the\s+)?original|not\s+discussed|additional\s+(?:request|scope|deliverable|feature|item|content)|potential(?:ly)?\s+add(?:itional)?|extra\s+(?:request|deliverable|feature|scope|content)|add[-\s]?on|bonus\s+(?:feature|item|deliverable)|also\s+asked\s+(?:about|for)|mentioned\s+separately)\b/i;

const SCOPE_UNCERTAINTY_CUE_PATTERN =
  /\b(?:outside\s+(?:the\s+)?original|not\s+in\s+(?:the\s+)?original|not\s+discussed|additional\s+(?:request|scope|deliverable|feature|item|content)|potential(?:ly)?\s+add(?:itional)?|extra\s+(?:request|deliverable|feature|scope|content)|add[-\s]?on|bonus\s+(?:feature|item|deliverable)|might\s+(?:also\s+)?(?:want|need|add)|maybe\s+(?:add|include|later)|considering\s+(?:adding|including)?|thinking\s+about|exploring|possibly|if\s+budget\s+allows|if\s+possible|could\s+also|would\s+like\s+to\s+also|asked\s+about|proposed\b|tentative(?:ly)?\s+(?:feature|scope|request|addition)|pending\s+approval|optional(?:ly)?|later\s+phase|future(?:\s+(?:phase|version|release|enhancement|feature|idea|update|roadmap|addition))?|phase\s*[2-9]|v[2-9]\b|down\s+the\s+road|someday|after\s+launch|post[-\s]?launch|in\s+the\s+future|not\s+yet\s+approved|not\s+(?:yet\s+)?finalized|not\s+(?:yet\s+)?agreed|if\s+time\s+permits|nice\s+to\s+have|unlimited\s+revisions?|endless\s+(?:revisions?|tweaks?|changes?)|no\s+limit\s+on\s+revisions?)\b/i;

const COST_OR_OWNERSHIP_CUE_PATTERN =
  /\b(?:cost|price|fee|hosting|domain|server|ssl|third[-\s]?party|owner(?:ship)?|who\s+(?:owns?|pays?|manages?|handles?|will\s+(?:own|pay|manage|handle|cover|purchase|buy))|account\s+(?:owner|ownership|holder)|not\s+(?:yet\s+)?arranged|hasn['’]?t\s+been\s+arranged)\b/i;

const MISSING_DECISION_CUE_PATTERN =
  /\b(?:undecided|not\s+decided|haven['’]?t\s+decided|still\s+deciding|deciding\s+between|choosing\s+between|tbd|to\s+be\s+decided|to\s+be\s+confirmed|tbc|not\s+(?:yet\s+)?confirmed|not\s+sure\s+(?:whether|if|which|who|what)|not\s+clear\s+(?:who|which|whether|if|what)|still\s+figuring\s+out|comparing\s+\w+\s+(?:and|vs\.?|or)|not\s+(?:yet\s+)?arranged|hasn['’]?t\s+been\s+arranged|who\s+(?:owns?|pays?|manages?|handles?|will\s+(?:own|pay|manage|handle|cover|purchase|buy))|ownership\s+(?:is\s+)?(?:unclear|unconfirmed|not\s+(?:confirmed|decided|agreed|clear)|tbd))\b/i;

const PAYMENT_PROVIDER_CHOICE_PATTERN =
  /\b(?:razorpay|cashfree|stripe|paypal|phonepe|paytm|upi|square|ccavenue|payu|instamojo|mollie|adyen)\b/i;

// Match known tech/platform/payment alternatives OR genuine case-sensitive proper nouns joined by or/vs.
// (Previously /i caused "[A-Z]..." to match lowercase words like "panel or CMS" in "no admin panel or CMS".)
const TECH_OPTION_TOKEN =
  '(?:[sS]hopify|[wW]ord[pP]ress|[wW]ebflow|[wW]ix|[sS]quarespace|[rR]azorpay|[cC]ashfree|[sS]tripe|[pP]ay[pP]al|[pP]hone[pP]e|[pP]aytm|UPI|upi|[vV]ercel|[nN]etlify|AWS|aws|[rR]eact|[nN]ext\\.?js|[nN]ode\\.?js|[pP]ostgre[sS][qQ][lL]|[mM]y[sS][qQ][lL]|[mM]ongoDB|[fF]irebase|[sS]upabase)';

const OR_CHOICE_PATTERN = new RegExp(
  `\\b(?:either\\s+)?(${TECH_OPTION_TOKEN})\\s+(?:or|vs\\.?|versus)\\s+(${TECH_OPTION_TOKEN})\\b`
);

const RESOLVED_DECISION_PATTERN =
  /\b(?:decided\s+(?:on|to\s+(?:use|go\s+with|build\s+(?:with|on)|pick|select))|chose\b|chosen\b|selected\b|settled\s+on\b|going\s+with\b|picked\b|confirmed\s+(?:as|we(?:'ll|\s+will)\s+use)\b|instead\s+of\b|rather\s+than\b|ruled\s+out\b|previously\s+considered\b|used\s+to\s+consider\b)\b/i;

const ACTIVE_UNDECIDED_CUE_PATTERN =
  /\b(?:undecided|not\s+decided|haven['’]?t\s+decided|still\s+deciding|deciding\s+between|choosing\s+between|tbd|to\s+be\s+decided|tbc|not\s+sure\s+(?:whether|if|which|who|what)|still\s+figuring\s+out|comparing)\b/i;

const EXPLICIT_EXCLUSION_CLAUSE_PATTERN =
  /\b(?:no\s+(?:admin(?:\s+panel)?|cms|backend|login|accounts?|blog|chat|dashboard)\b|do\s+not\s+(?:need|want|include)|don['’]?t\s+(?:need|want|include)|not\s+needed\b|not\s+required\b|out\s+of\s+scope\b|exclud(?:e|ed|ing)\b|without\s+(?:an?\s+)?(?:admin|cms|backend|login|accounts?|blog|chat|dashboard))\b/i;

const MAINTENANCE_RESPONSIBILITY_PATTERN =
  /\b(?:will\s+(?:handle|manage|take\s+care\s+of|maintain|run)|handles?|manages?|responsible\s+for)\s+[^.!?\n;]{0,50}\b(?:updates?|backups?|maintenance|fixes|support|bugs?)\b/i;

const DEPENDENCY_CUE_PATTERN =
  /\b(?:will\s+(?:be\s+)?(?:provided|shared|sent|supplied|delivered)(?:\s+(?:later|soon|next\s+week|separately|shortly|once\b|by\s+(?:us|me|the\s+client|our\s+team|their\s+team)))?|we['’]?ll\s+(?:send|share|provide|supply)|i['’]?ll\s+(?:send|share|provide|supply)|to\s+be\s+(?:provided|supplied|shared|sent)(?:\s+(?:later|by\s+(?:the\s+)?client|separately))?|pending\s+(?:from|on)\s+(?:our|the\s+client|client|their)\s*(?:side|team)?|waiting\s+(?:for|on)\s+(?:the\s+)?(?:client|content|copy|photos?|images?|bios?|biograph(?:y|ies)|assets?|logo|access|credentials|materials?|videos?)|awaiting\s+(?:the\s+)?(?:client|content|copy|photos?|images?|bios?|biograph(?:y|ies)|assets?|logo|access|credentials|materials?|videos?)|still\s+(?:collecting|gathering|preparing|finalizing|writing)\b|not\s+yet\s+ready|haven['’]?t\s+(?:sent|shared|provided|supplied)|hasn['’]?t\s+(?:sent|shared|provided|supplied)|to\s+follow\b|depends?\s+on\s+(?:the\s+)?(?:client|our|their|receiving|getting))\b/i;

const APPROVAL_DEPENDENCY_CUE_PATTERN =
  /\b(?:approv(?:e|al|ed)\s+[^.!?\n;]{1,50}\s+before\s+|sign[-\s]?off\s+[^.!?\n;]{1,50}\s+before\s+|before\s+(?:proceeding|moving\s+(?:forward|on)|building|starting|the\s+full\s+design|full\s+design|development)|only\s+(?:proceed|continue|start)\s+(?:after|once)\s+(?:approval|approved|sign[-\s]?off)|once\s+[^.!?\n;]{1,35}\s+(?:is\s+)?approved)\b/i;

const CONSTRAINT_ONLY_PATTERN =
  /\b(?:completed?\s+(?:within|by|before|on)|finished?\s+(?:within|by|before|on)|delivered?\s+(?:within|by|before|on)|within\s+(?:the\s+)?(?:agreed\s+)?(?:deadline|timeline|schedule|budget|limit|cap)|agreed\s+deadline|fixed\s+(?:deadline|delivery|date|timeline|budget)|hard\s+deadline|target\s+(?:date|launch|deadline)|launch\s+(?:date|deadline)|budget\s+(?:limit|cap)|spending\s+(?:limit|cap)|quality\s+(?:expectation|standard)|high\s+quality|fast\s+loading|mobile[-\s]?friendly|responsive\s+design)\b/i;

const REVISION_LIMIT_PATTERN =
  /\b(?:unlimited\s+revisions?|endless\s+(?:revisions?|tweaks?|changes?)|no\s+limit\s+on\s+revisions?|unlimited\s+(?:edits?|rounds?|changes?))\b/i;

export function isRevisionLimitPhrase(text: string): boolean {
  return REVISION_LIMIT_PATTERN.test(text);
}

/**
 * Returns true when a quote expresses only a project constraint (deadline,
 * budget limit, or quality expectation) and must never be framed as an
 * additional or separately priced deliverable.
 */
export function isConstraintOnlyQuote(quote: string): boolean {
  const cleaned = quote.trim();
  if (!cleaned) return false;
  if (isRevisionLimitPhrase(cleaned)) return false;
  if (ADDITIONAL_SCOPE_CUE_PATTERN.test(cleaned) || FUTURE_POSSIBILITY_CUE_PATTERN.test(cleaned)) {
    return false;
  }
  return CONSTRAINT_ONLY_PATTERN.test(cleaned);
}

function findPositiveMatchForStems(
  text: string,
  stems: string[],
  searchFromIndex: number
): LocatedConflictSpan | null {
  if (stems.length === 0) return null;
  const tail = text.slice(searchFromIndex);
  const clauseRegex = /[^.!?\n;]+/g;
  let cm: RegExpExecArray | null;
  while ((cm = clauseRegex.exec(tail)) !== null) {
    const clause = cm[0];
    const clauseStart = searchFromIndex + cm.index;
    const lowerClause = clause.toLowerCase();
    if (/\b(?:no|without|exclude|excluding|skip|don['’]?t\s+(?:want|need|include))\b/i.test(lowerClause)) {
      continue;
    }
    if (SCOPE_UNCERTAINTY_CUE_PATTERN.test(lowerClause)) {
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

    const wantsIt =
      /\b(?:should|need|needs|want|wants|include|add|must|enable|allow|let|actually|please|with)\b/i.test(
        lowerClause
      );
    if (!wantsIt && matchedPositions.length < 2) continue;

    const minPos = Math.min(...matchedPositions.map((p) => p.index));
    const maxPos = Math.max(...matchedPositions.map((p) => p.end));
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

function inferClauseTopic(clause: string): DecisionTopic {
  const lower = clause.toLowerCase();
  if (/\b(?:approv|sign[-\s]?off)\b/.test(lower)) return 'approval';
  if (/\b(?:host|hosting|domain|server|ssl|cloud|vercel|netlify|aws)\b/.test(lower)) return 'hosting';
  if (/\b(?:budget|cost|price|fee|rupee|inr|usd|\$|₹|€|£)\b/.test(lower)) return 'budget';
  if (/\b(?:launch|deadline|delivery|deliver|revision|timeline|date|campaign)\b/.test(lower)) return 'timeline';
  if (/\b(?:photo|image|logo|video|shorts?|reel|brand|asset|illustration)\b/.test(lower)) return 'assets';
  if (/\b(?:copywriting|copywriter|copy|text|content|article|blog\s+post|bio|bios|biograph(?:y|ies)|profile)\b/.test(lower)) return 'content';
  if (/\b(?:maint|maintenance|support\s+plan|backup)\b/.test(lower)) return 'maintenance';
  if (/\b(?:page|screen|sitemap)\b/.test(lower)) return 'pages';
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

    if (
      stems.length === 1 &&
      /^(problem|worry|worries|issue|preference|idea|rush|hurry|budget|date|deadline|info|detail)$/.test(stems[0])
    ) {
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

// ---------------------------------------------------------------------------
// Shared statement & pair classification helpers
// ---------------------------------------------------------------------------

/**
 * Classifies a single requirement clause when it represents a non-conflict
 * uncertainty (missing decision, scope uncertainty, dependency, or approval dependency).
 */
export function classifyStatement(
  clause: string
): Exclude<UncertaintyClassification, 'actual_conflict' | 'compatible'> | null {
  const trimmed = clause.trim();
  if (!trimmed) return null;
  if (APPROVAL_DEPENDENCY_CUE_PATTERN.test(trimmed)) return 'approval_dependency';
  // Negated final confirmation statements (e.g., "There are no pending decisions, optional features, or conflicting requirements").
  if (
    /\bthere\s+(?:are|is)\s+no\b[^.!?\n;]*\b(?:pending|missing|unconfirmed|unresolved|optional|conflicting|open)\b/i.test(
      trimmed
    )
  ) {
    return null;
  }
  // Explicitly excluded features (e.g., "No admin panel is needed", "Exclude the admin panel") must not raise uncertainty questions.
  if (EXPLICIT_EXCLUSION_CLAUSE_PATTERN.test(trimmed)) return null;
  // Confirmed post-launch maintenance ownership (e.g., "After launch, our internal IT staff will handle ongoing updates and backups").
  if (
    MAINTENANCE_RESPONSIBILITY_PATTERN.test(trimmed) &&
    !ACTIVE_UNDECIDED_CUE_PATTERN.test(trimmed) &&
    !/\b(?:maybe|might|could|not\s+(?:yet\s+)?confirmed|unclear)\b/i.test(trimmed)
  ) {
    return null;
  }
  if (DEPENDENCY_CUE_PATTERN.test(trimmed)) {
    // Confirmed scheduled handoff/asset delivery with a concrete calendar date is NOT an unresolved timing dependency.
    if (hasConcreteCalendarDate(trimmed)) return null;
    return 'dependency';
  }
  // Check explicit revision limits, future possibilities, and additional scope first.
  if (isRevisionLimitPhrase(trimmed)) return 'scope_uncertainty';
  if (FUTURE_POSSIBILITY_CUE_PATTERN.test(trimmed)) return 'scope_uncertainty';
  if (ADDITIONAL_SCOPE_CUE_PATTERN.test(trimmed)) return 'scope_uncertainty';
  // Cost, hosting, domain, ownership, and explicit A-vs-B choices are missing decisions.
  if (COST_OR_OWNERSHIP_CUE_PATTERN.test(trimmed) && MISSING_DECISION_CUE_PATTERN.test(trimmed)) {
    return 'missing_decision';
  }
  // Resolved past-tense decisions (e.g., "previously considered WordPress or Webflow, and we decided to go with Webflow") are confirmed, not undecided.
  if (RESOLVED_DECISION_PATTERN.test(trimmed) && !ACTIVE_UNDECIDED_CUE_PATTERN.test(trimmed)) {
    return null;
  }
  if (OR_CHOICE_PATTERN.test(trimmed) && /\b(?:or|vs\.?|versus|not\s+sure|decide|between|either|which|maybe|tbd|option|choose|prefer)\b/i.test(trimmed)) {
    return 'missing_decision';
  }
  if (SCOPE_UNCERTAINTY_CUE_PATTERN.test(trimmed)) return 'scope_uncertainty';
  // Feature/deliverable clauses marked "not confirmed yet" represent unconfirmed scope rather than a provider decision.
  if (
    /\bnot\s+(?:yet\s+)?confirmed\b/i.test(trimmed) &&
    !COST_OR_OWNERSHIP_CUE_PATTERN.test(trimmed) &&
    /\b(?:dashboard|reminders?|whatsapp|sms|email|portal|booking|calendar|calculator|chat|analytics|integration|automation|feature|module|app|video|shorts?|reels?)\b/i.test(trimmed)
  ) {
    return 'scope_uncertainty';
  }
  if (MISSING_DECISION_CUE_PATTERN.test(trimmed)) return 'missing_decision';
  return null;
}

/**
 * Extracts structured, evidence-backed uncertainty signals (missing decisions,
 * scope uncertainties, dependencies, approval dependencies) from client text.
 * Never produces false conflict warnings.
 */
export function extractUncertaintySignals(text: string): UncertaintySignal[] {
  if (!text || text.trim().length < 8) return [];
  const signals: UncertaintySignal[] = [];
  const windows = getSentenceWindows(text);

  for (const w of windows) {
    const classification = classifyStatement(w.clause);
    if (!classification) continue;

    const quoteSpan = capSpanWords(text, w.start, w.end, CONFLICT_MAX_QUOTE_WORDS);
    if (!quoteSpan) continue;
    const lower = w.clause.toLowerCase();
    const topic = inferClauseTopic(w.clause);
    const shortQuote = shortenQuoteToWords(quoteSpan.matchedText, 8);

    if (classification === 'approval_dependency') {
      // Skip asking "How quickly can you share feedback?" when the brief already specifies a concrete turnaround window (e.g., "within 24 hours", "24-hour feedback").
      const enclosingSection = text.slice(Math.max(0, w.start - 40), Math.min(text.length, w.end + 120));
      if (
        /\b(?:within\s+\d+\s*(?:hours?|hrs?|business\s+days?|working\s+days?|days?)|\d+[-\s]?(?:hours?|hrs?|business\s+days?|working\s+days?|days?)\s+(?:feedback|turnaround|review|approval))\b/i.test(
          enclosingSection
        )
      ) {
        continue;
      }
      signals.push({
        classification,
        topic: 'approval',
        quote: quoteSpan.matchedText,
        start: quoteSpan.start,
        end: quoteSpan.end,
        priority: 2,
        reason: 'Work proceeds in stages waiting on client sign-off, not a contradiction.',
        question: 'How quickly can you share feedback and approval at this review stage so the schedule stays on track?',
      });
    } else if (classification === 'dependency') {
      signals.push({
        classification,
        topic,
        quote: quoteSpan.matchedText,
        start: quoteSpan.start,
        end: quoteSpan.end,
        priority: 2,
        reason: 'Client-supplied input arrives later as a schedule dependency, not a conflict.',
        question: `When do you expect to share the items mentioned ("${shortQuote}") so we can plan delivery dates around this dependency?`,
      });
    } else if (classification === 'scope_uncertainty') {
      // Never frame a pure constraint (deadline, budget limit, quality expectation) as a separately priced deliverable.
      if (isConstraintOnlyQuote(w.clause) && !isRevisionLimitPhrase(w.clause)) {
        continue;
      }
      const isUnlimitedRevisions = isRevisionLimitPhrase(lower);
      const isFuture = FUTURE_POSSIBILITY_CUE_PATTERN.test(w.clause);
      const isAdditional = ADDITIONAL_SCOPE_CUE_PATTERN.test(w.clause);
      signals.push({
        classification,
        topic: isUnlimitedRevisions ? 'definition of done' : topic,
        quote: quoteSpan.matchedText,
        start: quoteSpan.start,
        end: quoteSpan.end,
        priority: isFuture ? 3 : 1,
        reason: isUnlimitedRevisions
          ? 'Open-ended revisions create a delivery risk against a fixed deadline rather than a hard contradiction.'
          : isFuture
            ? 'This is mentioned as a future possibility, not confirmed scope for the initial release.'
            : isAdditional
              ? 'This appears to be potential additional scope outside the core request.'
              : 'It is unclear whether this requested feature or item is confirmed inside the agreed scope.',
        question: isUnlimitedRevisions
          ? 'How many revision rounds should be included so open-ended changes do not threaten the agreed delivery date?'
          : isFuture
            ? `Should "${shortQuote}" stay out of the initial build as a future phase, or be quoted separately now?`
            : isAdditional
              ? `Should "${shortQuote}" be treated as additional scope (quoted separately), or left out of this project?`
              : `Should "${shortQuote}" be included in the agreed initial scope, or left out for now?`,
      });
    } else if (classification === 'missing_decision') {
      const orMatch = OR_CHOICE_PATTERN.exec(w.clause);
      const isPaymentChoice = orMatch ? PAYMENT_PROVIDER_CHOICE_PATTERN.test(`${orMatch[1]} ${orMatch[2]}`) : false;
      const isHostingOwnershipOrCost =
        topic === 'hosting' &&
        /\b(?:cost|price|fee|pay|third[-\s]?party|own|owner|ownership|manage|account|arrange|who)\b/i.test(lower);
      const isCostUnconfirmed = /\b(?:cost|price|fee|hosting|domain|third[-\s]?party)\b/i.test(lower);
      signals.push({
        classification,
        topic: isPaymentChoice ? 'features' : topic,
        quote: quoteSpan.matchedText,
        start: quoteSpan.start,
        end: quoteSpan.end,
        priority: topic === 'budget' || topic === 'hosting' || topic === 'features' || isPaymentChoice ? 1 : 2,
        reason: isPaymentChoice
          ? `Online payments require choosing between ${orMatch![1]} and ${orMatch![2]}.`
          : orMatch
            ? `A choice between ${orMatch[1]} and ${orMatch[2]} has not been made yet.`
            : isHostingOwnershipOrCost
              ? 'Hosting or domain ownership and third-party costs have not been resolved yet.'
              : isCostUnconfirmed
                ? 'This third-party cost has not been confirmed yet.'
                : 'This choice is still undecided in the request.',
        question: isPaymentChoice
          ? `Which payment gateway should be integrated (${orMatch![1]} or ${orMatch![2]})?`
          : orMatch
            ? `Have you decided between ${orMatch[1]} and ${orMatch[2]}, or should we compare both options before quoting?`
            : isHostingOwnershipOrCost
              ? 'Who will own and manage the hosting and domain account, and should third-party costs be excluded from our quote?'
              : isCostUnconfirmed
                ? `Should "${shortQuote}" be included in our quote or paid directly by you?`
                : `What is your final decision on "${shortQuote}"?`,
      });
    }
  }

  // Add a subtle allocation question when a sub-budget fits cleanly inside a total budget.
  const budgets = analyzeBudgetMentions(text);
  const totalBudget = budgets.find((b) => b.role === 'total' && !b.isRangePart);
  const subBudget = budgets.find(
    (b) => (b.role === 'sub_budget' || (b.role === 'cap' && b.subject !== null)) && !b.isRangePart
  );
  if (totalBudget && subBudget && subBudget.amount < totalBudget.amount) {
    const assessment = compareBudgetPair(totalBudget, subBudget);
    if (assessment.classification === 'compatible' && assessment.suggestedQuestion) {
      signals.push({
        classification: 'missing_decision',
        topic: 'budget',
        quote: subBudget.span.matchedText,
        start: subBudget.span.start,
        end: subBudget.span.end,
        priority: 1,
        reason: assessment.reason,
        question: assessment.suggestedQuestion,
      });
    }
  }

  return signals;
}

/**
 * Evaluates a pair of quotes (from either Gemini or deterministic rules) to reject
 * false-positive conflicts such as design preferences paired with features,
 * sub-budgets inside totals, milestones before launch, dependencies, or approval gates.
 */
export function classifyPairRelation(
  fullText: string,
  quoteA: string,
  quoteB: string,
  topic: DecisionTopic,
  modelReason = ''
): PairRelationAssessment {
  const combinedText = `${quoteA} ${quoteB} ${modelReason}`;

  // 1. Design preference + functional feature(s) are ALWAYS compatible.
  if (
    (isDesignPreferencePhrase(quoteA) && isFunctionalFeaturePhrase(quoteB)) ||
    (isDesignPreferencePhrase(quoteB) && isFunctionalFeaturePhrase(quoteA))
  ) {
    return {
      classification: 'compatible',
      reason: 'A minimal or simple visual design preference is compatible with full interactive features.',
    };
  }
  if (
    isDesignPreferencePhrase(quoteA) &&
    !isHardScopeRestriction(quoteA) &&
    topic !== 'budget' &&
    topic !== 'timeline'
  ) {
    return {
      classification: 'compatible',
      reason: 'Design style preferences do not restrict functional requirements.',
    };
  }
  if (
    isDesignPreferencePhrase(quoteB) &&
    !isHardScopeRestriction(quoteB) &&
    topic !== 'budget' &&
    topic !== 'timeline'
  ) {
    return {
      classification: 'compatible',
      reason: 'Design style preferences do not restrict functional requirements.',
    };
  }

  // 2. Approval gates & client-supplied dependencies are NOT conflicts.
  if (APPROVAL_DEPENDENCY_CUE_PATTERN.test(quoteA) || APPROVAL_DEPENDENCY_CUE_PATTERN.test(quoteB)) {
    return {
      classification: 'approval_dependency',
      reason: 'This describes an approval gate before the next step, not a contradiction.',
    };
  }
  if (DEPENDENCY_CUE_PATTERN.test(quoteA) || DEPENDENCY_CUE_PATTERN.test(quoteB)) {
    return {
      classification: 'dependency',
      reason: 'This is a delivery dependency on client-supplied inputs, not a conflict.',
    };
  }

  // 3. Undecided choices (e.g. "Razorpay or Cashfree", "Shopify or WordPress", "hosting cost not confirmed").
  if (
    MISSING_DECISION_CUE_PATTERN.test(quoteA) ||
    MISSING_DECISION_CUE_PATTERN.test(quoteB) ||
    (OR_CHOICE_PATTERN.test(quoteA) && !isHardScopeRestriction(quoteB)) ||
    (OR_CHOICE_PATTERN.test(quoteB) && !isHardScopeRestriction(quoteA))
  ) {
    return {
      classification: 'missing_decision',
      reason: 'This represents an open decision rather than two contradicting commitments.',
    };
  }

  // 4. Scope uncertainty / optional out-of-scope additions / unlimited revisions.
  if (isRevisionLimitPhrase(quoteA) || isRevisionLimitPhrase(quoteB)) {
    return {
      classification: 'scope_uncertainty',
      reason: 'Unlimited revisions create a delivery risk against a fixed deadline rather than a direct contradiction.',
      suggestedQuestion:
        'How many revision rounds should be included so open-ended changes do not threaten the agreed delivery date?',
    };
  }
  const aIsScopeUncertain = SCOPE_UNCERTAINTY_CUE_PATTERN.test(quoteA);
  const bIsScopeUncertain = SCOPE_UNCERTAINTY_CUE_PATTERN.test(quoteB);
  if (aIsScopeUncertain || bIsScopeUncertain) {
    const actionable =
      aIsScopeUncertain && !isConstraintOnlyQuote(quoteA)
        ? quoteA
        : bIsScopeUncertain && !isConstraintOnlyQuote(quoteB)
          ? quoteB
          : !isConstraintOnlyQuote(quoteA)
            ? quoteA
            : !isConstraintOnlyQuote(quoteB)
              ? quoteB
              : null;
    return {
      classification: 'scope_uncertainty',
      reason: 'This flags an optional, unapproved, or open-ended ask rather than a direct contradiction.',
      ...(actionable
        ? {
            suggestedQuestion: `Should \u201C${shortenQuoteToWords(actionable, 8)}\u201D be included in the agreed scope, or left out for now?`,
          }
        : {}),
    };
  }

  // 5. Cross-topic guard: do not tie an unapproved extra deliverable directly to an overall budget as a conflict.
  const budgetsInA = analyzeBudgetMentions(quoteA);
  const budgetsInB = analyzeBudgetMentions(quoteB);
  if ((budgetsInA.length > 0 && budgetsInB.length === 0) || (budgetsInB.length > 0 && budgetsInA.length === 0)) {
    const nonBudgetSide = budgetsInA.length > 0 ? quoteB : quoteA;
    if (SCOPE_UNCERTAINTY_CUE_PATTERN.test(nonBudgetSide) || /\b(?:outside|additional|video|extra|optional|later|future|bonus)\b/i.test(nonBudgetSide)) {
      return {
        classification: 'scope_uncertainty',
        reason: 'An additional or out-of-scope item should not be treated as conflicting with the overall budget.',
      };
    }
  }

  // 6. Budget pair analysis (total vs sub-budget, recurring vs one-time, range, etc.).
  if (topic === 'budget' || (budgetsInA.length > 0 && budgetsInB.length > 0)) {
    const fullBudgets = analyzeBudgetMentions(fullText);
    const locA = locateQuoteInSource(fullText, quoteA);
    const locB = locateQuoteInSource(fullText, quoteB);
    const matchA = locA
      ? fullBudgets.find((b) => overlaps(b.span.start, b.span.end, locA.start, locA.end))
      : budgetsInA[0];
    const matchB = locB
      ? fullBudgets.find((b) => overlaps(b.span.start, b.span.end, locB.start, locB.end))
      : budgetsInB[0];
    if (matchA && matchB) {
      return compareBudgetPair(matchA, matchB);
    }
  }

  // 7. Timeline pair analysis (milestone vs launch, tentative vs final, range, etc.).
  const datesInA = analyzeDateMentions(quoteA);
  const datesInB = analyzeDateMentions(quoteB);
  if (topic === 'timeline' || (datesInA.length > 0 && datesInB.length > 0)) {
    const fullDates = analyzeDateMentions(fullText);
    const locA = locateQuoteInSource(fullText, quoteA);
    const locB = locateQuoteInSource(fullText, quoteB);
    const matchA = locA
      ? fullDates.find((d) => overlaps(d.span.start, d.span.end, locA.start, locA.end))
      : datesInA[0];
    const matchB = locB
      ? fullDates.find((d) => overlaps(d.span.start, d.span.end, locB.start, locB.end))
      : datesInB[0];
    if (matchA && matchB) {
      return compareDatePair(matchA, matchB);
    }
  }

  // 8. Guard against model labeling "unlimited revisions + fixed date" as a hard conflict.
  if (isRevisionLimitPhrase(combinedText) || (/\brevisions?\b/i.test(combinedText) && /\b(?:unlimited|endless|open[-\s]?ended)\b/i.test(combinedText))) {
    return {
      classification: 'scope_uncertainty',
      reason: 'Unlimited revisions against a fixed date creates delivery risk and scope uncertainty rather than a direct contradiction.',
      suggestedQuestion:
        'How many revision rounds should be included so open-ended changes do not threaten the agreed delivery date?',
    };
  }

  return {
    classification: 'actual_conflict',
    reason: clampReason(modelReason || 'These two statements directly conflict with each other.'),
  };
}

/**
 * Pure deterministic conflict detector shared by server rules and unit tests.
 * Returns only genuine Actual Conflicts.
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
    const relation = classifyPairRelation(
      params.fullText,
      locA.matchedText,
      locB.matchedText,
      d.topic,
      d.reason
    );
    if (relation.classification !== 'actual_conflict') continue;
    candidates.push({
      kind: 'value',
      topic: d.topic,
      a: { sourceId, start: locA.start, end: locA.end, quote: locA.matchedText },
      b: { sourceId, start: locB.start, end: locB.end, quote: locB.matchedText },
      reason: clampReason(d.reason || relation.reason),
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
