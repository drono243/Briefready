import {
  DECISION_TOPICS,
  TOPIC_LABELS,
  type ConflictKind,
  type DecisionTopic,
  type ItemStatus,
  type ReviewConflict,
  type ReviewItem,
  type ReviewQuestion,
  type ReviewResult,
  type ScopeCheckItem,
  type ScopeCheckResponse,
  type ScopeCheckVerdict,
  type UncertaintyClassification,
  type ReviewSource,
} from '../src/types/review.ts';
import { verifyRequirementEvidence } from '../src/lib/evidenceVerify.ts';
import {
  CONFLICT_MAX_QUOTE_WORDS,
  buildConflictQuestionText,
  classifyPairRelation,
  detectConflictRules,
  detectReplyConflicts,
  extractUncertaintySignals,
  isConstraintOnlyQuote,
  isRevisionLimitPhrase,
  itemOverlapsConflict,
  locateQuoteInSource,
  materializeConflicts,
  mergeChunkConflicts,
  type ChunkDiscrepancyInput,
  type RawConflictCandidate,
} from '../src/lib/conflicts.ts';

export interface LocatedSpan {
  start: number;
  end: number;
  matchedText: string;
}

export interface ModelReviewPayload {
  items?: Array<{
    id?: string;
    status?: string;
    category?: string;
    label?: string;
    statement?: string;
    quote?: string | null;
    reason?: string;
    topic?: string;
    classification?: string;
    evidenceType?: string;
    evidence?: Array<{
      sourceId?: string;
      exactText?: string;
    }>;
    confidence?: string;
  }>;
  topics?: Array<{
    topic?: string;
    state?: string;
    quote?: string | null;
    reason?: string;
  }>;
  questions?: Array<{
    text?: string;
    priority?: number;
    topic?: string;
    relatedLabels?: string[];
    classification?: string;
    evidenceQuotes?: string[];
    reason?: string;
  }>;
  conflicts?: Array<{
    kind?: string;
    topic?: string;
    quoteA?: string;
    quoteB?: string;
    reason?: string;
  }>;
}

const TOPIC_SET = new Set<string>(DECISION_TOPICS);

const TOPIC_CATEGORIES: Record<DecisionTopic, string> = {
  goal: 'Scope',
  audience: 'Scope',
  pages: 'Structure',
  features: 'Scope',
  content: 'Responsibilities',
  assets: 'Responsibilities',
  timeline: 'Schedule',
  budget: 'Budget',
  hosting: 'Technical',
  maintenance: 'Technical',
  approval: 'Process',
  'definition of done': 'Process',
};

const TOPIC_MISSING_REASONS: Record<DecisionTopic, string> = {
  goal: 'The request does not state what outcome the project should achieve.',
  audience: 'No target users or readers are named.',
  pages: 'No page list or screen count is stated.',
  features: 'No specific functionality or integrations are listed.',
  content: 'It is not stated who will write and supply the copy.',
  assets: 'It is not stated who supplies images, logo, or brand files.',
  timeline: 'No launch date, year, or milestone schedule is stated.',
  budget: 'No budget figure or currency is mentioned.',
  hosting: 'No hosting platform or domain arrangement is mentioned.',
  maintenance: 'Post-launch updates and support responsibilities are not mentioned.',
  approval: 'It is not stated who signs off on designs and final work.',
  'definition of done': 'No acceptance criteria or launch checklist is stated.',
};

const TOPIC_QUESTIONS: Record<DecisionTopic, { text: string; priority: 1 | 2 | 3 }> = {
  goal: {
    text: 'What main result should this project deliver once it is live?',
    priority: 1,
  },
  audience: {
    text: 'Who are the primary visitors or users for this project?',
    priority: 3,
  },
  pages: {
    text: 'Which specific pages or screens should be included in scope?',
    priority: 1,
  },
  features: {
    text: 'Which interactive features or integrations are required at launch?',
    priority: 1,
  },
  content: {
    text: 'Who will write and deliver the final page text?',
    priority: 2,
  },
  assets: {
    text: 'Will you supply the logo, photos, and brand files, or should those be sourced?',
    priority: 2,
  },
  timeline: {
    text: 'What is the target launch date, including the year?',
    priority: 1,
  },
  budget: {
    text: 'What is the confirmed budget range and currency?',
    priority: 1,
  },
  hosting: {
    text: 'Do you already have a domain and hosting account, or should those be set up?',
    priority: 2,
  },
  maintenance: {
    text: 'Who will handle updates, fixes, and backups after launch?',
    priority: 2,
  },
  approval: {
    text: 'Who gives final approval at each review step?',
    priority: 2,
  },
  'definition of done': {
    text: 'What checks must pass for the project to be accepted as complete?',
    priority: 1,
  },
};

function makeId(prefix: string, index: number): string {
  return `${prefix}-${index + 1}`;
}

export function normalizeTopic(raw?: string): DecisionTopic {
  const cleaned = (raw ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (TOPIC_SET.has(cleaned)) return cleaned as DecisionTopic;
  if (cleaned.includes('done') || cleaned.includes('accept') || cleaned.includes('criteria')) {
    return 'definition of done';
  }
  if (cleaned.includes('goal') || cleaned.includes('purpose') || cleaned.includes('objective')) return 'goal';
  if (cleaned.includes('aud') || cleaned.includes('user') || cleaned.includes('customer')) return 'audience';
  if (cleaned.includes('page') || cleaned.includes('screen') || cleaned.includes('section')) return 'pages';
  if (cleaned.includes('feat') || cleaned.includes('func') || cleaned.includes('pay') || cleaned.includes('account')) {
    return 'features';
  }
  if (cleaned.includes('copy') || cleaned.includes('text') || cleaned.includes('content')) return 'content';
  if (cleaned.includes('asset') || cleaned.includes('photo') || cleaned.includes('image') || cleaned.includes('logo')) {
    return 'assets';
  }
  if (cleaned.includes('time') || cleaned.includes('dead') || cleaned.includes('launch') || cleaned.includes('date')) {
    return 'timeline';
  }
  if (cleaned.includes('budg') || cleaned.includes('cost') || cleaned.includes('price')) return 'budget';
  if (cleaned.includes('host') || cleaned.includes('domain') || cleaned.includes('deploy')) return 'hosting';
  if (cleaned.includes('maint') || cleaned.includes('support') || cleaned.includes('update')) return 'maintenance';
  if (cleaned.includes('approv') || cleaned.includes('sign')) return 'approval';
  return 'features';
}

function cleanWordCount(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Case-insensitive, whitespace-normalized verbatim substring locator.
 * Builds an index map from normalized characters back to original indices
 * so returned [start, end) offsets slice the exact original requestText.
 */
export function locateQuoteInText(requestText: string, quote: string | null | undefined): LocatedSpan | null {
  if (!quote) return null;
  const trimmedQuote = quote.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  if (!trimmedQuote) return null;

  // Build normalized string and mapping from norm char index -> original char index.
  let normText = '';
  const origStarts: number[] = [];
  const origEnds: number[] = [];
  let prevWasSpace = true;

  for (let i = 0; i < requestText.length; i++) {
    const ch = requestText[i];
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
    matchedText: requestText.slice(start, end),
  };
}

interface VagueRule {
  pattern: RegExp;
  label: (match: string) => string;
  reason: (match: string) => string;
  topic: DecisionTopic;
  category: string;
}

const VAGUE_TERM_RULES: Array<{ term: string; topic: DecisionTopic; reason: string }> = [
  { term: 'modern', topic: 'goal', reason: 'Subjective visual style with no examples or reference sites.' },
  { term: 'simple', topic: 'features', reason: 'Does not specify what should be included or left out.' },
  { term: 'clean', topic: 'goal', reason: 'Subjective design adjective that different people picture differently.' },
  { term: 'professional', topic: 'goal', reason: 'Subjective tone with no brand guidelines or references.' },
  { term: 'user-friendly', topic: 'goal', reason: 'No concrete usability goal or target user journey is named.' },
  { term: 'user friendly', topic: 'goal', reason: 'No concrete usability goal or target user journey is named.' },
  { term: 'fast', topic: 'timeline', reason: 'No target speed, metric, or delivery date is stated.' },
  { term: 'quickly', topic: 'timeline', reason: 'Relative speed with no calendar date or deadline.' },
  { term: 'asap', topic: 'timeline', reason: 'Urgent phrase with no concrete deadline or year.' },
  { term: 'soon', topic: 'timeline', reason: 'Open-ended timeframe with no calendar date.' },
  { term: 'minimal', topic: 'goal', reason: 'Design direction without reference examples or scope limits.' },
  { term: 'premium', topic: 'goal', reason: 'Subjective quality cue without concrete design or feature details.' },
  { term: 'nice', topic: 'goal', reason: 'Subjective term that does not define a deliverable standard.' },
  { term: 'good', topic: 'definition of done', reason: 'No measurable quality check is defined.' },
  { term: 'easy', topic: 'goal', reason: 'No specific workflow or user task is defined.' },
  { term: 'fresh', topic: 'goal', reason: 'Subjective visual cue with no reference examples.' },
  { term: 'sleek', topic: 'goal', reason: 'Subjective style adjective with no concrete references.' },
  { term: 'intuitive', topic: 'goal', reason: 'No user test or specific navigation rule is named.' },
  { term: 'scalable', topic: 'features', reason: 'No traffic volume or growth target is given.' },
  { term: 'flexible', topic: 'features', reason: 'Does not specify which parts need to change later.' },
  { term: 'seamless', topic: 'features', reason: 'No concrete integration or user flow requirement is given.' },
  { term: 'affordable', topic: 'budget', reason: 'Subjective cost expectation with no numeric range or currency.' },
  { term: 'reasonable', topic: 'budget', reason: 'Subjective budget cue with no amount or currency.' },
  { term: 'shortly', topic: 'timeline', reason: 'No concrete date or turnaround window is stated.' },
  { term: 'eventually', topic: 'timeline', reason: 'No milestone or delivery date is set.' },
];

const HOLIDAY_PATTERN =
  /\b(before|by|around|after|for)?\s*(diwali|christmas|easter|new year(?:'s)?|thanksgiving|eid|holi|black friday|ramadan|hanukkah)\b(?!\s*\d{4})/gi;

const MONTH_WORDS =
  'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec';

const MONTH_WITHOUT_YEAR_PATTERN = new RegExp(
  `\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH_WORDS})|(?:${MONTH_WORDS})(?:\\s+\\d{1,2}(?:st|nd|rd|th)?)?)\\b(?!\\s*,?\\s*\\d{4})`,
  'gi'
);

const RELATIVE_DATE_PATTERN =
  /\b(next\s+(?:week|month|quarter|year|friday|monday|tuesday|wednesday|thursday)|this\s+(?:week|month|weekend)|end\s+of\s+(?:the\s+)?(?:week|month|quarter|year)|tomorrow|tonight|q[1-4](?!\s*\d{4})|(?:in|within)\s+(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+(?:business\s+|working\s+)?(?:day|week|month|year)s?)\b/gi;

const BUDGET_NO_CURRENCY_PATTERN =
  /(?:budget\s+(?:is|of|around|about|approx\.?|roughly)?\s*|around\s+|approx\.?\s+|about\s+)(\d[\d,]*(?:\.\d+)?\s*[kKmM]?)\b/gi;

const NON_CURRENCY_UNIT_AFTER_NUMBER_RE =
  /^\s*(?:pages?|screens?|sections?|days?|weeks?|months?|years?|hours?|hrs?|minutes?|mins?|items?|users?|people|members?|products?|photos?|images?|slides?|rounds?|revisions?|features?|emails?|posts?|articles?|videos?|times?|miles?|km|meters?|px|%|percent|clients?|customers?|bookings?)\b/i;

const APPROX_TERM_RE =
  /\b(?:around|approx\.?|approximately|roughly)\b|\babout\s+(?:[$£€₹¥]?\d|a\s+|an\s+|one\b|two\b|three\b|four\b|five\b|six\b|seven\b|eight\b|nine\b|ten\b|half\b|double\b|triple\b|most\b|some\b)|~/i;

const CLIENT_SUPPLIED_OWNERSHIP_RE =
  /\b(?:we|i|client|owner|our\s+team|they)\s+(?:will|'ll|shall|are\s+going\s+to)\s+(?:send|provide|supply|share|deliver|upload|email|give)(?:\s+(?:all|our|the|their|final|some|these))*\s+(?:photos?|images?|pictures?|logos?|brand\s+assets?|assets?|files?|copy|content|text|articles?|bios?|videos?)\b/i;

const CURRENCY_TOKEN = /[$£€₹¥]|usd|inr|eur|gbp|aud|cad|sgd|rs\.?|rupees?|dollars?|pounds?|euros?/i;

const SAME_BUDGET_RE =
  /\b(?:same\s+(?:budget|price|cost|rate|fee)|within\s+the\s+same\s+(?:budget|price|cost)|no\s+extra\s+(?:cost|charge|budget|fee)|at\s+no\s+additional\s+cost|without\s+(?:increasing|changing|raising)\s+the\s+(?:budget|price|cost))\b/i;

function sanitizeUserFacingPlaceholder(text: string): string {
  if (!/\[unclear\]/i.test(text)) return text;
  return text
    .replace(/(\d{1,2})\s+\[unclear\]\s+(\d{4})/gi, '$1 ___ $2 (unreadable month)')
    .replace(/\[unclear\]/gi, '___');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function runDeterministicRules(requestText: string): ReviewItem[] {
  const results: ReviewItem[] = [];
  let seq = 0;

  const pushRuleItem = (
    start: number,
    end: number,
    topic: DecisionTopic,
    category: string,
    label: string,
    reason: string
  ) => {
    const matched = requestText.slice(start, end).trim();
    if (!matched) return;
    // Trim leading/trailing whitespace from offset range.
    const leadingSpaces = requestText.slice(start, end).search(/\S/);
    const adjStart = leadingSpaces >= 0 ? start + leadingSpaces : start;
    const adjEnd = adjStart + matched.length;
    if (results.some((r) => r.start !== null && r.end !== null && r.start === adjStart && r.end === adjEnd)) {
      return;
    }
    results.push({
      id: makeId('rule', seq++),
      status: 'unclear',
      category,
      label,
      quote: requestText.slice(adjStart, adjEnd),
      start: adjStart,
      end: adjEnd,
      reason,
      topic,
      origin: 'rule',
    });
  };

  // 1. Vague subjective terms
  for (const rule of VAGUE_TERM_RULES) {
    const regex = new RegExp(`\\b${escapeRegex(rule.term)}\\b`, 'gi');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(requestText)) !== null) {
      const matchedText = match[0];
      const displayTerm = matchedText.toLowerCase();
      pushRuleItem(
        match.index,
        match.index + matchedText.length,
        rule.topic,
        TOPIC_CATEGORIES[rule.topic],
        `Vague term: "${displayTerm}"`,
        rule.reason
      );
    }
  }

  // 2. Budget figure without currency (skip non-currency counts like "around 5 pages")
  let budgetMatch: RegExpExecArray | null;
  BUDGET_NO_CURRENCY_PATTERN.lastIndex = 0;
  while ((budgetMatch = BUDGET_NO_CURRENCY_PATTERN.exec(requestText)) !== null) {
    const full = budgetMatch[0];
    const start = budgetMatch.index;
    const end = start + full.length;
    const hasBudgetWord = /\bbudget\b/i.test(full);
    const trailing = requestText.slice(end, Math.min(requestText.length, end + 20));
    if (!hasBudgetWord && NON_CURRENCY_UNIT_AFTER_NUMBER_RE.test(trailing)) {
      continue;
    }
    const surrounding = requestText.slice(Math.max(0, start - 6), Math.min(requestText.length, end + 8));
    if (!CURRENCY_TOKEN.test(surrounding)) {
      pushRuleItem(
        start,
        end,
        'budget',
        'Budget',
        `Budget amount without currency`,
        'No currency is named, so the actual amount is unclear.'
      );
    }
  }

  // Also catch standalone "40k" or "50k" if not preceded by a currency token
  const bareKPattern = /\b(\d+(?:\.\d+)?k)\b/gi;
  let kMatch: RegExpExecArray | null;
  while ((kMatch = bareKPattern.exec(requestText)) !== null) {
    const start = kMatch.index;
    const end = start + kMatch[0].length;
    const surrounding = requestText.slice(Math.max(0, start - 6), Math.min(requestText.length, end + 8));
    const alreadyCovered = results.some(
      (r) => r.topic === 'budget' && r.start !== null && r.end !== null && overlaps(start, end, r.start, r.end)
    );
    if (!alreadyCovered && !CURRENCY_TOKEN.test(surrounding)) {
      pushRuleItem(
        start,
        end,
        'budget',
        'Budget',
        `Amount "${kMatch[0]}" without currency`,
        'No currency is named, so the actual budget cannot be confirmed.'
      );
    }
  }

  // 3. Holiday/event, month, or relative dates without a year
  const dateRules: VagueRule[] = [
    {
      pattern: HOLIDAY_PATTERN,
      category: 'Schedule',
      topic: 'timeline',
      label: (m) => `Date without year: "${m.trim()}"`,
      reason: () => 'No exact calendar date or year is specified.',
    },
    {
      pattern: MONTH_WITHOUT_YEAR_PATTERN,
      category: 'Schedule',
      topic: 'timeline',
      label: (m) => `Month without year: "${m.trim()}"`,
      reason: () => 'No year or specific day is stated for this date.',
    },
    {
      pattern: RELATIVE_DATE_PATTERN,
      category: 'Schedule',
      topic: 'timeline',
      label: (m) => `Relative timeframe: "${m.trim()}"`,
      reason: () => 'Relative date depends on when the message was sent and has no exact calendar date.',
    },
  ];

  for (const dRule of dateRules) {
    dRule.pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = dRule.pattern.exec(requestText)) !== null) {
      const text = m[0];
      const start = m.index;
      const end = start + text.length;
      // Avoid flagging ordinary English verb "may" unless capitalized or followed by a date number
      if (/^may$/i.test(text.trim()) && text.trim() === 'may') {
        continue;
      }
      const alreadyCovered = results.some(
        (r) => r.topic === 'timeline' && r.start !== null && r.end !== null && overlaps(start, end, r.start, r.end)
      );
      if (!alreadyCovered) {
        pushRuleItem(start, end, dRule.topic, dRule.category, dRule.label(text), dRule.reason(text));
      }
    }
  }

  return results;
}

const KEYWORD_TOPIC_CHECKS: Array<{
  topic: DecisionTopic;
  regex: RegExp;
  label: string;
}> = [
  { topic: 'goal', regex: /\b(website|site|app|store|shop|landing page|portfolio|bakery|blog|redesign)\b/i, label: 'Project type stated' },
  { topic: 'audience', regex: /\b(customers?|clients?|visitors?|users?|students?|patients?|buyers?|members?)\b/i, label: 'Audience mentioned' },
  { topic: 'pages', regex: /\b(menu page|home page|about page|contact page|landing page|pages?|screens?)\b/i, label: 'Pages mentioned' },
  {
    topic: 'features',
    regex: /\b(contact form|create accounts?|sign up|login|pay online|payment|checkout|chat with support|chat|booking|search|form)\b/i,
    label: 'Feature mentioned',
  },
  { topic: 'content', regex: /\b(copy|content|text|articles?|blog posts?|write)\b/i, label: 'Content source mentioned' },
  { topic: 'assets', regex: /\b(photos?|images?|logo|brand|videos?|send the photos)\b/i, label: 'Asset responsibility stated' },
  { topic: 'timeline', regex: /\b(launch|live|deadline|by\s+\w+|before\s+\w+)\b/i, label: 'Timeline mentioned' },
  { topic: 'budget', regex: /\b(budget|\d+\s*k|\$\d+|£\d+|€\d+|₹\d+)\b/i, label: 'Budget mentioned' },
  { topic: 'hosting', regex: /\b(host|hosting|domain|server|aws|vercel|netlify)\b/i, label: 'Hosting mentioned' },
  { topic: 'maintenance', regex: /\b(maint|maintenance|support plan|updates? after|ongoing)\b/i, label: 'Maintenance mentioned' },
  { topic: 'approval', regex: /\b(approv|sign[- ]?off|review)\b/i, label: 'Approval mentioned' },
  { topic: 'definition of done', regex: /\b(done when|acceptance criteria|complete when|ready to launch)\b/i, label: 'Completion criteria mentioned' },
];

function findVagueTerm(text: string): string | null {
  for (const rule of VAGUE_TERM_RULES) {
    const regex = new RegExp(`\\b${escapeRegex(rule.term)}\\b`, 'i');
    const hit = regex.exec(text);
    if (hit) return hit[0].toLowerCase();
  }
  return null;
}

function findDateWithoutYear(text: string): string | null {
  MONTH_WITHOUT_YEAR_PATTERN.lastIndex = 0;
  const monthHit = MONTH_WITHOUT_YEAR_PATTERN.exec(text);
  if (monthHit && monthHit[0].trim() !== 'may') {
    return monthHit[0].trim();
  }
  HOLIDAY_PATTERN.lastIndex = 0;
  const holidayHit = HOLIDAY_PATTERN.exec(text);
  if (holidayHit) return holidayHit[0].trim();
  RELATIVE_DATE_PATTERN.lastIndex = 0;
  const relHit = RELATIVE_DATE_PATTERN.exec(text);
  if (relHit) return relHit[0].trim();
  return null;
}

function isClearClientOwnershipStatement(text: string, topic: DecisionTopic): boolean {
  if (topic !== 'assets' && topic !== 'content') return false;
  if (!CLIENT_SUPPLIED_OWNERSHIP_RE.test(text)) return false;
  if (findVagueTerm(text) !== null) return false;
  return true;
}

function expandSplitDateInSpan(
  requestText: string,
  start: number,
  end: number
): { start: number; end: number; matchedText: string } {
  let s = start;
  let e = end;
  const current = requestText.slice(s, e);

  // If span starts with a month name (e.g. "March"), include preceding day number ("15 ").
  const monthStartRx = new RegExp(`^(?:${MONTH_WORDS})\\b`, 'i');
  if (monthStartRx.test(current.trimStart())) {
    const before = requestText.slice(Math.max(0, s - 8), s);
    const dayBefore = /(\d{1,2}(?:st|nd|rd|th)?\s+)$/i.exec(before);
    if (dayBefore) {
      s -= dayBefore[1].length;
    }
  }

  // If span ends with a day number (e.g. "launch by 15"), include following month name (" March").
  const after = requestText.slice(e, Math.min(requestText.length, e + 20));
  const monthAfter = new RegExp(`^(\\s+(?:${MONTH_WORDS})\\b(?:\\s*,?\\s*\\d{4})?)`, 'i').exec(after);
  if (/\b\d{1,2}(?:st|nd|rd|th)?$/.test(current.trimEnd()) && monthAfter) {
    e += monthAfter[1].length;
  }

  return { start: s, end: e, matchedText: requestText.slice(s, e) };
}

function enforceDeterministicReviewRules(
  requestText: string,
  inputItems: ReviewItem[],
  inputQuestions: ReviewQuestion[],
  hasExplicitBudgetInReq: boolean
): { items: ReviewItem[]; questions: ReviewQuestion[] } {
  const items: ReviewItem[] = [];

  // 1. Expand split dates, remove unsupported non-missing items, downgrade vague/approx/no-year items,
  //    and promote clear client asset/content ownership ("We will send photos later") to confirmed.
  for (const orig of inputItems) {
    let item: ReviewItem = { ...orig };

    // Drop/convert fake budget items when no money/currency/budget word is in the request text.
    if (
      item.topic === 'budget' &&
      item.status !== 'missing' &&
      !hasExplicitBudgetInReq &&
      !/\b(?:budget|cost|price|fee|pay|rate|quote|money|rupees?|dollars?|pounds?|euros?|inr|usd|gbp|eur|\d+\s*k)\b|[₹$€£¥]/i.test(
        requestText
      )
    ) {
      item = {
        ...item,
        status: 'missing',
        quote: null,
        start: null,
        end: null,
        reason: TOPIC_MISSING_REASONS.budget,
        classification: undefined,
      };
    }

    // Never allow confirmed without a verified supporting quote located in requestText.
    // Keep unlocated model items as unclear so evidence verification surfaces them as Unsupported.
    if (item.status !== 'missing') {
      const located = item.quote ? locateQuoteInText(requestText, item.quote) : null;
      if (!located) {
        item.status = 'unclear';
        item.start = null;
        item.end = null;
        if (item.evidence && item.evidence.length > 0) {
          // Preserve candidate evidence spans so verifyRequirementEvidence marks them Unsupported.
        } else if (item.quote) {
          item.evidence = [{ sourceId: item.sourceId || 'request', exactText: item.quote }];
        }
        items.push(item);
        continue;
      }
      const expanded = expandSplitDateInSpan(requestText, located.start, located.end);
      item.quote = expanded.matchedText;
      item.start = expanded.start;
      item.end = expanded.end;

      // Also check if the immediately surrounding short clause for pages/budget/assets contains "around"/"~"/date without year.
      const beforeChunk = requestText.slice(Math.max(0, expanded.start - 10), expanded.start);
      const afterChunk = requestText.slice(expanded.end, Math.min(requestText.length, expanded.end + 12));
      const approxPrefix = /((?:around|about|approx\.?|approximately|roughly)\s+|~\s*)$/i.exec(beforeChunk);
      if (approxPrefix && (item.topic === 'pages' || item.topic === 'budget' || item.topic === 'timeline')) {
        const newStart = expanded.start - approxPrefix[1].length;
        item.start = newStart;
        item.quote = requestText.slice(newStart, expanded.end);
      }

      // Check deterministic rules against quote.
      const vagueHit = findVagueTerm(item.quote);
      const approxHit = APPROX_TERM_RE.exec(item.quote)?.[0] ?? null;
      const noYearDate = findDateWithoutYear(item.quote);

      // Clear ownership statement for images/files/content is Settled even without a delivery date.
      if (isClearClientOwnershipStatement(item.quote, item.topic) && !approxHit) {
        item.status = 'confirmed';
        item.classification = undefined;
        item.reason = 'Client stated who supplies these files or content.';
      } else if (item.status === 'confirmed' && (vagueHit || approxHit || noYearDate)) {
        item.status = 'unclear';
        if (noYearDate) {
          item.reason = `Date "${noYearDate}" is missing a year or exact day.`;
        } else if (approxHit) {
          item.reason = `Approximate wording ("${approxHit.toLowerCase()}") needs an exact figure.`;
        } else if (vagueHit) {
          item.reason = `Contains vague term "${vagueHit}".`;
        }
      } else if (
        item.topic === 'timeline' &&
        item.status === 'confirmed' &&
        /\b\d{1,2}\s*$/.test(item.quote.trimEnd()) &&
        new RegExp(`^\\s+(?:${MONTH_WORDS})\\b`, 'i').test(afterChunk)
      ) {
        item.status = 'unclear';
      }
    }

    items.push(item);
  }

  // 2. Ensure any "around N pages" / vague / no-year phrases in the request are represented as unclear
  //    (and drop duplicate missing placeholders for topics that already have confirmed or unclear items).
  const approxPagesMatch = /\b((?:around|about|approx\.?|approximately|roughly)\s+\d+\s+(?:pages?|screens?|sections?)|~\s*\d+\s+(?:pages?|screens?|sections?))/i.exec(requestText);
  if (approxPagesMatch) {
    const start = approxPagesMatch.index;
    const end = start + approxPagesMatch[1].length;
    const hasCoveringUnclear = items.some(
      (i) =>
        i.topic === 'pages' &&
        i.status === 'unclear' &&
        i.start !== null &&
        i.end !== null &&
        overlaps(i.start, i.end, start, end)
    );
    if (!hasCoveringUnclear) {
      // Downgrade any overlapping confirmed pages item instead of keeping it settled.
      const overlapConfirmed = items.find(
        (i) =>
          i.topic === 'pages' &&
          i.status === 'confirmed' &&
          i.start !== null &&
          i.end !== null &&
          overlaps(i.start, i.end, start, end)
      );
      if (overlapConfirmed) {
        overlapConfirmed.status = 'unclear';
        overlapConfirmed.quote = approxPagesMatch[1];
        overlapConfirmed.start = start;
        overlapConfirmed.end = end;
        overlapConfirmed.reason = 'Approximate page count needs an exact page list.';
      } else {
        items.push({
          id: `rule-pages-approx-${start}`,
          status: 'unclear',
          category: TOPIC_CATEGORIES.pages,
          label: approxPagesMatch[1].charAt(0).toUpperCase() + approxPagesMatch[1].slice(1),
          quote: approxPagesMatch[1],
          start,
          end,
          reason: 'Approximate page count needs an exact page list.',
          topic: 'pages',
          origin: 'rule',
        });
      }
    }
  }

  // Ensure clear client asset/content ownership in text (e.g. "We will send photos later") is confirmed.
  const ownershipMatch = CLIENT_SUPPLIED_OWNERSHIP_RE.exec(requestText);
  if (ownershipMatch) {
    const bounds = findSentenceBounds(requestText, ownershipMatch.index, ownershipMatch.index + ownershipMatch[0].length);
    const clause = requestText.slice(bounds.start, bounds.end).trim();
    if (cleanWordCount(clause) <= 15 && findVagueTerm(clause) === null) {
      const targetTopic: DecisionTopic = /\b(copy|content|text|articles?|bios?)\b/i.test(ownershipMatch[0])
        ? 'content'
        : 'assets';
      const existingTopicItems = items.filter((i) => i.topic === targetTopic);
      const hasFullOwnershipConfirmed = existingTopicItems.some(
        (i) => i.status === 'confirmed' && CLIENT_SUPPLIED_OWNERSHIP_RE.test(i.quote ?? '')
      );
      if (!hasFullOwnershipConfirmed) {
        const updatable =
          existingTopicItems.find((i) => i.status === 'confirmed') ??
          existingTopicItems.find((i) => i.status === 'unclear' || i.status === 'missing');
        if (updatable) {
          updatable.status = 'confirmed';
          updatable.quote = clause;
          updatable.start = bounds.start;
          updatable.end = bounds.start + clause.length;
          updatable.label = clause.charAt(0).toUpperCase() + clause.slice(1);
          updatable.reason = 'Client stated who supplies these files or content.';
          updatable.classification = undefined;
        } else {
          items.push({
            id: `rule-owner-${targetTopic}-${bounds.start}`,
            status: 'confirmed',
            category: TOPIC_CATEGORIES[targetTopic],
            label: clause.charAt(0).toUpperCase() + clause.slice(1),
            quote: clause,
            start: bounds.start,
            end: bounds.start + clause.length,
            reason: 'Client stated who supplies these files or content.',
            topic: targetTopic,
            origin: 'rule',
          });
        }
      }
    }
  }

  // Remove redundant "missing" placeholder items for topics that now have a confirmed or unclear item.
  const populatedTopics = new Set<DecisionTopic>(
    items.filter((i) => i.status !== 'missing').map((i) => i.topic)
  );
  const cleanedItems = items.filter(
    (i) => i.status !== 'missing' || !populatedTopics.has(i.topic)
  );

  // Backfill any missing topic among the 12 decisions so every decision is always present.
  for (const topic of DECISION_TOPICS) {
    if (!cleanedItems.some((i) => i.topic === topic)) {
      cleanedItems.push({
        id: `missing-${topic}`,
        status: 'missing',
        category: TOPIC_CATEGORIES[topic],
        label: TOPIC_LABELS[topic],
        quote: null,
        start: null,
        end: null,
        reason: TOPIC_MISSING_REASONS[topic],
        topic,
        origin: 'rule',
      });
    }
  }

  // 3. Sanitize user-facing questions (strip raw [unclear] markers) and ensure date-without-year / approx-pages questions exist.
  const questions: ReviewQuestion[] = inputQuestions
    .filter((q) => {
      // Remove questions tied to a topic that is now completely confirmed (e.g. client-supplied assets ownership).
      const topicItems = cleanedItems.filter((i) => i.topic === q.topic);
      if (
        topicItems.length > 0 &&
        topicItems.every((i) => i.status === 'confirmed') &&
        q.classification !== 'actual_conflict' &&
        q.classification !== 'dependency' &&
        q.classification !== 'approval_dependency'
      ) {
        return false;
      }
      return true;
    })
    .map((q) => ({
      ...q,
      text: sanitizeUserFacingPlaceholder(q.text),
      ...(q.reason ? { reason: sanitizeUserFacingPlaceholder(q.reason) } : {}),
    }));

  // Ensure a question explicitly asks for the exact launch date + year when a date without a year is present.
  const hasExplicitFinalDateWithYear =
    /\b(?:final\s+(?:delivery|launch)\s+(?:deadline|date)|launch\s+date|go[- ]?live)\b[^.!?\n]{0,30}\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s*,?\s*\d{4}\b/i.test(
      requestText
    );
  const unclearNoYearItem = cleanedItems.find(
    (i) => i.topic === 'timeline' && i.status === 'unclear' && i.quote && findDateWithoutYear(i.quote) !== null
  );
  if (unclearNoYearItem && unclearNoYearItem.quote && !hasExplicitFinalDateWithYear) {
    const hasYearQuestion = questions.some(
      (q) =>
        q.topic === 'timeline' &&
        /\b(?:year|exact\s+(?:launch\s+)?date|calendar\s+date)\b/i.test(q.text)
    );
    if (!hasYearQuestion) {
      const noYear = findDateWithoutYear(unclearNoYearItem.quote) ?? unclearNoYearItem.quote;
      questions.push({
        id: `q-timeline-year-${unclearNoYearItem.start ?? 0}`,
        text: sanitizeUserFacingPlaceholder(
          `What is the exact launch date, including the year, for "${noYear}"?`
        ),
        priority: 1,
        topic: 'timeline',
        itemIds: [unclearNoYearItem.id],
        classification: 'missing_decision',
        evidenceQuotes: [unclearNoYearItem.quote],
        reason: 'The requested date is missing a year or exact calendar date.',
      });
    }
  }

  // Ensure an unclear pages item (e.g. "around 5 pages") generates a question for the exact pages.
  const unclearPagesItem = cleanedItems.find((i) => i.topic === 'pages' && i.status === 'unclear');
  if (unclearPagesItem && !questions.some((q) => q.topic === 'pages')) {
    questions.push({
      id: `q-pages-exact-${unclearPagesItem.start ?? 0}`,
      text: TOPIC_QUESTIONS.pages.text,
      priority: 1,
      topic: 'pages',
      itemIds: [unclearPagesItem.id],
      classification: 'missing_decision',
      ...(unclearPagesItem.quote ? { evidenceQuotes: [unclearPagesItem.quote] } : {}),
    });
  }

  return { items: cleanedItems, questions };
}

function findSentenceBounds(text: string, start: number, end: number): { start: number; end: number } {
  let s = start;
  while (s > 0) {
    const ch = text[s - 1];
    if (ch === '\n' || ch === '!' || ch === '?' || ch === ';') break;
    if (ch === '.' && /\s/.test(text[s] ?? '')) {
      const before = text.slice(Math.max(0, s - 3), s - 1);
      if (!/\bRs$/i.test(before) && !/\d$/.test(before)) break;
    }
    s--;
  }
  let e = end;
  while (e < text.length) {
    const ch = text[e];
    if (ch === '\n' || ch === '!' || ch === '?' || ch === ';') break;
    if (ch === '.' && (e + 1 >= text.length || /\s/.test(text[e + 1]))) {
      const before = text.slice(Math.max(0, e - 2), e);
      if (!/\bRs$/i.test(before)) break;
    }
    e++;
  }
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /\s/.test(text[e - 1])) e--;
  return { start: s, end: e };
}

function extractConcreteTopicClause(
  requestText: string,
  topic: DecisionTopic,
  matchStart: number,
  matchEnd: number,
  ruleItems: ReviewItem[]
): { start: number; end: number; matchedText: string } | null {
  if (topic !== 'pages' && topic !== 'budget') return null;
  const bounds = findSentenceBounds(requestText, matchStart, matchEnd);
  let clause = requestText.slice(bounds.start, bounds.end).trim();
  let clauseStart = bounds.start;
  let clauseEnd = bounds.start + clause.length;

  // Trim generic lead-in phrase for pages when a numbered list follows (e.g. "It should have 4 pages: ...").
  if (topic === 'pages') {
    const leadMatch = /^(?:it\s+should\s+have|we\s+need|need|include|just|about)\s+(\d+\s+(?:pages?|screens?)\s*:.*)$/i.exec(clause);
    if (leadMatch) {
      const offset = clause.indexOf(leadMatch[1]);
      if (offset >= 0) {
        clauseStart += offset;
        clause = leadMatch[1].trim();
        clauseEnd = clauseStart + clause.length;
      }
    }
    const looksConcrete = /:\s*\w+|\w+,\s*\w+/.test(clause);
    if (!looksConcrete) return null;
  } else if (topic === 'budget') {
    if (!hasExplicitBudgetInText(clause)) return null;
  }

  if (cleanWordCount(clause) > 15) return null;
  if (findVagueTerm(clause) !== null) return null;
  if (
    ruleItems.some(
      (r) => r.start !== null && r.end !== null && overlaps(clauseStart, clauseEnd, r.start, r.end)
    )
  ) {
    return null;
  }
  return { start: clauseStart, end: clauseEnd, matchedText: clause };
}

/**
 * Deterministic rule-only fallback when Gemini fails after retry.
 * Uses only the smallest matched phrase for Confirmed quotes and guarantees
 * no Confirmed quote ever contains a vague term.
 */
export function buildPartialReview(requestText: string, partialReason?: string): ReviewResult {
  const ruleItems = runDeterministicRules(requestText);
  const items: ReviewItem[] = [...ruleItems];
  const coveredTopics = new Set<DecisionTopic>(ruleItems.map((i) => i.topic));
  let seq = 0;

  for (const check of KEYWORD_TOPIC_CHECKS) {
    const match = check.regex.exec(requestText);
    if (!match) continue;
    const matchText = match[0].trim();
    const matchStart = match.index + match[0].indexOf(matchText);
    const matchEnd = matchStart + matchText.length;

    const alreadyUnclearOnSameExact = ruleItems.some(
      (r) => r.start !== null && r.end !== null && overlaps(matchStart, matchEnd, r.start, r.end)
    );
    if (alreadyUnclearOnSameExact) {
      coveredTopics.add(check.topic);
      continue;
    }

    const vagueHit = findVagueTerm(matchText);
    const expanded =
      !vagueHit
        ? extractConcreteTopicClause(requestText, check.topic, matchStart, matchEnd, ruleItems)
        : null;
    const located = expanded ?? locateQuoteInText(requestText, matchText);
    if (located && cleanWordCount(located.matchedText) <= 15) {
      const hasExplicitBudgetAmount =
        check.topic === 'budget' && hasExplicitBudgetInText(requestText);
      const hasExplicitTimelineDate =
        check.topic === 'timeline' && /\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s*,?\s*\d{4}|\d{4}-\d{2}-\d{2}\b/i.test(requestText);
      const isUnclearTopic =
        (check.topic === 'timeline' && !hasExplicitTimelineDate) ||
        (check.topic === 'budget' && !hasExplicitBudgetAmount) ||
        vagueHit !== null;
      const capitalized = located.matchedText.charAt(0).toUpperCase() + located.matchedText.slice(1);
      items.push({
        id: makeId('rule-topic', seq++),
        status: isUnclearTopic ? 'unclear' : 'confirmed',
        category: TOPIC_CATEGORIES[check.topic],
        label: isUnclearTopic ? check.label : capitalized,
        quote: located.matchedText,
        start: located.start,
        end: located.end,
        reason: vagueHit
          ? `Contains vague term "${vagueHit}".`
          : isUnclearTopic
            ? 'Mentioned in the request, though exact date or currency needs confirmation.'
            : 'Stated directly in the request.',
        topic: check.topic,
        origin: 'rule',
      });
      coveredTopics.add(check.topic);
    }
  }

  for (const topic of DECISION_TOPICS) {
    if (!coveredTopics.has(topic)) {
      items.push({
        id: makeId('missing', seq++),
        status: 'missing',
        category: TOPIC_CATEGORIES[topic],
        label: TOPIC_LABELS[topic],
        quote: null,
        start: null,
        end: null,
        reason: TOPIC_MISSING_REASONS[topic],
        topic,
        origin: 'rule',
      });
    }
  }

  // Attach deterministic uncertainty signals (missing decisions, scope uncertainties,
  // dependencies, approval dependencies) before missing-topic fallbacks.
  const signals = extractUncertaintySignals(requestText);
  const questions: ReviewQuestion[] = [];
  let qSeq = 0;

  for (const signal of signals) {
    const matchingItem = items.find(
      (i) =>
        i.start !== null &&
        i.end !== null &&
        overlaps(i.start, i.end, signal.start, signal.end)
    );
    let itemIds: string[] = [];
    if (matchingItem) {
      if (!matchingItem.classification) {
        matchingItem.classification = signal.classification;
      }
      if (matchingItem.status === 'confirmed' && (signal.classification === 'missing_decision' || signal.classification === 'scope_uncertainty')) {
        matchingItem.status = 'unclear';
        matchingItem.reason = signal.reason;
      }
      itemIds = [matchingItem.id];
    } else {
      const id = makeId('signal', seq++);
      items.push({
        id,
        status: signal.classification === 'dependency' || signal.classification === 'approval_dependency' ? 'confirmed' : 'unclear',
        category: TOPIC_CATEGORIES[signal.topic],
        label:
          signal.classification === 'dependency'
            ? 'Client dependency'
            : signal.classification === 'approval_dependency'
              ? 'Approval gate'
              : signal.classification === 'scope_uncertainty'
                ? 'Scope uncertainty'
                : 'Open decision',
        quote: signal.quote,
        start: signal.start,
        end: signal.end,
        reason: signal.reason,
        topic: signal.topic,
        origin: 'rule',
        classification: signal.classification,
      });
      itemIds = [id];
    }
    coveredTopics.add(signal.topic);
    questions.push({
      id: makeId('q', qSeq++),
      text: signal.question,
      priority: signal.priority,
      topic: signal.topic,
      itemIds,
      classification: signal.classification,
      evidenceQuotes: [signal.quote],
      reason: signal.reason,
    });
  }

  for (const topic of DECISION_TOPICS) {
    const hasTopicQuestion = questions.some((q) => q.topic === topic);
    if (hasTopicQuestion) continue;
    if (shouldSkipBoilerplateTopicQuestion(topic, requestText, items)) continue;
    const related = items.filter(
      (i) =>
        i.topic === topic &&
        i.status !== 'confirmed' &&
        i.classification !== 'compatible'
    );
    if (related.length > 0) {
      const quotes = related
        .map((r) => r.quote)
        .filter((q): q is string => Boolean(q && q.trim()))
        .slice(0, 2);
      questions.push({
        id: makeId('q', qSeq++),
        text: TOPIC_QUESTIONS[topic].text,
        priority: TOPIC_QUESTIONS[topic].priority,
        topic,
        itemIds: related.map((i) => i.id),
        classification: 'missing_decision',
        ...(quotes.length > 0 ? { evidenceQuotes: quotes } : {}),
      });
    }
  }

  const dedupedQuestions = dedupeQuestions(questions, requestText, items);
  const enforced = enforceDeterministicReviewRules(
    requestText,
    items,
    dedupedQuestions,
    hasExplicitBudgetInText(requestText)
  );
  const finalized = finalizeConflicts(requestText, enforced.items, enforced.questions, []);
  const verifiedItems = applyEvidenceVerificationToItems(
    finalized.items,
    finalized.conflicts,
    requestText
  );

  return {
    requestText,
    items: sortItems(verifiedItems),
    questions: finalized.questions.sort((a, b) => a.priority - b.priority),
    conflicts: finalized.conflicts,
    partial: true,
    partialReason:
      partialReason || 'The review service could not respond, so these notes come from built-in text rules only.',
  };
}

function sortItems(items: ReviewItem[]): ReviewItem[] {
  const order: Record<ItemStatus, number> = { confirmed: 0, unclear: 1, missing: 2 };
  return [...items].sort((a, b) => {
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    const aPos = a.start ?? Number.MAX_SAFE_INTEGER;
    const bPos = b.start ?? Number.MAX_SAFE_INTEGER;
    if (aPos !== bPos) return aPos - bPos;
    return a.label.localeCompare(b.label);
  });
}

function applyEvidenceVerificationToItems(
  items: ReviewItem[],
  conflicts: ReviewConflict[],
  requestText: string
): ReviewItem[] {
  const sources: ReviewSource[] = [
    {
      id: 'request',
      kind: 'request',
      label: 'Original request',
      text: requestText,
      addedAt: 0,
    },
  ];
  const conflictById = new Map(conflicts.map((c) => [c.id, c]));

  return items.map((item) => {
    const linkedConflict = item.conflictId ? conflictById.get(item.conflictId) : undefined;
    const hasConflict = Boolean(item.hasConflict || (linkedConflict && linkedConflict.status === 'open'));
    const statement = (item.statement ?? item.label ?? '').trim();

    // Build candidate evidence spans from explicit evidence array, conflict sides, or legacy quote.
    let candidateEvidence = item.evidence ? item.evidence.map((e) => ({ sourceId: e.sourceId, exactText: e.exactText })) : [];
    if (candidateEvidence.length === 0 && item.quote && item.quote.trim()) {
      candidateEvidence = [{ sourceId: item.sourceId || 'request', exactText: item.quote }];
    }
    if (linkedConflict && linkedConflict.status === 'open') {
      const addSpan = (sourceId: string, exactText: string) => {
        if (!exactText.trim()) return;
        const already = candidateEvidence.some(
          (e) => e.sourceId === sourceId && e.exactText.toLowerCase() === exactText.toLowerCase()
        );
        if (!already) candidateEvidence.push({ sourceId, exactText });
      };
      addSpan(linkedConflict.a.sourceId || 'request', linkedConflict.a.quote);
      addSpan(linkedConflict.b.sourceId || 'request', linkedConflict.b.quote);
    }

    const inferredType =
      item.evidenceType ??
      (item.status === 'missing'
        ? 'assumption'
        : candidateEvidence.length > 0 && item.origin === 'rule'
          ? 'direct_quote'
          : candidateEvidence.length > 0
            ? 'paraphrase'
            : 'assumption');

    const inferredConfidence =
      item.confidence ??
      (hasConflict
        ? 'low'
        : item.status === 'confirmed'
          ? 'high'
          : item.status === 'missing'
            ? 'medium'
            : 'medium');

    const inferredReason =
      item.evidenceReason ??
      (inferredType === 'assumption' && item.status === 'missing'
        ? 'Not stated by client.'
        : item.reason);

    const verified = verifyRequirementEvidence({
      statement,
      evidenceType: inferredType,
      evidence: candidateEvidence,
      confidence: inferredConfidence,
      reason: inferredReason,
      sources,
      hasConflict,
    });

    // Keep evidenceLabel and evidenceType aligned so exported JSON matches UI labels.
    let syncedLabel = verified.evidenceLabel;
    let syncedType = verified.evidenceType;
    if (
      item.status === 'unclear' &&
      (syncedLabel === 'direct_quote' || syncedLabel === 'paraphrase') &&
      item.quote &&
      (findVagueTerm(item.quote) !== null ||
        APPROX_TERM_RE.test(item.quote) ||
        findDateWithoutYear(item.quote) !== null)
    ) {
      syncedLabel = 'uncertain';
    } else if (syncedLabel === 'paraphrase') {
      syncedType = 'paraphrase';
    } else if (syncedLabel === 'assumption') {
      syncedType = 'assumption';
    }

    // Update quote/start/end from code-verified primary match when allowed.
    // Never keep fabricated offsets or treat unfound text as a verified quote.
    let nextQuote = item.quote;
    let nextStart = item.start;
    let nextEnd = item.end;
    if (verified.primaryMatch && verified.allowQuotationStyle) {
      nextQuote = verified.primaryMatch.matchedText;
      nextStart = verified.primaryMatch.start;
      nextEnd = verified.primaryMatch.end;
    } else if (syncedLabel === 'unsupported') {
      nextStart = null;
      nextEnd = null;
    } else if (syncedLabel === 'assumption' && !verified.primaryMatch) {
      nextQuote = null;
      nextStart = null;
      nextEnd = null;
    }

    return {
      ...item,
      statement: statement || item.label,
      quote: nextQuote,
      start: nextStart,
      end: nextEnd,
      evidenceType: syncedType,
      evidenceLabel: syncedLabel,
      evidence: verified.evidence,
      confidence: verified.confidence,
      evidenceReason: verified.evidenceReason,
      hasConflict,
    };
  });
}

function stripEmDash(value: string): string {
  return value.replace(/\s*[—–]\s*/g, ', ').trim();
}

function normalizeConflictKind(raw?: string): ConflictKind {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (cleaned === 'scope' || cleaned === 'value' || cleaned === 'exclusion') {
    return cleaned;
  }
  return 'scope';
}

function normalizeUncertaintyClassification(
  raw?: string
): UncertaintyClassification | undefined {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (
    cleaned === 'actual_conflict' ||
    cleaned === 'missing_decision' ||
    cleaned === 'scope_uncertainty' ||
    cleaned === 'dependency' ||
    cleaned === 'approval_dependency' ||
    cleaned === 'compatible'
  ) {
    return cleaned;
  }
  return undefined;
}

function questionSimilarity(a: string, b: string): number {
  const tokA = new Set(significantTokens(a));
  const tokB = new Set(significantTokens(b));
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let shared = 0;
  for (const t of tokA) {
    if (tokB.has(t)) shared++;
  }
  return shared / Math.max(1, Math.min(tokA.size, tokB.size));
}

const VISUAL_STYLE_VAGUE_TERMS = new Set([
  'modern',
  'clean',
  'professional',
  'minimal',
  'premium',
  'nice',
  'fresh',
  'sleek',
]);

function isStyleOnlyVagueItem(item: ReviewItem): boolean {
  const q = (item.quote ?? '').trim().toLowerCase().replace(/[.,;!?]+$/g, '');
  return VISUAL_STYLE_VAGUE_TERMS.has(q);
}

const EXPLICIT_GOAL_PATTERN =
  /\b(?:(?:main\s+|primary\s+)?(?:goal|objective|purpose|aim)\s+(?:is|of)|designed\s+to|built\s+to|help(?:s|ing)?\s+(?:us|customers|users|visitors|members|clients|patients|students)\b|to\s+(?:generate|increase|grow|boost|drive|convert|attract|capture|sell|showcase|promote|accept|book|collect|automate|streamline|replace|redesign|display|allow))\b/i;

const CONCRETE_PAGE_NAME_PATTERN =
  /\b(?:home|about|contact|services?|programs?|trainers?|pricing|plans?|faq|blog|menu|gallery|portfolio|shop|store|products?|checkout|cart|testimonials?|team|careers?|privacy|terms|dashboard|login|sign\s*up|register|booking|schedule|classes|courses?|events?|locations?|membership)\b/gi;

const EXPLICIT_PAYMENT_PATTERN =
  /\b(?:online\s+payments?|payment\s+gateway|accept\s+payments?|pay\s+online|collect\s+payments?|membership\s+payments?|checkout|razorpay|cashfree|stripe|paypal|phonepe|paytm|upi)\b/i;

const PAYMENT_NEGATION_BEFORE_PATTERN =
  /\b(?:no|without|exclude|excluding|skip|don['’]?t\s+(?:want|need|include)|not\s+sure\s+(?:if|whether)\s+(?:we\s+)?need|whether\s+(?:we\s+)?need)\s+(?:an?\s+)?$/i;

function hasExplicitGoalInText(requestText: string, items: ReviewItem[]): boolean {
  if (items.some((i) => i.topic === 'goal' && i.status === 'confirmed')) return true;
  return EXPLICIT_GOAL_PATTERN.test(requestText);
}

function hasExplicitPagesInText(requestText: string, items: ReviewItem[]): boolean {
  if (items.some((i) => i.topic === 'pages' && i.status === 'confirmed')) return true;
  // Require at least 2 distinct concrete page names so a single stray word like "blog" or "contact" isn't treated as a full sitemap.
  const matches = new Set<string>();
  CONCRETE_PAGE_NAME_PATTERN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CONCRETE_PAGE_NAME_PATTERN.exec(requestText)) !== null) {
    matches.add(m[0].toLowerCase().replace(/s$/, ''));
  }
  return matches.size >= 2;
}

function hasExplicitPaymentsInText(requestText: string, items: ReviewItem[] = []): boolean {
  if (
    items.some(
      (i) =>
        i.status === 'confirmed' &&
        /\b(?:online\s+payments?|payment\s+gateway|accept\s+payments?|pay\s+online|checkout|razorpay|cashfree|stripe|paypal)\b/i.test(
          `${i.label} ${i.quote ?? ''}`
        )
    )
  ) {
    return true;
  }
  const match = EXPLICIT_PAYMENT_PATTERN.exec(requestText);
  if (!match) return false;
  const before = requestText.slice(Math.max(0, match.index - 32), match.index);
  if (PAYMENT_NEGATION_BEFORE_PATTERN.test(before)) return false;
  return true;
}

function isConstraintPricedAsDeliverableQuestion(text: string): boolean {
  const asksSeparatePricing =
    /\b(?:priced?\s+separately|separate(?:ly)?\s+(?:priced?|deliverable|fee|cost|charge)|additional\s+deliverable|included\s+in\s+(?:the\s+)?(?:agreed\s+)?scope\s+and\s+priced|bill(?:ed)?\s+separately|extra\s+deliverable)\b/i.test(
      text
    );
  if (!asksSeparatePricing) return false;
  if (isConstraintOnlyQuote(text)) return true;
  const quotedSegments = text.match(/["“]([^"”]{3,120})["”]/g) ?? [];
  return quotedSegments.some((seg) => isConstraintOnlyQuote(seg.slice(1, -1)));
}

function getQuestionDecisionKey(q: Pick<ReviewQuestion, 'text' | 'topic' | 'evidenceQuotes' | 'fromConflict'>): string | null {
  const combined = `${q.text} ${(q.evidenceQuotes ?? []).join(' ')}`.toLowerCase();
  const qText = q.text.toLowerCase();

  // Separate payment method/gateway selection from whether online payments are required at all.
  if (
    /\b(?:razorpay|cashfree|stripe|paypal|phonepe|paytm|upi|square|ccavenue|payu|payment\s+(?:gateway|provider|method|processor))\b/i.test(
      qText
    ) &&
    /\b(?:which|choose|between|or|vs\.?|decide|prefer|select|integrate|provider|method|gateway|use)\b/i.test(
      qText
    ) &&
    !/\b(?:do\s+you\s+need\s+online\s+payments?|should\s+(?:we|the\s+site)\s+(?:include|support|accept)\s+online\s+payments?|are\s+online\s+payments?\s+(?:required|needed))\b/i.test(
      qText
    )
  ) {
    return 'payment_method';
  }
  if (
    /\b(?:online\s+payments?|accept\s+payments?|pay\s+online|collect\s+payments?|payment\s+feature|payment\s+option|payments?\s+at\s+launch|need\s+(?:online\s+)?payments?|require\s+(?:online\s+)?payments?)\b/i.test(
      qText
    ) ||
    (q.topic === 'features' && /\bpayment\b/i.test(qText) && !/\b(?:gateway|provider|method)\b/i.test(qText))
  ) {
    return 'payment_requirement';
  }
  if (/\b(?:revision|revisions|tweaks?|edit\s+rounds?|unlimited\s+revisions?)\b/i.test(combined)) {
    return 'revision_limit';
  }
  if (
    /\b(?:hosting|domain)\b/i.test(qText) &&
    /\b(?:cost|fee|pay|own|owner|ownership|manage|account|arrange|who|include|exclude|third[-\s]?party)\b/i.test(qText)
  ) {
    return 'hosting_ownership_cost';
  }
  if (q.fromConflict && q.topic === 'timeline') {
    return 'timeline_conflict';
  }
  if (/\b(?:remaining|allocat)\b/i.test(qText) && q.topic === 'budget') {
    return 'budget_allocation';
  }
  if (
    /\b(?:shopify|wordpress|webflow|wix|squarespace|platform)\b/i.test(qText) &&
    /\b(?:which|between|or|vs\.?|choose|decide)\b/i.test(qText)
  ) {
    return 'platform_choice';
  }
  if (
    /\b(?:main\s+result|main\s+goal|primary\s+goal|project\s+goal|goal\s+of\s+the\s+project|main\s+objective|primary\s+objective)\b/i.test(
      qText
    )
  ) {
    return 'project_goal';
  }
  if (
    /\b(?:which\s+(?:specific\s+)?pages|what\s+pages|pages\s+or\s+screens|how\s+many\s+pages|page\s+list)\b/i.test(
      qText
    )
  ) {
    return 'required_pages';
  }
  if (
    !q.fromConflict &&
    /\b(?:what\s+is|when\s+is|confirm)\s+(?:the\s+)?(?:target\s+|final\s+)?(?:launch|delivery|completion)\s+date\b/i.test(
      qText
    )
  ) {
    return 'target_launch_date';
  }
  if (
    !q.fromConflict &&
    /\b(?:will\s+you\s+(?:supply|provide|share)|who\s+(?:will\s+)?(?:supply|provide))\b[^?]{0,60}\b(?:logo|photos?|images?|brand\s+files?|assets?)\b/i.test(
      qText
    )
  ) {
    return 'assets_supply';
  }
  return null;
}

function hasExplicitBudgetInText(requestText: string): boolean {
  if (/\bbudget\b[^.!?\n;]{0,30}\b(?:not\s+(?:yet\s+)?confirmed|tbd|unclear|undecided|unknown)\b/i.test(requestText)) {
    return false;
  }
  return /(?:[$£€₹¥]\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s*(?:usd|inr|eur|gbp|aud|cad|sgd|rs\.?|rupees?|dollars?|pounds?|euros?)\b)/i.test(
    requestText
  );
}

function hasExplicitContentInText(requestText: string): boolean {
  if (/\b(?:copy(?:writing)?|content|text)\b[^.!?\n;]{0,40}\b(?:not\s+(?:yet\s+)?confirmed|tbd|unclear|undecided|later)\b/i.test(requestText)) {
    return false;
  }
  return /\b(?:copy(?:writing)?|content|text|articles?)\b[^.!?\n;]{0,50}\b(?:will\s+be\s+(?:supplied|provided|written|delivered|sent)\s+by|written\s+by|handled\s+by|provided\s+by|supplied\s+by)\b|\b(?:we(?:'ll|\s+will)|our\s+(?:team|writer|editor|marketing))\s+(?:write|supply|provide|deliver)\s+(?:all\s+)?(?:the\s+)?(?:copy|content|text)\b/i.test(
    requestText
  );
}

function hasExplicitMaintenanceInText(requestText: string): boolean {
  if (/\b(?:maintenance|updates?|backups?)\b[^.!?\n;]{0,40}\b(?:not\s+(?:yet\s+)?confirmed|tbd|unclear|undecided)\b/i.test(requestText)) {
    return false;
  }
  return /\b(?:will\s+(?:handle|manage|maintain|take\s+care\s+of)|handles?|manages?|responsible\s+for)\s+[^.!?\n;]{0,50}\b(?:ongoing\s+)?(?:updates?|backups?|maintenance|fixes|support)\b/i.test(
    requestText
  );
}

function hasExplicitApprovalInText(requestText: string): boolean {
  if (/\b(?:approval|sign[-\s]?off)\b[^.!?\n;]{0,40}\b(?:not\s+(?:yet\s+)?confirmed|tbd|unclear|undecided)\b/i.test(requestText)) {
    return false;
  }
  return /\b(?:gives?\s+(?:final\s+)?approval|approves?\b|signs?\s+off\b|final\s+approval\s+(?:from|by)|sign[-\s]?off\s+by)\b/i.test(
    requestText
  );
}

function hasExplicitAudienceInText(requestText: string): boolean {
  return /\b(?:target\s+audience\s+is|aimed\s+at|built\s+for|designed\s+for|from\s+(?:local\s+)?(?:families|customers|clients|buyers|students|patients|members|visitors|businesses|startups|teams))\b/i.test(
    requestText
  );
}

function hasExplicitDefinitionOfDoneInText(requestText: string): boolean {
  return /\b(?:done\s+when|complete\s+when|accepted\s+(?:as\s+complete\s+)?when|acceptance\s+criteria\s*[:\-]|definition\s+of\s+done\s*[:\-])\b/i.test(
    requestText
  );
}

const EXCLUDED_FEATURE_TERMS: Array<{ term: string; excludeRx: RegExp; mentionRx: RegExp }> = [
  {
    term: 'admin panel',
    excludeRx: /\b(?:no\s+admin(?:\s+panel)?|without\s+(?:an?\s+)?admin(?:\s+panel)?|do\s+not\s+(?:need|want|include)\s+(?:an?\s+)?admin(?:\s+panel)?|don['’]?t\s+(?:need|want|include)\s+(?:an?\s+)?admin(?:\s+panel)?|exclud(?:e|ed|ing)\s+(?:the\s+)?admin(?:\s+panel)?|admin\s+panel\s+is\s+(?:not\s+needed|not\s+required|excluded|out\s+of\s+scope))\b/i,
    mentionRx: /\badmin(?:\s+panel)?\b/i,
  },
  {
    term: 'cms',
    excludeRx: /\b(?:no\s+cms|no\s+admin\s+panel\s+or\s+cms|without\s+(?:a\s+)?cms|exclud(?:e|ed|ing)\s+(?:the\s+)?cms|cms\s+is\s+(?:not\s+needed|not\s+required|excluded))\b/i,
    mentionRx: /\bcms\b/i,
  },
];

function asksAboutExplicitlyExcludedFeature(questionText: string, requestText: string): boolean {
  if (!requestText) return false;
  for (const entry of EXCLUDED_FEATURE_TERMS) {
    if (entry.excludeRx.test(requestText) && entry.mentionRx.test(questionText)) {
      return true;
    }
  }
  return false;
}

function hasExplicitAssetsInText(requestText: string): boolean {
  if (/\b(?:assets?|images?|photos?|logo)\b[^.!?\n;]{0,40}\b(?:not\s+(?:yet\s+)?confirmed|not\s+yet\s+ready|tbd|unclear|undecided|missing|later)\b/i.test(requestText)) {
    return false;
  }
  return /\b(?:client|we|our\s+team)\s+(?:will\s+|must\s+)?(?:provide|supply|share|send)\s+[^.!?\n;]{0,80}\b(?:assets?|images?|photos?|logo)\b|\ball\s+[^.!?\n;]{0,80}\b(?:assets?|images?|photos?|logo)\b[^.!?\n;]{0,80}\b(?:(?:are|will\s+be)\s+)?(?:supplied|available|approved|provided|shared|sent)\b/i.test(
    requestText
  );
}

function hasExplicitTimelineInText(requestText: string): boolean {
  if (
    /\b(?:final\s+(?:delivery\s+)?(?:deadline|launch(?:\s+date)?)|target\s+launch(?:\s+date)?|launch\s+(?:date|on|by)|delivery\s+(?:deadline|date)|completed?\s+by)\b[^.!?\n;]{0,30}\b(?:not\s+(?:yet\s+)?confirmed|tbd|unclear|undecided|tentative|approx(?:imately)?)\b/i.test(
      requestText
    )
  ) {
    return false;
  }
  return /\b(?:final\s+(?:delivery\s+)?(?:deadline|launch(?:\s+date)?)|target\s+launch(?:\s+date)?|launch\s+(?:date|on|by)|deliver(?:y|ed)?\s+(?:deadline|date|by)|completed?\s+by|handover\s+(?:date|on|by))\b[^.!?\n;]{0,25}\b(?:\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*\d{4}|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}\s*,?\s*\d{4}|\d{4}-\d{2}-\d{2})\b/i.test(
    requestText
  );
}

function shouldSkipBoilerplateTopicQuestion(
  topic: DecisionTopic,
  requestText: string,
  items: ReviewItem[]
): boolean {
  const topicItems = items.filter((i) => i.topic === topic);
  const hasMissing = topicItems.some((i) => i.status === 'missing');
  const hasConfirmed = topicItems.some((i) => i.status === 'confirmed');
  const unresolved = topicItems.filter(
    (i) => i.status !== 'confirmed' && i.classification !== 'compatible'
  );

  // Never emit generic goal boilerplate when a goal is already stated or only visual style adjectives are vague.
  if (topic === 'goal') {
    if (hasExplicitGoalInText(requestText, items)) return true;
    if (unresolved.length > 0 && unresolved.every((i) => i.status === 'unclear' && isStyleOnlyVagueItem(i))) {
      return true;
    }
  }

  // Never emit generic pages boilerplate when concrete pages are already explicitly listed.
  if (topic === 'pages' && hasExplicitPagesInText(requestText, items) && !hasMissing) {
    return true;
  }

  // Never emit generic boilerplate for topics that already have complete explicit answers in the brief.
  if (topic === 'timeline' && hasExplicitTimelineInText(requestText)) return true;
  if (topic === 'budget' && hasExplicitBudgetInText(requestText)) return true;
  if (topic === 'content' && hasExplicitContentInText(requestText)) return true;
  if (topic === 'assets' && hasExplicitAssetsInText(requestText)) return true;
  if (topic === 'maintenance' && hasExplicitMaintenanceInText(requestText)) return true;
  if (topic === 'approval' && hasExplicitApprovalInText(requestText)) return true;
  if (topic === 'audience' && hasExplicitAudienceInText(requestText)) return true;
  if (topic === 'definition of done' && hasExplicitDefinitionOfDoneInText(requestText)) return true;

  // Never emit generic missing-topic boilerplate for any topic that already has a confirmed core answer and is not missing.
  if (hasConfirmed && !hasMissing) {
    return true;
  }

  return false;
}

function dedupeQuestions(
  questions: ReviewQuestion[],
  requestText = '',
  items: ReviewItem[] = []
): ReviewQuestion[] {
  const result: ReviewQuestion[] = [];
  const paymentsAlreadyStated = requestText ? hasExplicitPaymentsInText(requestText, items) : false;
  const hasPaymentMethodChoice = questions.some((q) => getQuestionDecisionKey(q) === 'payment_method');

  // Prefer conflict questions first, then lower priority number, then payment_method over generic payment_requirement, then evidence-backed questions.
  const ranked = [...questions].sort((a, b) => {
    const aConflict = a.fromConflict ? 0 : 1;
    const bConflict = b.fromConflict ? 0 : 1;
    if (aConflict !== bConflict) return aConflict - bConflict;
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aKey = getQuestionDecisionKey(a);
    const bKey = getQuestionDecisionKey(b);
    if (aKey === 'payment_method' && bKey === 'payment_requirement') return -1;
    if (bKey === 'payment_method' && aKey === 'payment_requirement') return 1;
    const aEvidence = a.evidenceQuotes?.length ?? 0;
    const bEvidence = b.evidenceQuotes?.length ?? 0;
    if (aEvidence !== bEvidence) return bEvidence - aEvidence;
    return b.text.length - a.text.length;
  });

  for (const candidate of ranked) {
    // Drop questions that treat deadlines, budget limits, or quality expectations as separately priced deliverables.
    if (!candidate.fromConflict && isConstraintPricedAsDeliverableQuestion(candidate.text)) {
      continue;
    }

    // Drop questions asking about explicitly excluded features (e.g. "no admin panel").
    if (!candidate.fromConflict && asksAboutExplicitlyExcludedFeature(candidate.text, requestText)) {
      continue;
    }

    const candKey = getQuestionDecisionKey(candidate);

    // Separate payment method selection from payment requirement: never ask if online payments are needed when already stated or when a gateway choice question exists.
    if (
      !candidate.fromConflict &&
      candKey === 'payment_requirement' &&
      (hasPaymentMethodChoice || paymentsAlreadyStated)
    ) {
      continue;
    }

    // Never ask generic boilerplate questions when the brief already explicitly answers them.
    if (!candidate.fromConflict && candKey === 'project_goal' && requestText && hasExplicitGoalInText(requestText, items)) {
      continue;
    }
    if (!candidate.fromConflict && candKey === 'required_pages' && requestText && hasExplicitPagesInText(requestText, items)) {
      continue;
    }
    if (!candidate.fromConflict && candKey === 'target_launch_date' && requestText && hasExplicitTimelineInText(requestText)) {
      continue;
    }
    if (!candidate.fromConflict && candKey === 'assets_supply' && requestText && hasExplicitAssetsInText(requestText)) {
      continue;
    }

    const normText = candidate.text.toLowerCase().replace(/\s+/g, ' ').trim();
    const isDuplicate = result.some((existing) => {
      if (existing.fromConflict && candidate.fromConflict) return false;
      const existingNorm = existing.text.toLowerCase().replace(/\s+/g, ' ').trim();
      if (existingNorm === normText) return true;

      // Cross-topic semantic decision-key deduplication: one question per decision.
      const existingKey = getQuestionDecisionKey(existing);
      if (candKey && existingKey && candKey === existingKey && !candidate.fromConflict) {
        return true;
      }

      // Cross-topic high lexical overlap deduplication.
      if (!candidate.fromConflict && questionSimilarity(existing.text, candidate.text) >= 0.78) {
        return true;
      }

      if (existing.topic === candidate.topic) {
        if (questionSimilarity(existing.text, candidate.text) >= 0.72) {
          return true;
        }
        // If an evidence-backed conflict/signal question shares the same quote on the same topic, avoid repeating.
        if (
          existing.fromConflict &&
          candidate.evidenceQuotes?.length &&
          existing.evidenceQuotes?.length &&
          candidate.evidenceQuotes.some((q) =>
            existing.evidenceQuotes!.some((eq) => eq.toLowerCase() === q.toLowerCase())
          )
        ) {
          return true;
        }
      }
      return false;
    });
    if (!isDuplicate) {
      result.push(candidate);
    }
  }
  return result;
}

/**
 * Merges model conflicts, deterministic rules, and optional chunk discrepancies,
 * filters out false-positive conflicts (compatible requirements, sub-budgets inside
 * totals, milestones, undecided choices, dependencies, approval gates), demotes
 * overlapping confirmed items only for genuine Actual Conflicts, and adds one
 * evidence-backed Priority 1 question per open conflict.
 */
function finalizeConflicts(
  requestText: string,
  items: ReviewItem[],
  questions: ReviewQuestion[],
  rawModelConflicts: ModelReviewPayload['conflicts'],
  chunkDiscrepancies?: ChunkDiscrepancyInput[]
): { items: ReviewItem[]; questions: ReviewQuestion[]; conflicts: ReviewConflict[] } {
  const candidates: RawConflictCandidate[] = [];
  const reclassifiedQuestions: ReviewQuestion[] = [];
  let rSeq = 0;

  const pushReclassifiedQuestion = (
    classification: Exclude<UncertaintyClassification, 'actual_conflict' | 'compatible'>,
    topic: DecisionTopic,
    quoteA: string,
    quoteB: string,
    reason: string,
    suggestedQuestion?: string
  ) => {
    // Pick the actionable/uncertain quote so pure constraints (deadlines, budget limits, quality expectations) are never framed as separately priced items.
    const isRevPair = isRevisionLimitPhrase(quoteA) || isRevisionLimitPhrase(quoteB);
    const aIsConstraint = isConstraintOnlyQuote(quoteA);
    const bIsConstraint = isConstraintOnlyQuote(quoteB);
    const actionableQuote = !bIsConstraint ? quoteB : !aIsConstraint ? quoteA : null;

    let text = suggestedQuestion;
    if (!text) {
      if (isRevPair) {
        text = 'How many revision rounds should be included so open-ended changes do not threaten the agreed delivery date?';
      } else if (classification === 'scope_uncertainty') {
        if (!actionableQuote) return;
        text = `Should \u201C${actionableQuote}\u201D be included in the agreed scope, or left out for now?`;
      } else if (classification === 'approval_dependency') {
        text = `What turnaround time should we plan for the approval step mentioned (\u201C${quoteA}\u201D)?`;
      } else if (classification === 'dependency') {
        text = `When do you expect to share the materials mentioned (\u201C${quoteA}\u201D)?`;
      } else {
        text = `What is your decision regarding \u201C${quoteA}\u201D and \u201C${quoteB}\u201D?`;
      }
    }

    const candKey = getQuestionDecisionKey({ text, topic, evidenceQuotes: [quoteA, quoteB] });
    const alreadyCovered = [...questions, ...reclassifiedQuestions].some((q) => {
      if (candKey && getQuestionDecisionKey(q) === candKey) return true;
      return (
        q.topic === topic &&
        (q.classification === classification ||
          q.evidenceQuotes?.some(
            (eq) =>
              eq.toLowerCase() === quoteA.toLowerCase() ||
              eq.toLowerCase() === quoteB.toLowerCase()
          ))
      );
    });
    if (alreadyCovered) return;

    reclassifiedQuestions.push({
      id: `q-reclass-${++rSeq}`,
      text,
      priority: classification === 'dependency' || classification === 'approval_dependency' ? 2 : 1,
      topic: isRevPair ? 'definition of done' : topic,
      itemIds: [],
      classification,
      evidenceQuotes: [quoteA, quoteB],
      reason,
    });
  };

  for (const raw of rawModelConflicts ?? []) {
    const locA = locateQuoteInSource(requestText, raw.quoteA);
    const locB = locateQuoteInSource(requestText, raw.quoteB);
    if (!locA || !locB) continue;
    if (
      cleanWordCount(locA.matchedText) > CONFLICT_MAX_QUOTE_WORDS ||
      cleanWordCount(locB.matchedText) > CONFLICT_MAX_QUOTE_WORDS
    ) {
      continue;
    }
    if (locA.start === locB.start && locA.end === locB.end) continue;

    const topic = normalizeTopic(raw.topic);
    const modelReason = stripEmDash((raw.reason ?? '').trim());
    const relation = classifyPairRelation(
      requestText,
      locA.matchedText,
      locB.matchedText,
      topic,
      modelReason
    );

    // Reject false-positive conflicts! Only genuine actual_conflict pairs enter conflicts[].
    if (relation.classification !== 'actual_conflict') {
      if (relation.classification !== 'compatible') {
        pushReclassifiedQuestion(
          relation.classification,
          topic,
          locA.matchedText,
          locB.matchedText,
          relation.reason,
          relation.suggestedQuestion
        );
      } else if (relation.suggestedQuestion) {
        pushReclassifiedQuestion(
          'missing_decision',
          topic,
          locA.matchedText,
          locB.matchedText,
          relation.reason,
          relation.suggestedQuestion
        );
      }
      continue;
    }

    candidates.push({
      kind: normalizeConflictKind(raw.kind),
      topic,
      a: {
        sourceId: 'request',
        start: locA.start,
        end: locA.end,
        quote: locA.matchedText,
      },
      b: {
        sourceId: 'request',
        start: locB.start,
        end: locB.end,
        quote: locB.matchedText,
      },
      reason: modelReason || relation.reason,
    });
  }

  const mergedCandidates =
    chunkDiscrepancies && chunkDiscrepancies.length > 0
      ? mergeChunkConflicts({
          fullText: requestText,
          sourceId: 'request',
          discrepancies: chunkDiscrepancies,
          existingCandidates: candidates,
        })
      : [...candidates, ...detectConflictRules(requestText, 'request')];

  const conflicts = materializeConflicts(mergedCandidates, 'conflict');
  if (conflicts.length === 0) {
    return {
      items,
      questions: dedupeQuestions([...questions, ...reclassifiedQuestions], requestText, items),
      conflicts: [],
    };
  }

  const nextItems = items.map((item) => ({ ...item }));
  const conflictQuestions: ReviewQuestion[] = [];

  for (const conflict of conflicts) {
    const previousItemStatuses: Record<string, ItemStatus> = {};
    const relatedItemIds: string[] = [];

    for (const item of nextItems) {
      if (!itemOverlapsConflict(item, conflict)) continue;
      relatedItemIds.push(item.id);
      if (item.status === 'confirmed') {
        previousItemStatuses[item.id] = 'confirmed';
        item.status = 'unclear';
        item.reason = 'Conflicts with another statement';
        item.conflictId = conflict.id;
        item.classification = 'actual_conflict';
      } else if (!item.conflictId) {
        previousItemStatuses[item.id] = item.status;
        item.conflictId = conflict.id;
        item.classification = 'actual_conflict';
      }
    }

    if (Object.keys(previousItemStatuses).length > 0) {
      conflict.previousItemStatuses = previousItemStatuses;
    }

    conflictQuestions.push({
      id: conflict.questionId,
      text: buildConflictQuestionText(conflict.a.quote, conflict.b.quote),
      priority: 1,
      topic: conflict.topic,
      itemIds: relatedItemIds,
      fromConflict: true,
      classification: 'actual_conflict',
      evidenceQuotes: [conflict.a.quote, conflict.b.quote],
      reason: conflict.reason,
    });
  }

  return {
    items: nextItems,
    questions: dedupeQuestions([...conflictQuestions, ...questions, ...reclassifiedQuestions], requestText, nextItems),
    conflicts,
  };
}

/**
 * Merges Gemini's structured extraction with server-side offset computation,
 * verbatim-quote demotion, deterministic vague-term rules, and full topic coverage.
 */
export function postProcessReview(requestText: string, payload: ModelReviewPayload): ReviewResult {
  const items: ReviewItem[] = [];
  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  let seq = 0;

  const topicStates = new Map<DecisionTopic, { state: ItemStatus; quote: string | null; reason: string }>();
  if (Array.isArray(payload.topics)) {
    for (const entry of payload.topics) {
      const topic = normalizeTopic(entry.topic);
      const rawState = (entry.state ?? '').trim().toLowerCase();
      const state: ItemStatus =
        rawState === 'stated' || rawState === 'confirmed'
          ? 'confirmed'
          : rawState === 'unclear'
            ? 'unclear'
            : 'missing';
      topicStates.set(topic, {
        state,
        quote: entry.quote ?? null,
        reason: stripEmDash(entry.reason ?? ''),
      });
    }
  }

  for (const raw of rawItems) {
    const rawStatus = (raw.status ?? '').trim().toLowerCase();
    let status: ItemStatus =
      rawStatus === 'confirmed' || rawStatus === 'stated'
        ? 'confirmed'
        : rawStatus === 'unclear'
          ? 'unclear'
          : 'missing';
    const topic = normalizeTopic(raw.topic);
    const rawLabel = stripEmDash((raw.label ?? '').trim()) || TOPIC_LABELS[topic];
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    const category = stripEmDash((raw.category ?? '').trim()) || TOPIC_CATEGORIES[topic];
    let reason = stripEmDash((raw.reason ?? '').trim());
    let quote: string | null = null;
    let start: number | null = null;
    let end: number | null = null;

    if (status === 'confirmed' || status === 'unclear') {
      const normalizedQuote = typeof raw.quote === 'string' && raw.quote.trim() ? raw.quote : null;
      const located = locateQuoteInText(requestText, normalizedQuote);
      if (located && cleanWordCount(located.matchedText) <= 15) {
        quote = located.matchedText;
        start = located.start;
        end = located.end;
        if (status === 'confirmed') {
          const vagueHit = findVagueTerm(located.matchedText);
          if (vagueHit) {
            status = 'unclear';
            reason = `Contains vague term "${vagueHit}".`;
          }
        }
      } else if (located && cleanWordCount(located.matchedText) > 15) {
        if (status === 'confirmed') {
          status = 'unclear';
          reason = 'Exact wording could not be located';
        }
      } else {
        if (status === 'confirmed') {
          status = 'unclear';
          reason = 'Exact wording could not be located';
        } else if (!reason) {
          reason = 'Exact wording could not be located';
        }
      }
    }

    if (status === 'missing') {
      quote = null;
      start = null;
      end = null;
      if (!reason) reason = TOPIC_MISSING_REASONS[topic];
    } else if (status === 'unclear' && !reason) {
      reason = 'Needs clarification before quoting or starting work.';
    } else if (status === 'confirmed' && !reason) {
      reason = 'Stated directly in the request.';
    }

    // Avoid exact duplicates by status + topic + quote
    const isDuplicate = items.some(
      (existing) =>
        existing.status === status &&
        existing.topic === topic &&
        existing.start === start &&
        existing.end === end &&
        existing.label.toLowerCase() === label.toLowerCase()
    );
    if (!isDuplicate) {
      const classification = normalizeUncertaintyClassification(raw.classification);
      const rawStatement = stripEmDash((raw.statement ?? '').trim());
      const rawEvidenceType =
        raw.evidenceType === 'direct_quote' ||
        raw.evidenceType === 'paraphrase' ||
        raw.evidenceType === 'assumption'
          ? raw.evidenceType
          : undefined;
      const rawConfidence =
        raw.confidence === 'high' ||
        raw.confidence === 'medium' ||
        raw.confidence === 'low'
          ? raw.confidence
          : undefined;
      const rawEvidence = Array.isArray(raw.evidence)
        ? raw.evidence
            .filter((e) => e && typeof e.exactText === 'string' && e.exactText.trim().length > 0)
            .map((e) => ({
              sourceId: (e.sourceId ?? 'request').trim() || 'request',
              exactText: e.exactText!.trim(),
            }))
        : undefined;
      items.push({
        id: makeId('item', seq++),
        status,
        category,
        label,
        quote,
        start,
        end,
        reason,
        topic,
        origin: 'model',
        ...(classification ? { classification } : {}),
        ...(rawStatement ? { statement: rawStatement } : {}),
        ...(rawEvidenceType ? { evidenceType: rawEvidenceType } : {}),
        ...(rawEvidence ? { evidence: rawEvidence } : {}),
        ...(rawConfidence ? { confidence: rawConfidence } : {}),
      });
    }
  }

  // Run deterministic vague-term, budget-without-currency, and date-without-year scans.
  const ruleItems = runDeterministicRules(requestText);
  for (const ruleItem of ruleItems) {
    const overlappingModelUnclear = items.some(
      (existing) =>
        existing.status === 'unclear' &&
        existing.start !== null &&
        existing.end !== null &&
        ruleItem.start !== null &&
        ruleItem.end !== null &&
        overlaps(existing.start, existing.end, ruleItem.start, ruleItem.end) &&
        (existing.topic === ruleItem.topic ||
          (existing.start <= ruleItem.start && existing.end >= ruleItem.end) ||
          (ruleItem.start <= existing.start && ruleItem.end >= existing.end))
    );

    if (!overlappingModelUnclear) {
      items.push({
        ...ruleItem,
        id: makeId('rule', seq++),
      });
    }
  }

  // If a vague term sits completely inside a model "confirmed" span, keep the confirmed span
  // intact AND keep the vague-term unclear span so both are visible!

  // Ensure every single one of the 12 decision topics is represented.
  for (const topic of DECISION_TOPICS) {
    const hasItem = items.some((i) => i.topic === topic);
    if (hasItem) continue;

    const topicState = topicStates.get(topic);
    if (topicState && topicState.state !== 'missing' && topicState.quote) {
      const located = locateQuoteInText(requestText, topicState.quote);
      if (located && cleanWordCount(located.matchedText) <= 15) {
        items.push({
          id: makeId('topic', seq++),
          status: topicState.state,
          category: TOPIC_CATEGORIES[topic],
          label: TOPIC_LABELS[topic],
          quote: located.matchedText,
          start: located.start,
          end: located.end,
          reason: topicState.reason || (topicState.state === 'confirmed' ? 'Stated directly in the request.' : 'Needs clarification.'),
          topic,
          origin: 'model',
        });
        continue;
      }
      if (topicState.state === 'confirmed') {
        items.push({
          id: makeId('topic', seq++),
          status: 'unclear',
          category: TOPIC_CATEGORIES[topic],
          label: TOPIC_LABELS[topic],
          quote: null,
          start: null,
          end: null,
          reason: 'Exact wording could not be located',
          topic,
          origin: 'model',
        });
        continue;
      }
    }

    items.push({
      id: makeId('missing', seq++),
      status: 'missing',
      category: TOPIC_CATEGORIES[topic],
      label: TOPIC_LABELS[topic],
      quote: null,
      start: null,
      end: null,
      reason: topicState?.reason || TOPIC_MISSING_REASONS[topic],
      topic,
      origin: 'model',
    });
  }

  // Build evidence-backed, deduplicated questions linking back to real item IDs.
  const questions: ReviewQuestion[] = [];
  const rawQuestions = Array.isArray(payload.questions) ? payload.questions : [];
  let qSeq = 0;

  for (const rawQ of rawQuestions) {
    const text = stripEmDash((rawQ.text ?? '').trim());
    if (!text) continue;
    const topic = normalizeTopic(rawQ.topic);
    const classification = normalizeUncertaintyClassification(rawQ.classification);

    // Never emit a question specifically asking about compatible requirements.
    if (classification === 'compatible') continue;

    // Never treat deadlines, budget limits, or quality expectations as separately priced deliverables.
    if (isConstraintPricedAsDeliverableQuestion(text)) continue;

    const prelimKey = getQuestionDecisionKey({ text, topic, evidenceQuotes: rawQ.evidenceQuotes });
    // Skip generic boilerplate questions whose answers are already explicitly provided in the brief.
    if (prelimKey === 'project_goal' && hasExplicitGoalInText(requestText, items)) continue;
    if (prelimKey === 'required_pages' && hasExplicitPagesInText(requestText, items)) continue;
    if (prelimKey === 'payment_requirement' && hasExplicitPaymentsInText(requestText, items)) continue;

    const priority: 1 | 2 | 3 =
      rawQ.priority === 1 || rawQ.priority === 2 || rawQ.priority === 3
        ? rawQ.priority
        : TOPIC_QUESTIONS[topic].priority;
    const labelSet = new Set((rawQ.relatedLabels ?? []).map((l) => l.trim().toLowerCase()));
    let itemIds = items
      .filter((item) => labelSet.has(item.label.toLowerCase()))
      .map((item) => item.id);
    if (itemIds.length === 0) {
      itemIds = items
        .filter((item) => item.topic === topic && item.status !== 'confirmed')
        .map((item) => item.id);
    }

    // Verify model-supplied evidence quotes strictly verbatim in requestText (<= 15 words).
    const verifiedQuotes: string[] = [];
    for (const q of rawQ.evidenceQuotes ?? []) {
      const located = locateQuoteInText(requestText, q);
      if (located && cleanWordCount(located.matchedText) <= CONFLICT_MAX_QUOTE_WORDS) {
        if (!verifiedQuotes.some((existing) => existing.toLowerCase() === located.matchedText.toLowerCase())) {
          verifiedQuotes.push(located.matchedText);
        }
      }
    }

    // Backfill evidenceQuotes from linked items if model omitted them.
    if (verifiedQuotes.length === 0 && itemIds.length > 0) {
      for (const id of itemIds) {
        const linked = items.find((i) => i.id === id);
        if (linked?.quote && !verifiedQuotes.includes(linked.quote)) {
          verifiedQuotes.push(linked.quote);
          if (verifiedQuotes.length >= 2) break;
        }
      }
    }

    const linkedItems = items.filter((i) => itemIds.includes(i.id));
    const hasMissingTopicItem = items.some((i) => i.topic === topic && i.status === 'missing');
    const allLinkedConfirmed =
      linkedItems.length > 0 && linkedItems.every((i) => i.status === 'confirmed');

    // Do not ask questions about already-confirmed facts unless it's a dependency/approval gate/uncertainty.
    if (
      allLinkedConfirmed &&
      classification !== 'dependency' &&
      classification !== 'approval_dependency' &&
      classification !== 'scope_uncertainty' &&
      classification !== 'actual_conflict'
    ) {
      continue;
    }

    // Drop unsupported questions that have neither verified evidence nor an unresolved/missing topic item.
    if (
      verifiedQuotes.length === 0 &&
      !hasMissingTopicItem &&
      !linkedItems.some((i) => i.status !== 'confirmed')
    ) {
      continue;
    }

    const reason = stripEmDash((rawQ.reason ?? '').trim()) || undefined;
    questions.push({
      id: makeId('q', qSeq++),
      text,
      priority,
      topic,
      itemIds,
      ...(classification ? { classification } : {}),
      ...(verifiedQuotes.length > 0 ? { evidenceQuotes: verifiedQuotes } : {}),
      ...(reason ? { reason } : {}),
    });
  }

  // Merge deterministic uncertainty signals (dependencies, approval gates, undecided choices,
  // scope uncertainties, budget sub-allocations) when the model didn't already cover them.
  const signals = extractUncertaintySignals(requestText);
  for (const signal of signals) {
    const overlappingItem = items.find(
      (i) =>
        i.start !== null &&
        i.end !== null &&
        overlaps(i.start, i.end, signal.start, signal.end)
    );
    if (overlappingItem && !overlappingItem.classification) {
      overlappingItem.classification = signal.classification;
    }
    const signalKey = getQuestionDecisionKey({
      text: signal.question,
      topic: signal.topic,
      evidenceQuotes: [signal.quote],
    });
    const alreadyCovered = questions.some((q) => {
      if (signalKey && getQuestionDecisionKey(q) === signalKey) return true;
      if (
        q.evidenceQuotes?.some(
          (eq) => eq.toLowerCase() === signal.quote.toLowerCase()
        )
      ) {
        return true;
      }
      return (
        q.topic === signal.topic &&
        questionSimilarity(q.text, signal.question) >= 0.5
      );
    });
    if (!alreadyCovered) {
      questions.push({
        id: makeId('q-sig', qSeq++),
        text: signal.question,
        priority: signal.priority,
        topic: signal.topic,
        itemIds: overlappingItem ? [overlappingItem.id] : [],
        classification: signal.classification,
        evidenceQuotes: [signal.quote],
        reason: signal.reason,
      });
    }
  }

  // Guarantee a question for genuinely uncovered missing/unclear topics (skip pure compatible items and already-answered boilerplate).
  const topicsWithQuestions = new Set<DecisionTopic>(questions.map((q) => q.topic));
  for (const topic of DECISION_TOPICS) {
    if (topicsWithQuestions.has(topic)) continue;
    if (shouldSkipBoilerplateTopicQuestion(topic, requestText, items)) continue;
    const unresolved = items.filter(
      (i) =>
        i.topic === topic &&
        i.status !== 'confirmed' &&
        i.classification !== 'compatible'
    );
    if (unresolved.length > 0) {
      const quotes = unresolved
        .map((r) => r.quote)
        .filter((q): q is string => Boolean(q && q.trim()))
        .slice(0, 2);
      questions.push({
        id: makeId('q', qSeq++),
        text: TOPIC_QUESTIONS[topic].text,
        priority: TOPIC_QUESTIONS[topic].priority,
        topic,
        itemIds: unresolved.map((i) => i.id),
        classification: 'missing_decision',
        ...(quotes.length > 0 ? { evidenceQuotes: quotes } : {}),
      });
    }
  }

  const dedupedQuestions = dedupeQuestions(questions, requestText, items);
  const enforced = enforceDeterministicReviewRules(
    requestText,
    items,
    dedupedQuestions,
    hasExplicitBudgetInText(requestText)
  );
  const finalized = finalizeConflicts(requestText, enforced.items, enforced.questions, payload.conflicts);
  const verifiedItems = applyEvidenceVerificationToItems(
    finalized.items,
    finalized.conflicts,
    requestText
  );

  return {
    requestText,
    items: sortItems(verifiedItems),
    questions: finalized.questions.sort((a, b) => a.priority - b.priority),
    conflicts: finalized.conflicts,
    partial: false,
  };
}

export interface CompactFollowupItemInput {
  id: string;
  topic: DecisionTopic;
  status: ItemStatus;
  label: string;
  quote: string | null;
  sourceId: string;
}

export interface ModelFollowupPayload {
  updates?: Array<{
    itemId?: string;
    toStatus?: string;
    quote?: string;
    reason?: string;
  }>;
  newItems?: Array<{
    status?: string;
    category?: string;
    label?: string;
    topic?: string;
    quote?: string;
    reason?: string;
  }>;
}

export interface FollowupProcessedResult {
  updates: Array<{
    id: string;
    kind: 'update';
    itemId: string;
    label: string;
    topic: DecisionTopic;
    fromStatus: ItemStatus;
    toStatus: 'confirmed' | 'unclear';
    quote: string;
    start: number;
    end: number;
    oldQuote: string | null;
    oldSourceId: string;
    reason: string;
    isContradiction: boolean;
    sourceId: string;
  }>;
  newItems: Array<{
    id: string;
    kind: 'new';
    status: 'confirmed' | 'unclear';
    category: string;
    label: string;
    topic: DecisionTopic;
    quote: string;
    start: number;
    end: number;
    reason: string;
    sourceId: string;
  }>;
  droppedCount: number;
  conflicts: ReviewConflict[];
}

/**
 * Verifies every follow-up proposal quote verbatim inside `newText`, computes
 * offsets strictly on the server, rejects unknown itemIds, demotes Confirmed
 * proposals that contain vague wording, marks Confirmed -> Unclear as
 * contradictions, appends deterministic rule hits from `newText`, and detects
 * conflicts between the reply and already Confirmed items.
 */
export function postProcessFollowup(
  newText: string,
  sourceId: string,
  sentItems: CompactFollowupItemInput[],
  payload: ModelFollowupPayload,
  originalText = ''
): FollowupProcessedResult {
  const itemById = new Map(sentItems.map((item) => [item.id, item]));
  const updates: FollowupProcessedResult['updates'] = [];
  const newItems: FollowupProcessedResult['newItems'] = [];
  const seenUpdateItemIds = new Set<string>();
  let droppedCount = 0;
  let uSeq = 0;
  let nSeq = 0;

  for (const raw of payload.updates ?? []) {
    const itemId = (raw.itemId ?? '').trim();
    const target = itemById.get(itemId);
    if (!target) {
      droppedCount++;
      continue;
    }
    if (seenUpdateItemIds.has(itemId)) {
      continue;
    }
    const rawTo = (raw.toStatus ?? '').trim().toLowerCase();
    if (rawTo !== 'confirmed' && rawTo !== 'unclear') {
      droppedCount++;
      continue;
    }
    const located = locateQuoteInText(newText, raw.quote);
    if (!located || cleanWordCount(located.matchedText) > 15) {
      droppedCount++;
      continue;
    }

    let toStatus: 'confirmed' | 'unclear' = rawTo;
    let reason = stripEmDash((raw.reason ?? '').trim());
    if (toStatus === 'confirmed') {
      const vagueHit = findVagueTerm(located.matchedText);
      if (vagueHit) {
        toStatus = 'unclear';
        reason = reason || `Contains vague term "${vagueHit}".`;
      }
    }

    // Never propose a no-op change on an already Confirmed item.
    if (target.status === 'confirmed' && toStatus === 'confirmed') {
      continue;
    }

    const isContradiction = target.status === 'confirmed' && toStatus === 'unclear';
    if (!reason) {
      reason = isContradiction
        ? 'This reply conflicts with what was previously confirmed.'
        : toStatus === 'confirmed'
          ? 'Directly confirmed in this reply.'
          : 'Mentioned in this reply, but still needs clarifying.';
    }

    seenUpdateItemIds.add(itemId);
    updates.push({
      id: `fu-u-${sourceId}-${++uSeq}`,
      kind: 'update',
      itemId: target.id,
      label: target.label || TOPIC_LABELS[target.topic],
      topic: target.topic,
      fromStatus: target.status,
      toStatus,
      quote: located.matchedText,
      start: located.start,
      end: located.end,
      oldQuote: target.quote ?? null,
      oldSourceId: target.sourceId || 'request',
      reason,
      isContradiction,
      sourceId,
    });
  }

  for (const raw of payload.newItems ?? []) {
    const rawStatus = (raw.status ?? '').trim().toLowerCase();
    if (rawStatus !== 'confirmed' && rawStatus !== 'unclear') {
      droppedCount++;
      continue;
    }
    const located = locateQuoteInText(newText, raw.quote);
    if (!located || cleanWordCount(located.matchedText) > 15) {
      droppedCount++;
      continue;
    }

    const topic = normalizeTopic(raw.topic);
    let status: 'confirmed' | 'unclear' = rawStatus;
    let reason = stripEmDash((raw.reason ?? '').trim());
    if (status === 'confirmed') {
      const vagueHit = findVagueTerm(located.matchedText);
      if (vagueHit) {
        status = 'unclear';
        reason = reason || `Contains vague term "${vagueHit}".`;
      }
    }
    const rawLabel = stripEmDash((raw.label ?? '').trim()) || TOPIC_LABELS[topic];
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    const category = stripEmDash((raw.category ?? '').trim()) || TOPIC_CATEGORIES[topic];

    const duplicate = newItems.some(
      (existing) =>
        existing.topic === topic &&
        existing.start === located.start &&
        existing.end === located.end
    );
    if (duplicate) continue;

    newItems.push({
      id: `fu-n-${sourceId}-${++nSeq}`,
      kind: 'new',
      status,
      category,
      label,
      topic,
      quote: located.matchedText,
      start: located.start,
      end: located.end,
      reason:
        reason ||
        (status === 'confirmed'
          ? 'New requirement stated directly in this reply.'
          : 'New point mentioned in this reply that needs clarifying.'),
      sourceId,
    });
  }

  // Run deterministic vague-term, budget-without-currency, and date-without-year rules on the reply.
  const allSpans = [
    ...updates.map((u) => ({ start: u.start, end: u.end, topic: u.topic })),
    ...newItems.map((n) => ({ start: n.start, end: n.end, topic: n.topic })),
  ];
  const ruleItems = runDeterministicRules(newText);
  for (const ruleItem of ruleItems) {
    if (ruleItem.start === null || ruleItem.end === null || !ruleItem.quote) continue;
    const ruleStart = ruleItem.start;
    const ruleEnd = ruleItem.end;
    const coveredByModel = allSpans.some(
      (s) =>
        overlaps(s.start, s.end, ruleStart, ruleEnd) &&
        (s.topic === ruleItem.topic || (s.start <= ruleStart && s.end >= ruleEnd))
    );
    if (!coveredByModel) {
      newItems.push({
        id: `fu-rule-${sourceId}-${++nSeq}`,
        kind: 'new',
        status: 'unclear',
        category: ruleItem.category,
        label: ruleItem.label,
        topic: ruleItem.topic,
        quote: ruleItem.quote,
        start: ruleStart,
        end: ruleEnd,
        reason: ruleItem.reason,
        sourceId,
      });
    }
  }

  // Detect conflicts between this reply and already Confirmed items.
  const confirmedWithOffsets = sentItems
    .filter((item) => item.status === 'confirmed' && item.quote && item.quote.trim().length > 0)
    .map((item) => {
      const located =
        (item.sourceId === 'request' || !item.sourceId) && originalText
          ? locateQuoteInSource(originalText, item.quote)
          : null;
      return {
        ...item,
        sourceId: item.sourceId || 'request',
        start: located?.start ?? null,
        end: located?.end ?? null,
      };
    });

  const ruleConflicts = detectReplyConflicts({
    newText,
    sourceId,
    confirmedItems: confirmedWithOffsets,
  });

  // Also promote model-flagged Confirmed -> Unclear contradictions into ReviewConflict objects
  // when not already captured by the deterministic reply conflict rules.
  const extraConflictCandidates: RawConflictCandidate[] = ruleConflicts.map((c) => ({
    kind: c.kind,
    topic: c.topic,
    a: c.a,
    b: c.b,
    reason: c.reason,
  }));

  for (const update of updates) {
    if (!update.isContradiction || !update.oldQuote) continue;
    const oldLoc =
      (update.oldSourceId === 'request' || !update.oldSourceId) && originalText
        ? locateQuoteInSource(originalText, update.oldQuote)
        : null;
    const oldQuoteResolved = oldLoc?.matchedText ?? update.oldQuote;
    const combinedText = `${originalText}\n${newText}`;
    const relation = classifyPairRelation(
      combinedText,
      oldQuoteResolved,
      update.quote,
      update.topic,
      update.reason
    );
    if (relation.classification !== 'actual_conflict') {
      continue;
    }
    extraConflictCandidates.push({
      kind: 'value',
      topic: update.topic,
      a: {
        sourceId: update.oldSourceId || 'request',
        start: oldLoc?.start ?? 0,
        end: oldLoc?.end ?? update.oldQuote.length,
        quote: oldQuoteResolved,
      },
      b: {
        sourceId,
        start: update.start,
        end: update.end,
        quote: update.quote,
      },
      reason: stripEmDash(update.reason || relation.reason),
    });
  }

  const conflicts = materializeConflicts(extraConflictCandidates, `conflict-${sourceId}`);

  return { updates, newItems, droppedCount, conflicts };
}

export function buildPartialFollowup(
  newText: string,
  sourceId: string,
  partialReason?: string,
  sentItems: CompactFollowupItemInput[] = [],
  originalText = ''
): FollowupProcessedResult & { partial: true; partialReason: string } {
  const result = postProcessFollowup(
    newText,
    sourceId,
    sentItems,
    { updates: [], newItems: [] },
    originalText
  );
  return {
    ...result,
    partial: true,
    partialReason:
      partialReason || 'The review service did not reply, so only built-in wording rules ran on this reply.',
  };
}

export interface ScopeCheckLockedItemInput {
  id: string;
  label: string;
  topic: DecisionTopic;
  quote: string | null;
}

export interface ModelScopeCheckPayload {
  items?: Array<{
    ask?: string;
    quote?: string;
    verdict?: string;
    relatedItemId?: string | null;
    reason?: string;
  }>;
}

const SCOPE_CHECK_VAGUE_PATTERNS: RegExp[] = [
  /\bmake\s+it\s+(?:pop|wow|better|nicer|cooler|cleaner|modern|fresh|prettier|punchier|stand\s+out|shine)\b/i,
  /\b(?:pop|wow|jazz\s+it\s+up|punchier|snappier|elevate|stunning|amazing|awesome|vibrant|eye[- ]catching|next\s+level|more\s+engaging|more\s+exciting|more\s+dynamic)\b/i,
];

const ESTIMATE_SCRUB_PATTERNS: RegExp[] = [
  /[$£€₹¥]\s*\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?/g,
  /\b\d[\d,]*(?:\.\d+)?\s*(?:usd|inr|eur|gbp|aud|cad|sgd|rs\.?|rupees?|dollars?|pounds?|euros?)\b/gi,
  /\b\d+(?:\s*[-–to]+\s*\d+)?\s*(?:hours?|hrs?|days?|weeks?|months?|dev\s+days?|story\s+points?)\b/gi,
  /\b(?:estimated?|approx\.?|roughly)\s+(?:cost|price|fee|quote|effort|time)\b[^.,;]*/gi,
];

function scrubPricingAndEstimates(text: string): string {
  let out = text;
  for (const pattern of ESTIMATE_SCRUB_PATTERNS) {
    out = out.replace(pattern, '');
  }
  return out
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .trim();
}

function isScopeCheckVague(phrase: string): string | null {
  const lower = phrase.toLowerCase();
  const baseVague = findVagueTerm(lower);
  if (baseVague) return baseVague;
  for (const pattern of SCOPE_CHECK_VAGUE_PATTERNS) {
    const match = pattern.exec(lower);
    if (match) return match[0];
  }
  return null;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'your',
  'have',
  'will',
  'can',
  'you',
  'also',
  'add',
  'please',
  'need',
  'want',
  'make',
  'put',
  'just',
  'like',
  'get',
  'into',
  'about',
  'some',
  'more',
  'very',
  'would',
  'could',
  'should',
  'our',
  'are',
  'its',
  'not',
  'no',
]);

function significantTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok));
}

function inferTopicFromText(text: string): DecisionTopic {
  const lower = text.toLowerCase();
  if (/\b(page|screen|menu|home|about|contact\s+page|landing|section|footer|header|blog)\b/.test(lower)) {
    return 'pages';
  }
  if (/\b(photo|image|logo|icon|brand|font|video|asset|illustration)\b/.test(lower)) {
    return 'assets';
  }
  if (/\b(copy|text|content|hindi|french|spanish|german|tamil|arabic|language|translation|translat)\b/.test(lower)) {
    return 'content';
  }
  if (/\b(budget|cost|price|payment\s+plan|discount|fee)\b/.test(lower)) {
    return 'budget';
  }
  if (/\b(launch|deadline|date|week|month|day|tomorrow|friday|diwali|christmas)\b/.test(lower)) {
    return 'timeline';
  }
  if (/\b(host|hosting|domain|server|ssl|cloud)\b/.test(lower)) {
    return 'hosting';
  }
  if (/\b(maint|maintenance|support|backup|update\s+plan)\b/.test(lower)) {
    return 'maintenance';
  }
  if (/\b(approv|sign[- ]?off|review)\b/.test(lower)) {
    return 'approval';
  }
  if (/\b(audience|customers?|users?|visitors?)\b/.test(lower)) {
    return 'audience';
  }
  if (/\b(pop|wow|modern|clean|minimal|premium|look|feel|style|design)\b/.test(lower)) {
    return 'goal';
  }
  return 'features';
}

function extractExclusionPhrase(locked: ScopeCheckLockedItemInput): string | null {
  const combined = `${locked.label} ${locked.quote ?? ''}`;
  const match = /\b(?:no|without|exclude|excluding|not\s+including)\s+([a-z][a-z0-9\s-]{2,40})/i.exec(combined);
  if (!match) return null;
  return match[1].replace(/[.,;!?].*$/, '').trim().toLowerCase();
}

function isNegatedAsk(text: string): boolean {
  return /\b(?:no|without|remove|drop|skip|don't\s+(?:need|want))\b/i.test(text);
}

function splitCandidateClauses(newText: string): string[] {
  return newText
    .split(/(?:[.!?\n]+|\band\b|\bplus\b|\balso\b)/i)
    .map((part) => part.replace(/^[\s,;:-]+|[\s,;:-]+$/g, '').trim())
    .filter((part) => part.length >= 3);
}

function makeShortAskLabel(clause: string): string {
  const cleaned = clause
    .replace(/^(?:can\s+you|could\s+you|please|would\s+you|we\s+want|we\s+need|i\s+want|i\s+need|add|include|also)\s+/i, '')
    .replace(/^(?:a|an|the)\s+/i, '')
    .trim();
  const words = cleaned.split(/\s+/).slice(0, 8).join(' ');
  if (!words) return clause.slice(0, 80);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function buildDeterministicScopeChecks(
  newText: string,
  lockedItems: ScopeCheckLockedItemInput[]
): ScopeCheckItem[] {
  const clauses = splitCandidateClauses(newText);
  const results: ScopeCheckItem[] = [];
  let seq = 0;

  for (const clause of clauses) {
    const words = clause.split(/\s+/);
    const shortQuote = words.length <= 15 ? clause : words.slice(0, 15).join(' ');
    const located = locateQuoteInText(newText, shortQuote);
    if (!located) continue;

    // 1. Check vague phrases first (e.g. "Make it pop")
    const vagueHit = isScopeCheckVague(located.matchedText);
    if (vagueHit) {
      results.push({
        id: `sc-rule-${++seq}`,
        ask: makeShortAskLabel(located.matchedText),
        quote: located.matchedText,
        start: located.start,
        end: located.end,
        verdict: 'unclear',
        relatedItemId: null,
        lockedQuote: null,
        lockedLabel: null,
        topic: inferTopicFromText(located.matchedText),
        reason: `Contains vague wording ("${vagueHit}") that needs a concrete request before judging scope.`,
      });
      continue;
    }

    const askTokens = significantTokens(located.matchedText);
    if (askTokens.length === 0) continue;

    let matchedItem: ScopeCheckLockedItemInput | null = null;
    let verdict: ScopeCheckVerdict = 'new';
    let reason = 'Not covered by any item in the locked scope.';

    // 2. Check same-budget / no-extra-cost impact when the message asks for new work
    if (!matchedItem && SAME_BUDGET_RE.test(located.matchedText)) {
      const budgetItem = lockedItems.find((l) => l.topic === 'budget') ?? null;
      if (budgetItem) {
        matchedItem = budgetItem;
        verdict = 'changes';
        reason = `Asks to keep the same budget ("${budgetItem.quote || budgetItem.label}") while requesting additional work.`;
      } else {
        verdict = 'changes';
        reason = 'Asks to keep the same budget/price while adding new work.';
      }
    }

    // 3. Check exclusion reversals (locked item says "no X", client now asks for X)
    if (!matchedItem && verdict !== 'changes' && !isNegatedAsk(located.matchedText)) {
      for (const locked of lockedItems) {
        const excluded = extractExclusionPhrase(locked);
        if (!excluded) continue;
        const excludedTokens = significantTokens(excluded);
        if (
          excludedTokens.length > 0 &&
          excludedTokens.every((t) => askTokens.includes(t))
        ) {
          matchedItem = locked;
          verdict = 'changes';
          reason = `Reverses the locked exclusion "${locked.quote || locked.label}".`;
          break;
        }
      }
    }

    // 4. Check direct coverage by an existing locked item
    if (!matchedItem && verdict !== 'changes') {
      let bestScore = 0;
      let bestItem: ScopeCheckLockedItemInput | null = null;
      for (const locked of lockedItems) {
        if (extractExclusionPhrase(locked)) continue;
        const lockedTokens = significantTokens(`${locked.label} ${locked.quote ?? ''}`);
        if (lockedTokens.length === 0) continue;
        const overlap = askTokens.filter((t) => lockedTokens.includes(t));
        const score = overlap.length / Math.max(1, Math.min(askTokens.length, lockedTokens.length));
        if (overlap.length >= 1 && score >= 0.75 && score > bestScore) {
          bestScore = score;
          bestItem = locked;
        }
      }
      if (bestItem) {
        matchedItem = bestItem;
        verdict = 'inside';
        reason = `Already covered by locked item "${bestItem.label}".`;
      }
    }

    results.push({
      id: `sc-rule-${++seq}`,
      ask: makeShortAskLabel(located.matchedText),
      quote: located.matchedText,
      start: located.start,
      end: located.end,
      verdict,
      relatedItemId: matchedItem ? matchedItem.id : null,
      lockedQuote: matchedItem ? matchedItem.quote ?? matchedItem.label : null,
      lockedLabel: matchedItem ? matchedItem.label : null,
      topic: matchedItem ? matchedItem.topic : inferTopicFromText(located.matchedText),
      reason,
    });
  }

  // If the full message mentions keeping the same budget alongside new work, ensure it is flagged as a budget change.
  const sameBudgetHit = SAME_BUDGET_RE.exec(newText);
  const hasNewWork = results.some((r) => r.verdict === 'new');
  const alreadyFlaggedBudget = results.some(
    (r) => r.verdict === 'changes' && SAME_BUDGET_RE.test(r.quote)
  );
  if (sameBudgetHit && hasNewWork && !alreadyFlaggedBudget) {
    const budgetItem = lockedItems.find((l) => l.topic === 'budget') ?? null;
    const loc = locateQuoteInText(newText, sameBudgetHit[0]);
    if (loc) {
      results.push({
        id: `sc-rule-${++seq}`,
        ask: 'Keep the same budget for extra work',
        quote: loc.matchedText,
        start: loc.start,
        end: loc.end,
        verdict: 'changes',
        relatedItemId: budgetItem ? budgetItem.id : null,
        lockedQuote: budgetItem ? budgetItem.quote ?? budgetItem.label : null,
        lockedLabel: budgetItem ? budgetItem.label : null,
        topic: 'budget',
        reason: budgetItem
          ? `Requests extra work at the same budget ("${budgetItem.quote || budgetItem.label}"). Confirm price impact before agreeing.`
          : 'Requests extra work at the same price. Confirm budget impact before agreeing.',
      });
    }
  }

  return results;
}

/**
 * Verifies every scope-check item strictly on the server:
 * - Locates each quote verbatim inside `newText` (<= 15 words), dropping unverified quotes.
 * - Verifies `relatedItemId` exists in `lockedItems`; demotes invalid `inside`/`changes` to `unclear`.
 * - Flags vague asks as `unclear` via deterministic rules.
 * - Scrubs any accidental prices, hours, or estimates from model reasons.
 */
export function postProcessScopeCheck(
  newText: string,
  lockedItems: ScopeCheckLockedItemInput[],
  payload: ModelScopeCheckPayload
): ScopeCheckResponse {
  const lockedById = new Map(lockedItems.map((item) => [item.id, item]));
  const items: ScopeCheckItem[] = [];
  let droppedCount = 0;
  let seq = 0;

  for (const raw of payload.items ?? []) {
    const located = locateQuoteInText(newText, raw.quote);
    if (!located || cleanWordCount(located.matchedText) > 15) {
      droppedCount++;
      continue;
    }

    const rawVerdict = (raw.verdict ?? '').trim().toLowerCase();
    let verdict: ScopeCheckVerdict =
      rawVerdict === 'inside' ||
      rawVerdict === 'new' ||
      rawVerdict === 'changes' ||
      rawVerdict === 'unclear'
        ? rawVerdict
        : 'unclear';

    const rawRelatedId = typeof raw.relatedItemId === 'string' ? raw.relatedItemId.trim() : '';
    let matchedLocked = rawRelatedId ? lockedById.get(rawRelatedId) ?? null : null;
    let reason = scrubPricingAndEstimates(stripEmDash((raw.reason ?? '').trim()));
    const ask = scrubPricingAndEstimates(stripEmDash((raw.ask ?? '').trim())) || makeShortAskLabel(located.matchedText);

    // Server rule: "inside" and "changes" MUST reference a valid locked item ID that was sent.
    if ((verdict === 'inside' || verdict === 'changes') && !matchedLocked) {
      verdict = 'unclear';
      matchedLocked = null;
      reason = 'Could not match this ask to a specific locked item.';
    }

    // Server rule: vague asks without concrete wording cannot be marked inside or new.
    const vagueHit = isScopeCheckVague(located.matchedText);
    if (vagueHit && verdict !== 'changes' && verdict !== 'unclear') {
      const lockedText = matchedLocked ? `${matchedLocked.label} ${matchedLocked.quote ?? ''}`.toLowerCase() : '';
      if (!lockedText.includes(vagueHit.toLowerCase())) {
        verdict = 'unclear';
        matchedLocked = null;
        reason = `Contains vague wording ("${vagueHit}") that needs clarification before judging scope.`;
      }
    }

    // Guard against misclassifying a direct exclusion reversal as "new" or "inside".
    if (verdict !== 'changes' && !isNegatedAsk(located.matchedText)) {
      const askTokens = significantTokens(located.matchedText);
      for (const locked of lockedItems) {
        const excluded = extractExclusionPhrase(locked);
        if (!excluded) continue;
        const excludedTokens = significantTokens(excluded);
        if (excludedTokens.length > 0 && excludedTokens.every((t) => askTokens.includes(t))) {
          verdict = 'changes';
          matchedLocked = locked;
          if (!reason || /not covered/i.test(reason) || /already/i.test(reason)) {
            reason = `Reverses the locked exclusion "${locked.quote || locked.label}".`;
          }
          break;
        }
      }
    }

    if (!reason) {
      if (verdict === 'inside') {
        reason = matchedLocked
          ? `Covered by locked item "${matchedLocked.label}".`
          : 'Covered by the locked scope.';
      } else if (verdict === 'changes') {
        reason = matchedLocked
          ? `Changes locked item "${matchedLocked.label}".`
          : 'Changes an agreed point in the locked scope.';
      } else if (verdict === 'new') {
        reason = 'Not covered by any item in the locked scope.';
      } else {
        reason = 'Needs clarification before deciding if it is in scope.';
      }
    }

    // Avoid duplicate span + verdict rows.
    const duplicate = items.some(
      (ex) => ex.start === located.start && ex.end === located.end && ex.verdict === verdict
    );
    if (duplicate) continue;

    items.push({
      id: `sc-${++seq}`,
      ask,
      quote: located.matchedText,
      start: located.start,
      end: located.end,
      verdict,
      relatedItemId: matchedLocked ? matchedLocked.id : null,
      lockedQuote: matchedLocked ? matchedLocked.quote ?? matchedLocked.label : null,
      lockedLabel: matchedLocked ? matchedLocked.label : null,
      topic: matchedLocked ? matchedLocked.topic : inferTopicFromText(`${ask} ${located.matchedText}`),
      reason,
    });
  }

  // Supplement any uncovered deterministic vague hits (e.g. "Make it pop")
  // and same-budget price impact flags when new work is requested.
  const fallbackItems = buildDeterministicScopeChecks(newText, lockedItems);
  for (const fb of fallbackItems) {
    const isSameBudgetChange =
      fb.verdict === 'changes' && fb.topic === 'budget' && SAME_BUDGET_RE.test(fb.quote);
    if (fb.verdict !== 'unclear' && !isSameBudgetChange) continue;
    const alreadyCovered = items.some((ex) => overlaps(ex.start, ex.end, fb.start, fb.end));
    if (!alreadyCovered) {
      items.push({
        ...fb,
        id: `sc-${++seq}`,
      });
    }
  }

  return {
    items,
    droppedCount,
    partial: false,
  };
}

export function buildPartialScopeCheck(
  newText: string,
  lockedItems: ScopeCheckLockedItemInput[],
  partialReason?: string
): ScopeCheckResponse {
  const items = buildDeterministicScopeChecks(newText, lockedItems);
  return {
    items,
    droppedCount: 0,
    partial: true,
    partialReason:
      partialReason ||
      'The review service did not reply, so this check used built-in wording rules only.',
  };
}
