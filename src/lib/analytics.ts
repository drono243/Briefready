export type AnalyticsEventName =
  | 'page_view'
  | 'review_started'
  | 'review_completed'
  | 'export_brief'
  | 'scope_locked'
  | 'auth_signup'
  | 'auth_login'
  | 'demo_login'
  | 'feedback_submitted';

type SafePropValue = string | number | boolean;

const ANALYTICS_ENDPOINT = (import.meta.env.VITE_ANALYTICS_ENDPOINT ?? '').trim();
const PLAUSIBLE_DOMAIN = (import.meta.env.VITE_PLAUSIBLE_DOMAIN ?? '').trim();

const ALLOWED_EVENTS = new Set<AnalyticsEventName>([
  'page_view',
  'review_started',
  'review_completed',
  'export_brief',
  'scope_locked',
  'auth_signup',
  'auth_login',
  'demo_login',
  'feedback_submitted',
]);

function sanitizeProps(
  props: Record<string, SafePropValue | undefined> | undefined
): Record<string, SafePropValue> {
  if (!props) return {};
  const clean: Record<string, SafePropValue> = {};
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) continue;
    const safeKey = key.replace(/[^a-z0-9_]/gi, '').slice(0, 32);
    if (!safeKey) continue;
    if (typeof value === 'string') {
      clean[safeKey] = value.slice(0, 64);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[safeKey] = value;
    } else if (typeof value === 'boolean') {
      clean[safeKey] = value;
    }
  }
  return clean;
}

/**
 * Privacy-first, opt-in anonymous analytics helper.
 * Silent no-op unless VITE_ANALYTICS_ENDPOINT or VITE_PLAUSIBLE_DOMAIN is explicitly set.
 * Never transmits brief text, quotes, emails, passwords, or filenames.
 */
export function trackEvent(
  event: AnalyticsEventName,
  props?: Record<string, SafePropValue | undefined>
): void {
  if (typeof window === 'undefined' || !ALLOWED_EVENTS.has(event)) return;
  if (!ANALYTICS_ENDPOINT && !PLAUSIBLE_DOMAIN) return;

  const route = window.location.pathname.slice(0, 64);
  const safeProps = sanitizeProps(props);

  if (ANALYTICS_ENDPOINT) {
    try {
      const payload = JSON.stringify({
        event,
        route,
        ts: Date.now(),
        props: safeProps,
      });
      if (typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon(ANALYTICS_ENDPOINT, blob);
      } else {
        void fetch(ANALYTICS_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // Analytics errors must never interrupt user flows.
    }
  }

  if (PLAUSIBLE_DOMAIN) {
    try {
      void fetch('https://plausible.io/api/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: event === 'page_view' ? 'pageview' : event,
          url: `${window.location.origin}${route}`,
          domain: PLAUSIBLE_DOMAIN,
          props: Object.keys(safeProps).length > 0 ? safeProps : undefined,
        }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Ignore analytics network errors.
    }
  }
}
