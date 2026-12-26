import {
  EVIDENCE_LABELS,
  type EvidenceConfidence,
  type EvidenceLabel,
  type EvidenceSpan,
  type EvidenceType,
  type ReviewItem,
  type ReviewSource,
} from '../types/review.ts';

export interface SourceSpanMatch {
  start: number;
  end: number;
  matchedText: string;
}

export interface VerifyEvidenceInput {
  statement: string;
  evidenceType?: EvidenceType | string | null;
  evidence?: Array<{ sourceId?: string | null; exactText?: string | null }> | null;
  confidence?: EvidenceConfidence | string | null;
  reason?: string | null;
  sources: ReviewSource[];
  hasConflict?: boolean;
}

export interface VerifyEvidenceResult {
  evidenceType: EvidenceType;
  evidenceLabel: EvidenceLabel;
  evidence: EvidenceSpan[];
  confidence: EvidenceConfidence;
  evidenceReason: string;
  primaryMatch: (SourceSpanMatch & { sourceId: string }) | null;
  allowQuotationStyle: boolean;
  missingFacts: string[];
  hadFabricatedEvidence: boolean;
}

const SINGLE_QUOTE_CHARS = /[\u2018\u2019\u201A\u201B\u2032\u0060]/g;
const DOUBLE_QUOTE_CHARS = /[\u201C\u201D\u201E\u201F\u2033]/g;

function normalizeCharForMatch(ch: string): string {
  if (SINGLE_QUOTE_CHARS.test(ch)) {
    SINGLE_QUOTE_CHARS.lastIndex = 0;
    return "'";
  }
  if (DOUBLE_QUOTE_CHARS.test(ch)) {
    DOUBLE_QUOTE_CHARS.lastIndex = 0;
    return '"';
  }
  return ch.toLowerCase();
}

function normalizeForMatch(text: string): string {
  let out = '';
  let prevSpace = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      if (!prevSpace) {
        out += ' ';
        prevSpace = true;
      }
    } else {
      out += normalizeCharForMatch(ch);
      prevSpace = false;
    }
  }
  return out.endsWith(' ') ? out.slice(0, -1) : out;
}

function stripOuterQuotesAndPunct(text: string): string {
  return text
    .replace(/^[\s"'“”‘’`]+|[\s"'“”‘’`.,;:!?]+$/g, '')
    .trim();
}

/**
 * Search for exactText inside sourceText, ignoring ONLY differences in:
 * - letter case
 * - whitespace/spacing
 * - quote-mark style (straight vs curly quotes)
 *
 * Returns exact [start, end) character offsets mapped back to the original sourceText.
 */
export function findExactTextInSource(
  sourceText: string,
  exactText: string | null | undefined
): SourceSpanMatch | null {
  if (!sourceText || !exactText) return null;
  const trimmedNeedle = exactText.trim();
  if (!trimmedNeedle) return null;

  let normSource = '';
  const origStarts: number[] = [];
  const origEnds: number[] = [];
  let prevSpace = true;

  for (let i = 0; i < sourceText.length; i++) {
    const ch = sourceText[i];
    if (/\s/.test(ch)) {
      if (!prevSpace) {
        normSource += ' ';
        origStarts.push(i);
        origEnds.push(i + 1);
        prevSpace = true;
      } else if (origEnds.length > 0) {
        origEnds[origEnds.length - 1] = i + 1;
      }
    } else {
      normSource += normalizeCharForMatch(ch);
      origStarts.push(i);
      origEnds.push(i + 1);
      prevSpace = false;
    }
  }
  if (normSource.endsWith(' ')) {
    normSource = normSource.slice(0, -1);
    origStarts.pop();
    origEnds.pop();
  }

  const candidates = [trimmedNeedle];
  const unquoted = trimmedNeedle.replace(/^["'\u201C\u201D\u2018\u2019]+|["'\u201C\u201D\u2018\u2019]+$/g, '').trim();
  if (unquoted && unquoted !== trimmedNeedle) {
    candidates.push(unquoted);
  }

  for (const candidate of candidates) {
    const normNeedle = normalizeForMatch(candidate);
    if (!normNeedle) continue;
    const idx = normSource.indexOf(normNeedle);
    if (idx !== -1) {
      const start = origStarts[idx];
      const end = origEnds[idx + normNeedle.length - 1];
      return {
        start,
        end,
        matchedText: sourceText.slice(start, end),
      };
    }
  }

  return null;
}

/**
 * Checks whether a statement's wording is contained in (or matches) the verified evidence text.
 * Ignores only case, spacing, quote-mark style, and trailing punctuation.
 */
export function isStatementWordingInEvidence(
  statement: string,
  combinedEvidenceText: string
): boolean {
  const normStmt = stripOuterQuotesAndPunct(normalizeForMatch(statement));
  const normEv = normalizeForMatch(combinedEvidenceText);
  if (!normStmt || !normEv) return false;
  if (normEv.includes(normStmt)) return true;

  // Also check if statement wraps a verbatim quote matching the evidence text closely.
  const normEvStripped = stripOuterQuotesAndPunct(normEv);
  if (normEvStripped && normStmt === normEvStripped) return true;
  return false;
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

interface ExtractedFact {
  raw: string;
  key: string;
  kind: 'date' | 'amount' | 'percent' | 'number';
}

function normalizeNumberString(rawNum: string, suffix?: string): string {
  const clean = rawNum.replace(/,/g, '');
  let value = Number.parseFloat(clean);
  if (!Number.isFinite(value)) return clean.toLowerCase();
  const s = (suffix ?? '').toLowerCase();
  if (s === 'k') value *= 1_000;
  else if (s === 'm' || s === 'mn') value *= 1_000_000;
  else if (s === 'l' || s === 'lakh' || s === 'lakhs') value *= 100_000;
  else if (s === 'cr' || s === 'crore' || s === 'crores') value *= 10_000_000;
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
}

function normalizeCurrencyCode(raw: string): string {
  const lower = raw.toLowerCase().replace(/\./g, '').trim();
  if (lower === '₹' || lower === 'inr' || lower === 'rs' || lower === 'rupee' || lower === 'rupees') return 'inr';
  if (lower === '$' || lower === 'usd' || lower === 'dollar' || lower === 'dollars') return 'usd';
  if (lower === '£' || lower === 'gbp' || lower === 'pound' || lower === 'pounds') return 'gbp';
  if (lower === '€' || lower === 'eur' || lower === 'euro' || lower === 'euros') return 'eur';
  if (lower === '¥' || lower === 'jpy' || lower === 'yen') return 'jpy';
  return lower;
}

/**
 * Extracts normalized numbers, dates, percentages, and currency amounts from text.
 */
export function extractFactTokens(text: string): ExtractedFact[] {
  const facts: ExtractedFact[] = [];
  const consumed: Array<[number, number]> = [];
  const isConsumed = (start: number, end: number) =>
    consumed.some(([s, e]) => start < e && s < end);
  const mark = (start: number, end: number) => {
    consumed.push([start, end]);
  };

  // 1. ISO dates: 2027-01-15
  const isoDateRx = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g;
  let m: RegExpExecArray | null;
  while ((m = isoDateRx.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    mark(start, end);
    const yyyy = m[1];
    const mm = m[2].padStart(2, '0');
    const dd = m[3].padStart(2, '0');
    facts.push({ raw: m[0], key: `date:${yyyy}-${mm}-${dd}`, kind: 'date' });
  }

  // 2. Slash dates: 15/01/2027 (assume D/M/YYYY when first <= 31 and second <= 12)
  const slashDateRx = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;
  while ((m = slashDateRx.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (isConsumed(start, end)) continue;
    mark(start, end);
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    const yyyy = m[3];
    facts.push({ raw: m[0], key: `date:${yyyy}-${mm}-${dd}`, kind: 'date' });
  }

  // 3. Day Month [Year]: "10 Jan 2027", "20th January", "10 Jan"
  const dmyRx =
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,?\s*(\d{4}))?\b/gi;
  while ((m = dmyRx.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (isConsumed(start, end)) continue;
    mark(start, end);
    const dd = m[1].padStart(2, '0');
    const mm = MONTH_MAP[m[2].toLowerCase()] ?? m[2].toLowerCase();
    const yyyy = m[3] ?? '';
    facts.push({
      raw: m[0],
      key: yyyy ? `date:${yyyy}-${mm}-${dd}` : `date:--${mm}-${dd}`,
      kind: 'date',
    });
  }

  // 4. Month Day [Year]: "January 10, 2027", "Jan 10"
  const mdyRx =
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?\b/gi;
  while ((m = mdyRx.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (isConsumed(start, end)) continue;
    mark(start, end);
    const mm = MONTH_MAP[m[1].toLowerCase()] ?? m[1].toLowerCase();
    const dd = m[2].padStart(2, '0');
    const yyyy = m[3] ?? '';
    facts.push({
      raw: m[0],
      key: yyyy ? `date:${yyyy}-${mm}-${dd}` : `date:--${mm}-${dd}`,
      kind: 'date',
    });
  }

  // 5. Currency prefix amounts: "₹40,000", "$5k", "Rs. 40000", "INR 40,000"
  const currPrefixRx =
    /(?:([₹$£€¥])|\b(inr|usd|eur|gbp|rs\.?)\s*)(\d[\d,]*(?:\.\d+)?)\s*(k|m|mn|lakhs?|crores?|cr|l)?\b/gi;
  while ((m = currPrefixRx.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (isConsumed(start, end)) continue;
    mark(start, end);
    const cur = normalizeCurrencyCode(m[1] ?? m[2] ?? '');
    const num = normalizeNumberString(m[3], m[4]);
    facts.push({ raw: m[0].trim(), key: `amount:${cur}:${num}`, kind: 'amount' });
  }

  // 6. Currency suffix amounts: "40,000 INR", "5000 dollars"
  const currSuffixRx =
    /\b(\d[\d,]*(?:\.\d+)?)\s*(k|m|mn|lakhs?|crores?|cr|l)?\s*(inr|usd|eur|gbp|rs\.?|rupees?|dollars?|pounds?|euros?)\b/gi;
  while ((m = currSuffixRx.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (isConsumed(start, end)) continue;
    mark(start, end);
    const num = normalizeNumberString(m[1], m[2]);
    const cur = normalizeCurrencyCode(m[3]);
    facts.push({ raw: m[0].trim(), key: `amount:${cur}:${num}`, kind: 'amount' });
  }

  // 7. Percentages: "20%"
  const pctRx = /\b(\d[\d,]*(?:\.\d+)?)\s*%/g;
  while ((m = pctRx.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (isConsumed(start, end)) continue;
    mark(start, end);
    facts.push({ raw: m[0], key: `percent:${normalizeNumberString(m[1])}`, kind: 'percent' });
  }

  // 8. Standalone numbers & k/m shorthand: "40k", "5", "1,500", "2027"
  const numRx = /\b(\d[\d,]*(?:\.\d+)?)\s*(k|m|mn|lakhs?|crores?|cr)?\b/gi;
  while ((m = numRx.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (isConsumed(start, end)) continue;
    mark(start, end);
    facts.push({ raw: m[0].trim(), key: `number:${normalizeNumberString(m[1], m[2])}`, kind: 'number' });
  }

  return facts;
}

function buildEvidenceFactKeys(evidenceText: string): {
  exactKeys: Set<string>;
  monthDayKeys: Set<string>;
  numericValues: Set<string>;
} {
  const exactKeys = new Set<string>();
  const monthDayKeys = new Set<string>();
  const numericValues = new Set<string>();

  for (const f of extractFactTokens(evidenceText)) {
    exactKeys.add(f.key);
    if (f.kind === 'date') {
      const md = f.key.replace(/^date:(?:\d{4}|--)/, 'date:--');
      monthDayKeys.add(md);
      const yearMatch = /^date:(\d{4})-/.exec(f.key);
      if (yearMatch) numericValues.add(yearMatch[1]);
    } else if (f.kind === 'amount') {
      const val = f.key.split(':')[2];
      if (val) numericValues.add(val);
    } else if (f.kind === 'percent' || f.kind === 'number') {
      const val = f.key.split(':')[1];
      if (val) numericValues.add(val);
    }
  }

  return { exactKeys, monthDayKeys, numericValues };
}

/**
 * Returns any numbers, dates, or amounts present in `statement` that cannot be matched
 * against `combinedEvidenceText`.
 */
export function findUnmatchedFacts(
  statement: string,
  combinedEvidenceText: string
): string[] {
  const stmtFacts = extractFactTokens(statement);
  if (stmtFacts.length === 0) return [];

  const ev = buildEvidenceFactKeys(combinedEvidenceText);
  const missing: string[] = [];

  for (const fact of stmtFacts) {
    if (ev.exactKeys.has(fact.key)) continue;

    if (fact.kind === 'date') {
      // Allow a statement without a year (e.g. "10 Jan") to match "10 Jan 2027" in evidence.
      if (fact.key.startsWith('date:--') && ev.monthDayKeys.has(fact.key)) continue;
      missing.push(fact.raw);
      continue;
    }

    if (fact.kind === 'amount') {
      // Require exact currency + numeric value match; if evidence has same number without currency, accept ONLY if no conflicting currency amount exists for that number.
      const [, cur, val] = fact.key.split(':');
      const hasSameNumberWithDifferentCurrency = Array.from(ev.exactKeys).some(
        (k) => k.startsWith('amount:') && k.endsWith(`:${val}`) && !k.startsWith(`amount:${cur}:`)
      );
      if (!hasSameNumberWithDifferentCurrency && ev.numericValues.has(val)) {
        // Still allow matching "₹40,000" to bare "40,000" ONLY if no explicit currency disagrees?
        // Actually safer: require currency match OR reject missing currency? Keep strict for amount mismatches!
        const evHasAnyAmount = Array.from(ev.exactKeys).some((k) => k.startsWith('amount:'));
        if (!evHasAnyAmount) {
          continue;
        }
      }
      missing.push(fact.raw);
      continue;
    }

    if (fact.kind === 'number') {
      const val = fact.key.split(':')[1];
      if (ev.numericValues.has(val)) continue;
      missing.push(fact.raw);
      continue;
    }

    if (fact.kind === 'percent') {
      missing.push(fact.raw);
    }
  }

  return missing;
}

function normalizeEvidenceType(raw?: string | null): EvidenceType {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (cleaned === 'direct_quote' || cleaned === 'paraphrase' || cleaned === 'assumption') {
    return cleaned;
  }
  return 'paraphrase';
}

function normalizeConfidence(raw?: string | null): EvidenceConfidence {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (cleaned === 'high' || cleaned === 'medium' || cleaned === 'low') {
    return cleaned;
  }
  return 'medium';
}

/**
 * Deterministic verification of an extracted requirement against the actual source texts.
 * NEVER trusts the AI's labels.
 */
export function verifyRequirementEvidence(input: VerifyEvidenceInput): VerifyEvidenceResult {
  const sourcesById = new Map<string, ReviewSource>();
  for (const s of input.sources) {
    sourcesById.set(s.id, s);
  }
  const fallbackSource = input.sources[0] ?? null;

  const evidenceType = normalizeEvidenceType(input.evidenceType);
  const confidence = normalizeConfidence(input.confidence);
  const baseReason = (input.reason ?? '').trim();
  const statement = (input.statement ?? '').trim();

  const rawSpans = Array.isArray(input.evidence) ? input.evidence : [];
  const verifiedSpans: EvidenceSpan[] = [];
  const matchedTexts: string[] = [];
  let primaryMatch: (SourceSpanMatch & { sourceId: string }) | null = null;
  let hadFabricatedEvidence = false;

  for (const raw of rawSpans) {
    const exactText = (raw?.exactText ?? '').trim();
    if (!exactText) continue;

    const requestedSourceId = (raw?.sourceId ?? '').trim();
    const targetSource =
      (requestedSourceId ? sourcesById.get(requestedSourceId) : undefined) ??
      (!requestedSourceId ? fallbackSource : null);

    if (!targetSource) {
      hadFabricatedEvidence = true;
      verifiedSpans.push({
        sourceId: requestedSourceId || fallbackSource?.id || 'request',
        exactText,
        found: false,
      });
      continue;
    }

    const match = findExactTextInSource(targetSource.text, exactText);
    if (!match) {
      hadFabricatedEvidence = true;
      verifiedSpans.push({
        sourceId: targetSource.id,
        exactText,
        found: false,
      });
      continue;
    }

    const span: EvidenceSpan = {
      sourceId: targetSource.id,
      exactText: match.matchedText,
      start: match.start,
      end: match.end,
      found: true,
    };
    verifiedSpans.push(span);
    matchedTexts.push(match.matchedText);
    if (!primaryMatch) {
      primaryMatch = { ...match, sourceId: targetSource.id };
    }
  }

  const foundCount = verifiedSpans.filter((s) => s.found === true).length;
  const combinedEvidenceText = matchedTexts.join(' \n ');
  const missingFacts =
    foundCount > 0 && statement ? findUnmatchedFacts(statement, combinedEvidenceText) : [];

  let evidenceLabel: EvidenceLabel;
  let evidenceReason = baseReason;

  // Rule 1: Non-assumption with no evidence is Unsupported.
  if (evidenceType !== 'assumption' && verifiedSpans.length === 0) {
    evidenceLabel = 'unsupported';
    evidenceReason = baseReason || 'No supporting source text was attached for this requirement.';
  }
  // Rule 2: Fabricated/unmatched quote -> remove quotation styling and mark Unsupported.
  else if (hadFabricatedEvidence && foundCount === 0) {
    evidenceLabel = 'unsupported';
    evidenceReason = baseReason
      ? `${baseReason} (Quoted text could not be found in the stated source.)`
      : 'The cited text could not be found in the stated source.';
  }
  // Rule 3: Low confidence or conflict is Uncertain.
  else if (input.hasConflict) {
    evidenceLabel = 'uncertain';
    evidenceReason = baseReason || 'Sources conflict on this requirement.';
  } else if (confidence === 'low') {
    evidenceLabel = 'uncertain';
    evidenceReason = baseReason || 'Marked low confidence; needs checking against the source.';
  }
  // Rule 4: Partial fabrication (some spans matched, at least one span not found) -> Uncertain.
  else if (hadFabricatedEvidence && foundCount > 0) {
    evidenceLabel = 'uncertain';
    evidenceReason = baseReason
      ? `${baseReason} (One cited passage could not be found in the stated source.)`
      : 'One cited passage could not be found in the stated source.';
  }
  // Rule 5: Assumptions stay Assumption (never silently upgraded to quote).
  else if (evidenceType === 'assumption') {
    evidenceLabel = 'assumption';
    evidenceReason = baseReason || 'Not stated by client.';
  }
  // Rule 6: Any number, date, or amount in statement not matched to evidence -> Uncertain.
  else if (missingFacts.length > 0) {
    evidenceLabel = 'uncertain';
    const preview = missingFacts.slice(0, 3).join(', ');
    evidenceReason = baseReason
      ? `${baseReason} (Could not verify in source: ${preview}.)`
      : `Could not match ${preview} to the cited source text.`;
  }
  // Rule 7: Labelled direct_quote but statement wording is not in evidence -> downgrade to Paraphrase.
  else if (evidenceType === 'direct_quote' && !isStatementWordingInEvidence(statement, combinedEvidenceText)) {
    evidenceLabel = 'paraphrase';
    evidenceReason = baseReason || 'Reworded from the client text rather than a verbatim quote.';
  }
  // Rule 8: Otherwise keep verified direct_quote or paraphrase.
  else {
    evidenceLabel = evidenceType;
    if (!evidenceReason) {
      evidenceReason =
        evidenceType === 'direct_quote'
          ? 'Matches the client wording in the source.'
          : 'Summarized from the cited source passage.';
    }
  }

  const allowQuotationStyle =
    evidenceLabel !== 'unsupported' &&
    evidenceLabel !== 'assumption' &&
    foundCount > 0;

  return {
    evidenceType,
    evidenceLabel,
    evidence: verifiedSpans,
    confidence,
    evidenceReason,
    primaryMatch,
    allowQuotationStyle,
    missingFacts,
    hadFabricatedEvidence,
  };
}

/**
 * Returns the effective evidence label for any item, treating legacy items
 * without evidence metadata as 'unverified'.
 */
export function getEffectiveEvidenceLabel(
  item: Pick<ReviewItem, 'evidenceLabel'>
): EvidenceLabel {
  if (
    item.evidenceLabel === 'direct_quote' ||
    item.evidenceLabel === 'paraphrase' ||
    item.evidenceLabel === 'assumption' ||
    item.evidenceLabel === 'uncertain' ||
    item.evidenceLabel === 'unsupported' ||
    item.evidenceLabel === 'unverified'
  ) {
    return item.evidenceLabel;
  }
  return 'unverified';
}

export function getEvidenceLabelText(label: EvidenceLabel): string {
  return EVIDENCE_LABELS[label];
}

export function isRejectedItem(item: Pick<ReviewItem, 'verificationState'>): boolean {
  return item.verificationState === 'rejected';
}

export interface EvidenceSummaryCounts {
  direct_quote: number;
  paraphrase: number;
  assumption: number;
  uncertain: number;
  unsupported: number;
  unverified: number;
  rejected: number;
  total: number;
}

export function summarizeEvidenceLabels(items: ReviewItem[]): EvidenceSummaryCounts {
  const counts: EvidenceSummaryCounts = {
    direct_quote: 0,
    paraphrase: 0,
    assumption: 0,
    uncertain: 0,
    unsupported: 0,
    unverified: 0,
    rejected: 0,
    total: 0,
  };

  for (const item of items) {
    if (isRejectedItem(item)) {
      counts.rejected++;
      continue;
    }
    const label = getEffectiveEvidenceLabel(item);
    counts[label]++;
    counts.total++;
  }

  return counts;
}

export function getSourceDisplayName(
  sourceId: string | undefined,
  sources: ReviewSource[] | undefined
): string {
  const target = sourceId || 'request';
  if (sources && sources.length > 0) {
    const found = sources.find((s) => s.id === target);
    if (found) return found.label;
  }
  return target === 'request' ? 'Original request' : target;
}

export function shouldStyleEvidenceAsQuote(item: ReviewItem): boolean {
  const label = getEffectiveEvidenceLabel(item);
  if (label === 'unsupported' || label === 'assumption') return false;
  if (item.evidence && item.evidence.length > 0) {
    return item.evidence.some((span) => span.found === true);
  }
  return Boolean(item.quote && item.start !== null && item.end !== null);
}
