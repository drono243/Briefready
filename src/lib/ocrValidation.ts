import { z } from 'zod';
import { findExactTextInSource } from './evidenceVerify.ts';
import type { EvidenceSpan } from '../types/review.ts';
import type {
  OcrExtractionPayload,
  OcrFileErrorCode,
  OcrLine,
  OcrMimeType,
  OcrPage,
  OcrStoredFile,
} from '../types/ocr.ts';

export const MAX_OCR_FILE_BYTES = 3 * 1024 * 1024; // 3 MB (fits Vercel 4.5 MB limit after base64)
export const MAX_OCR_PAGES = 50;
export const MAX_OCR_LINES_PER_PAGE = 500;
export const MAX_OCR_LINE_LENGTH = 1000;
export const MAX_OCR_NOTE_LENGTH = 300;
// Base64 overhead (~33%) for a 3 MB binary file is ~4.00 MB (4,194,304 bytes). Allow margin for JSON framing.
export const MAX_OCR_BASE64_LENGTH = Math.ceil((MAX_OCR_FILE_BYTES * 4) / 3) + 1024;

export const OCR_ALLOWED_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png']);

export const OCR_FILE_ERROR_MESSAGES: Record<OcrFileErrorCode, string> = {
  EMPTY: 'This file is empty. Please choose a PDF, JPG, or PNG with readable content.',
  TOO_LARGE: 'This file is larger than 3 MB. Please upload a smaller PDF, JPG, or PNG.',
  UNSUPPORTED_TYPE: 'Unsupported file type. Please upload a PDF, JPG, or PNG file.',
  PASSWORD_PROTECTED:
    'This PDF is password-protected. Please remove the password and upload it again.',
  CORRUPT:
    'This file appears damaged or unreadable. Please check the file or export a fresh copy.',
};

export interface OcrFileValidationResult {
  ok: boolean;
  detectedType?: 'pdf' | 'jpeg' | 'png';
  mimeType?: OcrMimeType;
  errorCode?: OcrFileErrorCode;
  message?: string;
}

export const OcrExtractionLineSchema = z.object({
  text: z.string().max(MAX_OCR_LINE_LENGTH),
  uncertain: z.boolean(),
  note: z.string().max(MAX_OCR_NOTE_LENGTH).optional(),
});

export const OcrExtractionPageSchema = z.object({
  page: z.number().int().min(1).max(MAX_OCR_PAGES),
  lines: z.array(OcrExtractionLineSchema).max(MAX_OCR_LINES_PER_PAGE),
});

export const OcrExtractionPayloadSchema = z.object({
  pages: z.array(OcrExtractionPageSchema).max(MAX_OCR_PAGES),
});

export const OcrRequestBodySchema = z
  .object({
    fileName: z.string().trim().min(1).max(200),
    mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
    dataBase64: z.string().min(1).max(MAX_OCR_BASE64_LENGTH),
  })
  .strict();

export function getFileExtension(fileName: string): string {
  const parts = fileName.trim().toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function detectOcrFileType(bytes: Uint8Array): 'pdf' | 'jpeg' | 'png' | null {
  if (bytes.byteLength >= 5) {
    // %PDF-
    if (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    ) {
      return 'pdf';
    }
  }
  if (bytes.byteLength >= 8) {
    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    ) {
      return 'png';
    }
  }
  if (bytes.byteLength >= 3) {
    // JPEG SOI marker: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'jpeg';
    }
  }
  return null;
}

export function fileTypeToMime(kind: 'pdf' | 'jpeg' | 'png'): OcrMimeType {
  if (kind === 'pdf') return 'application/pdf';
  if (kind === 'png') return 'image/png';
  return 'image/jpeg';
}

function bytesToLatin1Snippet(bytes: Uint8Array, start: number, end: number): string {
  const clampedStart = Math.max(0, start);
  const clampedEnd = Math.min(bytes.byteLength, end);
  let out = '';
  for (let i = clampedStart; i < clampedEnd; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Checks whether a PDF appears encrypted/password-protected using raw dictionary markers.
 * Scans head and tail chunks as well as the full buffer for files up to 3 MB.
 */
export function isPdfEncryptedHeuristic(bytes: Uint8Array): boolean {
  const encryptPattern = /\/Encrypt\s*(?:<<|\d+\s+\d+\s+R)/;
  const maxChunk = 128 * 1024;
  if (bytes.byteLength <= maxChunk * 2) {
    return encryptPattern.test(bytesToLatin1Snippet(bytes, 0, bytes.byteLength));
  }
  // Scan trailer/xref tail first, then head, then middle in chunks.
  for (let offset = bytes.byteLength - maxChunk; offset >= 0; offset -= maxChunk - 64) {
    if (encryptPattern.test(bytesToLatin1Snippet(bytes, offset, offset + maxChunk))) {
      return true;
    }
    if (offset === 0) break;
  }
  return false;
}

/**
 * Basic structural sanity check so truncated or garbage files fail clearly before calling Gemini.
 */
export function isLikelyCorruptFile(bytes: Uint8Array, kind: 'pdf' | 'jpeg' | 'png'): boolean {
  if (kind === 'pdf') {
    if (bytes.byteLength < 32) return true;
    const tail = bytesToLatin1Snippet(bytes, Math.max(0, bytes.byteLength - 4096), bytes.byteLength);
    // Valid PDFs contain EOF or trailer or endobj markers.
    return !tail.includes('%%EOF') && !tail.includes('endobj') && !tail.includes('startxref');
  }
  if (kind === 'png') {
    if (bytes.byteLength < 24) return true;
    // First chunk after 8-byte signature must be IHDR (length 13 at bytes 8..11, type IHDR at bytes 12..15).
    const type = bytesToLatin1Snippet(bytes, 12, 16);
    return type !== 'IHDR';
  }
  if (kind === 'jpeg') {
    return bytes.byteLength < 16;
  }
  return false;
}

/**
 * Validates raw file bytes strictly on both client and server (never trusts extension or MIME alone).
 */
export function validateOcrFileBytes(
  bytes: Uint8Array,
  fileName?: string
): OcrFileValidationResult {
  if (bytes.byteLength === 0) {
    return {
      ok: false,
      errorCode: 'EMPTY',
      message: OCR_FILE_ERROR_MESSAGES.EMPTY,
    };
  }
  if (bytes.byteLength > MAX_OCR_FILE_BYTES) {
    return {
      ok: false,
      errorCode: 'TOO_LARGE',
      message: OCR_FILE_ERROR_MESSAGES.TOO_LARGE,
    };
  }

  const detectedType = detectOcrFileType(bytes);
  if (!detectedType) {
    const ext = fileName ? getFileExtension(fileName) : '';
    if (ext && OCR_ALLOWED_EXTENSIONS.has(ext)) {
      return {
        ok: false,
        errorCode: 'CORRUPT',
        message: OCR_FILE_ERROR_MESSAGES.CORRUPT,
      };
    }
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_TYPE',
      message: OCR_FILE_ERROR_MESSAGES.UNSUPPORTED_TYPE,
    };
  }

  if (detectedType === 'pdf' && isPdfEncryptedHeuristic(bytes)) {
    return {
      ok: false,
      errorCode: 'PASSWORD_PROTECTED',
      message: OCR_FILE_ERROR_MESSAGES.PASSWORD_PROTECTED,
    };
  }

  if (isLikelyCorruptFile(bytes, detectedType)) {
    return {
      ok: false,
      errorCode: 'CORRUPT',
      message: OCR_FILE_ERROR_MESSAGES.CORRUPT,
    };
  }

  return {
    ok: true,
    detectedType,
    mimeType: fileTypeToMime(detectedType),
  };
}

export function validateOcrClientFileMeta(file: {
  name: string;
  size: number;
  type?: string;
}): OcrFileValidationResult {
  if (file.size === 0) {
    return {
      ok: false,
      errorCode: 'EMPTY',
      message: OCR_FILE_ERROR_MESSAGES.EMPTY,
    };
  }
  if (file.size > MAX_OCR_FILE_BYTES) {
    return {
      ok: false,
      errorCode: 'TOO_LARGE',
      message: OCR_FILE_ERROR_MESSAGES.TOO_LARGE,
    };
  }
  const ext = getFileExtension(file.name);
  const mime = (file.type || '').toLowerCase();
  const mimeAllowed =
    mime === 'application/pdf' || mime === 'image/jpeg' || mime === 'image/png';
  const extAllowed = OCR_ALLOWED_EXTENSIONS.has(ext);
  if (!mimeAllowed && !extAllowed) {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_TYPE',
      message: OCR_FILE_ERROR_MESSAGES.UNSUPPORTED_TYPE,
    };
  }
  return { ok: true };
}

export function normalizeExtractedPages(payload: OcrExtractionPayload): OcrPage[] {
  const sorted = [...payload.pages].sort((a, b) => a.page - b.page);
  if (sorted.length === 0) {
    return [{ page: 1, lines: [] }];
  }
  return sorted.map((p, pIdx) => {
    const pageNum = p.page || pIdx + 1;
    const lines: OcrLine[] = [];
    for (let lIdx = 0; lIdx < p.lines.length; lIdx++) {
      const line = p.lines[lIdx];
      const text = line.text.replace(/\r?\n/g, ' ').trim();
      if (!text) continue;
      const note = line.note?.trim();
      lines.push({
        id: `p${pageNum}-l${lIdx + 1}`,
        text,
        originalText: text,
        uncertain: Boolean(line.uncertain) || /\[unclear\]/i.test(text),
        ...(note ? { note } : {}),
        edited: false,
      });
    }
    return {
      page: pageNum,
      lines,
    };
  });
}

export function buildConfirmedTextFromPages(pages: OcrPage[]): string {
  const sections: string[] = [];
  for (const p of pages) {
    const lineTexts = p.lines
      .map((l) => l.text.trim())
      .filter((t) => t.length > 0);
    if (lineTexts.length > 0) {
      sections.push(lineTexts.join('\n'));
    }
  }
  return sections.join('\n\n').trim();
}

export function countUncertainLines(pages: OcrPage[]): number {
  let count = 0;
  for (const p of pages) {
    for (const l of p.lines) {
      if (l.uncertain) count += 1;
    }
  }
  return count;
}

export function countEditedLines(pages: OcrPage[]): number {
  let count = 0;
  for (const p of pages) {
    for (const l of p.lines) {
      if (l.edited) count += 1;
    }
  }
  return count;
}

export function getTotalLineCount(pages: OcrPage[]): number {
  let count = 0;
  for (const p of pages) {
    count += p.lines.length;
  }
  return count;
}

export function getNextUncertainLine(
  pages: OcrPage[],
  currentLineId: string | null
): { page: number; lineId: string; index: number; total: number } | null {
  const uncertainList: Array<{ page: number; lineId: string }> = [];
  for (const p of pages) {
    for (const l of p.lines) {
      if (l.uncertain) {
        uncertainList.push({ page: p.page, lineId: l.id });
      }
    }
  }
  if (uncertainList.length === 0) return null;
  if (!currentLineId) {
    return { ...uncertainList[0], index: 0, total: uncertainList.length };
  }
  const currentIdx = uncertainList.findIndex((item) => item.lineId === currentLineId);
  const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % uncertainList.length;
  return { ...uncertainList[nextIdx], index: nextIdx, total: uncertainList.length };
}

export function findSourceLineForQuote(
  pages: OcrPage[],
  quote: string | null | undefined,
  evidenceSpans?: EvidenceSpan[]
): { page: number; lineNumber: number; lineId: string; lineText: string } | null {
  const candidates: string[] = [];
  if (evidenceSpans && evidenceSpans.length > 0) {
    for (const span of evidenceSpans) {
      if (span.found && span.exactText.trim()) {
        candidates.push(span.exactText.trim());
      }
    }
  }
  if (quote && quote.trim()) {
    candidates.push(quote.trim());
  }

  for (const needle of candidates) {
    // 1. Direct match inside a single line (exact case/space/quote-normalized match).
    for (const p of pages) {
      for (let i = 0; i < p.lines.length; i++) {
        const line = p.lines[i];
        if (findExactTextInSource(line.text, needle)) {
          return {
            page: p.page,
            lineNumber: i + 1,
            lineId: line.id,
            lineText: line.text,
          };
        }
      }
    }

    // 2. Multi-line match across adjacent lines on the same page.
    for (const p of pages) {
      const joined = p.lines.map((l) => l.text).join('\n');
      const match = findExactTextInSource(joined, needle);
      if (match) {
        let cursor = 0;
        for (let i = 0; i < p.lines.length; i++) {
          const line = p.lines[i];
          const lineEnd = cursor + line.text.length;
          if (match.start <= lineEnd) {
            return {
              page: p.page,
              lineNumber: i + 1,
              lineId: line.id,
              lineText: line.text,
            };
          }
          cursor = lineEnd + 1;
        }
      }
    }
  }

  return null;
}

export function clonePagesSnapshot(pages: OcrPage[]): OcrPage[] {
  return pages.map((p) => ({
    page: p.page,
    lines: p.lines.map((l) => ({ ...l })),
  }));
}

export function hasPagesChanged(
  snapshot: OcrPage[] | null,
  current: OcrPage[]
): boolean {
  if (!snapshot) return false;
  return buildConfirmedTextFromPages(snapshot) !== buildConfirmedTextFromPages(current);
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildSamplePageSvgDataUrl(
  title: string,
  pageNumber: number,
  totalPages: number,
  lines: Array<{ text: string; blurry?: boolean }>
): string {
  const lineNodes = lines
    .map((line, i) => {
      const y = 132 + i * 44;
      const fill = line.blurry ? '#8B5E22' : '#1F2937';
      const bg = line.blurry
        ? `<rect x="44" y="${y - 24}" width="632" height="34" rx="4" fill="#FEF3C7" stroke="#D97706" stroke-dasharray="4 3" />`
        : '';
      const opacity = line.blurry ? '0.78' : '0.96';
      return `${bg}<text x="56" y="${y}" font-family="Georgia, serif" font-size="15.5" fill="${fill}" opacity="${opacity}">${escapeXml(line.text)}</text>`;
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="520" viewBox="0 0 720 520">
    <rect width="720" height="520" fill="#FCFBF8"/>
    <rect x="24" y="24" width="672" height="472" rx="6" fill="#FFFFFF" stroke="#E5E1D8" stroke-width="2"/>
    <text x="56" y="70" font-family="Georgia, serif" font-size="22" font-weight="bold" fill="#111827">${escapeXml(title)}</text>
    <text x="664" y="70" text-anchor="end" font-family="sans-serif" font-size="13" fill="#6B7280">Page ${pageNumber} of ${totalPages}</text>
    <line x1="56" y1="88" x2="664" y2="88" stroke="#E5E1D8" stroke-width="1.5"/>
    ${lineNodes}
    <text x="56" y="468" font-family="sans-serif" font-size="12" fill="#9CA3AF">Fictional scanned brief sample for OCR testing</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

interface SampleLineSpec {
  text: string;
  uncertain?: boolean;
  note?: string;
}

interface SamplePageSpec {
  page: number;
  lines: SampleLineSpec[];
}

export const SAMPLE_OCR_SPEC: SamplePageSpec[] = [
  {
    page: 1,
    lines: [
      { text: 'Client: Harborview Bakery (fictional sample)' },
      { text: 'We need a 5-page website with Home, Menu, Catering, About, Contact.' },
      { text: 'Include an online catering enquiry form for orders.' },
      {
        text: 'Estimated budget is around Rs. [unclear] including domain setup.',
        uncertain: true,
        note: 'Handwritten figure is smudged and cannot be read safely.',
      },
      { text: 'Customers should preferably see allergen labels on menu items.' },
    ],
  },
  {
    page: 2,
    lines: [
      { text: 'Brand photos and final menu copy arrive next Wednesday.' },
      {
        text: 'Target launch date is 18 [unclear] 2027 before spring fair.',
        uncertain: true,
        note: 'Month name is faded at the page fold.',
      },
      { text: 'Online payments are not needed for phase 1.' },
      { text: 'Owner approval is required on homepage before other pages.' },
    ],
  },
];

export const SAMPLE_OCR_PAGES: OcrPage[] = SAMPLE_OCR_SPEC.map((p) => ({
  page: p.page,
  lines: p.lines.map((line, idx) => ({
    id: `p${p.page}-l${idx + 1}`,
    text: line.text,
    originalText: line.text,
    uncertain: Boolean(line.uncertain),
    ...(line.note ? { note: line.note } : {}),
    edited: false,
  })),
}));

export function createSampleOcrDocument(): { file: OcrStoredFile; pages: OcrPage[] } {
  const totalPages = SAMPLE_OCR_SPEC.length;
  const samplePageDataUrls = SAMPLE_OCR_SPEC.map((pageSpec) =>
    buildSamplePageSvgDataUrl(
      'Harborview Bakery Brief',
      pageSpec.page,
      totalPages,
      pageSpec.lines.map((line) => ({
        text: line.text,
        blurry: Boolean(line.uncertain),
      }))
    )
  );

  return {
    file: {
      name: 'harborview-bakery-scan-sample.pdf',
      size: 284120,
      mimeType: 'application/pdf',
      dataUrl: samplePageDataUrls[0],
      pageCount: totalPages,
      isSample: true,
      samplePageDataUrls,
    },
    pages: clonePagesSnapshot(SAMPLE_OCR_PAGES),
  };
}
