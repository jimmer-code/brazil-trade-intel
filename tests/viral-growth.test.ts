import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import { createBillingStore } from '../src/billing/store.ts';
import { createAppServer } from '../src/server.ts';

function signHex(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

async function startTestServer(overrides: {
  mianbaoduoWebhookSecret?: string;
  mianbaoduo?: { devKey?: string; urlKeyStarter?: string; urlKeyPro?: string };
  mianbaoduoFetch?: typeof globalThis.fetch;
  glamaClaimToken?: string;
  glamaKey?: string;
  sheetsRateLimitMax?: number;
  allowDryRunDelivery?: boolean;
  creemFetch?: typeof globalThis.fetch;
  deliveryWebhookUrl?: string;
  deliveryFetch?: typeof globalThis.fetch;
  now?: () => Date;
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'bti-viral-test-'));
  const dbPath = join(dir, 'billing.sqlite');

  const app = createAppServer({
    dbPath,
    creem: { apiKey: 'creem_test_key_viral' },
    creemWebhookSecret: 'whsec_creem_viral_test',
    mianbaoduoWebhookSecret: overrides.mianbaoduoWebhookSecret,
    mianbaoduo: overrides.mianbaoduo,
    mianbaoduoFetch: overrides.mianbaoduoFetch,
    glamaClaimToken: overrides.glamaClaimToken,
    glamaKey: overrides.glamaKey,
    allowDryRunDelivery: overrides.allowDryRunDelivery ?? true,
    env: {
      CREEM_PRODUCT_STARTER: 'prod_starter_viral',
      CREEM_PRODUCT_PRO: 'prod_pro_viral',
      CREEM_PRODUCT_SCALE: 'prod_scale_viral',
    },
    creemFetch: overrides.creemFetch,
    delivery: overrides.deliveryWebhookUrl ? { deliveryWebhookUrl: overrides.deliveryWebhookUrl } : {},
    deliveryFetch: overrides.deliveryFetch,
    sheetsRateLimitMax: overrides.sheetsRateLimitMax ?? 200,
    now: overrides.now,
  });

  await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    dbPath,
    store: app.store,
    async cleanup() {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

describe('viral growth & localized landing pages', () => {
  it('serves /pt, /cn, and /sheets with localized content and zero external CDN', async () => {
    const ctx = await startTestServer();
    try {
      const pt = await fetch(`${ctx.baseUrl}/pt`);
      assert.equal(pt.status, 200);
      assert.equal(pt.headers.get('x-content-type-options'), 'nosniff');
      const ptHtml = await pt.text();
      assert.ok(ptHtml.includes('lang="pt-BR"'));
      assert.ok(ptHtml.includes('Mercado Livre'));
      assert.ok(ptHtml.includes('Shopee'));
      assert.ok(ptHtml.includes('Lei 15.502/2026'));
      assert.ok(ptHtml.includes('Copiar link do diagnóstico'));
      assert.ok(!ptHtml.includes('https://cdn.'));

      const cn = await fetch(`${ctx.baseUrl}/cn`);
      assert.equal(cn.status, 200);
      const cnHtml = await cn.text();
      assert.ok(cnHtml.includes('lang="zh-CN"'));
      assert.ok(cnHtml.includes('¥139'));
      assert.ok(cnHtml.includes('¥349'));
      assert.ok(cnHtml.includes('面包多Pay'));
      assert.ok(cnHtml.includes('cn_starter_5k'));
      assert.ok(cnHtml.includes('复制可分享诊断链接'));
      assert.ok(!cnHtml.includes('https://cdn.'));

      const sheets = await fetch(`${ctx.baseUrl}/sheets`);
      assert.equal(sheets.status, 200);
      const sheetsHtml = await sheets.text();
      assert.ok(sheetsHtml.includes('BR_LANDED_COST'));
      assert.ok(sheetsHtml.includes('BR_CLIFF_ALERT'));
      assert.ok(sheetsHtml.includes('Copy Apps Script'));
      assert.ok(sheetsHtml.includes('https://br.acity.me/v1/sheets/calc'));
      assert.ok(!sheetsHtml.includes('https://cdn.'));
    } finally {
      await ctx.cleanup();
    }
  });

  it('renders dynamic OG tags and XSS-safe white-label brand (max 40 chars)', async () => {
    const ctx = await startTestServer();
    try {
      const xssBrand = '<script>alert(1)</script>LONG_BRAND_OVER_40_CHARS_123456';
      const qs = new URLSearchParams({
        fob: '25',
        freight: '5',
        uf: 'PA',
        ch: 'shopee_br',
        price: '85',
        ref: 'fwd_shenzhen_01',
        brand: xssBrand,
      });
      const res = await fetch(`${ctx.baseUrl}/?${qs.toString()}`);
      assert.equal(res.status, 200);
      const html = await res.text();

      // Dynamic OG reflects exact Lei 15.502/2026 PA 19% ICMS landed cost + Shopee R$80 cliff!
      assert.match(html, /<meta property="og:title" content="Lei 15\.502\/2026 Diagnosis: FOB \$25\.00 → \$37\.04 \(PA 19% ICMS\)/);
      assert.ok(html.includes('CLIFF ALERT: Crossed Shopee R$80 fee cliff'));
      assert.ok(html.includes('Copy Shareable Diagnosis Link'));
      assert.ok(html.includes('data-affiliate-ref="fwd_shenzhen_01"'));

      // Brand MUST be strictly HTML-escaped and truncated to 40 chars — zero unescaped <script>alert(1)</script>.
      assert.ok(!html.includes('<script>alert(1)</script>'));
      assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;LONG_BRAND_OVE'));
      assert.ok(!html.includes('LONG_BRAND_OVER_40_CHARS_123456'));
      assert.ok(html.includes('Powered for'));

      // Also works on /pt and /cn.
      const ptShare = await fetch(`${ctx.baseUrl}/pt?fob=60&freight=10&uf=SP&ch=mercadolivre&price=79&brand=AgenciaBR`);
      assert.equal(ptShare.status, 200);
      const ptHtml = await ptShare.text();
      assert.ok(ptHtml.includes('Diagnóstico Lei 15.502/2026'));
      assert.ok(ptHtml.includes('AgenciaBR'));

      const cnShare = await fetch(`${ctx.baseUrl}/cn?fob=25&freight=5&uf=PA&ch=shopee_br&price=85&brand=深圳货代`);
      assert.equal(cnShare.status, 200);
      const cnHtml = await cnShare.text();
      assert.ok(cnHtml.includes('巴西新税法测算：FOB $25.00'));
      assert.ok(cnHtml.includes('深圳货代'));
    } finally {
      await ctx.cleanup();
    }
  });

  it('forwards sanitized affiliate ref through POST /v1/checkout to Creem metadata.affiliate_ref', async () => {
    let seenMetadata: Record<string, unknown> | undefined;
    const ctx = await startTestServer({
      creemFetch: async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as { metadata?: Record<string, unknown> };
        seenMetadata = body.metadata;
        return new Response(
          JSON.stringify({ id: 'ch_aff_1', checkout_url: 'https://checkout.creem.io/test/ch_aff_1' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });
    try {
      const res = await fetch(`${ctx.baseUrl}/v1/checkout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          planCode: 'starter_credits',
          email: 'seller@example.com',
          ref: 'partner-br_2026',
        }),
      });
      assert.equal(res.status, 200);
      assert.deepEqual(seenMetadata, {
        plan_code: 'starter_credits',
        affiliate_ref: 'partner-br_2026',
      });

      // Invalid ref chars are stripped/omitted rather than injected.
      const res2 = await fetch(`${ctx.baseUrl}/v1/checkout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          planCode: 'starter_credits',
          email: 'seller2@example.com',
          ref: 'bad ref <script>',
        }),
      });
      assert.equal(res2.status, 200);
      assert.deepEqual(seenMetadata, { plan_code: 'starter_credits' });
    } finally {
      await ctx.cleanup();
    }
  });
});

describe('Google Sheets Trojan Horse endpoint', () => {
  it('enforces 50 free calls/month via SHA-256 email hash, returns CTA on #51, and allows API key bypass', async () => {
    const ctx = await startTestServer({ now: () => new Date('2026-06-15T12:00:00Z') });
    try {
      // Missing auth -> 401
      const noAuth = await fetch(`${ctx.baseUrl}/v1/sheets/calc`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fobUsd: 25, uf: 'PA', channel: 'shopee_br', retailPriceBrl: 85 }),
      });
      assert.equal(noAuth.status, 401);

      // Invalid payload -> 400 (does not burn quota)
      const badInput = await fetch(`${ctx.baseUrl}/v1/sheets/calc`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'Quota@Example.com', fobUsd: -5, uf: 'PA' }),
      });
      assert.equal(badInput.status, 400);

      // Burn all 50 free monthly calls.
      for (let i = 1; i <= 50; i++) {
        const res = await fetch(`${ctx.baseUrl}/v1/sheets/calc`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            email: i % 2 === 0 ? 'Quota@Example.com' : 'quota@example.com',
            fobUsd: 25,
            freightUsd: 5,
            uf: 'PA',
            channel: 'shopee_br',
            retailPriceBrl: 85,
          }),
        });
        assert.equal(res.status, 200);
        const body = (await res.json()) as Record<string, unknown>;
        assert.equal(body['ok'], true);
        assert.equal(body['callsUsed'], i);
        if (i === 1) {
          assert.equal(body['landedCostUsd'], 37.04);
          assert.equal(body['activeIcmsRatePct'], 19);
          assert.ok(String(body['cliffAlert']).includes('Shopee R$80'));
        }
      }

      // Call #51 MUST return HTTP 200 with clean upgrade cellMessage.
      const over = await fetch(`${ctx.baseUrl}/v1/sheets/calc`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'quota@example.com',
          fobUsd: 25,
          freightUsd: 5,
          uf: 'PA',
          channel: 'shopee_br',
          retailPriceBrl: 85,
        }),
      });
      assert.equal(over.status, 200);
      const overBody = (await over.json()) as Record<string, unknown>;
      assert.equal(overBody['ok'], false);
      assert.equal(overBody['quotaReached'], true);
      assert.equal(
        overBody['cellMessage'],
        'Quota reached (50/mo) - unlock 5,000 SKUs for $19 at https://br.acity.me/#pricing',
      );

      // Verify zero plaintext email in SQLite sheets_free_quota table!
      const rawDb = new DatabaseSync(ctx.dbPath, { readOnly: true });
      try {
        const rows = rawDb.prepare('SELECT email_hash, month_key, calls_used FROM sheets_free_quota').all() as Array<Record<string, unknown>>;
        assert.equal(rows.length, 1);
        const expectedHash = createHash('sha256').update('quota@example.com', 'utf8').digest('hex');
        assert.equal(rows[0]!['email_hash'], expectedHash);
        assert.equal(rows[0]!['month_key'], '2026-06');
        assert.equal(rows[0]!['calls_used'], 50);
        assert.ok(!JSON.stringify(rows).includes('quota@example.com'));
      } finally {
        rawDb.close();
      }

      // Valid paid API key bypasses free quota and deducts 1 credit atomically.
      const minted = ctx.store.processBillingEvent({
        eventId: 'evt_sheets_paid_1',
        eventType: 'checkout.completed',
        customerEmail: 'paid@example.com',
        planCode: 'starter_credits',
        orderId: 'ord_sheets_paid_1',
      });
      const paidRes = await fetch(`${ctx.baseUrl}/v1/sheets/calc`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          apiKey: minted.apiKey,
          email: 'quota@example.com',
          fobUsd: 25,
          freightUsd: 5,
          uf: 'SP',
          channel: 'mercadolivre',
          retailPriceBrl: 79,
        }),
      });
      assert.equal(paidRes.status, 200);
      assert.equal(paidRes.headers.get('x-credits-charged'), '1');
      assert.equal(paidRes.headers.get('x-credits-remaining'), '4999');
      const paidBody = (await paidRes.json()) as Record<string, unknown>;
      assert.equal(paidBody['ok'], true);
      assert.equal(paidBody['mode'], 'api_key');
      assert.equal(paidBody['creditsRemaining'], 4999);
    } finally {
      await ctx.cleanup();
    }
  });

  it('enforces IP sliding-window rate limit on /v1/sheets/calc', async () => {
    const ctx = await startTestServer({ sheetsRateLimitMax: 2 });
    try {
      const payload = { email: 'rl@example.com', fobUsd: 25, uf: 'SP' };
      const r1 = await fetch(`${ctx.baseUrl}/v1/sheets/calc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      const r2 = await fetch(`${ctx.baseUrl}/v1/sheets/calc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      const r3 = await fetch(`${ctx.baseUrl}/v1/sheets/calc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.equal(r3.status, 429);
      assert.ok(r3.headers.get('retry-after'));
    } finally {
      await ctx.cleanup();
    }
  });
});

describe('MianbaoduoPay RMB webhook adapter', () => {
  it('fails closed with 503 when secret is unset', async () => {
    const ctx = await startTestServer({ mianbaoduoWebhookSecret: '' });
    try {
      const res = await fetch(`${ctx.baseUrl}/webhooks/mianbaoduo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ order_id: 'mbd_001', product_code: 'cn_starter_5k', email: 'cn@example.com' }),
      });
      assert.equal(res.status, 503);
    } finally {
      await ctx.cleanup();
    }
  });

  it('verifies constant-time secret/HMAC, mints idempotently into unified ledger, and never leaks plaintext key', async () => {
    const secret = 'mbd_test_secret_12345';
    const delivered: Array<Record<string, unknown>> = [];
    const ctx = await startTestServer({
      mianbaoduoWebhookSecret: secret,
      deliveryWebhookUrl: 'https://hooks.example.com/deliver',
      deliveryFetch: async (_url, init) => {
        delivered.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response('ok', { status: 200 });
      },
    });
    try {
      const starterPayload = JSON.stringify({
        order_id: 'ORD_RMB_001',
        product_code: 'cn_starter_5k',
        email: 'seller-cn@example.com',
        amount_cents: 13900,
      });

      // Bad token -> 401
      const badRes = await fetch(`${ctx.baseUrl}/webhooks/mianbaoduo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-mianbaoduo-token': 'wrong' },
        body: starterPayload,
      });
      assert.equal(badRes.status, 401);

      // Valid HMAC signature -> mints 5,000 credits via exact same SQLite ledger
      const sig = signHex(starterPayload, secret);
      const okStarter = await fetch(`${ctx.baseUrl}/webhooks/mianbaoduo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-mianbaoduo-signature': sig },
        body: starterPayload,
      });
      assert.equal(okStarter.status, 200);
      const body1 = (await okStarter.json()) as Record<string, unknown>;
      assert.equal(body1['action'], 'minted');
      assert.equal(body1['creditsRemaining'], 5000);
      assert.equal(body1['apiKey'], undefined);
      assert.equal(delivered.length, 1);
      const mintedStarterKey = String(delivered[0]!['apiKey']);
      assert.match(mintedStarterKey, /^bti_live_[0-9a-f]{32}$/);
      assert.ok(!JSON.stringify(body1).includes(mintedStarterKey));

      // Duplicate order_id -> idempotent duplicate (no double mint)
      const dupStarter = await fetch(`${ctx.baseUrl}/webhooks/mianbaoduo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-mianbaoduo-token': secret },
        body: starterPayload,
      });
      assert.equal(dupStarter.status, 200);
      const dupBody = (await dupStarter.json()) as Record<string, unknown>;
      assert.equal(dupBody['idempotent'], true);
      assert.equal(dupBody['action'], 'duplicate');
      assert.equal(delivered.length, 1);

      // Pro RMB order (cn_pro_25k) via Bearer token -> mints 25,000 credits!
      const proPayload = JSON.stringify({
        order_id: 'ORD_RMB_002',
        product_code: 'cn_pro_25k',
        email: 'pro-cn@example.com',
        amount_cents: 34900,
      });
      const okPro = await fetch(`${ctx.baseUrl}/webhooks/mianbaoduo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
        body: proPayload,
      });
      assert.equal(okPro.status, 200);
      const proBody = (await okPro.json()) as Record<string, unknown>;
      assert.equal(proBody['action'], 'minted');
      assert.equal(proBody['creditsRemaining'], 25000);
      assert.equal(proBody['apiKey'], undefined);
      assert.equal(delivered.length, 2);
      assert.equal(ctx.store.getStats().activeKeys, 2);
      assert.equal(ctx.store.getStats().pendingDeliveries, 0);
    } finally {
      await ctx.cleanup();
    }
  });
});

describe('billing store refund dedup & outbox cleanup', () => {
  it('deduplicates manual refund resends by refund_id even when event_id differs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bti-refund-dedup-'));
    const store = createBillingStore({
      dbPath: join(dir, 'billing.sqlite'),
      env: { CREEM_PRODUCT_PRO: 'prod_pro' },
    });
    try {
      const m1 = store.processBillingEvent({
        eventId: 'evt_sub_m1',
        eventType: 'subscription.paid',
        customerEmail: 'sub@example.com',
        planCode: 'pro_monthly',
        subscriptionId: 'sub_dedup',
        transactionId: 'tx_m1',
        orderAmountCents: 4900,
      });
      const m2 = store.processBillingEvent({
        eventId: 'evt_sub_m2',
        eventType: 'subscription.paid',
        planCode: 'pro_monthly',
        subscriptionId: 'sub_dedup',
        transactionId: 'tx_m2',
        orderAmountCents: 4900,
      });
      assert.equal(m1.creditsRemaining, 25000);
      assert.equal(m2.creditsRemaining, 50000);

      const ref1 = store.processBillingEvent({
        eventId: 'evt_ref_original',
        eventType: 'refund.created',
        refundId: 'ref_same_123',
        subscriptionId: 'sub_dedup',
        transactionAmountPaidCents: 4900,
        refundAmountCents: 4900,
      });
      assert.equal(ref1.action, 'refunded_cycle');
      assert.equal(ref1.creditsRemaining, 25000);

      // Manual resend with DIFFERENT eventId but SAME refundId -> MUST NOT double-deduct!
      const refResend = store.processBillingEvent({
        eventId: 'evt_ref_manual_resend',
        eventType: 'refund.created',
        refundId: 'ref_same_123',
        subscriptionId: 'sub_dedup',
        transactionAmountPaidCents: 4900,
        refundAmountCents: 4900,
      });
      assert.equal(refResend.idempotent, true);
      assert.equal(refResend.action, 'duplicate');
      const inspected = store.inspectApiKey(m1.apiKey!);
      assert.equal(inspected.ok, true);
      if (inspected.ok) assert.equal(inspected.creditsRemaining, 25000);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('clears pending/failed delivery_outbox rows on reissueKeyByOrderId and full refund', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bti-outbox-clear-'));
    const store = createBillingStore({
      dbPath: join(dir, 'billing.sqlite'),
      env: { CREEM_PRODUCT_STARTER: 'prod_starter' },
    });
    try {
      // Order 1: delivery failed -> operator reissues -> pendingDeliveries drops to 0.
      store.processBillingEvent({
        eventId: 'evt_outbox_1',
        eventType: 'checkout.completed',
        customerEmail: 'op1@example.com',
        planCode: 'starter_credits',
        orderId: 'ord_reissue_1',
      });
      store.updateDeliveryStatus('evt_outbox_1', { status: 'failed', provider: 'resend', lastError: 'HTTP 500' });
      assert.equal(store.getStats().pendingDeliveries, 1);

      const reissued = store.reissueKeyByOrderId('ord_reissue_1');
      assert.equal(reissued.ok, true);
      assert.equal(store.getStats().pendingDeliveries, 0);

      // Order 2: delivery stuck pending -> full refund -> pendingDeliveries drops to 0.
      store.processBillingEvent({
        eventId: 'evt_outbox_2',
        eventType: 'checkout.completed',
        customerEmail: 'op2@example.com',
        planCode: 'starter_credits',
        orderId: 'ord_refund_2',
        orderAmountCents: 1900,
      });
      assert.equal(store.getStats().pendingDeliveries, 1);

      const refunded = store.processBillingEvent({
        eventId: 'evt_ref_2',
        eventType: 'refund.created',
        orderId: 'ord_refund_2',
        refundAmountCents: 1900,
      });
      assert.equal(refunded.action, 'revoked');
      assert.equal(store.getStats().pendingDeliveries, 0);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('n8n community node bundle', () => {
  it('ships valid package.json and importable workflow blueprint', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../integrations/n8n-nodes-brazil-trade/package.json', import.meta.url), 'utf8'),
    ) as { name: string; n8n: { nodes: string[]; credentials: string[] } };
    assert.equal(pkg.name, 'n8n-nodes-brazil-trade');
    assert.equal(pkg.n8n.nodes.length, 1);
    assert.equal(pkg.n8n.credentials.length, 1);

    const wfRaw = readFileSync(
      new URL('../integrations/n8n-nodes-brazil-trade/workflows/auto-reprice-br-ptax-cliff.json', import.meta.url),
      'utf8',
    );
    const wf = JSON.parse(wfRaw) as { nodes: unknown[]; connections: Record<string, unknown> };
    assert.ok(wf.nodes.length >= 5);
    assert.ok(wfRaw.includes('https://br.acity.me/v1/landed-cost'));
  });
});

describe('Glama ownership claim & official Mianbaoduo order-detail verification', () => {
  it('serves /.well-known/glama.json and /mcp/.well-known/glama.json only when GLAMA_CLAIM_TOKEN is configured', async () => {
    const unsetCtx = await startTestServer({ glamaClaimToken: '' });
    try {
      const r1 = await fetch(`${unsetCtx.baseUrl}/.well-known/glama.json`);
      const r2 = await fetch(`${unsetCtx.baseUrl}/mcp/.well-known/glama.json`);
      assert.equal(r1.status, 404);
      assert.equal(r2.status, 404);
    } finally {
      await unsetCtx.cleanup();
    }

    const setCtx = await startTestServer({ glamaClaimToken: 'glama_claim_test_token_123' });
    try {
      for (const p of ['/.well-known/glama.json', '/mcp/.well-known/glama.json']) {
        const res = await fetch(`${setCtx.baseUrl}${p}`);
        assert.equal(res.status, 200);
        const body = (await res.json()) as Record<string, unknown>;
        assert.equal(body['$schema'], 'https://glama.ai/mcp/schemas/connector.json');
        assert.equal(body['claim'], 'glama_claim_test_token_123');
      }
    } finally {
      await setCtx.cleanup();
    }
  });

  it('supports /v1/cn/checkout, server-verified official mbd.pub callback, and /v1/cn/claim', async () => {
    const delivered: Array<Record<string, unknown>> = [];
    const seenTokens: string[] = [];
    const ctx = await startTestServer({
      mianbaoduo: {
        devKey: 'mbd_dev_token_xyz',
        urlKeyStarter: 'YZStarterKey',
        urlKeyPro: 'YZProKey',
      },
      deliveryWebhookUrl: 'https://hooks.example.com/deliver',
      deliveryFetch: async (_url, init) => {
        delivered.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response('ok', { status: 200 });
      },
      mianbaoduoFetch: async (url, init) => {
        const headers = init?.headers as Record<string, string>;
        seenTokens.push(headers['x-token'] ?? '');
        const u = String(url);
        if (u.includes('order_id=mbd_fake_unpaid')) {
          return new Response(JSON.stringify({
            code: 200,
            result: { orderid: 'mbd_fake_unpaid', state: 'cancel', urlkey: 'YZStarterKey', orderamount: 139 },
          }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return new Response(JSON.stringify({
          code: 200,
          result: { orderid: 'mbd_real_001', state: 'success', urlkey: 'YZStarterKey', orderamount: 139, payway: 'alipay' },
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      },
    });

    try {
      // 1. Create pending CN checkout
      const coRes = await fetch(`${ctx.baseUrl}/v1/cn/checkout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'buyer-cn@example.com', sku: 'cn_starter_5k' }),
      });
      assert.equal(coRes.status, 200);
      const coBody = (await coRes.json()) as { checkoutUrl: string; outOrderId: string };
      assert.ok(coBody.checkoutUrl.startsWith('https://mbd.pub/o/bread/YZStarterKey?out_order_id=bticn_'));

      // 2. Spoofed unpaid official callback is rejected after server-side verification
      const spoofRes = await fetch(`${ctx.baseUrl}/webhooks/mianbaoduo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          order_id: 'mbd_fake_unpaid',
          out_order_id: coBody.outOrderId,
          product_url_key: 'YZStarterKey',
          amount: 139,
          state: 1,
        }),
      });
      assert.equal(spoofRes.status, 400);
      assert.equal(delivered.length, 0);

      // 3. Real official unsigned callback verified via x.mbd.pub/api/order-detail mints key
      const realRes = await fetch(`${ctx.baseUrl}/webhooks/mianbaoduo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          order_id: 'mbd_real_001',
          out_order_id: coBody.outOrderId,
          product_url_key: 'YZStarterKey',
          amount: 139,
          state: 1,
        }),
      });
      assert.equal(realRes.status, 200);
      const realBody = (await realRes.json()) as Record<string, unknown>;
      assert.equal(realBody['action'], 'minted');
      assert.equal(realBody['creditsRemaining'], 5000);
      assert.equal('apiKey' in realBody, false);
      assert.equal(delivered.length, 1);
      assert.equal(delivered[0]!['customerEmail'], 'buyer-cn@example.com');
      assert.ok(seenTokens.every(t => t === 'mbd_dev_token_xyz'));

      // 4. Self-serve /v1/cn/claim on the same order is idempotent (no double mint)
      const claimRes = await fetch(`${ctx.baseUrl}/v1/cn/claim`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId: 'mbd_real_001', email: 'buyer-cn@example.com' }),
      });
      assert.equal(claimRes.status, 200);
      const claimBody = (await claimRes.json()) as Record<string, unknown>;
      assert.equal(claimBody['idempotent'], true);
      assert.equal(claimBody['creditsRemaining'], 5000);
      assert.equal(delivered.length, 1);
    } finally {
      await ctx.cleanup();
    }
  });

  it('enforces Glama Router X-Glama-Key paywall with isError:true while keeping x-api-key and SEO routes working', async () => {
    const ctx = await startTestServer({ glamaKey: 'glama_test_secret_999' });
    try {
      // SEO & protocol polish routes
      const robots = await fetch(`${ctx.baseUrl}/robots.txt`);
      assert.equal(robots.status, 200);
      assert.ok((await robots.text()).includes('Sitemap:'));

      const sitemap = await fetch(`${ctx.baseUrl}/sitemap.xml`);
      assert.equal(sitemap.status, 200);
      assert.ok((await sitemap.text()).includes('<urlset'));

      const fav = await fetch(`${ctx.baseUrl}/favicon.ico`);
      assert.equal(fav.status, 200);

      const getMcp = await fetch(`${ctx.baseUrl}/mcp`);
      assert.equal(getMcp.status, 405);
      assert.equal(getMcp.headers.get('allow'), 'POST, OPTIONS');

      const rpcBody = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'calculate_brazil_landed_cost',
          arguments: { fobUsd: 25, freightUsd: 5, destinationUf: 'SP', usdBrlRate: 5.5 },
        },
      });

      // Missing X-Glama-Key -> JSON-RPC 200 with isError:true & Glama Router purchase URL
      const noKeyRes = await fetch(`${ctx.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: rpcBody,
      });
      assert.equal(noKeyRes.status, 200);
      const noKeyJson = (await noKeyRes.json()) as { result: { isError: boolean; content: Array<{ text: string }> } };
      assert.equal(noKeyJson.result.isError, true);
      assert.ok(noKeyJson.result.content[0]!.text.includes('https://glama.ai/router/sellers/brazil-trade-intel/tools/calculate_brazil_landed_cost'));

      // Wrong X-Glama-Key -> isError:true
      const badKeyRes = await fetch(`${ctx.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-glama-key': 'wrong_key' },
        body: rpcBody,
      });
      assert.equal(badKeyRes.status, 200);
      const badKeyJson = (await badKeyRes.json()) as { result: { isError: boolean } };
      assert.equal(badKeyJson.result.isError, true);

      // Valid X-Glama-Key -> succeeds with isError:false and X-Billing-Provider: glama-router
      const okRes = await fetch(`${ctx.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-glama-key': 'glama_test_secret_999' },
        body: rpcBody,
      });
      assert.equal(okRes.status, 200);
      assert.equal(okRes.headers.get('x-billing-provider'), 'glama-router');
      const okJson = (await okRes.json()) as { result: { isError: boolean; structuredContent: { landedCost: { activeLandedCostUsd: number } } } };
      assert.equal(okJson.result.isError, false);
      assert.ok(okJson.result.structuredContent.landedCost.activeLandedCostUsd > 0);
    } finally {
      await ctx.cleanup();
    }
  });
});
