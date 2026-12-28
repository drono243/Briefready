import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, ZoomIn, ZoomOut } from 'lucide-react';
import type { OcrStoredFile } from '../types/ocr.ts';

interface OcrDocumentViewerProps {
  file: OcrStoredFile;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function OcrDocumentViewer({
  file,
  currentPage,
  totalPages,
  onPageChange,
}: OcrDocumentViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const [pdfRenderError, setPdfRenderError] = useState<string | null>(null);
  const [pdfRendering, setPdfRendering] = useState(false);
  const [detectedPdfPages, setDetectedPdfPages] = useState<number>(file.pageCount || totalPages || 1);

  const isSample = Boolean(file.isSample && file.samplePageDataUrls && file.samplePageDataUrls.length > 0);
  const isPdf = !isSample && file.mimeType === 'application/pdf';
  const effectiveTotalPages = isSample
    ? Math.max(totalPages, file.samplePageDataUrls!.length)
    : isPdf
      ? Math.max(totalPages, detectedPdfPages)
      : 1;
  const clampedPage = Math.max(1, Math.min(currentPage, effectiveTotalPages));

  useEffect(() => {
    if (!isPdf) {
      setPdfRenderError(null);
      setPdfRendering(false);
      return;
    }

    let cancelled = false;
    let dedicatedWorker: Worker | null = null;
    let pdfWorker: { destroy?: () => void } | null = null;
    let loadingTask: { destroy?: () => void; promise: Promise<{ numPages: number; getPage: (n: number) => Promise<{ getViewport: (o: { scale: number }) => { width: number; height: number }; render: (o: { canvasContext: CanvasRenderingContext2D; canvas: HTMLCanvasElement; viewport: { width: number; height: number } }) => { promise: Promise<void>; cancel?: () => void } }> }> } | null = null;
    let renderTask: { promise: Promise<void>; cancel?: () => void } | null = null;

    const cleanup = () => {
      try {
        renderTask?.cancel?.();
      } catch {
        // Ignore render cancellation errors.
      }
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

    const renderPage = async () => {
      setPdfRendering(true);
      setPdfRenderError(null);
      try {
        const [pdfjsLib, workerUrlMod] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);
        if (cancelled) return;

        const bytes = dataUrlToBytes(file.dataUrl);
        dedicatedWorker = new Worker(workerUrlMod.default, { type: 'module' });
        const createdWorker = pdfjsLib.PDFWorker.create({ port: dedicatedWorker });
        pdfWorker = createdWorker;

        const docOptions = {
          data: bytes.slice(),
          worker: createdWorker,
          isEvalSupported: false,
          enableXfa: false,
          disableFontFace: true,
          useSystemFonts: false,
        } as Parameters<typeof pdfjsLib.getDocument>[0];

        const task = pdfjsLib.getDocument(docOptions);
        loadingTask = task as unknown as typeof loadingTask;
        const pdfDoc = await task.promise;
        if (cancelled) return;

        setDetectedPdfPages(pdfDoc.numPages);
        const safePageNum = Math.max(1, Math.min(clampedPage, pdfDoc.numPages));
        const page = await pdfDoc.getPage(safePageNum);
        if (cancelled) return;

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const scale = zoomed ? 1.8 : 1.25;
        const viewport = page.getViewport({ scale });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));

        const activeRender = page.render({ canvasContext: ctx, canvas, viewport });
        renderTask = activeRender;
        await activeRender.promise;
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : '';
        if (name === 'PasswordException') {
          setPdfRenderError('This PDF is password-protected and cannot be previewed.');
        } else {
          setPdfRenderError('Preview unavailable for this page. You can still review the extracted text.');
        }
      } finally {
        if (!cancelled) setPdfRendering(false);
        cleanup();
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [isPdf, file.dataUrl, clampedPage, zoomed]);

  const sampleSrc = isSample
    ? file.samplePageDataUrls![Math.min(clampedPage - 1, file.samplePageDataUrls!.length - 1)]
    : null;

  return (
    <div className="rounded-[20px] border border-line bg-surface-raised overflow-hidden flex flex-col min-w-0">
      <div className="px-4 py-3 border-b border-line bg-surface-sunk flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileText size={16} className="text-ink-3 shrink-0" aria-hidden="true" />
          <span className="text-[13px] leading-[18px] font-medium text-ink truncate" title={file.name}>
            {file.name}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
          {effectiveTotalPages > 1 && (
            <div className="inline-flex items-center gap-1 mr-1">
              <button
                type="button"
                aria-label="Previous page"
                disabled={clampedPage <= 1}
                onClick={() => onPageChange(clampedPage - 1)}
                className="w-8 h-8 rounded-full border border-line bg-surface text-ink inline-flex items-center justify-center cursor-pointer hover:border-line-strong disabled:opacity-40 disabled:cursor-default"
              >
                <ChevronLeft size={15} aria-hidden="true" />
              </button>
              <span className="text-[12px] leading-[16px] text-ink-2 tabular-nums px-1.5">
                {clampedPage} / {effectiveTotalPages}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={clampedPage >= effectiveTotalPages}
                onClick={() => onPageChange(clampedPage + 1)}
                className="w-8 h-8 rounded-full border border-line bg-surface text-ink inline-flex items-center justify-center cursor-pointer hover:border-line-strong disabled:opacity-40 disabled:cursor-default"
              >
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            aria-label={zoomed ? 'Fit document to panel' : 'Zoom in document'}
            onClick={() => setZoomed((z) => !z)}
            className="h-8 px-2.5 rounded-full border border-line bg-surface text-ink-2 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer hover:text-ink hover:border-line-strong"
          >
            {zoomed ? <ZoomOut size={14} aria-hidden="true" /> : <ZoomIn size={14} aria-hidden="true" />}
            <span>{zoomed ? 'Fit' : 'Zoom'}</span>
          </button>
        </div>
      </div>

      <div className="p-4 bg-surface-sunk/40 overflow-auto min-h-[320px] max-h-[640px] flex items-start justify-center">
        {isSample && sampleSrc ? (
          <img
            src={sampleSrc}
            alt={`Sample document page ${clampedPage} of ${effectiveTotalPages}`}
            className={`rounded-[10px] border border-line bg-surface transition-all duration-150 ${
              zoomed ? 'w-[140%] max-w-none' : 'w-full max-w-full h-auto'
            }`}
          />
        ) : isPdf ? (
          <div className="w-full flex flex-col items-center justify-center">
            {pdfRenderError ? (
              <div className="rounded-[12px] border border-line bg-surface p-6 text-center max-w-sm">
                <p className="text-[14px] leading-[21px] text-ink-2">{pdfRenderError}</p>
              </div>
            ) : (
              <div className="relative w-full flex justify-center">
                {pdfRendering && (
                  <p className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-surface border border-line text-[12px] text-ink-2">
                    Rendering page {clampedPage}...
                  </p>
                )}
                <canvas
                  ref={canvasRef}
                  aria-label={`PDF page ${clampedPage} preview`}
                  className={`rounded-[10px] border border-line bg-surface ${
                    zoomed ? 'max-w-none' : 'max-w-full h-auto'
                  }`}
                />
              </div>
            )}
          </div>
        ) : (
          <img
            src={file.dataUrl}
            alt={`Uploaded document ${file.name}`}
            className={`rounded-[10px] border border-line bg-surface ${
              zoomed ? 'w-[150%] max-w-none' : 'max-w-full h-auto object-contain'
            }`}
          />
        )}
      </div>
    </div>
  );
}
