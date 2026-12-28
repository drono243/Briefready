import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import {
  buildSupportMailto,
  getConfiguredSupportEmail,
  isPlainLeftClick,
  SITE_CONFIG,
} from '../lib/siteConfig.ts';
import { InfoCallout, InfoPageLayout, InfoSection, type TocItem } from '../components/InfoPageLayout.tsx';

interface TermsProps {
  onNavigate: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: { sourceEl?: HTMLElement | null; sectionId?: string }
  ) => void;
  onOpenHowItDecides?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

const TOC: TocItem[] = [
  { id: 'acceptance', label: '1. Acceptance' },
  { id: 'what-it-does', label: '2. What BriefReady does' },
  { id: 'user-responsibilities', label: '3. User responsibilities' },
  { id: 'acceptable-use', label: '4. Acceptable use' },
  { id: 'ai-limitations', label: '5. AI limitations' },
  { id: 'verification', label: '6. Verification' },
  { id: 'intellectual-property', label: '7. Content & IP' },
  { id: 'third-parties', label: '8. Third-party services' },
  { id: 'availability', label: '9. Interruptions' },
  { id: 'liability', label: '10. Liability' },
  { id: 'changes', label: '11. Changes' },
  { id: 'contact', label: '12. Contact' },
];

export default function Terms({
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: TermsProps) {
  const supportEmail = getConfiguredSupportEmail();
  const termsMailto = buildSupportMailto('BriefReady Terms Question');

  return (
    <InfoPageLayout
      headingId="terms-heading"
      kicker="Legal"
      title="Terms of Service"
      subtitle="The rules and practical expectations for using BriefReady."
      metaLine={`Last updated: ${SITE_CONFIG.policyUpdatedDate} · Maintained by ${SITE_CONFIG.teamName}`}
      toc={TOC}
      onNavigate={onNavigate}
      onOpenHowItDecides={onOpenHowItDecides}
      theme={theme}
      onToggleTheme={onToggleTheme}
    >
      <InfoCallout title="Legal-review notice">
        <p>
          These terms are written clearly to match how {SITE_CONFIG.productName} currently works.
          They are not certified legal advice and have not been reviewed by a qualified attorney.
          Before relying on these terms commercially, please have legal counsel review and adapt
          them for your jurisdiction.
        </p>
      </InfoCallout>

      <InfoSection id="acceptance" title="1. Acceptance of terms">
        <p>
          By accessing or using {SITE_CONFIG.productName}, you agree to these Terms of Service and
          our{' '}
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
          </a>
          . If you do not agree with them, please do not use the service.
        </p>
      </InfoSection>

      <InfoSection id="what-it-does" title="2. What BriefReady does">
        <p>
          BriefReady is a project-request review tool that helps freelancers, agencies, and small
          teams organize client messages, scanned documents, images, and consented meeting recordings
          into evidence-backed requirements (Direct quote, Paraphrase, Assumption, Uncertain,
          Unsupported, or Unverified), identify vague wording and missing decisions, flag
          conflicting statements, draft clarification questions, compare follow-up replies, and
          check new asks against a locked scope list.
        </p>
        <p>
          BriefReady does <strong className="font-medium text-ink">not</strong> provide legal,
          financial, accounting, or contracting advice. Generated briefs, checklists, and scope
          snapshots are working drafts—not legally binding contracts.
        </p>
      </InfoSection>

      <InfoSection id="user-responsibilities" title="3. User responsibilities">
        <p>When using BriefReady, you are responsible for:</p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Making sure you have the right to paste, upload, scan, and process the client messages, images, or documents you submit.</li>
          <li>Obtaining consent from <strong className="font-medium text-ink">all participants</strong> before recording an in-person or online meeting or uploading meeting audio for transcription, and complying with applicable recording-consent laws in your jurisdiction.</li>
          <li>Avoiding submission of sensitive regulated data (such as passwords, payment details, health records, or confidential secrets) that should not be processed by an external AI API.</li>
          <li>Keeping your own backups of important project briefs, recordings, and client communications rather than relying on browser local storage.</li>
          <li>Understanding that optional accounts are stored only in this browser (no cloud sync, email verification, or password reset) and that anyone with access to your browser profile can access local data.</li>
          <li>Reviewing every message, OCR line, transcript segment, question, and brief before sending it to a client or relying on it to quote price or timelines.</li>
        </ul>
      </InfoSection>

      <InfoSection id="acceptable-use" title="4. Acceptable and prohibited usage">
        <p>You agree to use BriefReady only for lawful project scoping and communication tasks. You must not:</p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Attempt to bypass rate limits, daily usage caps, origin checks, or security controls.</li>
          <li>Send automated bulk traffic, scrape the service, or try to disrupt availability for other users.</li>
          <li>Submit malicious payloads, attempt prompt-injection attacks aimed at extracting server instructions or credentials, or probe unauthorized endpoints.</li>
          <li>Use the service to process unlawful, harassing, or infringing content.</li>
        </ul>
      </InfoSection>

      <InfoSection id="ai-limitations" title="5. AI-generated content limitations">
        <p>
          BriefReady uses Google&apos;s Gemini API (alongside deterministic text-matching rules) to
          interpret project messages. Automated language models are probabilistic and can make
          mistakes.
        </p>
        <p>
          BriefReady helps users organize and clarify project requirements. It does{' '}
          <strong className="font-medium text-ink">not</strong> guarantee that every AI-generated
          interpretation is accurate, complete, unbiased, or free of omissions, or that every client
          requirement, ambiguity, or conflict has been identified.
        </p>
      </InfoSection>

      <InfoSection id="verification" title="6. Accuracy and verification responsibilities">
        <p>
          You must independently verify all labels, extracted quotes, OCR text, meeting transcript
          segments, speaker labels, conflict flags, questions, checklists, and generated briefs
          before treating them as agreed project specifications or sharing them with clients.
        </p>
        <p>
          Optical character recognition (OCR) and speech-to-text transcription can misread handwriting,
          low-resolution scans, overlapping voices, or background noise, and may mark passages as{' '}
          <code className="text-[13px] font-medium text-ink">[unclear]</code>. Always compare flagged
          lines against the original document or audio playback before relying on them.
        </p>
        <p>
          If you edit a line, mark a requirement as Confirmed, resolve a conflict, or lock a scope
          snapshot, you remain solely responsible for confirming agreement directly with your client.
        </p>
      </InfoSection>

      <InfoSection id="intellectual-property" title="7. Intellectual property and user-submitted content">
        <p>
          You retain all rights to the client messages, documents, edits, and project briefs you
          bring into or create with BriefReady. {SITE_CONFIG.teamName} does not claim ownership of
          your submitted content or generated briefs.
        </p>
        <p>
          You grant {SITE_CONFIG.productName} only the limited right needed to process the text you
          submit (including forwarding it to Google&apos;s Gemini API) to return the review results
          you requested.
        </p>
        <p>
          The BriefReady name, interface design, custom rules, and application software remain the
          property of {SITE_CONFIG.teamName} and its contributors, subject to any applicable
          open-source license noted in the project repository.
        </p>
      </InfoSection>

      <InfoSection id="third-parties" title="8. Third-party services and availability">
        <p>
          BriefReady depends on external providers including Google&apos;s Gemini API, Google Fonts,
          and Vercel hosting. Those services operate under their own terms and availability
          commitments. Optional links to WhatsApp or your email app open third-party software outside
          our control.
        </p>
        <p>
          If the Gemini API is unavailable, rejects a request, or times out, BriefReady may fall back
          to a partial rules-only review or return a temporary error message.
        </p>
      </InfoSection>

      <InfoSection id="availability" title="9. Service interruptions and limitations">
        <p>
          BriefReady is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without warranties
          of any kind, whether express or implied. We may enforce rate limits, daily caps, character
          limits, or file limits, and we may modify, suspend, or discontinue features at any time
          without prior notice.
        </p>
        <p>
          We do not currently charge fees or offer paid service-level guarantees (SLAs). Pricing or
          feature availability may change in the future with updated terms.
        </p>
      </InfoSection>

      <InfoSection id="liability" title="10. Limitation of liability">
        <p>
          To the fullest extent permitted by applicable law, {SITE_CONFIG.teamName} and BriefReady&apos;s
          contributors will not be liable for any indirect, incidental, special, consequential, or
          punitive damages, or for any loss of profits, revenue, data, goodwill, or project disputes
          arising from your use of—or inability to use—the service, including reliance on any
          AI-generated review, brief, conflict check, or scope check.
        </p>
        <p>
          Nothing in these terms limits any liability that cannot legally be excluded or limited
          under applicable law.
        </p>
      </InfoSection>

      <InfoSection id="changes" title="11. Changes to these terms">
        <p>
          We may update these Terms of Service as BriefReady evolves. When changes are made, we will
          update the &ldquo;Last updated&rdquo; date at the top of this page. Continuing to use
          BriefReady after an update means you accept the revised terms.
        </p>
      </InfoSection>

      <InfoSection id="contact" title="12. Contact information">
        <p>
          Questions about these Terms of Service can be directed to {SITE_CONFIG.teamName}{' '}
          {supportEmail && termsMailto ? (
            <>
              at{' '}
              <a
                href={termsMailto}
                className="text-ink underline underline-offset-4 hover:opacity-80 font-medium text-[14px]"
              >
                {supportEmail}
              </a>
              .
            </>
          ) : (
            <>
              via our{' '}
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
      </InfoSection>
    </InfoPageLayout>
  );
}
