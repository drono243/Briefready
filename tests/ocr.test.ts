import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { app } from '../server/app.ts';
import {
  MAX_OCR_FILE_BYTES,
  OcrExtractionPayloadSchema,
  buildConfirmedTextFromPages,
  clonePagesSnapshot,
  countEditedLines,
  countUncertainLines,
  createSampleOcrDocument,
  detectOcrFileType,
  findSourceLineForQuote,
  getNextUncertainLine,
  hasPagesChanged,
  isPdfEncryptedHeuristic,
  normalizeExtractedPages,
  validateOcrClientFileMeta,
  validateOcrFileBytes,
} from '../src/lib/ocrValidation.ts';
import { deserializeOcrState, serializeOcrState } from '../src/lib/ocrStore.ts';
import { getDocumentTitle, getRouteFromPathname } from '../src/lib/routeTransition.ts';
import type { OcrWorkspaceState } from '../src/types/ocr.ts';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok - ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL - ${name}`);
    console.error(err);
  }
}

function makeMinimalValidPdf(extra = ''): Uint8Array {
  const body = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog ${extra} >>\nendobj\ntrailer\n<< /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

function makeMinimalValidPng(): Uint8Array {
  // 8-byte PNG signature + valid IHDR chunk header + padding.
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00,
  ]);
}

function makeMinimalValidJpeg(): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
    0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
    0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
  ]);
}

async function runTests() {
  console.log('OCR tests');

  await test('1. clear scan: validates schema, normalizes lines, and maps exact quote to page/line', () => {
    const raw = {
      pages: [
        {
          page: 1,
          lines: [
            { text: 'Project: Nova Bakery Website', uncertain: false },
            { text: 'Budget is Rs. 45,000 including hosting setup.', uncertain: false },
            { text: 'Launch deadline is 15 March 2027.', uncertain: false },
          ],
        },
      ],
    };
    const parsed = OcrExtractionPayloadSchema.parse(raw);
    const pages = normalizeExtractedPages(parsed);
    assert.equal(pages.length, 1);
    assert.equal(pages[0].lines.length, 3);
    assert.equal(countUncertainLines(pages), 0);

    const confirmed = buildConfirmedTextFromPages(pages);
    assert.match(confirmed, /Budget is Rs\. 45,000/);

    const loc = findSourceLineForQuote(pages, 'Rs. 45,000 including hosting');
    assert.ok(loc);
    assert.equal(loc.page, 1);
    assert.equal(loc.lineNumber, 2);
  });

  await test('2. blurry scan: flags [unclear] lines, counts warnings, cycles Next warning, and supports edit/undo', () => {
    const sample = createSampleOcrDocument();
    assert.equal(sample.file.isSample, true);
    assert.equal(sample.pages.length, 2);
    assert.equal(countUncertainLines(sample.pages), 2);

    const w1 = getNextUncertainLine(sample.pages, null);
    assert.ok(w1);
    assert.equal(w1.page, 1);
    assert.equal(w1.lineId, 'p1-l4');

    const w2 = getNextUncertainLine(sample.pages, w1.lineId);
    assert.ok(w2);
    assert.equal(w2.page, 2);
    assert.equal(w2.lineId, 'p2-l2');

    // Wrap around back to first warning.
    const w3 = getNextUncertainLine(sample.pages, w2.lineId);
    assert.ok(w3);
    assert.equal(w3.page, 1);
    assert.equal(w3.lineId, 'p1-l4');

    // Edit line and verify edited count + outdated detection.
    const edited = clonePagesSnapshot(sample.pages);
    edited[0].lines[3].text = 'Estimated budget is Rs. 40,000 including domain setup.';
    edited[0].lines[3].edited = true;
    edited[0].lines[3].uncertain = false;
    assert.equal(countEditedLines(edited), 1);
    assert.equal(countUncertainLines(edited), 1);
    assert.equal(hasPagesChanged(sample.pages, edited), true);

    // Undo restores original text and clears edited flag.
    edited[0].lines[3].text = edited[0].lines[3].originalText;
    edited[0].lines[3].edited = false;
    edited[0].lines[3].uncertain = true;
    assert.equal(countEditedLines(edited), 0);
    assert.equal(hasPagesChanged(sample.pages, edited), false);
  });

  await test('3. multi-page PDF: validates magic bytes and locates quotes on page 2', () => {
    const pdfBytes = makeMinimalValidPdf();
    assert.equal(detectOcrFileType(pdfBytes), 'pdf');
    assert.equal(validateOcrFileBytes(pdfBytes, 'brief.pdf').ok, true);

    const pages = normalizeExtractedPages({
      pages: [
        { page: 1, lines: [{ text: 'Cover page: Client Brief', uncertain: false }] },
        {
          page: 2,
          lines: [
            { text: 'Section 1: Deliverables', uncertain: false },
            { text: 'Deliver mobile-first landing page and booking form.', uncertain: false },
          ],
        },
      ],
    });
    const loc = findSourceLineForQuote(pages, 'booking form');
    assert.ok(loc);
    assert.equal(loc.page, 2);
    assert.equal(loc.lineNumber, 2);
  });

  await test('4. file validation: rejects wrong type, empty, oversized, corrupt, and password-protected files', () => {
    // Empty
    assert.equal(validateOcrFileBytes(new Uint8Array(0), 'empty.pdf').errorCode, 'EMPTY');
    assert.equal(validateOcrClientFileMeta({ name: 'empty.pdf', size: 0, type: 'application/pdf' }).errorCode, 'EMPTY');

    // Oversized (> 3 MB)
    assert.equal(MAX_OCR_FILE_BYTES, 3 * 1024 * 1024);
    const oversized = new Uint8Array(MAX_OCR_FILE_BYTES + 1);
    assert.equal(validateOcrFileBytes(oversized, 'huge.pdf').errorCode, 'TOO_LARGE');
    assert.equal(
      validateOcrClientFileMeta({ name: 'huge.png', size: MAX_OCR_FILE_BYTES + 100, type: 'image/png' }).errorCode,
      'TOO_LARGE'
    );

    // Wrong file type (.exe / .txt)
    const textBytes = new TextEncoder().encode('hello world not a pdf');
    assert.equal(validateOcrFileBytes(textBytes, 'notes.txt').errorCode, 'UNSUPPORTED_TYPE');
    assert.equal(
      validateOcrClientFileMeta({ name: 'malware.exe', size: 120, type: 'application/octet-stream' }).errorCode,
      'UNSUPPORTED_TYPE'
    );

    // Spoofed extension (.pdf with plain text bytes) -> CORRUPT
    assert.equal(validateOcrFileBytes(textBytes, 'fake.pdf').errorCode, 'CORRUPT');

    // Corrupt PDF (header only, truncated)
    const truncatedPdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj');
    assert.equal(validateOcrFileBytes(truncatedPdf, 'broken.pdf').errorCode, 'CORRUPT');

    // Password-protected PDF (/Encrypt dictionary)
    const encryptedPdf = makeMinimalValidPdf('/Encrypt 12 0 R');
    assert.equal(isPdfEncryptedHeuristic(encryptedPdf), true);
    assert.equal(validateOcrFileBytes(encryptedPdf, 'locked.pdf').errorCode, 'PASSWORD_PROTECTED');

    // Valid PNG and JPEG pass
    assert.equal(validateOcrFileBytes(makeMinimalValidPng(), 'scan.png').ok, true);
    assert.equal(validateOcrFileBytes(makeMinimalValidJpeg(), 'photo.jpg').ok, true);
  });

  await test('5. blank page: preserves empty page cleanly and builds empty confirmed text', () => {
    const pages = normalizeExtractedPages({
      pages: [{ page: 1, lines: [] }],
    });
    assert.equal(pages.length, 1);
    assert.equal(pages[0].lines.length, 0);
    assert.equal(buildConfirmedTextFromPages(pages), '');
    assert.equal(countUncertainLines(pages), 0);
  });

  await test('6. refresh persistence: serializes and deserializes file, edits, confirmed text, and outdated state', () => {
    const sample = createSampleOcrDocument();
    const state: OcrWorkspaceState = {
      version: 1,
      step: 'analyse',
      file: sample.file,
      pages: sample.pages,
      modelUsed: 'gemini-helium',
      confirmedText: buildConfirmedTextFromPages(sample.pages),
      confirmedPagesSnapshot: clonePagesSnapshot(sample.pages),
      review: {
        requestText: buildConfirmedTextFromPages(sample.pages),
        items: [],
        questions: [],
        conflicts: [],
        partial: false,
      },
      resultsOutdated: true,
      updatedAt: Date.now(),
    };

    const json = serializeOcrState(state);
    const restored = deserializeOcrState(json);
    assert.ok(restored);
    assert.equal(restored.step, 'analyse');
    assert.equal(restored.file?.name, sample.file.name);
    assert.equal(restored.pages.length, 2);
    assert.equal(restored.resultsOutdated, true);
    assert.equal(restored.confirmedText, state.confirmedText);
    assert.equal(deserializeOcrState('not valid json'), null);
  });

  await test('7. sample accuracy parity: every extracted line matches the rendered sample SVG word for word', () => {
    const sample = createSampleOcrDocument();
    const urls = sample.file.samplePageDataUrls ?? [];
    assert.equal(urls.length, sample.pages.length);

    for (let pIdx = 0; pIdx < sample.pages.length; pIdx++) {
      const page = sample.pages[pIdx];
      const svg = decodeURIComponent(urls[pIdx].replace(/^data:image\/svg\+xml;charset=utf-8,/, ''));
      const textMatches = Array.from(svg.matchAll(/<text[^>]*>([^<]+)<\/text>/g)).map((m) =>
        m[1]
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
      );
      // Skip header title, page counter, and footer caption; compare every body line exactly.
      const bodyLines = textMatches.slice(2, -1);
      assert.deepEqual(
        page.lines.map((l) => l.text),
        bodyLines,
        `Page ${page.page} extracted text must match SVG text verbatim`
      );
    }
    // Verify previously mismatched phrases match verbatim.
    const page2Text = sample.pages[1].lines.map((l) => l.text).join('\n');
    assert.ok(page2Text.includes('arrive next Wednesday.'));
    assert.ok(!page2Text.includes('will be shared'));
    assert.ok(page2Text.includes('before spring fair.'));
    assert.ok(!page2Text.includes('spring wedding fair'));
  });

  await test('7b. routing: separate /scan page is removed', () => {
    assert.equal(getRouteFromPathname('/scan'), 'not-found');
    assert.equal(getDocumentTitle('tool'), 'BriefReady - Read the request before you reply');
  });

  await test('8. /api/ocr HTTP guardrails: rejects wrong Content-Type, invalid origin, bad payload, encrypted PDF, and spoofed bytes', async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      // Non-JSON Content-Type -> 415
      const r415 = await fetch(`${baseUrl}/api/ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: 'hello',
      });
      assert.equal(r415.status, 415);

      // Invalid cross-origin -> 403
      const r403 = await fetch(`${baseUrl}/api/ocr`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil.example',
        },
        body: JSON.stringify({}),
      });
      assert.equal(r403.status, 403);

      // Invalid schema -> 400
      const r400 = await fetch(`${baseUrl}/api/ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wrong: true }),
      });
      assert.equal(r400.status, 400);

      // Spoofed file bytes -> 400 CORRUPT
      const fakePdfB64 = Buffer.from('plain text disguised as pdf').toString('base64');
      const rSpoof = await fetch(`${baseUrl}/api/ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'spoof.pdf',
          mimeType: 'application/pdf',
          dataBase64: fakePdfB64,
        }),
      });
      assert.equal(rSpoof.status, 400);
      const spoofBody = (await rSpoof.json()) as { code?: string };
      assert.equal(spoofBody.code, 'CORRUPT');

      // Password-protected PDF -> 422 PASSWORD_PROTECTED
      const encB64 = Buffer.from(makeMinimalValidPdf('/Encrypt 9 0 R')).toString('base64');
      const rEnc = await fetch(`${baseUrl}/api/ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'secret.pdf',
          mimeType: 'application/pdf',
          dataBase64: encB64,
        }),
      });
      assert.equal(rEnc.status, 422);
      const encBody = (await rEnc.json()) as { code?: string };
      assert.equal(encBody.code, 'PASSWORD_PROTECTED');

      // Oversized body (> 4.2 MB JSON) -> 413 TOO_LARGE with 3 MB message
      const bigBody = JSON.stringify({
        fileName: 'huge.png',
        mimeType: 'image/png',
        dataBase64: 'A'.repeat(4_500_000),
      });
      const r413 = await fetch(`${baseUrl}/api/ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bigBody,
      });
      assert.equal(r413.status, 413);
      const body413 = (await r413.json()) as { code?: string; error?: string };
      assert.equal(body413.code, 'TOO_LARGE');
      assert.match(body413.error ?? '', /3 MB/);

      // Client handles 413 cleanly without relying on JSON body
      const ocrClientSrc = fs.readFileSync(path.resolve('src/lib/ocrClient.ts'), 'utf8');
      assert.match(ocrClientSrc, /response\.status === 413/);
      assert.match(ocrClientSrc, /OCR_FILE_ERROR_MESSAGES\.TOO_LARGE/);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });

  console.log(`\nOCR test summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void runTests();
