import {
  extractTextFromFile,
  FileExtractError,
} from './fileExtract.ts';
import {
  MAX_OCR_FILE_BYTES,
  OCR_FILE_ERROR_MESSAGES,
  getFileExtension,
  validateOcrFileBytes,
} from './ocrValidation.ts';
import type { OcrMimeType, OcrPage, OcrStoredFile } from '../types/ocr.ts';

export const UNIFIED_UPLOAD_ACCEPT =
  '.pdf,.docx,.txt,.md,.jpg,.jpeg,.png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,image/jpeg,image/png';

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png']);
const TEXT_DOC_EXTENSIONS = new Set(['docx', 'txt', 'md']);

export type UnifiedUploadOutcome =
  | { kind: 'text'; text: string; fileName: string }
  | { kind: 'ocr'; file: OcrStoredFile; pages: OcrPage[]; modelUsed: string | null };

export class UnifiedUploadError extends Error {
  readonly canRetry: boolean;

  constructor(message: string, canRetry = false) {
    super(message);
    this.name = 'UnifiedUploadError';
    this.canRetry = canRetry;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function probePdfMeta(bytes: Uint8Array): Promise<{
  pageCount: number;
  passwordProtected?: boolean;
  corrupt?: boolean;
}> {
  let dedicatedWorker: Worker | null = null;
  let pdfWorker: { destroy?: () => void } | null = null;
  let destroyTask: (() => void) | null = null;
  try {
    const [pdfjsLib, workerUrlMod] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    dedicatedWorker = new Worker(workerUrlMod.default, { type: 'module' });
    const createdWorker = pdfjsLib.PDFWorker.create({ port: dedicatedWorker });
    pdfWorker = createdWorker;
    const task = pdfjsLib.getDocument({
      data: bytes.slice(),
      worker: createdWorker,
      isEvalSupported: false,
      enableXfa: false,
      disableFontFace: true,
      useSystemFonts: false,
    } as Parameters<typeof pdfjsLib.getDocument>[0]);
    destroyTask = () => {
      void task.destroy?.();
    };
    const pdfDoc = await task.promise;
    return { pageCount: Math.max(1, pdfDoc.numPages) };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'PasswordException') {
      return { pageCount: 0, passwordProtected: true };
    }
    return { pageCount: 0, corrupt: true };
  } finally {
    try {
      destroyTask?.();
    } catch {
      // Ignore teardown errors.
    }
    try {
      pdfWorker?.destroy?.();
    } catch {
      // Ignore teardown errors.
    }
    try {
      dedicatedWorker?.terminate();
    } catch {
      // Ignore teardown errors.
    }
  }
}

async function runServerOcr(params: {
  file: File;
  bytes: Uint8Array;
  mimeType: OcrMimeType;
  pageCount: number;
  signal: AbortSignal;
  onStatus: (status: string) => void;
}): Promise<{ file: OcrStoredFile; pages: OcrPage[]; modelUsed: string | null }> {
  const { file, bytes, mimeType, pageCount, signal, onStatus } = params;

  onStatus('Extracting text...');
  const base64Data = bytesToBase64(bytes);

  let response: Response;
  try {
    response = await fetch('/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name || 'document',
        mimeType,
        dataBase64: base64Data,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new UnifiedUploadError(
      'Network error while extracting text. Check your connection and retry.',
      true
    );
  }

  let payload: { error?: string; pages?: OcrPage[]; modelUsed?: string } | null = null;
  try {
    payload = (await response.json()) as {
      error?: string;
      pages?: OcrPage[];
      modelUsed?: string;
    };
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const canRetry = response.status === 429 || response.status >= 500;
    const message =
      response.status === 413
        ? payload?.error || OCR_FILE_ERROR_MESSAGES.TOO_LARGE
        : response.status === 429
          ? payload?.error || 'Too many scans right now. Wait a moment and retry.'
          : response.status === 504
            ? payload?.error || 'Reading this file timed out. Try again or use a smaller file.'
            : payload?.error || 'Could not extract text from this file right now. Please retry.';
    throw new UnifiedUploadError(message, canRetry);
  }

  const pages =
    Array.isArray(payload?.pages) && payload.pages.length > 0
      ? payload.pages
      : [{ page: 1, lines: [] }];

  const storedFile: OcrStoredFile = {
    name: file.name || 'document',
    size: bytes.byteLength,
    mimeType,
    dataUrl: `data:${mimeType};base64,${base64Data}`,
    pageCount: Math.max(pageCount, pages.length),
    isSample: false,
  };

  return {
    file: storedFile,
    pages,
    modelUsed: typeof payload?.modelUsed === 'string' ? payload.modelUsed : null,
  };
}

/**
 * Unified single-upload processor:
 * - DOCX / TXT / MD / selectable-text PDF -> returns extracted text immediately (straight to analysis).
 * - JPG / PNG / scanned PDF with no selectable text -> runs server-side OCR automatically.
 */
export async function processUploadedFile(
  file: File,
  options: {
    signal: AbortSignal;
    onStatus: (status: string) => void;
  }
): Promise<UnifiedUploadOutcome> {
  const { signal, onStatus } = options;
  const ext = getFileExtension(file.name);
  const mime = (file.type || '').toLowerCase();

  if (file.size === 0) {
    throw new UnifiedUploadError(OCR_FILE_ERROR_MESSAGES.EMPTY, false);
  }

  const isImage = IMAGE_EXTENSIONS.has(ext) || mime === 'image/jpeg' || mime === 'image/png';
  const isPdf = ext === 'pdf' || mime === 'application/pdf';
  const isTextDoc =
    TEXT_DOC_EXTENSIONS.has(ext) ||
    mime === 'text/plain' ||
    mime === 'text/markdown' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  if (!isImage && !isPdf && !isTextDoc) {
    throw new UnifiedUploadError(
      'Unsupported file type. Upload a PDF, DOCX, TXT, MD, JPG, or PNG file.',
      false
    );
  }

  // 1. Direct text/DOCX extraction (no OCR needed -> straight to analysis).
  if (isTextDoc) {
    onStatus('Reading file...');
    try {
      const extracted = await extractTextFromFile(file, {
        signal,
        onProgress: ({ statusText }) => onStatus(statusText || 'Reading file...'),
      });
      return {
        kind: 'text',
        text: extracted.text,
        fileName: file.name || 'document',
      };
    } catch (err) {
      if (err instanceof FileExtractError && err.code === 'ABORTED') {
        throw new DOMException('Aborted', 'AbortError');
      }
      const message =
        err instanceof FileExtractError
          ? err.message
          : 'Could not read this file. Check that it is valid and try again.';
      throw new UnifiedUploadError(message, false);
    }
  }

  // 2. Images go straight through size/magic-byte checks + server OCR.
  if (isImage) {
    if (file.size > MAX_OCR_FILE_BYTES) {
      throw new UnifiedUploadError(OCR_FILE_ERROR_MESSAGES.TOO_LARGE, false);
    }
    onStatus('Checking image...');
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const check = validateOcrFileBytes(bytes, file.name);
    if (!check.ok || !check.mimeType) {
      throw new UnifiedUploadError(check.message ?? OCR_FILE_ERROR_MESSAGES.CORRUPT, false);
    }
    const ocrResult = await runServerOcr({
      file,
      bytes,
      mimeType: check.mimeType,
      pageCount: 1,
      signal,
      onStatus,
    });
    return { kind: 'ocr', ...ocrResult };
  }

  // 3. PDF: try instant local text extraction first (if <= 5 MB).
  //    If it has no selectable text (scanned PDF) or is > 5 MB, require <= 3 MB for server OCR.
  onStatus('Reading PDF...');
  if (file.size <= 5 * 1024 * 1024) {
    try {
      const extracted = await extractTextFromFile(file, {
        signal,
        onProgress: ({ statusText }) => onStatus(statusText || 'Reading PDF...'),
      });
      if (extracted.text.trim().length > 0) {
        return {
          kind: 'text',
          text: extracted.text,
          fileName: file.name || 'document',
        };
      }
    } catch (err) {
      if (err instanceof FileExtractError && err.code === 'ABORTED') {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (err instanceof FileExtractError && err.code === 'NO_TEXT') {
        // Scanned PDF: fall through seamlessly to OCR below.
      } else if (err instanceof FileExtractError && err.code === 'PASSWORD') {
        throw new UnifiedUploadError(OCR_FILE_ERROR_MESSAGES.PASSWORD_PROTECTED, false);
      } else if (err instanceof FileExtractError && err.code === 'DAMAGED') {
        throw new UnifiedUploadError(OCR_FILE_ERROR_MESSAGES.CORRUPT, false);
      } else {
        throw new UnifiedUploadError(
          err instanceof Error ? err.message : OCR_FILE_ERROR_MESSAGES.CORRUPT,
          false
        );
      }
    }
  }

  if (file.size > MAX_OCR_FILE_BYTES) {
    throw new UnifiedUploadError(OCR_FILE_ERROR_MESSAGES.TOO_LARGE, false);
  }
  onStatus('Checking scanned PDF...');
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const check = validateOcrFileBytes(bytes, file.name);
  if (!check.ok || !check.mimeType) {
    throw new UnifiedUploadError(check.message ?? OCR_FILE_ERROR_MESSAGES.CORRUPT, false);
  }
  const probe = await probePdfMeta(bytes);
  if (probe.passwordProtected) {
    throw new UnifiedUploadError(OCR_FILE_ERROR_MESSAGES.PASSWORD_PROTECTED, false);
  }
  if (probe.corrupt) {
    throw new UnifiedUploadError(OCR_FILE_ERROR_MESSAGES.CORRUPT, false);
  }

  const ocrResult = await runServerOcr({
    file,
    bytes,
    mimeType: 'application/pdf',
    pageCount: probe.pageCount,
    signal,
    onStatus,
  });
  return { kind: 'ocr', ...ocrResult };
}
