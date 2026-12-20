import type { ReviewResult } from '../types/review.ts';
import type { BriefOverrides, ChecklistItem } from './briefBuilder.ts';
import type { AskQuestionState } from './askBuilder.ts';

export type PersistedRailTab = 'notes' | 'brief' | 'ask';

export interface WorkspaceDraft {
  version: 1;
  review: ReviewResult;
  briefTitle: string;
  briefOverrides: BriefOverrides;
  checklist: ChecklistItem[];
  askQuestions?: AskQuestionState[];
  railTab: PersistedRailTab;
}

const WORKSPACE_DRAFT_KEY = 'briefready_workspace_draft_v1';

export function saveWorkspaceDraft(draft: WorkspaceDraft): boolean {
  try {
    localStorage.setItem(WORKSPACE_DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function loadWorkspaceDraft(): WorkspaceDraft | null {
  try {
    const raw = localStorage.getItem(WORKSPACE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceDraft> | null;
    if (
      !parsed ||
      parsed.version !== 1 ||
      !parsed.review ||
      typeof parsed.review.requestText !== 'string' ||
      !Array.isArray(parsed.review.items)
    ) {
      return null;
    }

    const railTab: PersistedRailTab =
      parsed.railTab === 'brief'
        ? 'brief'
        : parsed.railTab === 'ask'
          ? 'ask'
          : 'notes';

    return {
      version: 1,
      review: {
        requestText: parsed.review.requestText,
        items: parsed.review.items,
        questions: Array.isArray(parsed.review.questions) ? parsed.review.questions : [],
        partial: Boolean(parsed.review.partial),
        partialReason: parsed.review.partialReason,
      },
      briefTitle: typeof parsed.briefTitle === 'string' ? parsed.briefTitle : 'Project brief',
      briefOverrides:
        parsed.briefOverrides && typeof parsed.briefOverrides === 'object'
          ? parsed.briefOverrides
          : {},
      checklist: Array.isArray(parsed.checklist) ? parsed.checklist : [],
      askQuestions: Array.isArray(parsed.askQuestions) ? parsed.askQuestions : undefined,
      railTab,
    };
  } catch {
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
