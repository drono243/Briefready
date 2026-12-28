import {
  CheckCircle2,
  Cpu,
  Layers,
  PackageOpen,
  SlidersHorizontal,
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
      'Workspace components load when needed.',
      'PDF parsing resources load when a PDF is uploaded.',
      'DOCX processing resources load when a DOCX is uploaded.',
      'Supporting pages are loaded independently.',
      'Large UI components are deferred until interaction or idle time where appropriate.',
    ],
  },
  {
    letter: 'B',
    title: 'Render intelligently',
    Icon: SlidersHorizontal,
    points: [
      'Memoized components reduce unnecessary React re-renders.',
      'Localized editing state prevents unrelated panels from updating on every keystroke.',
      'Expensive calculations and repeated lookups are optimized.',
      'Chat and Email previews are formatted only when their corresponding view is active.',
    ],
  },
  {
    letter: 'C',
    title: 'Keep the interface responsive',
    Icon: Cpu,
    points: [
      'DOCX extraction runs in a Web Worker.',
      'Local draft writes are debounced.',
      'Heavy resources are separated from the initial loading path.',
      'Main-thread work is reduced where possible.',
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
    metric: 'Initially preloaded JavaScript',
    before: '644.2 KB',
    after: '320.06 KB',
  },
  {
    metric: 'Initially preloaded JavaScript (gzipped)',
    before: 'Not measured in baseline report',
    after: '99.13 KB',
  },
  {
    metric: 'Reduction in initially preloaded JavaScript',
    before: '—',
    after: '50.3%',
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
    title: 'PDF and DOCX parsing',
    Icon: Upload,
    before:
      "Document-processing libraries could be included in the initial application bundle or occupy the browser's main thread.",
    after:
      'PDF and DOCX resources load only when the corresponding file type is processed. DOCX ZIP validation and extraction run through a Web Worker, with a fallback where needed.',
    benefit:
      'The initial homepage does not pay the cost of document-processing resources that a visitor may never use.',
  },
  {
    num: 'Example 2',
    title: 'Component rendering',
    Icon: Layers,
    before:
      'Typing into one workspace area could trigger unnecessary re-renders in neighboring components.',
    after:
      'Localized state, memoization and cached calculations reduce unrelated rendering work.',
    benefit:
      'A more responsive editing experience, especially in larger workspaces.',
  },
  {
    num: 'Example 3',
    title: 'Smart resource loading',
    Icon: Zap,
    before:
      'Large workspace, landing and supporting-page resources were part of the initial loading path.',
    after:
      'We use dynamic imports, lazy loading and deferred loading where appropriate.',
    benefit:
      'Visitors get the initial experience without immediately downloading every feature.',
  },
];

const TIMELINE_STEPS: string[] = [
  'Measured the original production bundle.',
  'Identified unnecessary initial dependencies.',
  'Separated heavy components and resources.',
  'Moved suitable document processing into a Web Worker.',
  'Reduced unnecessary component updates.',
  'Rebuilt and measured the optimized production output.',
  'Ran type checks, security checks, production build and headless browser verification.',
];

const VERIFICATION_ITEMS: string[] = [
  'TypeScript check passed.',
  'Security scan passed.',
  'Production build passed.',
  'Seven routes were checked using headless Chromium.',
  'Zero console/page errors and zero failed network requests in that reported run.',
  'DOCX worker integration was tested.',
  'A 51-item workspace stress test was performed.',
];

export function OrganizersSpeedSection() {
  return (
    <section id="org-speed" className="scroll-mt-[100px] space-y-8">
      {/* Header + Main Message */}
      <div className="org-reveal is-visible space-y-2 max-w-[680px]">
        <p className="text-[13px] leading-[18px] font-medium text-ink-3 tabular-nums">
          09 · Performance
        </p>
        <h2 className="font-display text-[26px] leading-[32px] sm:text-[32px] sm:leading-[38px] font-medium tracking-[-0.02em] text-ink">
          Speed: Built to Stay Fast
        </h2>
        <p className="text-[18px] leading-[26px] sm:text-[20px] sm:leading-[28px] font-medium text-ink pt-1">
          Most developers focus on making features work. We also focused on making them work fast.
        </p>
        <p className="text-[16px] leading-[25px] text-ink-2 pt-1">
          Performance is easy to ignore when building a product. Every feature adds code, every
          dependency adds weight, and every unnecessary render consumes resources. We wanted
          BriefReady to remain responsive without forcing users to download or process things they
          weren&apos;t using.
        </p>
      </div>

      {/* Philosophy Callout */}
      <div className="card-surface rounded-xl p-6 sm:p-8 space-y-6">
        <div className="rounded-xl border border-line-strong bg-surface-sunk p-5 sm:p-6">
          <p className="text-[13px] leading-[18px] font-medium text-ink-3 mb-2">
            Engineering philosophy
          </p>
          <p className="font-display text-[21px] leading-[29px] sm:text-[25px] sm:leading-[33px] font-medium text-ink">
            Load what is needed. Process what is necessary. Render what matters.
          </p>
        </div>

        {/* Game-Engine-Inspired Thinking */}
        <div className="space-y-3">
          <h3 className="text-[16px] leading-[24px] font-medium text-ink">
            Game-engine-inspired resource loading
          </h3>
          <p className="text-[15px] leading-[24px] text-ink-2">
            In game development, a game engine doesn&apos;t need to fully process every object on
            an enormous map at every moment. It prioritizes what is relevant to the player&apos;s
            current view.
          </p>
          <p className="text-[15px] leading-[24px] text-ink-2">
            We applied a similar principle to our web application. Instead of loading every page,
            parser, modal and workspace component immediately, we made resources available when the
            user actually needs them.
          </p>
        </div>

        {/* Three Principles: A, B, C */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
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
              Production build comparison
            </p>
            <h3 className="font-display text-[22px] leading-[28px] sm:text-[26px] sm:leading-[32px] font-medium text-ink">
              50.3% less initially preloaded JavaScript
            </h3>
          </div>
          <div className="rounded-xl border border-confirmed-border bg-confirmed-bg px-4 py-3 shrink-0">
            <p className="text-[13px] leading-[18px] font-medium text-confirmed">
              Preloaded initial JS
            </p>
            <p className="text-[18px] leading-[24px] font-medium text-ink tabular-nums mt-0.5">
              644.2 KB &rarr; 320.06 KB
            </p>
          </div>
        </div>

        {/* Visual proportional bar comparison */}
        <div className="space-y-3" aria-label="Before and after initial JavaScript visual comparison">
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="font-medium text-ink-2">Before optimization (single initial bundle)</span>
              <span className="font-medium text-ink tabular-nums">644.2 KB</span>
            </div>
            <div className="h-3 w-full rounded-full bg-surface-sunk border border-line overflow-hidden">
              <div className="h-full w-full rounded-full bg-ink-3/60" />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="font-medium text-ink">
                After optimization (99.84 KB entry + 220.22 KB preloaded vendor/runtime/review)
              </span>
              <span className="font-medium text-confirmed tabular-nums">
                320.06 KB (99.13 KB gzip)
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-surface-sunk border border-line overflow-hidden">
              <div className="h-full w-[49.7%] rounded-full bg-confirmed flex overflow-hidden">
                <span
                  className="h-full w-[31.2%] bg-confirmed opacity-100"
                  title="99.84 KB entry chunk"
                />
                <span
                  className="h-full w-[68.8%] bg-confirmed opacity-70"
                  title="220.22 KB vendor/runtime/review chunks"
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
                <th className="py-2.5 px-4 font-medium">After</th>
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
                The original <strong className="font-medium text-ink">644.2 KB</strong> initial bundle
                was split into smaller chunks, reducing the total initially preloaded JavaScript to{' '}
                <strong className="font-medium text-ink">320.06 KB</strong>. The application entry
                chunk itself is now <strong className="font-medium text-ink">99.84 KB</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-3 mt-2 shrink-0" aria-hidden="true" />
              <span>React was separated into its own vendor chunk for better caching.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-3 mt-2 shrink-0" aria-hidden="true" />
              <span>
                Heavy PDF and DOCX processing resources are not fetched on a clean homepage load.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-3 mt-2 shrink-0" aria-hidden="true" />
              <span>Zod validation and other large components are loaded when needed.</span>
            </li>
          </ul>

          <div className="rounded-xl border border-line bg-surface-sunk p-4 space-y-2">
            <p className="text-[13px] leading-[18px] font-medium text-ink-3">
              What this number measures
            </p>
            <p>
              The <strong className="font-medium text-ink">320.06 KB</strong> figure reflects the
              initial bundle-split milestone (entry <code className="text-[13px] font-medium tabular-nums">99.84 KB</code>{' '}
              plus React vendor, runtime, and shared review chunks) compared against the original{' '}
              <code className="text-[13px] font-medium tabular-nums">644.2 KB</code> single bundle rather than comparing{' '}
              <code className="text-[13px] font-medium tabular-nums">99.84 KB</code> alone.
            </p>
            <p>
              After adding multi-project management, custom dropdowns, and deferred loading, the
              current production build measures <strong className="font-medium text-ink">334.16 kB</strong>{' '}
              of initially preloaded JS (<code className="text-[13px] font-medium tabular-nums">104.15 kB</code> gzip,{' '}
              <code className="text-[13px] font-medium tabular-nums">103.40 kB</code> entry chunk) and{' '}
              <code className="text-[13px] font-medium tabular-nums">73.89 kB</code> CSS (<code className="text-[13px] font-medium tabular-nums">14.37 kB</code> gzip)&mdash;about{' '}
              <strong className="font-medium text-ink">48.1%</strong> smaller than the original{' '}
              <code className="text-[13px] font-medium tabular-nums">644.2 KB</code> bundle.
            </p>
            <p>
              Reduced preloaded JavaScript does not equal a proportional speed-up across every
              device or network condition.
            </p>
          </div>
        </div>
      </div>

      {/* Three Engineering Examples */}
      <div className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-[18px] leading-[24px] font-medium text-ink">
            Engineering examples
          </h3>
          <p className="text-[14px] leading-[21px] text-ink-2">
            These optimizations focus on JavaScript loading, component mounting and expensive
            computation, rather than claiming every off-screen DOM element is excluded from
            browser rendering.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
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

      {/* Optimization Timeline & Reported Verification */}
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
              Reported verification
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
              These checks ran in automated CLI builds and headless Chromium against a local
              production preview. Lighthouse scores and real mobile device performance were not
              measured, and Gemini backend APIs, prompts, and review/scope logic remained
              unchanged.
            </p>
          </div>
        </div>
      </div>

      {/* Section Takeaway */}
      <div className="rounded-xl border border-line-strong bg-surface-sunk p-5 sm:p-6">
        <p className="text-[15px] leading-[24px] font-medium text-ink">
          We didn&apos;t just build a tool with features. We thought about the cost of those features
          and engineered BriefReady to load and process them intelligently.
        </p>
      </div>
    </section>
  );
}
