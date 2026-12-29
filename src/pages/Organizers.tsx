import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  BarChart3,
  CircleCheck,
  CircleDashed,
  CircleQuestionMark,
  ClipboardList,
  Clock,
  Code2,
  Cpu,
  Database,
  ExternalLink,
  Eye,
  FileCheck,
  FileText,
  Gauge,
  GitCompareArrows,
  Highlighter,
  History,
  Info,
  Languages,
  Layers,
  LayoutDashboard,
  Link2,
  Lock,
  Mail,
  MessageSquare,
  MessageSquareReply,
  Mic,
  Receipt,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  SunMoon,
  TriangleAlert,
  Upload,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import {
  DECISION_TOPICS,
  MAX_REPLIES,
  MAX_REPLY_CHARS,
  MAX_REQUEST_CHARS,
  MAX_SCOPE_CHECK_CHARS,
  MAX_SCOPE_VERSIONS,
  SAMPLE_REQUESTS,
  TOPIC_LABELS,
} from '../types/review.ts';
import { MAX_DRAFT_BYTES, MAX_FILE_BYTES, MAX_PDF_PAGES } from '../lib/limits.ts';
import { MAX_OCR_FILE_BYTES, MAX_OCR_PAGES } from '../lib/ocrValidation.ts';
import { MAX_MEETING_DURATION_SEC, MAX_MEETING_FILE_BYTES } from '../lib/meetingValidation.ts';
import { Footer, type FooterNavigateOptions } from '../components/Footer.tsx';
import { StatusChip } from '../components/StatusChip.tsx';
import { OrganizersSpeedSection } from '../components/OrganizersSpeedSection.tsx';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';

interface OrganizersProps {
  onTryTool: (sampleText?: string) => void;
  onNavigate?: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: FooterNavigateOptions
  ) => void;
  onOpenHowItDecides?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

interface SectionLink {
  id: string;
  label: string;
}

const SECTION_LINKS: SectionLink[] = [
  { id: 'org-tour', label: 'Take the tour' },
  { id: 'org-why', label: 'Why' },
  { id: 'org-what', label: 'What it does' },
  { id: 'org-how', label: 'How it works' },
  { id: 'org-working', label: 'Working today' },
  { id: 'org-tech', label: 'Tech choices' },
  { id: 'org-changed', label: 'What changed' },
  { id: 'org-trust', label: 'Trust & safety' },
  { id: 'org-speed', label: 'Speed' },
  { id: 'org-nologin', label: 'Optional accounts' },
  { id: 'org-next', label: 'Coming next' },
  { id: 'org-improving', label: 'Keep improving' },
  { id: 'org-limits', label: 'Honest limits' },
  { id: 'org-built', label: 'How it was built' },
];

const REPO_URL = 'https://github.com/drono243/Briefready';

const CONTRADICTORY_SAMPLE =
  SAMPLE_REQUESTS.find((s) => s.id === 'contradictory')?.text ??
  'We want a simple site, just a landing page, but customers should be able to create accounts, pay online and chat with support. Launch before Diwali. Keep it minimal but premium.';

const MAX_FILE_MB = Math.round(MAX_FILE_BYTES / (1024 * 1024));
const MAX_OCR_MB = Math.round(MAX_OCR_FILE_BYTES / (1024 * 1024));
const MAX_MEETING_MB = Math.round(MAX_MEETING_FILE_BYTES / (1024 * 1024));
const MAX_MEETING_MIN = Math.round(MAX_MEETING_DURATION_SEC / 60);
const MAX_DRAFT_KB = Math.round(MAX_DRAFT_BYTES / 1024);

const REDDIT_EVIDENCE: Array<{ url: string; label: string; summary: string }> = [
  {
    url: 'https://www.reddit.com/r/freelance/comments/1ozc3zq/lost_2300_to_scope_creep_on_one_project_how_do/',
    label: 'r/freelance: Lost $2,300 to scope creep on one project',
    summary: 'a landing page scoped at 20 hours grew to 43',
  },
  {
    url: 'https://www.reddit.com/r/freelance/comments/1n7sk5o/trying_to_get_out_of_hellish_contract/',
    label: 'r/freelance: Trying to get out of hellish contract',
    summary: 'a barely defined brief',
  },
  {
    url: 'https://www.reddit.com/r/freelance/comments/1pm5j8y/freelanced_on_an_academic_simulation_project/',
    label: 'r/freelance: Freelanced on an academic simulation project',
    summary: 'the meaning of the agreed work shifted at payment time',
  },
  {
    url: 'https://www.reddit.com/r/Entrepreneur/comments/1pyqmp5/how_to_politely_tell_a_client_the_project_is/',
    label: 'r/Entrepreneur: How to politely tell a client the project is done',
    summary: 'changes kept coming after approval',
  },
  {
    url: 'https://www.reddit.com/r/digital_marketing/comments/1pdc4xd/why_were_losing_money_on_creator_marketing/',
    label: 'r/digital_marketing: Why we are losing money on creator marketing',
    summary: 'a broad service label pulled in unplanned tasks',
  },
  {
    url: 'https://www.reddit.com/r/agency/comments/1no7ej5/small_favors_can_eat_your_margins_heres_how_you/',
    label: 'r/agency: Small favors can eat your margins',
    summary: 'small favours piled up',
  },
];

const IGNITION_URL =
  'https://www.thedrum.com/news/2025/05/22/cash-flow-crunch-us-agencies-struggle-grow-late-payments-and-scope-creep-bite';

const WORKING_FEATURES: Array<{ Icon: LucideIcon; title: string; detail: string }> = [
  {
    Icon: FileText,
    title: 'Paste or try built-in samples',
    detail: `Paste up to ${MAX_REQUEST_CHARS.toLocaleString('en-US')} characters, or start from Very vague, Partly clear, Contradictory, a fictional scanned brief, or a fictional meeting recording.`,
  },
  {
    Icon: FileCheck,
    title: 'Evidence Verification',
    detail: 'Every extracted requirement carries a verified label (Direct quote, Paraphrase, Assumption, Uncertain, Unsupported, or Unverified). Code checks exact quotes and recomputes offsets; unsupported quotes cannot stay Confirmed.',
  },
  {
    Icon: Upload,
    title: 'Unified document upload & OCR',
    detail: `Upload text-selectable PDF (up to ${MAX_PDF_PAGES} pages), DOCX, TXT, or MD files locally up to ${MAX_FILE_MB} MB—or scanned PDF, JPG, and PNG files up to ${MAX_OCR_MB} MB (${MAX_OCR_PAGES} pages) via /api/ocr with Quick check, View in source, and edit & re-analyse.`,
  },
  {
    Icon: Mic,
    title: 'Meeting-to-Review',
    detail: `Upload MP3, WAV, M4A, WEBM, or MP4 (up to ${MAX_MEETING_MB} MB / ${MAX_MEETING_MIN} min), record in-person, or record an online meeting on desktop Chrome/Edge (tab audio + mic, audio only, dual level meters). Mandatory consent gate, speaker rename, timestamped playback, and conflict flags.`,
  },
  {
    Icon: Highlighter,
    title: 'Annotated original',
    detail: 'Jump straight to quoted text on the ruled paper, highlight lines in scanned pages, or jump to the exact timestamp in a meeting transcript.',
  },
  {
    Icon: History,
    title: 'Edit status and history',
    detail: 'Change labels, edit status, and inspect a timestamped history of every change per item.',
  },
  {
    Icon: GitCompareArrows,
    title: 'Conflict warnings',
    detail: 'Flags statements that pull against each other across messages or meeting segments, quotes both sides, and never picks a side.',
  },
  {
    Icon: ClipboardList,
    title: 'Editable brief & checklist',
    detail: 'Build a brief and deliverables checklist from Confirmed items; copy or download as Markdown.',
  },
  {
    Icon: MessageSquare,
    title: 'Prioritised questions',
    detail: 'Generate follow-up questions formatted for Chat or Email, ready to copy or share.',
  },
  {
    Icon: MessageSquareReply,
    title: 'Follow-up replies & exclusion reconciliation',
    detail: `Paste up to ${MAX_REPLIES} client replies (${MAX_REPLY_CHARS.toLocaleString('en-US')} chars each), review changes before approving, and auto-reconcile confirmed features if a reply explicitly excludes them—with Undo.`,
  },
  {
    Icon: Lock,
    title: 'Scope lock & change check',
    detail: `Lock confirmed points as versioned snapshots (up to ${MAX_SCOPE_VERSIONS}) and check new asks up to ${MAX_SCOPE_CHECK_CHARS.toLocaleString('en-US')} chars.`,
  },
  {
    Icon: Gauge,
    title: 'Fast loading & staged AI progress',
    detail: 'Self-hosted preloaded fonts (0 external font requests), lazy walkthrough video (preload="none"), zero static-route splash flash, consolidated icon chunk, and staged progress labels on review and reply checks.',
  },
  {
    Icon: LayoutDashboard,
    title: 'Multi-project management & history',
    detail: 'Create multiple independent client projects, keep versioned review histories, reopen older reviews read-only, archive/restore, search, and export/import JSON backups in browser IndexedDB.',
  },
  {
    Icon: SunMoon,
    title: 'Per-review URLs, themes & autosave',
    detail: `Each review has its own URL (/reviews/:id(/*)) with IndexedDB autosave (briefready_projects_db + briefready_review_drafts_db for text, OCR previews, audio blobs, edits, and step), light/dark modes, and ${MAX_DRAFT_KB} KB intake draft fallback.`,
  },
];

const TECH_CHOICES: Array<{
  Icon: LucideIcon;
  layer: string;
  choice: string;
  reason: string;
}> = [
  {
    Icon: Layers,
    layer: 'UI & State',
    choice: 'React 19 + TypeScript',
    reason: 'Many linked views update from one typed state, and mistakes surface before release.',
  },
  {
    Icon: Code2,
    layer: 'Build, Fonts & Styling',
    choice: 'Vite + Tailwind CSS v4 + self-hosted .woff2 fonts',
    reason: 'Fast builds, one set of light/dark tokens, consolidated lucide-icons chunk, and preloaded local Hanken Grotesk & Instrument Sans fonts with zero external font round-trips.',
  },
  {
    Icon: Server,
    layer: 'Backend',
    choice: 'Express, runs serverless on Vercel',
    reason: 'The API key stays on the server; one small codebase across server/app.ts and api/index.ts with HTTP byte-range serving for /tutorial.mp4.',
  },
  {
    Icon: Cpu,
    layer: 'AI Model',
    choice: 'Gemini via @google/genai (store: false)',
    reason:
      'Structured output checked by our own code. Uses thinking_level "low" on /api/review and "minimal" on /api/followup and /api/health to cut latency. Default gemini-3.5-flash-lite, fallback gemini-3.1-flash-lite then gemini-helium (optional GEMINI_MODEL override goes first).',
  },
  {
    Icon: FileCheck,
    layer: 'Validation',
    choice: 'Zod',
    reason: 'Request payloads, model JSON output, and saved browser drafts are all validated strictly.',
  },
  {
    Icon: Upload,
    layer: 'File Reading, OCR & Audio',
    choice: 'pdfjs-dist + mammoth + /api/ocr + /api/transcribe (Web Audio API)',
    reason: 'Text-selectable files stay in the browser. Scanned PDFs/images use /api/ocr (3 MB max) and consented meeting audio uses /api/transcribe (3 MB / 10 min max, recorded at 32 kbps) so base64 JSON stays under Vercel\'s 4.5 MB body limit. Online meetings mix tab audio and mic in the browser on desktop Chrome/Edge without saving screen video.',
  },
  {
    Icon: Database,
    layer: 'Storage',
    choice: 'Browser IndexedDB (no server database)',
    reason: 'Multi-project records, review histories (briefready_projects_db), and per-review autosave drafts including OCR previews and audio blobs (briefready_review_drafts_db) stay locally in the browser with JSON export/import. Optional accounts are local-only.',
  },
  {
    Icon: Eye,
    layer: 'Motion & Visuals',
    choice: 'GSAP, Lucide, Paper shaders',
    reason: 'Motion on the landing page, clear UI symbols, and a subtle wave shader on the home screen.',
  },
];

const CHANGES_ALONG_THE_WAY: Array<{
  topic: string;
  before: string;
  now: string;
  why: string;
}> = [
  {
    topic: 'File reading',
    before: 'Earlier the server sent uploaded files to the model.',
    now: 'Text-selectable PDF, DOCX, TXT, and MD files are extracted locally in the browser. Scanned PDFs/images go to /api/ocr and consented meeting audio goes to /api/transcribe.',
    why: 'Keeps ordinary documents private on-device while unlocking scanned briefs, photos, and recorded meetings.',
  },
  {
    topic: 'File types',
    before: 'Earlier PDF, DOCX, XLSX, and PPTX.',
    now: 'Now PDF, DOCX, TXT, MD, JPG, PNG, and meeting audio (MP3, WAV, M4A, WEBM, MP4).',
    why: 'Covers real client briefs arriving as chat messages, docs, scans, phone photos, or calls.',
  },
  {
    topic: 'Input',
    before: 'Round 1 plan said pasted text only; file upload and audio were not planned.',
    now: 'Unified intake accepts pasted text, documents/images with automatic OCR Quick check, and meetings (Record live, Record online meeting on desktop Chrome/Edge, or audio upload).',
    why: 'All three inputs share the same flow: add source → loading → Quick check (only if needed) → results.',
  },
  {
    topic: 'Framework',
    before: 'Round 1 plan said Next.js with TypeScript.',
    now: 'React 19 with Vite and an Express API (serverless on Vercel).',
    why: 'For a focused tool nothing needed server rendering, and this setup supports the API routes and per-review SPA routing cleanly.',
  },
  {
    topic: 'Models',
    before: 'Round 1 plan named one model: Gemini 3.5 Flash-Lite.',
    now: 'Default gemini-3.5-flash-lite with fallback order gemini-3.1-flash-lite, then gemini-helium (plus optional GEMINI_MODEL override).',
    why: 'If a model is rejected or unavailable (for example 404 or unsupported), the review can still fall back to the next model.',
  },
  {
    topic: 'Quote rule',
    before: 'Round 1 plan said items without an exact quote are removed or sent to manual review.',
    now: 'Evidence Verification labels every requirement (Direct quote, Paraphrase, Assumption, Uncertain, Unsupported, or Unverified). Code checks exactText character by character and recomputes offsets; unsupported quotes lose quote styling and cannot stay Confirmed.',
    why: 'The user sees exactly where every requirement came from, and nothing is fabricated or silently hidden.',
  },
  {
    topic: 'Speed & loading',
    before: 'Single 644.2 KB bundle, external Google Fonts, eager tutorial video metadata, static-route splash flash, and tiny icon micro-chunks.',
    now: 'Code-split build (43.98 KB gz entry / 7 preloaded files), self-hosted preloaded .woff2 fonts, lazy Play-click video (preload="none"), zero splash flash on static routes, consolidated icon chunk, and tuned Gemini thinking levels.',
    why: 'Most demos stop once features work; we treated every hidden network request, byte, flash, and wasted thinking token as a real UX cost.',
  },
  {
    topic: 'Automated tests',
    before: 'Round 1 plan listed Vitest and Playwright.',
    now: '7 Node/tsx suites (85/85 passing locally without GEMINI_API_KEY) plus 12 Playwright E2E browser tests (6 desktop + 6 mobile in tests/e2e/app.spec.ts), security lint, production build, and verify:prod wired into GitHub Actions CI.',
    why: 'Verifies quote verification, validation, consent gating, layout bounds, lazy video, self-hosted fonts, and state isolation end to end.',
  },
  {
    topic: 'Beyond the Round 1 plan',
    before: 'Single pasted request reviewed once.',
    now: 'Delivered Evidence Verification, Scanned PDF & Image OCR, Meeting-to-Review with Record online meeting, walkthrough video tutorial, follow-up replies with exclusion reconciliation, conflict warnings, scope lock, multi-project history, and per-review URLs with IndexedDB autosave.',
    why: 'Real client threads move across documents and calls, and freelancers need proof and continuity across refreshes.',
  },
];

const COMING_NEXT: Array<{ Icon: LucideIcon; title: string; detail: string }> = [
  {
    Icon: UserX,
    title: 'Cloud accounts with sync across devices',
    detail: 'Optional server-backed accounts to sync projects and history across devices (today accounts are local-only in this browser).',
  },
  {
    Icon: LayoutDashboard,
    title: 'Cross-device cloud sync',
    detail: 'Sync saved projects, clients, and versioned review histories across devices (currently stored locally in browser IndexedDB).',
  },
  {
    Icon: BarChart3,
    title: 'Scope insights charts',
    detail: 'Most-missed topics, unclear points per client, and scope changes over time.',
  },
  {
    Icon: Mail,
    title: 'Automation and imports',
    detail: 'Import messages from Gmail or WhatsApp and set follow-up reminders.',
  },
  {
    Icon: Languages,
    title: 'Hindi, Hinglish & regional languages',
    detail: 'Support for Hindi, Hinglish (mixed Hindi-English), Gujarati, and other regional languages.',
  },
  {
    Icon: Link2,
    title: 'Client approval link',
    detail: 'Share a link so the client can directly confirm the locked scope.',
  },
  {
    Icon: Receipt,
    title: 'Estimate and invoice drafts',
    detail: 'Turn an agreed scope snapshot straight into quote and invoice drafts.',
  },
  {
    Icon: Layers,
    title: 'Project-type templates and team sharing',
    detail: 'Reusable topic checklists by project type and shared workspaces.',
  },
];

const KEEP_IMPROVING: string[] = [
  'Simpler layout for daily use',
  'Fewer clicks from message to reply',
  'Fast loading on low-end phones and slow networks',
  'Better accessibility',
  'Clearer wording in place of jargon',
];

function Reveal({
  children,
  className = '',
  immediate = false,
}: {
  children: ReactNode;
  className?: string;
  immediate?: boolean;
}) {
  return (
    <div data-org-reveal="" className={`org-reveal ${immediate ? 'is-visible' : ''} ${className}`}>
      {children}
    </div>
  );
}

function SectionHeading({
  id,
  kicker,
  title,
  description,
}: {
  id?: string;
  kicker: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="space-y-2 max-w-[680px]">
      <p className="text-[13px] leading-[18px] font-medium text-ink-3 tabular-nums">
        {kicker}
      </p>
      <h2
        id={id}
        className="font-display text-[26px] leading-[32px] sm:text-[32px] sm:leading-[38px] font-medium tracking-[-0.02em] text-ink"
      >
        {title}
      </h2>
      {description && (
        <p className="text-[16px] leading-[25px] text-ink-2">{description}</p>
      )}
    </div>
  );
}

export default function Organizers({
  onTryTool,
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: OrganizersProps) {
  const [activeId, setActiveId] = useState<string>(SECTION_LINKS[0].id);
  const manualJumpUntilRef = useRef<number>(0);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  // Gentle one-time fade reveal on scroll; falls back immediately if unsupported or throws.
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-org-reveal]'));
    if (nodes.length === 0) return;

    const showAll = () => {
      nodes.forEach((n) => n.classList.add('is-visible'));
    };

    try {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduced || typeof IntersectionObserver === 'undefined') {
        showAll();
        return;
      }

      const viewportBottom = window.innerHeight || document.documentElement.clientHeight || 900;
      nodes.forEach((n) => {
        if (n.getBoundingClientRect().top < viewportBottom) {
          n.classList.add('is-visible');
        }
      });

      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              io.unobserve(entry.target);
            }
          }
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0.05 }
      );

      nodes.forEach((n) => {
        if (!n.classList.contains('is-visible')) {
          io.observe(n);
        }
      });
      return () => io.disconnect();
    } catch {
      showAll();
    }
  }, []);

  // Track active section in the sticky desktop index.
  useEffect(() => {
    try {
      if (typeof IntersectionObserver === 'undefined') return;
      const els = SECTION_LINKS.map((s) => document.getElementById(s.id)).filter(
        (el): el is HTMLElement => Boolean(el)
      );
      if (els.length === 0) return;

      const visible = new Map<string, number>();
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) visible.set(entry.target.id, entry.intersectionRatio);
            else visible.delete(entry.target.id);
          }
          if (performance.now() < manualJumpUntilRef.current) return;
          if (visible.size === 0) return;
          let best = SECTION_LINKS[0].id;
          let bestTop = Infinity;
          for (const id of visible.keys()) {
            const el = document.getElementById(id);
            if (!el) continue;
            const dist = Math.abs(el.getBoundingClientRect().top - 120);
            if (dist < bestTop) {
              bestTop = dist;
              best = id;
            }
          }
          setActiveId(best);
        },
        { rootMargin: '-96px 0px -45% 0px', threshold: [0, 0.25, 0.6] }
      );

      els.forEach((el) => io.observe(el));
      return () => io.disconnect();
    } catch {
      // Safe no-op fallback.
    }
  }, []);

  const handleJump = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    // Ensure revealed sections don't keep a vertical transform offset when calculating jump target.
    document.querySelectorAll<HTMLElement>('[data-org-reveal]').forEach((node) => {
      node.classList.add('is-visible');
    });
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const headerOffset = 112;
    manualJumpUntilRef.current = performance.now() + 750;
    setActiveId(id);
    const targetTop = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - headerOffset));
    window.scrollTo({ top: targetTop, behavior: reduced ? 'auto' : 'smooth' });
    if (window.location.hash !== `#${id}`) {
      window.history.replaceState(window.history.state, '', `#${id}`);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col overflow-x-clip">
      <div className="flex-1 w-full max-w-[1000px] mx-auto px-4 sm:px-8 pt-[104px] sm:pt-[116px] pb-20">
        {/* 1. Hero */}
        <header className="pb-14 sm:pb-16 border-b border-line">
          <div className="inline-flex items-center gap-2 rounded-lg border border-confirmed-border bg-confirmed-bg px-3 py-1.5 text-xs font-medium text-confirmed mb-6">
            <CircleCheck size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>For hackathon judges</span>
          </div>

          <h1
            id="organizers-heading"
            tabIndex={-1}
            className="type-display text-[36px] leading-[40px] sm:text-[54px] sm:leading-[58px] font-medium text-ink focus:outline-none"
          >
            Why we built BriefReady
          </h1>
          <p className="mt-4 text-[18px] leading-[28px] sm:text-[21px] sm:leading-[32px] text-ink-2 max-w-[600px]">
            A client message is not yet a project brief.
          </p>
          <p className="mt-3 text-[14px] leading-[22px] text-ink-3">
            Team <span className="text-ink-2 font-medium">iflixeditor</span> &middot; Built solo by{' '}
            <span className="text-ink-2 font-medium">Ruturaj Raju Kulkarni</span>, from three years
            of freelancing.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onTryTool()}
              className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-opacity duration-150 hover:opacity-90 active:scale-[0.98]"
            >
              <span>Try the tool</span>
              <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-5 rounded-full border border-line-strong bg-surface text-ink text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors duration-150 hover:bg-surface-sunk active:scale-[0.98]"
            >
              <span>View code</span>
              <ExternalLink size={15} strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>
        </header>

        {/* Mobile / tablet compact horizontal scroller (contained, zero page overflow at 375px) */}
        {!isDesktop && (
          <nav
            aria-label="Page sections"
            className="lg:hidden py-4 border-b border-line flex items-center gap-2 overflow-x-auto max-w-full"
          >
            {SECTION_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => handleJump(link.id)}
                aria-current={activeId === link.id ? 'location' : undefined}
                className={`shrink-0 min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap border cursor-pointer transition-colors duration-150 ${
                  activeId === link.id
                    ? 'bg-primary-fill text-primary-text border-primary-fill'
                    : 'bg-surface text-ink-2 border-line hover:text-ink hover:border-line-strong'
                }`}
              >
                {link.label}
              </button>
            ))}
          </nav>
        )}

        {/* Main 2-column grid with sticky desktop index */}
        <div className="mt-10 lg:mt-14 lg:grid lg:grid-cols-[176px_minmax(0,1fr)] lg:gap-12 items-start">
          {isDesktop && (
            <aside className="hidden lg:block sticky top-[112px]">
              <nav aria-label="Page sections" className="space-y-1">
                <p className="px-3 pb-2 text-[13px] leading-[18px] font-medium text-ink-3">
                  On this page
                </p>
                {SECTION_LINKS.map((link) => {
                  const isActive = activeId === link.id;
                  return (
                    <button
                      key={link.id}
                      type="button"
                      onClick={() => handleJump(link.id)}
                      aria-current={isActive ? 'location' : undefined}
                      className={`w-full text-left px-3 py-1.5 rounded-lg text-[13px] leading-[18px] cursor-pointer transition-colors duration-150 ${
                        isActive
                          ? 'bg-surface-sunk text-ink font-medium'
                          : 'text-ink-3 hover:text-ink hover:bg-surface'
                      }`}
                    >
                      {link.label}
                    </button>
                  );
                })}
              </nav>
            </aside>
          )}

          <div className="min-w-0 space-y-20">
            {/* 2. Take the tour */}
            <section id="org-tour" className="scroll-mt-[120px] space-y-6">
              <Reveal immediate>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <SectionHeading
                    kicker="01 · Walkthrough"
                    title="Take the tour"
                    description="Walk through the full loop using the built-in Contradictory sample."
                  />
                  <span className="text-[13px] font-medium text-ink-3">About two minutes.</span>
                </div>
              </Reveal>

              <Reveal immediate>
                <div className="card-surface rounded-xl p-5 sm:p-6 space-y-5">
                  <div className="rounded-lg border border-line bg-paper p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-ink-3">
                        Sample: Contradictory
                      </span>
                      <button
                        type="button"
                        onClick={() => onTryTool(CONTRADICTORY_SAMPLE)}
                        className="min-h-[36px] px-3 rounded-lg border border-line-strong bg-surface text-xs font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 hover:bg-surface-sunk"
                      >
                        <span>Load this sample</span>
                        <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-[14px] leading-[22px] text-ink">
                      &ldquo;{CONTRADICTORY_SAMPLE}&rdquo;
                    </p>
                  </div>

                  <ol className="divide-y divide-line">
                    {[
                      {
                        step: 'Load the "Contradictory" sample',
                        note: 'Click the Contradictory sample beneath the input box (or use "Load this sample" above).',
                      },
                      {
                        step: 'Review it',
                        note: 'Click "Get results" (or press Ctrl / Cmd + Enter).',
                      },
                      {
                        step: 'See Confirmed, Unclear, Missing, and the conflict warning',
                        note: 'Even in rules-only fallback mode, built-in rules find 2 Confirmed points, 7 Unclear items ("simple", "minimal", "premium", and "before Diwali" without a year), 7 Missing topics, and a scope conflict between "just a landing page" and "create accounts, pay online and chat with support".',
                      },
                      {
                        step: 'Open the Brief tab',
                        note: 'Only Confirmed items fill the brief and deliverables checklist, with zero model call needed.',
                      },
                      {
                        step: 'Copy the questions from the Ask tab',
                        note: 'Switch between Chat and Email formats and copy the prioritised list to send back to the client.',
                      },
                      {
                        step: 'Paste a client reply',
                        note: 'Click "Add client reply" on the paper to compare a follow-up message and approve or skip each proposed change.',
                      },
                      {
                        step: 'Lock the scope and check a new request',
                        note: 'Open the Scope tab, lock Confirmed points into a versioned snapshot, then paste a new message to see if it is inside scope, new, changes existing scope, or is unclear.',
                      },
                    ].map((item, idx) => (
                      <li key={item.step} className="py-3.5 first:pt-0 last:pb-0 flex items-start gap-4">
                        <span className="shrink-0 w-7 h-7 rounded-lg bg-surface-sunk border border-line text-[13px] font-medium text-ink flex items-center justify-center tabular-nums mt-0.5">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[15px] leading-[22px] font-medium text-ink">
                            {item.step}
                          </p>
                          <p className="text-[14px] leading-[21px] text-ink-2 mt-0.5">
                            {item.note}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              </Reveal>
            </section>

            {/* 3. Why (given the most space) */}
            <section id="org-why" className="scroll-mt-[120px] space-y-8">
              <Reveal>
                <SectionHeading
                  kicker="02 · The problem"
                  title="Why"
                  description="A single vague sentence sounds harmless until the work begins."
                />
              </Reveal>

              <Reveal>
                <div className="card-surface rounded-xl p-6 sm:p-8 space-y-8">
                  <div className="rounded-xl border border-line bg-paper p-5 sm:p-6">
                    <p className="text-[13px] font-medium text-ink-3 mb-2">Typical incoming message</p>
                    <p className="font-display text-[22px] leading-[30px] sm:text-[26px] sm:leading-[34px] text-ink">
                      &ldquo;Build a modern website quickly&rdquo;
                    </p>
                    <p className="mt-3 text-[15px] leading-[24px] text-ink-2">
                      Five words, yet almost every decision that shapes effort, price, and handover
                      is hidden inside it.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      {
                        label: 'Pages',
                        desc: 'One scrolling page or twelve distinct templates?',
                      },
                      {
                        label: 'Budget',
                        desc: 'Does a quick project mean a small budget, and in which currency?',
                      },
                      {
                        label: 'Deadline',
                        desc: 'Is "quickly" Friday, next month, or before a holiday this year?',
                      },
                      {
                        label: 'Definition of done',
                        desc: 'Who approves the work, and what counts as finished?',
                      },
                    ].map((gap) => (
                      <div
                        key={gap.label}
                        className="rounded-xl border border-missing-border bg-missing-bg p-4 space-y-1"
                      >
                        <div className="flex items-center gap-2 text-missing">
                          <CircleDashed size={15} strokeWidth={1.75} aria-hidden="true" />
                          <span className="text-sm font-medium">{gap.label}</span>
                        </div>
                        <p className="text-[14px] leading-[20px] text-ink-2">{gap.desc}</p>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-4 text-[16px] leading-[26px] text-ink-2">
                    <p>
                      A freelancer who guesses fills those blanks silently and pays for it later
                      through rework, unpaid extras, and disputes after launch.
                    </p>
                    <p>
                      When the project stalls, the only record anyone has is the original message,
                      where the client never actually agreed to the assumptions made on day one.
                    </p>
                  </div>

                  <div className="rounded-xl border border-line-strong bg-surface-sunk p-5 sm:p-6">
                    <p className="text-[13px] leading-[18px] font-medium text-ink-3 mb-2">
                      Our rule
                    </p>
                    <p className="font-display text-[20px] leading-[28px] sm:text-[22px] sm:leading-[30px] font-medium text-ink">
                      Nothing is presented as fact unless the client&apos;s own words support it.
                    </p>
                  </div>
                </div>
              </Reveal>

              {/* Evidence card */}
              <Reveal>
                <div className="card-surface rounded-xl p-6 sm:p-8 space-y-6">
                  <div className="space-y-1">
                    <p className="text-[13px] leading-[18px] font-medium text-ink-3">
                      Round 1 research
                    </p>
                    <h3 className="font-display text-[20px] leading-[26px] sm:text-[22px] sm:leading-[28px] font-medium text-ink">
                      Evidence from our Round 1 research
                    </h3>
                  </div>

                  <div className="space-y-3">
                    <p className="text-[14px] leading-[21px] text-ink-2">
                      Six public Reddit discussions where freelancers and agencies describe scope
                      growing after work began:
                    </p>
                    <ul className="divide-y divide-line rounded-xl border border-line bg-surface-raised overflow-hidden">
                      {REDDIT_EVIDENCE.map((item) => (
                        <li key={item.url} className="p-3.5 sm:px-4">
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group inline-flex items-start gap-2 text-[14px] leading-[20px] text-ink hover:underline"
                          >
                            <ExternalLink
                              size={14}
                              strokeWidth={1.75}
                              aria-hidden="true"
                              className="shrink-0 mt-1 text-ink-3 group-hover:text-ink"
                            />
                            <span>
                              <span className="font-medium">{item.label}</span>{' '}
                              <span className="text-ink-2">({item.summary})</span>
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-line bg-surface-sunk p-4 sm:p-5 space-y-2">
                    <p className="text-[13px] leading-[18px] font-medium text-ink-3">
                      Context figures
                    </p>
                    <p className="text-[14px] leading-[22px] text-ink-2">
                      An Ignition survey of 273 US agency leaders, reported by{' '}
                      <a
                        href={IGNITION_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-ink underline underline-offset-2 hover:opacity-80 inline-flex items-center gap-1"
                      >
                        <span>The Drum</span>
                        <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
                      </a>
                      , found 57% losing $1,000 to $5,000 a month to unbilled scope creep, 30%
                      losing more than $5,000, and 1% billing for all out-of-scope work.
                    </p>
                  </div>

                  <p className="text-xs leading-[18px] text-ink-3">
                    These are self-reported accounts and a vendor survey of agencies, not of solo
                    freelancers. They show a pattern, not how often it happens.
                  </p>
                </div>
              </Reveal>
            </section>

            {/* 4. What it does */}
            <section id="org-what" className="scroll-mt-[120px] space-y-6">
              <Reveal>
                <SectionHeading
                  kicker="03 · Before & after"
                  title="What it does"
                  description="Turns one vague client message into marked points, a brief, and questions."
                />
              </Reveal>

              <Reveal>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 items-stretch">
                  <div className="card-surface rounded-xl p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <span className="text-[13px] leading-[18px] font-medium text-ink-3">
                        Before
                      </span>
                      <div className="rounded-lg border border-line bg-paper p-4 text-[15px] leading-[24px] text-ink">
                        Build a modern website quickly
                      </div>
                    </div>
                    <p className="text-xs leading-[18px] text-ink-3">
                      Plain text with no quotes verified, no gaps listed, and no reply ready.
                    </p>
                  </div>

                  <div className="flex items-center justify-center py-1 md:py-0 text-ink-3">
                    <ArrowRight
                      size={20}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="rotate-90 md:rotate-0"
                    />
                  </div>

                  <div className="card-surface rounded-xl p-5 space-y-4">
                    <span className="text-[13px] leading-[18px] font-medium text-ink-3">
                      After
                    </span>

                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2 rounded-lg border border-line bg-paper p-3">
                        <span className="text-sm text-ink">&ldquo;website&rdquo;</span>
                        <StatusChip status="confirmed" />
                      </div>
                      <div className="flex items-start justify-between gap-2 rounded-lg border border-line bg-paper p-3">
                        <span className="text-sm text-ink">&ldquo;modern&rdquo;, &ldquo;quickly&rdquo;</span>
                        <StatusChip status="unclear" />
                      </div>
                      <div className="flex items-start justify-between gap-2 rounded-lg border border-line bg-paper p-3">
                        <span className="text-sm text-ink">Pages, budget, deadline, done criteria</span>
                        <StatusChip status="missing" />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-line grid grid-cols-2 gap-2 text-xs text-ink-2">
                      <div className="rounded-lg bg-surface-sunk px-3 py-2 flex items-center gap-1.5">
                        <ClipboardList size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                        <span>Brief from Confirmed</span>
                      </div>
                      <div className="rounded-lg bg-surface-sunk px-3 py-2 flex items-center gap-1.5">
                        <MessageSquare size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                        <span>Prioritised questions</span>
                      </div>
                    </div>
                  </div>
                </div>
              </Reveal>
            </section>

            {/* 5. How it works */}
            <section id="org-how" className="scroll-mt-[120px] space-y-6">
              <Reveal>
                <SectionHeading
                  kicker="04 · Architecture"
                  title="How it works"
                  description="The language model proposes items, then fixed server code verifies every quote before it reaches the screen."
                />
              </Reveal>

              <Reveal>
                <div className="card-surface rounded-xl p-5 sm:p-6 space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {[
                      {
                        step: '1',
                        title: 'Input source',
                        text: 'Pasted text, browser-extracted doc text, OCR lines from scanned PDFs/images, or consented meeting transcript segments (normalized before analysis).',
                      },
                      {
                        step: '2',
                        title: 'Model reads it',
                        text: 'Gemini reads inside a random delimiter with store: false, no tools, and a strict JSON schema returning evidenceType, exactText, confidence, and reason.',
                      },
                      {
                        step: '3',
                        title: 'Code verifies evidence',
                        text: 'Server code searches for each exactText in the stated source (ignoring only case, spacing, and quote-mark style) and recomputes character offsets.',
                      },
                      {
                        step: '4',
                        title: 'Evidence labels & gate',
                        text: 'Labels every requirement Direct quote, Paraphrase, Assumption, Uncertain, Unsupported, or Unverified. Unsupported quotes lose quote styling and cannot stay Confirmed.',
                      },
                      {
                        step: '5',
                        title: 'Extra fixed rules',
                        text: 'Rules flag vague words, budgets without currency (such as 40k), dates without a year, and hedge words ("may", "might", "preferably").',
                      },
                      {
                        step: '6',
                        title: 'User edits and approves',
                        text: 'You stay in control: Quick check uncertain OCR/audio lines, jump to View in source or playback timestamps, edit text, resolve conflicts, and lock scope.',
                      },
                    ].map((node) => (
                      <div
                        key={node.step}
                        className="rounded-xl border border-line bg-surface-raised p-4 space-y-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-md bg-surface-sunk border border-line text-[13px] font-medium text-ink flex items-center justify-center tabular-nums">
                            {node.step}
                          </span>
                          <h3 className="text-sm font-medium text-ink">{node.title}</h3>
                        </div>
                        <p className="text-[13px] leading-[19px] text-ink-2">{node.text}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line">
                    <div className="rounded-lg border border-confirmed-border bg-confirmed-bg px-4 py-3 flex items-start gap-2.5">
                      <CircleCheck size={16} strokeWidth={1.75} aria-hidden="true" className="text-confirmed mt-0.5 shrink-0" />
                      <p className="text-xs leading-[18px] text-ink">
                        <span className="font-medium">Direct quote verified:</span> exactText matches the source verbatim and is eligible to stay Confirmed with exact offsets.
                      </p>
                    </div>
                    <div className="rounded-lg border border-unclear-border bg-unclear-bg px-4 py-3 flex items-start gap-2.5">
                      <CircleQuestionMark size={16} strokeWidth={1.75} aria-hidden="true" className="text-unclear mt-0.5 shrink-0" />
                      <p className="text-xs leading-[18px] text-ink">
                        <span className="font-medium">Paraphrase, Assumption, Uncertain, or Unsupported:</span> clearly labeled with a reason; unsupported quotes cannot stay Confirmed.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs leading-[19px] text-ink-2">
                    <div className="rounded-lg bg-surface-sunk p-3.5">
                      <p className="font-medium text-ink mb-1">
                        {DECISION_TOPICS.length} decision topics every time
                      </p>
                      <p>{DECISION_TOPICS.map((t) => TOPIC_LABELS[t]).join(', ')}.</p>
                    </div>
                    <div className="rounded-lg bg-surface-sunk p-3.5">
                      <p className="font-medium text-ink mb-1">Brief without a model call</p>
                      <p>Built client-side purely from Confirmed points, so nothing unconfirmed enters the brief.</p>
                    </div>
                    <div className="rounded-lg bg-surface-sunk p-3.5">
                      <p className="font-medium text-ink mb-1">Rules-only partial review</p>
                      <p>If Gemini fails, a rules-only partial review still returns wording flags, missing topics, and conflicts.</p>
                    </div>
                  </div>
                </div>
              </Reveal>
            </section>

            {/* 6. Working today */}
            <section id="org-working" className="scroll-mt-[120px] space-y-6">
              <Reveal>
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <SectionHeading
                    kicker="05 · Verified in code"
                    title="Working today"
                    description="Every feature below is confirmed in this codebase and works without an account."
                  />
                  <StatusChip status="confirmed" label="Working" size="md" />
                </div>
              </Reveal>

              <Reveal>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {WORKING_FEATURES.map(({ Icon, title, detail }) => (
                    <div
                      key={title}
                      className="card-surface rounded-xl p-4 flex items-start gap-3.5"
                    >
                      <span className="shrink-0 w-9 h-9 rounded-lg bg-surface-sunk border border-line flex items-center justify-center text-ink">
                        <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-[14px] leading-[20px] font-medium text-ink">
                            {title}
                          </h3>
                          <span className="shrink-0 inline-flex items-center gap-1 rounded-md border border-confirmed-border bg-confirmed-bg px-2 py-0.5 text-[11px] leading-[14px] font-medium text-confirmed">
                            Working
                          </span>
                        </div>
                        <p className="text-[13px] leading-[19px] text-ink-2">{detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </Reveal>
            </section>

            {/* 7. Our tech choices */}
            <section id="org-tech" className="scroll-mt-[120px] space-y-6">
              <Reveal>
                <SectionHeading
                  kicker="06 · Stack"
                  title="Our tech choices and why they suit this product"
                />
              </Reveal>

              <Reveal>
                <div className="hidden md:block card-surface rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-line bg-surface-sunk text-[13px] leading-[18px] font-medium text-ink-3">
                        <th className="py-3 px-5 font-medium">Layer</th>
                        <th className="py-3 px-5 font-medium">Choice</th>
                        <th className="py-3 px-5 font-medium">Why</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line text-[14px] leading-[20px]">
                      {TECH_CHOICES.map(({ Icon, layer, choice, reason }) => (
                        <tr key={layer} className="align-top">
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <span className="inline-flex items-center gap-2 font-medium text-ink">
                              <Icon size={15} strokeWidth={1.75} aria-hidden="true" className="text-ink-3" />
                              {layer}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-[13px] font-medium text-ink">
                            {choice}
                          </td>
                          <td className="py-3.5 px-5 text-ink-2">{reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden space-y-3">
                  {TECH_CHOICES.map(({ Icon, layer, choice, reason }) => (
                    <div key={layer} className="card-surface rounded-xl p-4 space-y-1.5">
                      <div className="flex items-center gap-2 text-ink font-medium text-sm">
                        <Icon size={15} strokeWidth={1.75} aria-hidden="true" className="text-ink-3" />
                        <span>{layer}</span>
                      </div>
                      <p className="text-[13px] font-medium text-ink break-words">{choice}</p>
                      <p className="text-[13px] leading-[19px] text-ink-2">{reason}</p>
                    </div>
                  ))}
                </div>
              </Reveal>
            </section>

            {/* 8. What we changed along the way */}
            <section id="org-changed" className="scroll-mt-[120px] space-y-6">
              <Reveal>
                <SectionHeading
                  kicker="07 · Trade-offs"
                  title="What we changed along the way"
                  description="Real differences between our Round 1 technical plan and the working code."
                />
              </Reveal>

              <Reveal>
                <div className="card-surface rounded-xl overflow-hidden divide-y divide-line">
                  {CHANGES_ALONG_THE_WAY.map((row) => (
                    <div key={row.topic} className="p-5 sm:p-6 space-y-3">
                      <h3 className="text-[15px] font-medium text-ink">{row.topic}</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px] leading-[20px]">
                        <div className="rounded-lg bg-surface-sunk p-3">
                          <p className="text-[13px] leading-[18px] font-medium text-ink-3 mb-1">
                            Before
                          </p>
                          <p className="text-ink-2">{row.before}</p>
                        </div>
                        <div className="rounded-lg border border-confirmed-border bg-confirmed-bg p-3">
                          <p className="text-[13px] leading-[18px] font-medium text-confirmed mb-1">
                            Now
                          </p>
                          <p className="text-ink">{row.now}</p>
                        </div>
                        <div className="rounded-lg border border-line bg-surface-raised p-3">
                          <p className="text-[13px] leading-[18px] font-medium text-ink-3 mb-1">
                            Why
                          </p>
                          <p className="text-ink-2">{row.why}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Reveal>
            </section>

            {/* 9. Trust, privacy and failure handling */}
            <section id="org-trust" className="scroll-mt-[120px] space-y-6">
              <Reveal>
                <SectionHeading
                  kicker="08 · Security"
                  title="Trust, privacy and failure handling"
                  description="Controls verified directly in the server and client code."
                />
              </Reveal>

              <Reveal>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      Icon: ShieldCheck,
                      title: 'Server-side API key',
                      detail:
                        'GEMINI_API_KEY is read only from server environment variables. Production source maps are off, and no keys ship to the browser.',
                    },
                    {
                      Icon: Lock,
                      title: 'Same-origin check',
                      detail:
                        'Origin headers must match the request host, APP_URL, ALLOWED_ORIGINS, or Vercel host env vars. Foreign origins get 403; no wildcard CORS.',
                    },
                    {
                      Icon: Gauge,
                      title: 'Rate limiting',
                      detail:
                        '12 requests/min, 60/hr, max 2 concurrent per IP, and a UTC daily cap (default 1,500). Limits are in-memory per server instance.',
                    },
                    {
                      Icon: SlidersHorizontal,
                      title: 'Size limits & consent gate',
                      detail: `64 KB JSON on /api/review and /api/scope-check; 128 KB on /api/followup; 4.2 MB on /api/ocr (${MAX_OCR_MB} MB file) and /api/transcribe (${MAX_MEETING_MB} MB / ${MAX_MEETING_MIN} min audio, server-enforced consentConfirmed: true) to fit Vercel's 4.5 MB limit after base64.`,
                    },
                    {
                      Icon: TriangleAlert,
                      title: 'Client text as untrusted data',
                      detail:
                        'Wrapped inside a random per-call UNTRUSTED_<hex> delimiter with store: false, no tools, no URL access, and strict Zod output validation.',
                    },
                    {
                      Icon: Info,
                      title: 'Safe errors and logs',
                      detail:
                        'Generic JSON errors include a requestId and never stack traces. Logs omit request text, file content, keys, and raw IPs. Cache-Control: no-store on /api/*.',
                    },
                  ].map(({ Icon, title, detail }) => (
                    <div key={title} className="card-surface rounded-xl p-5 space-y-2">
                      <div className="flex items-center gap-2 text-ink">
                        <Icon size={17} strokeWidth={1.75} aria-hidden="true" className="text-ink-3" />
                        <h3 className="text-[14px] font-medium">{title}</h3>
                      </div>
                      <p className="text-[13px] leading-[20px] text-ink-2">{detail}</p>
                    </div>
                  ))}
                </div>
              </Reveal>

              <Reveal>
                <div className="card-surface rounded-xl p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px] leading-[20px]">
                  <div className="rounded-lg border border-line bg-surface-raised p-4 space-y-1.5">
                    <p className="text-[13px] leading-[18px] font-medium text-ink-3">
                      Sent to Gemini (via our server)
                    </p>
                    <p className="text-ink-2">
                      Submitted text for review, follow-up comparison, or scope check (plus compact
                      existing item or locked-scope context), scanned PDFs/images sent to{' '}
                      <code className="text-[13px] font-medium">/api/ocr</code>, and consented meeting
                      audio sent to <code className="text-[13px] font-medium">/api/transcribe</code>{' '}
                      (inline, capped at {MAX_MEETING_MB} MB to fit Vercel&apos;s 4.5 MB limit).
                    </p>
                  </div>
                  <div className="rounded-lg border border-confirmed-border bg-confirmed-bg p-4 space-y-1.5">
                    <p className="text-[13px] leading-[18px] font-medium text-confirmed">
                      Stays in your browser
                    </p>
                    <p className="text-ink">
                      Text-selectable PDF, DOCX, TXT, and MD files and filenames, screen video
                      (never recorded during online meetings), optional local accounts, theme, brief
                      edits, checklist ticks, and saved projects/drafts/recordings in IndexedDB (
                      <code className="text-[13px] font-medium">briefready_projects_db</code> and{' '}
                      <code className="text-[13px] font-medium">briefready_review_drafts_db</code>,
                      plus {MAX_DRAFT_KB} KB intake draft fallback).
                    </p>
                  </div>
                </div>
              </Reveal>
            </section>

            {/* 9. Speed: Built to Stay Fast */}
            <OrganizersSpeedSection />

            {/* 10. Optional local accounts */}
            <section id="org-nologin" className="scroll-mt-[120px] space-y-5">
              <Reveal>
                <SectionHeading kicker="10 · Access" title="Why accounts are optional and local only" />
              </Reveal>
              <Reveal>
                <div className="card-surface rounded-xl p-6 flex items-start gap-4">
                  <span className="shrink-0 w-10 h-10 rounded-lg bg-surface-sunk border border-line flex items-center justify-center text-ink">
                    <UserX size={18} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <p className="text-[16px] leading-[26px] text-ink-2">
                    Anyone, including judges, can open BriefReady and use every feature without
                    signing in. If you choose to create an account on /signup, it is stored only in
                    this browser (IndexedDB), your password is hashed on your device with
                    PBKDF2-SHA256, and nothing about accounts is sent to the server. There is no
                    password reset, no email verification, and no cloud account yet.
                  </p>
                </div>
              </Reveal>
            </section>

            {/* 11. Coming next */}
            <section id="org-next" className="scroll-mt-[120px] space-y-6">
              <Reveal>
                <SectionHeading
                  kicker="11 · Roadmap"
                  title="Coming next"
                  description="Limited time meant we chose to make the core reliable first."
                />
              </Reveal>

              <Reveal>
                <ol className="relative space-y-3 border-l border-line pl-6 ml-2">
                  {COMING_NEXT.map(({ Icon, title, detail }) => (
                    <li key={title} className="relative card-surface rounded-xl p-4 space-y-1">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[31px] top-5 w-2.5 h-2.5 rounded-full bg-surface-sunk border border-line-strong"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-ink">
                          <Icon size={15} strokeWidth={1.75} aria-hidden="true" className="text-ink-3" />
                          <h3 className="text-[14px] font-medium">{title}</h3>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-md border border-info-border bg-info-bg px-2 py-0.5 text-[11px] leading-[14px] font-medium text-info">
                          <Clock size={11} strokeWidth={1.75} aria-hidden="true" />
                          <span>Planned</span>
                        </span>
                      </div>
                      <p className="text-[13px] leading-[19px] text-ink-2">{detail}</p>
                    </li>
                  ))}
                </ol>
              </Reveal>
            </section>

            {/* 12. What we keep improving */}
            <section id="org-improving" className="scroll-mt-[120px] space-y-5">
              <Reveal>
                <SectionHeading kicker="12 · Ongoing" title="What we keep improving" />
              </Reveal>
              <Reveal>
                <ul className="card-surface rounded-xl divide-y divide-line">
                  {KEEP_IMPROVING.map((item) => (
                    <li
                      key={item}
                      className="px-5 py-3.5 text-[15px] leading-[22px] text-ink-2 flex items-center gap-3"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-ink-3 shrink-0" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </Reveal>
            </section>

            {/* 13. Honest limits */}
            <section id="org-limits" className="scroll-mt-[120px] space-y-5">
              <Reveal>
                <SectionHeading kicker="13 · Transparency" title="Honest limits" />
              </Reveal>
              <Reveal>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      title: 'OCR, audio & online-meeting limits',
                      detail: `Scanned PDFs/images are capped at ${MAX_OCR_MB} MB (${MAX_OCR_PAGES} pages); meeting audio is capped at ${MAX_MEETING_MB} MB and ${MAX_MEETING_MIN} min. Record online meeting requires desktop Chrome or Edge with "Share tab audio", and live two-device Google Meet testing still needs real devices.`,
                    },
                    {
                      title: 'Saved only in this browser',
                      detail:
                        'Projects, review histories, OCR previews, and audio recordings live in IndexedDB (no automatic cross-device sync). Clearing browser storage removes them unless exported as JSON.',
                    },
                    {
                      title: 'AI output can miss things',
                      detail:
                        'OCR, transcripts, and AI reviews help catch gaps faster, so always verify flagged lines, [unclear] markers, and quotes before sending to a client.',
                    },
                    {
                      title: 'Per-instance rate limits & live-device testing',
                      detail:
                        'Rate limits live in server memory per instance and reset on restart. Automated checks (85/85 unit/API tests + 12/12 desktop/mobile Playwright E2E tests verified locally and wired into GitHub Actions CI) pass, while Lighthouse scores and live two-device Google Meet checks still require real devices.',
                    },
                  ].map((limit) => (
                    <div
                      key={limit.title}
                      className="rounded-xl border border-unclear-border bg-unclear-bg p-4 space-y-1.5"
                    >
                      <div className="flex items-start gap-2 text-unclear">
                        <TriangleAlert
                          size={15}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="mt-0.5 shrink-0"
                        />
                        <h3 className="text-[14px] leading-[20px] font-medium text-ink">
                          {limit.title}
                        </h3>
                      </div>
                      <p className="text-[13px] leading-[19px] text-ink-2">{limit.detail}</p>
                    </div>
                  ))}
                </div>
              </Reveal>
            </section>

            {/* 14. How this was built */}
            <section id="org-built" className="scroll-mt-[120px] space-y-5">
              <Reveal>
                <SectionHeading kicker="14 · Disclosure" title="How this was built" />
              </Reveal>
              <Reveal>
                <div className="card-surface rounded-xl p-6 space-y-3 text-[15px] leading-[25px] text-ink-2">
                  <p>
                    BriefReady was built solo by <strong className="font-medium text-ink">Ruturaj Raju Kulkarni</strong>{' '}
                    (Team <strong className="font-medium text-ink">iflixeditor</strong>) using AI
                    coding assistance, including Google AI Studio&apos;s build mode, starting from a
                    standard React + Vite + TypeScript web starter. The problem research, product
                    rules, 12-topic checklist, verification specification, testing priorities, and
                    deployment decisions are the author&apos;s; most implementation code was drafted
                    with AI tools and then checked and corrected by the author.
                  </p>
                  <p className="text-[14px] leading-[22px] text-ink-3">
                    No external training or evaluation dataset is used (only the built-in synthetic
                    sample requests, a fictional scanned brief, a fictional sample meeting with a
                    changed-budget conflict of $3,500 vs $3,200, and the public Round 1 reference
                    links above). At runtime, the review, follow-up, scope-check, OCR, and
                    transcribe routes call Google&apos;s Gemini API.
                  </p>
                </div>
              </Reveal>
            </section>

            {/* 15. Closing */}
            <section className="pt-8 border-t border-line">
              <Reveal>
                <div className="card-surface rounded-xl p-8 sm:p-10 text-center space-y-5">
                  <h2 className="font-display text-[26px] leading-[32px] sm:text-[32px] sm:leading-[38px] font-medium text-ink">
                    Thank you for reviewing BriefReady.
                  </h2>
                  <div>
                    <button
                      type="button"
                      onClick={() => onTryTool()}
                      className="min-h-[44px] px-7 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-opacity duration-150 hover:opacity-90 active:scale-[0.98]"
                    >
                      <span>Try it now</span>
                      <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </Reveal>
            </section>
          </div>
        </div>
      </div>

      <Footer
        onNavigate={onNavigate}
        onOpenHowItDecides={onOpenHowItDecides}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />
    </div>
  );
}
