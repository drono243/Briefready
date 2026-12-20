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
}

export interface ReviewQuestion {
  id: string;
  text: string;
  priority: 1 | 2 | 3;
  topic: DecisionTopic;
  itemIds: string[];
}

export interface ReviewResult {
  requestText: string;
  items: ReviewItem[];
  questions: ReviewQuestion[];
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

export const ALLOWED_FILE_EXTENSIONS = ['.pdf', '.docx', '.xlsx', '.pptx'] as const;

export const ALLOWED_MIME_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
