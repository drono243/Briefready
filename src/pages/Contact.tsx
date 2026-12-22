import { Bug, ExternalLink, Mail, MessageSquare, Users } from 'lucide-react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import {
  buildSupportMailto,
  getConfiguredSupportEmail,
  isPlainLeftClick,
  SITE_CONFIG,
} from '../lib/siteConfig.ts';
import { InfoCallout, InfoPageLayout, InfoSection } from '../components/InfoPageLayout.tsx';

interface ContactProps {
  onNavigate: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: { sourceEl?: HTMLElement | null; sectionId?: string }
  ) => void;
  onOpenHowItDecides?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

export default function Contact({
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: ContactProps) {
  const supportEmail = getConfiguredSupportEmail();
  const generalMailto = buildSupportMailto('BriefReady Support');
  const bugMailto = buildSupportMailto('BriefReady Bug Report');
  const feedbackMailto = buildSupportMailto('BriefReady Feedback');
  const partnershipMailto = buildSupportMailto('BriefReady Partnership Inquiry');

  return (
    <InfoPageLayout
      headingId="contact-heading"
      kicker="Contact & support"
      title="Get in touch"
      subtitle={
        supportEmail
          ? `Questions about BriefReady, unexpected review results, or product feedback? Reach ${SITE_CONFIG.teamName} directly below.`
          : 'Questions about BriefReady, unexpected review results, or product feedback? Public GitHub Issues are available below; direct support email is not configured in this deployment.'
      }
      onNavigate={onNavigate}
      onOpenHowItDecides={onOpenHowItDecides}
      theme={theme}
      onToggleTheme={onToggleTheme}
    >
      <InfoSection id="support-email" title="Support email">
        {supportEmail && generalMailto ? (
          <div className="rounded-xl border border-line bg-surface p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-lg bg-surface-sunk border border-line flex items-center justify-center text-ink shrink-0">
                <Mail size={16} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="space-y-0.5">
                <p className="text-[14px] leading-[20px] font-medium text-ink">
                  Direct email
                </p>
                <a
                  href={generalMailto}
                  className="font-mono text-[14px] leading-[20px] text-ink underline underline-offset-4 hover:opacity-80 break-all"
                >
                  {supportEmail}
                </a>
              </div>
            </div>
            <a
              href={generalMailto}
              className="min-h-[40px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-opacity duration-150 hover:opacity-90 shrink-0"
            >
              <span>Send email</span>
            </a>
          </div>
        ) : (
          <InfoCallout title="Direct support email unavailable">
            <p>
              No public support email address has been configured for this deployment (
              <code className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-surface-sunk border border-line text-ink">
                VITE_SUPPORT_EMAIL
              </code>{' '}
              is currently unset). Public bug reports and product feedback can be submitted via
              GitHub Issues below; direct email inquiries are unavailable until an operator sets{' '}
              <code className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-surface-sunk border border-line text-ink">
                VITE_SUPPORT_EMAIL
              </code>{' '}
              to a monitored inbox (for example in Vercel project settings) and redeploys.
            </p>
            <p className="text-ink-3">
              Expected variable format:{' '}
              <code className="font-mono text-[13px] text-ink-2">
                {SITE_CONFIG.supportEmailPlaceholder}
              </code>
            </p>
          </InfoCallout>
        )}

        <p className="text-[13px] leading-[20px] text-ink-3">
          We intentionally do not show a web contact form here unless a real message delivery
          service is connected, so nothing you write is ever silently dropped.
        </p>
      </InfoSection>

      <InfoSection id="how-to-reach-us" title="How we can help">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-line bg-surface p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-ink">
                <Bug size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                <h3 className="text-[15px] leading-[20px] font-medium">Bug reports</h3>
              </div>
              <p className="text-[13px] leading-[20px] text-ink-2">
                Share the browser and device you used, the steps to reproduce the issue, any error
                reference code shown on screen, and whether it happened with pasted text or a file.
              </p>
            </div>
            {bugMailto ? (
              <a
                href={bugMailto}
                className="text-[13px] leading-[18px] font-medium text-ink underline underline-offset-4 hover:opacity-80"
              >
                Email a bug report
              </a>
            ) : (
              <a
                href={`${SITE_CONFIG.repoUrl}/issues`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-ink underline underline-offset-4 hover:opacity-80"
              >
                <span>Open an issue on GitHub</span>
                <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
              </a>
            )}
          </div>

          <div className="rounded-xl border border-line bg-surface p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-ink">
                <MessageSquare size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                <h3 className="text-[15px] leading-[20px] font-medium">Product feedback</h3>
              </div>
              <p className="text-[13px] leading-[20px] text-ink-2">
                Tell us which topics BriefReady missed, where wording felt confusing, or what would
                help your real client workflow without making the tool slower to use.
              </p>
            </div>
            {feedbackMailto ? (
              <a
                href={feedbackMailto}
                className="text-[13px] leading-[18px] font-medium text-ink underline underline-offset-4 hover:opacity-80"
              >
                Send feedback
              </a>
            ) : (
              <a
                href={`${SITE_CONFIG.repoUrl}/issues`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-ink underline underline-offset-4 hover:opacity-80"
              >
                <span>Share feedback on GitHub</span>
                <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
              </a>
            )}
          </div>

          <div className="rounded-xl border border-line bg-surface p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-ink">
                <Users size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                <h3 className="text-[15px] leading-[20px] font-medium">Partnerships</h3>
              </div>
              <p className="text-[13px] leading-[20px] text-ink-2">
                For freelance communities, agencies, hackathon organizers, or collaboration
                inquiries, reach out with a short note about what you have in mind.
              </p>
            </div>
            {partnershipMailto ? (
              <a
                href={partnershipMailto}
                className="text-[13px] leading-[18px] font-medium text-ink underline underline-offset-4 hover:opacity-80"
              >
                Email about partnerships
              </a>
            ) : (
              <span className="text-[13px] leading-[18px] text-ink-3">
                Direct email unavailable until support email is configured.
              </span>
            )}
          </div>
        </div>

        <p className="text-[13px] leading-[20px] text-ink-3">
          Please avoid pasting confidential client contracts, passwords, or sensitive personal data
          into bug reports or public GitHub issues.
        </p>
      </InfoSection>

      <InfoSection id="privacy-questions" title="Privacy and legal questions">
        <p>
          To understand how submitted text, browser-parsed documents, local drafts, and server logs
          are handled, read our{' '}
          <a
            href="/privacy"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onNavigate('privacy', { sourceEl: e.currentTarget });
            }}
            className="text-ink underline underline-offset-4 hover:opacity-80"
          >
            Privacy Policy
          </a>{' '}
          and{' '}
          <a
            href="/terms"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onNavigate('terms', { sourceEl: e.currentTarget });
            }}
            className="text-ink underline underline-offset-4 hover:opacity-80"
          >
            Terms of Service
          </a>
          .
        </p>
      </InfoSection>
    </InfoPageLayout>
  );
}
