import assert from 'node:assert/strict';
import {
  findExactTextInSource,
  getEffectiveEvidenceLabel,
  shouldStyleEvidenceAsQuote,
  summarizeEvidenceLabels,
  verifyRequirementEvidence,
} from '../src/lib/evidenceVerify.ts';
import {
  buildBriefFields,
  buildToBeConfirmedSummary,
  formatBriefMarkdown,
  formatBriefPlainText,
} from '../src/lib/briefBuilder.ts';
import { filterNoteItems } from '../src/lib/notesFilter.ts';
import { getConfirmedItems } from '../src/lib/workspaceState.ts';
import { buildPartialReview, postProcessReview } from '../server/rules.ts';
import { StoredReviewResultSchema, validateModelReviewPayload } from '../src/lib/schemas.ts';
import type { ReviewItem, ReviewSource } from '../src/types/review.ts';

let passed = 0;

function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
}

const sampleRequestText = [
  'Client request for NovaEdge site:',
  'We need a “booking   form” for customers.',
  'The website may include a blog later, preferably in Hindi.',
  'Budget is ₹40,000 INR total.',
  'Target launch date is 10 January 2027.',
].join('\n');

const sampleReplyText = 'Update: Final launch date must be 20 January 2027 instead of earlier.';

const sampleSources: ReviewSource[] = [
  { id: 'request', kind: 'request', label: 'Original request', text: sampleRequestText, addedAt: 1000 },
  { id: 'reply-1', kind: 'reply', label: 'Client reply 1', text: sampleReplyText, addedAt: 2000 },
];

// 1. Exact quote (normalizing case, spacing, and quote-mark style only)
test('1. Exact quote matches ignoring case, spacing, and curly quotes with exact original offsets', () => {
  const needle = 'we need a "booking form" for customers';
  const match = findExactTextInSource(sampleRequestText, needle);
  assert.ok(match, 'Should match across case, extra spacing, and curly vs straight quotes');
  assert.equal(sampleRequestText.slice(match.start, match.end), match.matchedText);
  assert.equal(match.matchedText, 'We need a “booking   form” for customers');

  const verified = verifyRequirementEvidence({
    statement: 'We need a "booking form" for customers.',
    evidenceType: 'direct_quote',
    evidence: [{ sourceId: 'request', exactText: needle }],
    confidence: 'high',
    reason: 'Direct client requirement.',
    sources: sampleSources,
  });

  assert.equal(verified.evidenceLabel, 'direct_quote');
  assert.equal(verified.allowQuotationStyle, true);
  assert.equal(verified.evidence[0].found, true);
  assert.equal(verified.evidence[0].start, match.start);
  assert.equal(verified.evidence[0].end, match.end);
});

// 2. Paraphrase (and false direct_quote downgrade)
test('2. Paraphrase stays Paraphrase and mislabelled direct_quote is downgraded to Paraphrase', () => {
  const verifiedParaphrase = verifyRequirementEvidence({
    statement: 'A blog might be added after launch.',
    evidenceType: 'paraphrase',
    evidence: [{ sourceId: 'request', exactText: 'The website may include a blog later, preferably in Hindi.' }],
    confidence: 'high',
    reason: 'Preserves optional phrasing.',
    sources: sampleSources,
  });
  assert.equal(verifiedParaphrase.evidenceLabel, 'paraphrase');
  assert.equal(verifiedParaphrase.allowQuotationStyle, true);

  const downgraded = verifyRequirementEvidence({
    statement: 'Client wants an optional Hindi blog section in the future.',
    evidenceType: 'direct_quote',
    evidence: [{ sourceId: 'request', exactText: 'The website may include a blog later, preferably in Hindi.' }],
    confidence: 'high',
    reason: 'AI wrongly called this a direct quote.',
    sources: sampleSources,
  });
  assert.equal(downgraded.evidenceLabel, 'paraphrase');
  assert.equal(downgraded.evidenceType, 'direct_quote');
  assert.equal(downgraded.allowQuotationStyle, true);
});

// 3. Assumption (stays Assumption even after user Confirm)
test('3. Assumption shows Not stated by client, disables quote styling, and keeps label after Confirm', () => {
  const verified = verifyRequirementEvidence({
    statement: 'Client will supply brand logos before design kickoff.',
    evidenceType: 'assumption',
    evidence: [],
    confidence: 'medium',
    reason: '',
    sources: sampleSources,
  });
  assert.equal(verified.evidenceLabel, 'assumption');
  assert.equal(verified.allowQuotationStyle, false);
  assert.match(verified.evidenceReason, /Not stated by client/i);

  const item: ReviewItem = {
    id: 'item-assumption',
    status: 'unclear',
    category: 'Responsibilities',
    label: 'Brand logos supplied by client',
    statement: 'Client will supply brand logos before design kickoff.',
    quote: null,
    start: null,
    end: null,
    reason: 'Not stated by client.',
    topic: 'assets',
    origin: 'model',
    evidenceType: verified.evidenceType,
    evidenceLabel: verified.evidenceLabel,
    evidence: verified.evidence,
    confidence: verified.confidence,
    evidenceReason: verified.evidenceReason,
    // Simulate user confirming this item
    verifiedByUser: true,
    verificationState: 'confirmed',
  };

  assert.equal(getEffectiveEvidenceLabel(item), 'assumption');
  assert.equal(shouldStyleEvidenceAsQuote(item), false);
});

// 4. Fabricated quote
test('4. Fabricated quote is marked Unsupported with quote styling removed', () => {
  const verified = verifyRequirementEvidence({
    statement: 'Client requested a mobile iOS app.',
    evidenceType: 'direct_quote',
    evidence: [{ sourceId: 'request', exactText: 'We also need a native iOS app built in Swift.' }],
    confidence: 'high',
    reason: 'Claimed direct quote.',
    sources: sampleSources,
  });
  assert.equal(verified.evidenceLabel, 'unsupported');
  assert.equal(verified.allowQuotationStyle, false);
  assert.equal(verified.evidence[0].found, false);
  assert.equal(verified.evidence[0].start, undefined);
  assert.equal(verified.evidence[0].end, undefined);
});

// 5. Wrong budget figure
test('5. Mismatched budget amount in statement is marked Uncertain', () => {
  const verified = verifyRequirementEvidence({
    statement: 'Total budget is ₹80,000 INR.',
    evidenceType: 'paraphrase',
    evidence: [{ sourceId: 'request', exactText: 'Budget is ₹40,000 INR total.' }],
    confidence: 'high',
    reason: 'Extracted budget amount.',
    sources: sampleSources,
  });
  assert.equal(verified.evidenceLabel, 'uncertain');
  assert.ok(verified.missingFacts.some((f) => f.includes('80,000')));
});

// 6. Two conflicting deadlines across sources
test('6. Conflicting deadlines across two sources keep both spans and mark Uncertain', () => {
  const verified = verifyRequirementEvidence({
    statement: 'Launch date conflicts between 10 January 2027 and 20 January 2027.',
    evidenceType: 'paraphrase',
    evidence: [
      { sourceId: 'request', exactText: 'Target launch date is 10 January 2027.' },
      { sourceId: 'reply-1', exactText: 'Final launch date must be 20 January 2027' },
    ],
    confidence: 'high',
    reason: 'Sources disagree on launch date.',
    sources: sampleSources,
    hasConflict: true,
  });
  assert.equal(verified.evidenceLabel, 'uncertain');
  assert.equal(verified.evidence.length, 2);
  assert.equal(verified.evidence[0].found, true);
  assert.equal(verified.evidence[0].sourceId, 'request');
  assert.equal(verified.evidence[1].found, true);
  assert.equal(verified.evidence[1].sourceId, 'reply-1');
});

// 7. Additional mandatory edge cases
test('7. Non-assumption with no evidence is Unsupported; low confidence is Uncertain', () => {
  const noEv = verifyRequirementEvidence({
    statement: 'Site supports multilingual checkout.',
    evidenceType: 'paraphrase',
    evidence: [],
    confidence: 'high',
    reason: '',
    sources: sampleSources,
  });
  assert.equal(noEv.evidenceLabel, 'unsupported');

  const lowConf = verifyRequirementEvidence({
    statement: 'The website may include a blog later, preferably in Hindi.',
    evidenceType: 'direct_quote',
    evidence: [{ sourceId: 'request', exactText: 'The website may include a blog later, preferably in Hindi.' }],
    confidence: 'low',
    reason: 'Uncertain qualifier.',
    sources: sampleSources,
  });
  assert.equal(lowConf.evidenceLabel, 'uncertain');
});

// 8. Legacy items without evidence fields display as Unverified
test('8. Legacy ReviewItem without evidence fields resolves to Unverified and passes schema check', () => {
  const legacyItem: ReviewItem = {
    id: 'legacy-1',
    status: 'confirmed',
    category: 'Scope',
    label: 'Booking form',
    quote: 'booking form',
    start: 42,
    end: 54,
    reason: 'Legacy record.',
    topic: 'features',
    origin: 'model',
  };
  assert.equal(getEffectiveEvidenceLabel(legacyItem), 'unverified');

  const stored = StoredReviewResultSchema.safeParse({
    requestText: sampleRequestText,
    items: [legacyItem],
    questions: [],
    partial: false,
  });
  assert.equal(stored.success, true);
});

// 9. Rejected items are excluded from brief, TBC summary, and all exports; kept items preserve labels and source names
test('9. Rejected items excluded from brief and exports while kept items keep evidence labels and source names', () => {
  const kept: ReviewItem = {
    id: 'keep-1',
    status: 'confirmed',
    category: 'Budget',
    label: 'Budget is ₹40,000 INR total',
    statement: 'Budget is ₹40,000 INR total',
    quote: 'Budget is ₹40,000 INR total',
    start: 0,
    end: 27,
    reason: 'Matches source.',
    topic: 'budget',
    origin: 'model',
    sourceId: 'request',
    evidenceType: 'direct_quote',
    evidenceLabel: 'direct_quote',
    evidence: [{ sourceId: 'request', exactText: 'Budget is ₹40,000 INR total', start: 0, end: 27, found: true }],
    confidence: 'high',
    verifiedByUser: true,
    verificationState: 'confirmed',
  };
  const rejected: ReviewItem = {
    id: 'rej-1',
    status: 'confirmed',
    category: 'Scope',
    label: 'Invented mobile app',
    statement: 'Invented mobile app',
    quote: 'native iOS app',
    start: null,
    end: null,
    reason: 'Not in source.',
    topic: 'features',
    origin: 'model',
    sourceId: 'request',
    evidenceType: 'direct_quote',
    evidenceLabel: 'unsupported',
    evidence: [{ sourceId: 'request', exactText: 'native iOS app', found: false }],
    confidence: 'low',
    verificationState: 'rejected',
  };

  assert.equal(getConfirmedItems([kept, rejected]).length, 1);
  assert.equal(filterNoteItems([kept, rejected], { kind: 'all' }).length, 1);
  assert.equal(filterNoteItems([kept, rejected], { kind: 'rejected' }).length, 1);

  const summary = summarizeEvidenceLabels([kept, rejected]);
  assert.equal(summary.direct_quote, 1);
  assert.equal(summary.rejected, 1);
  assert.equal(summary.total, 1);

  const fields = buildBriefFields([kept, rejected]);
  const tbc = buildToBeConfirmedSummary([kept, rejected]);
  const md = formatBriefMarkdown({
    title: 'Brief',
    requestText: sampleRequestText,
    fields,
    overrides: {},
    tbcSummary: tbc,
    sources: sampleSources,
  });
  const plain = formatBriefPlainText({
    title: 'Brief',
    requestText: sampleRequestText,
    fields,
    overrides: {},
    tbcSummary: tbc,
    sources: sampleSources,
  });

  assert.match(md, /\[Direct quote\]/);
  assert.match(md, /Source: Original request/);
  assert.doesNotMatch(md, /Invented mobile app/);
  assert.match(plain, /\[Direct quote\]/);
  assert.match(plain, /Source: Original request/);
  assert.doesNotMatch(plain, /Invented mobile app/);
});

// 10. Server postProcessReview integrates full schema validation + verification
test('10. postProcessReview verifies model items end-to-end and handles empty source safely', () => {
  const sanitized = validateModelReviewPayload({
    items: [
      {
        id: 'm1',
        status: 'confirmed',
        category: 'Budget',
        label: 'Budget ₹80,000',
        statement: 'Total budget is ₹80,000 INR.',
        quote: 'Budget is ₹40,000 INR total.',
        reason: 'Wrong figure from AI.',
        topic: 'budget',
        evidenceType: 'paraphrase',
        evidence: [{ sourceId: 'request', exactText: 'Budget is ₹40,000 INR total.' }],
        confidence: 'high',
      },
      {
        id: 'm2',
        status: 'confirmed',
        category: 'Scope',
        label: 'iOS app',
        statement: 'Client needs a native iOS app.',
        quote: 'We need a native iOS app.',
        reason: 'Fabricated quote.',
        topic: 'features',
        evidenceType: 'direct_quote',
        evidence: [{ sourceId: 'request', exactText: 'We need a native iOS app.' }],
        confidence: 'high',
      },
    ],
    topics: [],
    questions: [],
  });

  const reviewed = postProcessReview(sampleRequestText, sanitized);
  const budgetItem = reviewed.items.find((i) => i.label === 'Budget ₹80,000');
  const iosItem = reviewed.items.find((i) => i.label.toLowerCase() === 'ios app');
  assert.ok(budgetItem);
  assert.equal(budgetItem.evidenceLabel, 'uncertain');
  assert.ok(iosItem);
  assert.equal(iosItem.evidenceLabel, 'unsupported');
  assert.equal(iosItem.start, null);
  assert.equal(iosItem.end, null);

  const emptyResult = buildPartialReview('');
  assert.ok(Array.isArray(emptyResult.items));
  assert.equal(emptyResult.partial, true);
});

console.log(`\nALL ${passed}/${passed} EVIDENCE VERIFICATION TESTS PASSED.`);
