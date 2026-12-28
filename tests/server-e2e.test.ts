import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { createHttpClient } from '../src/connectors/http.ts';
import { createAppServer } from '../src/server.ts';

function sign(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

function rawTcpRequest(port: number, raw: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: '127.0.0.1', port }, () => {
      socket.write(raw);
    });
    let out = '';
    socket.on('data', chunk => {
      out += chunk.toString('utf8');
    });
    socket.on('end', () => resolve(out));
    socket.on('error', reject);
  });
}

async function startTestServer(overrides: {
  demoRateLimitMax?: number;
  checkoutRateLimitMax?: number;
  webhookSecret?: string;
  adminToken?: string;
  allowDryRunDelivery?: boolean;
  publicBaseUrl?: string;
  http?: ReturnType<typeof createHttpClient>;
  creemFetch?: typeof globalThis.fetch;
  deliveryFetch?: typeof globalThis.fetch;
  deliveryWebhookUrl?: string;
  now?: () => Date;
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'bti-server-e2e-'));
  const dbPath = join(dir, 'billing.sqlite');
  const webhookSecret = overrides.webhookSecret ?? 'whsec_server_test_secret';

  const app = createAppServer({
    dbPath,
    creem: { apiKey: 'creem_test_key_123' },
    creemWebhookSecret: webhookSecret,
    adminToken: overrides.adminToken,
    allowDryRunDelivery: overrides.allowDryRunDelivery,
    publicBaseUrl: overrides.publicBaseUrl,
    http: overrides.http,
    env: {
      CREEM_PRODUCT_STARTER: 'prod_starter_test',
      CREEM_PRODUCT_PRO: 'prod_pro_test',
      CREEM_PRODUCT_SCALE: 'prod_scale_test',
    },
    creemFetch: overrides.creemFetch,
    delivery: overrides.deliveryWebhookUrl ? { deliveryWebhookUrl: overrides.deliveryWebhookUrl } : {},
    deliveryFetch: overrides.deliveryFetch,
    now: overrides.now,
    demoRateLimitMax: overrides.demoRateLimitMax,
    checkoutRateLimitMax: overrides.checkoutRateLimitMax,
  });

  await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    port: addr.port,
    store: app.store,
    webhookSecret,
    async cleanup() {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

describe('commercial HTTP + MCP server', () => {
  it('serves landing page, llms.txt, openapi.json, and healthz with security headers', async () => {
    const ctx = await startTestServer();
    try {
      const landing = await fetch(`${ctx.baseUrl}/`);
      assert.equal(landing.status, 200);
      assert.equal(landing.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(landing.headers.get('referrer-policy'), 'no-referrer');
      const html = await landing.text();
      assert.ok(html.includes('Brazil Trade Intel'));
      assert.ok(html.includes('$19'));
      assert.ok(html.includes('$49'));
      assert.ok(html.includes('$149'));
      assert.ok(html.includes('Official public Brazil trade &amp; tax reference API; no PII, no personal data resale.'));
      assert.ok(!html.includes('https://cdn.'));

      const llms = await fetch(`${ctx.baseUrl}/llms.txt`);
      assert.equal(llms.status, 200);
      const llmsText = await llms.text();
      assert.ok(llmsText.includes('starter_credits'));
      assert.ok(llmsText.includes('Remessa Conforme'));

      const openapi = await fetch(`${ctx.baseUrl}/openapi.json`);
      assert.equal(openapi.status, 200);
      const spec = (await openapi.json()) as { openapi: string; paths: Record<string, unknown> };
      assert.equal(spec.openapi, '3.1.0');
      assert.ok('/v1/landed-cost' in spec.paths);
      assert.ok('/v1/checkout' in spec.paths);
      assert.ok('/v1/healthz' in spec.paths);
      assert.ok('/mcp' in spec.paths);

      const health = await fetch(`${ctx.baseUrl}/v1/healthz`);
      assert.equal(health.status, 200);
      const healthBody = (await health.json()) as Record<string, unknown>;
      assert.deepEqual(Object.keys(healthBody).sort(), ['dbOk', 'status', 'uptimeSec', 'version']);
      assert.equal(healthBody['status'], 'ok');
      assert.equal(healthBody['dbOk'], true);

      // /v1/admin/stats returns 404 when ADMIN_TOKEN is unset.
      const adminUnset = await fetch(`${ctx.baseUrl}/v1/admin/stats`);
      assert.equal(adminUnset.status, 404);
    } finally {
      await ctx.cleanup();
    }
  });

  it('protects /v1/admin/stats with Bearer ADMIN_TOKEN and keeps malformed TCP GET // from crashing', async () => {
    const ctx = await startTestServer({ adminToken: 'secret-admin-tok' });
    try {
      const noTok = await fetch(`${ctx.baseUrl}/v1/admin/stats`);
      assert.equal(noTok.status, 401);
      const badTok = await fetch(`${ctx.baseUrl}/v1/admin/stats`, {
        headers: { authorization: 'Bearer wrong' },
      });
      assert.equal(badTok.status, 401);
      const goodTok = await fetch(`${ctx.baseUrl}/v1/admin/stats`, {
        headers: { authorization: 'Bearer secret-admin-tok' },
      });
      assert.equal(goodTok.status, 200);
      const stats = (await goodTok.json()) as { activeKeys: number; pendingDeliveries: number };
      assert.equal(stats.activeKeys, 0);
      assert.equal(stats.pendingDeliveries, 0);

      const badUrlResp = await rawTcpRequest(
        ctx.port,
        'GET // HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n',
      );
      assert.match(badUrlResp, /^HTTP\/1\.1 400\b/);

      const followUp = await fetch(`${ctx.baseUrl}/v1/healthz`);
      assert.equal(followUp.status, 200);
    } finally {
      await ctx.cleanup();
    }
  });

  it('fails closed with 503 when delivery provider is unconfigured and handles 502 retry key rotation', async () => {
    const unconfigured = await startTestServer({});
    try {
      const raw = JSON.stringify({
        id: 'evt_no_provider',
        eventType: 'checkout.completed',
        object: {
          customer: { email: 'buyer@acme.com' },
          order: { id: 'ord_no_prov', amount: 1900, currency: 'USD' },
          product: { id: 'prod_starter_test' },
          metadata: { plan_code: 'starter_credits' },
        },
      });
      const res = await fetch(`${unconfigured.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': sign(raw, unconfigured.webhookSecret) },
        body: raw,
      });
      assert.equal(res.status, 503);
      assert.equal(unconfigured.store.getStats().activeKeys, 0);
    } finally {
      await unconfigured.cleanup();
    }

    let attempt = 0;
    const delivered: string[] = [];
    const flaky = await startTestServer({
      deliveryWebhookUrl: 'https://mock-delivery.local/key',
      deliveryFetch: async (_url, init) => {
        attempt++;
        const parsed = JSON.parse(String(init?.body)) as { apiKey: string };
        delivered.push(parsed.apiKey);
        if (attempt === 1) return new Response('boom', { status: 500 });
        return new Response('ok', { status: 200 });
      },
    });
    try {
      const raw = JSON.stringify({
        id: 'evt_flaky_1',
        eventType: 'checkout.completed',
        object: {
          customer: { email: 'flaky@acme.com' },
          order: { id: 'ord_flaky_1', amount: 1900, currency: 'USD' },
          product: { id: 'prod_starter_test' },
          metadata: { plan_code: 'starter_credits' },
        },
      });
      const sig = sign(raw, flaky.webhookSecret);

      const first = await fetch(`${flaky.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': sig },
        body: raw,
      });
      assert.equal(first.status, 502);
      assert.equal(flaky.store.getStats().pendingDeliveries, 1);

      const retry = await fetch(`${flaky.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': sig },
        body: raw,
      });
      assert.equal(retry.status, 200);
      const retryJson = (await retry.json()) as { action: string; creditsRemaining: number };
      assert.equal(retryJson.action, 'redelivery_rotated');
      assert.equal(retryJson.creditsRemaining, 1000);
      assert.notEqual(delivered[0], delivered[1]);
      assert.equal(flaky.store.inspectApiKey(delivered[0]).ok, false);
      assert.equal(flaky.store.inspectApiKey(delivered[1]).ok, true);
      assert.equal(flaky.store.getStats().pendingDeliveries, 0);

      const secondReplay = await fetch(`${flaky.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': sig },
        body: raw,
      });
      assert.equal(secondReplay.status, 200);
      const secondJson = (await secondReplay.json()) as { idempotent: boolean };
      assert.equal(secondJson.idempotent, true);
    } finally {
      await flaky.cleanup();
    }

    // HIGH 2: duplicate event_id while outbox is fresh pending (< 30s) returns 503 delivery_in_progress;
    // once stale (>= 30s), rotates key hash atomically without adding credits and re-delivers.
    let clockMs = Date.parse('2026-06-01T12:00:00.000Z');
    const staleDelivered: string[] = [];
    const pendingCtx = await startTestServer({
      now: () => new Date(clockMs),
      deliveryWebhookUrl: 'https://mock-delivery.local/key',
      deliveryFetch: async (_url, init) => {
        const parsed = JSON.parse(String(init?.body)) as { apiKey: string };
        staleDelivered.push(parsed.apiKey);
        return new Response('ok', { status: 200 });
      },
    });
    try {
      const raw = JSON.stringify({
        id: 'evt_pending_1',
        eventType: 'checkout.completed',
        object: {
          customer: { email: 'pending@acme.com' },
          order: { id: 'ord_pending_1', amount: 1900, currency: 'USD' },
          product: { id: 'prod_starter_test' },
          metadata: { plan_code: 'starter_credits' },
        },
      });
      const sig = sign(raw, pendingCtx.webhookSecret);

      // Simulate an in-flight delivery created at T=0 with outbox status still 'pending'.
      const firstMinted = pendingCtx.store.processBillingEvent({
        eventId: 'evt_pending_1',
        eventType: 'checkout.completed',
        customerEmail: 'pending@acme.com',
        planCode: 'starter_credits',
        orderId: 'ord_pending_1',
        orderAmountCents: 1900,
      });
      const originalKey = firstMinted.apiKey!;

      // Fresh pending (10s later) -> MUST return 503 delivery_in_progress (NOT 200 duplicate).
      clockMs += 10_000;
      const freshRetry = await fetch(`${pendingCtx.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': sig },
        body: raw,
      });
      assert.equal(freshRetry.status, 503);
      const freshJson = (await freshRetry.json()) as { ok: boolean; error: string };
      assert.equal(freshJson.ok, false);
      assert.equal(freshJson.error, 'delivery_in_progress');
      assert.equal(staleDelivered.length, 0);

      // Stale pending (35s after T=0) -> rotates key hash without adding credits and delivers!
      clockMs += 25_000;
      const staleRetry = await fetch(`${pendingCtx.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': sig },
        body: raw,
      });
      assert.equal(staleRetry.status, 200);
      const staleJson = (await staleRetry.json()) as { action: string; creditsRemaining: number };
      assert.equal(staleJson.action, 'redelivery_rotated');
      assert.equal(staleJson.creditsRemaining, 1000);
      assert.equal(staleDelivered.length, 1);
      assert.notEqual(staleDelivered[0], originalKey);
      assert.equal(pendingCtx.store.inspectApiKey(originalKey).ok, false);
      assert.equal(pendingCtx.store.inspectApiKey(staleDelivered[0]).ok, true);
      assert.equal(pendingCtx.store.getStats().totalCreditsGranted, 1000);
      assert.equal(pendingCtx.store.getStats().pendingDeliveries, 0);
    } finally {
      await pendingCtx.cleanup();
    }
  });

  it('pre-checks max required credits before upstream calls, validates checkout origin/rate limit, and avoids fake FX override in MCP', async () => {
    let upstreamHits = 0;
    const ctx = await startTestServer({
      checkoutRateLimitMax: 2,
      publicBaseUrl: 'https://api.braziltradeintel.com',
      http: createHttpClient({
        fetchImpl: async () => {
          upstreamHits++;
          return new Response('forbidden', { status: 403 });
        },
      }),
      creemFetch: async () =>
        new Response(
          JSON.stringify({ id: 'ch_ok', checkout_url: 'https://checkout.creem.io/test/ch_ok' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      allowDryRunDelivery: true,
    });
    try {
      // Cross-origin successUrl rejected with 400
      const crossOrigin = await fetch(`${ctx.baseUrl}/v1/checkout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          planCode: 'starter_credits',
          email: 'buyer@acme.com',
          successUrl: 'https://evil.example/steal',
        }),
      });
      assert.equal(crossOrigin.status, 400);

      // Valid checkout #2 hits rate limit on #3
      const okCo = await fetch(`${ctx.baseUrl}/v1/checkout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          planCode: 'starter_credits',
          email: 'buyer@acme.com',
          successUrl: 'https://api.braziltradeintel.com/thanks',
        }),
      });
      assert.equal(okCo.status, 200);
      const limitedCo = await fetch(`${ctx.baseUrl}/v1/checkout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ planCode: 'starter_credits', email: 'buyer@acme.com' }),
      });
      assert.equal(limitedCo.status, 429);

      // Mint key and drain down to 2 credits
      const minted = ctx.store.processBillingEvent({
        eventId: 'evt_precheck_1',
        eventType: 'checkout.completed',
        customerEmail: 'pre@acme.com',
        planCode: 'starter_credits',
        orderId: 'ord_precheck_1',
      });
      const key = minted.apiKey!;
      ctx.store.consumeCredits(key, 998, 'drain');

      // Request with cep + ncmChapter + productKeyword needs up to 4 credits -> 402 BEFORE upstream calls
      const hitsBefore = upstreamHits;
      const precheckFail = await fetch(`${ctx.baseUrl}/v1/landed-cost`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key },
        body: JSON.stringify({
          fobUsd: 40,
          cep: '66010-000',
          ncmChapter: '3304',
          productKeyword: 'serum',
        }),
      });
      assert.equal(precheckFail.status, 402);
      assert.equal(upstreamHits, hitsBefore);

      // MCP calculate_brazil_landed_cost does NOT inject caller_override FX when omitted
      const mcpRes = await fetch(`${ctx.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 9,
          method: 'tools/call',
          params: {
            name: 'calculate_brazil_landed_cost',
            arguments: { fobUsd: 40, destinationUf: 'SP' },
          },
        }),
      });
      assert.equal(mcpRes.status, 200);
      const mcpJson = (await mcpRes.json()) as {
        result: { structuredContent: { fx: { usdBrlSource: string; status: string }; billableEvents: number } };
      };
      assert.notEqual(mcpJson.result.structuredContent.fx.usdBrlSource, 'caller_override');
      assert.equal(mcpJson.result.structuredContent.fx.status, 'fallback');
      assert.equal(mcpJson.result.structuredContent.billableEvents, 1);
    } finally {
      await ctx.cleanup();
    }
  });

  it('rate limits /v1/demo/landed-cost and forces scraper flags off', async () => {
    const ctx = await startTestServer({ demoRateLimitMax: 2 });
    try {
      const reqBody = JSON.stringify({
        fobUsd: 25,
        freightUsd: 5,
        destinationUf: 'SP',
        channel: 'shopee_br',
        retailPriceBrl: 85,
        ncmChapter: '3304',
        productKeyword: 'serum',
        cep: '01310100',
      });

      const r1 = await fetch(`${ctx.baseUrl}/v1/demo/landed-cost`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: reqBody,
      });
      assert.equal(r1.status, 200);
      const data = (await r1.json()) as {
        demo: boolean;
        forcedFlags: { includeComexTrend: boolean; includeAnvisaCheck: boolean };
        comexTrend: unknown;
        anvisaBarrier: unknown;
        routing: unknown;
        landedCost: { marketplaces: Array<{ cliffWarnings: Array<{ cliffKey: string }> }> };
      };
      assert.equal(data.demo, true);
      assert.deepEqual(data.forcedFlags, { includeComexTrend: false, includeAnvisaCheck: false });
      assert.equal(data.comexTrend, null);
      assert.equal(data.anvisaBarrier, null);
      assert.equal(data.routing, null);
      assert.ok(data.landedCost.marketplaces[0]?.cliffWarnings.some(w => w.cliffKey === 'shopee_fee_jump_80'));

      const r2 = await fetch(`${ctx.baseUrl}/v1/demo/landed-cost`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: reqBody,
      });
      assert.equal(r2.status, 200);

      const r3 = await fetch(`${ctx.baseUrl}/v1/demo/landed-cost`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: reqBody,
      });
      assert.equal(r3.status, 429);
    } finally {
      await ctx.cleanup();
    }
  });

  it('runs full Creem checkout -> signed webhook -> idempotent replay -> REST/MCP debit -> refund revocation', async () => {
    let deliveredKey = '';
    const ctx = await startTestServer({
      deliveryWebhookUrl: 'https://mock-delivery.local/key',
      creemFetch: async () =>
        new Response(
          JSON.stringify({ id: 'ch_123', checkout_url: 'https://checkout.creem.io/test/ch_123' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      deliveryFetch: async (_url, init) => {
        const parsed = JSON.parse(String(init?.body)) as { apiKey: string };
        deliveredKey = parsed.apiKey;
        return new Response('ok', { status: 200 });
      },
    });

    try {
      // 1. Checkout session
      const checkoutRes = await fetch(`${ctx.baseUrl}/v1/checkout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ planCode: 'starter_credits', email: 'buyer@acme.com' }),
      });
      assert.equal(checkoutRes.status, 200);
      const checkout = (await checkoutRes.json()) as { checkoutId: string; mode: string };
      assert.equal(checkout.checkoutId, 'ch_123');
      assert.equal(checkout.mode, 'test');

      // 2. Webhook rejects missing/bad signature with 401
      const eventRaw = JSON.stringify({
        id: 'evt_checkout_e2e_1',
        eventType: 'checkout.completed',
        object: {
          customer: { email: 'buyer@acme.com' },
          order: { id: 'ord_e2e_1', amount: 1900, currency: 'USD' },
          product: { id: 'prod_starter_test' },
          metadata: { plan_code: 'starter_credits' },
        },
      });
      const badSigRes = await fetch(`${ctx.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': '0'.repeat(64) },
        body: eventRaw,
      });
      assert.equal(badSigRes.status, 401);

      // 3. Oversized webhook body (>256KB) rejected with 413
      const hugeRes = await fetch(`${ctx.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: 'x'.repeat(260 * 1024),
      });
      assert.equal(hugeRes.status, 413);

      // 4. Signed webhook mints key and NEVER returns plaintext key in HTTP response
      const goodSig = sign(eventRaw, ctx.webhookSecret);
      const whRes = await fetch(`${ctx.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': goodSig },
        body: eventRaw,
      });
      assert.equal(whRes.status, 200);
      const whText = await whRes.text();
      assert.match(deliveredKey, /^bti_live_[0-9a-f]{32}$/);
      assert.ok(!whText.includes(deliveredKey));
      const whJson = JSON.parse(whText) as { ok: boolean; idempotent: boolean; creditsRemaining: number };
      assert.equal(whJson.ok, true);
      assert.equal(whJson.idempotent, false);
      assert.equal(whJson.creditsRemaining, 1000);

      // 5. Replay same event_id -> idempotent: true, credits unchanged
      const replayRes = await fetch(`${ctx.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': goodSig },
        body: eventRaw,
      });
      assert.equal(replayRes.status, 200);
      const replayJson = (await replayRes.json()) as { idempotent: boolean; creditsRemaining: number };
      assert.equal(replayJson.idempotent, true);
      assert.equal(replayJson.creditsRemaining, 1000);

      // 6. Invalid payload returns 400 WITHOUT burning credits
      const invalidReq = await fetch(`${ctx.baseUrl}/v1/landed-cost`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': deliveredKey },
        body: JSON.stringify({ fobUsd: -10 }),
      });
      assert.equal(invalidReq.status, 400);

      // 7. Valid REST call debits 1 credit (explicit usdBrlRate)
      const restOk = await fetch(`${ctx.baseUrl}/v1/landed-cost`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${deliveredKey}` },
        body: JSON.stringify({ fobUsd: 40, destinationUf: 'PA', usdBrlRate: 5.5 }),
      });
      assert.equal(restOk.status, 200);
      assert.equal(restOk.headers.get('x-credits-remaining'), '999');

      // 8. MCP initialize & tools/list succeed without auth; tools/call debits 1 credit
      const mcpInit = await fetch(`${ctx.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      });
      assert.equal(mcpInit.status, 200);

      const mcpList = await fetch(`${ctx.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      });
      assert.equal(mcpList.status, 200);
      const listJson = (await mcpList.json()) as { result: { tools: Array<{ name: string }> } };
      assert.equal(listJson.result.tools.length, 2);

      const mcpNoAuth = await fetch(`${ctx.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'calculate_brazil_landed_cost', arguments: { fobUsd: 30 } },
        }),
      });
      assert.equal(mcpNoAuth.status, 401);

      const mcpCall = await fetch(`${ctx.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': deliveredKey },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: { name: 'calculate_brazil_landed_cost', arguments: { fobUsd: 30, destinationUf: 'SP', usdBrlRate: 5.5 } },
        }),
      });
      assert.equal(mcpCall.status, 200);
      assert.equal(mcpCall.headers.get('x-credits-remaining'), '998');

      // 9. Signed refund.created revokes key -> subsequent REST call returns 403
      const refundRaw = JSON.stringify({
        id: 'evt_refund_e2e_1',
        eventType: 'refund.created',
        object: { id: 'ref_1', order: { id: 'ord_e2e_1' } },
      });
      const refundRes = await fetch(`${ctx.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': sign(refundRaw, ctx.webhookSecret) },
        body: refundRaw,
      });
      assert.equal(refundRes.status, 200);

      const revokedRes = await fetch(`${ctx.baseUrl}/v1/landed-cost`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': deliveredKey },
        body: JSON.stringify({ fobUsd: 40, usdBrlRate: 5.5 }),
      });
      assert.equal(revokedRes.status, 403);
    } finally {
      await ctx.cleanup();
    }
  });
});

describe('public demo daily paywall', () => {
  it('allows 5 free demo calculations per day per IP and returns demo_daily_limit_reached on #6', async () => {
    const ctx = await startTestServer({ demoRateLimitMax: 20 });
    try {
      for (let i = 1; i <= 5; i++) {
        const res = await fetch(`${ctx.baseUrl}/v1/demo/landed-cost`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ fobUsd: 30, freightUsd: 5, destinationUf: 'SP', channel: 'shopee_br', retailPriceBrl: 199 }),
        });
        assert.equal(res.status, 200);
        assert.equal(res.headers.get('x-demo-remaining'), String(5 - i));
      }
      const blocked = await fetch(`${ctx.baseUrl}/v1/demo/landed-cost`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fobUsd: 30, freightUsd: 5, destinationUf: 'SP', channel: 'shopee_br', retailPriceBrl: 199 }),
      });
      assert.equal(blocked.status, 429);
      const body = (await blocked.json()) as Record<string, unknown>;
      assert.equal(body['error'], 'demo_daily_limit_reached');
      assert.equal(body['remaining'], 0);
      assert.equal(blocked.headers.get('x-demo-remaining'), '0');
    } finally {
      await ctx.cleanup();
    }
  });
});
