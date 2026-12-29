import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  MAX_REPLIES,
  MAX_REPLY_CHARS,
  MAX_REQUEST_CHARS,
  MAX_SCOPE_CHECK_CHARS,
  MIN_REQUEST_LENGTH,
} from '../src/types/review.ts';
import {
  FeedbackRequestBodySchema,
  FollowupRequestBodySchema,
  ReviewRequestBodySchema,
  ScopeCheckRequestBodySchema,
  sanitizePlainText,
} from '../src/lib/schemas.ts';
import {
  DelimiterCollisionError,
  OcrPipelineError,
  TranscribePipelineError,
  checkGeminiHealth,
  getFileModelName,
  getReviewModelName,
  runFollowupPipeline,
  runOcrPipeline,
  runReviewPipeline,
  runScopeCheckPipeline,
  runTranscribePipeline,
  warnIfGeminiKeyMissing,
} from './gemini.ts';
import {
  OcrRequestBodySchema,
  validateOcrFileBytes,
} from '../src/lib/ocrValidation.ts';
import {
  MeetingTranscribeBodySchema,
  isWavBufferSilent,
  validateMeetingAudioBytes,
} from '../src/lib/meetingValidation.ts';
import {
  acquireReviewLimit,
  checkFeedbackRateLimit,
  checkHealthRateLimit,
  hashClientIp,
} from './rateLimit.ts';
import { getTelemetryCspOrigins, reportServerError } from './monitoring.ts';

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Log one clear line at startup if GEMINI_API_KEY is missing (never logs the key).
warnIfGeminiKeyMissing();

// Strict Content-Security-Policy applied in production only so the AI Studio preview iframe works.
// Note: script-src contains NO 'unsafe-inline'. React inline style attributes require style-src-attr 'unsafe-inline'.
// @paper-design/shaders injects one runtime <style data-paper-shader> element allowed strictly by SHA-256 hash.
const TELEMETRY_CONNECT_ORIGINS = getTelemetryCspOrigins();
const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'sha256-03H/EKQ3LJuQsQVJzaVxXiTovqZXv4fPdrGh2+TOZOc='",
  "style-src-attr 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "media-src 'self' blob: data:",
  ["connect-src 'self'", ...TELEMETRY_CONNECT_ORIGINS].join(' '),
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

const VALID_HOST_PATTERN = /^(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i;

function normalizeAllowedEntry(raw: string): { origin?: string; host?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return { origin: parsed.origin, host: parsed.host.toLowerCase() };
    }
  } catch {
    // Allow bare hostnames such as VERCEL_URL / VERCEL_PROJECT_PRODUCTION_URL.
  }
  const bareHost = trimmed.replace(/\/+$/, '').toLowerCase();
  if (VALID_HOST_PATTERN.test(bareHost)) {
    return { origin: `https://${bareHost}`, host: bareHost };
  }
  return {};
}

function getAllowedOriginsAndHosts(): { origins: Set<string>; hosts: Set<string> } {
  const origins = new Set<string>();
  const hosts = new Set<string>();
  const candidates = [
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
    process.env.APP_URL ?? '',
    process.env.VERCEL_URL ?? '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? '',
  ];
  for (const part of candidates) {
    const normalized = normalizeAllowedEntry(part);
    if (normalized.origin) origins.add(normalized.origin);
    if (normalized.host) hosts.add(normalized.host);
  }
  return { origins, hosts };
}

export interface ApiRequest extends Request {
  requestId?: string;
  startTimeMs?: number;
}

function getClientIp(req: Request): string {
  // Express resolves req.ip using `trust proxy: 1` (exact single proxy hop).
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isOriginAllowed(originHeader: string, req: Request): boolean {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(originHeader);
  } catch {
    return false;
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return false;
  }

  const parsedOrigin = parsedUrl.origin;
  const parsedHost = parsedUrl.host.toLowerCase();

  const { origins: extraOrigins, hosts: extraHosts } = getAllowedOriginsAndHosts();
  if (extraOrigins.has(parsedOrigin) || extraHosts.has(parsedHost)) {
    return true;
  }

  const candidateHosts = new Set<string>();
  const host = req.get('host')?.trim().toLowerCase();
  if (host && VALID_HOST_PATTERN.test(host)) {
    candidateHosts.add(host);
  }
  // Behind a single trusted reverse proxy (`trust proxy: 1`), Host may be rewritten
  // to the upstream address while X-Forwarded-Host carries the public host.
  const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
  if (forwardedHost && VALID_HOST_PATTERN.test(forwardedHost)) {
    candidateHosts.add(forwardedHost);
  }

  if (candidateHosts.size === 0) return false;

  // Allow the request host itself (comparing Origin host with x-forwarded-host or host).
  if (candidateHosts.has(parsedHost)) {
    return true;
  }

  return false;
}

function timingSafeTokenMatch(expected: string, provided: string): boolean {
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  const providedDigest = crypto.createHash('sha256').update(provided, 'utf8').digest();
  return crypto.timingSafeEqual(expectedDigest, providedDigest);
}

function logApiEvent(params: {
  requestId: string;
  route: string;
  status: number;
  durationMs: number;
  inputLength: number;
  ipHash: string;
  errorClass?: string;
}): void {
  const entry: Record<string, string | number> = {
    requestId: params.requestId,
    route: params.route,
    status: params.status,
    durationMs: params.durationMs,
    inputLength: params.inputLength,
    ipHash: params.ipHash,
  };
  if (params.errorClass) {
    entry.errorClass = params.errorClass;
  }
  console.log(JSON.stringify(entry));
}

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Production-only security headers so the AI Studio preview iframe continues to render.
if (IS_PRODUCTION) {
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Content-Security-Policy', PRODUCTION_CSP);
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()'
    );
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    next();
  });
}

// Attach request id, no-store cache policy, Origin check, and OPTIONS handling on all /api routes.
app.use('/api', (req: ApiRequest, res: Response, next: NextFunction) => {
  const requestId = crypto.randomUUID();
  req.requestId = requestId;
  req.startTimeMs = Date.now();
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('Cache-Control', 'no-store');

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim() !== '') {
    if (!isOriginAllowed(origin.trim(), req)) {
      logApiEvent({
        requestId,
        route: `${req.baseUrl}${req.path}`,
        status: 403,
        durationMs: 0,
        inputLength: 0,
        ipHash: hashClientIp(getClientIp(req)),
        errorClass: 'OriginForbiddenError',
      });
      res.status(403).json({
        error: 'Origin not allowed.',
        code: 'ORIGIN_FORBIDDEN',
        requestId,
      });
      return;
    }
  }

  // Answer preflight OPTIONS with no permissive CORS headers.
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
});

// Enforce JSON Content-Type strictly on mutating POST routes before body parsing.
for (const apiPath of ['/api/review', '/api/followup', '/api/scope-check', '/api/feedback', '/api/ocr', '/api/transcribe'] as const) {
  app.use(apiPath, (req: ApiRequest, res: Response, next: NextFunction) => {
    if (req.method === 'POST') {
      const contentType = req.headers['content-type'] ?? '';
      const mediaType = contentType.split(';')[0]?.trim().toLowerCase();
      if (mediaType !== 'application/json') {
        const requestId = req.requestId ?? crypto.randomUUID();
        logApiEvent({
          requestId,
          route: apiPath,
          status: 415,
          durationMs: Date.now() - (req.startTimeMs ?? Date.now()),
          inputLength: 0,
          ipHash: hashClientIp(getClientIp(req)),
          errorClass: 'UnsupportedMediaTypeError',
        });
        res.status(415).json({
          error: 'Content-Type must be application/json.',
          code: 'UNSUPPORTED_MEDIA_TYPE',
          requestId,
        });
        return;
      }
    }
    next();
  });
}

// Allow up to 4.2 MB strictly on /api/transcribe (3 MB audio base64 is ~4.00 MB, safely below Vercel's 4.5 MB limit).
app.use('/api/transcribe', express.json({ limit: '4.2mb', strict: true }));

// Allow up to 4.2 MB strictly on /api/ocr (3 MB binary file base64 is ~4.00 MB, safely below Vercel's 4.5 MB limit).
app.use('/api/ocr', express.json({ limit: '4.2mb', strict: true }));

// Allow up to 128 KB strictly on /api/followup (original + up to 6 replies + new reply + 60 compact items).
app.use('/api/followup', express.json({ limit: '128kb', strict: true }));

// Strictly cap JSON payloads at 64 KB on all other routes including /api/review.
app.use(express.json({ limit: '64kb', strict: true }));

// Catch body-parser errors (413 oversized, 400 malformed JSON) cleanly with no stack traces.
app.use(
  (
    err: { status?: number; statusCode?: number; type?: string; name?: string },
    req: ApiRequest,
    res: Response,
    next: NextFunction
  ) => {
    if (!err) {
      next();
      return;
    }
    const requestId = req.requestId ?? crypto.randomUUID();
    const ipHash = hashClientIp(getClientIp(req));
    const durationMs = Date.now() - (req.startTimeMs ?? Date.now());

    if (err.type === 'entity.too.large' || err.status === 413) {
      logApiEvent({
        requestId,
        route: req.path,
        status: 413,
        durationMs,
        inputLength: 0,
        ipHash,
        errorClass: 'PayloadTooLargeError',
      });
      const isOcrRoute = req.originalUrl.startsWith('/api/ocr');
      const isTranscribeRoute = req.originalUrl.startsWith('/api/transcribe');
      res.status(413).json({
        error: isTranscribeRoute
          ? 'This file is larger than 3 MB. Please upload a shorter or compressed recording.'
          : isOcrRoute
            ? 'This file is larger than 3 MB. Please upload a smaller PDF, JPG, or PNG.'
            : `Request body is too large. Shorten the request to ${MAX_REQUEST_CHARS.toLocaleString('en-US')} characters or fewer.`,
        code: isOcrRoute || isTranscribeRoute ? 'TOO_LARGE' : 'BODY_TOO_LARGE',
        requestId,
      });
      return;
    }

    if (err.type === 'entity.parse.failed' || err instanceof SyntaxError || err.status === 400) {
      logApiEvent({
        requestId,
        route: req.path,
        status: 400,
        durationMs,
        inputLength: 0,
        ipHash,
        errorClass: 'InvalidJsonError',
      });
      res.status(400).json({
        error: 'Request body must be valid JSON.',
        code: 'INVALID_JSON',
        requestId,
      });
      return;
    }

    const errorClass = err.name || 'InternalError';
    logApiEvent({
      requestId,
      route: req.path,
      status: 500,
      durationMs,
      inputLength: 0,
      ipHash,
      errorClass,
    });
    reportServerError({ requestId, route: req.path, errorClass, status: 500 });
    res.status(500).json({
      error: 'Could not process this request right now. Please try again.',
      code: 'SERVER_ERROR',
      requestId,
    });
  }
);

app.get('/api/config', (req: ApiRequest, res: Response) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  logApiEvent({
    requestId,
    route: '/api/config',
    status: 200,
    durationMs: Date.now() - (req.startTimeMs ?? Date.now()),
    inputLength: 0,
    ipHash: hashClientIp(getClientIp(req)),
  });
  res.json({
    reviewModel: getReviewModelName(),
    fileModel: getFileModelName(),
  });
});

// Temporary diagnostic endpoint: returns 404 unless DIAG_TOKEN is configured,
// and requires matching x-diag-token header. Returns minimal non-secret status only.
app.get('/api/diag', (req: ApiRequest, res: Response) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  const diagToken = process.env.DIAG_TOKEN?.trim();
  if (!diagToken) {
    res.status(404).json({
      error: 'Not found.',
      code: 'NOT_FOUND',
      requestId,
    });
    return;
  }

  const provided = req.get('x-diag-token')?.trim() ?? '';
  if (!provided || !timingSafeTokenMatch(diagToken, provided)) {
    logApiEvent({
      requestId,
      route: '/api/diag',
      status: 403,
      durationMs: Date.now() - (req.startTimeMs ?? Date.now()),
      inputLength: 0,
      ipHash: hashClientIp(getClientIp(req)),
      errorClass: 'DiagForbiddenError',
    });
    res.status(403).json({
      error: 'Forbidden.',
      code: 'FORBIDDEN',
      requestId,
    });
    return;
  }

  res.json({
    keyPresent: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: getReviewModelName(),
    nodeVersion: process.version,
    region: process.env.VERCEL_REGION || process.env.K_SERVICE || process.env.AWS_REGION || null,
  });
});

app.get('/api/health', async (req: ApiRequest, res: Response) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  const ip = getClientIp(req);
  const ipHash = hashClientIp(ip);
  const rate = checkHealthRateLimit(ip);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    logApiEvent({
      requestId,
      route: '/api/health',
      status: 429,
      durationMs: Date.now() - (req.startTimeMs ?? Date.now()),
      inputLength: 0,
      ipHash,
      errorClass: 'RateLimitError',
    });
    res.status(429).json({
      ok: false,
      requestId,
    });
    return;
  }

  const health = await checkGeminiHealth();
  const status = health.ok ? 200 : 503;
  logApiEvent({
    requestId,
    route: '/api/health',
    status,
    durationMs: Date.now() - (req.startTimeMs ?? Date.now()),
    inputLength: 0,
    ipHash,
    errorClass: health.ok ? undefined : 'HealthCheckError',
  });

  if (IS_PRODUCTION) {
    res.status(status).json({ ok: health.ok });
    return;
  }
  res.status(status).json(health);
});

app.post('/api/review', async (req: ApiRequest, res: Response) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  const startMs = req.startTimeMs ?? Date.now();
  const ip = getClientIp(req);
  const ipHash = hashClientIp(ip);

  // Strict schema check before touching rate-limit quota on obviously malformed requests.
  const parsedBody = ReviewRequestBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    logApiEvent({
      requestId,
      route: '/api/review',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength: 0,
      ipHash,
      errorClass: 'SchemaValidationError',
    });
    res.status(400).json({
      error: 'Request must contain only a text field.',
      code: 'INVALID_BODY',
      requestId,
    });
    return;
  }

  const text = sanitizePlainText(parsedBody.data.text).trim();
  const inputLength = text.length;

  if (!text) {
    logApiEvent({
      requestId,
      route: '/api/review',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength: 0,
      ipHash,
      errorClass: 'EmptyInputError',
    });
    res.status(400).json({
      error: 'Paste a client request before starting the review.',
      code: 'EMPTY',
      requestId,
    });
    return;
  }

  if (text.length < MIN_REQUEST_LENGTH) {
    logApiEvent({
      requestId,
      route: '/api/review',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass: 'TooShortError',
    });
    res.status(400).json({
      error: `Add a little more context. Requests must be at least ${MIN_REQUEST_LENGTH} characters (currently ${text.length}).`,
      code: 'TOO_SHORT',
      requestId,
    });
    return;
  }

  if (text.length > MAX_REQUEST_CHARS) {
    logApiEvent({
      requestId,
      route: '/api/review',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass: 'TooLongError',
    });
    res.status(400).json({
      error: `Shorten the request to ${MAX_REQUEST_CHARS.toLocaleString('en-US')} characters or fewer (currently ${text.length.toLocaleString('en-US')}).`,
      code: 'TOO_LONG',
      requestId,
    });
    return;
  }

  const { decision, release } = acquireReviewLimit(ip);
  if (!decision.allowed) {
    res.setHeader('Retry-After', String(decision.retryAfterSeconds));
    const isDaily = decision.code === 'DAILY_LIMIT';
    logApiEvent({
      requestId,
      route: '/api/review',
      status: 429,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass: isDaily ? 'DailyCapError' : 'RateLimitError',
    });
    res.status(429).json({
      error: isDaily
        ? 'The review service has reached its daily limit. Please try again later.'
        : `Too many reviews right now. Please try again in ${decision.retryAfterSeconds} seconds.`,
      code: decision.code,
      retryAfterSeconds: decision.retryAfterSeconds,
      requestId,
    });
    return;
  }

  try {
    const result = await runReviewPipeline(text);
    logApiEvent({
      requestId,
      route: '/api/review',
      status: 200,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof DelimiterCollisionError) {
      logApiEvent({
        requestId,
        route: '/api/review',
        status: 400,
        durationMs: Date.now() - startMs,
        inputLength,
        ipHash,
        errorClass: err.name,
      });
      res.status(400).json({
        error: 'This request contains a reserved marker and could not be reviewed.',
        code: 'INVALID_INPUT',
        requestId,
      });
      return;
    }

    const errorClass = err instanceof Error ? err.name : 'UnknownError';
    logApiEvent({
      requestId,
      route: '/api/review',
      status: 500,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass,
    });
    reportServerError({ requestId, route: '/api/review', errorClass, status: 500 });
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Could not review this request right now. Please try again.',
        code: 'SERVER_ERROR',
        requestId,
      });
    }
  } finally {
    release();
  }
});

app.post('/api/followup', async (req: ApiRequest, res: Response) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  const startMs = req.startTimeMs ?? Date.now();
  const ip = getClientIp(req);
  const ipHash = hashClientIp(ip);

  const parsedBody = FollowupRequestBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    logApiEvent({
      requestId,
      route: '/api/followup',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength: 0,
      ipHash,
      errorClass: 'SchemaValidationError',
    });
    res.status(400).json({
      error: 'Follow-up payload is invalid.',
      code: 'INVALID_BODY',
      requestId,
    });
    return;
  }

  const originalText = sanitizePlainText(parsedBody.data.originalText).trim();
  const newText = sanitizePlainText(parsedBody.data.newText).trim();
  const replies = parsedBody.data.replies.map((r) => sanitizePlainText(r).trim());
  const items = parsedBody.data.items.map((item) => ({
    ...item,
    label: sanitizePlainText(item.label).trim(),
    quote: item.quote !== null ? sanitizePlainText(item.quote).trim() || null : null,
  }));
  const inputLength = newText.length;

  if (!newText) {
    logApiEvent({
      requestId,
      route: '/api/followup',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength: 0,
      ipHash,
      errorClass: 'EmptyInputError',
    });
    res.status(400).json({
      error: 'Paste the client reply before comparing it with the brief.',
      code: 'EMPTY',
      requestId,
    });
    return;
  }

  if (newText.length > MAX_REPLY_CHARS) {
    logApiEvent({
      requestId,
      route: '/api/followup',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass: 'TooLongError',
    });
    res.status(400).json({
      error: `Shorten the reply to ${MAX_REPLY_CHARS.toLocaleString('en-US')} characters or fewer (currently ${newText.length.toLocaleString('en-US')}).`,
      code: 'TOO_LONG',
      requestId,
    });
    return;
  }

  if (replies.length >= MAX_REPLIES) {
    logApiEvent({
      requestId,
      route: '/api/followup',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass: 'TooManyRepliesError',
    });
    res.status(400).json({
      error: `You can add up to ${MAX_REPLIES} client replies per request.`,
      code: 'TOO_MANY_REPLIES',
      requestId,
    });
    return;
  }

  if (
    originalText.length > MAX_REQUEST_CHARS ||
    replies.some((r) => r.length > MAX_REPLY_CHARS)
  ) {
    logApiEvent({
      requestId,
      route: '/api/followup',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass: 'TooLongError',
    });
    res.status(400).json({
      error: 'One of the previous messages exceeds the character limit.',
      code: 'TOO_LONG',
      requestId,
    });
    return;
  }

  // Count rate limits per 6,000 characters across the full comparison payload.
  const totalChars =
    originalText.length + newText.length + replies.reduce((sum, r) => sum + r.length, 0);
  const rateUnits = Math.max(1, Math.ceil(totalChars / MAX_REPLY_CHARS));

  const { decision, release } = acquireReviewLimit(ip, rateUnits);
  if (!decision.allowed) {
    res.setHeader('Retry-After', String(decision.retryAfterSeconds));
    const isDaily = decision.code === 'DAILY_LIMIT';
    logApiEvent({
      requestId,
      route: '/api/followup',
      status: 429,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass: isDaily ? 'DailyCapError' : 'RateLimitError',
    });
    res.status(429).json({
      error: isDaily
        ? 'The review service has reached its daily limit. Please try again later.'
        : `Too many reviews right now. Please try again in ${decision.retryAfterSeconds} seconds.`,
      code: decision.code,
      retryAfterSeconds: decision.retryAfterSeconds,
      requestId,
    });
    return;
  }

  const nextSourceId = `reply-${replies.length + 1}`;
  try {
    const result = await runFollowupPipeline({
      originalText,
      newText,
      sourceId: nextSourceId,
      items,
      replies,
    });
    logApiEvent({
      requestId,
      route: '/api/followup',
      status: 200,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof DelimiterCollisionError) {
      logApiEvent({
        requestId,
        route: '/api/followup',
        status: 400,
        durationMs: Date.now() - startMs,
        inputLength,
        ipHash,
        errorClass: err.name,
      });
      res.status(400).json({
        error: 'This reply contains a reserved marker and could not be checked.',
        code: 'INVALID_INPUT',
        requestId,
      });
      return;
    }

    const errorClass = err instanceof Error ? err.name : 'UnknownError';
    logApiEvent({
      requestId,
      route: '/api/followup',
      status: 500,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass,
    });
    reportServerError({ requestId, route: '/api/followup', errorClass, status: 500 });
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Could not compare this reply right now. Please try again.',
        code: 'SERVER_ERROR',
        requestId,
      });
    }
  } finally {
    release();
  }
});

app.post('/api/scope-check', async (req: ApiRequest, res: Response) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  const startMs = req.startTimeMs ?? Date.now();
  const ip = getClientIp(req);
  const ipHash = hashClientIp(ip);

  const parsedBody = ScopeCheckRequestBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    logApiEvent({
      requestId,
      route: '/api/scope-check',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength: 0,
      ipHash,
      errorClass: 'SchemaValidationError',
    });
    res.status(400).json({
      error: 'Scope check payload is invalid.',
      code: 'INVALID_BODY',
      requestId,
    });
    return;
  }

  const newText = sanitizePlainText(parsedBody.data.newText).trim();
  const lockedItems = parsedBody.data.lockedItems.map((item) => ({
    ...item,
    label: sanitizePlainText(item.label).trim(),
    quote: item.quote !== null ? sanitizePlainText(item.quote).trim() || null : null,
  }));
  const inputLength = newText.length;

  if (!newText) {
    logApiEvent({
      requestId,
      route: '/api/scope-check',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength: 0,
      ipHash,
      errorClass: 'EmptyInputError',
    });
    res.status(400).json({
      error: 'Paste a message from the client before checking against scope.',
      code: 'EMPTY',
      requestId,
    });
    return;
  }

  if (newText.length > MAX_SCOPE_CHECK_CHARS) {
    logApiEvent({
      requestId,
      route: '/api/scope-check',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass: 'TooLongError',
    });
    res.status(400).json({
      error: `Shorten the message to ${MAX_SCOPE_CHECK_CHARS.toLocaleString('en-US')} characters or fewer (currently ${newText.length.toLocaleString('en-US')}).`,
      code: 'TOO_LONG',
      requestId,
    });
    return;
  }

  if (lockedItems.length === 0) {
    logApiEvent({
      requestId,
      route: '/api/scope-check',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass: 'NoLockedScopeError',
    });
    res.status(400).json({
      error: 'Lock the scope first. Then you can check any new request against it.',
      code: 'NO_LOCKED_SCOPE',
      requestId,
    });
    return;
  }

  // Count rate limits per 6,000 characters.
  const totalChars =
    newText.length +
    lockedItems.reduce((sum, item) => sum + item.label.length + (item.quote?.length ?? 0), 0);
  const rateUnits = Math.max(1, Math.ceil(totalChars / MAX_SCOPE_CHECK_CHARS));

  const { decision, release } = acquireReviewLimit(ip, rateUnits);
  if (!decision.allowed) {
    res.setHeader('Retry-After', String(decision.retryAfterSeconds));
    const isDaily = decision.code === 'DAILY_LIMIT';
    logApiEvent({
      requestId,
      route: '/api/scope-check',
      status: 429,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass: isDaily ? 'DailyCapError' : 'RateLimitError',
    });
    res.status(429).json({
      error: isDaily
        ? 'The review service has reached its daily limit. Please try again later.'
        : `Too many reviews right now. Please try again in ${decision.retryAfterSeconds} seconds.`,
      code: decision.code,
      retryAfterSeconds: decision.retryAfterSeconds,
      requestId,
    });
    return;
  }

  try {
    const result = await runScopeCheckPipeline({ newText, lockedItems });
    logApiEvent({
      requestId,
      route: '/api/scope-check',
      status: 200,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof DelimiterCollisionError) {
      logApiEvent({
        requestId,
        route: '/api/scope-check',
        status: 400,
        durationMs: Date.now() - startMs,
        inputLength,
        ipHash,
        errorClass: err.name,
      });
      res.status(400).json({
        error: 'This message contains a reserved marker and could not be checked.',
        code: 'INVALID_INPUT',
        requestId,
      });
      return;
    }

    const errorClass = err instanceof Error ? err.name : 'UnknownError';
    logApiEvent({
      requestId,
      route: '/api/scope-check',
      status: 500,
      durationMs: Date.now() - startMs,
      inputLength,
      ipHash,
      errorClass,
    });
    reportServerError({ requestId, route: '/api/scope-check', errorClass, status: 500 });
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Could not check this message against the locked scope right now. Please try again.',
        code: 'SERVER_ERROR',
        requestId,
      });
    }
  } finally {
    release();
  }
});

app.post('/api/feedback', async (req: ApiRequest, res: Response) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  const startMs = req.startTimeMs ?? Date.now();
  const ip = getClientIp(req);
  const ipHash = hashClientIp(ip);

  const parsed = FeedbackRequestBodySchema.safeParse(req.body);
  if (!parsed.success) {
    logApiEvent({
      requestId,
      route: '/api/feedback',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength: 0,
      ipHash,
      errorClass: 'SchemaValidationError',
    });
    res.status(400).json({
      error: 'Please enter between 10 and 1,000 characters of feedback.',
      code: 'INVALID_BODY',
      requestId,
    });
    return;
  }

  const rate = checkFeedbackRateLimit(ip);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    logApiEvent({
      requestId,
      route: '/api/feedback',
      status: 429,
      durationMs: Date.now() - startMs,
      inputLength: parsed.data.message.length,
      ipHash,
      errorClass: 'RateLimitError',
    });
    res.status(429).json({
      error: `Too many feedback submissions. Please try again in ${rate.retryAfterSeconds} seconds.`,
      code: rate.code,
      retryAfterSeconds: rate.retryAfterSeconds,
      requestId,
    });
    return;
  }

  const message = sanitizePlainText(parsed.data.message).trim();
  if (message.length < 10) {
    res.status(400).json({
      error: 'Please enter at least 10 characters of feedback.',
      code: 'TOO_SHORT',
      requestId,
    });
    return;
  }

  const role = parsed.data.role ? sanitizePlainText(parsed.data.role).trim().slice(0, 60) : undefined;
  const route = parsed.data.route ? sanitizePlainText(parsed.data.route).trim().slice(0, 64) : undefined;
  const feedbackRecord = {
    event: 'user_feedback',
    id: requestId,
    at: new Date().toISOString(),
    category: parsed.data.category,
    rating: parsed.data.rating ?? null,
    role: role || null,
    route: route || null,
    messageLength: message.length,
    ipHash,
  };

  let delivery: 'webhook' | 'log' = 'log';
  const rawWebhook = process.env.FEEDBACK_WEBHOOK_URL?.trim();
  if (rawWebhook) {
    try {
      const webhookUrl = new URL(rawWebhook);
      if (webhookUrl.protocol === 'https:') {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000);
        try {
          const hookRes = await fetch(webhookUrl.toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...feedbackRecord, message }),
            signal: controller.signal,
          });
          if (hookRes.ok) {
            delivery = 'webhook';
          }
        } finally {
          clearTimeout(timeout);
        }
      }
    } catch {
      delivery = 'log';
    }
  }

  console.log(JSON.stringify(feedbackRecord));
  logApiEvent({
    requestId,
    route: '/api/feedback',
    status: 200,
    durationMs: Date.now() - startMs,
    inputLength: message.length,
    ipHash,
  });
  res.json({ ok: true, id: requestId, delivery });
});

app.post('/api/ocr', async (req: ApiRequest, res: Response) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  const startMs = req.startTimeMs ?? Date.now();
  const ip = getClientIp(req);
  const ipHash = hashClientIp(ip);

  const parsed = OcrRequestBodySchema.safeParse(req.body);
  if (!parsed.success) {
    logApiEvent({
      requestId,
      route: '/api/ocr',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength: 0,
      ipHash,
      errorClass: 'SchemaValidationError',
    });
    res.status(400).json({
      error: 'Please upload a valid PDF, JPG, or PNG file under 3 MB.',
      code: 'INVALID_BODY',
      requestId,
    });
    return;
  }

  const fileName = sanitizePlainText(parsed.data.fileName).trim().slice(0, 160) || 'document';
  const rawBase64 = parsed.data.dataBase64.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64) || rawBase64.length % 4 !== 0) {
    res.status(400).json({
      error: 'The uploaded file data could not be read. Please select the file again.',
      code: 'INVALID_BASE64',
      requestId,
    });
    return;
  }

  const nodeBuffer = Buffer.from(rawBase64, 'base64');
  const bytes = new Uint8Array(nodeBuffer.buffer, nodeBuffer.byteOffset, nodeBuffer.byteLength);
  const validation = validateOcrFileBytes(bytes, fileName);

  if (!validation.ok || !validation.mimeType) {
    const status =
      validation.errorCode === 'TOO_LARGE'
        ? 413
        : validation.errorCode === 'UNSUPPORTED_TYPE'
          ? 415
          : validation.errorCode === 'PASSWORD_PROTECTED'
            ? 422
            : 400;
    logApiEvent({
      requestId,
      route: '/api/ocr',
      status,
      durationMs: Date.now() - startMs,
      inputLength: bytes.byteLength,
      ipHash,
      errorClass: validation.errorCode ?? 'InvalidFileError',
    });
    res.status(status).json({
      error: validation.message ?? 'Unsupported or damaged file.',
      code: validation.errorCode ?? 'INVALID_FILE',
      requestId,
    });
    return;
  }

  // Scale rate-limit weight by file size (2 units minimum, up to 3 for a 3 MB upload).
  const rateUnits = Math.max(2, Math.ceil(bytes.byteLength / (1.5 * 1024 * 1024)));
  const { decision, release } = acquireReviewLimit(ip, rateUnits);
  if (!decision.allowed) {
    res.setHeader('Retry-After', String(decision.retryAfterSeconds));
    const isDaily = decision.code === 'DAILY_LIMIT';
    logApiEvent({
      requestId,
      route: '/api/ocr',
      status: 429,
      durationMs: Date.now() - startMs,
      inputLength: bytes.byteLength,
      ipHash,
      errorClass: isDaily ? 'DailyCapError' : 'RateLimitError',
    });
    res.status(429).json({
      error: isDaily
        ? 'The OCR service has reached its daily limit. Please try again later.'
        : `Too many scans right now. Please try again in ${decision.retryAfterSeconds} seconds.`,
      code: decision.code,
      retryAfterSeconds: decision.retryAfterSeconds,
      requestId,
    });
    return;
  }

  try {
    const { pages, modelUsed } = await runOcrPipeline({
      base64Data: rawBase64,
      mimeType: validation.mimeType,
      fileName,
    });
    logApiEvent({
      requestId,
      route: '/api/ocr',
      status: 200,
      durationMs: Date.now() - startMs,
      inputLength: bytes.byteLength,
      ipHash,
    });
    res.json({
      pages,
      modelUsed,
      fileName,
      mimeType: validation.mimeType,
      byteLength: bytes.byteLength,
    });
  } catch (err) {
    if (err instanceof OcrPipelineError) {
      logApiEvent({
        requestId,
        route: '/api/ocr',
        status: err.status,
        durationMs: Date.now() - startMs,
        inputLength: bytes.byteLength,
        ipHash,
        errorClass: err.code,
      });
      res.status(err.status).json({
        error: err.message,
        code: err.code,
        requestId,
      });
      return;
    }

    const errorClass = err instanceof Error ? err.name : 'UnknownError';
    logApiEvent({
      requestId,
      route: '/api/ocr',
      status: 500,
      durationMs: Date.now() - startMs,
      inputLength: bytes.byteLength,
      ipHash,
      errorClass,
    });
    reportServerError({ requestId, route: '/api/ocr', errorClass, status: 500 });
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Could not extract text from this file right now. Please try again.',
        code: 'SERVER_ERROR',
        requestId,
      });
    }
  } finally {
    release();
  }
});

app.post('/api/transcribe', async (req: ApiRequest, res: Response) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  const startMs = req.startTimeMs ?? Date.now();
  const ip = getClientIp(req);
  const ipHash = hashClientIp(ip);

  const parsed = MeetingTranscribeBodySchema.safeParse(req.body);
  if (!parsed.success) {
    const missingConsent =
      req.body && typeof req.body === 'object' && (req.body as { consentConfirmed?: unknown }).consentConfirmed !== true;
    logApiEvent({
      requestId,
      route: '/api/transcribe',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength: 0,
      ipHash,
      errorClass: missingConsent ? 'ConsentRequiredError' : 'SchemaValidationError',
    });
    res.status(400).json({
      error: missingConsent
        ? 'Confirm that all participants agreed to be recorded before transcribing.'
        : 'Please upload a valid MP3, WAV, M4A, WEBM, or MP4 audio file under 3 MB.',
      code: missingConsent ? 'CONSENT_REQUIRED' : 'INVALID_BODY',
      requestId,
    });
    return;
  }

  const fileName = sanitizePlainText(parsed.data.fileName).trim().slice(0, 160) || 'meeting-audio';
  const rawBase64 = parsed.data.dataBase64.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64) || rawBase64.length % 4 !== 0) {
    res.status(400).json({
      error: 'The audio data could not be read. Please record or select the file again.',
      code: 'INVALID_BASE64',
      requestId,
    });
    return;
  }

  const nodeBuffer = Buffer.from(rawBase64, 'base64');
  const bytes = new Uint8Array(nodeBuffer.buffer, nodeBuffer.byteOffset, nodeBuffer.byteLength);
  const validation = validateMeetingAudioBytes(bytes, fileName);

  if (!validation.ok || !validation.mimeType) {
    const status =
      validation.errorCode === 'TOO_LARGE'
        ? 413
        : validation.errorCode === 'UNSUPPORTED_TYPE'
          ? 415
          : 400;
    logApiEvent({
      requestId,
      route: '/api/transcribe',
      status,
      durationMs: Date.now() - startMs,
      inputLength: bytes.byteLength,
      ipHash,
      errorClass: validation.errorCode ?? 'InvalidAudioError',
    });
    res.status(status).json({
      error: validation.message ?? 'Unsupported or damaged audio file.',
      code: validation.errorCode ?? 'INVALID_FILE',
      requestId,
    });
    return;
  }

  if (validation.mimeType === 'audio/wav' && isWavBufferSilent(bytes)) {
    logApiEvent({
      requestId,
      route: '/api/transcribe',
      status: 400,
      durationMs: Date.now() - startMs,
      inputLength: bytes.byteLength,
      ipHash,
      errorClass: 'SILENT_OR_UNREADABLE',
    });
    res.status(400).json({
      error: 'This recording appears silent or contains no audible speech. Check your microphone and try again.',
      code: 'SILENT_OR_UNREADABLE',
      requestId,
    });
    return;
  }

  // Scale rate-limit weight by file size (2 minimum, up to 3 for a 3 MB upload).
  const rateUnits = Math.max(2, Math.ceil(bytes.byteLength / (1.5 * 1024 * 1024)));
  const { decision, release } = acquireReviewLimit(ip, rateUnits);
  if (!decision.allowed) {
    res.setHeader('Retry-After', String(decision.retryAfterSeconds));
    const isDaily = decision.code === 'DAILY_LIMIT';
    logApiEvent({
      requestId,
      route: '/api/transcribe',
      status: 429,
      durationMs: Date.now() - startMs,
      inputLength: bytes.byteLength,
      ipHash,
      errorClass: isDaily ? 'DailyCapError' : 'RateLimitError',
    });
    res.status(429).json({
      error: isDaily
        ? 'The transcription service has reached its daily limit. Please try again later.'
        : `Too many transcriptions right now. Please try again in ${decision.retryAfterSeconds} seconds.`,
      code: decision.code,
      retryAfterSeconds: decision.retryAfterSeconds,
      requestId,
    });
    return;
  }

  try {
    const { segments, modelUsed, usedFilesApi } = await runTranscribePipeline({
      buffer: nodeBuffer,
      base64Data: rawBase64,
      mimeType: validation.mimeType,
      fileName,
      durationSec: parsed.data.durationSec,
    });
    logApiEvent({
      requestId,
      route: '/api/transcribe',
      status: 200,
      durationMs: Date.now() - startMs,
      inputLength: bytes.byteLength,
      ipHash,
    });
    res.json({
      segments,
      modelUsed,
      usedFilesApi,
      fileName,
      mimeType: validation.mimeType,
      byteLength: bytes.byteLength,
    });
  } catch (err) {
    if (err instanceof TranscribePipelineError) {
      logApiEvent({
        requestId,
        route: '/api/transcribe',
        status: err.status,
        durationMs: Date.now() - startMs,
        inputLength: bytes.byteLength,
        ipHash,
        errorClass: err.code,
      });
      res.status(err.status).json({
        error: err.message,
        code: err.code,
        requestId,
      });
      return;
    }
    const errorClass = err instanceof Error ? err.name : 'UnknownError';
    logApiEvent({
      requestId,
      route: '/api/transcribe',
      status: 500,
      durationMs: Date.now() - startMs,
      inputLength: bytes.byteLength,
      ipHash,
      errorClass,
    });
    reportServerError({ requestId, route: '/api/transcribe', errorClass, status: 500 });
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Could not transcribe this recording right now. Please try again.',
        code: 'SERVER_ERROR',
        requestId,
      });
    }
  } finally {
    release();
  }
});

// Return JSON 404 for any unknown /api route (unused upload/QA routes removed).
app.all('/api/*', (req: ApiRequest, res: Response) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  logApiEvent({
    requestId,
    route: req.path,
    status: 404,
    durationMs: Date.now() - (req.startTimeMs ?? Date.now()),
    inputLength: 0,
    ipHash: hashClientIp(getClientIp(req)),
    errorClass: 'NotFoundError',
  });
  res.status(404).json({
    error: 'Not found.',
    code: 'NOT_FOUND',
    requestId,
  });
});

// Final fallback error handler: never leak stack traces or internal details.
app.use((err: unknown, req: ApiRequest, res: Response, _next: NextFunction) => {
  const requestId = req.requestId ?? crypto.randomUUID();
  const errorClass = err instanceof Error ? err.name : 'UnknownError';
  logApiEvent({
    requestId,
    route: req.path,
    status: 500,
    durationMs: Date.now() - (req.startTimeMs ?? Date.now()),
    inputLength: 0,
    ipHash: hashClientIp(getClientIp(req)),
    errorClass,
  });
  reportServerError({ requestId, route: req.path, errorClass, status: 500 });
  if (!res.headersSent) {
    res.status(500).json({
      error: 'Something went wrong. Please try again.',
      code: 'SERVER_ERROR',
      requestId,
    });
  }
});

export default app;
