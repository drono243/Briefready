import { z } from 'zod';
import {
  DECISION_TOPICS,
  MAX_REQUEST_CHARS,
  MAX_SCOPE_CHECK_CHARS,
  MAX_SCOPE_LOCKED_ITEMS,
  MAX_SCOPE_VERSIONS,
} from '../types/review.ts';
import {
  MAX_DRAFT_AGE_MS,
  MAX_DRAFT_BYTES,
  sanitizePlainText,
  sanitizeSingleLine,
} from './limits.ts';

export { MAX_DRAFT_AGE_MS, MAX_DRAFT_BYTES, sanitizePlainText, sanitizeSingleLine };

export const MAX_MODEL_ITEMS = 40;
export const MAX_MODEL_QUESTIONS = 12;
export const MAX_MODEL_CONFLICTS = 8;
export const MAX_SCOPE_CHECK_ITEMS = 30;
export const MAX_SCOPE_ASK_LENGTH = 120;
export const MAX_SCOPE_REASON_LENGTH = 200;
export const MAX_LABEL_LENGTH = 120;
export const MAX_REASON_LENGTH = 240;
export const MAX_CONFLICT_REASON_LENGTH = 200;
export const MAX_QUESTION_LENGTH = 200;

export const ALLOWED_ITEM_STATUSES = ['confirmed', 'unclear', 'missing'] as const;
export const ALLOWED_FOLLOWUP_TO_STATUSES = ['confirmed', 'unclear'] as const;
export const ALLOWED_CONFLICT_KINDS = ['scope', 'value', 'exclusion'] as const;
export const ALLOWED_CONFLICT_STATUSES = ['open', 'resolved', 'dismissed'] as const;
export const ALLOWED_UNCERTAINTY_CLASSIFICATIONS = [
  'actual_conflict',
  'missing_decision',
  'scope_uncertainty',
  'dependency',
  'approval_dependency',
  'compatible',
] as const;
export const ALLOWED_SCOPE_VERDICTS = ['inside', 'new', 'changes', 'unclear'] as const;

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

export const ALLOWED_RAIL_TABS = ['notes', 'brief', 'ask', 'scope'] as const;
export const ALLOWED_EVIDENCE_TYPES = ['direct_quote', 'paraphrase', 'assumption'] as const;
export const ALLOWED_EVIDENCE_CONFIDENCES = ['high', 'medium', 'low'] as const;
export const ALLOWED_EVIDENCE_LABELS = [
  'direct_quote',
  'paraphrase',
  'assumption',
  'uncertain',
  'unsupported',
  'unverified',
] as const;
export const ALLOWED_USER_VERIFICATION_STATES = ['confirmed', 'rejected'] as const;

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
export const FollowupToStatusSchema = z.enum(ALLOWED_FOLLOWUP_TO_STATUSES);
export const ConflictKindSchema = z.enum(ALLOWED_CONFLICT_KINDS);
export const ConflictStatusSchema = z.enum(ALLOWED_CONFLICT_STATUSES);
export const UncertaintyClassificationSchema = z.enum(ALLOWED_UNCERTAINTY_CLASSIFICATIONS);
export const ModelCategorySchema = z.enum(ALLOWED_MODEL_CATEGORIES);
export const TopicStateSchema = z.enum(ALLOWED_TOPIC_STATES);
export const ItemOriginSchema = z.enum(ALLOWED_ITEM_ORIGINS);
export const RailTabSchema = z.enum(ALLOWED_RAIL_TABS);
export const EvidenceTypeSchema = z.enum(ALLOWED_EVIDENCE_TYPES);
export const EvidenceConfidenceSchema = z.enum(ALLOWED_EVIDENCE_CONFIDENCES);
export const EvidenceLabelSchema = z.enum(ALLOWED_EVIDENCE_LABELS);
export const UserVerificationStateSchema = z.enum(ALLOWED_USER_VERIFICATION_STATES);

export const ModelEvidenceSpanSchema = z
  .object({
    sourceId: z.string().min(1).max(60),
    exactText: z.string().min(1).max(400),
  })
  .strip();

export const StoredEvidenceSpanSchema = z
  .object({
    sourceId: z.string().min(1).max(60),
    exactText: z.string().max(600),
    start: z.number().int().min(0).max(MAX_REQUEST_CHARS).optional(),
    end: z.number().int().min(0).max(MAX_REQUEST_CHARS).optional(),
    found: z.boolean().optional(),
  })
  .strip();

export const CompactFollowupItemSchema = z
  .object({
    id: z.string().min(1).max(120),
    topic: DecisionTopicSchema,
    status: ItemStatusSchema,
    label: z.string().max(MAX_LABEL_LENGTH),
    quote: z.string().max(600).nullable(),
    sourceId: z.string().min(1).max(40),
  })
  .strict();

/**
 * Strict server request schema for POST /api/followup.
 */
export const FollowupRequestBodySchema = z
  .object({
    originalText: z.string(),
    newText: z.string(),
    items: z.array(CompactFollowupItemSchema).max(60),
    replies: z.array(z.string()).max(6),
  })
  .strict();

export const ScopeCheckVerdictSchema = z.enum(ALLOWED_SCOPE_VERDICTS);

export const ScopeCheckLockedItemInputSchema = z
  .object({
    id: z.string().min(1).max(120),
    label: z.string().min(1).max(MAX_LABEL_LENGTH),
    topic: DecisionTopicSchema,
    quote: z.string().max(600).nullable(),
  })
  .strict();

/**
 * Strict server request schema for POST /api/scope-check.
 */
export const ScopeCheckRequestBodySchema = z
  .object({
    newText: z.string(),
    lockedItems: z.array(ScopeCheckLockedItemInputSchema).max(MAX_SCOPE_LOCKED_ITEMS),
  })
  .strict();

export const ALLOWED_FEEDBACK_CATEGORIES = ['bug', 'feature', 'reasoning', 'other'] as const;

export const FeedbackRequestBodySchema = z
  .object({
    category: z.enum(ALLOWED_FEEDBACK_CATEGORIES),
    message: z.string().min(10).max(1000),
    role: z.string().max(60).optional(),
    rating: z.number().int().min(1).max(5).optional(),
    route: z.string().max(64).optional(),
  })
  .strict();

/**
 * Strict schema for an individual model-returned review item.
 * Drops unknown fields and never accepts offsets from the model.
 */
export const ModelReviewItemSchema = z
  .object({
    id: z.string().max(120).optional(),
    status: ItemStatusSchema,
    category: ModelCategorySchema,
    label: z.string().min(1).max(MAX_LABEL_LENGTH),
    statement: z.string().max(400).optional(),
    quote: z.string().max(400).nullable().optional(),
    reason: z.string().max(MAX_REASON_LENGTH),
    topic: DecisionTopicSchema,
    classification: UncertaintyClassificationSchema.optional(),
    evidenceType: EvidenceTypeSchema.optional(),
    evidence: z.array(ModelEvidenceSpanSchema).max(6).optional(),
    confidence: EvidenceConfidenceSchema.optional(),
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
    classification: UncertaintyClassificationSchema.optional(),
    evidenceQuotes: z.array(z.string().min(1).max(400)).max(4).optional(),
    reason: z.string().max(MAX_REASON_LENGTH).optional(),
  })
  .strip();

export const ModelConflictSchema = z
  .object({
    kind: ConflictKindSchema,
    topic: DecisionTopicSchema,
    quoteA: z.string().min(1).max(400),
    quoteB: z.string().min(1).max(400),
    reason: z.string().min(1).max(MAX_CONFLICT_REASON_LENGTH),
  })
  .strip();

export const ModelFollowupUpdateSchema = z
  .object({
    itemId: z.string().min(1).max(120),
    toStatus: FollowupToStatusSchema,
    quote: z.string().min(1).max(400),
    reason: z.string().max(MAX_REASON_LENGTH),
  })
  .strip();

export const ModelFollowupNewItemSchema = z
  .object({
    status: FollowupToStatusSchema,
    category: ModelCategorySchema,
    label: z.string().min(1).max(MAX_LABEL_LENGTH),
    topic: DecisionTopicSchema,
    quote: z.string().min(1).max(400),
    reason: z.string().max(MAX_REASON_LENGTH),
  })
  .strip();

export const ModelScopeCheckItemSchema = z
  .object({
    ask: z.string().min(1).max(MAX_SCOPE_ASK_LENGTH),
    quote: z.string().min(1).max(400),
    verdict: ScopeCheckVerdictSchema,
    relatedItemId: z.string().max(120).nullable().optional(),
    reason: z.string().max(MAX_SCOPE_REASON_LENGTH),
  })
  .strip();

export type ValidatedModelItem = z.infer<typeof ModelReviewItemSchema>;
export type ValidatedModelTopic = z.infer<typeof ModelTopicEntrySchema>;
export type ValidatedModelQuestion = z.infer<typeof ModelQuestionSchema>;
export type ValidatedModelConflict = z.infer<typeof ModelConflictSchema>;
export type ValidatedFollowupUpdate = z.infer<typeof ModelFollowupUpdateSchema>;
export type ValidatedFollowupNewItem = z.infer<typeof ModelFollowupNewItemSchema>;
export type ValidatedScopeCheckItem = z.infer<typeof ModelScopeCheckItemSchema>;

export interface SanitizedModelPayload {
  items: ValidatedModelItem[];
  topics: ValidatedModelTopic[];
  questions: ValidatedModelQuestion[];
  conflicts: ValidatedModelConflict[];
}

export interface SanitizedFollowupPayload {
  updates: ValidatedFollowupUpdate[];
  newItems: ValidatedFollowupNewItem[];
}

export interface SanitizedScopeCheckPayload {
  items: ValidatedScopeCheckItem[];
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
    const rawEvidence = Array.isArray(rec.evidence)
      ? rec.evidence
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && !Array.isArray(x)))
          .slice(0, 6)
          .map((x) => ({
            sourceId: typeof x.sourceId === 'string' ? sanitizeSingleLine(x.sourceId, 60) : '',
            exactText: typeof x.exactText === 'string' ? sanitizePlainText(x.exactText).trim().slice(0, 400) : '',
          }))
          .filter((x) => x.sourceId.length > 0 && x.exactText.length > 0)
      : undefined;
    const candidate = {
      id: typeof rec.id === 'string' ? sanitizeSingleLine(rec.id, 120) || undefined : undefined,
      status: rec.status,
      category: rec.category,
      label: typeof rec.label === 'string' ? sanitizeSingleLine(rec.label, MAX_LABEL_LENGTH) : rec.label,
      statement:
        typeof rec.statement === 'string'
          ? sanitizeSingleLine(rec.statement, 400) || undefined
          : undefined,
      quote:
        typeof rec.quote === 'string'
          ? sanitizePlainText(rec.quote).trim().slice(0, 400) || null
          : rec.quote === null || rec.quote === undefined
            ? null
            : '__invalid__',
      reason: typeof rec.reason === 'string' ? sanitizeSingleLine(rec.reason, MAX_REASON_LENGTH) : rec.reason,
      topic: rec.topic,
      classification:
        typeof rec.classification === 'string' &&
        (ALLOWED_UNCERTAINTY_CLASSIFICATIONS as readonly string[]).includes(rec.classification)
          ? rec.classification
          : undefined,
      evidenceType:
        typeof rec.evidenceType === 'string' &&
        (ALLOWED_EVIDENCE_TYPES as readonly string[]).includes(rec.evidenceType)
          ? rec.evidenceType
          : undefined,
      evidence: rawEvidence,
      confidence:
        typeof rec.confidence === 'string' &&
        (ALLOWED_EVIDENCE_CONFIDENCES as readonly string[]).includes(rec.confidence)
          ? rec.confidence
          : undefined,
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
      classification:
        typeof rec.classification === 'string' &&
        (ALLOWED_UNCERTAINTY_CLASSIFICATIONS as readonly string[]).includes(rec.classification)
          ? rec.classification
          : undefined,
      evidenceQuotes: Array.isArray(rec.evidenceQuotes)
        ? rec.evidenceQuotes
            .filter((x): x is string => typeof x === 'string')
            .map((x) => sanitizePlainText(x).trim().slice(0, 400))
            .filter(Boolean)
            .slice(0, 4)
        : undefined,
      reason:
        typeof rec.reason === 'string'
          ? sanitizeSingleLine(rec.reason, MAX_REASON_LENGTH) || undefined
          : undefined,
    };
    const parsed = ModelQuestionSchema.safeParse(candidate);
    if (parsed.success) {
      questions.push(parsed.data);
    }
  }

  const rawConflicts = Array.isArray(obj.conflicts) ? obj.conflicts : [];
  const conflicts: ValidatedModelConflict[] = [];
  for (const entry of rawConflicts) {
    if (conflicts.length >= MAX_MODEL_CONFLICTS) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const candidate = {
      kind: rec.kind,
      topic: rec.topic,
      quoteA: typeof rec.quoteA === 'string' ? sanitizePlainText(rec.quoteA).trim().slice(0, 400) : rec.quoteA,
      quoteB: typeof rec.quoteB === 'string' ? sanitizePlainText(rec.quoteB).trim().slice(0, 400) : rec.quoteB,
      reason:
        typeof rec.reason === 'string'
          ? sanitizeSingleLine(rec.reason, MAX_CONFLICT_REASON_LENGTH)
          : rec.reason,
    };
    const parsed = ModelConflictSchema.safeParse(candidate);
    if (parsed.success) {
      conflicts.push(parsed.data);
    }
  }

  return { items, topics, questions, conflicts };
}

/**
 * Validates raw follow-up model output strictly and strips control characters.
 */
export function validateFollowupModelPayload(raw: unknown): SanitizedFollowupPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Model response was not a JSON object');
  }
  const obj = raw as Record<string, unknown>;

  const rawUpdates = Array.isArray(obj.updates) ? obj.updates : [];
  const updates: ValidatedFollowupUpdate[] = [];
  for (const entry of rawUpdates) {
    if (updates.length >= 30) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const candidate = {
      itemId: typeof rec.itemId === 'string' ? sanitizeSingleLine(rec.itemId, 120) : rec.itemId,
      toStatus: rec.toStatus,
      quote: typeof rec.quote === 'string' ? sanitizePlainText(rec.quote).trim().slice(0, 400) : rec.quote,
      reason: typeof rec.reason === 'string' ? sanitizeSingleLine(rec.reason, MAX_REASON_LENGTH) : rec.reason,
    };
    const parsed = ModelFollowupUpdateSchema.safeParse(candidate);
    if (parsed.success) {
      updates.push(parsed.data);
    }
  }

  const rawNewItems = Array.isArray(obj.newItems) ? obj.newItems : [];
  const newItems: ValidatedFollowupNewItem[] = [];
  for (const entry of rawNewItems) {
    if (newItems.length >= 20) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const candidate = {
      status: rec.status,
      category: rec.category,
      label: typeof rec.label === 'string' ? sanitizeSingleLine(rec.label, MAX_LABEL_LENGTH) : rec.label,
      topic: rec.topic,
      quote: typeof rec.quote === 'string' ? sanitizePlainText(rec.quote).trim().slice(0, 400) : rec.quote,
      reason: typeof rec.reason === 'string' ? sanitizeSingleLine(rec.reason, MAX_REASON_LENGTH) : rec.reason,
    };
    const parsed = ModelFollowupNewItemSchema.safeParse(candidate);
    if (parsed.success) {
      newItems.push(parsed.data);
    }
  }

  return { updates, newItems };
}

/**
 * Validates raw scope-check model output strictly and strips control characters.
 */
export function validateScopeCheckModelPayload(raw: unknown): SanitizedScopeCheckPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Model response was not a JSON object');
  }
  const obj = raw as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: ValidatedScopeCheckItem[] = [];

  for (const entry of rawItems) {
    if (items.length >= MAX_SCOPE_CHECK_ITEMS) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const candidate = {
      ask: typeof rec.ask === 'string' ? sanitizeSingleLine(rec.ask, MAX_SCOPE_ASK_LENGTH) : rec.ask,
      quote: typeof rec.quote === 'string' ? sanitizePlainText(rec.quote).trim().slice(0, 400) : rec.quote,
      verdict: rec.verdict,
      relatedItemId:
        typeof rec.relatedItemId === 'string'
          ? sanitizeSingleLine(rec.relatedItemId, 120) || null
          : rec.relatedItemId === null || rec.relatedItemId === undefined
            ? null
            : '__invalid__',
      reason: typeof rec.reason === 'string' ? sanitizeSingleLine(rec.reason, MAX_SCOPE_REASON_LENGTH) : '',
    };
    const parsed = ModelScopeCheckItemSchema.safeParse(candidate);
    if (parsed.success) {
      items.push(parsed.data);
    }
  }

  return { items };
}

// Stored workspace draft schema (supports v1-v4 migration with sources, conflicts, and scope lock).
const StoredReviewSourceSchema = z
  .object({
    id: z.string().min(1).max(40),
    kind: z.enum(['request', 'reply']),
    label: z.string().min(1).max(60),
    text: z.string().max(MAX_REQUEST_CHARS),
    addedAt: z.number().finite().positive(),
  })
  .strip();

const StoredItemHistoryEntrySchema = z
  .object({
    at: z.number().finite().positive(),
    from: ItemStatusSchema.nullable(),
    to: ItemStatusSchema,
    sourceId: z.string().min(1).max(40),
    quote: z.string().max(600).nullable(),
    by: z.enum(['model', 'user']),
  })
  .strip();

const StoredConflictSideSchema = z
  .object({
    sourceId: z.string().min(1).max(40),
    start: z.number().int().min(0).max(MAX_REQUEST_CHARS),
    end: z.number().int().min(0).max(MAX_REQUEST_CHARS),
    quote: z.string().max(600),
  })
  .strip();

const StoredReviewConflictSchema = z
  .object({
    id: z.string().min(1).max(120),
    kind: ConflictKindSchema,
    topic: DecisionTopicSchema,
    a: StoredConflictSideSchema,
    b: StoredConflictSideSchema,
    reason: z.string().max(MAX_CONFLICT_REASON_LENGTH + 40),
    questionId: z.string().min(1).max(120),
    status: ConflictStatusSchema,
    previousItemStatuses: z.record(z.string().max(120), ItemStatusSchema).optional(),
  })
  .strip();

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
    sourceId: z.string().min(1).max(40).optional(),
    history: z.array(StoredItemHistoryEntrySchema).max(50).optional(),
    conflictId: z.string().min(1).max(120).optional(),
    resolvedByUser: z.boolean().optional(),
    classification: UncertaintyClassificationSchema.optional(),
    statement: z.string().max(600).optional(),
    evidenceType: EvidenceTypeSchema.optional(),
    evidenceLabel: EvidenceLabelSchema.optional(),
    evidence: z.array(StoredEvidenceSpanSchema).max(12).optional(),
    confidence: EvidenceConfidenceSchema.optional(),
    evidenceReason: z.string().max(400).optional(),
    verificationState: UserVerificationStateSchema.optional(),
    verifiedByUser: z.boolean().optional(),
    editedByUser: z.boolean().optional(),
    hasConflict: z.boolean().optional(),
  })
  .strip();

const StoredReviewQuestionSchema = z
  .object({
    id: z.string().min(1).max(120),
    text: z.string().max(MAX_QUESTION_LENGTH + 160),
    priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    topic: DecisionTopicSchema,
    itemIds: z.array(z.string().max(120)).max(MAX_MODEL_ITEMS + 60),
    fromConflict: z.boolean().optional(),
    classification: UncertaintyClassificationSchema.optional(),
    evidenceQuotes: z.array(z.string().max(400)).max(4).optional(),
    reason: z.string().max(MAX_REASON_LENGTH + 60).optional(),
  })
  .strip();

const StoredScopeLockedItemSchema = z
  .object({
    id: z.string().min(1).max(120),
    label: z.string().min(1).max(MAX_LABEL_LENGTH + 40),
    topic: DecisionTopicSchema,
    quote: z.string().max(600).nullable(),
    sourceId: z.string().min(1).max(40),
  })
  .strip();

const StoredScopeVersionSchema = z
  .object({
    version: z.number().int().min(1).max(MAX_SCOPE_VERSIONS),
    lockedAt: z.number().finite().positive(),
    items: z.array(StoredScopeLockedItemSchema).max(MAX_SCOPE_LOCKED_ITEMS),
    notAgreed: z.array(DecisionTopicSchema).max(DECISION_TOPICS.length),
    message: z.string().max(20_000),
    clientConfirmedAt: z.number().finite().positive().nullable(),
  })
  .strip();

const StoredScopePendingItemSchema = z
  .object({
    label: z.string().min(1).max(MAX_SCOPE_ASK_LENGTH + 40),
    topic: DecisionTopicSchema,
    quote: z.string().max(600),
    sourceText: z.string().max(MAX_SCOPE_CHECK_CHARS),
  })
  .strip();

const StoredScopeSchema = z
  .object({
    versions: z.array(StoredScopeVersionSchema).max(MAX_SCOPE_VERSIONS),
    pending: z.array(StoredScopePendingItemSchema).max(60),
  })
  .strip();

const StoredScopeCheckItemSchema = z
  .object({
    id: z.string().min(1).max(120),
    ask: z.string().min(1).max(MAX_SCOPE_ASK_LENGTH + 40),
    quote: z.string().max(600),
    start: z.number().int().min(0).max(MAX_SCOPE_CHECK_CHARS),
    end: z.number().int().min(0).max(MAX_SCOPE_CHECK_CHARS),
    verdict: ScopeCheckVerdictSchema,
    relatedItemId: z.string().max(120).nullable(),
    lockedQuote: z.string().max(600).nullable().optional(),
    lockedLabel: z.string().max(MAX_LABEL_LENGTH + 40).nullable().optional(),
    topic: DecisionTopicSchema,
    reason: z.string().max(MAX_SCOPE_REASON_LENGTH + 40),
  })
  .strip();

export const StoredLastScopeCheckSchema = z
  .object({
    newText: z.string().max(MAX_SCOPE_CHECK_CHARS),
    version: z.number().int().min(1).max(MAX_SCOPE_VERSIONS),
    checkedAt: z.number().finite().positive(),
    items: z.array(StoredScopeCheckItemSchema).max(MAX_SCOPE_CHECK_ITEMS + 10),
    leftOutIds: z.array(z.string().max(120)).max(MAX_SCOPE_CHECK_ITEMS + 10),
    partial: z.boolean(),
    partialReason: z.string().max(300).optional(),
  })
  .strip();

export const StoredReviewResultSchema = z
  .object({
    requestText: z.string().max(MAX_REQUEST_CHARS),
    items: z.array(StoredReviewItemSchema).max(MAX_MODEL_ITEMS + 100),
    questions: z.array(StoredReviewQuestionSchema).max(MAX_MODEL_QUESTIONS + 20),
    partial: z.boolean(),
    partialReason: z.string().max(300).optional(),
    sources: z.array(StoredReviewSourceSchema).max(7).optional(),
    conflicts: z.array(StoredReviewConflictSchema).max(20).optional(),
    scope: StoredScopeSchema.optional(),
  })
  .strip();

const StoredFollowupProposalSchema = z.discriminatedUnion('kind', [
  z
    .object({
      id: z.string().min(1).max(120),
      kind: z.literal('update'),
      itemId: z.string().min(1).max(120),
      label: z.string().max(MAX_LABEL_LENGTH),
      topic: DecisionTopicSchema,
      fromStatus: ItemStatusSchema,
      toStatus: FollowupToStatusSchema,
      quote: z.string().max(600),
      start: z.number().int().min(0).max(MAX_REQUEST_CHARS),
      end: z.number().int().min(0).max(MAX_REQUEST_CHARS),
      oldQuote: z.string().max(600).nullable(),
      oldSourceId: z.string().min(1).max(40),
      reason: z.string().max(400),
      isContradiction: z.boolean(),
      sourceId: z.string().min(1).max(40),
    })
    .strip(),
  z
    .object({
      id: z.string().min(1).max(120),
      kind: z.literal('new'),
      status: FollowupToStatusSchema,
      category: z.string().min(1).max(60),
      label: z.string().max(MAX_LABEL_LENGTH),
      topic: DecisionTopicSchema,
      quote: z.string().max(600),
      start: z.number().int().min(0).max(MAX_REQUEST_CHARS),
      end: z.number().int().min(0).max(MAX_REQUEST_CHARS),
      reason: z.string().max(400),
      sourceId: z.string().min(1).max(40),
    })
    .strip(),
]);

export const StoredPendingFollowupSchema = z
  .object({
    sourceId: z.string().min(1).max(40),
    sourceLabel: z.string().min(1).max(60),
    proposals: z.array(StoredFollowupProposalSchema).max(60),
    conflicts: z.array(StoredReviewConflictSchema).max(20).optional(),
    droppedCount: z.number().int().min(0).max(100),
    partial: z.boolean(),
    partialReason: z.string().max(300).optional(),
  })
  .strip();

export const StoredChecklistItemSchema = z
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

export const StoredAskQuestionStateSchema = z
  .object({
    id: z.string().min(1).max(120),
    text: z.string().max(400),
    priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    topic: DecisionTopicSchema,
    itemIds: z.array(z.string().max(120)).max(MAX_MODEL_ITEMS + 60),
    selected: z.boolean(),
    edited: z.boolean().optional(),
    fromConflict: z.boolean().optional(),
    classification: UncertaintyClassificationSchema.optional(),
    evidenceQuotes: z.array(z.string().max(400)).max(4).optional(),
    reason: z.string().max(MAX_REASON_LENGTH + 60).optional(),
  })
  .strip();

export const WorkspaceDraftSchema = z
  .object({
    version: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    savedAt: z.number().finite().positive(),
    review: StoredReviewResultSchema,
    briefTitle: z.string().max(200),
    briefOverrides: z.record(z.string().max(60), z.string().max(4000)),
    checklist: z.array(StoredChecklistItemSchema).max(200),
    askQuestions: z.array(StoredAskQuestionStateSchema).max(MAX_MODEL_QUESTIONS + 30).optional(),
    railTab: RailTabSchema,
    pendingFollowup: StoredPendingFollowupSchema.nullable().optional(),
    lastScopeCheck: StoredLastScopeCheckSchema.nullable().optional(),
  })
  .strip();
