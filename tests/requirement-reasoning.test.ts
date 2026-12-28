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

// ---------------------------------------------------------------------------
// FitFuel Fitness Studio Regression Suite (all 11 checklist items)
// ---------------------------------------------------------------------------

const FITFUEL_BRIEF = [
  'We need a modern website for FitFuel Fitness Studio to generate membership inquiries and accept online membership payments.',
  'Required pages: Home, About, Programs, Trainers, Pricing, Contact.',
  'We are still deciding between Razorpay or Cashfree for online payments.',
  'Our New Year promo campaign starts on 15 January 2027, while the website needs to be completed by 20 January 2027.',
  'Hosting cost and ownership are not confirmed yet.',
  'Trainer biographies are still being collected and will be shared later by our team.',
  'Trainer dashboard and WhatsApp reminders are not confirmed yet.',
  'Maybe add a calorie calculator later as a future enhancement.',
  'YouTube Shorts were also mentioned as potential additional scope.',
  'We expect unlimited revisions and everything completed within the agreed deadline.',
].join(' ');

runTest('24. FitFuel partial review satisfies all 11 reasoning checklist items', () => {
  const result = buildPartialReview(FITFUEL_BRIEF);
  const qTexts = result.questions.map((q) => q.text);

  // 1. No generic project main goal question.
  assert.ok(
    !qTexts.some((t) => /main result should this project deliver|main goal|primary goal/i.test(t)),
    `Unexpected generic goal question: ${JSON.stringify(qTexts)}`
  );

  // 2. No generic required pages question.
  assert.ok(
    !qTexts.some((t) => /which specific pages or screens|what pages are required/i.test(t)),
    `Unexpected generic pages question: ${JSON.stringify(qTexts)}`
  );

  // 3. No question asking whether a deadline is a separately priced deliverable.
  assert.ok(
    !qTexts.some((t) => /deadline.*priced separately|completed within the agreed deadline.*separate/i.test(t)),
    `Unexpected deadline-as-deliverable question: ${JSON.stringify(qTexts)}`
  );

  // 4. No duplicate online payment questions (only 1 payment gateway decision question, no "do you need online payments?").
  const paymentQs = result.questions.filter((q) => /razorpay|cashfree|payment/i.test(q.text));
  assert.equal(paymentQs.length, 1, `Expected exactly 1 payment question, got: ${JSON.stringify(paymentQs.map((q) => q.text))}`);
  assert.match(paymentQs[0].text, /Razorpay/i);
  assert.match(paymentQs[0].text, /Cashfree/i);

  // 5. Campaign on 15 Jan 2027 vs completion on 20 Jan 2027 -> actual conflict.
  const timelineConflict = (result.conflicts ?? []).find((c) => c.topic === 'timeline');
  assert.ok(timelineConflict, `Expected actual timeline conflict for 15 Jan campaign vs 20 Jan completion, got: ${JSON.stringify(result.conflicts)}`);
  assert.match(timelineConflict!.reason, /campaign|before/i);

  // 6. Hosting cost and ownership identified as unresolved.
  const hostingQ = result.questions.find(
    (q) => q.topic === 'hosting' && /own|manage|cost|third[-\s]?party/i.test(q.text)
  );
  assert.ok(hostingQ, `Expected hosting cost/ownership question, got: ${JSON.stringify(qTexts)}`);

  // 7. Trainer biographies identified as a dependency.
  const bioQ = result.questions.find(
    (q) =>
      q.classification === 'dependency' &&
      ((q.evidenceQuotes ?? []).some((eq) => /biograph/i.test(eq)) || /biograph/i.test(q.text))
  );
  assert.ok(bioQ, `Expected dependency question for trainer biographies, got: ${JSON.stringify(result.questions)}`);

  // 8. Trainer dashboard and WhatsApp reminders identified as unconfirmed scope.
  const scopeQ = result.questions.find(
    (q) =>
      q.classification === 'scope_uncertainty' &&
      ((q.evidenceQuotes ?? []).some((eq) => /trainer dashboard|whatsapp reminders/i.test(eq)) ||
        /trainer dashboard|whatsapp reminders/i.test(q.text))
  );
  assert.ok(scopeQ, `Expected scope_uncertainty question for trainer dashboard / WhatsApp reminders, got: ${JSON.stringify(result.questions)}`);

  // 9. Calorie calculator identified as a future possibility.
  const futureQ = result.questions.find(
    (q) =>
      q.classification === 'scope_uncertainty' &&
      /future|later/i.test(`${q.text} ${q.reason ?? ''}`) &&
      /calorie calculator/i.test(`${q.text} ${(q.evidenceQuotes ?? []).join(' ')}`)
  );
  assert.ok(futureQ, `Expected future possibility question for calorie calculator, got: ${JSON.stringify(result.questions)}`);

  // 10. YouTube Shorts identified as potential additional scope.
  const shortsQ = result.questions.find(
    (q) =>
      q.classification === 'scope_uncertainty' &&
      /additional/i.test(`${q.text} ${q.reason ?? ''}`) &&
      /youtube shorts/i.test(`${q.text} ${(q.evidenceQuotes ?? []).join(' ')}`)
  );
  assert.ok(shortsQ, `Expected additional scope question for YouTube Shorts, got: ${JSON.stringify(result.questions)}`);

  // 11. Unlimited revisions identified as a delivery risk.
  const revQ = result.questions.find(
    (q) =>
      q.classification === 'scope_uncertainty' &&
      /revision/i.test(q.text) &&
      /delivery|deadline|threaten|schedule/i.test(`${q.text} ${q.reason ?? ''}`)
  );
  assert.ok(revQ, `Expected revision-limit delivery risk question, got: ${JSON.stringify(result.questions)}`);
});

runTest('25. FitFuel postProcessReview drops buggy model duplicates, boilerplate, and deadline-as-scope', () => {
  const reviewed = postProcessReview(FITFUEL_BRIEF, {
    items: [
      {
        status: 'confirmed',
        category: 'Goal',
        label: 'Lead generation goal',
        quote: 'generate membership inquiries',
        reason: 'Explicitly stated goal.',
        topic: 'goal',
      },
      {
        status: 'confirmed',
        category: 'Scope',
        label: 'Required pages',
        quote: 'Home, About, Programs, Trainers, Pricing, Contact',
        reason: 'Pages listed explicitly.',
        topic: 'pages',
      },
    ],
    topics: [],
    questions: [
      // Buggy duplicate payment questions across DIFFERENT topics
      {
        text: 'Do you need online payments on the website?',
        priority: 1,
        topic: 'features',
      },
      {
        text: 'Which payment gateway should we integrate: Razorpay or Cashfree?',
        priority: 1,
        topic: 'budget',
        evidenceQuotes: ['deciding between Razorpay or Cashfree'],
      },
      {
        text: 'Between Razorpay and Cashfree, which payment gateway do you prefer?',
        priority: 1,
        topic: 'features',
        evidenceQuotes: ['deciding between Razorpay or Cashfree'],
      },
      // Buggy generic goal & pages boilerplate
      {
        text: 'What main result should this project deliver once it is live?',
        priority: 1,
        topic: 'goal',
      },
      {
        text: 'Which specific pages or screens should be included in scope?',
        priority: 1,
        topic: 'pages',
      },
      // Buggy deadline treated as separately priced deliverable
      {
        text: 'Should “completed within the agreed deadline” be included in the agreed scope and priced separately?',
        priority: 1,
        topic: 'timeline',
        classification: 'scope_uncertainty',
      },
    ],
    conflicts: [
      // Buggy model pairing of unlimited revisions + deadline
      {
        kind: 'scope',
        topic: 'timeline',
        quoteA: 'unlimited revisions',
        quoteB: 'completed within the agreed deadline',
        reason: 'Unlimited revisions conflict with deadline.',
      },
    ],
  });

  // Payment questions collapse to 1 gateway choice question.
  const paymentQs = reviewed.questions.filter((q) => /razorpay|cashfree|payment/i.test(q.text));
  assert.equal(paymentQs.length, 1, `Expected 1 payment question after dedupe, got: ${JSON.stringify(paymentQs.map((q) => q.text))}`);
  assert.match(paymentQs[0].text, /Razorpay/i);

  // Generic goal and pages boilerplate dropped.
  assert.ok(!reviewed.questions.some((q) => /main result should this project deliver/i.test(q.text)));
  assert.ok(!reviewed.questions.some((q) => /which specific pages or screens/i.test(q.text)));

  // Deadline is NEVER asked to be priced separately.
  assert.ok(!reviewed.questions.some((q) => /completed within the agreed deadline.*priced separately/i.test(q.text)));
  assert.ok(!reviewed.questions.some((q) => /should “completed within the agreed deadline”/i.test(q.text)));

  // Only the genuine timeline conflict (15 Jan campaign vs 20 Jan completion) survives.
  assert.equal((reviewed.conflicts ?? []).length, 1);
  assert.equal(reviewed.conflicts![0].topic, 'timeline');
  assert.ok(!/unlimited revisions/i.test(`${reviewed.conflicts![0].a.quote} ${reviewed.conflicts![0].b.quote}`));

  // Revision limit delivery-risk question is present exactly once.
  const revQs = reviewed.questions.filter((q) => /revision/i.test(q.text));
  assert.equal(revQs.length, 1, `Expected exactly 1 revision question, got ${revQs.length}`);
});

runTest('26. Campaign starting AFTER completion date is compatible (0 conflicts)', () => {
  const text = 'The website must be completed by 15 January 2027. Our promo campaign starts on 20 January 2027.';
  const conflicts = detectConflictRules(text);
  assert.equal(conflicts.length, 0, `Completion before campaign should be compatible, got: ${JSON.stringify(conflicts)}`);
});

// ---------------------------------------------------------------------------
// Investigation Regression Suite (all 5 reported failures)
// ---------------------------------------------------------------------------

runTest('27. Separate milestone dates before final launch are compatible (0 conflicts)', () => {
  const m1 =
    'Wireframes due 5 January 2027. Design handoff by 12 January 2027. Development complete by 22 January 2027. Final launch 30 January 2027.';
  assert.equal(detectConflictRules(m1).length, 0, `Expected 0 conflicts for m1, got: ${JSON.stringify(detectConflictRules(m1))}`);

  const m2 =
    'Homepage design will be delivered by 10 January 2027. Development will be finished by 18 January 2027. Final launch date is 25 January 2027.';
  assert.equal(detectConflictRules(m2).length, 0, `Expected 0 conflicts for m2, got: ${JSON.stringify(detectConflictRules(m2))}`);

  const m3 =
    'Phase 1 delivery is 10 January 2027. Homepage design delivered by 5 January 2027. Backend API finished by 15 January 2027. Launch is 20 January 2027.';
  assert.equal(detectConflictRules(m3).length, 0, `Expected 0 conflicts for m3, got: ${JSON.stringify(detectConflictRules(m3))}`);

  // Safety boundary: a milestone falling AFTER final launch IS still an actual conflict.
  const bad =
    'Development will be finished by 28 January 2027. Final launch date is 20 January 2027.';
  assert.equal(detectConflictRules(bad).length, 1, 'Milestone after final launch must still conflict');
});

runTest('28. Explicitly confirmed technology choices are never treated as undecided', () => {
  const t1 = 'We previously considered WordPress or Webflow, and we decided to go with Webflow.';
  assert.equal(extractUncertaintySignals(t1).length, 0, `Expected 0 signals for resolved choice, got: ${JSON.stringify(extractUncertaintySignals(t1))}`);

  const t2 = 'We confirmed React and Node.js. We are using Razorpay, not Cashfree, for online payments. Platform is confirmed as Shopify instead of WordPress.';
  assert.equal(extractUncertaintySignals(t2).length, 0, `Expected 0 signals for confirmed stack, got: ${JSON.stringify(extractUncertaintySignals(t2))}`);
});

runTest('29. Explicitly excluded admin panel / CMS never generates decision or feature questions', () => {
  const text = 'We do not need an admin panel. There should be no admin panel or CMS.';
  assert.equal(extractUncertaintySignals(text).length, 0, `Expected 0 signals for excluded admin/CMS, got: ${JSON.stringify(extractUncertaintySignals(text))}`);

  const partial = buildPartialReview(text);
  assert.ok(
    !partial.questions.some((q) => /\badmin\b|\bcms\b/i.test(q.text)),
    `Partial review must not ask about excluded admin panel/CMS: ${JSON.stringify(partial.questions.map((q) => q.text))}`
  );

  // Even if the model proposes an admin panel question, postProcessReview must drop it.
  const reviewed = postProcessReview(text, {
    items: [],
    topics: [],
    questions: [
      {
        text: 'Should we include an admin panel for content edits?',
        priority: 1,
        topic: 'features',
      },
    ],
    conflicts: [],
  });
  assert.ok(
    !reviewed.questions.some((q) => /\badmin\b/i.test(q.text)),
    'Model question about explicitly excluded admin panel must be dropped'
  );
});

runTest('30. Confirmed asset delivery dates do not generate unresolved dependency questions', () => {
  const a1 = 'Copywriting will be supplied by our marketing manager by 7 January 2027.';
  assert.equal(extractUncertaintySignals(a1).length, 0, `Expected 0 dependency signals when date is stated, got: ${JSON.stringify(extractUncertaintySignals(a1))}`);

  const a2 = 'All brand assets will be shared on 2027-01-12.';
  assert.equal(extractUncertaintySignals(a2).length, 0, `Expected 0 dependency signals for ISO date, got: ${JSON.stringify(extractUncertaintySignals(a2))}`);

  // Still keep dependency signal when NO date is given.
  const open = 'Product images will be provided later by our team.';
  assert.ok(extractUncertaintySignals(open).some((s) => s.classification === 'dependency'));
});

runTest('31. Complete brief generates no generic boilerplate questions across answered topics', () => {
  const completeBrief = [
    'Build a 5-page marketing website for BrightLeaf Dental (Home, About, Services, Team, Contact) to increase appointment bookings from local families.',
    'We have decided to build it using Next.js and Razorpay for online booking deposits.',
    'No admin panel is needed for this project.',
    'Homepage design will be delivered by 10 January 2027. Development will be finished by 18 January 2027. Final launch date is 25 January 2027.',
    'Our team will send all clinic photos and logo files by 8 January 2027.',
    'Copywriting will be supplied by our marketing manager by 7 January 2027.',
    'Total budget is ₹45,000 including hosting on Vercel (our own account).',
    'Dr. Mehta gives final approval within 2 business days at each stage.',
    'After launch, our internal IT staff will handle ongoing updates and backups.',
    'Done when all 5 pages are live on Vercel, mobile responsive, and the Razorpay test deposit succeeds.',
  ].join(' ');

  const partial = buildPartialReview(completeBrief);
  assert.equal((partial.conflicts ?? []).length, 0, `Expected 0 conflicts on complete brief, got: ${JSON.stringify(partial.conflicts)}`);
  assert.equal(
    partial.questions.length,
    0,
    `Expected 0 boilerplate/spurious questions on complete brief, got: ${JSON.stringify(partial.questions.map((q) => q.text))}`
  );
});

runTest('32. Form dropdown budgets, preview vs approval milestones, and negated confirmations raise 0 false conflicts/questions', () => {
  const dropdownText =
    'Project Budget must offer these options: Below ₹25,000, ₹25,000–₹50,000, ₹50,000–₹1,00,000, Above ₹1,00,000. The approved website development fee is exactly ₹75,000.';
  assert.equal(detectConflictRules(dropdownText).length, 0, `Dropdown budget options must never conflict: ${JSON.stringify(detectConflictRules(dropdownText))}`);

  const milestoneText =
    'Milestones: 3 January Initial design preview; 5 January Final design approval; 10 January Frontend completion; 15 January Backend integration completion; 18 January Testing and bug fixes; 20 January Final deployment and handover. Final delivery deadline: 20 January 2027.';
  assert.equal(detectConflictRules(milestoneText).length, 0, `Preview vs approval milestones must never conflict: ${JSON.stringify(detectConflictRules(milestoneText))}`);

  const negatedConfirm =
    'There are no pending decisions, missing client assets, unconfirmed deliverables, unresolved dependencies, optional features or conflicting requirements.';
  assert.equal(extractUncertaintySignals(negatedConfirm).length, 0, `Negated confirmation must raise 0 signals: ${JSON.stringify(extractUncertaintySignals(negatedConfirm))}`);

  const installmentText =
    'Approved website development fee is exactly ₹75,000. Payment terms: 50% advance payment of ₹37,500 before work starts and 50% final payment of ₹37,500 after deployment.';
  assert.equal(detectConflictRules(installmentText).length, 0, `Payment installment terms must never conflict with total fee: ${JSON.stringify(detectConflictRules(installmentText))}`);

  const approvalWithWindow =
    'The client must approve each milestone before the next stage begins. The client must provide feedback within 24 hours of receiving a milestone submission.';
  assert.equal(extractUncertaintySignals(approvalWithWindow).length, 0, `Approval gate with explicit 24-hour turnaround must not ask how quickly feedback arrives: ${JSON.stringify(extractUncertaintySignals(approvalWithWindow))}`);

  const timelineWithYear =
    'Project start date: 1 January 2027. Milestones: 3 January Initial design preview; 5 January Final design approval; 10 January Frontend completion; 15 January Backend integration completion; 18 January Testing and bug fixes; 20 January Final deployment and handover. Final delivery deadline: 20 January 2027. Confirmation message: "Thank you! Your enquiry has been received. Our team will contact you shortly."';
  const timelinePartial = buildPartialReview(timelineWithYear);
  assert.ok(
    !timelinePartial.questions.some((q) => q.topic === 'timeline'),
    `Explicit final delivery deadline with year must not trigger generic timeline boilerplate: ${JSON.stringify(timelinePartial.questions.map((q) => q.text))}`
  );
  const timelineReviewed = postProcessReview(timelineWithYear, {
    items: [],
    topics: [],
    questions: [
      {
        text: 'What is the target launch date, including the year?',
        priority: 1,
        topic: 'timeline',
      },
    ],
    conflicts: [],
  });
  assert.ok(
    !timelineReviewed.questions.some((q) => /target\s+launch\s+date/i.test(q.text)),
    'Generic target launch date question must be dropped when final delivery deadline with year is explicit'
  );

  const passiveAssets =
    'All content, images, documents, access credentials and assets are supplied by the client on 1 January 2027.';
  const assetsPartial = buildPartialReview(passiveAssets);
  assert.ok(
    !assetsPartial.questions.some((q) => q.topic === 'assets'),
    `Passive-voice asset supply statement must not trigger generic assets boilerplate: ${JSON.stringify(assetsPartial.questions.map((q) => q.text))}`
  );
  const assetsReviewed = postProcessReview(passiveAssets, {
    items: [],
    topics: [],
    questions: [
      {
        text: 'Will you supply the logo, photos, and brand files, or should those be sourced?',
        priority: 1,
        topic: 'assets',
      },
    ],
    conflicts: [],
  });
  assert.ok(
    !assetsReviewed.questions.some((q) => q.topic === 'assets'),
    'Generic asset supply question must be dropped when assets are explicitly supplied by the client'
  );
});

runTest('33. Backup rules detect stated relative deadlines as timeline info and do not treat "soon" or "asap" as deadlines', () => {
  const deadlineCases = [
    { text: 'Build a marketing website. Please deliver it in 2 weeks.', expected: 'in 2 weeks' },
    { text: 'Redesign our storefront. We need everything complete within 10 days.', expected: 'within 10 days' },
    { text: 'Create a portfolio site. Finish in a month.', expected: 'in a month' },
    { text: 'Build a booking site. First release within 3 business days.', expected: 'within 3 business days' },
    { text: 'Build an app landing page. Ready in two weeks.', expected: 'in two weeks' },
  ];

  for (const { text, expected } of deadlineCases) {
    const partial = buildPartialReview(text);
    const timelineItem = partial.items.find(
      (i) =>
        i.topic === 'timeline' &&
        i.status === 'unclear' &&
        i.label.startsWith('Relative timeframe:') &&
        (i.quote ?? '').toLowerCase() === expected.toLowerCase()
    );
    assert.ok(
      timelineItem,
      `Expected relative timeline item "${expected}" for "${text}", got: ${JSON.stringify(
        partial.items.filter((i) => i.topic === 'timeline')
      )}`
    );
    assert.ok(
      !partial.items.some((i) => i.topic === 'timeline' && i.status === 'missing'),
      `Timeline should not be marked missing when "${expected}" is stated`
    );
  }

  const vagueCases = [
    { text: 'Build a marketing website soon.', term: 'soon' },
    { text: 'Build a marketing website ASAP.', term: 'asap' },
  ];

  for (const { text, term } of vagueCases) {
    const partial = buildPartialReview(text);
    const timelineItems = partial.items.filter((i) => i.topic === 'timeline');
    assert.ok(
      timelineItems.every((i) => i.status !== 'confirmed'),
      `"${term}" must never be treated as a confirmed deadline: ${JSON.stringify(timelineItems)}`
    );
    assert.ok(
      timelineItems.every((i) => !i.label.startsWith('Relative timeframe:') && i.label !== 'Timeline mentioned'),
      `"${term}" must not be labelled as a stated deadline or relative timeframe: ${JSON.stringify(timelineItems)}`
    );
    const vagueItem = timelineItems.find(
      (i) => i.status === 'unclear' && i.label === `Vague term: "${term}"`
    );
    assert.ok(
      vagueItem,
      `Expected "${term}" to remain flagged only as a vague term, got: ${JSON.stringify(timelineItems)}`
    );
  }
});

const failed = results.filter((r) => !r.passed);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} tests passed.`);
if (failed.length > 0) {
  process.exit(1);
}
