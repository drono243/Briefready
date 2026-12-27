import assert from 'node:assert/strict';
import http from 'node:http';

// Ensure production security headers are active during smoke verification.
process.env.NODE_ENV = 'production';
delete process.env.GEMINI_API_KEY;

const { app } = await import('../server/app.ts');

const server = http.createServer(app);
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
assert.ok(address && typeof address === 'object', 'Failed to bind ephemeral port');
const baseUrl = `http://127.0.0.1:${address.port}`;

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${name}`);
    console.error(err);
  }
}

try {
  await test('GET /api/config returns 200 and strict production security headers', async () => {
    const res = await fetch(`${baseUrl}/api/config`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.ok(res.headers.get('strict-transport-security')?.includes('max-age=31536000'));
    const csp = res.headers.get('content-security-policy') ?? '';
    assert.ok(csp.includes("default-src 'self'"), 'Missing default-src self');
    const scriptDirective = csp.split(';').find((d) => d.trim().startsWith('script-src')) ?? '';
    assert.ok(!scriptDirective.includes("'unsafe-inline'"), 'script-src must not allow unsafe-inline');
    assert.ok(csp.includes("frame-ancestors 'none'"), 'Missing frame-ancestors none');
    assert.ok(res.headers.get('x-request-id'), 'Missing X-Request-Id');
    const body = (await res.json()) as { reviewModel?: string };
    assert.ok(typeof body.reviewModel === 'string' && body.reviewModel.length > 0);
  });

  await test('GET /api/unknown returns JSON 404', async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
    const body = (await res.json()) as { code?: string };
    assert.equal(body.code, 'NOT_FOUND');
  });

  await test('POST /api/review rejects non-JSON Content-Type with 415', async () => {
    const res = await fetch(`${baseUrl}/api/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'hello world',
    });
    assert.equal(res.status, 415);
  });

  await test('POST /api/review rejects foreign Origin with 403', async () => {
    const res = await fetch(`${baseUrl}/api/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ text: 'Need a five page site for our studio.' }),
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { code?: string };
    assert.equal(body.code, 'ORIGIN_FORBIDDEN');
  });

  await test('POST /api/review rejects malformed JSON and too-short text with 400', async () => {
    const badJson = await fetch(`${baseUrl}/api/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    });
    assert.equal(badJson.status, 400);

    const shortRes = await fetch(`${baseUrl}/api/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'hi' }),
    });
    assert.equal(shortRes.status, 400);
    const shortBody = (await shortRes.json()) as { code?: string };
    assert.equal(shortBody.code, 'TOO_SHORT');
  });

  await test('POST /api/review falls back cleanly to rules-only partial review without API key', async () => {
    const res = await fetch(`${baseUrl}/api/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'We need a clean modern website quickly with a budget of 40k before Diwali.',
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { partial?: boolean; items?: unknown[] };
    assert.equal(body.partial, true);
    assert.ok(Array.isArray(body.items) && body.items.length > 0);
  });

  await test('POST /api/feedback validates input and accepts valid submission', async () => {
    const invalid = await fetch(`${baseUrl}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'bug', message: 'short' }),
    });
    assert.equal(invalid.status, 400);

    const valid = await fetch(`${baseUrl}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'reasoning',
        rating: 5,
        role: 'Smoke test runner',
        message: 'Testing that feedback submission returns a structured reference ID cleanly.',
        route: '/contact',
      }),
    });
    assert.equal(valid.status, 200);
    const body = (await valid.json()) as { ok?: boolean; id?: string; delivery?: string };
    assert.equal(body.ok, true);
    assert.ok(typeof body.id === 'string' && body.id.length > 0);
    assert.equal(body.delivery, 'log');
  });
  await test('Locking scope preserves concrete page names and currency amounts with client confirmation unticked', async () => {
    const {
      buildScopeMessageParts,
      createNextScopeVersion,
      getItemScopeBadge,
      getScopeItemDetailQuote,
      hasChangesSinceLastLock,
    } = await import('../src/lib/scopeBuilder.ts');

    const items = [
      {
        id: 'pages-1',
        status: 'confirmed' as const,
        category: 'Pages / Sections',
        label: 'Four pages',
        quote: 'Four pages: Home, About, Services, and Contact.',
        start: 0,
        end: 47,
        reason: 'Stated directly in the request.',
        topic: 'pages' as const,
        origin: 'model' as const,
      },
      {
        id: 'budget-1',
        status: 'confirmed' as const,
        category: 'Budget',
        label: 'Project budget',
        quote: null,
        evidence: [{ sourceId: 'request', exactText: 'Total budget is ₹40,000.', found: true }],
        start: 48,
        end: 72,
        reason: 'Stated directly in the request.',
        topic: 'budget' as const,
        origin: 'model' as const,
      },
      {
        id: 'feat-1',
        status: 'confirmed' as const,
        category: 'Features',
        label: 'Contact form',
        quote: 'Contact form.',
        start: 73,
        end: 86,
        reason: 'Stated directly in the request.',
        topic: 'features' as const,
        origin: 'model' as const,
      },
    ];

    const lockedScope = createNextScopeVersion({
      existingScope: undefined,
      items,
      includeWording: false,
      format: 'chat',
      includePending: false,
      now: 1735689600000,
    });
    assert.ok(lockedScope, 'Expected locked scope version to be created');
    const latest = lockedScope.versions[0];
    assert.equal(latest.clientConfirmedAt, null, 'Client confirmation must start unticked');

    const pagesItem = latest.items.find((i) => i.id === 'pages-1');
    const budgetItem = latest.items.find((i) => i.id === 'budget-1');
    const featItem = latest.items.find((i) => i.id === 'feat-1');
    assert.ok(pagesItem && budgetItem && featItem);

    assert.equal(
      getScopeItemDetailQuote(pagesItem),
      'Four pages: Home, About, Services, and Contact.'
    );
    assert.equal(getScopeItemDetailQuote(budgetItem), 'Total budget is ₹40,000.');
    assert.equal(getScopeItemDetailQuote(featItem), null, 'Redundant quote should not duplicate label');

    assert.ok(latest.message.includes('Home, About, Services, and Contact'));
    assert.ok(latest.message.includes('₹40,000'));

    const chatPreview = buildScopeMessageParts({
      items,
      lockedItems: latest.items,
      notAgreedTopics: latest.notAgreed,
      includeWording: false,
      format: 'chat',
    });
    assert.ok(chatPreview.body.includes('Home, About, Services, and Contact'));
    assert.ok(chatPreview.body.includes('₹40,000'));

    assert.equal(getItemScopeBadge(items[1], lockedScope), 'in-scope');
    assert.equal(hasChangesSinceLastLock(items, undefined, lockedScope), false);
    assert.ok(chatPreview.body.includes('- 4 pages: Home, Menu, About, Contact') || chatPreview.body.includes('- Four pages: Home, About, Services, and Contact.'));
    assert.ok(chatPreview.body.includes('- Total budget is ₹40,000.'));
  });

  await test('Must-fix #1: yoga studio vague words, split dates, and fake budget are enforced deterministically on model and fallback paths', async () => {
    const { buildPartialReview, postProcessReview } = await import('../server/rules.ts');
    const yogaText =
      'Build a modern website quickly for my yoga studio. Keep it simple, around 5 pages, launch by 15 March.';

    // Path A: rule-only fallback
    const fallback = buildPartialReview(yogaText);
    const fbBudget = fallback.items.filter((i) => i.topic === 'budget');
    assert.ok(fbBudget.every((i) => i.status === 'missing'), 'Budget must be Not mentioned on yoga prompt');
    assert.ok(
      fallback.items.some((i) => i.topic === 'pages' && i.status === 'unclear' && /around 5 pages/i.test(i.quote ?? '')),
      'Pages must be unclear with "around 5 pages"'
    );
    assert.ok(
      fallback.items.every((i) => i.topic !== 'pages' || i.status !== 'confirmed'),
      'Pages must never be Settled on yoga prompt'
    );
    assert.ok(
      fallback.items.some((i) => i.topic === 'timeline' && i.status === 'unclear' && /15 march/i.test(i.quote ?? '')),
      'Timeline must keep "15 March" as one unclear span'
    );
    assert.ok(
      fallback.items.every((i) => i.topic !== 'timeline' || i.status !== 'confirmed'),
      'Timeline must never be Settled without a year'
    );
    assert.ok(
      fallback.questions.some((q) => q.topic === 'timeline' && /year/i.test(q.text)),
      'Ask list must ask for the year on the launch date'
    );

    // Path B: simulate buggy model output (split "launch by 15" / "March", confirmed "around 5 pages", bogus budget)
    const processed = postProcessReview(yogaText, {
      items: [
        { status: 'confirmed', category: 'Structure', label: '5 pages', quote: 'around 5 pages', topic: 'pages', reason: 'ok' },
        { status: 'confirmed', category: 'Schedule', label: 'Launch by 15', quote: 'launch by 15', topic: 'timeline', reason: 'ok' },
        { status: 'unclear', category: 'Schedule', label: 'March', quote: 'March', topic: 'timeline', reason: 'no year' },
        { status: 'unclear', category: 'Budget', label: 'Around 5', quote: 'around 5', topic: 'budget', reason: 'approx' },
      ],
      questions: [],
      topics: [],
    });
    assert.ok(processed.items.filter((i) => i.topic === 'budget').every((i) => i.status === 'missing'));
    assert.ok(processed.items.filter((i) => i.topic === 'pages').every((i) => i.status !== 'confirmed'));
    assert.ok(processed.items.filter((i) => i.topic === 'timeline').every((i) => i.status !== 'confirmed'));
    assert.ok(processed.items.some((i) => i.topic === 'timeline' && /15 march/i.test(i.quote ?? '')));
    assert.ok(processed.questions.some((q) => q.topic === 'timeline' && /year/i.test(q.text)));
  });

  await test('Must-fix #4 & Should-fix #5/#6/#8: bakery assets ownership is Settled, Goal stays disjoint in Scope, labels align, and [unclear] is sanitized', async () => {
    const { buildPartialReview, postProcessReview } = await import('../server/rules.ts');
    const { buildScopeSnapshotData, resolveScopeDisplayLabel } = await import('../src/lib/scopeBuilder.ts');
    const bakeryText =
      'Hi, we need a website for our bakery Sweet Crumbs in Pune. It should have 4 pages: Home, Menu, About, Contact. Budget is ₹40,000. We want it modern and launched ASAP. We will send photos later.';

    const fb = buildPartialReview(bakeryText);
    const assetItems = fb.items.filter((i) => i.topic === 'assets');
    assert.ok(
      assetItems.some((i) => i.status === 'confirmed' && /we will send photos later/i.test(i.quote ?? '')),
      'Assets must be Settled with "We will send photos later"'
    );

    const asapItem = fb.items.find((i) => i.status === 'unclear' && /asap/i.test(i.quote ?? ''));
    assert.ok(asapItem, 'Expected ASAP unclear item');
    assert.equal(asapItem.evidenceLabel, 'uncertain', 'Unclear ASAP item must not be labelled Direct quote');

    // Simulate model wrongly marking assets unclear + putting Goal as both confirmed and unclear + raw [unclear] in question
    const model = postProcessReview(bakeryText, {
      items: [
        { status: 'confirmed', category: 'Goal', label: 'Website for Sweet Crumbs', quote: 'website for our bakery Sweet Crumbs', topic: 'goal', reason: 'ok' },
        { status: 'unclear', category: 'Goal', label: 'Modern look', quote: 'modern', topic: 'goal', reason: 'vague' },
        { status: 'confirmed', category: 'Structure', label: 'Four pages', quote: '4 pages: Home, Menu, About, Contact', topic: 'pages', reason: 'ok', evidenceType: 'direct_quote' },
        { status: 'confirmed', category: 'Budget', label: 'Project budget', quote: 'Budget is ₹40,000', topic: 'budget', reason: 'ok' },
        { status: 'unclear', category: 'Assets', label: 'Photos later', quote: 'We will send photos later', topic: 'assets', reason: 'no date' },
      ],
      questions: [
        {
          text: 'Which month corresponds to the target launch date of 18 [unclear] 2027?',
          priority: 1,
          topic: 'timeline',
          relatedLabels: [],
        },
      ],
      topics: [],
    });

    const pagesModel = model.items.find((i) => i.topic === 'pages');
    assert.ok(pagesModel);
    assert.equal(pagesModel.evidenceLabel, 'paraphrase');
    assert.equal(pagesModel.evidenceType, 'paraphrase', 'evidenceType must match UI evidenceLabel');

    assert.ok(model.items.some((i) => i.topic === 'assets' && i.status === 'confirmed'));
    assert.ok(
      !model.questions.some((q) => /\[unclear\]/i.test(q.text)),
      'Raw [unclear] placeholder must not appear in user-facing questions'
    );

    const snapshot = buildScopeSnapshotData(model.items, model.conflicts, []);
    const inScopeTopics = new Set(snapshot.lockedItems.map((i) => i.topic));
    const notAgreedSet = new Set(snapshot.notAgreedTopics);
    assert.ok(!inScopeTopics.has('goal') || !notAgreedSet.has('goal'), 'Goal must never appear in both lists');
    const lockedPages = snapshot.lockedItems.find((i) => i.topic === 'pages');
    const lockedBudget = snapshot.lockedItems.find((i) => i.topic === 'budget');
    assert.ok(lockedPages && lockedBudget);
    assert.ok(resolveScopeDisplayLabel(lockedPages).includes('Home, Menu, About, Contact'));
    assert.ok(resolveScopeDisplayLabel(lockedBudget).includes('₹40,000'));
  });

  await test('Must-fix #2 & Should-fix #10: answered questions are pruned on settle and same-budget extra work is flagged as changes', async () => {
    const { pruneResolvedQuestions } = await import('../src/lib/askBuilder.ts');
    const { postProcessScopeCheck } = await import('../server/rules.ts');

    const questions = [
      {
        id: 'q-hosting',
        text: 'Do you already have a domain and hosting account, or should those be set up?',
        priority: 2 as const,
        topic: 'hosting' as const,
        itemIds: ['missing-hosting'],
        selected: true,
      },
      {
        id: 'q-maint',
        text: 'Who will handle ongoing updates?',
        priority: 2 as const,
        topic: 'maintenance' as const,
        itemIds: ['missing-maint'],
        selected: true,
      },
    ];
    const itemsAfterReply = [
      {
        id: 'followup-hosting',
        status: 'confirmed' as const,
        category: 'Hosting',
        label: 'Already own sweetcrumbs.in on GoDaddy',
        quote: 'we already own sweetcrumbs.in on GoDaddy',
        start: 0,
        end: 40,
        reason: 'Answered in client reply.',
        topic: 'hosting' as const,
        origin: 'model' as const,
      },
      {
        id: 'missing-maint',
        status: 'missing' as const,
        category: 'Maintenance',
        label: 'Maintenance',
        quote: null,
        start: null,
        end: null,
        reason: 'Not mentioned.',
        topic: 'maintenance' as const,
        origin: 'rule' as const,
      },
    ];
    const pruned = pruneResolvedQuestions(questions, itemsAfterReply, new Set(['hosting']));
    assert.equal(pruned.length, 1);
    assert.equal(pruned[0].topic, 'maintenance');

    const scopeCheck = postProcessScopeCheck(
      'Can you also add a blog page? Same budget please.',
      [
        {
          id: 'budget-1',
          label: 'Budget is ₹40,000',
          topic: 'budget',
          quote: 'Budget is ₹40,000',
        },
      ],
      {
        items: [
          {
            ask: 'Add a blog page',
            quote: 'add a blog page',
            verdict: 'new',
            relatedItemId: null,
            reason: 'New page not in scope.',
          },
        ],
      }
    );
    assert.ok(
      scopeCheck.items.some((i) => i.verdict === 'changes' && i.topic === 'budget'),
      'Expected "Same budget please" to be flagged as a budget change'
    );
  });
} finally {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
}

console.log(`SUMMARY passed=${passed} failed=${failed}`);
if (failed > 0) process.exit(1);
