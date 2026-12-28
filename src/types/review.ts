export type ItemStatus = 'confirmed' | 'unclear' | 'missing';

export type ItemOrigin = 'model' | 'rule' | 'user';

export type DecisionTopic =
  | 'goal'
  | 'audience'
  | 'pages'
  | 'features'
  | 'content'
  | 'assets'
  | 'timeline'
  | 'budget'
  | 'hosting'
  | 'maintenance'
  | 'approval'
  | 'definition of done';

export const DECISION_TOPICS: DecisionTopic[] = [
  'goal',
  'audience',
  'pages',
  'features',
  'content',
  'assets',
  'timeline',
  'budget',
  'hosting',
  'maintenance',
  'approval',
  'definition of done',
];

export const TOPIC_LABELS: Record<DecisionTopic, string> = {
  goal: 'Goal',
  audience: 'Audience',
  pages: 'Pages',
  features: 'Features',
  content: 'Content',
  assets: 'Assets',
  timeline: 'Timeline',
  budget: 'Budget',
  hosting: 'Hosting',
  maintenance: 'Maintenance',
  approval: 'Approval',
  'definition of done': 'Definition of done',
};

export type ReviewSourceKind = 'request' | 'reply';

export interface ReviewSource {
  id: string;
  kind: ReviewSourceKind;
  label: string;
  text: string;
  addedAt: number;
}

export interface ItemHistoryEntry {
  at: number;
  from: ItemStatus | null;
  to: ItemStatus;
  sourceId: string;
  quote: string | null;
  by: 'model' | 'user';
}

export type ConflictKind = 'scope' | 'value' | 'exclusion';

export type ConflictStatus = 'open' | 'resolved' | 'dismissed';

export type UncertaintyClassification =
  | 'actual_conflict'
  | 'missing_decision'
  | 'scope_uncertainty'
  | 'dependency'
  | 'approval_dependency'
  | 'compatible';

export interface ConflictSide {
  sourceId: string;
  start: number;
  end: number;
  quote: string;
}

export interface ReviewConflict {
  id: string;
  kind: ConflictKind;
  topic: DecisionTopic;
  a: ConflictSide;
  b: ConflictSide;
  reason: string;
  questionId: string;
  status: ConflictStatus;
  previousItemStatuses?: Record<string, ItemStatus>;
}

export type EvidenceType = 'direct_quote' | 'paraphrase' | 'assumption';

export type EvidenceConfidence = 'high' | 'medium' | 'low';

export type EvidenceLabel =
  | 'direct_quote'
  | 'paraphrase'
  | 'assumption'
  | 'uncertain'
  | 'unsupported'
  | 'unverified';

export const EVIDENCE_LABELS: Record<EvidenceLabel, string> = {
  direct_quote: 'Direct quote',
  paraphrase: 'Paraphrase',
  assumption: 'Assumption',
  uncertain: 'Uncertain',
  unsupported: 'Unsupported',
  unverified: 'Unverified',
};

export interface EvidenceSpan {
  sourceId: string;
  exactText: string;
  start?: number;
  end?: number;
  found?: boolean;
}

export type UserVerificationState = 'confirmed' | 'rejected';

export interface ReviewItem {
  id: string;
  status: ItemStatus;
  category: string;
  label: string;
  quote: string | null;
  start: number | null;
  end: number | null;
  reason: string;
  topic: DecisionTopic;
  origin: ItemOrigin;
  edited?: boolean;
  sourceId?: string;
  history?: ItemHistoryEntry[];
  conflictId?: string;
  resolvedByUser?: boolean;
  classification?: UncertaintyClassification;
  statement?: string;
  evidenceType?: EvidenceType;
  evidenceLabel?: EvidenceLabel;
  evidence?: EvidenceSpan[];
  confidence?: EvidenceConfidence;
  evidenceReason?: string;
  verificationState?: UserVerificationState;
  verifiedByUser?: boolean;
  editedByUser?: boolean;
  hasConflict?: boolean;
}

export interface ReviewQuestion {
  id: string;
  text: string;
  priority: 1 | 2 | 3;
  topic: DecisionTopic;
  itemIds: string[];
  fromConflict?: boolean;
  classification?: UncertaintyClassification;
  evidenceQuotes?: string[];
  reason?: string;
}

export interface ReviewResult {
  requestText: string;
  items: ReviewItem[];
  questions: ReviewQuestion[];
  partial: boolean;
  partialReason?: string;
  sources?: ReviewSource[];
  conflicts?: ReviewConflict[];
  scope?: ReviewScope;
}

export interface ScopeLockedItem {
  id: string;
  label: string;
  topic: DecisionTopic;
  quote: string | null;
  sourceId: string;
}

export interface ScopeVersion {
  version: number;
  lockedAt: number;
  items: ScopeLockedItem[];
  notAgreed: DecisionTopic[];
  message: string;
  clientConfirmedAt: number | null;
}

export interface ScopePendingItem {
  label: string;
  topic: DecisionTopic;
  quote: string;
  sourceText: string;
}

export interface ReviewScope {
  versions: ScopeVersion[];
  pending: ScopePendingItem[];
}

export type ScopeCheckVerdict = 'inside' | 'new' | 'changes' | 'unclear';

export interface ScopeCheckItem {
  id: string;
  ask: string;
  quote: string;
  start: number;
  end: number;
  verdict: ScopeCheckVerdict;
  relatedItemId: string | null;
  lockedQuote?: string | null;
  lockedLabel?: string | null;
  topic: DecisionTopic;
  reason: string;
}

export interface ScopeCheckResponse {
  items: ScopeCheckItem[];
  droppedCount: number;
  partial: boolean;
  partialReason?: string;
}

export interface LastScopeCheckState {
  newText: string;
  version: number;
  checkedAt: number;
  items: ScopeCheckItem[];
  leftOutIds: string[];
  partial: boolean;
  partialReason?: string;
}

export interface FollowupProposedUpdate {
  id: string;
  kind: 'update';
  itemId: string;
  label: string;
  topic: DecisionTopic;
  fromStatus: ItemStatus;
  toStatus: 'confirmed' | 'unclear';
  quote: string;
  start: number;
  end: number;
  oldQuote: string | null;
  oldSourceId: string;
  reason: string;
  isContradiction: boolean;
  sourceId: string;
}

export interface FollowupProposedNewItem {
  id: string;
  kind: 'new';
  status: 'confirmed' | 'unclear';
  category: string;
  label: string;
  topic: DecisionTopic;
  quote: string;
  start: number;
  end: number;
  reason: string;
  sourceId: string;
}

export type FollowupProposal = FollowupProposedUpdate | FollowupProposedNewItem;

export interface FollowupResponse {
  updates: FollowupProposedUpdate[];
  newItems: FollowupProposedNewItem[];
  conflicts?: ReviewConflict[];
  droppedCount: number;
  partial: boolean;
  partialReason?: string;
}

export interface PendingFollowupState {
  sourceId: string;
  sourceLabel: string;
  proposals: FollowupProposal[];
  conflicts?: ReviewConflict[];
  droppedCount: number;
  partial: boolean;
  partialReason?: string;
}

export interface SampleRequest {
  id: string;
  tag: string;
  text: string;
}

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: 'very-vague',
    tag: 'Very vague',
    text: 'Build a modern website quickly',
  },
  {
    id: 'partly-clear',
    tag: 'Partly clear',
    text: 'Hi! Need a modern website for my bakery with a menu page and a contact form. We will send the photos ourselves. Would like it live ASAP, budget is around 40k.',
  },
  {
    id: 'contradictory',
    tag: 'Contradictory',
    text: 'We want a simple site, just a landing page, but customers should be able to create accounts, pay online and chat with support. Launch before Diwali. Keep it minimal but premium.',
  },
  {
    id: 'whatsapp-festival',
    tag: 'WhatsApp · ₹',
    text: "Hey, urgent! Need an online store for my sister's saree boutique before Raksha Bandhan. Budget is around ₹25,000. Simple 4-5 pages, WhatsApp order button, maybe UPI later. Send quote today pls, photos I will share next week.",
  },
];

export interface StructuredFileField {
  label: string;
  value: string;
  quote: string | null;
}

export interface FileAnalysisResult {
  fileName: string;
  mimeType: string;
  summaryPoints: string[];
  structuredFields: StructuredFileField[];
  extractedText: string;
}

export interface FileQuestionAnswer {
  answer: string;
  citations: string[];
}

export interface AppConfig {
  reviewModel: string;
  fileModel: string;
}

export const MAX_REQUEST_CHARS = 12000;
export const MAX_REQUEST_LENGTH = MAX_REQUEST_CHARS;
export const MIN_REQUEST_LENGTH = 20;
export const MAX_REPLIES = 6;
export const MAX_REPLY_CHARS = 6000;
export const MAX_FOLLOWUP_ITEMS = 60;
export const MAX_SCOPE_VERSIONS = 5;
export const MAX_SCOPE_CHECK_CHARS = 6000;
export const MAX_SCOPE_LOCKED_ITEMS = 60;

export const ALLOWED_FILE_EXTENSIONS = ['.pdf', '.docx', '.xlsx', '.pptx'] as const;

export const ALLOWED_MIME_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
