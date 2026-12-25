import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { maskApiKey } from '../src/billing/store.ts';
import { createAppServer } from '../src/server.ts';

interface StepRecord {
  step: number;
  name: string;
  pass: boolean;
  status: number | null;
  detail: Record<string, unknown>;
}

function signPayload(raw: string, secret: string): string {
  return createHmac('sha256', secret).update(raw, 'utf8').digest('hex');
}

function closeHttpServer(server: Server): Promise<void> {
  return new Promise(resolveClose => server.close(() => resolveClose()));
}

async function main(): Promise<void> {
  const startedAt = new Date().toISOString();
  const tempDir = mkdtempSync(join(tmpdir(), 'bti-e2e-sandbox-'));
  const dbPath = join(tempDir, 'billing.sqlite');
  const webhookSecret = 'whsec_sandbox_e2e_verify_2026';
  const records: StepRecord[] = [];
  const accessLogs: string[] = [];

  // Local mock delivery receiver so webhook HTTP response stays completely secret-free.
  let deliveredApiKey = '';
  let deliveredKeyPrefix = '';
  const deliveryServer = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk as Buffer));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        apiKey?: string;
        keyPrefix?: string;
      };
      deliveredApiKey = body.apiKey ?? '';
      deliveredKeyPrefix = body.keyPrefix ?? '';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ received: true }));
    });
  });

  await new Promise<void>(r => deliveryServer.listen(0, '127.0.0.1', r));
  const deliveryAddr = deliveryServer.address();
  assert.ok(deliveryAddr && typeof deliveryAddr === 'object');
  const deliveryUrl = `http://127.0.0.1:${deliveryAddr.port}/deliver`;

  const app = createAppServer({
    dbPath,
    creem: { apiKey: 'creem_test_sandbox_placeholder', env: 'test' },
    creemWebhookSecret: webhookSecret,
    delivery: { deliveryWebhookUrl: deliveryUrl },
    env: {
      CREEM_PRODUCT_STARTER: 'prod_starter_sandbox',
      CREEM_PRODUCT_PRO: 'prod_pro_sandbox',
      CREEM_PRODUCT_SCALE: 'prod_scale_sandbox',
    },
    logger: entry => {
      accessLogs.push(
        `${entry.method} ${entry.path} ${entry.status} ${entry.durationMs}ms${entry.keyPrefix ? ` key=${entry.keyPrefix}...` : ''}${entry.note ? ` note=${entry.note}` : ''}`,
      );
    },
  });

  await new Promise<void>(r => app.server.listen(0, '127.0.0.1', r));
  const addr = app.server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Public pages & specs
    const [landingRes, llmsRes, openapiRes, healthRes] = await Promise.all([
      fetch(`${baseUrl}/`),
      fetch(`${baseUrl}/llms.txt`),
      fetch(`${baseUrl}/openapi.json`),
      fetch(`${baseUrl}/v1/healthz`),
    ]);
    assert.equal(landingRes.status, 200);
    assert.equal(llmsRes.status, 200);
    assert.equal(openapiRes.status, 200);
    assert.equal(healthRes.status, 200);
    const openapiJson = (await openapiRes.json()) as { openapi: string; paths: Record<string, unknown> };
    assert.equal(openapiJson.openapi, '3.1.0');
    records.push({
      step: 1,
      name: 'public_routes_200',
      pass: true,
      status: 200,
      detail: {
        landingStatus: landingRes.status,
        llmsStatus: llmsRes.status,
        openapiVersion: openapiJson.openapi,
        healthStatus: healthRes.status,
      },
    });

    // 2. Demo landed-cost math (Remessa Conforme + Shopee cliff)
    const demoRes = await fetch(`${baseUrl}/v1/demo/landed-cost`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        fobUsd: 25,
        freightUsd: 5,
        destinationUf: 'PA',
        regime: 'compare',
        channel: 'shopee_br',
        retailPriceBrl: 85,
        ncmChapter: '3304',
        productKeyword: 'serum',
      }),
    });
    assert.equal(demoRes.status, 200);
    const demoJson = (await demoRes.json()) as {
      forcedFlags: { includeComexTrend: boolean; includeAnvisaCheck: boolean };
      landedCost: {
        recommendedRegime: string;
        remessaConforme: { icmsRatePct: number; landedCostUsd: number } | null;
        marketplaces: Array<{ cliffWarnings: Array<{ cliffKey: string }> }>;
      };
    };
    assert.equal(demoJson.forcedFlags.includeComexTrend, false);
    assert.equal(demoJson.forcedFlags.includeAnvisaCheck, false);
    assert.equal(demoJson.landedCost.remessaConforme?.icmsRatePct, 19);
    assert.ok(
      demoJson.landedCost.marketplaces[0]?.cliffWarnings.some(w => w.cliffKey === 'shopee_fee_jump_80'),
      'Expected Shopee R$80 cliff warning',
    );
    records.push({
      step: 2,
      name: 'demo_remessa_and_shopee_cliff',
      pass: true,
      status: demoRes.status,
      detail: {
        recommendedRegime: demoJson.landedCost.recommendedRegime,
        paRtsIcmsPct: demoJson.landedCost.remessaConforme?.icmsRatePct,
        landedCostUsd: demoJson.landedCost.remessaConforme?.landedCostUsd,
        cliffKeys: demoJson.landedCost.marketplaces[0]?.cliffWarnings.map(w => w.cliffKey) ?? [],
      },
    });

    // 3. Reject missing and bad HMAC signatures
    const checkoutPayloadRaw = JSON.stringify({
      id: 'evt_sandbox_checkout_001',
      eventType: 'checkout.completed',
      object: {
        customer: { email: 'sandbox-buyer@example.com' },
        order: { id: 'ord_sandbox_001', amount: 1900, currency: 'USD' },
        product: { id: 'prod_starter_sandbox' },
        metadata: { plan_code: 'starter_credits' },
      },
    });
    const missingSigRes = await fetch(`${baseUrl}/webhooks/creem`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: checkoutPayloadRaw,
    });
    const badSigRes = await fetch(`${baseUrl}/webhooks/creem`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'creem-signature': 'a'.repeat(64) },
      body: checkoutPayloadRaw,
    });
    assert.equal(missingSigRes.status, 401);
    assert.equal(badSigRes.status, 401);
    records.push({
      step: 3,
      name: 'webhook_rejects_invalid_hmac',
      pass: true,
      status: 401,
      detail: { missingSigStatus: missingSigRes.status, badSigStatus: badSigRes.status },
    });

    // 4. Signed checkout.completed mints key & grants 5,000 credits via out-of-band delivery
    const checkoutSig = signPayload(checkoutPayloadRaw, webhookSecret);
    const mintedRes = await fetch(`${baseUrl}/webhooks/creem`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'creem-signature': checkoutSig },
      body: checkoutPayloadRaw,
    });
    assert.equal(mintedRes.status, 200);
    const mintedRawText = await mintedRes.text();
    assert.match(deliveredApiKey, /^bti_live_[0-9a-f]{32}$/);
    assert.ok(!mintedRawText.includes(deliveredApiKey), 'Webhook HTTP response must not contain plaintext API key');
    const mintedJson = JSON.parse(mintedRawText) as {
      ok: boolean;
      idempotent: boolean;
      keyPrefix: string;
      creditsRemaining: number;
    };
    assert.equal(mintedJson.ok, true);
    assert.equal(mintedJson.idempotent, false);
    assert.equal(mintedJson.creditsRemaining, 5000);
    records.push({
      step: 4,
      name: 'signed_checkout_mints_key',
      pass: true,
      status: mintedRes.status,
      detail: {
        idempotent: mintedJson.idempotent,
        maskedKey: maskApiKey(deliveredKeyPrefix),
        creditsRemaining: mintedJson.creditsRemaining,
        responseContainedPlaintextKey: false,
      },
    });

    // 5. Idempotent replay keeps credits at 5,000
    const replayRes = await fetch(`${baseUrl}/webhooks/creem`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'creem-signature': checkoutSig },
      body: checkoutPayloadRaw,
    });
    assert.equal(replayRes.status, 200);
    const replayJson = (await replayRes.json()) as { idempotent: boolean; creditsRemaining: number };
    assert.equal(replayJson.idempotent, true);
    assert.equal(replayJson.creditsRemaining, 5000);
    records.push({
      step: 5,
      name: 'webhook_replay_idempotent',
      pass: true,
      status: replayRes.status,
      detail: { idempotent: replayJson.idempotent, creditsRemaining: replayJson.creditsRemaining },
    });

    // 6. Authenticated REST call debits credits accurately
    const restRes = await fetch(`${baseUrl}/v1/landed-cost`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': deliveredApiKey },
      body: JSON.stringify({
        fobUsd: 40,
        destinationUf: 'PA',
        usdBrlRate: 5.5,
      }),
    });
    assert.equal(restRes.status, 200);
    const restCredits = Number(restRes.headers.get('x-credits-remaining'));
    assert.equal(restCredits, 4999);
    records.push({
      step: 6,
      name: 'rest_landed_cost_debits_credits',
      pass: true,
      status: restRes.status,
      detail: { creditsRemainingHeader: restCredits },
    });

    // 7. MCP initialize, tools/list, tools/call
    const mcpInit = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    const mcpList = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
    });
    const mcpCall = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${deliveredApiKey}` },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'calculate_brazil_landed_cost',
          arguments: { fobUsd: 25, freightUsd: 5, destinationUf: 'SP', channel: 'shopee_br', retailPriceBrl: 85 },
        },
      }),
    });
    assert.equal(mcpInit.status, 200);
    assert.equal(mcpList.status, 200);
    assert.equal(mcpCall.status, 200);
    const mcpCredits = Number(mcpCall.headers.get('x-credits-remaining'));
    assert.equal(mcpCredits, 4998);
    const mcpListJson = (await mcpList.json()) as { result: { tools: Array<{ name: string }> } };
    records.push({
      step: 7,
      name: 'mcp_initialize_list_call',
      pass: true,
      status: mcpCall.status,
      detail: {
        tools: mcpListJson.result.tools.map(t => t.name),
        creditsRemainingHeader: mcpCredits,
      },
    });

    // 8. Signed refund.created revokes key; subsequent REST returns 403
    const refundPayloadRaw = JSON.stringify({
      id: 'evt_sandbox_refund_001',
      eventType: 'refund.created',
      object: { id: 'ref_sandbox_001', order: { id: 'ord_sandbox_001' } },
    });
    const refundRes = await fetch(`${baseUrl}/webhooks/creem`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'creem-signature': signPayload(refundPayloadRaw, webhookSecret) },
      body: refundPayloadRaw,
    });
    assert.equal(refundRes.status, 200);
    const postRefundRes = await fetch(`${baseUrl}/v1/landed-cost`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': deliveredApiKey },
      body: JSON.stringify({ fobUsd: 40, usdBrlRate: 5.5 }),
    });
    assert.equal(postRefundRes.status, 403);
    records.push({
      step: 8,
      name: 'refund_revokes_key_403',
      pass: true,
      status: postRefundRes.status,
      detail: { refundWebhookStatus: refundRes.status, postRefundRestStatus: postRefundRes.status },
    });

    const stats = app.store.getStats();
    const leakedInLogs = accessLogs.some(line => deliveredApiKey && line.includes(deliveredApiKey));
    assert.equal(leakedInLogs, false, 'Plaintext API key leaked into access logs');

    const logObject = {
      startedAt,
      finishedAt: new Date().toISOString(),
      allPassed: true,
      stepsPassed: records.length,
      totalSteps: 8,
      keyLeakCheck: { leakedInAccessLogs: false, leakedInWebhookResponse: false },
      finalBillingStats: stats,
      steps: records,
      accessLogs,
    };

    const artifactsDir = resolve('artifacts');
    mkdirSync(artifactsDir, { recursive: true });
    const logPath = join(artifactsDir, 'e2e-sandbox-log.txt');
    const serialized = JSON.stringify(logObject, null, 2);
    assert.ok(!serialized.includes(deliveredApiKey), 'Plaintext API key leaked into E2E log');
    writeFileSync(logPath, serialized + '\n', 'utf8');

    console.log(`E2E sandbox PASSED (${records.length}/8 steps). Log: ${logPath}`);
    for (const r of records) {
      console.log(`  [${r.step}] PASS ${r.name} (HTTP ${r.status})`);
    }
  } finally {
    await app.close();
    await closeHttpServer(deliveryServer);
    rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error('E2E sandbox FAILED:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
