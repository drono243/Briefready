import type { ReviewResult } from './review.ts';

export type OcrStep = 'upload' | 'extract' | 'review' | 'confirm' | 'analyse';

export type OcrMimeType = 'application/pdf' | 'image/jpeg' | 'image/png';

export type OcrFileErrorCode =
  | 'EMPTY'
  | 'TOO_LARGE'
  | 'UNSUPPORTED_TYPE'
  | 'PASSWORD_PROTECTED'
  | 'CORRUPT';

export interface OcrLine {
  id: string;
  text: string;
  originalText: string;
  uncertain: boolean;
  note?: string;
  edited: boolean;
}

export interface OcrPage {
  page: number;
  lines: OcrLine[];
}

export interface OcrExtractionLineRaw {
  text: string;
  uncertain: boolean;
  note?: string;
}

export interface OcrExtractionPageRaw {
  page: number;
  lines: OcrExtractionLineRaw[];
}

export interface OcrExtractionPayload {
  pages: OcrExtractionPageRaw[];
}

export interface OcrStoredFile {
  name: string;
  size: number;
  mimeType: OcrMimeType;
  dataUrl: string;
  pageCount: number;
  isSample?: boolean;
  samplePageDataUrls?: string[];
}

export interface OcrSourceLocation {
  fileName: string;
  page: number;
  lineNumber: number;
  lineId: string;
  lineText: string;
}

export interface OcrWorkspaceState {
  version: 1;
  step: OcrStep;
  file: OcrStoredFile | null;
  pages: OcrPage[];
  modelUsed: string | null;
  confirmedText: string | null;
  confirmedPagesSnapshot: OcrPage[] | null;
  review: ReviewResult | null;
  resultsOutdated: boolean;
  updatedAt: number;
}
