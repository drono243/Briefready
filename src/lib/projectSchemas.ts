import { z } from 'zod';
import { MAX_REQUEST_CHARS } from '../types/review.ts';
import {
  PROJECT_CLIENT_MAX_LENGTH,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_EXPORT_SCHEMA_VERSION,
  PROJECT_NAME_MAX_LENGTH,
} from '../types/project.ts';
import {
  MAX_MODEL_QUESTIONS,
  RailTabSchema,
  StoredAskQuestionStateSchema,
  StoredChecklistItemSchema,
  StoredLastScopeCheckSchema,
  StoredPendingFollowupSchema,
  StoredReviewResultSchema,
} from './schemas.ts';

export const ProjectStatusSchema = z.enum([
  'in_progress',
  'reviewed',
  'completed',
  'archived',
]);

export const StoredProjectRecordSchema = z
  .object({
    id: z.string().min(1).max(120),
    name: z.string().min(1).max(PROJECT_NAME_MAX_LENGTH),
    clientName: z.string().max(PROJECT_CLIENT_MAX_LENGTH).optional(),
    description: z.string().max(PROJECT_DESCRIPTION_MAX_LENGTH).optional(),
    status: ProjectStatusSchema,
    statusBeforeArchive: z.enum(['in_progress', 'reviewed', 'completed']).optional(),
    createdAt: z.number().finite().positive(),
    updatedAt: z.number().finite().positive(),
    lastOpenedAt: z.number().finite().positive().nullable(),
    currentReviewId: z.string().max(120).nullable(),
    reviewCount: z.number().int().min(0).max(500),
    draftInputText: z.string().max(MAX_REQUEST_CHARS).optional(),
  })
  .strip();

export const StoredProjectReviewRecordSchema = z
  .object({
    id: z.string().min(1).max(120),
    projectId: z.string().min(1).max(120),
    reviewVersion: z.number().int().min(1).max(500),
    label: z.string().max(120).optional(),
    originalRequest: z.string().max(MAX_REQUEST_CHARS),
    createdAt: z.number().finite().positive(),
    updatedAt: z.number().finite().positive(),
    review: StoredReviewResultSchema,
    briefTitle: z.string().max(200),
    briefOverrides: z.record(z.string().max(60), z.string().max(4000)),
    checklist: z.array(StoredChecklistItemSchema).max(200),
    askQuestions: z.array(StoredAskQuestionStateSchema).max(MAX_MODEL_QUESTIONS + 30),
    railTab: RailTabSchema,
    pendingFollowup: StoredPendingFollowupSchema.nullable(),
    lastScopeCheck: StoredLastScopeCheckSchema.nullable(),
  })
  .strip();

export const ProjectExportBundleSchema = z
  .object({
    schemaVersion: z.literal(PROJECT_EXPORT_SCHEMA_VERSION),
    app: z.literal('BriefReady'),
    exportedAt: z.number().finite().positive(),
    project: StoredProjectRecordSchema,
    reviews: z.array(StoredProjectReviewRecordSchema).max(200),
  })
  .strip();
