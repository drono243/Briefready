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
  });
} finally {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
}

console.log(`SUMMARY passed=${passed} failed=${failed}`);
if (failed > 0) process.exit(1);
