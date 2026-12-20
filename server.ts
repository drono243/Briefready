import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ALLOWED_MIME_TYPES,
  MAX_REQUEST_LENGTH,
  MIN_REQUEST_LENGTH,
} from './src/types/review.ts';
import {
  analyzeDocumentWithGemini,
  askDocumentQuestion,
  checkGeminiHealth,
  getFileModelName,
  getReviewModelName,
  runReviewPipeline,
} from './server/gemini.ts';
import { checkRateLimit } from './server/rateLimit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB decoded
const VALID_MIME_SET = new Set(Object.values(ALLOWED_MIME_TYPES));

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '16mb' }));

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw || 'document');
  return base.replace(/[^\w.\- ()]/g, '_').slice(0, 120) || 'document';
}

function isValidBase64(data: string): boolean {
  if (!data || typeof data !== 'string') return false;
  return /^[A-Za-z0-9+/=\r\n]+$/.test(data);
}

app.get('/api/config', (_req: Request, res: Response) => {
  res.json({
    reviewModel: getReviewModelName(),
    fileModel: getFileModelName(),
  });
});

app.get('/api/health', async (_req: Request, res: Response) => {
  const health = await checkGeminiHealth();
  res.status(health.ok ? 200 : 503).json(health);
});

app.post('/api/review', async (req: Request, res: Response) => {
  const rate = checkRateLimit(getClientIp(req));
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Too many requests in one minute. Please wait ${rate.retryAfterSeconds} seconds and try again.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: rate.retryAfterSeconds,
    });
    return;
  }

  const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
  const text = rawText.trim();

  if (!text) {
    res.status(400).json({
      error: 'Paste a client request before starting the review.',
      code: 'EMPTY',
    });
    return;
  }

  if (text.length < MIN_REQUEST_LENGTH) {
    res.status(400).json({
      error: `Add a little more context. Requests must be at least ${MIN_REQUEST_LENGTH} characters (currently ${text.length}).`,
      code: 'TOO_SHORT',
    });
    return;
  }

  if (text.length > MAX_REQUEST_LENGTH) {
    res.status(400).json({
      error: `Shorten the request to ${MAX_REQUEST_LENGTH} characters or fewer (currently ${text.length}).`,
      code: 'TOO_LONG',
    });
    return;
  }

  try {
    const result = await runReviewPipeline(text);
    res.json(result);
  } catch (err) {
    console.error('[BriefReady] Unexpected /api/review error:', err);
    res.status(500).json({
      error: 'Could not review this request right now. Please try again.',
      code: 'SERVER_ERROR',
    });
  }
});

app.post('/api/analyze-file', async (req: Request, res: Response) => {
  const rate = checkRateLimit(getClientIp(req));
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Too many requests in one minute. Please wait ${rate.retryAfterSeconds} seconds and try again.`,
      code: 'RATE_LIMITED',
    });
    return;
  }

  const fileName = sanitizeFileName(String(req.body?.fileName ?? ''));
  const mimeType = String(req.body?.mimeType ?? '').trim();
  const base64Data = String(req.body?.data ?? '').replace(/\s+/g, '');

  if (!VALID_MIME_SET.has(mimeType)) {
    res.status(400).json({
      error: 'Upload a PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) file.',
      code: 'UNSUPPORTED_FILE_TYPE',
    });
    return;
  }

  if (!isValidBase64(base64Data)) {
    res.status(400).json({
      error: 'The uploaded file could not be read. Try selecting it again.',
      code: 'INVALID_FILE',
    });
    return;
  }

  const estimatedBytes = Math.floor((base64Data.length * 3) / 4);
  if (estimatedBytes > MAX_UPLOAD_BYTES) {
    res.status(400).json({
      error: 'Choose a file smaller than 10 MB.',
      code: 'FILE_TOO_LARGE',
    });
    return;
  }

  try {
    const analysis = await analyzeDocumentWithGemini({
      fileName,
      mimeType,
      base64Data,
    });
    res.json(analysis);
  } catch (err) {
    console.error('[BriefReady] /api/analyze-file error:', err);
    res.status(502).json({
      error:
        'Could not read this document right now. PDF files are supported most reliably; you can also paste the request text directly.',
      code: 'FILE_ANALYSIS_FAILED',
    });
  }
});

app.post('/api/ask-file', async (req: Request, res: Response) => {
  const rate = checkRateLimit(getClientIp(req));
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Too many requests in one minute. Please wait ${rate.retryAfterSeconds} seconds and try again.`,
      code: 'RATE_LIMITED',
    });
    return;
  }

  const fileName = sanitizeFileName(String(req.body?.fileName ?? ''));
  const mimeType = String(req.body?.mimeType ?? '').trim();
  const base64Data = String(req.body?.data ?? '').replace(/\s+/g, '');
  const question = String(req.body?.question ?? '').trim();

  if (!VALID_MIME_SET.has(mimeType) || !isValidBase64(base64Data)) {
    res.status(400).json({
      error: 'Attach a valid PDF, Word, Excel, or PowerPoint file before asking a question.',
      code: 'INVALID_FILE',
    });
    return;
  }

  if (question.length < 3 || question.length > 500) {
    res.status(400).json({
      error: 'Enter a question between 3 and 500 characters.',
      code: 'INVALID_QUESTION',
    });
    return;
  }

  try {
    const answer = await askDocumentQuestion({
      fileName,
      mimeType,
      base64Data,
      question,
    });
    res.json(answer);
  } catch (err) {
    console.error('[BriefReady] /api/ask-file error:', err);
    res.status(502).json({
      error: 'Could not answer that question from the file right now. Please try again.',
      code: 'FILE_QA_FAILED',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BriefReady server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BriefReady server:', err);
  process.exit(1);
});
