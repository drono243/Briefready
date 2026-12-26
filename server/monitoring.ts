interface ParsedSentryDsn {
  envelopeUrl: string;
  publicKey: string;
}

function parseSentryDsn(raw: string | undefined): ParsedSentryDsn | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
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
    };
  } catch {
    return null;
  }
}

export function getTelemetryCspOrigins(): string[] {
  const origins = new Set<string>();
  const candidates = [
    process.env.SENTRY_DSN,
    process.env.VITE_SENTRY_DSN,
    process.env.VITE_ANALYTICS_ENDPOINT,
  ];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed optional env vars safely.
    }
  }
  if (process.env.VITE_PLAUSIBLE_DOMAIN?.trim()) {
    origins.add('https://plausible.io');
  }
  return Array.from(origins);
}

/**
 * Sends a minimal, PII-free server error envelope to Sentry when SENTRY_DSN is configured.
 * Never sends request bodies, client brief text, API keys, or raw IP addresses.
 */
export function reportServerError(params: {
  requestId: string;
  route: string;
  errorClass: string;
  status: number;
}): void {
  const dsn = parseSentryDsn(process.env.SENTRY_DSN);
  if (!dsn) return;

  const eventId = crypto.randomUUID().replace(/-/g, '');
  const nowIso = new Date().toISOString();
  const header = JSON.stringify({
    event_id: eventId,
    sent_at: nowIso,
    dsn: process.env.SENTRY_DSN?.trim(),
  });
  const itemHeader = JSON.stringify({ type: 'event' });
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: 'node',
    level: params.status >= 500 ? 'error' : 'warning',
    environment: process.env.NODE_ENV || 'development',
    release: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || 'local',
    exception: {
      values: [
        {
          type: params.errorClass.slice(0, 80),
          value: `Server error on ${params.route.slice(0, 80)} (${params.status})`,
        },
      ],
    },
    tags: {
      route: params.route.slice(0, 80),
      status: String(params.status),
      request_id: params.requestId,
    },
  });

  const body = `${header}\n${itemHeader}\n${payload}\n`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  timeout.unref?.();

  void fetch(dsn.envelopeUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${dsn.publicKey}`,
    },
    body,
    signal: controller.signal,
  })
    .catch(() => {
      // Monitoring failures must never disrupt API responses.
    })
    .finally(() => {
      clearTimeout(timeout);
    });
}
