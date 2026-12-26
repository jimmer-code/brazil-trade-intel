import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { checkAnvisaCosmeticsBarrier } from '../src/connectors/anvisa.ts';
import { fetchComexNcmTrend } from '../src/connectors/comex-stat.ts';
import { createHttpClient } from '../src/connectors/http.ts';
import { createAppServer } from '../src/server.ts';
import {
  DEFAULT_SISCOMEX_FEE_BRL,
  DEFAULT_USD_BRL_FALLBACK,
  REMESSA_CONFORME_ICMS_PCT,
  STATE_FECP_PCT,
  STATE_INTERNAL_ICMS_PCT,
  calculateFormalImport,
  calculateMarketplaceMargin,
  computeDifalPct,
  evaluateLandedCost,
  getStateFreightReference,
  parseLandedCostRequest,
} from '../src/tax-engine.ts';
import { renderLlmsTxt, renderLocalizedLandingHtml, renderOpenApiSpec } from '../src/web/landing.ts';
import { renderSeoPageHtml } from '../src/web/seo-pages.ts';
import { renderSheetsHtml } from '../src/web/sheets.ts';

async function startTempServer() {
  const dir = mkdtempSync(join(tmpdir(), 'bti-qa-reg-'));
  const dbPath = join(dir, 'billing.sqlite');
  const app = createAppServer({ dbPath, logger: () => {} });
  await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const port = (app.server.address() as AddressInfo).port;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    async cleanup() {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

describe('QA Audit 14-item regressions', () => {
  it('[HIGH-1] binds .cn-checkout-form and #cn-claim-form listeners exactly once on /cn', () => {
    const html = renderLocalizedLandingHtml('cn', {}, { cnMianbaoduoEnabled: true });
    const checkoutMatches = html.match(/querySelectorAll\('\.cn-checkout-form'\)/g) ?? [];
    const claimMatches = html.match(/getElementById\('cn-claim-form'\)/g) ?? [];
    assert.equal(checkoutMatches.length, 1);
    assert.equal(claimMatches.length, 1);
  });

  it('[HIGH-2] sets Amapa (AP) RTS ICMS to 17% and reflects 17% RTS on /pt/icms/ap', () => {
    assert.equal(REMESSA_CONFORME_ICMS_PCT.AP, 17);
    const apHtml = renderSeoPageHtml('/pt/icms/ap', 'https://br.acity.me');
    assert.ok(apHtml);
    assert.ok(apHtml.includes('17% RTS'));
    assert.ok(!apHtml.includes('18% RTS'));
  });

  it('[HIGH-3] prices Mercado Livre full/coleta/agencia with 2026 baseline shipping tiers and supports shippingCostBrl override', () => {
    const baseOpts = {
      tiktokShippingProgram: true,
      mercadoLivrePlan: 'classico' as const,
      mercadoLivreFulfillment: 'full' as const,
      amazonPlan: 'professional' as const,
    };

    // < R$19 capped at 50% of price
    const low = calculateMarketplaceMargin({
      channel: 'mercadolivre',
      landedCostBrl: 5,
      usdBrlRate: DEFAULT_USD_BRL_FALLBACK,
      options: { ...baseOpts, retailPriceBrl: 12 },
    });
    assert.equal(low.shippingProgramFeeBrl, 6); // 50% of R$12

    // R$19–78.99 baseline R$7.50
    const mid = calculateMarketplaceMargin({
      channel: 'mercadolivre',
      landedCostBrl: 30,
      usdBrlRate: DEFAULT_USD_BRL_FALLBACK,
      options: { ...baseOpts, retailPriceBrl: 60 },
    });
    assert.equal(mid.shippingProgramFeeBrl, 7.5);
    assert.equal(mid.totalMarketplaceFeesBrl, 14.7); // 12% of 60 (7.2) + 7.5

    // >= R$79 mandatory free shipping baseline R$16.00
    const high = calculateMarketplaceMargin({
      channel: 'mercadolivre',
      landedCostBrl: 100,
      usdBrlRate: DEFAULT_USD_BRL_FALLBACK,
      options: { ...baseOpts, retailPriceBrl: 159 },
    });
    assert.equal(high.shippingProgramFeeBrl, 16);
    assert.ok(high.breakEvenRetailPriceBrl !== null && high.breakEvenRetailPriceBrl > 130);
    assert.ok(high.notes.some(n => n.includes('shippingCostBrl')));
    assert.ok(high.notes.every(n => !n.includes('use R$0 fixed fee')));

    // Custom shippingCostBrl override
    const parsed = parseLandedCostRequest({
      fobUsd: 12,
      freightUsd: 5,
      destinationUf: 'RJ',
      channel: 'mercadolivre',
      retailPriceBrl: 159,
      shippingCostBrl: 22.5,
    });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    const evalRes = evaluateLandedCost(parsed.value, DEFAULT_USD_BRL_FALLBACK);
    assert.equal(evalRes.marketplaces[0]?.shippingProgramFeeBrl, 22.5);

    // /sheets preview matches engine dynamically for Phone case · ML
    const parsedSample = parseLandedCostRequest({
      fobUsd: 12,
      freightUsd: 5,
      destinationUf: 'RJ',
      channel: 'mercadolivre',
      retailPriceBrl: 159,
      usdBrlRate: DEFAULT_USD_BRL_FALLBACK,
    });
    assert.equal(parsedSample.ok, true);
    if (!parsedSample.ok) return;
    const sampleEval = evaluateLandedCost(parsedSample.value, DEFAULT_USD_BRL_FALLBACK);
    const sheetsHtml = renderSheetsHtml();
    assert.ok(sheetsHtml.includes(`Margin ${sampleEval.marketplaces[0]!.netMarginPct!.toFixed(1)}%`));
  });

  it('[HIGH-4 & MEDIUM-6] handles CORS/CORP on public routes, keeps sensitive routes same-origin, and fixes MCP JSON-RPC codes', async () => {
    const ctx = await startTempServer();
    try {
      // OPTIONS preflight on /mcp and public API/discovery routes -> 204 + CORS + cross-origin
      for (const route of ['/mcp', '/v1/demo/landed-cost', '/v1/landed-cost', '/v1/sheets/calc', '/.well-known/mcp.json', '/openapi.json', '/llms.txt', '/ai.txt']) {
        const opt = await fetch(`${ctx.baseUrl}${route}`, {
          method: 'OPTIONS',
          headers: {
            origin: 'https://claude.ai',
            'access-control-request-method': 'POST',
          },
        });
        assert.equal(opt.status, 204, `OPTIONS ${route} must return 204`);
        assert.equal(opt.headers.get('access-control-allow-origin'), '*');
        assert.equal(opt.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');
        assert.ok(opt.headers.get('access-control-allow-headers')?.includes('Mcp-Session-Id'));
        assert.ok(opt.headers.get('access-control-expose-headers')?.includes('X-Credits-Remaining'));
        assert.equal(opt.headers.get('cross-origin-resource-policy'), 'cross-origin');
      }

      // Sensitive routes remain same-origin with no ACAO
      for (const route of ['/v1/admin/stats', '/v1/checkout', '/v1/cn/checkout', '/v1/cn/claim', '/webhooks/creem']) {
        const res = await fetch(`${ctx.baseUrl}${route}`, { method: 'OPTIONS' });
        assert.equal(res.headers.get('access-control-allow-origin'), null, `${route} must not expose ACAO`);
        assert.equal(res.headers.get('cross-origin-resource-policy'), 'same-origin');
      }

      // GET /mcp -> 405 with Allow: POST, OPTIONS + CORS
      const getMcp = await fetch(`${ctx.baseUrl}/mcp`);
      assert.equal(getMcp.status, 405);
      assert.equal(getMcp.headers.get('allow'), 'POST, OPTIONS');
      assert.equal(getMcp.headers.get('access-control-allow-origin'), '*');
      assert.equal(getMcp.headers.get('cross-origin-resource-policy'), 'cross-origin');

      // [MEDIUM-6] Unknown MCP method -> HTTP 200 with JSON-RPC -32601
      const unknownMethod = await fetch(`${ctx.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'resources/list' }),
      });
      assert.equal(unknownMethod.status, 200);
      const unknownBody = (await unknownMethod.json()) as { id: number; error: { code: number } };
      assert.equal(unknownBody.id, 9);
      assert.equal(unknownBody.error.code, -32601);

      // [MEDIUM-6] Any notification without id -> HTTP 202 empty body
      const notifCancelled = await fetch(`${ctx.baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } }),
      });
      assert.equal(notifCancelled.status, 202);
      assert.equal(await notifCancelled.text(), '');
    } finally {
      await ctx.cleanup();
    }
  });

  it('[MEDIUM-1] includes mandatory FECP/FECOEP for RJ (22%) and SE (20%) in engine and SEO pages', () => {
    assert.equal(STATE_FECP_PCT.RJ, 2);
    assert.equal(STATE_FECP_PCT.SE, 1);
    assert.equal(STATE_FECP_PCT.SP, 0);
    assert.equal(STATE_INTERNAL_ICMS_PCT.RJ, 22);
    assert.equal(STATE_INTERNAL_ICMS_PCT.SE, 20);
    assert.equal(getStateFreightReference('RJ').baseInternalIcmsPct, 20);
    assert.equal(getStateFreightReference('SE').baseInternalIcmsPct, 19);
    assert.equal(computeDifalPct('SP', 'RJ', 'imported'), 18);
    assert.equal(computeDifalPct('SP', 'SE', 'imported'), 16);

    const rjHtml = renderSeoPageHtml('/pt/icms/rj', 'https://br.acity.me');
    const seHtml = renderSeoPageHtml('/pt/icms/se', 'https://br.acity.me');
    assert.ok(rjHtml && rjHtml.includes('20% + 2% FECP = 22%'));
    assert.ok(seHtml && seHtml.includes('19% + 1% FECOEP = 20%'));
  });

  it('[MEDIUM-2] uses official BRL 154.23 default Taxa Siscomex converted at live FX while honoring siscomexFeeUsd override', () => {
    assert.equal(DEFAULT_SISCOMEX_FEE_BRL, 154.23);
    const fx = 5.68;
    const defaultFormal = calculateFormalImport({
      customsValueUsd: 500,
      destinationUf: 'SP',
      usdBrlRate: fx,
    });
    assert.equal(defaultFormal.siscomexFeePerShipmentBrl, 154.23);
    assert.equal(defaultFormal.siscomexFeePerShipmentUsd, Math.round((154.23 / fx) * 100) / 100);

    const overridden = calculateFormalImport({
      customsValueUsd: 500,
      destinationUf: 'SP',
      usdBrlRate: fx,
      options: { siscomexFeeUsd: 40 },
    });
    assert.equal(overridden.siscomexFeePerShipmentUsd, 40);
    assert.equal(overridden.siscomexFeePerShipmentBrl, Math.round(40 * fx * 100) / 100);
  });

  it('[MEDIUM-3 & MEDIUM-4] renders Formal ICMS in OG/JS when Formal wins and shows shippingProgramFeeBrl in #res-fees', () => {
    // Formal wins for FOB $500 + freight $20 to MA (23% Formal ICMS vs 17% RTS ICMS)
    const ogHtml = renderLocalizedLandingHtml('en', {
      fob: 500,
      freight: 20,
      uf: 'MA',
      ch: 'shopee_br',
      price: 4999,
    });
    assert.ok(ogHtml.includes('MA 23% ICMS'), 'OG title should show MA 23% Formal ICMS');
    assert.ok(!ogHtml.includes('MA 17% ICMS'), 'OG title must not show RTS 17% when Formal wins');
    assert.ok(ogHtml.includes('formalIcmsNote'));
    assert.ok(ogHtml.includes('shippingProgramFeeBrl'));

    const seoHtml = renderSeoPageHtml('/pt/calculadora-remessa-conforme-2026', 'https://br.acity.me');
    assert.ok(seoHtml);
    assert.ok(seoHtml.includes('formalIcmsNote'));
    assert.ok(seoHtml.includes('shippingProgramFeeBrl'));
  });

  it('[MEDIUM-5] fetches Comex Stat months concurrently instead of sequentially', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const http = createHttpClient({
      fetchImpl: async (_input, init) => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise(resolve => setTimeout(resolve, 15));
        inFlight--;
        const body = JSON.parse(String(init?.body)) as { period: { from: string } };
        const [y, m] = body.period.from.split('-');
        return new Response(
          JSON.stringify({ data: { list: [{ coNcm: '33049990', year: Number(y), monthNumber: Number(m), metricFOB: 1000 }] } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });

    const trend = await fetchComexNcmTrend(http, '3304', { now: () => new Date('2026-12-20T00:00:00Z') });
    assert.equal(trend.status, 'ok');
    assert.ok(maxInFlight >= 2, `Expected concurrent Comex requests, saw maxInFlight=${maxInFlight}`);
  });

  it('[LOW-1] documents /v1/demo/landed-cost, /v1/cn/checkout, and /v1/cn/claim in OpenAPI and llms.txt', () => {
    const spec = renderOpenApiSpec('https://br.acity.me') as { paths: Record<string, unknown> };
    assert.ok('/v1/demo/landed-cost' in spec.paths);
    assert.ok('/v1/cn/checkout' in spec.paths);
    assert.ok('/v1/cn/claim' in spec.paths);

    const llms = renderLlmsTxt('https://br.acity.me');
    assert.ok(llms.includes('/v1/demo/landed-cost'));
    assert.ok(llms.includes('/v1/cn/checkout'));
    assert.ok(llms.includes('/v1/cn/claim'));
  });

  it('[LOW-2] emits anvisa_prefix_sample_only and applies RDC 907/2024 Grau 2 rule fallback on CSV miss', async () => {
    const csv = [
      'NU_PROCESSO;NO_PRODUTO;NU_CNPJ_EMPRESA;NO_RAZAO_SOCIAL_EMPRESA;DT_VENCIMENTO;ST_SITUACAO_PRODUTO;NU_REGISTRO;DS_TIPO_PETICAO;ST_REGISTRADO;DT_ATUALIZACAO',
      '25351.000001/2026-01;SHAMPOO NEUTRO;12345678000199;CORP LTDA;01/12/2030;ATIVO;20001;NOTIFICAÇÃO;0;10/12/2026',
    ].join('\n');

    const http = createHttpClient({
      fetchImpl: async () => new Response(Buffer.from(csv, 'latin1'), { status: 206 }),
    });

    const fallback = await checkAnvisaCosmeticsBarrier(http, 'repelente');
    assert.equal(fallback.status, 'partial');
    assert.equal(fallback.dominantBarrier, 'grau_2_register');
    assert.equal(fallback.source, 'rdc_907_2024_rule_fallback');
    assert.ok(fallback.warnings.includes('anvisa_prefix_sample_only'));
    assert.ok(fallback.warnings.includes('anvisa_rdc_907_2024_rule_fallback'));
    assert.ok(!fallback.warnings.includes('anvisa_recent_window_sample_only'));
  });

  it('[LOW-3] updates DEFAULT_USD_BRL_FALLBACK to 5.68 and aligns landing/SEO reference FX copy', () => {
    assert.equal(DEFAULT_USD_BRL_FALLBACK, 5.68);
    assert.ok(renderLocalizedLandingHtml('en').includes('R$ 5.68'));
    assert.ok(renderLocalizedLandingHtml('cn').includes('R$ 5.68'));
    assert.ok(renderLocalizedLandingHtml('pt').includes('R$ 5,68'));
    assert.ok(renderSeoPageHtml('/pt/icms/sp', 'https://br.acity.me')?.includes('R$ 5,68'));
  });

  it('[LOW-4] hashes Google Sheets Apps Script cache keys with SHA-256 instead of truncating Base64', () => {
    const gs = readFileSync(new URL('../templates/google-sheets-addon.gs', import.meta.url), 'utf8');
    assert.ok(gs.includes('Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256'));
    assert.ok(!gs.includes('base64EncodeWebSafe(JSON.stringify(payload)).slice(0, 180)'));
  });
});
