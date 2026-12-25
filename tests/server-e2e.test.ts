import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { createAppServer } from '../src/server.ts';

function sign(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

async function startTestServer(overrides: {
  demoRateLimitMax?: number;
  webhookSecret?: string;
  creemFetch?: typeof globalThis.fetch;
  deliveryFetch?: typeof globalThis.fetch;
  deliveryWebhookUrl?: string;
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'bti-server-e2e-'));
  const dbPath = join(dir, 'billing.sqlite');
  const webhookSecret = overrides.webhookSecret ?? 'whsec_server_test_secret';

  const app = createAppServer({
    dbPath,
    creem: { apiKey: 'creem_test_key_123' },
    creemWebhookSecret: webhookSecret,
    env: {
      CREEM_PRODUCT_STARTER: 'prod_starter_test',
      CREEM_PRODUCT_PRO: 'prod_pro_test',
      CREEM_PRODUCT_SCALE: 'prod_scale_test',
    },
    creemFetch: overrides.creemFetch,
    delivery: overrides.deliveryWebhookUrl ? { deliveryWebhookUrl: overrides.deliveryWebhookUrl } : {},
    deliveryFetch: overrides.deliveryFetch,
    demoRateLimitMax: overrides.demoRateLimitMax,
  });

  await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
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
      const healthBody = (await health.json()) as { ok: boolean; billing: { activeKeys: number } };
      assert.equal(healthBody.ok, true);
      assert.equal(healthBody.billing.activeKeys, 0);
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
      assert.equal(whJson.creditsRemaining, 5000);

      // 5. Replay same event_id -> idempotent: true, credits unchanged
      const replayRes = await fetch(`${ctx.baseUrl}/webhooks/creem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'creem-signature': goodSig },
        body: eventRaw,
      });
      assert.equal(replayRes.status, 200);
      const replayJson = (await replayRes.json()) as { idempotent: boolean; creditsRemaining: number };
      assert.equal(replayJson.idempotent, true);
      assert.equal(replayJson.creditsRemaining, 5000);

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
      assert.equal(restOk.headers.get('x-credits-remaining'), '4999');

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
          params: { name: 'calculate_brazil_landed_cost', arguments: { fobUsd: 30, destinationUf: 'SP' } },
        }),
      });
      assert.equal(mcpCall.status, 200);
      assert.equal(mcpCall.headers.get('x-credits-remaining'), '4998');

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
