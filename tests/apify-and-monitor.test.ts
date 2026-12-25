import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  PPE_EVENT_PRICES_USD,
  runApifyActor,
  type ApifyActorRuntime,
  type PpeEventName,
} from '../src/apify-main.ts';
import type { HttpClient, HttpJsonResponse, HttpResponse } from '../src/connectors/http.ts';
import { assertNoUrlInPostText, generateDailySignal } from '../scripts/generate-daily-signal.ts';
import { buildNtfyPayload, runMonitor } from '../scripts/monitor.ts';

function createMockHttp(): HttpClient {
  const csvSample = [
    'NO_PRODUTO;DT_VENCIMENTO;NU_REGISTRO;DS_TIPO_PETICAO;ST_REGISTRADO;DT_ATUALIZACAO',
    'SERUM VITAMINA C;31/12/2027;25351123456;NOTIFICACAO GRAU 1;N;10/01/2026',
    'SERUM RETINOL;31/12/2027;25351987654;REGISTRO GRAU 2;S;12/02/2026',
  ].join('\n');

  const respond = (url: string, status: number, text: string): HttpResponse => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    bytes: new TextEncoder().encode(text),
    text,
    fromCache: false,
    url,
  });

  const request = async (url: string): Promise<HttpResponse> => {
    if (url.includes('brasilapi.com.br')) {
      return respond(
        url,
        200,
        JSON.stringify({
          state: 'PA',
          city: 'Belem',
          ibge: { city: '1501402' },
          location: { coordinates: { latitude: '-1.4558', longitude: '-48.4902' } },
        }),
      );
    }
    if (url.includes('api-comexstat.mdic.gov.br')) {
      return respond(
        url,
        200,
        JSON.stringify({
          data: {
            list: [
              { coNcm: '33049990', year: '2026', monthNumber: '01', metricFOB: '1000000' },
              { coNcm: '33049990', year: '2026', monthNumber: '02', metricFOB: '1200000' },
            ],
          },
        }),
      );
    }
    if (url.includes('dados.anvisa.gov.br')) {
      return respond(url, 206, csvSample);
    }
    return respond(url, 404, '');
  };

  return {
    request,
    async getJson<T>(url: string): Promise<HttpJsonResponse<T>> {
      const res = await request(url);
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

function createFakeRuntime(input: unknown): {
  runtime: ApifyActorRuntime;
  charges: Array<{ eventName: PpeEventName; count: number }>;
  pushed: unknown[];
} {
  const charges: Array<{ eventName: PpeEventName; count: number }> = [];
  const pushed: unknown[] = [];
  return {
    charges,
    pushed,
    runtime: {
      async init() {},
      async getInput() {
        return input;
      },
      async charge(params) {
        charges.push({ eventName: params.eventName, count: params.count ?? 1 });
        return {};
      },
      async pushData(item) {
        pushed.push(item);
      },
      async exit() {},
    },
  };
}

describe('Apify PPE Actor, Standby MCP, Monitor & Signal Kit', () => {
  it('keeps .actor metadata and pay_per_event.json aligned with runtime prices', () => {
    const actor = JSON.parse(readFileSync(resolve('.actor/actor.json'), 'utf8')) as {
      actorSpecification: number;
      name: string;
      usesStandbyMode: boolean;
      input: string;
      dockerfile: string;
    };
    assert.equal(actor.actorSpecification, 1);
    assert.equal(actor.name, 'brazil-trade-intel');
    assert.equal(actor.usesStandbyMode, true);
    assert.equal(actor.input, './input_schema.json');
    assert.equal(actor.dockerfile, '../Dockerfile');

    const ppe = JSON.parse(readFileSync(resolve('.actor/pay_per_event.json'), 'utf8')) as Record<
      string,
      { eventPriceUsd: number }
    >;
    assert.equal(ppe['landed-cost-calculation']?.eventPriceUsd, PPE_EVENT_PRICES_USD['landed-cost-calculation']);
    assert.equal(ppe['cep-routing']?.eventPriceUsd, PPE_EVENT_PRICES_USD['cep-routing']);
    assert.equal(ppe['comex-trade-trend']?.eventPriceUsd, PPE_EVENT_PRICES_USD['comex-trade-trend']);
    assert.equal(ppe['anvisa-compliance-check']?.eventPriceUsd, PPE_EVENT_PRICES_USD['anvisa-compliance-check']);
  });

  it('bills exact itemized PPE events in batch mode and respects include* toggles', async () => {
    const tracker = createFakeRuntime({
      items: [
        {
          fobUsd: 20,
          usdBrlRate: 5.5,
          ncmChapter: '3304',
          productKeyword: 'serum',
          includeComexTrend: false,
          includeAnvisaCheck: false,
        },
        {
          fobUsd: 30,
          usdBrlRate: 5.5,
          cep: '66010-020',
          ncmChapter: '3304',
          productKeyword: 'serum',
          includeComexTrend: true,
          includeAnvisaCheck: true,
        },
      ],
    });

    const result = await runApifyActor({
      mode: 'batch',
      simulate: true,
      runtime: tracker.runtime,
      http: createMockHttp(),
      now: () => new Date('2026-03-21T10:00:00.000Z'),
    });

    assert.equal(result.mode, 'batch');
    assert.equal(result.itemsProcessed, 2);
    assert.equal(result.results[0]?.ppeBilling.totalUsd, 0.004);
    assert.equal(result.results[0]?.comexTrend, null);
    assert.equal(result.results[0]?.anvisaBarrier, null);
    assert.equal(result.results[1]?.ppeBilling.totalUsd, 0.009);
    assert.equal(result.results[1]?.request.destinationUf, 'PA');
    assert.equal(result.totalChargedUsd, 0.013);
    assert.equal(tracker.pushed.length, 2);
    assert.deepEqual(result.itemizedCharges, {
      'landed-cost-calculation': 2,
      'cep-routing': 1,
      'comex-trade-trend': 1,
      'anvisa-compliance-check': 1,
    });
  });

  it('handles Standby MCP initialize/tools/list/tools/call with exact PPE charging', async () => {
    const tracker = createFakeRuntime({});
    const standby = await runApifyActor({
      mode: 'standby',
      simulate: true,
      runtime: tracker.runtime,
      http: createMockHttp(),
      host: '127.0.0.1',
      port: 0,
      now: () => new Date('2026-03-21T10:00:00.000Z'),
    });
    assert.equal(standby.mode, 'standby');
    const url = `http://${standby.host}:${standby.port}/mcp`;

    try {
      const init = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      });
      assert.equal(init.status, 200);

      const coreCall = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'calculate_brazil_landed_cost',
            arguments: { fobUsd: 25, destinationUf: 'SP', ncmChapter: '3304' },
          },
        }),
      });
      assert.equal(coreCall.status, 200);
      assert.equal(coreCall.headers.get('x-ppe-total-usd'), '0.004');

      const fullCall = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'get_brazil_trade_intel',
            arguments: { fobUsd: 35, cep: '66010-020', ncmChapter: '3304', productKeyword: 'serum', usdBrlRate: 5.5 },
          },
        }),
      });
      assert.equal(fullCall.status, 200);
      assert.equal(fullCall.headers.get('x-ppe-total-usd'), '0.009');

      assert.equal(standby.getTotals().totalChargedUsd, 0.013);
    } finally {
      await standby.close();
    }
  });

  it('passes monitor self-test and formats zero-PII simulated ntfy alerts without network egress', async () => {
    const passSummary = await runMonitor({ selfTest: true, dryRun: true });
    assert.equal(passSummary.ok, true);
    assert.equal(passSummary.alertPayload, null);
    assert.equal(passSummary.alertSent, false);
    assert.ok(passSummary.checks.some(c => c.name === 'healthz' && c.ok));
    assert.ok(passSummary.checks.some(c => c.name === 'demo_landed_cost_math' && c.ok));

    let externalFetchCalled = false;
    const origFetch = globalThis.fetch;
    const wrappedFetch: typeof globalThis.fetch = async (input, init) => {
      const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (!target.startsWith('http://127.0.0.1:')) {
        externalFetchCalled = true;
      }
      return origFetch(input, init);
    };

    const alertSummary = await runMonitor({
      selfTest: true,
      dryRun: true,
      simulateAlert: true,
      ntfyTopic: 'bti-test-topic',
      fetchImpl: wrappedFetch,
    });
    assert.equal(alertSummary.ok, false);
    assert.equal(alertSummary.alertSent, false);
    assert.equal(externalFetchCalled, false);
    assert.ok(alertSummary.alertPayload);
    assert.equal(alertSummary.alertPayload.topic, 'bti-test-topic');
    assert.ok(alertSummary.alertPayload.title.includes('[SIMULATED]'));
    assert.ok(!alertSummary.alertPayload.message.includes('bti_live_'));
    assert.ok(!alertSummary.alertPayload.message.includes('@'));

    const standalonePayload = buildNtfyPayload({
      baseUrl: 'https://api.example.com',
      checkedAt: '2026-03-21T10:00:00.000Z',
      simulatedAlert: false,
      checks: [{ name: 'healthz', ok: false, latencyMs: 3100, detail: 'status=503' }],
    });
    assert.equal(standalonePayload.priority, 'high');
    assert.ok(standalonePayload.message.includes('healthz: status=503'));
  });

  it('generates offline daily signal JSON with zero URL in post body and self-contained SVG', async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'bti-signal-test-'));
    try {
      const { payload, svg } = await generateDailySignal({ offline: true, outDir });
      assert.equal(payload.account, '@JimmerAI');
      assert.equal(payload.automated, true);
      assert.equal(payload.hasUrlInBody, false);
      assertNoUrlInPostText(payload.text);
      assert.throws(() => assertNoUrlInPostText('Check https://example.com today'));
      assert.ok(svg.includes('width="1200" height="675"'));
      assert.ok(svg.includes('braziltradeintel.com'));
      assert.ok(!svg.includes('fonts.googleapis.com'));
      assert.ok(!svg.includes('<image'));
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
