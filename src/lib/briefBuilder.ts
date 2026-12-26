import {
  DECISION_TOPICS,
  EVIDENCE_LABELS,
  type DecisionTopic,
  type EvidenceLabel,
  type ReviewConflict,
  type ReviewItem,
  type ReviewSource,
} from '../types/review.ts';
import {
  getEffectiveEvidenceLabel,
  getSourceDisplayName,
  isRejectedItem,
  shouldStyleEvidenceAsQuote,
} from './evidenceVerify.ts';
import { getConfirmedItems } from './workspaceState.ts';
import { DISPLAY_TOPIC_NAMES, humanizeNoteLabel, isBlockerTopic } from './topics.ts';

export type BriefFieldKey =
  | 'projectType'
  | 'goal'
  | 'audience'
  | 'pages'
  | 'features'
  | 'content'
  | 'assets'
  | 'timeline'
  | 'budget'
  | 'hosting'
  | 'maintenance'
  | 'approval'
  | 'definition of done';

export interface BriefFieldDefinition {
  key: BriefFieldKey;
  label: string;
  topic: DecisionTopic | null;
}

export const DEFAULT_BRIEF_TITLE = 'Project brief';

export const BRIEF_FIELDS: BriefFieldDefinition[] = [
  { key: 'projectType', label: 'Project type', topic: null },
  { key: 'goal', label: 'Goal', topic: 'goal' },
  { key: 'audience', label: 'Audience', topic: 'audience' },
  { key: 'pages', label: 'Pages', topic: 'pages' },
  { key: 'features', label: 'Features', topic: 'features' },
  { key: 'content', label: 'Content', topic: 'content' },
  { key: 'assets', label: 'Images and files', topic: 'assets' },
  { key: 'timeline', label: 'Deadline', topic: 'timeline' },
  { key: 'budget', label: 'Budget', topic: 'budget' },
  { key: 'hosting', label: 'Hosting and domain', topic: 'hosting' },
  { key: 'maintenance', label: 'Maintenance', topic: 'maintenance' },
  { key: 'approval', label: 'Approval process', topic: 'approval' },
  { key: 'definition of done', label: 'Definition of done', topic: 'definition of done' },
];

export type BriefOverrides = Partial<Record<BriefFieldKey, string>>;

export interface BriefQuoteRef {
  quote: string;
  sourceId: string;
  evidenceLabel?: EvidenceLabel;
  verifiedByUser?: boolean;
  allowQuotes?: boolean;
}

export interface BriefFieldModel {
  key: BriefFieldKey;
  label: string;
  topic: DecisionTopic | null;
  value: string;
  hasConfirmed: boolean;
  hasConflict?: boolean;
  conflictLines?: string[];
  supportingQuotes: string[];
  supportingQuoteRefs: BriefQuoteRef[];
  unclearLines: string[];
  unclearQuoteRefs: BriefQuoteRef[];
}

export interface ToBeConfirmedTopic {
  topic: DecisionTopic;
  name: string;
  priority: 'P1' | 'P2' | 'P3';
  state: 'unclear' | 'missing' | 'conflict';
}

export interface ChecklistItem {
  id: string;
  sourceItemId?: string;
  text: string;
  checked: boolean;
  edited?: boolean;
  origin: 'confirmed' | 'user';
}

const PROJECT_TYPE_RE =
  /\b(website|web site|site|landing page|web app|mobile app|online store|ecommerce|e-commerce|portfolio|redesign|blog|platform|dashboard|brochure site)\b/i;

function isProjectTypeItem(item: ReviewItem): boolean {
  if (item.status !== 'confirmed') return false;
  if (/project type/i.test(item.category)) return true;
  if (PROJECT_TYPE_RE.test(`${item.label} ${item.quote ?? ''}`)) {
    return true;
  }
  return false;
}

export function getTopicPriority(topic: DecisionTopic): 'P1' | 'P2' | 'P3' {
  if (isBlockerTopic(topic)) return 'P1';
  if (topic === 'goal' || topic === 'audience' || topic === 'content' || topic === 'assets') {
    return 'P2';
  }
  return 'P3';
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of values) {
    const trimmed = val.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

/**
 * Pure client builder: derives every Brief field strictly from Confirmed items.
 * Fields with no Confirmed item read "To be confirmed" and surface any Unclear
 * client quote with "Client said: “quote”, which needs clarifying".
 */
export function buildBriefFields(
  items: ReviewItem[],
  conflicts?: ReviewConflict[]
): BriefFieldModel[] {
  const activeItems = items.filter((item) => !isRejectedItem(item));
  const confirmed = getConfirmedItems(activeItems);
  const unclear = activeItems.filter((item) => item.status === 'unclear');
  const openConflicts = (conflicts ?? []).filter((c) => c.status === 'open');

  return BRIEF_FIELDS.map((def) => {
    let fieldConfirmed: ReviewItem[];
    let fieldUnclear: ReviewItem[];
    const topicConflicts = def.topic
      ? openConflicts.filter((c) => c.topic === def.topic)
      : [];

    if (def.key === 'projectType') {
      fieldConfirmed = confirmed.filter(isProjectTypeItem);
      fieldUnclear = unclear.filter(
        (item) =>
          /project type/i.test(item.category) &&
          PROJECT_TYPE_RE.test(`${item.label} ${item.quote ?? ''}`)
      );
    } else if (def.key === 'goal') {
      fieldConfirmed = confirmed.filter((item) => item.topic === 'goal' && !isProjectTypeItem(item));
      fieldUnclear = unclear.filter((item) => item.topic === 'goal');
    } else {
      fieldConfirmed = confirmed.filter((item) => item.topic === def.topic);
      fieldUnclear = unclear.filter((item) => item.topic === def.topic);
    }

    const hasConflict = topicConflicts.length > 0;
    const conflictLines = topicConflicts.map(
      (c) =>
        `Client said: \u201C${c.a.quote}\u201D and \u201C${c.b.quote}\u201D, which pull in different directions.`
    );
    const hasConfirmed = !hasConflict && fieldConfirmed.length > 0;
    const value = hasConfirmed
      ? fieldConfirmed.map((item) => humanizeNoteLabel(item)).join('\n')
      : 'To be confirmed';

    const uniqueQuoteRefs = (sourceItems: ReviewItem[]): BriefQuoteRef[] => {
      const seen = new Set<string>();
      const out: BriefQuoteRef[] = [];
      for (const item of sourceItems) {
        const trimmed = (item.quote ?? '').trim();
        const evidenceLabel = getEffectiveEvidenceLabel(item);
        const allowQuotes = shouldStyleEvidenceAsQuote(item);
        if (!trimmed) {
          if (evidenceLabel === 'assumption') {
            const key = `assumption:${item.label.toLowerCase()}`;
            if (!seen.has(key)) {
              seen.add(key);
              out.push({
                quote: 'Not stated by client',
                sourceId: item.sourceId && item.sourceId.trim() ? item.sourceId : 'request',
                evidenceLabel,
                verifiedByUser: item.verifiedByUser,
                allowQuotes: false,
              });
            }
          }
          continue;
        }
        const key = `${evidenceLabel}:${trimmed.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({
            quote: trimmed,
            sourceId: item.sourceId && item.sourceId.trim() ? item.sourceId : 'request',
            evidenceLabel,
            verifiedByUser: item.verifiedByUser,
            allowQuotes,
          });
        }
      }
      return out;
    };

    const supportingQuoteRefs = hasConfirmed ? uniqueQuoteRefs(fieldConfirmed) : [];
    const supportingQuotes = supportingQuoteRefs.map((r) => r.quote);

    const unclearQuoteRefs = !hasConfirmed && !hasConflict ? uniqueQuoteRefs(fieldUnclear) : [];
    const unclearLines = unclearQuoteRefs.map((r) => {
      const labelTag = r.evidenceLabel ? `[${EVIDENCE_LABELS[r.evidenceLabel]}] ` : '';
      const userTag = r.verifiedByUser ? ' (Verified by user)' : '';
      if (r.allowQuotes === false) {
        return `${labelTag}${r.quote}${userTag}, needs clarifying`;
      }
      return `${labelTag}Client said: \u201C${r.quote}\u201D${userTag}, which needs clarifying`;
    });

    return {
      key: def.key,
      label: def.label,
      topic: def.topic,
      value,
      hasConfirmed,
      hasConflict,
      conflictLines,
      supportingQuotes,
      supportingQuoteRefs,
      unclearLines,
      unclearQuoteRefs,
    };
  });
}

/**
 * Lists every unresolved decision topic (Conflict, Missing, or Unclear) ordered P1 -> P2 -> P3.
 */
export function buildToBeConfirmedSummary(
  items: ReviewItem[],
  conflicts?: ReviewConflict[]
): ToBeConfirmedTopic[] {
  const rank = { P1: 0, P2: 1, P3: 2 } as const;
  const openConflictTopics = new Set<DecisionTopic>(
    (conflicts ?? []).filter((c) => c.status === 'open').map((c) => c.topic)
  );
  const result: ToBeConfirmedTopic[] = [];

  for (const topic of DECISION_TOPICS) {
    const related = items.filter((item) => item.topic === topic && !isRejectedItem(item));
    const hasConflict = openConflictTopics.has(topic);
    const hasUnclear = related.some((item) => item.status === 'unclear');
    const hasConfirmed = related.some((item) => item.status === 'confirmed');
    const isResolved = !hasConflict && hasConfirmed && !hasUnclear;
    if (isResolved) continue;

    result.push({
      topic,
      name: DISPLAY_TOPIC_NAMES[topic],
      priority: getTopicPriority(topic),
      state: hasConflict ? 'conflict' : hasUnclear ? 'unclear' : 'missing',
    });
  }

  return result.sort((a, b) => {
    if (rank[a.priority] !== rank[b.priority]) {
      return rank[a.priority] - rank[b.priority];
    }
    if (a.state !== b.state) {
      const order = { conflict: 0, unclear: 1, missing: 2 } as const;
      return order[a.state] - order[b.state];
    }
    return a.name.localeCompare(b.name);
  });
}

const CHECKLIST_TOPICS = new Set<DecisionTopic>(['pages', 'features', 'definition of done']);

/**
 * Derives checklist candidates purely from Confirmed deliverable and feature items.
 */
export function getChecklistSourceItems(items: ReviewItem[]): ReviewItem[] {
  return getConfirmedItems(items).filter((item) => {
    if (CHECKLIST_TOPICS.has(item.topic)) return true;
    if (isProjectTypeItem(item)) return true;
    return false;
  });
}

/**
 * Reconciles checklist rows with the latest Confirmed items so status flips in
 * Notes update the checklist immediately while keeping checked, edited, and
 * user-added rows intact.
 */
export function syncChecklistWithItems(
  current: ChecklistItem[],
  items: ReviewItem[]
): ChecklistItem[] {
  const sources = getChecklistSourceItems(items);
  const sourceById = new Map(sources.map((s) => [s.id, s]));

  const next: ChecklistItem[] = [];
  const seenSourceIds = new Set<string>();

  for (const row of current) {
    if (row.origin === 'user' || !row.sourceItemId) {
      next.push(row);
      continue;
    }
    const source = sourceById.get(row.sourceItemId);
    if (source) {
      seenSourceIds.add(source.id);
      next.push({
        ...row,
        text: row.edited ? row.text : humanizeNoteLabel(source),
      });
    } else if (row.edited || row.checked) {
      next.push(row);
    }
  }

  for (const source of sources) {
    if (!seenSourceIds.has(source.id)) {
      next.push({
        id: `chk-${source.id}`,
        sourceItemId: source.id,
        text: humanizeNoteLabel(source),
        checked: false,
        origin: 'confirmed',
      });
    }
  }

  return next;
}

function formatSupportingRefLine(ref: BriefQuoteRef, sources?: ReviewSource[]): string {
  const labelText = ref.evidenceLabel ? EVIDENCE_LABELS[ref.evidenceLabel] : 'Unverified';
  const sourceName = getSourceDisplayName(ref.sourceId, sources);
  const userTag = ref.verifiedByUser ? ' | Verified by user' : '';
  const body = ref.allowQuotes === false ? ref.quote : `\u201C${ref.quote}\u201D`;
  return `[${labelText}] ${body} (Source: ${sourceName}${userTag})`;
}

export function formatBriefMarkdown(params: {
  title: string;
  requestText: string;
  fields: BriefFieldModel[];
  overrides: BriefOverrides;
  tbcSummary: ToBeConfirmedTopic[];
  sources?: ReviewSource[];
}): string {
  const heading = params.title.trim() || DEFAULT_BRIEF_TITLE;
  const quotedRequest = params.requestText
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');

  const parts: string[] = [
    `# ${heading}`,
    `## Original request\n\n${quotedRequest}`,
  ];

  for (const field of params.fields) {
    const isOverridden = params.overrides[field.key] !== undefined;
    const rawValue = (isOverridden ? params.overrides[field.key] ?? '' : field.value).trim();
    const displayValue = rawValue || 'To be confirmed';

    const lines: string[] = [`## ${field.label}\n\n${displayValue}`];

    if (!isOverridden && field.hasConfirmed && field.supportingQuoteRefs.length > 0) {
      lines.push(
        field.supportingQuoteRefs
          .map((ref) => formatSupportingRefLine(ref, params.sources))
          .join('\n')
      );
    } else if (!isOverridden && field.hasConflict && field.conflictLines && field.conflictLines.length > 0) {
      lines.push(field.conflictLines.join('\n'));
    } else if (!isOverridden && !field.hasConfirmed && field.unclearQuoteRefs.length > 0) {
      lines.push(
        field.unclearQuoteRefs
          .map((ref) => `${formatSupportingRefLine(ref, params.sources)}, needs clarifying`)
          .join('\n')
      );
    }

    parts.push(lines.join('\n\n'));
  }

  if (params.tbcSummary.length > 0) {
    const tbcLines = params.tbcSummary.map(
      (entry) =>
        `- **${entry.priority}** ${entry.name} (${
          entry.state === 'conflict'
            ? 'Conflict'
            : entry.state === 'unclear'
              ? 'Unclear'
              : 'Not mentioned'
        })`
    );
    parts.push(`## To be confirmed\n\n${tbcLines.join('\n')}`);
  } else {
    parts.push('## To be confirmed\n\nNone remaining.');
  }

  return parts.join('\n\n') + '\n';
}

export function formatBriefPlainText(params: {
  title: string;
  requestText: string;
  fields: BriefFieldModel[];
  overrides: BriefOverrides;
  tbcSummary: ToBeConfirmedTopic[];
  sources?: ReviewSource[];
}): string {
  const heading = params.title.trim() || DEFAULT_BRIEF_TITLE;
  const parts: string[] = [heading, `Original request\n${params.requestText}`];

  for (const field of params.fields) {
    const isOverridden = params.overrides[field.key] !== undefined;
    const rawValue = (isOverridden ? params.overrides[field.key] ?? '' : field.value).trim();
    const displayValue = rawValue || 'To be confirmed';

    const lines: string[] = [field.label, displayValue];
    if (!isOverridden && field.hasConfirmed && field.supportingQuoteRefs.length > 0) {
      for (const ref of field.supportingQuoteRefs) {
        lines.push(formatSupportingRefLine(ref, params.sources));
      }
    } else if (!isOverridden && field.hasConflict && field.conflictLines && field.conflictLines.length > 0) {
      lines.push(...field.conflictLines);
    } else if (!isOverridden && !field.hasConfirmed && field.unclearQuoteRefs.length > 0) {
      for (const ref of field.unclearQuoteRefs) {
        lines.push(`${formatSupportingRefLine(ref, params.sources)}, needs clarifying`);
      }
    }

    parts.push(lines.join('\n'));
  }

  if (params.tbcSummary.length > 0) {
    const tbcLines = params.tbcSummary.map(
      (entry) =>
        `${entry.priority}: ${entry.name} (${
          entry.state === 'conflict'
            ? 'Conflict'
            : entry.state === 'unclear'
              ? 'Unclear'
              : 'Not mentioned'
        })`
    );
    parts.push(`To be confirmed\n${tbcLines.join('\n')}`);
  } else {
    parts.push('To be confirmed\nNone remaining.');
  }

  return parts.join('\n\n') + '\n';
}

export function formatChecklistText(checklist: ChecklistItem[]): string {
  if (checklist.length === 0) return 'No deliverables are confirmed yet.';
  return checklist.map((item) => `- [${item.checked ? 'x' : ' '}] ${item.text}`).join('\n');
}
