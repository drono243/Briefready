import { DECISION_TOPICS, type DecisionTopic, type ReviewItem } from '../types/review.ts';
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

export interface BriefFieldModel {
  key: BriefFieldKey;
  label: string;
  topic: DecisionTopic | null;
  value: string;
  hasConfirmed: boolean;
  supportingQuotes: string[];
  unclearLines: string[];
}

export interface ToBeConfirmedTopic {
  topic: DecisionTopic;
  name: string;
  priority: 'P1' | 'P2' | 'P3';
  state: 'unclear' | 'missing';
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
export function buildBriefFields(items: ReviewItem[]): BriefFieldModel[] {
  const confirmed = getConfirmedItems(items);
  const unclear = items.filter((item) => item.status === 'unclear');

  return BRIEF_FIELDS.map((def) => {
    let fieldConfirmed: ReviewItem[];
    let fieldUnclear: ReviewItem[];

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

    const hasConfirmed = fieldConfirmed.length > 0;
    const value = hasConfirmed
      ? fieldConfirmed.map((item) => humanizeNoteLabel(item)).join('\n')
      : 'To be confirmed';

    const supportingQuotes = hasConfirmed
      ? uniqueStrings(
          fieldConfirmed
            .map((item) => item.quote ?? '')
            .filter((q) => q.trim().length > 0)
        )
      : [];

    const unclearLines = !hasConfirmed
      ? uniqueStrings(
          fieldUnclear
            .map((item) => item.quote?.trim() ?? '')
            .filter((q) => q.length > 0)
        ).map((q) => `Client said: \u201C${q}\u201D, which needs clarifying`)
      : [];

    return {
      key: def.key,
      label: def.label,
      topic: def.topic,
      value,
      hasConfirmed,
      supportingQuotes,
      unclearLines,
    };
  });
}

/**
 * Lists every unresolved decision topic (Missing or Unclear) ordered P1 -> P2 -> P3.
 */
export function buildToBeConfirmedSummary(items: ReviewItem[]): ToBeConfirmedTopic[] {
  const rank = { P1: 0, P2: 1, P3: 2 } as const;
  const result: ToBeConfirmedTopic[] = [];

  for (const topic of DECISION_TOPICS) {
    const related = items.filter((item) => item.topic === topic);
    const hasUnclear = related.some((item) => item.status === 'unclear');
    const hasConfirmed = related.some((item) => item.status === 'confirmed');
    const isResolved = hasConfirmed && !hasUnclear;
    if (isResolved) continue;

    result.push({
      topic,
      name: DISPLAY_TOPIC_NAMES[topic],
      priority: getTopicPriority(topic),
      state: hasUnclear ? 'unclear' : 'missing',
    });
  }

  return result.sort((a, b) => {
    if (rank[a.priority] !== rank[b.priority]) {
      return rank[a.priority] - rank[b.priority];
    }
    if (a.state !== b.state) {
      return a.state === 'unclear' ? -1 : 1;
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

export function formatBriefMarkdown(params: {
  title: string;
  requestText: string;
  fields: BriefFieldModel[];
  overrides: BriefOverrides;
  tbcSummary: ToBeConfirmedTopic[];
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

    if (!isOverridden && field.hasConfirmed && field.supportingQuotes.length > 0) {
      lines.push(field.supportingQuotes.map((q) => `Quote: \u201C${q}\u201D`).join('\n'));
    } else if (!isOverridden && !field.hasConfirmed && field.unclearLines.length > 0) {
      lines.push(field.unclearLines.join('\n'));
    }

    parts.push(lines.join('\n\n'));
  }

  if (params.tbcSummary.length > 0) {
    const tbcLines = params.tbcSummary.map(
      (entry) => `- **${entry.priority}** ${entry.name} (${entry.state === 'unclear' ? 'Unclear' : 'Not mentioned'})`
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
}): string {
  const heading = params.title.trim() || DEFAULT_BRIEF_TITLE;
  const parts: string[] = [heading, `Original request\n${params.requestText}`];

  for (const field of params.fields) {
    const isOverridden = params.overrides[field.key] !== undefined;
    const rawValue = (isOverridden ? params.overrides[field.key] ?? '' : field.value).trim();
    const displayValue = rawValue || 'To be confirmed';

    const lines: string[] = [field.label, displayValue];
    if (!isOverridden && field.hasConfirmed && field.supportingQuotes.length > 0) {
      for (const q of field.supportingQuotes) {
        lines.push(`Quote: \u201C${q}\u201D`);
      }
    } else if (!isOverridden && !field.hasConfirmed && field.unclearLines.length > 0) {
      lines.push(...field.unclearLines);
    }

    parts.push(lines.join('\n'));
  }

  if (params.tbcSummary.length > 0) {
    const tbcLines = params.tbcSummary.map(
      (entry) => `${entry.priority}: ${entry.name} (${entry.state === 'unclear' ? 'Unclear' : 'Not mentioned'})`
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
