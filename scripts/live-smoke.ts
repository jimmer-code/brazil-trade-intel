import { checkAnvisaCosmeticsBarrier } from '../src/connectors/anvisa.ts';
import { fetchBcbFxSnapshot } from '../src/connectors/bcb.ts';
import { lookupCepRouting } from '../src/connectors/cep.ts';
import { fetchComexNcmTrend } from '../src/connectors/comex-stat.ts';
import { createHttpClient } from '../src/connectors/http.ts';
import { evaluateBrazilTrade } from '../src/service.ts';

async function main(): Promise<void> {
  const http = createHttpClient();
  const checks: Array<{ name: string; pass: boolean; detail: unknown }> = [];

  // 1. Live BCB PTAX + Frankfurter cross-rate
  const fx = await fetchBcbFxSnapshot(http);
  checks.push({
    name: 'bcb_fx',
    pass: fx.usdBrlRate > 1 && fx.usdBrlSource !== 'static_fallback',
    detail: {
      status: fx.status,
      usdBrlRate: fx.usdBrlRate,
      usdBrlDate: fx.usdBrlDate,
      usdBrlSource: fx.usdBrlSource,
      cnyBrlRate: fx.cnyBrlRate,
      cnyBrlStatus: fx.cnyBrlStatus,
      metaSelicPct: fx.metaSelicPct,
      ipcaMonthlyPct: fx.ipcaMonthlyPct,
      warnings: fx.warnings,
    },
  });

  // 2. Live CEP -> UF routing (01310100 -> SP)
  const cep = await lookupCepRouting(http, '01310100');
  checks.push({
    name: 'cep_01310100',
    pass: cep !== null && cep.uf === 'SP',
    detail: cep,
  });

  // 3. Live MDIC Comex Stat NCM 3304 (China -> Brazil)
  const comex = await fetchComexNcmTrend(http, '3304');
  checks.push({
    name: 'comex_ncm_3304',
    pass: (comex.status === 'ok' || comex.status === 'partial') && comex.latestFobUsd !== null && comex.latestFobUsd > 0,
    detail: {
      status: comex.status,
      ncmChapter: comex.ncmChapter,
      latestPeriod: comex.latestPeriod,
      latestFobUsd: comex.latestFobUsd,
      momPct: comex.momPct,
      yoyPct: comex.yoyPct,
      failedMonths: comex.failedMonths,
      warnings: comex.warnings,
    },
  });

  // 4. Live ANVISA open CSV Range 512 KB ISO-8859-1 scan for "serum"
  const anvisa = await checkAnvisaCosmeticsBarrier(http, 'serum', { sampleLimit: 3 });
  checks.push({
    name: 'anvisa_serum',
    pass: (anvisa.status === 'ok' || anvisa.status === 'partial') && anvisa.rowsScanned > 0,
    detail: {
      status: anvisa.status,
      keyword: anvisa.keyword,
      dominantBarrier: anvisa.dominantBarrier,
      grau1Count: anvisa.grau1Count,
      grau2Count: anvisa.grau2Count,
      matchedCount: anvisa.matchedCount,
      rowsScanned: anvisa.rowsScanned,
      truncated: anvisa.truncated,
      sampleProducts: anvisa.sampleProducts,
      warnings: anvisa.warnings,
    },
  });

  // 5. Full service orchestration using cached live responses
  const evaluation = await evaluateBrazilTrade(
    {
      fobUsd: 35,
      freightUsd: 8,
      cep: '01310100',
      ncmChapter: '3304',
      productKeyword: 'serum',
      retailPriceBrl: 320,
      channel: 'shopee_br',
    },
    { http },
  );
  checks.push({
    name: 'service_end_to_end',
    pass: evaluation.landedCost.activeLandedCostUsd > 0 && evaluation.billableEvents === 5,
    detail: {
      destinationUf: evaluation.request.destinationUf,
      recommendedRegime: evaluation.landedCost.recommendedRegime,
      activeLandedCostUsd: evaluation.landedCost.activeLandedCostUsd,
      activeLandedCostBrl: evaluation.landedCost.activeLandedCostBrl,
      shopeeMarginPct: evaluation.landedCost.marketplaces[0]?.netMarginPct ?? null,
      billableEvents: evaluation.billableEvents,
      cacheHits: evaluation.sources.filter(s => s.fromCache).map(s => s.source),
    },
  });

  const allPassed = checks.every(c => c.pass);
  console.log(JSON.stringify({ ok: allPassed, checkedAt: new Date().toISOString(), checks }, null, 2));
  if (!allPassed) {
    process.exitCode = 1;
  }
}

await main();
