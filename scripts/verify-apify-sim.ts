import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  PPE_EVENT_PRICES_USD,
  runApifyActor,
  type ApifyActorRuntime,
  type PpeEventName,
} from '../src/apify-main.ts';
import type { HttpClient, HttpJsonResponse, HttpResponse } from '../src/connectors/http.ts';

function createDeterministicHttpClient(): HttpClient {
  const csvSample = [
    'NO_PRODUTO;DT_VENCIMENTO;NU_REGISTRO;DS_TIPO_PETICAO;ST_REGISTRADO;DT_ATUALIZACAO',
    'SERUM FACIAL VITAMINA C;31/12/2027;25351123456;NOTIFICACAO GRAU 1;N;15/01/2026',
    'SERUM ANTI-IDADE RETINOL;31/12/2027;25351987654;REGISTRO GRAU 2;S;20/02/2026',
    'SERUM HIDRATANTE ACIDO HIALURONICO;30/06/2028;25351112233;NOTIFICACAO GRAU 1;N;01/03/2026',
  ].join('\n');

  const makeResponse = (url: string, status: number, text: string, contentType: string): HttpResponse => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': contentType }),
    bytes: new TextEncoder().encode(text),
    text,
    fromCache: false,
    url,
  });

  const handle = async (url: string): Promise<HttpResponse> => {
    if (url.includes('brasilapi.com.br/api/cep/v2/')) {
      const cep = url.split('/').pop() ?? '01310100';
      const isPa = cep.startsWith('66');
      return makeResponse(
        url,
        200,
        JSON.stringify({
          cep,
          state: isPa ? 'PA' : 'SP',
          city: isPa ? 'Belem' : 'Sao Paulo',
          ibge: { city: isPa ? '1501402' : '3550308' },
          location: { coordinates: { latitude: isPa ? '-1.4558' : '-23.5614', longitude: isPa ? '-48.4902' : '-46.6559' } },
        }),
        'application/json',
      );
    }
    if (url.includes('api.bcb.gov.br/dados/serie/bcdata.sgs.1')) {
      return makeResponse(
        url,
        200,
        JSON.stringify([{ data: '20/03/2026', valor: '5,5000' }]),
        'application/json',
      );
    }
    if (url.includes('api.bcb.gov.br/dados/serie/bcdata.sgs.432')) {
      return makeResponse(url, 200, JSON.stringify([{ data: '20/03/2026', valor: '13,25' }]), 'application/json');
    }
    if (url.includes('api.bcb.gov.br/dados/serie/bcdata.sgs.433')) {
      return makeResponse(url, 200, JSON.stringify([{ data: '01/03/2026', valor: '0,45' }]), 'application/json');
    }
    if (url.includes('api.frankfurter.dev')) {
      return makeResponse(
        url,
        200,
        JSON.stringify({ date: '2026-03-20', base: 'USD', rates: { CNY: 7.22, BRL: 5.5 } }),
        'application/json',
      );
    }
    if (url.includes('api-comexstat.mdic.gov.br/general')) {
      return makeResponse(
        url,
        200,
        JSON.stringify({
          data: {
            list: [
              { coNcm: '33049990', year: '2025', monthNumber: '02', metricFOB: '18500000' },
              { coNcm: '33049990', year: '2026', monthNumber: '01', metricFOB: '20000000' },
              { coNcm: '33049990', year: '2026', monthNumber: '02', metricFOB: '22400000' },
            ],
          },
        }),
        'application/json',
      );
    }
    if (url.includes('dados.anvisa.gov.br')) {
      return makeResponse(url, 206, csvSample, 'text/csv; charset=ISO-8859-1');
    }
    return makeResponse(url, 404, 'Not found', 'text/plain');
  };

  return {
    request: handle,
    async getJson<T>(url: string): Promise<HttpJsonResponse<T>> {
      const res = await handle(url);
      let data: T | null = null;
      try {
        data = JSON.parse(res.text) as T;
      } catch {
        data = null;
      }
      return { ...res, data };
    },
    clearCache() {},
  };
}

function createTrackingRuntime(input: unknown): {
  runtime: ApifyActorRuntime;
  charges: Array<{ eventName: PpeEventName; count: number }>;
  pushed: unknown[];
} {
  const charges: Array<{ eventName: PpeEventName; count: number }> = [];
  const pushed: unknown[] = [];
  const runtime: ApifyActorRuntime = {
    async init() {},
    async getInput() {
      return input;
    },
    async charge(params) {
      charges.push({ eventName: params.eventName, count: params.count ?? 1 });
      return { eventChargeLimitReached: false };
    },
    async pushData(item) {
      pushed.push(item);
    },
    async exit() {},
  };
  return { runtime, charges, pushed };
}

function verifyPricingTableMatchesActorJson(): Record<string, { eventPriceUsd: number }> {
  const raw = readFileSync(resolve('.actor/pay_per_event.json'), 'utf8');
  const parsed = JSON.parse(raw) as Record<string, { eventPriceUsd: number }>;
  for (const [eventName, price] of Object.entries(PPE_EVENT_PRICES_USD)) {
    assert.ok(parsed[eventName], `Missing ${eventName} in .actor/pay_per_event.json`);
    assert.equal(parsed[eventName].eventPriceUsd, price, `Price mismatch for ${eventName}`);
  }
  assert.equal(Object.keys(parsed).length, Object.keys(PPE_EVENT_PRICES_USD).length);
  return parsed;
}

async function main(): Promise<void> {
  const startedAt = new Date().toISOString();
  const pricingTable = verifyPricingTableMatchesActorJson();
  const http = createDeterministicHttpClient();
  const fixedNow = () => new Date('2026-03-21T12:00:00.000Z');

  // 1. Multi-item batch simulation
  const batchInput = {
    items: [
      {
        fobUsd: 25,
        freightUsd: 5,
        destinationUf: 'SP',
        usdBrlRate: 5.5,
        channel: 'shopee_br',
        retailPriceBrl: 85,
        includeComexTrend: false,
        includeAnvisaCheck: false,
      },
      {
        fobUsd: 35,
        freightUsd: 8,
        cep: '66010-020',
        usdBrlRate: 5.5,
        includeComexTrend: false,
        includeAnvisaCheck: false,
      },
      {
        fobUsd: 32,
        freightUsd: 8,
        cep: '01310-100',
        ncmChapter: '3304',
        productKeyword: 'serum',
        usdBrlRate: 5.5,
        channel: 'shopee_br',
        retailPriceBrl: 299,
        includeComexTrend: true,
        includeAnvisaCheck: true,
      },
    ],
  };

  const batchTracker = createTrackingRuntime(batchInput);
  const batchRes = await runApifyActor({
    mode: 'batch',
    simulate: true,
    runtime: batchTracker.runtime,
    http,
    now: fixedNow,
  });

  assert.equal(batchRes.mode, 'batch');
  assert.equal(batchRes.itemsProcessed, 3);
  assert.equal(batchTracker.pushed.length, 3);
  assert.deepEqual(batchRes.itemizedCharges, {
    'landed-cost-calculation': 3,
    'cep-routing': 2,
    'comex-trade-trend': 1,
    'anvisa-compliance-check': 1,
  });
  assert.equal(batchRes.totalChargedUsd, 0.018);
  assert.equal(batchRes.results[0]?.ppeBilling.totalUsd, 0.004);
  assert.equal(batchRes.results[1]?.ppeBilling.totalUsd, 0.005);
  assert.equal(batchRes.results[2]?.ppeBilling.totalUsd, 0.009);
  assert.equal(batchRes.results[1]?.request.destinationUf, 'PA');

  // 2. Standby HTTP/MCP simulation
  const standbyTracker = createTrackingRuntime({});
  const standbyRes = await runApifyActor({
    mode: 'standby',
    simulate: true,
    runtime: standbyTracker.runtime,
    http,
    now: fixedNow,
    host: '127.0.0.1',
    port: 0,
  });
  assert.equal(standbyRes.mode, 'standby');

  const baseUrl = `http://${standbyRes.host}:${standbyRes.port}`;
  let standbySteps: Record<string, unknown> = {};
  try {
    const probeRes = await fetch(`${baseUrl}/`);
    assert.equal(probeRes.status, 200);

    const initRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    assert.equal(initRes.status, 200);

    const listRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
    });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as { result: { tools: Array<{ name: string }> } };
    assert.equal(listJson.result.tools.length, 2);

    const callCoreRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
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
    assert.equal(callCoreRes.status, 200);
    assert.equal(callCoreRes.headers.get('x-ppe-total-usd'), '0.004');

    const callFullRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'get_brazil_trade_intel',
          arguments: {
            fobUsd: 32,
            freightUsd: 8,
            cep: '01310-100',
            ncmChapter: '3304',
            productKeyword: 'serum',
            usdBrlRate: 5.5,
          },
        },
      }),
    });
    assert.equal(callFullRes.status, 200);
    assert.equal(callFullRes.headers.get('x-ppe-total-usd'), '0.009');

    const standbyTotals = standbyRes.getTotals();
    assert.deepEqual(standbyTotals.itemizedCharges, {
      'landed-cost-calculation': 2,
      'cep-routing': 1,
      'comex-trade-trend': 1,
      'anvisa-compliance-check': 1,
    });
    assert.equal(standbyTotals.totalChargedUsd, 0.013);

    standbySteps = {
      readinessProbeStatus: probeRes.status,
      mcpInitStatus: initRes.status,
      mcpTools: listJson.result.tools.map(t => t.name),
      coreCallChargeUsd: callCoreRes.headers.get('x-ppe-total-usd'),
      fullCallChargeUsd: callFullRes.headers.get('x-ppe-total-usd'),
      itemizedCharges: standbyTotals.itemizedCharges,
      totalChargedUsd: standbyTotals.totalChargedUsd,
    };
  } finally {
    await standbyRes.close();
  }

  const grandTotalUsd = Math.round((batchRes.totalChargedUsd + (standbySteps['totalChargedUsd'] as number)) * 1_000_000) / 1_000_000;
  assert.equal(grandTotalUsd, 0.031);

  const report = {
    startedAt,
    finishedAt: new Date().toISOString(),
    allPassed: true,
    pricingTableVerified: Object.fromEntries(
      Object.entries(pricingTable).map(([k, v]) => [k, v.eventPriceUsd]),
    ),
    batchSimulation: {
      itemsProcessed: batchRes.itemsProcessed,
      perItemUsd: batchRes.results.map(r => r.ppeBilling.totalUsd),
      itemizedCharges: batchRes.itemizedCharges,
      totalChargedUsd: batchRes.totalChargedUsd,
    },
    standbyMcpSimulation: standbySteps,
    grandTotalUsd,
    totalChargeCalls: batchTracker.charges.length + standbyTracker.charges.length,
  };

  const artifactsDir = resolve('artifacts');
  mkdirSync(artifactsDir, { recursive: true });
  const logPath = join(artifactsDir, 'apify-sim-log.txt');
  const serialized = JSON.stringify(report, null, 2) + '\n';
  writeFileSync(logPath, serialized, 'utf8');

  console.log(`Apify PPE & Standby MCP simulation PASSED (grandTotalUsd=$${grandTotalUsd.toFixed(3)}). Log: ${logPath}`);
  console.log(serialized.trim());
}

main().catch(err => {
  console.error('Apify simulation FAILED:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
