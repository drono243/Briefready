import {
  DECISION_TOPICS,
  MAX_SCOPE_LOCKED_ITEMS,
  MAX_SCOPE_VERSIONS,
  type DecisionTopic,
  type ReviewConflict,
  type ReviewItem,
  type ReviewScope,
  type ScopeCheckItem,
  type ScopeLockedItem,
  type ScopePendingItem,
  type ScopeVersion,
} from '../types/review.ts';
import type { MessageFormat } from './askBuilder.ts';
import { getItemSourceId } from './followup.ts';
import { DISPLAY_TOPIC_NAMES, humanizeNoteLabel } from './topics.ts';

export const SCOPE_EMAIL_SUBJECT = 'Confirming what we agreed';

const PROJECT_TYPE_RE =
  /\b(website|web site|site|landing page|web app|mobile app|online store|ecommerce|e-commerce|portfolio|redesign|blog|platform|dashboard|brochure site)\b/i;

export function emptyReviewScope(): ReviewScope {
  return { versions: [], pending: [] };
}

export function getLatestScopeVersion(scope?: ReviewScope): ScopeVersion | null {
  if (!scope || !Array.isArray(scope.versions) || scope.versions.length === 0) {
    return null;
  }
  return scope.versions[scope.versions.length - 1];
}

export function detectProjectTypeLabel(items: ReviewItem[]): string {
  const confirmed = items.filter((i) => i.status === 'confirmed');
  const match = confirmed.find(
    (item) =>
      /project type/i.test(item.category) ||
      PROJECT_TYPE_RE.test(`${item.label} ${item.quote ?? ''}`)
  );
  if (!match) return 'the project';
  const raw = (match.quote || match.label || '').trim();
  const hit = PROJECT_TYPE_RE.exec(raw);
  if (!hit) return 'the project';
  const noun = hit[1].toLowerCase();
  return `the ${noun}`;
}

function normalizeComparisonText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}₹$€£¥]+/gu, ' ')
    .trim();
}

const CONCRETE_FIGURE_RE =
  /(?:[₹$€£¥]\s?\d[\d,.]*|\b(?:rs\.?|inr|usd|gbp|eur)\s*\d[\d,.]*|\b\d[\d,.]*\s*(?:inr|usd|gbp|eur|rupees?|dollars?|pounds?|euros?|k)\b|\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*(?:\s+\d{4})?\b)/i;

const ENUMERATED_LIST_RE = /(?:[^,\n]+,\s*[^,\n]+|\b\w+\s*\/\s*\w+\b)/;

/**
 * Returns the verbatim quote for a review item, falling back to its first
 * verified evidence span when `quote` is blank.
 */
export function getEffectiveScopeQuote(item: ReviewItem): string | null {
  const direct = item.quote?.trim();
  if (direct) return direct;
  const fromEvidence = item.evidence?.find((span) => span.exactText?.trim())?.exactText?.trim();
  return fromEvidence || null;
}

/**
 * Returns `item.quote` when it adds wording beyond `item.label`
 * (ignoring case and punctuation while keeping currency symbols).
 */
export function getScopeItemDetailQuote(item: {
  label: string;
  quote: string | null;
}): string | null {
  const quote = item.quote?.trim();
  if (!quote) return null;
  const normLabel = normalizeComparisonText(item.label);
  const normQuote = normalizeComparisonText(quote);
  if (!normQuote || normQuote === normLabel || normLabel.includes(normQuote)) {
    return null;
  }
  return quote;
}

/**
 * Ensures concrete agreed figures, dates, and named page lists are never
 * dropped behind generic labels like "Four pages" or "Project budget".
 */
function shouldIncludeConcreteQuote(item: ScopeLockedItem, detailQuote: string): boolean {
  if (item.topic === 'pages' || item.topic === 'budget' || item.topic === 'timeline') {
    return true;
  }
  if (ENUMERATED_LIST_RE.test(detailQuote)) {
    return true;
  }
  const figureMatch = CONCRETE_FIGURE_RE.exec(detailQuote);
  if (figureMatch) {
    const normLabel = normalizeComparisonText(item.label);
    const normFigure = normalizeComparisonText(figureMatch[0]);
    if (normFigure && !normLabel.includes(normFigure)) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the primary user-facing text for a locked scope item.
 * When a model label omits concrete agreed figures, dates, or named pages,
 * returns the verbatim evidence quote directly.
 */
export function resolveScopeDisplayLabel(item: ScopeLockedItem): string {
  const detailQuote = getScopeItemDetailQuote(item);
  if (detailQuote !== null && shouldIncludeConcreteQuote(item, detailQuote)) {
    return detailQuote;
  }
  return item.label;
}

/**
 * Splits current items into confirmed locked-item snapshots and topics that
 * are not agreed yet (missing, unclear, or carrying an open conflict).
 * Guarantees every decision topic appears in ONLY one of the two lists.
 */
export function buildScopeSnapshotData(
  items: ReviewItem[],
  conflicts?: ReviewConflict[],
  pendingItems: ScopePendingItem[] = []
): {
  lockedItems: ScopeLockedItem[];
  notAgreedTopics: DecisionTopic[];
  openDecisionCount: number;
  openConflictCount: number;
} {
  const openConflictList = (conflicts ?? []).filter((c) => c.status === 'open');
  const openConflictTopics = new Set<DecisionTopic>(openConflictList.map((c) => c.topic));
  const unclearTopics = new Set<DecisionTopic>(
    items.filter((i) => i.status === 'unclear').map((i) => i.topic)
  );
  const blockedTopics = new Set<DecisionTopic>([...openConflictTopics, ...unclearTopics]);

  const confirmed = items
    .filter((i) => i.status === 'confirmed' && !blockedTopics.has(i.topic))
    .slice(0, MAX_SCOPE_LOCKED_ITEMS);

  const lockedItems: ScopeLockedItem[] = confirmed.map((item) => ({
    id: item.id,
    label: humanizeNoteLabel(item),
    topic: item.topic,
    quote: getEffectiveScopeQuote(item),
    sourceId: getItemSourceId(item),
  }));

  // Append pending items that aren't already represented.
  pendingItems.forEach((p, idx) => {
    if (lockedItems.length >= MAX_SCOPE_LOCKED_ITEMS) return;
    const dup = lockedItems.some(
      (ex) => ex.label.toLowerCase() === p.label.trim().toLowerCase()
    );
    if (!dup) {
      lockedItems.push({
        id: `pending-${idx + 1}`,
        label: p.label.trim(),
        topic: p.topic,
        quote: p.quote.trim() || null,
        sourceId: 'request',
      });
    }
  });

  const confirmedTopics = new Set<DecisionTopic>(lockedItems.map((i) => i.topic));
  const notAgreedTopics: DecisionTopic[] = [];
  let openDecisionCount = 0;

  for (const topic of DECISION_TOPICS) {
    const isCovered = confirmedTopics.has(topic);
    const hasOpenIssue = blockedTopics.has(topic);
    if (!isCovered || hasOpenIssue) {
      notAgreedTopics.push(topic);
      openDecisionCount++;
    }
  }

  return {
    lockedItems,
    notAgreedTopics,
    openDecisionCount,
    openConflictCount: openConflictList.length,
  };
}

/**
 * Deterministic Scope Lock message builder (Chat or Email).
 * Strictly derived from confirmed items and not-agreed topics.
 */
export function buildScopeMessageParts(params: {
  items: ReviewItem[];
  lockedItems: ScopeLockedItem[];
  notAgreedTopics: DecisionTopic[];
  includeWording: boolean;
  format: MessageFormat;
}): { subject: string; body: string; fullText: string } {
  const projectLabel = detectProjectTypeLabel(params.items);
  const lines: string[] = [
    `Here is what we have agreed for ${projectLabel}:`,
    '',
  ];

  // Group locked items by decision topic order.
  for (const topic of DECISION_TOPICS) {
    const group = params.lockedItems.filter((i) => i.topic === topic);
    if (group.length === 0) continue;
    lines.push(`${DISPLAY_TOPIC_NAMES[topic]}:`);
    for (const item of group) {
      const displayLabel = resolveScopeDisplayLabel(item);
      const usedQuoteAsLabel =
        item.quote !== null && displayLabel.trim() === item.quote.trim();
      const detailQuote = !usedQuoteAsLabel ? getScopeItemDetailQuote(item) : null;
      const quoteSuffix = params.includeWording && detailQuote ? ` ("${detailQuote}")` : '';
      lines.push(`- ${displayLabel}${quoteSuffix}`);
    }
    lines.push('');
  }

  if (params.notAgreedTopics.length > 0) {
    lines.push('Not agreed yet:');
    for (const topic of params.notAgreedTopics) {
      lines.push(`- ${DISPLAY_TOPIC_NAMES[topic]}`);
    }
    lines.push('');
  }

  lines.push('Reply YES to confirm, or tell me what to change.');

  const body = lines.join('\n').trim();
  const fullText =
    params.format === 'email' ? `Subject: ${SCOPE_EMAIL_SUBJECT}\n\n${body}` : body;

  return {
    subject: SCOPE_EMAIL_SUBJECT,
    body,
    fullText,
  };
}

export function buildScopeWhatsAppUrl(chatBody: string): string {
  return `https://wa.me/?text=${encodeURIComponent(chatBody)}`;
}

export function buildScopeMailtoUrl(subject: string, body: string): string {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Locks the current confirmed items (plus any pending items) into the next versioned snapshot.
 */
export function createNextScopeVersion(params: {
  existingScope: ReviewScope | undefined;
  items: ReviewItem[];
  conflicts?: ReviewConflict[];
  includeWording: boolean;
  format: MessageFormat;
  includePending: boolean;
  now?: number;
}): ReviewScope | null {
  const scope = params.existingScope ?? emptyReviewScope();
  if (scope.versions.length >= MAX_SCOPE_VERSIONS) {
    return null;
  }

  const pendingToFold = params.includePending ? scope.pending : [];
  const { lockedItems, notAgreedTopics } = buildScopeSnapshotData(
    params.items,
    params.conflicts,
    pendingToFold
  );
  if (lockedItems.length === 0) return null;

  const { fullText } = buildScopeMessageParts({
    items: params.items,
    lockedItems,
    notAgreedTopics,
    includeWording: params.includeWording,
    format: params.format,
  });

  const nextVersion: ScopeVersion = {
    version: scope.versions.length + 1,
    lockedAt: params.now ?? Date.now(),
    items: lockedItems,
    notAgreed: notAgreedTopics,
    message: fullText,
    clientConfirmedAt: null,
  };

  return {
    versions: [...scope.versions, nextVersion],
    pending: params.includePending ? [] : scope.pending,
  };
}

/**
 * Checks whether a review item is part of the latest locked scope version
 * or whether it changed after that lock.
 */
export function getItemScopeBadge(
  item: ReviewItem,
  scope?: ReviewScope
): 'in-scope' | 'changed' | null {
  const latest = getLatestScopeVersion(scope);
  if (!latest) return null;
  const locked = latest.items.find((l) => l.id === item.id);
  if (!locked) return null;

  const currentLabel = humanizeNoteLabel(item).trim();
  const currentQuote = getEffectiveScopeQuote(item) ?? '';
  const lockedQuote = (locked.quote ?? '').trim();
  const changed =
    item.status !== 'confirmed' ||
    currentLabel !== locked.label.trim() ||
    currentQuote !== lockedQuote;

  return changed ? 'changed' : 'in-scope';
}

export function hasChangesSinceLastLock(
  items: ReviewItem[],
  conflicts: ReviewConflict[] | undefined,
  scope?: ReviewScope
): boolean {
  const latest = getLatestScopeVersion(scope);
  if (!latest) return false;
  if (scope && scope.pending.length > 0) return true;

  const { lockedItems } = buildScopeSnapshotData(items, conflicts, []);
  if (lockedItems.length !== latest.items.length) return true;

  const lockedById = new Map(latest.items.map((i) => [i.id, i]));
  for (const cur of lockedItems) {
    const prev = lockedById.get(cur.id);
    if (!prev) return true;
    if (cur.label !== prev.label) return true;
    if ((cur.quote ?? '') !== (prev.quote ?? '')) return true;
  }
  return false;
}

export function formatScopeDateTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

export function formatScopeDateOnly(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toDateString();
  }
}

/**
 * Deterministic Change Note builder (Chat or Email) summarizing all four groups
 * without inventing any prices, hours, or estimates.
 */
export function buildChangeNoteParts(params: {
  version: number;
  items: ScopeCheckItem[];
  leftOutIds: string[];
}): { subject: string; body: string; fullText: string } {
  const leftOut = new Set(params.leftOutIds);
  const active = params.items.filter((i) => !leftOut.has(i.id));

  const changes = active.filter((i) => i.verdict === 'changes');
  const added = active.filter((i) => i.verdict === 'new');
  const unclear = active.filter((i) => i.verdict === 'unclear');
  const inside = active.filter((i) => i.verdict === 'inside');

  const lines: string[] = [
    `Thanks for the update. Here is how it fits what we agreed (Scope v${params.version}):`,
    '',
  ];

  const pushGroup = (title: string, group: ScopeCheckItem[]) => {
    lines.push(`${title} (${group.length}):`);
    if (group.length === 0) {
      lines.push('- None');
    } else {
      for (const row of group) {
        if (row.verdict === 'changes' && row.lockedQuote) {
          lines.push(`- ${row.ask} (agreed: "${row.lockedQuote}")`);
        } else {
          lines.push(`- ${row.ask}`);
        }
      }
    }
    lines.push('');
  };

  pushGroup('Changes what was agreed', changes);
  pushGroup('New work', added);
  pushGroup('Needs clarifying', unclear);
  pushGroup('Already in scope', inside);

  lines.push(
    'Do you want the new work added to the scope? I will confirm timing and cost first.'
  );

  const body = lines.join('\n').trim();
  const subject = `Scope v${params.version} update`;
  return {
    subject,
    body,
    fullText: body,
  };
}
