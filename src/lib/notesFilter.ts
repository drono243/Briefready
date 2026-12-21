import type { DecisionTopic, ReviewItem } from '../types/review.ts';
import { DISPLAY_TOPIC_NAMES, isBlockerTopic } from './topics.ts';

export type RailTab = 'notes' | 'brief' | 'ask' | 'scope';

export type NotesFilter =
  | { kind: 'all' }
  | { kind: 'blockers' }
  | { kind: 'vague' }
  | { kind: 'topic'; topic: DecisionTopic };

export function filterNoteItems(items: ReviewItem[], filter: NotesFilter): ReviewItem[] {
  if (filter.kind === 'all') return items;
  if (filter.kind === 'blockers') {
    return items.filter((item) => isBlockerTopic(item.topic) && item.status !== 'confirmed');
  }
  if (filter.kind === 'vague') {
    return items.filter((item) => item.status === 'unclear');
  }
  return items.filter((item) => item.topic === filter.topic);
}

export function getFilterChipLabel(filter: NotesFilter): string | null {
  if (filter.kind === 'all') return null;
  if (filter.kind === 'blockers') return 'Blocking a quote';
  if (filter.kind === 'vague') return 'Vague wording';
  return DISPLAY_TOPIC_NAMES[filter.topic];
}
