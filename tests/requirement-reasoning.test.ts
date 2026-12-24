import assert from 'node:assert/strict';
import {
  analyzeBudgetMentions,
  classifyPairRelation,
  detectConflictRules,
  extractUncertaintySignals,
} from '../src/lib/conflicts.ts';
import {
  buildPartialReview,
  postProcessFollowup,
  postProcessReview,
} from '../server/rules.ts';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

function runTest(name: string, fn: () => void) {
  try {
    fn();
    results.push({ name, passed: true });
    console.log(`PASS  ${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, error: message });
    console.error(`FAIL  ${name}\n      ${message}`);
  }
}

// ---------------------------------------------------------------------------
// Core 10 Regression Cases from Requirement Spec
// ---------------------------------------------------------------------------

runTest('1. Minimal design + shopping cart and payment gateway -> compatible (0 conflicts)', () => {
  const text =
    'Keep the website minimal. Include a shopping cart, payment gateway, and product pages.';
  const conflicts = detectConflictRules(text);
  assert.equal(conflicts.length, 0, `Expected 0 conflicts, got: ${JSON.stringify(conflicts)}`);

  const pair = classifyPairRelation(
    text,
    'Keep the website minimal',
    'shopping cart, payment gateway',
    'features'
  );
  assert.equal(pair.classification, 'compatible');

  // Even if the model erroneously proposes this as a conflict, server gate must drop it.
  const reviewed = postProcessReview(text, {
    items: [],
    topics: [],
    questions: [],
    conflicts: [
      {
        kind: 'scope',
        topic: 'features',
        quoteA: 'Keep the website minimal',
        quoteB: 'shopping cart, payment gateway',
        reason: 'Minimal conflicts with ecommerce.',
      },
    ],
  });
  assert.equal((reviewed.conflicts ?? []).length, 0, 'Model false-positive conflict must be dropped');
});

runTest('2. Total budget ₹40,000 + website limit ₹25,000 -> compatible, allocation clarified', () => {
  const text = 'Total project budget is ₹40,000. Website budget limit is ₹25,000.';
  const mentions = analyzeBudgetMentions(text);
  assert.equal(mentions.length, 2, `Expected 2 budget mentions, got ${mentions.length}`);
  assert.equal(mentions[0].role, 'total');
  assert.equal(mentions[1].role, 'sub_budget');

  const conflicts = detectConflictRules(text);
  assert.equal(conflicts.length, 0, `Expected 0 conflicts, got: ${JSON.stringify(conflicts)}`);

  const pair = classifyPairRelation(
    text,
    'Total project budget is ₹40,000',
    'Website budget limit is ₹25,000',
    'budget'
  );
  assert.equal(pair.classification, 'compatible');
  assert.match(pair.suggestedQuestion ?? '', /remaining.*15,000|allocat/i);

  const signals = extractUncertaintySignals(text);
  const allocationSignal = signals.find(
    (s) => s.topic === 'budget' && s.classification === 'missing_decision'
  );
  assert.ok(allocationSignal, 'Should surface a remaining-budget allocation question');
});

runTest('3. Launch on 10th + launch on 20th -> actual conflict when both are final commitments', () => {
  const text1 = 'Launch on 10th. Actually deadline says launch on 20th.';
  const conflicts1 = detectConflictRules(text1);
  assert.equal(conflicts1.length, 1, `Expected 1 date conflict for ordinal dates, got ${conflicts1.length}`);
  assert.equal(conflicts1[0].topic, 'timeline');

  const text2 =
    'Delivery is scheduled on 10 January 2027. Final launch date is 20 January 2027.';
  const conflicts2 = detectConflictRules(text2);
  assert.equal(conflicts2.length, 1, `Expected 1 date conflict for full dates, got ${conflicts2.length}`);
  assert.equal(conflicts2[0].topic, 'timeline');
});

runTest('4. Razorpay or Cashfree not decided -> missing decision (0 conflicts)', () => {
  const text = 'We are still deciding between Razorpay or Cashfree for payments.';
  assert.equal(detectConflictRules(text).length, 0);

  const signals = extractUncertaintySignals(text);
  const decision = signals.find((s) => s.classification === 'missing_decision');
  assert.ok(decision, 'Expected a missing_decision signal');
  assert.match(decision!.question, /Razorpay/i);
  assert.match(decision!.question, /Cashfree/i);
});

runTest('5. Founder video outside original scope -> scope uncertainty, not linked to budget', () => {
  const text =
    'Total budget is ₹40,000. The founder introduction video was outside the original discussion.';
  assert.equal(detectConflictRules(text).length, 0);

  const signals = extractUncertaintySignals(text);
  const videoSignal = signals.find((s) => s.quote.toLowerCase().includes('founder introduction video'));
  assert.ok(videoSignal, 'Expected signal for founder introduction video');
  assert.equal(videoSignal!.classification, 'scope_uncertainty');

  // If the model tries to connect the founder video directly to the overall budget as a conflict, reject it.
  const reviewed = postProcessReview(text, {
    items: [],
    topics: [],
    questions: [],
    conflicts: [
      {
        kind: 'scope',
        topic: 'budget',
        quoteA: 'Total budget is ₹40,000',
        quoteB: 'founder introduction video was outside the original discussion',
        reason: 'Video exceeds budget.',
      },
    ],
  });
  assert.equal((reviewed.conflicts ?? []).length, 0, 'Must not conflict extra video with overall budget');
});

runTest('6. Hosting cost not confirmed -> missing decision (0 conflicts)', () => {
  const text = 'Hosting cost is not confirmed yet.';
  assert.equal(detectConflictRules(text).length, 0);

  const signals = extractUncertaintySignals(text);
  const hosting = signals.find((s) => s.topic === 'hosting' && s.classification === 'missing_decision');
  assert.ok(hosting, 'Expected hosting missing_decision signal');
});

runTest('7. Unlimited revisions + fixed delivery date -> scope uncertainty (0 conflicts)', () => {
  const text = 'We need unlimited revisions with a fixed delivery date of 25 February 2027.';
  assert.equal(detectConflictRules(text).length, 0);

  const signals = extractUncertaintySignals(text);
  const revSignal = signals.find((s) => s.classification === 'scope_uncertainty');
  assert.ok(revSignal, 'Expected scope_uncertainty signal for unlimited revisions');
  assert.match(revSignal!.question, /revision/i);

  // Guard against model falsely flagging this as an actual_conflict.
  const relation = classifyPairRelation(
    text,
    'unlimited revisions',
    'fixed delivery date of 25 February 2027',
    'timeline'
  );
  assert.equal(relation.classification, 'scope_uncertainty');
});

runTest('8. Product images will be provided later -> dependency (0 conflicts)', () => {
  const text = 'Product images will be provided later by our team.';
  assert.equal(detectConflictRules(text).length, 0);

  const signals = extractUncertaintySignals(text);
  const dep = signals.find((s) => s.classification === 'dependency');
  assert.ok(dep, 'Expected dependency signal');
});

runTest('9. Shopify or WordPress undecided -> missing decision (0 conflicts)', () => {
  const text = 'Platform choice is undecided: Shopify or WordPress.';
  assert.equal(detectConflictRules(text).length, 0);

  const signals = extractUncertaintySignals(text);
  const platform = signals.find((s) => s.classification === 'missing_decision');
  assert.ok(platform, 'Expected missing_decision signal');
  assert.match(platform!.question, /Shopify/i);
  assert.match(platform!.question, /WordPress/i);
});

runTest('10. Client approves homepage before full design -> approval dependency (0 conflicts)', () => {
  const text = 'The client approves the homepage before full design begins.';
  assert.equal(detectConflictRules(text).length, 0);

  const signals = extractUncertaintySignals(text);
  const approval = signals.find((s) => s.classification === 'approval_dependency');
  assert.ok(approval, 'Expected approval_dependency signal');
  assert.equal(approval!.topic, 'approval');
});

// ---------------------------------------------------------------------------
// Boundary, Budget Hierarchy, Timeline Nuance, & Negative Cases
// ---------------------------------------------------------------------------

runTest('11. Sub-budget EXCEEDING total budget -> actual conflict', () => {
  const text = 'Total project budget is ₹25,000. Website budget limit is ₹40,000.';
  const conflicts = detectConflictRules(text);
  assert.equal(conflicts.length, 1, 'Component limit > total must be flagged as actual_conflict');
  assert.equal(conflicts[0].topic, 'budget');
});

runTest('12. Two deliverable sub-budgets fitting inside total -> compatible (0 conflicts)', () => {
  const text = 'Total project budget is ₹40,000. Website is ₹25,000 and photography is ₹15,000.';
  assert.equal(detectConflictRules(text).length, 0);
});

runTest('13. Two deliverable sub-budgets SUMMING above total -> actual conflict', () => {
  const text = 'Total project budget is ₹30,000. Website is ₹25,000 and photography is ₹15,000.';
  const conflicts = detectConflictRules(text);
  assert.equal(conflicts.length, 1, 'Sum of sub-budgets > total must be flagged as actual_conflict');
});

runTest('14. One-time budget + recurring hosting cost -> compatible (0 conflicts)', () => {
  const text = 'Website build budget is ₹40,000. Hosting cost is ₹2,000/month.';
  assert.equal(detectConflictRules(text).length, 0);
});

runTest('15. Budget range ("between ₹25,000 and ₹40,000") -> compatible (0 conflicts)', () => {
  const text = 'Our budget is between ₹25,000 and ₹40,000 for the complete build.';
  assert.equal(detectConflictRules(text).length, 0);
});

runTest('16. Interim milestone date before launch date -> compatible (0 conflicts)', () => {
  const text = 'Homepage mockup ready by 5 January 2027. Final launch on 20 January 2027.';
  assert.equal(detectConflictRules(text).length, 0);
});

runTest('17. Tentative/suggested date vs hard deadline -> NOT actual conflict', () => {
  const text = 'Ideally launch on 10 January 2027, hard deadline is 20 January 2027.';
  assert.equal(detectConflictRules(text).length, 0);

  const relation = classifyPairRelation(
    text,
    'Ideally launch on 10 January 2027',
    'hard deadline is 20 January 2027',
    'timeline'
  );
  assert.equal(relation.classification, 'missing_decision');
});

runTest('18. Hard scope cap ("just a landing page") + accounts, payment, chat -> STILL actual conflict', () => {
  const text =
    'We want a simple site, just a landing page, but customers should be able to create accounts, pay online and chat with support. Launch before Diwali. Keep it minimal but premium.';
  const conflicts = detectConflictRules(text);
  assert.equal(conflicts.length, 1, 'Existing contradictory sample must still raise 1 actual conflict');
  assert.equal(conflicts[0].kind, 'scope');
});

runTest('19. Negative case: clean compound request with no contradictions -> 0 conflicts', () => {
  const text =
    'Build a 5-page website for our clinic (Home, About, Services, Doctors, Contact) with a contact form. We will supply the text and photos by 5 January 2027. Total budget is ₹40,000, with ₹25,000 for the website. Hosted on Vercel. Final launch is 20 January 2027.';
  const conflicts = detectConflictRules(text);
  assert.equal(conflicts.length, 0, `Expected 0 conflicts, got: ${JSON.stringify(conflicts)}`);
});

runTest('20. Question deduplication & compatible-question suppression in postProcessReview', () => {
  const text =
    'Keep the website minimal. Include a shopping cart and payment gateway. Budget is ₹40,000 total.';
  const reviewed = postProcessReview(text, {
    items: [
      {
        status: 'confirmed',
        category: 'Budget',
        label: 'Total budget',
        quote: 'Budget is ₹40,000 total',
        reason: 'Explicitly stated.',
        topic: 'budget',
      },
      {
        status: 'confirmed',
        category: 'Scope',
        label: 'Shopping cart',
        quote: 'shopping cart',
        reason: 'Explicitly stated.',
        topic: 'features',
      },
    ],
    topics: [],
    questions: [
      {
        text: 'Does minimal conflict with shopping cart?',
        priority: 1,
        topic: 'features',
        classification: 'compatible',
        evidenceQuotes: ['Keep the website minimal', 'shopping cart'],
      },
      {
        text: 'Which budget should we use?',
        priority: 1,
        topic: 'budget',
        relatedLabels: ['Total budget'],
        evidenceQuotes: ['Budget is ₹40,000 total'],
      },
      {
        text: 'Which page count should we build for launch?',
        priority: 1,
        topic: 'pages',
      },
      {
        text: 'Which page count should we build for launch?',
        priority: 1,
        topic: 'pages',
      },
    ],
    conflicts: [],
  });

  assert.equal((reviewed.conflicts ?? []).length, 0);
  // Compatible question must be dropped.
  assert.ok(
    !reviewed.questions.some((q) => /minimal conflict/i.test(q.text)),
    'Compatible question must be suppressed'
  );
  // Confirmed budget question must be dropped.
  assert.ok(
    !reviewed.questions.some((q) => /which budget should we use/i.test(q.text)),
    'Question on already-confirmed item must be suppressed'
  );
  // Duplicate pages question must collapse to one.
  const pageQs = reviewed.questions.filter((q) => q.topic === 'pages');
  assert.equal(pageQs.length, 1, `Expected 1 deduplicated pages question, got ${pageQs.length}`);
});

runTest('21. Follow-up compatibility guard rejects false contradiction on sub-budget inside total', () => {
  const original = 'Total project budget is ₹40,000.';
  const reply = 'Website budget limit is ₹25,000.';
  const res = postProcessFollowup(
    reply,
    'reply-1',
    [
      {
        id: 'item-1',
        topic: 'budget',
        status: 'confirmed',
        label: 'Total budget',
        quote: 'Total project budget is ₹40,000',
        sourceId: 'request',
      },
    ],
    {
      updates: [
        {
          itemId: 'item-1',
          toStatus: 'unclear',
          quote: 'Website budget limit is ₹25,000',
          reason: 'Different budget number.',
        },
      ],
      newItems: [],
    },
    original
  );
  assert.equal(res.conflicts.length, 0, 'Sub-budget inside total in follow-up must not become a conflict');
});

runTest('22. Fallback partial review classifies complex brief without false conflicts', () => {
  const text =
    'Keep the website minimal with a shopping cart and payment gateway. Total project budget is ₹40,000. Website budget limit is ₹25,000. Still deciding between Razorpay or Cashfree. Hosting cost is not confirmed yet. The founder introduction video was outside the original discussion. Product images will be provided later. Client approves homepage before full design.';
  const partial = buildPartialReview(text);
  assert.equal((partial.conflicts ?? []).length, 0, `Expected 0 conflicts in partial review, got: ${JSON.stringify(partial.conflicts)}`);
  const classes = new Set(partial.questions.map((q) => q.classification));
  assert.ok(classes.has('missing_decision'), 'Should detect missing decisions');
  assert.ok(classes.has('scope_uncertainty'), 'Should detect scope uncertainty');
  assert.ok(classes.has('dependency'), 'Should detect dependency');
  assert.ok(classes.has('approval_dependency'), 'Should detect approval dependency');
});

runTest('23. Negative case: unverified hallucinated evidence quote is stripped from question', () => {
  const text = 'Build a 5-page marketing website with a contact form. Launch on 20 January 2027.';
  const reviewed = postProcessReview(text, {
    items: [],
    topics: [],
    questions: [
      {
        text: 'Why did you request a mobile app?',
        priority: 1,
        topic: 'features',
        evidenceQuotes: ['build an iOS mobile app immediately'],
      },
    ],
    conflicts: [],
  });
  const badQ = reviewed.questions.find((q) => /mobile app/i.test(q.text));
  assert.ok(
    !badQ?.evidenceQuotes?.some((eq) => /iOS mobile app/i.test(eq)),
    'Hallucinated quote must never survive verbatim verification'
  );
});

const failed = results.filter((r) => !r.passed);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} tests passed.`);
if (failed.length > 0) {
  process.exit(1);
}
