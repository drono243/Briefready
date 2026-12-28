import { useState, type FormEvent } from 'react';
import { Bug, CheckCircle2, ExternalLink, Mail, MessageSquare, Users } from 'lucide-react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { trackEvent } from '../lib/analytics.ts';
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

  const [category, setCategory] = useState<'bug' | 'feature' | 'reasoning' | 'other'>('reasoning');
  const [role, setRole] = useState('');
  const [rating, setRating] = useState<number>(4);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedInfo, setSubmittedInfo] = useState<{
    id: string;
    delivery: 'webhook' | 'log';
  } | null>(null);

  const handleFeedbackSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError(null);
    const trimmed = message.trim();
    if (trimmed.length < 10) {
      setSubmitError('Please write at least 10 characters so we can act on your feedback.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          rating,
          role: role.trim() || undefined,
          message: trimmed,
          route: '/contact',
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        id?: string;
        delivery?: 'webhook' | 'log';
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.id) {
        setSubmitError(data?.error || 'Could not send feedback right now. Please try again.');
        return;
      }
      setSubmittedInfo({ id: data.id, delivery: data.delivery ?? 'log' });
      setMessage('');
      trackEvent('feedback_submitted', { category, rating });
    } catch {
      setSubmitError('Network error while sending feedback. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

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
                  className="text-[14px] leading-[20px] font-medium text-ink underline underline-offset-4 hover:opacity-80 break-all"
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
              <code className="text-[13px] font-medium px-1.5 py-0.5 rounded bg-surface-sunk border border-line text-ink">
                VITE_SUPPORT_EMAIL
              </code>{' '}
              is currently unset). Public bug reports and product feedback can be submitted via
              GitHub Issues below; direct email inquiries are unavailable until an operator sets{' '}
              <code className="text-[13px] font-medium px-1.5 py-0.5 rounded bg-surface-sunk border border-line text-ink">
                VITE_SUPPORT_EMAIL
              </code>{' '}
              to a monitored inbox (for example in Vercel project settings) and redeploys.
            </p>
            <p className="text-ink-3">
              Expected variable format:{' '}
              <code className="text-[13px] font-medium text-ink-2">
                {SITE_CONFIG.supportEmailPlaceholder}
              </code>
            </p>
          </InfoCallout>
        )}

        <p className="text-[13px] leading-[20px] text-ink-3">
          For structured beta testing notes, use the quick feedback form below or open a GitHub
          issue. Avoid pasting confidential client contracts or personal data.
        </p>
      </InfoSection>

      <InfoSection id="quick-feedback" title="Send quick feedback">
        {submittedInfo ? (
          <div
            role="status"
            className="rounded-xl border border-confirmed-border bg-confirmed-bg p-5 flex items-start gap-3"
          >
            <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" className="text-confirmed shrink-0 mt-0.5" />
            <div className="space-y-1.5 text-[14px] leading-[20px]">
              <p className="font-medium text-ink">Feedback received</p>
              <p className="text-ink-2">
                {submittedInfo.delivery === 'webhook'
                  ? 'Your note was forwarded to the operator feedback webhook.'
                  : 'Your note was logged on the server (set FEEDBACK_WEBHOOK_URL to forward submissions automatically).'}
              </p>
              <p className="text-[13px] font-medium text-ink-3 tabular-nums">Reference: {submittedInfo.id}</p>
              <button
                type="button"
                onClick={() => setSubmittedInfo(null)}
                className="pt-1 text-[13px] font-medium text-ink underline underline-offset-4 cursor-pointer"
              >
                Send another note
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleFeedbackSubmit}
            className="rounded-xl border border-line bg-surface p-5 space-y-4"
            noValidate
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="fb-category" className="block text-[13px] font-medium text-ink">
                  Topic
                </label>
                <select
                  id="fb-category"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as 'bug' | 'feature' | 'reasoning' | 'other')
                  }
                  className="w-full h-[40px] px-3 rounded-lg border border-line-strong bg-bg text-[14px] text-ink"
                >
                  <option value="reasoning">Review accuracy</option>
                  <option value="bug">Bug report</option>
                  <option value="feature">Feature idea</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="fb-rating" className="block text-[13px] font-medium text-ink">
                  Rating (1-5)
                </label>
                <select
                  id="fb-rating"
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="w-full h-[40px] px-3 rounded-lg border border-line-strong bg-bg text-[14px] text-ink"
                >
                  <option value={5}>5 - Very helpful</option>
                  <option value={4}>4 - Helpful</option>
                  <option value={3}>3 - Mixed</option>
                  <option value={2}>2 - Needs work</option>
                  <option value={1}>1 - Not useful</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="fb-role" className="block text-[13px] font-medium text-ink">
                  Your role (optional)
                </label>
                <input
                  id="fb-role"
                  type="text"
                  maxLength={60}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g. Freelance designer"
                  className="w-full h-[40px] px-3 rounded-lg border border-line-strong bg-bg text-[14px] text-ink"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="fb-message" className="block text-[13px] font-medium text-ink">
                What worked or felt unclear?
              </label>
              <textarea
                id="fb-message"
                rows={4}
                maxLength={1000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Share what you tested and what should be improved (do not paste confidential client text)."
                className="w-full p-3 rounded-lg border border-line-strong bg-bg text-[14px] leading-[20px] text-ink resize-y"
              />
            </div>

            {submitError && (
              <p role="alert" className="text-[13px] text-missing">
                {submitError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[12px] text-ink-3">{message.trim().length}/1000 characters</span>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium cursor-pointer transition-opacity duration-150 hover:opacity-90 disabled:opacity-55"
              >
                {submitting ? 'Sending...' : 'Send feedback'}
              </button>
            </div>
          </form>
        )}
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
