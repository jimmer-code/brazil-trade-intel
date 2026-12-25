import { ANVISA_COSMETICS_CSV_URL, checkAnvisaCosmeticsBarrier } from './connectors/anvisa.ts';
import { BCB_SGS_BASE_URL, FRANKFURTER_LATEST_URL, fetchBcbFxSnapshot } from './connectors/bcb.ts';
import { BRASILAPI_CEP_URL, VIACEP_URL, lookupCepRouting } from './connectors/cep.ts';
import { COMEX_STAT_GENERAL_URL, fetchComexNcmTrend } from './connectors/comex-stat.ts';
import { createHttpClient, type HttpClient } from './connectors/http.ts';
import { evaluateLandedCost, parseLandedCostRequest } from './tax-engine.ts';
import type {
  AnvisaBarrierResult,
  BrazilTradeEvaluation,
  CepRoutingResult,
  ComexTrendResult,
  FxSnapshot,
  SourceAttribution,
} from './types.ts';

export interface EvaluateBrazilTradeDeps {
  http?: HttpClient;
  now?: () => Date;
}

const defaultHttpClient = createHttpClient();

/**
 * Unified zero-PII, zero-proxy, zero-LLM evaluation entrypoint.
 * Throws ValidationError when `rawInput` fails strict boundary validation.
 */
export async function evaluateBrazilTrade(
  rawInput: unknown,
  deps: EvaluateBrazilTradeDeps = {},
): Promise<BrazilTradeEvaluation> {
  const parsed = parseLandedCostRequest(rawInput);
  if (!parsed.ok) {
    throw parsed.error;
  }

  const request = parsed.value;
  const http = deps.http ?? defaultHttpClient;
  const now = deps.now ?? (() => new Date());
  const computedAt = now().toISOString();
  const todayIso = computedAt.slice(0, 10);

  const sources: SourceAttribution[] = [];
  const warnings: string[] = [];
  let billableEvents = 1; // Core landed-cost & tax calculation.

  // Run independent upstream lookups concurrently.
  const cepPromise: Promise<CepRoutingResult | null> = request.cep
    ? lookupCepRouting(http, request.cep)
    : Promise.resolve(null);

  const fxPromise: Promise<FxSnapshot> = request.usdBrlRate !== undefined
    ? Promise.resolve({
        status: 'ok',
        usdBrlRate: request.usdBrlRate,
        usdBrlDate: todayIso,
        usdBrlSource: 'caller_override',
        usdCnyRate: null,
        cnyBrlRate: null,
        cnyBrlDate: null,
        cnyBrlSource: null,
        cnyBrlStatus: 'degraded',
        impliedUsdCny: null,
        fxDateGapDays: null,
        metaSelicPct: null,
        ipcaMonthlyPct: null,
        series: [],
        warnings: [],
        fromCache: false,
      })
    : fetchBcbFxSnapshot(http, { now });

  const comexPromise: Promise<ComexTrendResult | null> = request.ncmChapter
    ? fetchComexNcmTrend(http, request.ncmChapter, { now })
    : Promise.resolve(null);

  const anvisaPromise: Promise<AnvisaBarrierResult | null> = request.productKeyword
    ? checkAnvisaCosmeticsBarrier(http, request.productKeyword, { now })
    : Promise.resolve(null);

  const [routing, fx, comexTrend, anvisaBarrier] = await Promise.all([
    cepPromise,
    fxPromise,
    comexPromise,
    anvisaPromise,
  ]);

  let destinationUf = request.destinationUf;
  if (request.cep) {
    if (routing) {
      billableEvents++;
      sources.push({
        source: routing.provider === 'brasilapi' ? 'brasilapi_cep_v2' : 'viacep',
        status: 'ok',
        url: routing.provider === 'brasilapi'
          ? `${BRASILAPI_CEP_URL}/${routing.cep}`
          : `${VIACEP_URL}/${routing.cep}/json/`,
        fromCache: routing.fromCache,
      });
      if (!request.destinationUfExplicit) {
        destinationUf = routing.uf;
      } else if (request.destinationUf !== routing.uf) {
        warnings.push(`cep_uf_mismatch:cep_${routing.uf}_vs_explicit_${request.destinationUf}`);
      }
    } else {
      warnings.push(`cep_lookup_failed:${request.cep}`);
      sources.push({
        source: 'brasilapi_cep_v2',
        status: 'error',
        url: `${BRASILAPI_CEP_URL}/${request.cep}`,
        fromCache: false,
        note: 'Both BrasilAPI v2 and ViaCEP failed to resolve CEP',
      });
    }
  }

  if (request.usdBrlRate === undefined) {
    sources.push({
      source: fx.usdBrlSource === 'bcb_ptax_sell' ? 'bcb_sgs' : fx.usdBrlSource,
      status: fx.status,
      url: fx.usdBrlSource === 'frankfurter_ecb_fallback'
        ? FRANKFURTER_LATEST_URL
        : `${BCB_SGS_BASE_URL}.1/dados/ultimos/5?formato=json`,
      fromCache: fx.fromCache,
    });
    warnings.push(...fx.warnings);
  } else {
    sources.push({
      source: 'caller_override',
      status: 'ok',
      url: 'inline://usdBrlRate',
      fromCache: false,
      note: 'Caller supplied explicit USD/BRL exchange rate',
    });
  }

  const landedCost = evaluateLandedCost(
    { ...request, destinationUf },
    fx.usdBrlRate,
  );

  if (landedCost.remessaConforme && !landedCost.remessaConforme.eligible) {
    warnings.push('remessa_conforme_cap_exceeded_recommend_formal_import');
  }

  if (comexTrend) {
    if (comexTrend.status === 'ok') {
      billableEvents++;
    }
    sources.push({
      source: 'mdic_comex_stat',
      status: comexTrend.status === 'partial' ? 'degraded' : comexTrend.status === 'blocked' ? 'error' : comexTrend.status,
      url: COMEX_STAT_GENERAL_URL,
      fromCache: comexTrend.fromCache,
    });
    warnings.push(...comexTrend.warnings);
  }

  if (anvisaBarrier) {
    if (anvisaBarrier.status === 'ok') {
      billableEvents++;
    }
    sources.push({
      source: 'anvisa_open_csv',
      status: anvisaBarrier.status === 'partial' ? 'degraded' : anvisaBarrier.status === 'blocked' ? 'error' : anvisaBarrier.status,
      url: ANVISA_COSMETICS_CSV_URL,
      fromCache: anvisaBarrier.fromCache,
    });
    warnings.push(...anvisaBarrier.warnings);
  }

  return {
    request: {
      fobUsd: request.fobUsd,
      freightUsd: request.freightUsd,
      insuranceUsd: request.insuranceUsd,
      destinationUf,
      originUf: request.originUf ?? null,
      cep: request.cep ?? null,
      regime: request.regime,
      ncmChapter: request.ncmChapter ?? null,
      productKeyword: request.productKeyword ?? null,
    },
    fx,
    routing,
    landedCost,
    comexTrend,
    anvisaBarrier,
    sources,
    warnings,
    computedAt,
    billableEvents,
  };
}
