import { ExternalLink } from 'lucide-react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { MAX_DRAFT_BYTES, MAX_FILE_BYTES, MAX_PDF_PAGES } from '../lib/limits.ts';
import { MAX_REPLIES, MAX_REPLY_CHARS, MAX_REQUEST_CHARS, MAX_SCOPE_CHECK_CHARS } from '../types/review.ts';
import {
  buildSupportMailto,
  getConfiguredSupportEmail,
  isPlainLeftClick,
  SITE_CONFIG,
} from '../lib/siteConfig.ts';
import { InfoCallout, InfoPageLayout, InfoSection, type TocItem } from '../components/InfoPageLayout.tsx';

interface PrivacyProps {
  onNavigate: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: { sourceEl?: HTMLElement | null; sectionId?: string }
  ) => void;
  onOpenHowItDecides?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

const TOC: TocItem[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'information-submitted', label: 'What you submit' },
  { id: 'uploaded-files', label: 'Uploaded files' },
  { id: 'ai-processing', label: 'Gemini API processing' },
  { id: 'local-storage', label: 'Browser storage' },
  { id: 'backend-storage', label: 'Backend storage & logs' },
  { id: 'cookies-analytics', label: 'Cookies & analytics' },
  { id: 'retention-deletion', label: 'Retention & deletion' },
  { id: 'third-parties', label: 'Third-party services' },
  { id: 'security', label: 'Security & limits' },
  { id: 'contact', label: 'Contact' },
];

const MAX_FILE_MB = Math.round(MAX_FILE_BYTES / (1024 * 1024));
const MAX_DRAFT_KB = Math.round(MAX_DRAFT_BYTES / 1024);

export default function Privacy({
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: PrivacyProps) {
  const supportEmail = getConfiguredSupportEmail();
  const privacyMailto = buildSupportMailto('BriefReady Privacy Question');

  return (
    <InfoPageLayout
      headingId="privacy-heading"
      kicker="Legal"
      title="Privacy Policy"
      subtitle="A plain-language explanation of what happens to your text, files, and browser data when you use BriefReady."
      metaLine={`Last updated: ${SITE_CONFIG.policyUpdatedDate} · Maintained by ${SITE_CONFIG.teamName}`}
      toc={TOC}
      onNavigate={onNavigate}
      onOpenHowItDecides={onOpenHowItDecides}
      theme={theme}
      onToggleTheme={onToggleTheme}
    >
      <InfoCallout title="Key summary">
        <ul className="list-disc pl-5 space-y-1">
          <li>No account is required, and BriefReady has no server-side user database. Optional accounts live strictly in this browser, passwords are hashed on your device, and nothing about accounts is sent to our server.</li>
          <li>PDF, DOCX, TXT, and MD files are read locally in your browser; the file itself is never uploaded to our server.</li>
          <li>When you run a review, follow-up comparison, or scope check, the submitted text is sent through our server to Google&apos;s Gemini API.</li>
          <li>Your projects and review history are stored locally in your browser (IndexedDB), do not sync across devices, and can be exported as JSON backups.</li>
        </ul>
      </InfoCallout>

      <InfoSection id="overview" title="1. Overview">
        <p>
          This Privacy Policy describes how {SITE_CONFIG.productName} (built by {SITE_CONFIG.teamName})
          handles information when you visit the website or use the review tool. It reflects the
          actual behavior of the current codebase.
        </p>
        <p>
          Because BriefReady sends client text to an external AI provider to generate structured
          reviews, you should avoid submitting sensitive personal data, passwords, financial account
          numbers, or highly confidential legal documents unless you are comfortable with that text
          being processed as described below.
        </p>
      </InfoSection>

      <InfoSection id="information-submitted" title="2. What information you submit">
        <p>BriefReady works fully without an account. If you choose to create an optional local account, your email and a PBKDF2-SHA256 password hash stay strictly in your browser (never sent to our server). When you run a feature, only the text below is sent:</p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong className="font-medium text-ink">Project request reviews:</strong> Pasted text or
            text extracted from a file, up to {MAX_REQUEST_CHARS.toLocaleString('en-US')} characters.
          </li>
          <li>
            <strong className="font-medium text-ink">Follow-up reply comparisons:</strong> Up to{' '}
            {MAX_REPLIES} client replies (up to {MAX_REPLY_CHARS.toLocaleString('en-US')} characters
            each), sent together with the original request, prior replies, and a compact list of
            existing review items.
          </li>
          <li>
            <strong className="font-medium text-ink">Scope-change checks:</strong> A new client
            message (up to {MAX_SCOPE_CHECK_CHARS.toLocaleString('en-US')} characters) together with
            your locked scope items.
          </li>
        </ul>
      </InfoSection>

      <InfoSection id="uploaded-files" title="3. How uploaded files are handled">
        <p>
          When you select or drop a <strong className="font-medium text-ink">PDF, DOCX, TXT, or MD</strong>{' '}
          file (up to {MAX_FILE_MB} MB, maximum {MAX_PDF_PAGES} pages for PDFs), BriefReady reads and
          extracts the text <strong className="font-medium text-ink">entirely inside your browser</strong>:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>PDF files are parsed locally in a dedicated browser worker using <code className="font-mono text-[13px] text-ink">pdfjs-dist</code> with JavaScript evaluation and interactive XFA forms disabled.</li>
          <li>DOCX files are parsed locally using <code className="font-mono text-[13px] text-ink">mammoth</code> after checking archive structure and uncompressed size limits.</li>
          <li>TXT and MD files are decoded locally as UTF-8 plain text.</li>
        </ul>
        <p>
          The original file and its filename are never uploaded to BriefReady&apos;s server and are
          not stored in browser local storage. Only the extracted plain text that you choose to place
          in the input box and submit is sent to the server for review.
        </p>
      </InfoSection>

      <InfoSection id="ai-processing" title="4. How text is sent to Google&apos;s Gemini API">
        <p>
          When you click <strong className="font-medium text-ink">Review request</strong>, compare a
          follow-up reply, or run a scope check, your browser sends the relevant text over HTTPS to
          our Express API (<code className="font-mono text-[13px] text-ink">/api/review</code>,{' '}
          <code className="font-mono text-[13px] text-ink">/api/followup</code>, or{' '}
          <code className="font-mono text-[13px] text-ink">/api/scope-check</code>).
        </p>
        <p>
          Our server then forwards that text to <strong className="font-medium text-ink">Google&apos;s Gemini API</strong>{' '}
          (using the <code className="font-mono text-[13px] text-ink">@google/genai</code> Interactions
          API) to produce structured JSON output. Specifically:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Requests wrap your submitted text in a random per-call delimiter tag to separate data from instructions.</li>
          <li>Calls are sent with no external tools, no URL fetching, and <code className="font-mono text-[13px] text-ink">store: false</code>.</li>
          <li>The current default model is <code className="font-mono text-[13px] text-ink">gemini-3.5-flash-lite</code>, with fallback order <code className="font-mono text-[13px] text-ink">gemini-3.1-flash-lite</code> and <code className="font-mono text-[13px] text-ink">gemini-helium</code> (unless an operator overrides <code className="font-mono text-[13px] text-ink">GEMINI_MODEL</code>).</li>
          <li>If the Gemini API is unavailable, times out, or lacks a key, BriefReady runs built-in text rules on our server and returns a partial rules-only review instead.</li>
        </ul>
        <p>
          Important: setting <code className="font-mono text-[13px] text-ink">store: false</code> asks
          the Gemini API not to save the interaction for stateful retrieval, but we cannot guarantee
          zero retention or zero internal processing by Google. How Google handles API data depends
          on the API billing tier and Google&apos;s own terms and privacy policies linked below.
        </p>
      </InfoSection>

      <InfoSection id="local-storage" title="5. Browser storage (IndexedDB & localStorage)">
        <p>
          To keep multiple client projects separate without requiring an account or cloud database,
          BriefReady stores your project records and versioned review histories locally in your
          browser&apos;s <strong className="font-medium text-ink">IndexedDB</strong> and uses limited{' '}
          <code className="font-mono text-[13px] text-ink">localStorage</code> entries for preferences
          and unsubmitted text:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <code className="font-mono text-[13px] text-ink">briefready_projects_db</code> (IndexedDB)
            &mdash; Stores each project&apos;s metadata (<code className="font-mono text-[13px] text-ink">projects</code>{' '}
            store) and each versioned review&apos;s request text, items, edits, checklist, questions,
            follow-up replies, conflicts, and locked scope snapshots (<code className="font-mono text-[13px] text-ink">reviews</code>{' '}
            store), plus a lightweight pointer to the currently open project and migration status.
          </li>
          <li>
            <code className="font-mono text-[13px] text-ink">briefready_draft_v1</code> (localStorage)
            &mdash; Your pasted input draft before starting a project (capped at {MAX_DRAFT_KB} KB,
            expires after 7 days, cleared when you submit).
          </li>
          <li>
            <code className="font-mono text-[13px] text-ink">briefready_workspace_draft_v1</code> (legacy
            localStorage) &mdash; If you used BriefReady before multi-project storage was added, your
            existing workspace draft is safely migrated once into IndexedDB as{' '}
            <strong className="font-medium text-ink">&ldquo;Imported Project&rdquo;</strong>. The
            original key is not silently deleted so it remains available as a local recovery fallback.
          </li>
          <li>
            <code className="font-mono text-[13px] text-ink">briefready_has_active_project_v1</code>{' '}
            &amp; <code className="font-mono text-[13px] text-ink">briefready_legacy_migrated_flag_v1</code>{' '}
            (localStorage) &mdash; Tiny boolean flags used to avoid loading storage work unnecessarily
            on first visit or repeating legacy migration.
          </li>
          <li>
            <code className="font-mono text-[13px] text-ink">briefready_auth_db</code> (IndexedDB)
            and <code className="font-mono text-[13px] text-ink">briefready_auth_session_v1</code> /{' '}
            <code className="font-mono text-[13px] text-ink">briefready_auth_lockout_v1</code>{' '}
            (localStorage) &mdash; Optional local-only account records (email, random salt, and
            PBKDF2-SHA256 hash; never plaintext passwords), a 30-day session marker, and failed-login
            lockout counters. None of this data is sent to our server.
          </li>
          <li>
            <code className="font-mono text-[13px] text-ink">briefready_theme_v1</code> (localStorage)
            &mdash; Your light or dark theme preference.
          </li>
        </ul>
        <p>
          Your projects and review history are stored locally in this browser. They are not
          automatically synchronized across devices and are not sent to our server unless you run a
          review, follow-up comparison, or scope check. You can export any project to a JSON backup
          file (and re-import it later) from <strong className="font-medium text-ink">My Projects</strong>.
        </p>
      </InfoSection>

      <InfoSection id="backend-storage" title="6. Backend storage and technical logs">
        <p>
          BriefReady does <strong className="font-medium text-ink">not</strong> run a database and
          does not save submitted client requests, replies, generated briefs, or files on our server.
        </p>
        <p>To operate the service safely and prevent abuse, our backend handles limited technical data:</p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong className="font-medium text-ink">Application logs:</strong> Each API call emits a
            single-line JSON log containing a random <code className="font-mono text-[13px] text-ink">requestId</code>,
            route path, HTTP status code, duration in milliseconds, character count (<code className="font-mono text-[13px] text-ink">inputLength</code>),
            a truncated SHA-256 hash of the client IP address (<code className="font-mono text-[13px] text-ink">ipHash</code>, first 12 hex characters),
            and an error class name when an error occurs. Request text, file contents, and raw IP
            addresses are not written to our application logs.
          </li>
          <li>
            <strong className="font-medium text-ink">Rate limiting:</strong> Our server temporarily
            tracks client IP addresses in memory (per server instance) to enforce minute, hour,
            concurrency, and daily request limits. These counters clear automatically as time windows
            expire or when the server instance restarts.
          </li>
          <li>
            <strong className="font-medium text-ink">Hosting logs:</strong> Hosting infrastructure
            (such as Vercel) may independently log standard request metadata—including IP address,
            timestamps, request paths, and user-agent headers—according to its own privacy policy.
          </li>
        </ul>
      </InfoSection>

      <InfoSection id="cookies-analytics" title="7. Cookies and analytics">
        <p>
          BriefReady does not set cookies and does not include advertising scripts, tracking pixels,
          or third-party analytics tools in its codebase.
        </p>
        <p>
          The site loads web fonts from <strong className="font-medium text-ink">Google Fonts</strong>{' '}
          (<code className="font-mono text-[13px] text-ink">fonts.googleapis.com</code> and{' '}
          <code className="font-mono text-[13px] text-ink">fonts.gstatic.com</code>). When your
          browser downloads those font files, Google receives standard connection information such as
          your IP address and browser user agent.
        </p>
      </InfoSection>

      <InfoSection id="retention-deletion" title="8. Data retention and deletion">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong className="font-medium text-ink">Your browser projects &amp; drafts:</strong>{' '}
            Open <strong className="font-medium text-ink">My Projects</strong> to archive or
            permanently delete individual projects and their review histories (deletion requires
            confirmation). Clearing browser site data also removes IndexedDB and localStorage
            records on that device; export JSON backups first if you want to keep copies.
          </li>
          <li>
            <strong className="font-medium text-ink">BriefReady server:</strong> We do not maintain a
            database of user accounts or submissions, so there is no stored server record to delete.
            Technical server logs and hosting logs are retained only according to hosting platform
            defaults.
          </li>
          <li>
            <strong className="font-medium text-ink">External providers:</strong> Data sent to
            Google&apos;s Gemini API or retained in Vercel infrastructure logs is governed by those
            providers&apos; retention policies. Because BriefReady cannot delete data inside external
            providers&apos; systems, we do not promise guaranteed deletion there.
          </li>
        </ul>
      </InfoSection>

      <InfoSection id="third-parties" title="9. Third-party services">
        <p>BriefReady relies on or links to the following third-party services:</p>
        <ul className="space-y-2.5 list-none p-0 m-0">
          <li className="rounded-xl border border-line bg-surface p-4 space-y-1">
            <p className="font-medium text-ink text-[14px]">Google Gemini API &amp; Google Fonts</p>
            <p className="text-[13px] leading-[20px] text-ink-2">
              Used to analyze submitted project text (Gemini API) and load typography (Google Fonts).
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[13px]">
              <a
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink underline underline-offset-4 hover:opacity-80 inline-flex items-center gap-1"
              >
                <span>Google Privacy Policy</span>
                <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
              </a>
              <a
                href="https://ai.google.dev/gemini-api/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink underline underline-offset-4 hover:opacity-80 inline-flex items-center gap-1"
              >
                <span>Gemini API Additional Terms</span>
                <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
              </a>
            </div>
          </li>
          <li className="rounded-xl border border-line bg-surface p-4 space-y-1">
            <p className="font-medium text-ink text-[14px]">Vercel (Hosting)</p>
            <p className="text-[13px] leading-[20px] text-ink-2">
              Hosts the deployed web application and serverless API routes and may process standard
              network access logs.
            </p>
            <div className="pt-1 text-[13px]">
              <a
                href="https://vercel.com/legal/privacy-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink underline underline-offset-4 hover:opacity-80 inline-flex items-center gap-1"
              >
                <span>Vercel Privacy Policy</span>
                <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
              </a>
            </div>
          </li>
          <li className="rounded-xl border border-line bg-surface p-4 space-y-1">
            <p className="font-medium text-ink text-[14px]">Optional sharing (WhatsApp &amp; your email client)</p>
            <p className="text-[13px] leading-[20px] text-ink-2">
              When you choose &ldquo;Open in WhatsApp&rdquo; or &ldquo;Open in email&rdquo;, your
              browser passes the drafted message text to WhatsApp (<code className="font-mono text-[12px]">wa.me</code>)
              or your default mail app (<code className="font-mono text-[12px]">mailto:</code>).
              Nothing is sent until you press send in those apps.
            </p>
          </li>
        </ul>
      </InfoSection>

      <InfoSection id="security" title="10. Security practices and limitations">
        <p>
          BriefReady applies practical security safeguards, including HTTPS in production, strict
          Content Security Policy and security headers in production mode, server-side secret storage
          for <code className="font-mono text-[13px] text-ink">GEMINI_API_KEY</code>, Zod input and
          output validation, same-origin checks, request size and rate limits, and React escaping to
          prevent script injection.
        </p>
        <p>
          However, no web application can guarantee absolute security. BriefReady does{' '}
          <strong className="font-medium text-ink">not</strong> offer end-to-end encryption for text
          sent to the review API (because our server and the Gemini API must read the text to analyze
          it). Optional local accounts protect nothing against someone with direct access to your
          browser profile or device; they have no email verification, no password reset, and no
          cloud sync. In-memory rate limits reset on server restart.
        </p>
      </InfoSection>

      <InfoSection id="contact" title="11. Contact">
        <p>
          If you have questions about this Privacy Policy or how {SITE_CONFIG.productName} processes
          data, please{' '}
          {supportEmail && privacyMailto ? (
            <>
              email us at{' '}
              <a
                href={privacyMailto}
                className="text-ink underline underline-offset-4 hover:opacity-80 font-mono text-[14px]"
              >
                {supportEmail}
              </a>
              .
            </>
          ) : (
            <>
              visit our{' '}
              <a
                href="/contact"
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onNavigate('contact', { sourceEl: e.currentTarget });
                }}
                className="text-ink underline underline-offset-4 hover:opacity-80"
              >
                Contact page
              </a>{' '}
              for available channels (no direct support email is configured in this deployment).
            </>
          )}
        </p>
        <p className="text-[13px] leading-[20px] text-ink-3">
          This policy is written in plain language to reflect the current product implementation and
          has not been formally reviewed by legal counsel. Operators planning commercial use should
          have it reviewed for compliance with applicable local privacy laws.
        </p>
      </InfoSection>
    </InfoPageLayout>
  );
}
