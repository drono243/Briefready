import { inspectDocxZip } from '../lib/docxZip.ts';

interface DocxWorkerRequest {
  buffer: ArrayBuffer;
}

type DocxWorkerResponse =
  | { ok: true; rawText: string }
  | { ok: false; code: 'UNSUPPORTED' | 'DAMAGED' };

self.onmessage = async (event: MessageEvent<DocxWorkerRequest>) => {
  try {
    const buffer = event.data?.buffer;
    if (!(buffer instanceof ArrayBuffer)) {
      self.postMessage({ ok: false, code: 'DAMAGED' } satisfies DocxWorkerResponse);
      return;
    }

    const bytes = new Uint8Array(buffer);
    const zipCheck = inspectDocxZip(bytes);
    if (!zipCheck.hasWordDocumentXml) {
      self.postMessage({ ok: false, code: 'UNSUPPORTED' } satisfies DocxWorkerResponse);
      return;
    }

    const mammothMod = await import('mammoth');
    const mammoth = mammothMod.default ?? mammothMod;
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    const rawText = typeof result?.value === 'string' ? result.value : '';
    self.postMessage({ ok: true, rawText } satisfies DocxWorkerResponse);
  } catch (err) {
    const code =
      err instanceof Error && err.message === 'UNSUPPORTED' ? 'UNSUPPORTED' : 'DAMAGED';
    self.postMessage({ ok: false, code } satisfies DocxWorkerResponse);
  }
};
