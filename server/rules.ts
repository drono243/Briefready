import {
  DECISION_TOPICS,
  TOPIC_LABELS,
  type DecisionTopic,
  type ItemStatus,
  type ReviewItem,
  type ReviewQuestion,
  type ReviewResult,
} from '../src/types/review.ts';

export interface LocatedSpan {
  start: number;
  end: number;
  matchedText: string;
}

export interface ModelReviewPayload {
  items?: Array<{
    status?: string;
    category?: string;
    label?: string;
    quote?: string | null;
    reason?: string;
    topic?: string;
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

const MONTH_WITHOUT_YEAR_PATTERN =
  /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s+\d{1,2}(?:st|nd|rd|th)?)?\b(?!\s*,?\s*\d{4})/gi;

const RELATIVE_DATE_PATTERN =
  /\b(next\s+(?:week|month|quarter|year|friday|monday|tuesday|wednesday|thursday)|this\s+(?:week|month|weekend)|end\s+of\s+(?:the\s+)?(?:week|month|quarter|year)|tomorrow|tonight|q[1-4](?!\s*\d{4}))\b/gi;

const BUDGET_NO_CURRENCY_PATTERN =
  /(?:budget\s+(?:is|of|around|about|approx\.?|roughly)?\s*|around\s+|approx\.?\s+|about\s+)(\d[\d,]*(?:\.\d+)?\s*[kKmM]?)\b/gi;

const CURRENCY_TOKEN = /[$£€₹¥]|usd|inr|eur|gbp|aud|cad|sgd|rs\.?|rupees?|dollars?|pounds?|euros?/i;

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

  // 2. Budget figure without currency
  let budgetMatch: RegExpExecArray | null;
  BUDGET_NO_CURRENCY_PATTERN.lastIndex = 0;
  while ((budgetMatch = BUDGET_NO_CURRENCY_PATTERN.exec(requestText)) !== null) {
    const full = budgetMatch[0];
    const start = budgetMatch.index;
    const end = start + full.length;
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
  { topic: 'timeline', regex: /\b(launch|live|deadline|by\s+\w+|before\s+\w+|asap|quickly|soon)\b/i, label: 'Timeline mentioned' },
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
    const located = locateQuoteInText(requestText, matchText);
    if (located && cleanWordCount(located.matchedText) <= 15) {
      const isUnclearTopic = check.topic === 'timeline' || check.topic === 'budget' || vagueHit !== null;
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
          : check.topic === 'timeline' || check.topic === 'budget'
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

  const questions: ReviewQuestion[] = [];
  let qSeq = 0;
  for (const topic of DECISION_TOPICS) {
    const related = items.filter((i) => i.topic === topic && i.status !== 'confirmed');
    if (related.length > 0) {
      questions.push({
        id: makeId('q', qSeq++),
        text: TOPIC_QUESTIONS[topic].text,
        priority: TOPIC_QUESTIONS[topic].priority,
        topic,
        itemIds: related.map((i) => i.id),
      });
    }
  }

  return {
    requestText,
    items: sortItems(items),
    questions: questions.sort((a, b) => a.priority - b.priority),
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

function stripEmDash(value: string): string {
  return value.replace(/\s*[—–]\s*/g, ', ').trim();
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

  // Build questions linking back to real item IDs.
  const questions: ReviewQuestion[] = [];
  const rawQuestions = Array.isArray(payload.questions) ? payload.questions : [];
  let qSeq = 0;

  for (const rawQ of rawQuestions) {
    const text = stripEmDash((rawQ.text ?? '').trim());
    if (!text) continue;
    const topic = normalizeTopic(rawQ.topic);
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
    questions.push({
      id: makeId('q', qSeq++),
      text,
      priority,
      topic,
      itemIds,
    });
  }

  // Guarantee questions exist for uncovered unclear/missing topics.
  const topicsWithQuestions = new Set<DecisionTopic>(questions.map((q) => q.topic));
  for (const topic of DECISION_TOPICS) {
    if (topicsWithQuestions.has(topic)) continue;
    const unresolved = items.filter((i) => i.topic === topic && i.status !== 'confirmed');
    if (unresolved.length > 0) {
      questions.push({
        id: makeId('q', qSeq++),
        text: TOPIC_QUESTIONS[topic].text,
        priority: TOPIC_QUESTIONS[topic].priority,
        topic,
        itemIds: unresolved.map((i) => i.id),
      });
    }
  }

  return {
    requestText,
    items: sortItems(items),
    questions: questions.sort((a, b) => a.priority - b.priority),
    partial: false,
  };
}
