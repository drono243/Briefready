import {
  CheckCircle2,
  Cpu,
  Gauge,
  Layers,
  PackageOpen,
  Play,
  SlidersHorizontal,
  Type,
  Upload,
  Zap,
  type LucideIcon,
} from 'lucide-react';

interface PrincipleGroup {
  letter: string;
  title: string;
  Icon: LucideIcon;
  points: string[];
}

const PRINCIPLES: PrincipleGroup[] = [
  {
    letter: 'A',
    title: 'Load on demand',
    Icon: PackageOpen,
    points: [
      'Workspace, landing, and supporting pages load independently via dynamic imports.',
      'PDF (pdfjs-dist) and DOCX (mammoth) parsers load only when a file is uploaded.',
      'Tutorial video mounts only when you press Play (preload="none", zero eager bytes).',
      'All lucide-react icons bundle into one shared 10.93 KiB gz chunk instead of dozens of tiny icon requests.',
    ],
  },
  {
    letter: 'B',
    title: 'Eliminate hidden waits',
    Icon: Gauge,
    points: [
      'Variable fonts (Hanken Grotesk & Instrument Sans) are self-hosted and preloaded locally with font-display: swap—zero Google Fonts round-trips.',
      'Static routes (/pricing, /contact, /about, /terms, /organizers) render directly with zero "Preparing your workspace..." splash flash.',
      'CSP style-src and font-src are tightened strictly to \'self\'.',
      'HTTP byte-range serving streams /tutorial.mp4 smoothly only after you opt in.',
    ],
  },
  {
    letter: 'C',
    title: 'Render intelligently',
    Icon: SlidersHorizontal,
    points: [
      'Memoized components reduce unnecessary React re-renders.',
      'Localized editing state keeps unrelated panels quiet on every keystroke.',
      'Chat and Email previews format only when their view is active.',
      'Above-the-fold sections render immediately at full opacity without waiting for observers.',
    ],
  },
  {
    letter: 'D',
    title: 'Keep AI & main thread snappy',
    Icon: Cpu,
    points: [
      'DOCX validation and extraction run in a dedicated Web Worker with safe fallback.',
      'Gemini /api/review uses thinking_level: "low" and /api/followup uses "minimal" with tightened prompts and schemas.',
      'Staged progress labels ("Reading request..." → "Matching exact quotes..." → "Checking quote blockers...") replace static spinners.',
      'Local draft writes are debounced so typing never stalls the UI.',
    ],
  },
];

const BUILD_METRICS: Array<{
  metric: string;
  before: string;
  after: string;
  highlight?: boolean;
}> = [
  {
    metric: 'Initially preloaded JavaScript (uncompressed)',
    before: '644.2 KB (single bundle)',
    after: '402.34 KiB (7 files, incl. OCR/Meeting/Tutorial)',
    highlight: true,
  },
  {
    metric: 'Initially preloaded JavaScript (gzipped)',
    before: 'Not recorded in baseline',
    after: '121.96 KiB (entry chunk 43.98 KB gz / 60 KB budget)',
  },
  {
    metric: 'Auth chunk group (gzipped)',
    before: 'Bundled in app entry',
    after: '9.26 KB gz (budget 15 KB gz)',
  },
  {
    metric: 'Preloaded CSS (1 file)',
    before: '—',
    after: '87.98 KiB raw / 16.44 KiB gzip',
  },
  {
    metric: 'External Google Fonts requests on load',
    before: '2 origins + stylesheet round-trip',
    after: '0 (self-hosted .woff2: 34.7 KB + 30.1 KB)',
    highlight: true,
  },
  {
    metric: 'Eager /tutorial.mp4 requests on load',
    before: 'Up to 3 aborted metadata requests (8 MB file)',
    after: '0 (mounted only on Play click, preload="none")',
    highlight: true,
  },
];

const ENGINEERING_EXAMPLES: Array<{
  num: string;
  title: string;
  Icon: LucideIcon;
  before: string;
  after: string;
  benefit: string;
}> = [
  {
    num: 'Example 1',
    title: 'Self-hosted variable fonts',
    Icon: Type,
    before:
      'Every cold visit waited on external Google Fonts DNS, TLS, stylesheet, and font round-trips before final text settled.',
    after:
      'Hanken Grotesk (34.7 KB) and Instrument Sans (30.1 KB) ship from /public/fonts/ as preloaded .woff2 files with font-display: swap and CSP locked to \'self\'.',
    benefit:
      'Zero external font requests, stricter privacy/CSP, and consistent typography on every reload.',
  },
  {
    num: 'Example 2',
    title: 'Zero eager video bytes',
    Icon: Play,
    before:
      'Mounting <video src="/tutorial.mp4" preload="metadata"> eagerly fired range requests on initial page load even when visitors never pressed Play.',
    after:
      'A lightweight 16:9 preview card renders first. Clicking Play mounts <video preload="none" src="/tutorial.mp4"> and starts streaming via HTTP byte ranges.',
    benefit:
      'Zero aborted MP4 requests on / and /reviews/:id/results while keeping instant playback when wanted.',
  },
  {
    num: 'Example 3',
    title: 'PDF, DOCX & icon bundling',
    Icon: Upload,
    before:
      'Document parsers weighed down initial load, and tree-shaken icons emitted dozens of tiny micro-chunks requiring extra HTTP requests.',
    after:
      'PDF (444.09 kB) and DOCX (306.73 kB) load strictly on upload (DOCX runs in a Web Worker). All lucide-react icons consolidate into one 10.93 KiB gz chunk.',
    benefit:
      'Homepage stays lean without downloading parsers you never touch or juggling micro-requests.',
  },
  {
    num: 'Example 4',
    title: 'Faster AI routes & staged feedback',
    Icon: Zap,
    before:
      'Default reasoning settings, verbose prompts, and static spinners made review and follow-up calls feel slower than necessary.',
    after:
      'Tuned thinking_level ("low" on /api/review, "minimal" on /api/followup and /api/health), tightened prompts/schemas, and added clear staged progress labels.',
    benefit:
      'Lower model overhead plus immediate step-by-step clarity while waiting on real Gemini calls.',
  },
  {
    num: 'Example 5',
    title: 'Zero-flash routes & smart rendering',
    Icon: Layers,
    before:
      'Lazy static routes briefly flashed "Preparing your workspace...", and typing into one panel could re-render neighboring panels.',
    after:
      'Static pages fall back directly to the matching canvas background, while localized state, memoization, and debounced IndexedDB writes keep typing smooth.',
    benefit:
      'Calm, instant-feeling page transitions and responsive editing even in dense reviews.',
  },
];

const TIMELINE_STEPS: string[] = [
  'Measured the original 644.2 KB single production bundle.',
  'Split heavy dependencies (PDF.js, Mammoth, GSAP, Workspace, Organizers) into on-demand chunks (50.3% drop to 320.06 KB at the first milestone).',
  'Moved DOCX ZIP validation and extraction off the main thread into a Web Worker.',
  'Localized editing state, memoized components, and debounced IndexedDB draft writes.',
  'Self-hosted Hanken Grotesk & Instrument Sans .woff2 fonts, added preload hints, and tightened CSP to \'self\'.',
  'Switched tutorial video to lazy Play-click mounting (preload="none") and consolidated icon micro-chunks into one shared chunk.',
  'Removed static-route splash flashes, tuned Gemini thinking levels ("low" / "minimal"), and added staged progress labels.',
  'Verified with TypeScript, security lint, 85 unit/integration tests, verify:prod budgets, and 12 desktop/mobile Playwright E2E tests.',
];

const VERIFICATION_ITEMS: string[] = [
  'TypeScript check (tsc --noEmit) passed with 0 errors.',
  'Security lint & static scan (lint:security) passed.',
  '85/85 unit & integration tests passed across all 7 suites (no GEMINI_API_KEY needed).',
  'Production Vite build (2,752 modules, 2.71s) & verify:prod passed (43.98 KB gz entry / 9.26 KB gz auth).',
  '12/12 Playwright E2E tests passed across desktop (1280×860) and mobile (390×844).',
  'Verified 0 external Google Fonts requests and 0 eager /tutorial.mp4 requests on home load.',
  'Verified 0 "Preparing your workspace..." flashes on /pricing and /contact.',
];

export function OrganizersSpeedSection() {
  return (
    <section id="org-speed" className="scroll-mt-[120px] space-y-8">
      {/* Header + Main Message */}
      <div className="org-reveal is-visible space-y-2 max-w-[700px]">
        <p className="text-[13px] leading-[18px] font-medium text-ink-3 tabular-nums">
          09 · Performance
        </p>
        <h2 className="font-display text-[26px] leading-[32px] sm:text-[32px] sm:leading-[38px] font-medium tracking-[-0.02em] text-ink">
          Speed: Built to Stay Fast
        </h2>
        <p className="text-[18px] leading-[26px] sm:text-[20px] sm:leading-[28px] font-medium text-ink pt-1">
          Almost no one stops to optimize speed. Most demos just make features work—we engineered
          every layer to stay fast.
        </p>
        <p className="text-[16px] leading-[25px] text-ink-2 pt-1">
          Every feature adds hidden weight: external font requests, eager video downloads, tiny icon
          chunks, splash flashes, bloated AI prompts, and unnecessary re-renders. When a freelancer
          opens a client message on a phone between calls, those invisible delays add up fast. We
          audited and cut them one by one.
        </p>
      </div>

      {/* Philosophy Callout */}
      <div className="card-surface rounded-xl p-6 sm:p-8 space-y-6">
        <div className="rounded-xl border border-line-strong bg-surface-sunk p-5 sm:p-6">
          <p className="text-[13px] leading-[18px] font-medium text-ink-3 mb-2">
            Engineering philosophy
          </p>
          <p className="font-display text-[21px] leading-[29px] sm:text-[25px] sm:leading-[33px] font-medium text-ink">
            Load what is needed. Process what is necessary. Render what matters. Cut every hidden
            wait.
          </p>
        </div>

        {/* Game-Engine-Inspired Thinking */}
        <div className="space-y-3">
          <h3 className="text-[16px] leading-[24px] font-medium text-ink">
            Game-engine-inspired resource loading
          </h3>
          <p className="text-[15px] leading-[24px] text-ink-2">
            A game engine never loads every texture and prop on an entire map at once—it prioritizes
            only what matters to the player&apos;s current view. We applied that exact mindset to a
            web SaaS app: don&apos;t make visitors download PDF/DOCX parsers, an 8 MB video, or
            third-party font servers just to read the homepage.
          </p>
        </div>

        {/* Four Principles: A, B, C, D */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          {PRINCIPLES.map(({ letter, title, Icon, points }) => (
            <div
              key={letter}
              className="rounded-xl border border-line bg-surface-raised p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center gap-2.5">
                <span className="shrink-0 w-8 h-8 rounded-lg bg-surface-sunk border border-line flex items-center justify-center text-ink">
                  <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] leading-[18px] font-medium text-ink-3">
                    Principle {letter}
                  </p>
                  <h4 className="text-[15px] leading-[20px] font-medium text-ink">{title}</h4>
                </div>
              </div>

              <ul className="space-y-2 text-[13px] leading-[19px] text-ink-2">
                {points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2">
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-ink-3 mt-1.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Measured Before-and-After Results */}
      <div className="card-surface rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-line">
          <div className="space-y-1">
            <p className="text-[13px] leading-[18px] font-medium text-ink-3">
              Measured production build
            </p>
            <h3 className="font-display text-[22px] leading-[28px] sm:text-[26px] sm:leading-[32px] font-medium text-ink">
              Lean initial path, even after full Round 3 features
            </h3>
          </div>
          <div className="rounded-xl border border-confirmed-border bg-confirmed-bg px-4 py-3 shrink-0">
            <p className="text-[13px] leading-[18px] font-medium text-confirmed">
              Entry chunk (gzip)
            </p>
            <p className="text-[18px] leading-[24px] font-medium text-ink tabular-nums mt-0.5">
              43.98 KB / 60 KB
            </p>
          </div>
        </div>

        {/* Visual proportional bar comparison */}
        <div className="space-y-3" aria-label="Before and after initial JavaScript visual comparison">
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="font-medium text-ink-2">Original single initial bundle (Round 1)</span>
              <span className="font-medium text-ink tabular-nums">644.2 KB</span>
            </div>
            <div className="h-3 w-full rounded-full bg-surface-sunk border border-line overflow-hidden">
              <div className="h-full w-full rounded-full bg-ink-3/60" />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="font-medium text-ink">
                First bundle-split milestone (pre-OCR &amp; meeting features)
              </span>
              <span className="font-medium text-confirmed tabular-nums">
                320.06 KB (&minus;50.3%)
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-surface-sunk border border-line overflow-hidden">
              <div className="h-full w-[49.7%] rounded-full bg-confirmed opacity-80" />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="font-medium text-ink">
                Current full build (7 preloaded files, incl. OCR, meetings, tutorial &amp; self-hosted fonts)
              </span>
              <span className="font-medium text-confirmed tabular-nums">
                402.34 KiB (121.96 KiB gz)
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-surface-sunk border border-line overflow-hidden">
              <div className="h-full w-[62.5%] rounded-full bg-confirmed flex overflow-hidden">
                <span
                  className="h-full w-[39.0%] bg-confirmed opacity-100"
                  title="156.80 KiB entry chunk (43.98 KB gz)"
                />
                <span
                  className="h-full w-[61.0%] bg-confirmed opacity-70"
                  title="React vendor, consolidated icons, runtime & shared helpers"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Exact comparison table */}
        <div className="rounded-xl border border-line overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line bg-surface-sunk text-[13px] leading-[18px] font-medium text-ink-3">
                <th className="py-2.5 px-4 font-medium">Metric</th>
                <th className="py-2.5 px-4 font-medium">Before</th>
                <th className="py-2.5 px-4 font-medium">Current (measured)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-[14px] leading-[20px]">
              {BUILD_METRICS.map((row) => (
                <tr key={row.metric} className="align-top">
                  <td className="py-3 px-4 text-ink font-medium">{row.metric}</td>
                  <td className="py-3 px-4 text-[13px] text-ink-2 tabular-nums">
                    {row.before}
                  </td>
                  <td
                    className={`py-3 px-4 text-[13px] tabular-nums ${
                      row.highlight ? 'font-medium text-confirmed' : 'text-ink'
                    }`}
                  >
                    {row.after}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Technical notes & honest scope */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px] leading-[20px] text-ink-2">
          <ul className="space-y-2">
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-3 mt-2 shrink-0" aria-hidden="true" />
              <span>
                Consolidated from <strong className="font-medium text-ink">10</strong> preloaded JS
                files down to <strong className="font-medium text-ink">7</strong> by bundling{' '}
                <code className="text-[13px] font-medium">lucide-react</code> into one{' '}
                <code className="text-[13px] font-medium tabular-nums">10.93 KiB gz</code> chunk.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-3 mt-2 shrink-0" aria-hidden="true" />
              <span>
                Heavy lazy chunks stay completely off the homepage path:{' '}
                <code className="text-[13px] font-medium tabular-nums">pdfjs-dist</code> (133.43 kB
                gz), <code className="text-[13px] font-medium tabular-nums">mammoth</code> (94.28 kB
                gz), <code className="text-[13px] font-medium tabular-nums">gsap</code> (44.38 kB
                gz), and <code className="text-[13px] font-medium tabular-nums">WorkspaceView</code>{' '}
                (20.85 kB gz).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-3 mt-2 shrink-0" aria-hidden="true" />
              <span>
                <code className="text-[13px] font-medium">verify:prod</code> enforces hard gzip
                budgets on every build (&lt; 60 KB gz entry, &lt; 15 KB gz auth group).
              </span>
            </li>
          </ul>

          <div className="rounded-xl border border-line bg-surface-sunk p-4 space-y-2">
            <p className="text-[13px] leading-[18px] font-medium text-ink-3">
              What these numbers honestly measure
            </p>
            <p>
              The first bundle split cut initial JS from{' '}
              <code className="text-[13px] font-medium tabular-nums">644.2 KB</code> to{' '}
              <code className="text-[13px] font-medium tabular-nums">320.06 KB</code> (50.3%
              smaller). Even after shipping full OCR, meeting recording, online Chrome/Edge tab
              audio, multi-project history, and the walkthrough tutorial, the current production
              build still sits at{' '}
              <strong className="font-medium text-ink tabular-nums">402.34 KiB</strong> raw (
              <code className="text-[13px] font-medium tabular-nums">121.96 KiB</code> gz)&mdash;
              <strong className="font-medium text-ink">37.5% smaller</strong> than the original
              unsplit single bundle.
            </p>
            <p>
              Bundle byte reductions improve initial download cost, though real-world latency still
              depends on device CPU, network speed, and live Gemini API response time.
            </p>
          </div>
        </div>
      </div>

      {/* Five Engineering Examples */}
      <div className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-[18px] leading-[24px] font-medium text-ink">
            Engineering examples
          </h3>
          <p className="text-[14px] leading-[21px] text-ink-2">
            Five concrete speed details most hackathon demos overlook.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ENGINEERING_EXAMPLES.map(({ num, title, Icon, before, after, benefit }) => (
            <article
              key={num}
              className="card-surface rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <span className="shrink-0 w-8 h-8 rounded-lg bg-surface-sunk border border-line flex items-center justify-center text-ink">
                    <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] leading-[18px] font-medium text-ink-3">
                      {num}
                    </p>
                    <h4 className="text-[15px] leading-[20px] font-medium text-ink">{title}</h4>
                  </div>
                </div>

                <div className="space-y-3 text-[13px] leading-[19px]">
                  <div className="rounded-lg bg-surface-sunk p-3 space-y-1">
                    <p className="text-[13px] leading-[18px] font-medium text-ink-3">
                      Before
                    </p>
                    <p className="text-ink-2">{before}</p>
                  </div>

                  <div className="rounded-lg border border-confirmed-border bg-confirmed-bg p-3 space-y-1">
                    <p className="text-[13px] leading-[18px] font-medium text-confirmed">
                      After
                    </p>
                    <p className="text-ink">{after}</p>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-line text-[13px] leading-[19px]">
                <span className="font-medium text-ink">Benefit: </span>
                <span className="text-ink-2">{benefit}</span>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Optimization Timeline & Verified Checks */}
      <div className="card-surface rounded-xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-[13px] leading-[18px] font-medium text-ink-3">
              Process
            </p>
            <h3 className="text-[18px] leading-[24px] font-medium text-ink">
              How we approached optimization
            </h3>
          </div>

          <ol className="space-y-2.5">
            {TIMELINE_STEPS.map((step, index) => (
              <li key={step} className="flex items-start gap-3 text-[14px] leading-[20px]">
                <span className="shrink-0 w-6 h-6 rounded-md bg-surface-sunk border border-line text-[13px] font-medium text-ink flex items-center justify-center tabular-nums mt-0.5">
                  {index + 1}
                </span>
                <span className="text-ink-2 pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-[13px] leading-[18px] font-medium text-ink-3">
              Verified results
            </p>
            <h3 className="text-[18px] leading-[24px] font-medium text-ink">
              Checks run after optimization
            </h3>
          </div>

          <ul className="space-y-2 text-[14px] leading-[20px] text-ink-2">
            {VERIFICATION_ITEMS.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2
                  size={15}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="text-confirmed shrink-0 mt-1"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="rounded-xl border border-line bg-surface-sunk p-4 text-[13px] leading-[19px] text-ink-2 space-y-1.5">
            <p className="font-medium text-ink">Automated checks vs. real devices</p>
            <p>
              These checks ran in automated CLI builds and headless Chromium against the live app.
              Lighthouse scores and real-device lab benchmarks were not run in this container, and
              no numbers have been estimated or invented.
            </p>
          </div>
        </div>
      </div>

      {/* Section Takeaway */}
      <div className="rounded-xl border border-line-strong bg-surface-sunk p-5 sm:p-6">
        <p className="text-[15px] leading-[24px] font-medium text-ink">
          Anyone can wire up an API and call it done. We treated every kilobyte, every font request,
          every aborted video byte, every splash flash, and every wasted thinking token as a real
          UX cost&mdash;and engineered them out.
        </p>
      </div>
    </section>
  );
}
