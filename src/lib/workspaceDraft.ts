import type { ReviewResult } from '../types/review.ts';
import type { BriefOverrides, ChecklistItem } from './briefBuilder.ts';
import type { AskQuestionState } from './askBuilder.ts';
import {
  MAX_DRAFT_AGE_MS,
  MAX_DRAFT_BYTES,
  WorkspaceDraftSchema,
} from './schemas.ts';

export type PersistedRailTab = 'notes' | 'brief' | 'ask';

export interface WorkspaceDraft {
  version: 1;
  savedAt?: number;
  review: ReviewResult;
  briefTitle: string;
  briefOverrides: BriefOverrides;
  checklist: ChecklistItem[];
  askQuestions?: AskQuestionState[];
  railTab: PersistedRailTab;
}

const WORKSPACE_DRAFT_KEY = 'briefready_workspace_draft_v1';

function getUtf8ByteLength(value: string): number {
  try {
    return new TextEncoder().encode(value).byteLength;
  } catch {
    return value.length * 2;
  }
}

export function saveWorkspaceDraft(draft: WorkspaceDraft): boolean {
  try {
    const payload = {
      version: 1 as const,
      savedAt: Date.now(),
      review: draft.review,
      briefTitle: draft.briefTitle,
      briefOverrides: draft.briefOverrides,
      checklist: draft.checklist,
      askQuestions: draft.askQuestions,
      railTab: draft.railTab,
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

export function loadWorkspaceDraft(): WorkspaceDraft | null {
  try {
    const raw = localStorage.getItem(WORKSPACE_DRAFT_KEY);
    if (!raw) return null;
    if (getUtf8ByteLength(raw) > MAX_DRAFT_BYTES) {
      clearWorkspaceDraft();
      return null;
    }

    const parsedJson: unknown = JSON.parse(raw);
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

    return {
      version: 1,
      savedAt: data.savedAt,
      review: {
        requestText: data.review.requestText,
        items: data.review.items,
        questions: data.review.questions,
        partial: data.review.partial,
        partialReason: data.review.partialReason,
      },
      briefTitle: data.briefTitle,
      briefOverrides: data.briefOverrides as BriefOverrides,
      checklist: data.checklist,
      askQuestions: data.askQuestions,
      railTab: data.railTab,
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

