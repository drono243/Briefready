interface ParsedSentryDsn {
  envelopeUrl: string;
  publicKey: string;
  rawDsn: string;
}

const RAW_DSN = (import.meta.env.VITE_SENTRY_DSN ?? '').trim();

function parseSentryDsn(raw: string): ParsedSentryDsn | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const publicKey = parsed.username;
    const segments = parsed.pathname.split('/').filter(Boolean);
    const projectId = segments[segments.length - 1];
    if (!publicKey || !projectId || !/^\d+$/.test(projectId)) return null;
    const basePath = segments.slice(0, -1).join('/');
    const prefix = basePath ? `/${basePath}` : '';
    return {
      envelopeUrl: `${parsed.protocol}//${parsed.host}${prefix}/api/${projectId}/envelope/`,
      publicKey,
      rawDsn: raw,
    };
  } catch {
    return null;
  }
}

const CLIENT_DSN = parseSentryDsn(RAW_DSN);
let listenersInstalled = false;

function scrubMessage(raw: string): string {
  // Strip query strings, emails, and cap length so no brief content or PII is transmitted.
  return raw
    .replace(/https?:\/\/\S+/g, '[url]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .slice(0, 140);
}

export function captureClientException(
  error: unknown,
  context?: { source?: string; componentStack?: boolean }
): void {
  if (!CLIENT_DSN || typeof fetch !== 'function') return;

  const errorName = error instanceof Error ? error.name : 'ClientError';
  const rawMessage = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  const routePath = typeof window !== 'undefined' ? window.location.pathname.slice(0, 64) : '/';
  const eventId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`;

  const header = JSON.stringify({
    event_id: eventId,
    sent_at: new Date().toISOString(),
    dsn: CLIENT_DSN.rawDsn,
  });
  const itemHeader = JSON.stringify({ type: 'event' });
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: 'javascript',
    level: 'error',
    environment: import.meta.env.MODE || 'production',
    exception: {
      values: [
        {
          type: errorName.slice(0, 80),
          value: scrubMessage(rawMessage),
        },
      ],
    },
    tags: {
      route: routePath,
      source: context?.source?.slice(0, 40) || 'runtime',
      boundary: context?.componentStack ? 'true' : 'false',
    },
  });

  try {
    void fetch(CLIENT_DSN.envelopeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
      },
      body: `${header}\n${itemHeader}\n${payload}\n`,
      keepalive: true,
    }).catch(() => {
      // Never break the app if monitoring is blocked or unreachable.
    });
  } catch {
    // Ignore synchronous transport failures.
  }
}

export function initClientMonitoring(): void {
  if (typeof window === 'undefined' || listenersInstalled || !CLIENT_DSN) return;
  listenersInstalled = true;

  window.addEventListener('error', (event) => {
    captureClientException(event.error ?? event.message, { source: 'window.error' });
  });

  window.addEventListener('unhandledrejection', (event) => {
    captureClientException(event.reason, { source: 'unhandledrejection' });
  });
}
