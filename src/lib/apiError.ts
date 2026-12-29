const REQUEST_ID_RE = /^[a-zA-Z0-9-]{6,64}$/;

export function sanitizeRequestId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return REQUEST_ID_RE.test(trimmed) ? trimmed : null;
}

export function codeForStatus(status: number): string {
  if (status === 404) return 'E-404';
  if (status === 403) return 'E-403';
  if (status === 429) return 'E-429';
  if (status === 408 || status === 504) return 'E-504';
  if (status >= 500) return 'E-500';
  return `E-${status}`;
}

export function formatApiErrorMessage(
  baseMessage: string,
  code: string,
  requestIdHeader?: string | null
): string {
  const reqId = sanitizeRequestId(requestIdHeader);
  const suffix = reqId ? `${code}, ref ${reqId}` : code;
  return `${baseMessage} (${suffix})`;
}

export async function parseJsonResponse<T>(
  response: Response
): Promise<{ ok: true; data: T } | { ok: false; invalidJson: true }> {
  let rawText: string;
  try {
    rawText = await response.text();
  } catch {
    return { ok: false, invalidJson: true };
  }
  if (!rawText) {
    return { ok: false, invalidJson: true };
  }
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (parsed === null || typeof parsed !== 'object') {
      return { ok: false, invalidJson: true };
    }
    return { ok: true, data: parsed as T };
  } catch {
    return { ok: false, invalidJson: true };
  }
}

export function buildHttpErrorMessage(options: {
  status: number;
  payload: unknown;
  response: Response;
  baseMessage: string;
}): string {
  const { status, payload, response, baseMessage } = options;
  const requestId = response.headers.get('x-request-id');
  const code = codeForStatus(status);
  const record =
    payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;

  if (status === 429) {
    if (record && record.code === 'DAILY_LIMIT') {
      return formatApiErrorMessage(
        'Daily review limit reached. Please try again later.',
        code,
        requestId
      );
    }
    const headerSeconds = Number.parseInt(response.headers.get('Retry-After') ?? '', 10);
    const bodySeconds =
      record && typeof record.retryAfterSeconds === 'number'
        ? record.retryAfterSeconds
        : NaN;
    const waitSeconds =
      Number.isFinite(bodySeconds) && bodySeconds > 0
        ? Math.ceil(bodySeconds)
        : Number.isFinite(headerSeconds) && headerSeconds > 0
          ? headerSeconds
          : 60;
    return formatApiErrorMessage(
      `Too many reviews right now. Please try again in ${waitSeconds} seconds.`,
      code,
      requestId
    );
  }

  // Never surface internal server messages or stack traces on 403/404/408/5xx.
  if (status === 403 || status === 404 || status === 408 || status >= 500) {
    return formatApiErrorMessage(baseMessage, code, requestId);
  }

  const clientError = record && typeof record.error === 'string' ? record.error.trim() : '';
  return formatApiErrorMessage(clientError || baseMessage, code, requestId);
}

export class RequestTimeoutError extends Error {
  constructor(message = 'The request took too long and timed out. Please try again.') {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

export function isTimeoutError(err: unknown): boolean {
  return err instanceof RequestTimeoutError;
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = 45_000, signal: outerSignal, ...rest } = init;
  const controller = new AbortController();
  let timedOut = false;

  const onOuterAbort = () => {
    controller.abort(outerSignal?.reason);
  };

  if (outerSignal) {
    if (outerSignal.aborted) {
      controller.abort(outerSignal.reason);
    } else {
      outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, { ...rest, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new RequestTimeoutError();
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onOuterAbort);
  }
}

