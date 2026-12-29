import { ArrowLeft, ArrowRight, Check, Clock, HardDrive } from 'lucide-react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { isPlainLeftClick, SITE_CONFIG } from '../lib/siteConfig.ts';
import { Footer } from '../components/Footer.tsx';

interface PricingProps {
  onNavigate: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: { sourceEl?: HTMLElement | null; sectionId?: string }
  ) => void;
  onOpenHowItDecides?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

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

const FAQS = [
  {
    question: 'Do I need an account to use BriefReady?',
    answer:
      'No. You can paste a request, review it, copy client questions, lock scope, and export backups right away without signing up.',
  },
  {
    question: 'Are you charging anything right now?',
    answer:
      'No. There is no checkout, trial timer, or billing today. If you want early access when Pro / Studio cloud sync launches, send a quick note via the waitlist link above.',
  },
  {
    question: 'Why are there daily or per-minute review limits?',
    answer:
      'Server rate limits keep the free deployment responsive and prevent runaway AI API costs. If you hit a limit, wait a moment and click Retry — your pasted text stays preserved.',
  },
];

function PlanDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3.5" aria-hidden="true">
      <span className="h-px flex-1 bg-line" />
      <span className="text-[12px] leading-[16px] font-medium text-ink-3 tracking-[0.01em] whitespace-nowrap">
        {label}
      </span>
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

export default function Pricing({
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: PricingProps) {
  return (
    <div className="relative min-h-screen bg-canvas text-ink flex flex-col overflow-x-clip">
      {/* Neutral atmospheric top-right glow behind the heading */}
      <div
        aria-hidden="true"
        className="pricing-hero-glow pointer-events-none absolute inset-x-0 top-0 h-[540px] sm:h-[620px]"
      />

      <main className="relative z-10 flex-1 w-full max-w-[1040px] mx-auto px-5 sm:px-8 pt-[104px] sm:pt-[120px] pb-20 sm:pb-24">
        <div className="mb-8 sm:mb-10 pricing-reveal pricing-reveal-1">
          <a
            href="/"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onNavigate('tool', { sourceEl: e.currentTarget });
            }}
            className="inline-flex items-center gap-2 text-[14px] leading-[20px] text-ink-3 hover:text-ink transition-colors duration-150 rounded-md py-1"
          >
            <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
            <span>Back to BriefReady</span>
          </a>
        </div>

        {/* Left-aligned display heading with concise supporting line */}
        <header className="max-w-[680px] space-y-4 pb-12 sm:pb-14 pricing-reveal pricing-reveal-1">
          <p className="text-[13px] leading-[18px] font-medium text-ink-3">
            Pricing
          </p>
          <h1
            id="pricing-heading"
            tabIndex={-1}
            className="type-display text-[40px] leading-[44px] sm:text-[56px] sm:leading-[60px] tracking-[-0.03em] text-ink focus:outline-none"
          >
            Simple, honest pricing
          </h1>
          <p className="text-[16px] leading-[26px] sm:text-[17px] sm:leading-[27px] text-ink-2 max-w-[650px] text-pretty">
            Use every live {SITE_CONFIG.productName} feature free today in your browser. Paid cloud
            sync and team features are planned for Pro / Studio — no payment is taken today.
          </p>
        </header>

        {/* Equal-height plan cards (one per existing plan) */}
        <section
          id="plans"
          aria-label="Plans"
          className="scroll-mt-[104px] grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch"
        >
          {/* Free Tier — recommended, live today */}
          <article className="pricing-card pricing-card-featured pricing-reveal pricing-reveal-2 rounded-2xl border border-line-strong p-6 sm:p-8 flex flex-col gap-7 h-full">
            <div className="relative z-10 flex flex-col gap-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 className="font-display text-[20px] leading-[26px] font-medium tracking-[-0.015em] text-ink">
                  Free
                </h2>
                <span className="text-[13px] leading-[18px] font-medium text-ink">
                  Recommended · Available now
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="font-display text-[48px] leading-[52px] sm:text-[54px] sm:leading-[56px] font-light tracking-[-0.03em] text-ink tabular-nums">
                  $0
                </span>
                <span className="text-[14px] leading-[20px] text-ink-2">
                  no credit card required
                </span>
              </div>

              <p className="text-[14px] leading-[22px] text-ink-2">
                Everything you need to review client requests, ask the right questions, and protect
                scope locally in your browser.
              </p>
            </div>

            <div className="relative z-10 flex flex-col gap-5 flex-1">
              <PlanDivider label="Features" />
              <ul
                aria-label="Free features"
                className="space-y-3 text-[14px] leading-[21px] text-ink-2 list-none p-0 m-0"
              >
                {FREE_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-line-strong text-ink"
                    >
                      <Check size={11} strokeWidth={2.25} />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative z-10 mt-auto pt-2 flex flex-col gap-2.5">
              <a
                href="/"
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onNavigate('tool', { sourceEl: e.currentTarget, sectionId: 'hero-intake' });
                }}
                className="w-full min-h-[48px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <span>Start reviewing free</span>
                <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
              </a>
              <p className="text-center text-[12px] leading-[18px] text-ink-3">
                Works immediately in your browser — no sign-up required.
              </p>
            </div>
          </article>

          {/* Pro / Studio Tier — coming soon */}
          <article className="pricing-card pricing-reveal pricing-reveal-3 rounded-2xl border border-line p-6 sm:p-8 flex flex-col gap-7 h-full">
            <div className="relative z-10 flex flex-col gap-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 className="font-display text-[20px] leading-[26px] font-medium tracking-[-0.015em] text-ink">
                  Pro / Studio
                </h2>
                <span className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-ink-3">
                  <Clock size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Coming soon</span>
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="font-display text-[48px] leading-[52px] sm:text-[54px] sm:leading-[56px] font-light tracking-[-0.03em] text-ink">
                  TBD
                </span>
                <span className="text-[14px] leading-[20px] text-ink-3">
                  waitlist open
                </span>
              </div>

              <p className="text-[14px] leading-[22px] text-ink-2">
                Planned for freelancers and small studios who want cross-device sync, client share
                links, and higher AI throughput.
              </p>
            </div>

            <div className="relative z-10 flex flex-col gap-5 flex-1">
              <PlanDivider label="Features" />
              <ul
                aria-label="Pro / Studio planned features"
                className="space-y-3 text-[14px] leading-[21px] text-ink-2 list-none p-0 m-0"
              >
                {PRO_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-line text-ink-3"
                    >
                      <Check size={11} strokeWidth={2.25} />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative z-10 mt-auto pt-2 flex flex-col gap-2.5">
              <a
                href="/contact"
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onNavigate('contact', { sourceEl: e.currentTarget });
                }}
                className="w-full min-h-[48px] px-6 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 hover:bg-surface-sunk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <span>Join the waitlist</span>
              </a>
              <p className="text-center text-[12px] leading-[18px] text-ink-3">
                Coming soon — no payment is taken today.
              </p>
            </div>
          </article>
        </section>

        {/* Supporting local-first explanation & FAQ */}
        <div className="mt-16 sm:mt-20 pt-12 border-t border-line grid grid-cols-1 lg:grid-cols-12 gap-12 pricing-reveal pricing-reveal-4">
          <section id="local-first" className="lg:col-span-5 scroll-mt-[104px] space-y-4">
            <h2 className="font-display text-[22px] leading-[28px] sm:text-[24px] sm:leading-[30px] font-medium tracking-[-0.015em] text-ink">
              How your data works on Free
            </h2>
            <div className="rounded-xl border border-line bg-surface p-5 sm:p-6 space-y-2">
              <p className="flex items-center gap-2 text-[14px] leading-[20px] font-medium text-ink">
                <HardDrive size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                <span>Saved locally in this browser</span>
              </p>
              <p className="text-[14px] leading-[22px] text-ink-2">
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
              </p>
            </div>
          </section>

          <section id="faq" className="lg:col-span-7 scroll-mt-[104px] space-y-3">
            <h2 className="font-display text-[22px] leading-[28px] sm:text-[24px] sm:leading-[30px] font-medium tracking-[-0.015em] text-ink">
              Common questions
            </h2>
            <dl className="divide-y divide-line border-t border-b border-line">
              {FAQS.map((item) => (
                <div key={item.question} className="py-5 space-y-1.5">
                  <dt className="text-[15px] leading-[22px] font-medium text-ink">
                    {item.question}
                  </dt>
                  <dd className="text-[14px] leading-[22px] text-ink-2 m-0">
                    {item.answer}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </main>

      <Footer
        onNavigate={onNavigate}
        onOpenHowItDecides={onOpenHowItDecides}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />
    </div>
  );
}
