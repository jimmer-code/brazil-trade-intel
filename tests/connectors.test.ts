import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ANVISA_COSMETICS_CSV_URL, checkAnvisaCosmeticsBarrier } from '../src/connectors/anvisa.ts';
import { BCB_SGS_BASE_URL, FRANKFURTER_LATEST_URL, fetchBcbFxSnapshot } from '../src/connectors/bcb.ts';
import { BRASILAPI_CEP_URL, VIACEP_URL, lookupCepRouting } from '../src/connectors/cep.ts';
import { COMEX_STAT_GENERAL_URL, fetchComexNcmTrend } from '../src/connectors/comex-stat.ts';
import { createHttpClient, DEFAULT_USER_AGENT } from '../src/connectors/http.ts';
import { evaluateBrazilTrade } from '../src/service.ts';
import { ValidationError } from '../src/types.ts';

function encodeLatin1(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(text.length));
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('BCB FX & CNY/BRL cross-rate connector', () => {
  it('parses BCB SGS series and validates CNY/BRL cross-rate', async () => {
    const http = createHttpClient({
      fetchImpl: async (input, init) => {
        const url = String(input);
        const ua = new Headers(init?.headers).get('user-agent');
        assert.equal(ua, DEFAULT_USER_AGENT);
        if (url.startsWith(`${BCB_SGS_BASE_URL}.1/`)) {
          return jsonResponse([{ data: '22/12/2026', valor: '5,5000' }]);
        }
        if (url.startsWith(`${BCB_SGS_BASE_URL}.432/`)) {
          return jsonResponse([{ data: '22/12/2026', valor: '12,25' }]);
        }
        if (url.startsWith(`${BCB_SGS_BASE_URL}.433/`)) {
          return jsonResponse([{ data: '01/11/2026', valor: '0,45' }]);
        }
        if (url === FRANKFURTER_LATEST_URL) {
          return jsonResponse({ date: '2026-12-22', rates: { CNY: 7.2, BRL: 5.52 } });
        }
        return new Response('not found', { status: 404 });
      },
    });

    const fx = await fetchBcbFxSnapshot(http, { now: () => new Date('2026-12-23T00:00:00Z') });
    assert.equal(fx.status, 'ok');
    assert.equal(fx.usdBrlRate, 5.5);
    assert.equal(fx.usdBrlDate, '2026-12-22');
    assert.equal(fx.usdBrlSource, 'bcb_ptax_sell');
    assert.equal(fx.usdCnyRate, 7.2);
    assert.equal(fx.cnyBrlStatus, 'ok');
    assert.ok(fx.cnyBrlRate !== null && Math.abs(fx.cnyBrlRate - 5.52 / 7.2) < 1e-4);
    assert.equal(fx.metaSelicPct, 12.25);
    assert.equal(fx.ipcaMonthlyPct, 0.45);
    assert.equal(fx.fxDateGapDays, 0);
  });

  it('falls back to Frankfurter USD/BRL when BCB fails', async () => {
    const http = createHttpClient({
      fetchImpl: async input => {
        const url = String(input);
        if (url.startsWith(BCB_SGS_BASE_URL)) return new Response('error', { status: 503 });
        if (url === FRANKFURTER_LATEST_URL) {
          return jsonResponse({ date: '2026-12-22', rates: { CNY: 7.25, BRL: 5.48 } });
        }
        return new Response('not found', { status: 404 });
      },
    });

    const fx = await fetchBcbFxSnapshot(http, { now: () => new Date('2026-12-23T00:00:00Z') });
    assert.equal(fx.status, 'fallback');
    assert.equal(fx.usdBrlSource, 'frankfurter_ecb_fallback');
    assert.equal(fx.usdBrlRate, 5.48);
  });

  it('rejects out-of-range implied USD/CNY rate as invalid', async () => {
    const http = createHttpClient({
      fetchImpl: async input => {
        const url = String(input);
        if (url.startsWith(`${BCB_SGS_BASE_URL}.1/`)) return jsonResponse([{ data: '22/12/2026', valor: '5.50' }]);
        if (url.startsWith(BCB_SGS_BASE_URL)) return jsonResponse([{ data: '22/12/2026', valor: '10.0' }]);
        if (url === FRANKFURTER_LATEST_URL) return jsonResponse({ date: '2026-12-22', rates: { CNY: 15.0, BRL: 5.5 } });
        return new Response('not found', { status: 404 });
      },
    });

    const fx = await fetchBcbFxSnapshot(http, { now: () => new Date('2026-12-23T00:00:00Z') });
    assert.equal(fx.cnyBrlStatus, 'invalid');
    assert.equal(fx.cnyBrlRate, null);
    assert.equal(fx.status, 'degraded');
    assert.ok(fx.warnings.includes('cny_brl_implied_usd_cny_out_of_range'));
  });
});

describe('CEP -> UF routing connector (zero-PII)', () => {
  it('resolves via BrasilAPI v2 and omits street/neighborhood PII', async () => {
    const http = createHttpClient({
      fetchImpl: async input => {
        const url = String(input);
        assert.equal(url, `${BRASILAPI_CEP_URL}/01310100`);
        return jsonResponse({
          cep: '01310100',
          state: 'SP',
          city: 'São Paulo',
          neighborhood: 'Bela Vista',
          street: 'Avenida Paulista',
          ibge: { city: '3550308', state: '35' },
          location: { coordinates: { latitude: '-23.5614', longitude: '-46.6559' } },
        });
      },
    });

    const result = await lookupCepRouting(http, '01310-100');
    assert.deepEqual(result, {
      cep: '01310100',
      uf: 'SP',
      municipality: 'São Paulo',
      ibgeCode: '3550308',
      lat: -23.5614,
      lng: -46.6559,
      provider: 'brasilapi',
      fromCache: false,
    });
    assert.equal('street' in (result as unknown as Record<string, unknown>), false);
  });

  it('falls back to ViaCEP when BrasilAPI fails', async () => {
    const calls: string[] = [];
    const http = createHttpClient({
      fetchImpl: async input => {
        const url = String(input);
        calls.push(url);
        if (url.startsWith(BRASILAPI_CEP_URL)) {
          return jsonResponse({ name: 'CepPromiseError', type: 'service_error' }, 404);
        }
        assert.equal(url, `${VIACEP_URL}/66010000/json/`);
        return jsonResponse({
          cep: '66010-000',
          uf: 'PA',
          localidade: 'Belém',
          ibge: '1501402',
          logradouro: 'Avenida Presidente Vargas',
        });
      },
    });

    const result = await lookupCepRouting(http, '66010000');
    assert.deepEqual(result, {
      cep: '66010000',
      uf: 'PA',
      municipality: 'Belém',
      ibgeCode: '1501402',
      lat: null,
      lng: null,
      provider: 'viacep',
      fromCache: false,
    });
    assert.equal(calls.length, 2);
  });
});

describe('MDIC Comex Stat NCM connector', () => {
  it('computes MoM and YoY % changes and caches responses', async () => {
    let fetchCount = 0;
    const http = createHttpClient({
      fetchImpl: async (input, init) => {
        fetchCount++;
        assert.equal(String(input), COMEX_STAT_GENERAL_URL);
        assert.equal(init?.method, 'POST');
        const body = JSON.parse(String(init?.body)) as { period: { from: string } };
        const month = body.period.from;
        const [y, m] = month.split('-');
        const map: Record<string, Array<{ coNcm: string; metricFOB: number }>> = {
          '2026-09': [{ coNcm: '33049990', metricFOB: 900 }, { coNcm: '85183000', metricFOB: 500 }],
          '2026-10': [{ coNcm: '33049990', metricFOB: 1000 }, { coNcm: '85183000', metricFOB: 500 }],
          '2026-11': [{ coNcm: '33049990', metricFOB: 1200 }, { coNcm: '85183000', metricFOB: 600 }],
          '2025-11': [{ coNcm: '33049990', metricFOB: 800 }, { coNcm: '85183000', metricFOB: 400 }],
        };
        const rows = (map[month] ?? []).map(r => ({
          ...r,
          year: Number(y),
          monthNumber: Number(m),
        }));
        return jsonResponse({ data: { list: rows } });
      },
    });

    const first = await fetchComexNcmTrend(http, '3304', { now: () => new Date('2026-12-20T00:00:00Z') });
    assert.equal(first.status, 'ok');
    assert.equal(first.ncmChapter, '3304');
    assert.equal(first.latestPeriod, '2026-11');
    assert.equal(first.latestFobUsd, 1200);
    assert.equal(first.momPct, 20); // 1200 / 1000 - 1
    assert.equal(first.yoyPct, 50); // 1200 / 800 - 1
    assert.equal(first.chinaTotalLatestFobUsd, 1800);
    assert.equal(first.fromCache, false);
    assert.equal(fetchCount, 4);

    // Second call hits 6-hour cache with zero extra HTTP calls.
    const second = await fetchComexNcmTrend(http, '3304', { now: () => new Date('2026-12-20T00:00:00Z') });
    assert.equal(second.fromCache, true);
    assert.equal(fetchCount, 4);
  });
});

describe('ANVISA ISO-8859-1 connector (zero-PII)', () => {
  it('decodes ISO-8859-1 bytes, classifies barriers, and strips CNPJ & company PII', async () => {
    const csv = [
      'NU_PROCESSO;NO_PRODUTO;NU_CNPJ_EMPRESA;NO_RAZAO_SOCIAL_EMPRESA;DT_VENCIMENTO;ST_SITUACAO_PRODUTO;NU_REGISTRO;DS_TIPO_PETICAO;ST_REGISTRADO;DT_ATUALIZACAO',
      '25351.000001/2026-01;SÉRUM FACIAL VITAMINA C 12.345.678/0001-99;12345678000199;JOAO SILVA ME 123.456.789-00;01/12/2030;ATIVO;20001;NOTIFICAÇÃO GRAU 1;0;10/12/2026',
      '25351.000002/2026-02;SÉRUM ANTI-IDADE FPS 50;98765432000188;EMPRESA SECRETA LTDA;01/12/2030;ATIVO;20002;REGISTRO GRAU 2;1;12/12/2026',
      '25351.000003/2026-03;SÉRUM CLAREADOR;11122233000144;OUTRA EMPRESA SA;01/12/2020;ATIVO;20003;REGISTRO DE PRODUTO;1;12/12/2026',
      '25351.000004/2026-04;SÉRUM LEVE EXEMPT;44455566000177;EXEMPT CORP;01/12/2030;ATIVO;20005;ISENTO DE REGISTRO;0;12/12/2026',
      '25351.000005/2026-05;SHAMPOO NEUTRO;55566677000155;THIRD CORP;01/12/2030;ATIVO;20004;NOTIFICAÇÃO;0;12/12/2026',
      'TRUNCATED_LINE_WITHOUT_NEWLINE',
    ].join('\n');

    const http = createHttpClient({
      fetchImpl: async (input, init) => {
        assert.equal(String(input), ANVISA_COSMETICS_CSV_URL);
        assert.equal(new Headers(init?.headers).get('range'), 'bytes=0-524287');
        return new Response(encodeLatin1(csv), {
          status: 206,
          headers: { 'content-type': 'text/csv; charset=iso-8859-1' },
        });
      },
    });

    const result = await checkAnvisaCosmeticsBarrier(http, 'serum', {
      now: () => new Date('2026-12-26T00:00:00Z'),
    });

    assert.equal(result.status, 'ok');
    assert.equal(result.matchedCount, 4);
    assert.equal(result.grau1Count, 2);
    assert.equal(result.grau2Count, 2);
    assert.equal(result.dominantBarrier, 'grau_1_notify');
    assert.equal(result.rowsScanned, 5);
    assert.equal(result.truncated, true);
    assert.equal(result.sampleProducts[0]?.productName, 'SÉRUM FACIAL VITAMINA C');
    assert.equal(result.sampleProducts[2]?.isExpired, true);
    assert.equal(result.sampleProducts[3]?.barrier, 'grau_1_notify');

    const serialized = JSON.stringify(result);
    assert.equal(serialized.includes('12345678000199'), false);
    assert.equal(serialized.includes('12.345.678/0001-99'), false);
    assert.equal(serialized.includes('JOAO SILVA'), false);
    assert.equal(serialized.includes('123.456.789-00'), false);
    assert.equal(serialized.includes('EMPRESA SECRETA'), false);
  });
});

describe('evaluateBrazilTrade unified service', () => {
  it('orchestrates CEP->UF, FX, landed cost, Comex trend, ANVISA, and billableEvents', async () => {
    const csv = [
      'NU_PROCESSO;NO_PRODUTO;NU_CNPJ_EMPRESA;NO_RAZAO_SOCIAL_EMPRESA;DT_VENCIMENTO;ST_SITUACAO_PRODUTO;NU_REGISTRO;DS_TIPO_PETICAO;ST_REGISTRADO;DT_ATUALIZACAO',
      '25351.1/2026;SÉRUM HYALURONIC;11111111000111;ACME;01/12/2030;ATIVO;100;NOTIFICAÇÃO;0;10/12/2026',
      '',
    ].join('\n');

    const http = createHttpClient({
      fetchImpl: async input => {
        const url = String(input);
        if (url === `${BRASILAPI_CEP_URL}/66010000`) {
          return jsonResponse({ state: 'PA', city: 'Belém', ibge: { city: '1501402' } });
        }
        if (url.startsWith(`${BCB_SGS_BASE_URL}.1/`)) return jsonResponse([{ data: '22/12/2026', valor: '5,50' }]);
        if (url.startsWith(`${BCB_SGS_BASE_URL}.432/`)) return jsonResponse([{ data: '22/12/2026', valor: '12,00' }]);
        if (url.startsWith(`${BCB_SGS_BASE_URL}.433/`)) return jsonResponse([{ data: '01/11/2026', valor: '0,40' }]);
        if (url === FRANKFURTER_LATEST_URL) {
          return jsonResponse({ date: '2026-12-22', rates: { CNY: 7.2, BRL: 5.5 } });
        }
        if (url === COMEX_STAT_GENERAL_URL) {
          return jsonResponse({
            data: { list: [{ coNcm: '33049990', year: 2026, monthNumber: 11, metricFOB: 5000 }] },
          });
        }
        if (url === ANVISA_COSMETICS_CSV_URL) {
          return new Response(encodeLatin1(csv), { status: 206 });
        }
        return new Response('not found', { status: 404 });
      },
    });

    const out = await evaluateBrazilTrade(
      {
        fobUsd: 30,
        freightUsd: 5,
        cep: '66010-000',
        ncmChapter: '3304',
        productKeyword: 'serum',
        retailPriceBrl: 350,
        channel: 'shopee_br',
      },
      { http, now: () => new Date('2026-12-26T00:00:00Z') },
    );

    assert.equal(out.request.destinationUf, 'PA');
    assert.equal(out.routing?.uf, 'PA');
    assert.equal(out.landedCost.remessaConforme?.icmsRatePct, 19);
    assert.equal(out.fx.usdBrlRate, 5.5);
    assert.equal(out.comexTrend?.ncmChapter, '3304');
    assert.equal(out.anvisaBarrier?.dominantBarrier, 'grau_1_notify');
    assert.equal(out.landedCost.marketplaces.length, 1);
    assert.equal(out.billableEvents, 4); // core + cep + comex + anvisa (FX never adds an extra credit)
    assert.equal(out.sources.length, 4);
    assert.equal(out.computedAt, '2026-12-26T00:00:00.000Z');
  });

  it('charges only 1 credit when all upstream HTTP calls return 403', async () => {
    const http = createHttpClient({
      fetchImpl: async () => new Response('forbidden', { status: 403 }),
    });

    const out = await evaluateBrazilTrade(
      {
        fobUsd: 40,
        cep: '66010-000',
        ncmChapter: '3304',
        productKeyword: 'serum',
      },
      { http, now: () => new Date('2026-12-26T00:00:00Z') },
    );

    assert.equal(out.routing, null);
    assert.equal(out.fx.status, 'fallback');
    assert.notEqual(out.comexTrend?.status, 'ok');
    assert.notEqual(out.anvisaBarrier?.status, 'ok');
    assert.equal(out.billableEvents, 1);
  });

  it('throws ValidationError on invalid request input', async () => {
    await assert.rejects(
      () => evaluateBrazilTrade({ fobUsd: 0 }),
      err => err instanceof ValidationError && err.code === 'VALIDATION_ERROR',
    );
  });
});
