import {
  ArrowRight,
  CircleCheck,
  CircleDashed,
  CircleQuestionMark,
  ClipboardList,
  GitCompareArrows,
  Highlighter,
  Lock,
  MessageSquare,
  MessageSquareReply,
  Mic,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { isPlainLeftClick, SITE_CONFIG } from '../lib/siteConfig.ts';
import { InfoCallout, InfoPageLayout, InfoSection } from '../components/InfoPageLayout.tsx';

interface AboutProps {
  onNavigate: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: { sourceEl?: HTMLElement | null; sectionId?: string }
  ) => void;
  onOpenHowItDecides?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

const CAPABILITIES: Array<{ Icon: LucideIcon; title: string; description: string }> = [
  {
    Icon: CircleCheck,
    title: 'Evidence Verification',
    description:
      'Every requirement carries a verified label (Direct quote, Paraphrase, Assumption, Uncertain, Unsupported, or Unverified). Code checks exact quotes character by character against the source; unsupported quotes cannot stay Confirmed.',
  },
  {
    Icon: Upload,
    title: 'Scanned PDF & image OCR',
    description:
      'Upload text-selectable PDF, DOCX, TXT, or MD files locally—or scanned PDF, JPG, and PNG files (up to 3 MB) via server OCR with Quick check, View in source highlighting, and edit & re-analyse.',
  },
  {
    Icon: Mic,
    title: 'Meeting-to-Review',
    description:
      'Record in-person, capture an online meeting on desktop Chrome/Edge (tab audio + mic, audio only, dual level meters, 32 kbps), or upload MP3, WAV, M4A, WEBM, or MP4 (up to 3 MB / 10 min) with mandatory participant consent, speaker renaming, and timestamped playback.',
  },
  {
    Icon: Highlighter,
    title: 'Original client quotes',
    description:
      'Points stay anchored to exact phrases in the original message, scanned page, or meeting timestamp so you can jump straight back to the source wording.',
  },
  {
    Icon: CircleQuestionMark,
    title: 'Vague wording warnings',
    description:
      'Subjective phrases such as "modern" or "ASAP", budgets missing a currency, and dates missing a year are flagged for clarification instead of guessed.',
  },
  {
    Icon: CircleDashed,
    title: 'Missing-decision detection',
    description:
      'Every request is checked against 12 practical project topics—from pages and budget to hosting, approvals, and definition of done—so unmade decisions surface early.',
  },
  {
    Icon: GitCompareArrows,
    title: 'Conflict detection',
    description:
      'When two parts of a message contradict each other, both quotes are shown side by side with a clarification question. BriefReady never picks a side.',
  },
  {
    Icon: ClipboardList,
    title: 'Editable project briefs',
    description:
      'Generates a project brief and deliverables checklist strictly from Confirmed points. Everything unresolved reads "To be confirmed". You can edit any line and export as Markdown or plain text.',
  },
  {
    Icon: MessageSquare,
    title: 'Client clarification questions',
    description:
      'Produces prioritized questions grouped by impact on price, deadline, and scope—ready to copy for chat, email, or WhatsApp.',
  },
  {
    Icon: MessageSquareReply,
    title: 'Follow-up reply analysis',
    description:
      'Paste up to 6 client replies to see suggested updates alongside old and new quotes. Nothing changes in your brief until you approve it.',
  },
  {
    Icon: Lock,
    title: 'Scope-change checking',
    description:
      'Lock Confirmed items as versioned scope snapshots, then check new client asks to see whether they fit inside scope, add new work, or change what was agreed.',
  },
];

export default function About({
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: AboutProps) {
  return (
    <InfoPageLayout
      headingId="about-heading"
      kicker="About"
      title="Clear briefs before the work begins"
      subtitle="BriefReady helps freelancers and small studios turn messy client messages into structured, evidence-backed requirements—without guessing what the client meant."
      onNavigate={onNavigate}
      onOpenHowItDecides={onOpenHowItDecides}
      theme={theme}
      onToggleTheme={onToggleTheme}
    >
      <InfoSection id="the-problem" title="The problem">
        <p>
          Most projects do not start with a neat specification. They start with a short email, a chat
          thread, or a marketplace post filled with vague adjectives, unstated assumptions, missing
          decisions, and occasionally conflicting asks.
        </p>
        <p>
          When freelancers fill in those blanks silently just to reply quickly, the mismatch only
          surfaces after delivery starts—as rework, unpaid additions, missed deadlines, or tense
          conversations about what was actually agreed.
        </p>
      </InfoSection>

      <InfoSection id="the-solution" title="The solution">
        <p>
          Paste one client message, upload a document or scanned photo (PDF, DOCX, TXT, MD, JPG,
          PNG), or bring in a consented meeting recording. BriefReady extracts the source cleanly,
          runs a compact Quick check only when lines look uncertain, and sorts every detail into
          what is clearly stated, what needs clarification, and what was never decided.
        </p>
        <p>
          From there, you get a clean project brief built only from confirmed points, a deliverables
          checklist, prioritized questions to send back, follow-up comparison when the client
          replies, and a locked scope snapshot to check future requests against.
        </p>
      </InfoSection>

      <InfoSection id="philosophy" title="Our philosophy">
        <InfoCallout>
          <p className="font-display text-[20px] leading-[28px] sm:text-[22px] sm:leading-[30px] font-medium text-ink">
            &ldquo;BriefReady should never pretend the client said something they didn&apos;t say.&rdquo;
          </p>
        </InfoCallout>
        <p>
          AI models are good at reading informal human writing, but they can also smooth over gaps
          or invent assumptions that sound plausible. BriefReady pairs structured language-model
          extraction with plain server code that checks every quote verbatim against the source text.
          If a statement cannot be backed by the client&apos;s own words, it is downgraded to Unclear
          rather than presented as settled fact.
        </p>
      </InfoSection>

      <InfoSection id="what-it-does" title="What BriefReady includes today">
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4 list-none p-0 m-0">
          {CAPABILITIES.map(({ Icon, title, description }) => (
            <li
              key={title}
              className="rounded-xl border border-line bg-surface p-4 space-y-1.5"
            >
              <div className="flex items-center gap-2 text-ink">
                <Icon size={16} strokeWidth={1.75} aria-hidden="true" className="text-ink-3 shrink-0" />
                <h3 className="text-[14px] leading-[20px] font-medium">{title}</h3>
              </div>
              <p className="text-[13px] leading-[20px] text-ink-2">{description}</p>
            </li>
          ))}
        </ul>
      </InfoSection>

      <InfoSection id="team" title="Built by Team Iflixeditor">
        <p>
          BriefReady is built and maintained by <strong className="font-medium text-ink">{SITE_CONFIG.teamName}</strong>.
          It is designed to be lightweight and direct: accounts are optional and stored only in this
          browser (passwords are hashed on your device and never sent to the server), text-selectable
          documents are parsed locally in your browser, scanned PDFs/images and consented meeting
          audio are processed only when you submit them, and your projects, drafts, OCR previews,
          and recordings stay in your own browser IndexedDB without automatic cloud sync.
        </p>
        <p>
          If you are reviewing BriefReady for a hackathon, technical notes and Round 1 research
          references are available on the{' '}
          <a
            href="/organizers"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onNavigate('organizers', { sourceEl: e.currentTarget });
            }}
            className="text-ink underline underline-offset-4 hover:opacity-80"
          >
            For organizers
          </a>{' '}
          page.
        </p>
      </InfoSection>

      <div className="pt-8 border-t border-line flex flex-wrap items-center gap-3">
        <a
          href="/"
          onClick={(e) => {
            if (!isPlainLeftClick(e)) return;
            e.preventDefault();
            onNavigate('tool', { sourceEl: e.currentTarget, sectionId: 'hero-intake' });
          }}
          className="min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap transition-opacity duration-150 hover:opacity-90"
        >
          <span>Open BriefReady</span>
          <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </a>
        <a
          href="/contact"
          onClick={(e) => {
            if (!isPlainLeftClick(e)) return;
            e.preventDefault();
            onNavigate('contact', { sourceEl: e.currentTarget });
          }}
          className="min-h-[44px] px-5 rounded-full border border-line-strong bg-surface text-ink text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors duration-150 hover:bg-surface-sunk"
        >
          <span>Contact &amp; support</span>
        </a>
      </div>
    </InfoPageLayout>
  );
}
