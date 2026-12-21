/**
 * Central site configuration for public-facing informational and legal pages.
 *
 * Before deploying to production, set VITE_SUPPORT_EMAIL in your environment
 * (for example in Vercel Project Settings -> Environment Variables) to a real,
 * monitored inbox such as support@yourdomain.com.
 */
const RAW_SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL ?? '').trim();

const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const SITE_CONFIG = {
  productName: 'BriefReady',
  teamName: 'Team Iflixeditor',
  repoUrl: 'https://github.com/drono243/Briefready',
  liveUrl: 'https://briefready-gules.vercel.app',
  policyUpdatedDate: 'December 21, 2026',
  supportEmailPlaceholder: 'support@your-domain.example',
} as const;

/**
 * Returns the configured support email when VITE_SUPPORT_EMAIL is set to a valid
 * address; otherwise returns null so UI never renders a fake or broken mailto link.
 */
export function getConfiguredSupportEmail(): string | null {
  if (!RAW_SUPPORT_EMAIL) return null;
  if (RAW_SUPPORT_EMAIL.includes('your-domain.example')) return null;
  if (!SIMPLE_EMAIL_PATTERN.test(RAW_SUPPORT_EMAIL)) return null;
  return RAW_SUPPORT_EMAIL;
}

export function buildSupportMailto(subject?: string): string | null {
  const email = getConfiguredSupportEmail();
  if (!email) return null;
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : '';
  return `mailto:${email}${query}`;
}

export function isPlainLeftClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
