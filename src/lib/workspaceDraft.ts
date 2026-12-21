import type { LastScopeCheckState, PendingFollowupState, ReviewResult } from '../types/review.ts';
import type { BriefOverrides, ChecklistItem } from './briefBuilder.ts';
import type { AskQuestionState } from './askBuilder.ts';
import { getItemSourceId, getReviewSources } from './followup.ts';
import { emptyReviewScope } from './scopeBuilder.ts';
import { MAX_DRAFT_AGE_MS, MAX_DRAFT_BYTES } from './limits.ts';

export type PersistedRailTab = 'notes' | 'brief' | 'ask' | 'scope';

export interface WorkspaceDraft {
  version: 2 | 3 | 4;
  savedAt?: number;
  review: ReviewResult;
  briefTitle: string;
  briefOverrides: BriefOverrides;
  checklist: ChecklistItem[];
  askQuestions?: AskQuestionState[];
  railTab: PersistedRailTab;
  pendingFollowup?: PendingFollowupState | null;
  lastScopeCheck?: LastScopeCheckState | null;
}

const WORKSPACE_DRAFT_KEY = 'briefready_workspace_draft_v1';

function getUtf8ByteLength(value: string): number {
  try {
    return new TextEncoder().encode(value).byteLength;
  } catch {
    return value.length * 2;
  }
}

export function hasSavedWorkspaceDraft(): boolean {
  try {
    const raw = localStorage.getItem(WORKSPACE_DRAFT_KEY);
    if (!raw) return false;
    if (getUtf8ByteLength(raw) > MAX_DRAFT_BYTES) {
      clearWorkspaceDraft();
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function migrateReviewForSources(review: ReviewResult, fallbackTime?: number): ReviewResult {
  const sources = getReviewSources(review, fallbackTime);
  const items = review.items.map((item) => ({
    ...item,
    sourceId: getItemSourceId(item),
    history: Array.isArray(item.history) ? item.history : [],
  }));
  const scope =
    review.scope && Array.isArray(review.scope.versions) && Array.isArray(review.scope.pending)
      ? {
          versions: review.scope.versions,
          pending: review.scope.pending,
        }
      : emptyReviewScope();
  return {
    ...review,
    sources,
    items,
    conflicts: Array.isArray(review.conflicts) ? review.conflicts : [],
    scope,
  };
}

export function saveWorkspaceDraft(draft: WorkspaceDraft): boolean {
  try {
    const normalizedReview = migrateReviewForSources(draft.review);
    const payload = {
      version: 4 as const,
      savedAt: Date.now(),
      review: normalizedReview,
      briefTitle: draft.briefTitle,
      briefOverrides: draft.briefOverrides,
      checklist: draft.checklist,
      askQuestions: draft.askQuestions,
      railTab: draft.railTab,
      pendingFollowup: draft.pendingFollowup ?? null,
      lastScopeCheck: draft.lastScopeCheck ?? null,
    };
    const serialized = JSON.stringify(payload);
    if (getUtf8ByteLength(serialized) > MAX_DRAFT_BYTES) {
      return false;
    }
    localStorage.setItem(WORKSPACE_DRAFT_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

export async function loadWorkspaceDraftAsync(): Promise<WorkspaceDraft | null> {
  try {
    const raw = localStorage.getItem(WORKSPACE_DRAFT_KEY);
    if (!raw) return null;
    if (getUtf8ByteLength(raw) > MAX_DRAFT_BYTES) {
      clearWorkspaceDraft();
      return null;
    }

    const parsedJson: unknown = JSON.parse(raw);
    const { WorkspaceDraftSchema } = await import('./schemas.ts');
    const result = WorkspaceDraftSchema.safeParse(parsedJson);
    if (!result.success) {
      clearWorkspaceDraft();
      return null;
    }

    const data = result.data;
    const now = Date.now();
    // Discard expired drafts or drafts with implausible future timestamps.
    if (now - data.savedAt > MAX_DRAFT_AGE_MS || data.savedAt > now + 60_000) {
      clearWorkspaceDraft();
      return null;
    }

    const migratedReview = migrateReviewForSources(
      {
        requestText: data.review.requestText,
        items: data.review.items,
        questions: data.review.questions,
        partial: data.review.partial,
        partialReason: data.review.partialReason,
        sources: data.review.sources,
        conflicts: data.review.conflicts ?? [],
        scope: data.review.scope ?? emptyReviewScope(),
      },
      data.savedAt
    );

    return {
      version: 4,
      savedAt: data.savedAt,
      review: migratedReview,
      briefTitle: data.briefTitle,
      briefOverrides: data.briefOverrides as BriefOverrides,
      checklist: data.checklist,
      askQuestions: data.askQuestions,
      railTab: data.railTab,
      pendingFollowup: data.pendingFollowup ?? null,
      lastScopeCheck: data.lastScopeCheck ?? null,
    };
  } catch {
    clearWorkspaceDraft();
    return null;
  }
}

export function clearWorkspaceDraft(): void {
  try {
    localStorage.removeItem(WORKSPACE_DRAFT_KEY);
  } catch {
    // Ignore storage errors.
  }
}
