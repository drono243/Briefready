import { ArrowRight, Check, Clock, HardDrive } from 'lucide-react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { isPlainLeftClick, SITE_CONFIG } from '../lib/siteConfig.ts';
import { InfoCallout, InfoPageLayout, InfoSection, type TocItem } from '../components/InfoPageLayout.tsx';

interface PricingProps {
  onNavigate: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: { sourceEl?: HTMLElement | null; sectionId?: string }
  ) => void;
  onOpenHowItDecides?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

const TOC: TocItem[] = [
  { id: 'plans', label: 'Plans' },
  { id: 'local-first', label: 'Local-first storage' },
  { id: 'faq', label: 'Common questions' },
];

const FREE_FEATURES = [
  'Paste client messages or upload PDF, DOCX, TXT, MD, JPG, and PNG files',
  '12-decision breakdown with exact client quotes verified by code',
  'Generated brief, checklist, and copyable clarification questions',
  'Conflict warnings when statements clash inside a request',
  'Follow-up reply updates with suggested changes and Undo',
  'Scope lock and change check for new client asks',
  'OCR scans and consented meeting transcription (up to app limits)',
  'Local browser projects, review history, and JSON backup import/export',
];

const PRO_FEATURES = [
  'Encrypted cloud sync across desktop and mobile devices',
  'Cross-device review history and automatic backups',
  'Shareable client approval links with read-only views',
  'Estimate and invoice draft handoff from locked scope',
  'Reusable project templates and custom question packs',
  'Higher priority AI usage limits for busy weeks',
];

export default function Pricing({
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: PricingProps) {
  return (
    <InfoPageLayout
      headingId="pricing-heading"
      kicker="Pricing"
      title="Simple, honest pricing"
      subtitle={`Use every live ${SITE_CONFIG.productName} feature free today in your browser. Paid cloud sync and team features are planned for Pro / Studio.`}
      onNavigate={onNavigate}
      onOpenHowItDecides={onOpenHowItDecides}
      theme={theme}
      onToggleTheme={onToggleTheme}
      toc={TOC}
    >
      <InfoSection id="plans" title="Plans">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
          {/* Free Tier — live today */}
          <article className="card-surface rounded-2xl p-6 flex flex-col justify-between gap-6 border border-line-strong">
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-[22px] leading-[28px] font-medium text-ink">
                    Free
                  </h3>
                  <span className="inline-flex items-center rounded-md border border-confirmed-border bg-confirmed-bg px-2.5 py-1 text-[12px] leading-none font-medium text-confirmed">
                    Available now
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-[36px] leading-[40px] font-medium tracking-[-0.02em] text-ink tabular-nums">
                    $0
                  </span>
                  <span className="text-[13px] text-ink-3">no credit card required</span>
                </div>
                <p className="text-[14px] leading-[21px] text-ink-2">
                  Everything you need to review client requests, ask the right questions, and
                  protect scope locally in your browser.
                </p>
              </div>

              <ul className="space-y-2.5 text-[14px] leading-[20px] text-ink-2 list-none p-0 m-0">
                {FREE_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check
                      size={16}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="text-confirmed shrink-0 mt-0.5"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <a
              href="/"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onNavigate('tool', { sourceEl: e.currentTarget, sectionId: 'hero-intake' });
              }}
              className="min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-opacity duration-150 hover:opacity-90"
            >
              <span>Start reviewing free</span>
              <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
            </a>
          </article>

          {/* Pro / Studio Tier — coming soon */}
          <article className="rounded-2xl border border-line bg-surface p-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-[22px] leading-[28px] font-medium text-ink">
                    Pro / Studio
                  </h3>
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-line-strong bg-surface-sunk px-2.5 py-1 text-[12px] leading-none font-medium text-ink-2">
                    <Clock size={12} strokeWidth={1.75} aria-hidden="true" />
                    <span>Coming soon</span>
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-[36px] leading-[40px] font-medium tracking-[-0.02em] text-ink">
                    TBD
                  </span>
                  <span className="text-[13px] text-ink-3">waitlist open</span>
                </div>
                <p className="text-[14px] leading-[21px] text-ink-2">
                  Planned for freelancers and small studios who want cross-device sync, client
                  share links, and higher AI throughput.
                </p>
              </div>

              <ul className="space-y-2.5 text-[14px] leading-[20px] text-ink-2 list-none p-0 m-0">
                {PRO_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check
                      size={16}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="text-ink-3 shrink-0 mt-0.5"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <a
              href="/contact"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onNavigate('contact', { sourceEl: e.currentTarget });
              }}
              className="min-h-[44px] px-5 rounded-full border border-line-strong bg-surface-raised text-ink text-[14px] font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 hover:bg-surface-sunk"
            >
              <span>Join the waitlist</span>
            </a>
          </article>
        </div>
      </InfoSection>

      <InfoSection id="local-first" title="How your data works on Free">
        <InfoCallout title="Saved locally in this browser">
          <p className="flex items-start gap-2.5">
            <HardDrive size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 mt-0.5 text-ink" />
            <span>
              Your projects, review history, and drafts are stored locally in IndexedDB on this
              device. Export a JSON backup anytime from{' '}
              <a
                href="/projects"
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onNavigate('projects', { sourceEl: e.currentTarget });
                }}
                className="text-ink underline underline-offset-4 hover:opacity-80"
              >
                My Projects
              </a>{' '}
              to move your work to another browser or computer.
            </span>
          </p>
        </InfoCallout>
      </InfoSection>

      <InfoSection id="faq" title="Common questions">
        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-surface p-5 space-y-1.5">
            <h3 className="text-[15px] leading-[22px] font-medium text-ink">
              Do I need an account to use BriefReady?
            </h3>
            <p className="text-[14px] leading-[22px] text-ink-2">
              No. You can paste a request, review it, copy client questions, lock scope, and
              export backups right away without signing up.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-5 space-y-1.5">
            <h3 className="text-[15px] leading-[22px] font-medium text-ink">
              Are you charging anything right now?
            </h3>
            <p className="text-[14px] leading-[22px] text-ink-2">
              No. There is no checkout, trial timer, or billing today. If you want early access
              when Pro / Studio cloud sync launches, send a quick note via the waitlist link above.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-5 space-y-1.5">
            <h3 className="text-[15px] leading-[22px] font-medium text-ink">
              Why are there daily or per-minute review limits?
            </h3>
            <p className="text-[14px] leading-[22px] text-ink-2">
              Server rate limits keep the free deployment responsive and prevent runaway AI API
              costs. If you hit a limit, wait a moment and click Retry &mdash; your pasted text
              stays preserved.
            </p>
          </div>
        </div>
      </InfoSection>
    </InfoPageLayout>
  );
}
