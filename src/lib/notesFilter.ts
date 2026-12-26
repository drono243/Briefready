import {
  EVIDENCE_LABELS,
  type DecisionTopic,
  type EvidenceLabel,
  type ReviewItem,
} from '../types/review.ts';
import { getEffectiveEvidenceLabel, isRejectedItem } from './evidenceVerify.ts';
import { DISPLAY_TOPIC_NAMES, isBlockerTopic } from './topics.ts';

export type RailTab = 'notes' | 'brief' | 'ask' | 'scope';

export type NotesFilter =
  | { kind: 'all' }
  | { kind: 'blockers' }
  | { kind: 'vague' }
  | { kind: 'topic'; topic: DecisionTopic }
  | { kind: 'evidence'; label: EvidenceLabel }
  | { kind: 'rejected' };

export function filterNoteItems(items: ReviewItem[], filter: NotesFilter): ReviewItem[] {
  if (filter.kind === 'rejected') {
    return items.filter((item) => isRejectedItem(item));
  }
  const active = items.filter((item) => !isRejectedItem(item));
  if (filter.kind === 'all') return active;
  if (filter.kind === 'blockers') {
    return active.filter((item) => isBlockerTopic(item.topic) && item.status !== 'confirmed');
  }
  if (filter.kind === 'vague') {
    return active.filter((item) => item.status === 'unclear');
  }
  if (filter.kind === 'evidence') {
    return active.filter((item) => getEffectiveEvidenceLabel(item) === filter.label);
  }
  return active.filter((item) => item.topic === filter.topic);
}

export function getFilterChipLabel(filter: NotesFilter): string | null {
  if (filter.kind === 'all') return null;
  if (filter.kind === 'blockers') return 'Blocking a quote';
  if (filter.kind === 'vague') return 'Vague wording';
  if (filter.kind === 'evidence') return EVIDENCE_LABELS[filter.label];
  if (filter.kind === 'rejected') return 'Rejected';
  return DISPLAY_TOPIC_NAMES[filter.topic];
}
