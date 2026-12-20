export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_PDF_PAGES = 30;
export const WATCHDOG_MS = 15_000;

export const FILE_MESSAGES = {
  TOO_LARGE: 'That file is over 5 MB',
  UNSUPPORTED: 'We can read PDF, DOCX, TXT and MD files',
  NO_TEXT: 'No selectable text found. Scanned pages and photos are not supported yet',
  PASSWORD: 'This PDF is password protected',
  DAMAGED: 'This file looks damaged',
  TOO_MANY_PAGES: 'This PDF has more than 30 pages',
  TIMEOUT: 'Reading took too long and was stopped',
} as const;

export type FileErrorCode = keyof typeof FILE_MESSAGES | 'ABORTED';

export class FileExtractError extends Error {
  code: FileErrorCode;

  constructor(code: FileErrorCode, message?: string) {
    super(message ?? (code === 'ABORTED' ? 'Reading cancelled' : FILE_MESSAGES[code]));
    this.name = code === 'ABORTED' ? 'AbortError' : 'FileExtractError';
    this.code = code;
  }
}

export interface FileExtractResult {
  text: string;
  wordCount: number;
  pageCount?: number;
  kind: 'pdf' | 'docx' | 'text';
}

export interface ExtractProgress {
  percent: number;
  statusText: string;
}

export type DetectedKind = 'pdf' | 'zip' | 'text' | 'binary';

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function truncateMiddle(name: string, maxLength = 30): string {
  if (name.length <= maxLength) return name;
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx > 0 && name.length - dotIdx <= 8 ? name.slice(dotIdx) : '';
  const stem = ext ? name.slice(0, dotIdx) : name;
  const budget = Math.max(8, maxLength - ext.length - 1);
  const headLen = Math.ceil(budget * 0.62);
  const tailLen = Math.max(2, budget - headLen);
  if (stem.length <= headLen + tailLen) return name;
  return `${stem.slice(0, headLen)}…${stem.slice(-tailLen)}${ext}`;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Normalizes extracted text into the exact string placed in the request textarea
 * and verified against quotes on the server.
 */
export function cleanExtractedText(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // Strip control chars except newline (\x0A) and tab (\x09).
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    // Collapse three or more blank lines (4+ newlines with optional spaces) or
    // runs of blank lines cleanly to at most two line breaks between paragraphs.
    .replace(/\n(?:[ \t]*\n){2,}/g, '\n\n')
    .trim();
}

export function detectFileKind(bytes: Uint8Array): DetectedKind {
  // PDF signature: "%PDF-"
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'pdf';
  }

  // ZIP / DOCX signatures: PK\x03\x04, PK\x05\x06 (empty zip), PK\x07\x08 (spanned)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08))
  ) {
    return 'zip';
  }

  // TXT / MD: reject NUL bytes and require valid UTF-8.
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x00) {
      return 'binary';
    }
  }

  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return 'text';
  } catch {
    return 'binary';
  }
}

export interface ZipCheckResult {
  hasWordDocumentXml: boolean;
  totalUncompressedBytes: number;
}

/**
 * Parses the ZIP central directory directly to verify word/document.xml exists
 * and reject zip bombs whose declared uncompressed size exceeds 50 MB.
 */
export function inspectDocxZip(bytes: Uint8Array): ZipCheckResult {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.byteLength;
  if (len < 22) {
    throw new FileExtractError('DAMAGED');
  }

  const maxSearch = Math.min(len, 65557);
  let eocdOffset = -1;
  for (let i = len - 22; i >= len - maxSearch; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new FileExtractError('DAMAGED');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  // Refuse Zip64 archives with sentinel values if they exceed safe browser limits.
  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new FileExtractError('DAMAGED');
  }

  if (cdOffset + cdSize > len || cdOffset > eocdOffset) {
    throw new FileExtractError('DAMAGED');
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  let pos = cdOffset;
  let hasWordDocumentXml = false;
  let totalUncompressedBytes = 0;

  for (let entry = 0; entry < totalEntries; entry++) {
    if (pos + 46 > len) {
      throw new FileExtractError('DAMAGED');
    }
    const sig = view.getUint32(pos, true);
    if (sig !== 0x02014b50) {
      throw new FileExtractError('DAMAGED');
    }

    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);

    const nextPos = pos + 46 + nameLen + extraLen + commentLen;
    if (nextPos > len) {
      throw new FileExtractError('DAMAGED');
    }

    // Check Zip64 extended info extra field (0x0001) when size field is 0xFFFFFFFF.
    if (uncompressedSize === 0xffffffff) {
      let extraPos = pos + 46 + nameLen;
      const extraEnd = extraPos + extraLen;
      let parsedBigSize = false;
      while (extraPos + 4 <= extraEnd) {
        const headerId = view.getUint16(extraPos, true);
        const dataSize = view.getUint16(extraPos + 2, true);
        if (headerId === 0x0001 && dataSize >= 8 && extraPos + 4 + 8 <= extraEnd) {
          const big = view.getBigUint64(extraPos + 4, true);
          if (big > BigInt(MAX_DOCX_UNCOMPRESSED_BYTES)) {
            throw new FileExtractError('DAMAGED');
          }
          totalUncompressedBytes += Number(big);
          parsedBigSize = true;
          break;
        }
        extraPos += 4 + dataSize;
      }
      if (!parsedBigSize) {
        throw new FileExtractError('DAMAGED');
      }
    } else {
      totalUncompressedBytes += uncompressedSize;
    }

    if (totalUncompressedBytes > MAX_DOCX_UNCOMPRESSED_BYTES) {
      throw new FileExtractError('DAMAGED');
    }

    const nameBytes = bytes.subarray(pos + 46, pos + 46 + nameLen);
    const entryName = decoder.decode(nameBytes);
    if (entryName === 'word/document.xml') {
      hasWordDocumentXml = true;
    }

    pos = nextPos;
  }

  return { hasWordDocumentXml, totalUncompressedBytes };
}

export interface PdfTextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

/**
 * Rebuilds readable lines from pdf.js text items using vertical/horizontal coordinates.
 */
export function rebuildPdfLines(items: PdfTextItemLike[]): string {
  const lines: string[] = [];
  let currentLine = '';
  let prevY: number | null = null;
  let prevEndX: number | null = null;
  let prevHeight = 10;
  let pendingEOL = false;

  const flushLine = () => {
    lines.push(currentLine);
    currentLine = '';
    prevEndX = null;
  };

  for (const raw of items) {
    const str = typeof raw.str === 'string' ? raw.str : '';
    const transform = Array.isArray(raw.transform) ? raw.transform : null;
    const x = transform ? transform[4] : null;
    const y = transform ? transform[5] : null;
    const height = transform
      ? Math.hypot(transform[2] ?? 0, transform[3] ?? 0) || Math.abs(transform[3] ?? 0) || raw.height || prevHeight
      : raw.height || prevHeight;
    const width = typeof raw.width === 'number' && Number.isFinite(raw.width) ? raw.width : 0;

    if (str.length === 0) {
      if (raw.hasEOL) {
        pendingEOL = true;
      }
      continue;
    }

    if (prevY !== null && y !== null) {
      const yDelta = Math.abs(y - prevY);
      const lineThreshold = Math.max(2, Math.max(height, prevHeight) * 0.45);
      if (yDelta > lineThreshold) {
        flushLine();
        if (yDelta > Math.max(height, prevHeight) * 1.75) {
          lines.push('');
        }
        pendingEOL = false;
      } else if (pendingEOL) {
        flushLine();
        pendingEOL = false;
      }
    } else if (pendingEOL) {
      flushLine();
      pendingEOL = false;
    }

    if (
      currentLine.length > 0 &&
      prevEndX !== null &&
      x !== null &&
      !/\s$/.test(currentLine) &&
      !/^\s/.test(str)
    ) {
      const gap = x - prevEndX;
      if (gap > Math.max(1.2, Math.max(height, prevHeight) * 0.16)) {
        currentLine += ' ';
      }
    }

    currentLine += str;
    if (y !== null) prevY = y;
    if (x !== null) prevEndX = x + width;
    if (height > 0) prevHeight = height;

    if (raw.hasEOL) {
      pendingEOL = true;
    }
  }

  if (currentLine.length > 0 || lines.length === 0) {
    lines.push(currentLine);
  }

  return lines.join('\n');
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new FileExtractError('ABORTED');
  }
}

function withAbortAndWatchdog<T>(
  work: Promise<T>,
  signal: AbortSignal,
  timeoutMs: number,
  onCancel?: () => void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      onCancel?.();
      reject(new FileExtractError('ABORTED'));
      return;
    }

    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timeoutId);
      signal.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      onCancel?.();
      reject(new FileExtractError('ABORTED'));
    };

    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      onCancel?.();
      reject(new FileExtractError('TIMEOUT'));
    }, timeoutMs);

    signal.addEventListener('abort', onAbort, { once: true });

    work.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}

async function readFileBytesWithProgress(
  file: File,
  signal: AbortSignal,
  onProgress: (progress: ExtractProgress) => void
): Promise<Uint8Array> {
  throwIfAborted(signal);
  const total = file.size;

  if (typeof file.stream === 'function' && total > 0) {
    const reader = file.stream().getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    const abortHandler = () => {
      reader.cancel().catch(() => {});
    };
    signal.addEventListener('abort', abortHandler, { once: true });

    try {
      while (true) {
        throwIfAborted(signal);
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          const pct = Math.min(100, Math.round((received / total) * 100));
          onProgress({ percent: pct, statusText: 'Reading' });
        }
      }
    } finally {
      signal.removeEventListener('abort', abortHandler);
    }

    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged;
  }

  const buffer = await file.arrayBuffer();
  throwIfAborted(signal);
  return new Uint8Array(buffer);
}

async function extractPdfText(
  bytes: Uint8Array,
  signal: AbortSignal,
  onProgress: (progress: ExtractProgress) => void
): Promise<{ rawText: string; pageCount: number }> {
  throwIfAborted(signal);

  const [pdfjsLib, workerUrlMod] = await withAbortAndWatchdog(
    Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]),
    signal,
    WATCHDOG_MS
  );

  throwIfAborted(signal);

  const workerUrl = workerUrlMod.default;
  let dedicatedWorker: Worker | null = null;
  let pdfWorker: InstanceType<typeof pdfjsLib.PDFWorker> | null = null;
  let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
  let pdfDoc: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']> | null = null;

  const terminateResources = () => {
    try {
      loadingTask?.destroy?.();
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
    dedicatedWorker = null;
  };

  try {
    dedicatedWorker = new Worker(workerUrl, { type: 'module' });
    pdfWorker = pdfjsLib.PDFWorker.create({ port: dedicatedWorker });

    const docOptions = {
      data: bytes.slice(),
      worker: pdfWorker,
      // Explicitly disable eval-based font code generation & interactive forms/scripts.
      isEvalSupported: false,
      enableXfa: false,
      disableFontFace: true,
      useSystemFonts: false,
    } as Parameters<typeof pdfjsLib.getDocument>[0];

    loadingTask = pdfjsLib.getDocument(docOptions);

    pdfDoc = await withAbortAndWatchdog(
      loadingTask.promise,
      signal,
      WATCHDOG_MS,
      terminateResources
    );

    throwIfAborted(signal);

    const pageCount = pdfDoc.numPages;
    if (pageCount > MAX_PDF_PAGES) {
      throw new FileExtractError('TOO_MANY_PAGES');
    }

    const pageTexts: string[] = [];
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      throwIfAborted(signal);
      const statusText = `Reading page ${pageNum} of ${pageCount}`;
      onProgress({
        percent: Math.max(1, Math.round(((pageNum - 1) / pageCount) * 100)),
        statusText,
      });

      const pageText = await withAbortAndWatchdog(
        (async () => {
          const page = await pdfDoc!.getPage(pageNum);
          try {
            const content = await page.getTextContent({ includeMarkedContent: false });
            return rebuildPdfLines(content.items as PdfTextItemLike[]);
          } finally {
            page.cleanup();
          }
        })(),
        signal,
        WATCHDOG_MS,
        terminateResources
      );

      pageTexts.push(pageText);
      onProgress({
        percent: Math.round((pageNum / pageCount) * 100),
        statusText,
      });
    }

    return { rawText: pageTexts.join('\n\n'), pageCount };
  } catch (err) {
    if (err instanceof FileExtractError) {
      throw err;
    }
    const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
    const message = err && typeof err === 'object' && 'message' in err ? String(err.message) : '';
    if (
      name === 'PasswordException' ||
      /password/i.test(message)
    ) {
      throw new FileExtractError('PASSWORD');
    }
    if (signal.aborted || name === 'AbortError') {
      throw new FileExtractError('ABORTED');
    }
    throw new FileExtractError('DAMAGED');
  } finally {
    try {
      await pdfDoc?.cleanup?.();
    } catch {
      // Ignore teardown errors.
    }
    terminateResources();
  }
}

async function extractDocxText(
  bytes: Uint8Array,
  signal: AbortSignal,
  onProgress: (progress: ExtractProgress) => void
): Promise<string> {
  throwIfAborted(signal);
  onProgress({ percent: 30, statusText: 'Reading' });

  // Verify zip structure, word/document.xml presence, and declared uncompressed size <= 50 MB.
  const zipCheck = inspectDocxZip(bytes);
  if (!zipCheck.hasWordDocumentXml) {
    throw new FileExtractError('UNSUPPORTED');
  }

  throwIfAborted(signal);

  const mammothMod = await withAbortAndWatchdog(
    import('mammoth'),
    signal,
    WATCHDOG_MS
  );
  const mammoth = mammothMod.default ?? mammothMod;

  throwIfAborted(signal);

  const copyBuffer = bytes.slice().buffer as ArrayBuffer;
  try {
    const result = await withAbortAndWatchdog(
      mammoth.extractRawText({ arrayBuffer: copyBuffer }),
      signal,
      WATCHDOG_MS
    );
    onProgress({ percent: 100, statusText: 'Reading' });
    return typeof result?.value === 'string' ? result.value : '';
  } catch (err) {
    if (err instanceof FileExtractError) {
      throw err;
    }
    if (signal.aborted) {
      throw new FileExtractError('ABORTED');
    }
    throw new FileExtractError('DAMAGED');
  }
}

/**
 * Extracts and cleans text from a PDF, DOCX, TXT, or MD file purely in the browser.
 * Never uploads the file to the server.
 */
export async function extractTextFromFile(
  file: File,
  options: {
    signal: AbortSignal;
    onProgress: (progress: ExtractProgress) => void;
  }
): Promise<FileExtractResult> {
  const { signal, onProgress } = options;

  // 1. Check size first (5 MB max).
  if (file.size > MAX_FILE_BYTES) {
    throw new FileExtractError('TOO_LARGE');
  }

  throwIfAborted(signal);

  // 2. Peek first bytes to determine real type before full read for TXT progress.
  const bytes = await readFileBytesWithProgress(file, signal, (p) => {
    // For text files this is exact read progress; for PDF/DOCX we cap pre-read at 30%.
    const isLikelyText = /\.(txt|md|markdown)$/i.test(file.name);
    onProgress({
      percent: isLikelyText ? Math.min(99, p.percent) : Math.min(30, Math.round(p.percent * 0.3)),
      statusText: 'Reading',
    });
  });

  throwIfAborted(signal);

  const kind = detectFileKind(bytes);

  if (kind === 'binary') {
    throw new FileExtractError('UNSUPPORTED');
  }

  if (kind === 'pdf') {
    const { rawText, pageCount } = await extractPdfText(bytes, signal, onProgress);
    const cleaned = cleanExtractedText(rawText);
    if (!cleaned) {
      throw new FileExtractError('NO_TEXT');
    }
    return {
      text: cleaned,
      wordCount: countWords(cleaned),
      pageCount,
      kind: 'pdf',
    };
  }

  if (kind === 'zip') {
    const rawText = await extractDocxText(bytes, signal, onProgress);
    const cleaned = cleanExtractedText(rawText);
    if (!cleaned) {
      throw new FileExtractError('NO_TEXT');
    }
    return {
      text: cleaned,
      wordCount: countWords(cleaned),
      kind: 'docx',
    };
  }

  // Plain UTF-8 text (TXT / MD).
  const rawText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const cleaned = cleanExtractedText(rawText);
  if (!cleaned) {
    throw new FileExtractError('NO_TEXT');
  }
  onProgress({ percent: 100, statusText: 'Reading' });
  return {
    text: cleaned,
    wordCount: countWords(cleaned),
    kind: 'text',
  };
}
