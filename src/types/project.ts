import type {
  LastScopeCheckState,
  PendingFollowupState,
  ReviewResult,
} from './review.ts';
import type { BriefOverrides, ChecklistItem } from '../lib/briefBuilder.ts';
import type { AskQuestionState } from '../lib/askBuilder.ts';
import type { PersistedRailTab } from '../lib/workspaceDraft.ts';

export type ProjectStatus = 'in_progress' | 'reviewed' | 'completed' | 'archived';

export const PROJECT_NAME_MAX_LENGTH = 120;
export const PROJECT_CLIENT_MAX_LENGTH = 100;
export const PROJECT_DESCRIPTION_MAX_LENGTH = 400;
export const PROJECT_EXPORT_SCHEMA_VERSION = 1 as const;
export const PROJECT_EXPORT_MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  in_progress: 'In progress',
  reviewed: 'Reviewed',
  completed: 'Completed',
  archived: 'Archived',
};

/**
 * Lightweight project metadata stored in the `projects` IndexedDB store.
 * Kept separate from full review payloads so the dashboard never loads
 * every project's workspace history at once.
 */
export interface ProjectRecord {
  id: string;
  name: string;
  clientName?: string;
  description?: string;
  status: ProjectStatus;
  /** Remembered status before archiving so restoring returns accurately. */
  statusBeforeArchive?: Exclude<ProjectStatus, 'archived'>;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
  currentReviewId: string | null;
  reviewCount: number;
  /** Project-scoped unsubmitted request text draft (never leaks across projects). */
  draftInputText?: string;
}

/**
 * Full versioned review record stored in the `reviews` IndexedDB store.
 * Every review belongs to exactly one project and is never overwritten when
 * a new review version is created.
 */
export interface ProjectReviewRecord {
  id: string;
  projectId: string;
  reviewVersion: number;
  label?: string;
  originalRequest: string;
  createdAt: number;
  updatedAt: number;
  review: ReviewResult;
  briefTitle: string;
  briefOverrides: BriefOverrides;
  checklist: ChecklistItem[];
  askQuestions: AskQuestionState[];
  railTab: PersistedRailTab;
  pendingFollowup: PendingFollowupState | null;
  lastScopeCheck: LastScopeCheckState | null;
}

/**
 * Lightweight summary for displaying review history selectors without
 * keeping every historical review body in React state.
 */
export interface ProjectReviewSummary {
  id: string;
  projectId: string;
  reviewVersion: number;
  label?: string;
  createdAt: number;
  updatedAt: number;
  requestPreview: string;
  replyCount: number;
  scopeVersionCount: number;
  isPartial: boolean;
}

/**
 * Documented, versioned JSON format for exporting and importing a single
 * project together with all of its reviews.
 */
export interface ProjectExportBundle {
  schemaVersion: typeof PROJECT_EXPORT_SCHEMA_VERSION;
  app: 'BriefReady';
  exportedAt: number;
  project: ProjectRecord;
  reviews: ProjectReviewRecord[];
}

export interface CreateProjectInput {
  name: string;
  clientName?: string;
  description?: string;
}

export interface UpdateProjectInput {
  name?: string;
  clientName?: string;
  description?: string;
  status?: ProjectStatus;
  draftInputText?: string;
}

export interface ProjectDashboardMetrics {
  total: number;
  inProgress: number;
  reviewed: number;
  archived: number;
}
