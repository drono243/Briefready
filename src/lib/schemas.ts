import { z } from 'zod';
import { DECISION_TOPICS, MAX_REQUEST_CHARS } from '../types/review.ts';

export const MAX_MODEL_ITEMS = 40;
export const MAX_MODEL_QUESTIONS = 12;
export const MAX_LABEL_LENGTH = 120;
export const MAX_REASON_LENGTH = 240;
export const MAX_QUESTION_LENGTH = 200;
export const MAX_DRAFT_BYTES = 200 * 1024; // 200 KB
export const MAX_DRAFT_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const ALLOWED_ITEM_STATUSES = ['confirmed', 'unclear', 'missing'] as const;

export const ALLOWED_MODEL_CATEGORIES = [
  'Scope',
  'Structure',
  'Responsibilities',
  'Schedule',
  'Budget',
  'Technical',
  'Process',
  'Clarification',
  'General',
] as const;

export const ALLOWED_TOPIC_STATES = ['stated', 'unclear', 'absent'] as const;

export const ALLOWED_ITEM_ORIGINS = ['model', 'rule', 'user'] as const;

export const ALLOWED_RAIL_TABS = ['notes', 'brief', 'ask'] as const;

/**
 * Removes NUL and ASCII control characters except newline (\n) and tab (\t),
 * converts CRLF/CR to LF, and normalizes Unicode to NFC.
 */
export function sanitizePlainText(input: string): string {
  return input
    .normalize('NFC')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

/**
 * Removes all control characters including newlines for single-line fields.
 */
export function sanitizeSingleLine(input: string, maxLength: number): string {
  return input
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Strict server request schema: exact { text: string } with no extra fields.
 */
export const ReviewRequestBodySchema = z
  .object({
    text: z.string(),
  })
  .strict();

const DecisionTopicTuple = DECISION_TOPICS as unknown as readonly [
  (typeof DECISION_TOPICS)[number],
  ...(typeof DECISION_TOPICS)[number][],
];

export const DecisionTopicSchema = z.enum(DecisionTopicTuple);
export const ItemStatusSchema = z.enum(ALLOWED_ITEM_STATUSES);
export const ModelCategorySchema = z.enum(ALLOWED_MODEL_CATEGORIES);
export const TopicStateSchema = z.enum(ALLOWED_TOPIC_STATES);
export const ItemOriginSchema = z.enum(ALLOWED_ITEM_ORIGINS);
export const RailTabSchema = z.enum(ALLOWED_RAIL_TABS);

/**
 * Strict schema for an individual model-returned review item.
 * Drops unknown fields and never accepts offsets from the model.
 */
export const ModelReviewItemSchema = z
  .object({
    status: ItemStatusSchema,
    category: ModelCategorySchema,
    label: z.string().min(1).max(MAX_LABEL_LENGTH),
    quote: z.string().max(400).nullable().optional(),
    reason: z.string().max(MAX_REASON_LENGTH),
    topic: DecisionTopicSchema,
  })
  .strip();

export const ModelTopicEntrySchema = z
  .object({
    topic: DecisionTopicSchema,
    state: TopicStateSchema,
    quote: z.string().max(400).nullable().optional(),
    reason: z.string().max(MAX_REASON_LENGTH),
  })
  .strip();

export const ModelQuestionSchema = z
  .object({
    text: z.string().min(1).max(MAX_QUESTION_LENGTH),
    priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    topic: DecisionTopicSchema,
    relatedLabels: z.array(z.string().max(MAX_LABEL_LENGTH)).max(12).optional(),
  })
  .strip();

export type ValidatedModelItem = z.infer<typeof ModelReviewItemSchema>;
export type ValidatedModelTopic = z.infer<typeof ModelTopicEntrySchema>;
export type ValidatedModelQuestion = z.infer<typeof ModelQuestionSchema>;

export interface SanitizedModelPayload {
  items: ValidatedModelItem[];
  topics: ValidatedModelTopic[];
  questions: ValidatedModelQuestion[];
}

/**
 * Validates raw model JSON output item-by-item:
 * - Strips control characters and enforces max lengths.
 * - Drops unknown fields and drops any item that fails strict enum/shape validation.
 * - Caps items at 40 and questions at 12.
 * - Ignores any start/end offsets supplied by the model.
 */
export function validateModelReviewPayload(raw: unknown): SanitizedModelPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Model response was not a JSON object');
  }
  const obj = raw as Record<string, unknown>;

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: ValidatedModelItem[] = [];
  for (const entry of rawItems) {
    if (items.length >= MAX_MODEL_ITEMS) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const candidate = {
      status: rec.status,
      category: rec.category,
      label: typeof rec.label === 'string' ? sanitizeSingleLine(rec.label, MAX_LABEL_LENGTH) : rec.label,
      quote:
        typeof rec.quote === 'string'
          ? sanitizePlainText(rec.quote).trim().slice(0, 400) || null
          : rec.quote === null || rec.quote === undefined
            ? null
            : '__invalid__',
      reason: typeof rec.reason === 'string' ? sanitizeSingleLine(rec.reason, MAX_REASON_LENGTH) : rec.reason,
      topic: rec.topic,
    };
    const parsed = ModelReviewItemSchema.safeParse(candidate);
    if (parsed.success) {
      items.push(parsed.data);
    }
  }

  const rawTopics = Array.isArray(obj.topics) ? obj.topics : [];
  const topics: ValidatedModelTopic[] = [];
  for (const entry of rawTopics) {
    if (topics.length >= DECISION_TOPICS.length * 2) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const candidate = {
      topic: rec.topic,
      state: rec.state,
      quote:
        typeof rec.quote === 'string'
          ? sanitizePlainText(rec.quote).trim().slice(0, 400) || null
          : rec.quote === null || rec.quote === undefined
            ? null
            : '__invalid__',
      reason: typeof rec.reason === 'string' ? sanitizeSingleLine(rec.reason, MAX_REASON_LENGTH) : rec.reason,
    };
    const parsed = ModelTopicEntrySchema.safeParse(candidate);
    if (parsed.success) {
      topics.push(parsed.data);
    }
  }

  const rawQuestions = Array.isArray(obj.questions) ? obj.questions : [];
  const questions: ValidatedModelQuestion[] = [];
  for (const entry of rawQuestions) {
    if (questions.length >= MAX_MODEL_QUESTIONS) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const candidate = {
      text: typeof rec.text === 'string' ? sanitizeSingleLine(rec.text, MAX_QUESTION_LENGTH) : rec.text,
      priority: rec.priority,
      topic: rec.topic,
      relatedLabels: Array.isArray(rec.relatedLabels)
        ? rec.relatedLabels
            .filter((x): x is string => typeof x === 'string')
            .slice(0, 12)
            .map((x) => sanitizeSingleLine(x, MAX_LABEL_LENGTH))
        : undefined,
    };
    const parsed = ModelQuestionSchema.safeParse(candidate);
    if (parsed.success) {
      questions.push(parsed.data);
    }
  }

  return { items, topics, questions };
}

// Stored workspace draft schema (used in localStorage validation on load & save).
const StoredReviewItemSchema = z
  .object({
    id: z.string().min(1).max(120),
    status: ItemStatusSchema,
    category: z.string().min(1).max(60),
    label: z.string().max(MAX_LABEL_LENGTH),
    quote: z.string().max(600).nullable(),
    start: z.number().int().min(0).max(MAX_REQUEST_CHARS).nullable(),
    end: z.number().int().min(0).max(MAX_REQUEST_CHARS).nullable(),
    reason: z.string().max(400),
    topic: DecisionTopicSchema,
    origin: ItemOriginSchema,
    edited: z.boolean().optional(),
  })
  .strip();

const StoredReviewQuestionSchema = z
  .object({
    id: z.string().min(1).max(120),
    text: z.string().max(MAX_QUESTION_LENGTH + 100),
    priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    topic: DecisionTopicSchema,
    itemIds: z.array(z.string().max(120)).max(MAX_MODEL_ITEMS),
  })
  .strip();

const StoredReviewResultSchema = z
  .object({
    requestText: z.string().max(MAX_REQUEST_CHARS),
    items: z.array(StoredReviewItemSchema).max(MAX_MODEL_ITEMS + 40),
    questions: z.array(StoredReviewQuestionSchema).max(MAX_MODEL_QUESTIONS + 12),
    partial: z.boolean(),
    partialReason: z.string().max(300).optional(),
  })
  .strip();

const StoredChecklistItemSchema = z
  .object({
    id: z.string().min(1).max(120),
    text: z.string().max(400),
    checked: z.boolean(),
    sourceItemId: z.string().max(120).optional(),
    topic: DecisionTopicSchema.optional(),
    origin: z.enum(['confirmed', 'user']),
    edited: z.boolean().optional(),
  })
  .strip();

const StoredAskQuestionStateSchema = z
  .object({
    id: z.string().min(1).max(120),
    text: z.string().max(400),
    priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    topic: DecisionTopicSchema,
    itemIds: z.array(z.string().max(120)).max(MAX_MODEL_ITEMS),
    selected: z.boolean(),
    edited: z.boolean().optional(),
  })
  .strip();

export const WorkspaceDraftSchema = z
  .object({
    version: z.literal(1),
    savedAt: z.number().finite().positive(),
    review: StoredReviewResultSchema,
    briefTitle: z.string().max(200),
    briefOverrides: z.record(z.string().max(60), z.string().max(4000)),
    checklist: z.array(StoredChecklistItemSchema).max(200),
    askQuestions: z.array(StoredAskQuestionStateSchema).max(MAX_MODEL_QUESTIONS + 20).optional(),
    railTab: RailTabSchema,
  })
  .strip();
