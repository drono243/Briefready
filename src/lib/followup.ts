import type {
  ItemStatus,
  ReviewItem,
  ReviewResult,
  ReviewSource,
} from '../types/review.ts';

export function getItemSourceId(item: ReviewItem): string {
  return item.sourceId && item.sourceId.trim() ? item.sourceId : 'request';
}

export function getReviewSources(review: ReviewResult, fallbackTime?: number): ReviewSource[] {
  if (Array.isArray(review.sources) && review.sources.length > 0) {
    const hasOriginal = review.sources.some((s) => s.id === 'request');
    if (hasOriginal) return review.sources;
    return [
      {
        id: 'request',
        kind: 'request',
        label: 'Original request',
        text: review.requestText,
        addedAt: fallbackTime ?? Date.now(),
      },
      ...review.sources,
    ];
  }
  return [
    {
      id: 'request',
      kind: 'request',
      label: 'Original request',
      text: review.requestText,
      addedAt: fallbackTime ?? Date.now(),
    },
  ];
}

export function getReplySources(review: ReviewResult): ReviewSource[] {
  return getReviewSources(review).filter((s) => s.kind === 'reply');
}

export function getSourceLabel(sourceId: string | undefined, sources?: ReviewSource[]): string {
  if (!sourceId || sourceId === 'request') return 'Original request';
  const match = sources?.find((s) => s.id === sourceId);
  if (match) return match.label;
  const replyMatch = /^reply-(\d+)$/.exec(sourceId);
  if (replyMatch) return `Reply ${replyMatch[1]}`;
  return sourceId;
}

export function getJumpLabel(sourceId: string | undefined, sources?: ReviewSource[]): string {
  if (!sourceId || sourceId === 'request') return 'Show in request';
  const label = getSourceLabel(sourceId, sources);
  return `Show in ${label.toLowerCase()}`;
}

export function getStatusLabel(status: ItemStatus | null): string {
  if (status === 'confirmed') return 'Confirmed';
  if (status === 'unclear') return 'Unclear';
  if (status === 'missing') return 'Missing';
  return 'New';
}

export function formatSourceTime(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function getFirstLine(text: string): string {
  const first = text.split('\n').find((line) => line.trim().length > 0) ?? text;
  return first.trim();
}
