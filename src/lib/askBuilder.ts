import type {
  DecisionTopic,
  ReviewItem,
  ReviewQuestion,
  UncertaintyClassification,
} from '../types/review.ts';
import { DISPLAY_TOPIC_NAMES } from './topics.ts';

export type MessageFormat = 'chat' | 'email';

export interface AskQuestionState {
  id: string;
  text: string;
  priority: 1 | 2 | 3;
  topic: DecisionTopic;
  itemIds: string[];
  selected: boolean;
  edited?: boolean;
  fromConflict?: boolean;
  classification?: UncertaintyClassification;
  evidenceQuotes?: string[];
  reason?: string;
}

export const CLASSIFICATION_META: Record<
  UncertaintyClassification,
  { label: string }
> = {
  actual_conflict: { label: 'Conflict' },
  missing_decision: { label: 'Needs decision' },
  scope_uncertainty: { label: 'Scope question' },
  dependency: { label: 'Client dependency' },
  approval_dependency: { label: 'Approval needed' },
  compatible: { label: 'Compatible' },
};

export const PRIORITY_META: Record<1 | 2 | 3, { code: string; title: string; subtitle: string }> = {
  1: { code: 'Priority 1', title: 'Priority 1', subtitle: 'changes price or deadline' },
  2: { code: 'Priority 2', title: 'Priority 2', subtitle: 'content and responsibilities' },
  3: { code: 'Priority 3', title: 'Priority 3', subtitle: 'preferences' },
};

export const EMAIL_SUBJECT = 'Quick questions before I send a quote';

const MAX_INITIAL_SELECTED = 7;

/**
 * Builds editable Ask question state sorted Priority 1 -> 2 -> 3.
 * Selects Priority 1 and 2 by default, capping initial selection at 7.
 */
export function initAskQuestions(questions: ReviewQuestion[]): AskQuestionState[] {
  const sorted = [...questions].sort((a, b) => a.priority - b.priority);
  let selectedCount = 0;

  return sorted.map((q) => {
    const canSelect =
      q.fromConflict ||
      ((q.priority === 1 || q.priority === 2) && selectedCount < MAX_INITIAL_SELECTED);
    if (canSelect) selectedCount++;
    return {
      id: q.id,
      text: q.text,
      priority: q.priority,
      topic: q.topic,
      itemIds: q.itemIds,
      selected: canSelect,
      ...(q.fromConflict ? { fromConflict: true } : {}),
      ...(q.classification ? { classification: q.classification } : {}),
      ...(q.evidenceQuotes && q.evidenceQuotes.length > 0
        ? { evidenceQuotes: q.evidenceQuotes }
        : {}),
      ...(q.reason ? { reason: q.reason } : {}),
    };
  });
}

/**
 * Returns true if the question's topic or linked items are now fully Confirmed in Notes.
 */
export function isQuestionResolved(question: AskQuestionState, items: ReviewItem[]): boolean {
  if (items.length === 0) return false;
  if (question.fromConflict) return false;

  if (question.itemIds.length > 0) {
    const linked = items.filter((item) => question.itemIds.includes(item.id));
    if (linked.length > 0 && linked.every((item) => item.status === 'confirmed')) {
      return true;
    }
  }

  const sameTopic = items.filter((item) => item.topic === question.topic);
  if (sameTopic.length > 0) {
    if (sameTopic.every((item) => item.status === 'confirmed')) {
      return true;
    }
    const hasConfirmed = sameTopic.some((item) => item.status === 'confirmed');
    const hasUnclear = sameTopic.some((item) => item.status === 'unclear');
    if (hasConfirmed && !hasUnclear) {
      return true;
    }
  }

  return false;
}

/**
 * Removes answered non-conflict questions when their topic is settled via client reply
 * or when all linked/topic items are confirmed.
 */
export function pruneResolvedQuestions(
  questions: AskQuestionState[],
  items: ReviewItem[],
  settledTopics?: Set<DecisionTopic>
): AskQuestionState[] {
  return questions.filter((q) => {
    if (q.fromConflict) return true;
    if (settledTopics && settledTopics.has(q.topic)) return false;
    return !isQuestionResolved(q, items);
  });
}

/**
 * Returns the client quote associated with a question when one exists.
 */
export function getQuestionContext(question: AskQuestionState, items: ReviewItem[]): {
  topicName: string;
  quote: string | null;
  evidenceQuotes: string[];
} {
  const topicName = DISPLAY_TOPIC_NAMES[question.topic] ?? question.topic;
  const evidenceQuotes = (question.evidenceQuotes ?? [])
    .map((q) => q.trim())
    .filter((q) => q.length > 0);
  let quote: string | null = evidenceQuotes[0] ?? null;

  if (!quote && question.itemIds.length > 0) {
    const linked = items.find(
      (item) => question.itemIds.includes(item.id) && item.quote && item.quote.trim().length > 0
    );
    if (linked?.quote) quote = linked.quote.trim();
  }

  if (!quote) {
    const topicItem = items.find(
      (item) =>
        item.topic === question.topic &&
        item.status === 'unclear' &&
        item.quote &&
        item.quote.trim().length > 0
    );
    if (topicItem?.quote) quote = topicItem.quote.trim();
  }

  return {
    topicName,
    quote,
    evidenceQuotes: evidenceQuotes.length > 0 ? evidenceQuotes : quote ? [quote] : [],
  };
}

/**
 * Chat format: polite, short plain text suited for WhatsApp or chat apps.
 */
export function formatChatMessage(questions: AskQuestionState[]): string {
  const selected = questions.filter((q) => q.selected && q.text.trim());
  if (selected.length === 0) return 'Select at least one question to draft a message.';
  const intro =
    selected.length === 1
      ? 'Hi! Before I send a quote, could you clarify one quick thing?'
      : 'Hi! Before I send a quote, could you clarify a few quick things?';
  const numbered = selected.map((q, idx) => `${idx + 1}. ${q.text.trim()}`).join('\n');
  return `${intro}\n\n${numbered}\n\nThanks!`;
}

/**
 * Email format: subject line, greeting, one sentence of context, numbered questions, closing line.
 */
export function formatEmailParts(questions: AskQuestionState[]): {
  subject: string;
  body: string;
  fullText: string;
} {
  const selected = questions.filter((q) => q.selected && q.text.trim());
  if (selected.length === 0) {
    return {
      subject: EMAIL_SUBJECT,
      body: 'Select at least one question to draft a message.',
      fullText: 'Select at least one question to draft a message.',
    };
  }

  const numbered = selected.map((q, idx) => `${idx + 1}. ${q.text.trim()}`).join('\n');
  const body = [
    'Hi,',
    '',
    'Before I put together a clear price and schedule, could you clarify a few points?',
    '',
    numbered,
    '',
    'Thanks for your time, and reply whenever it suits you.',
  ].join('\n');

  return {
    subject: EMAIL_SUBJECT,
    body,
    fullText: `Subject: ${EMAIL_SUBJECT}\n\n${body}`,
  };
}

export function formatEmailMessage(questions: AskQuestionState[]): string {
  return formatEmailParts(questions).fullText;
}

export function buildWhatsAppUrl(questions: AskQuestionState[]): string {
  const text = formatChatMessage(questions);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildMailtoUrl(questions: AskQuestionState[]): string {
  const { subject, body } = formatEmailParts(questions);
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export async function copyTextToClipboard(value: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below.
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
