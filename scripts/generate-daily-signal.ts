import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fetchBcbFxSnapshot } from '../src/connectors/bcb.ts';
import { fetchComexNcmTrend } from '../src/connectors/comex-stat.ts';
import { createHttpClient } from '../src/connectors/http.ts';
import { evaluateBrazilTrade } from '../src/service.ts';

export interface DailySignalData {
  date: string;
  mode: 'offline_fixture' | 'live';
  usdBrlRate: number;
  cnyBrlRate: number;
  fxSource: string;
  comexNcmChapter: string;
  comexLatestPeriod: string;
  comexMomPct: number | null;
  comexYoyPct: number | null;
  sampleCustomsUsd: number;
  spLandedUsd: number;
  spLandedBrl: number;
  spIcmsPct: number;
  paLandedUsd: number;
  paLandedBrl: number;
  paIcmsPct: number;
  formalSpLandedUsd: number;
  cliffChannel: string;
  cliffThresholdBrl: number;
  cliffSamplePriceBrl: number;
  cliffRecommendedBelowBrl: number;
  cliffMessage: string;
}

export interface DailySignalPostPayload {
  account: '@JimmerAI';
  automated: true;
  automatedReminder: string;
  hasUrlInBody: false;
  watermarkDomain: 'braziltradeintel.com';
  text: string;
  mediaPath: 'artifacts/daily-signal-card.svg';
  generatedAt: string;
  dataSnapshot: DailySignalData;
}

const URL_LIKE_RE = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|dev|ai|me|br|app)\b)/i;

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function fmtSignedPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'n/a';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

export function assertNoUrlInPostText(text: string): void {
  const match = URL_LIKE_RE.exec(text);
  assert.equal(match, null, `Post body must contain ZERO URLs/domains to avoid X 13x URL penalty, found: ${match?.[0] ?? ''}`);
}

export function renderDailySignalSvg(data: DailySignalData): string {
  const maxUsd = Math.max(data.formalSpLandedUsd, data.paLandedUsd, data.spLandedUsd, data.sampleCustomsUsd) * 1.15;
  const barWidth = (val: number) => Math.max(12, Math.round((val / maxUsd) * 620));

  const customsW = barWidth(data.sampleCustomsUsd);
  const spW = barWidth(data.spLandedUsd);
  const paW = barWidth(data.paLandedUsd);
  const formalW = barWidth(data.formalSpLandedUsd);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" role="img" aria-label="Brazil Trade Intel Daily Signal">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1220"/>
      <stop offset="100%" stop-color="#111c30"/>
    </linearGradient>
    <linearGradient id="accentBar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#34d399"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="675" fill="url(#bg)"/>
  <rect x="0" y="0" width="1200" height="6" fill="url(#accentBar)"/>

  <!-- Header -->
  <text x="56" y="64" fill="#34d399" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" font-weight="700" letter-spacing="2">BRAZIL TRADE INTEL</text>
  <text x="310" y="64" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="15">DAILY SIGNAL</text>
  <text x="1144" y="64" text-anchor="end" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16">${escapeXml(data.date)}</text>

  <text x="56" y="114" fill="#f8fafc" font-family="system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="34" font-weight="700">2026 Cross-Border Landed Cost &amp; FX Snapshot</text>
  <line x1="56" y1="138" x2="1144" y2="138" stroke="#1e293b" stroke-width="1.5"/>

  <!-- KPI Cards -->
  <g font-family="system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif">
    <rect x="56" y="160" width="256" height="114" rx="12" fill="#132036" stroke="#24344f"/>
    <text x="78" y="192" fill="#94a3b8" font-size="14" font-weight="600">USD / BRL PTAX</text>
    <text x="78" y="236" fill="#f8fafc" font-size="34" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${data.usdBrlRate.toFixed(4)}</text>
    <text x="78" y="259" fill="#34d399" font-size="13">${escapeXml(data.fxSource)}</text>

    <rect x="330" y="160" width="256" height="114" rx="12" fill="#132036" stroke="#24344f"/>
    <text x="352" y="192" fill="#94a3b8" font-size="14" font-weight="600">CNY / BRL CROSS</text>
    <text x="352" y="236" fill="#f8fafc" font-size="34" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${data.cnyBrlRate.toFixed(4)}</text>
    <text x="352" y="259" fill="#94a3b8" font-size="13">China sourcing rate</text>

    <rect x="604" y="160" width="260" height="114" rx="12" fill="#132036" stroke="#24344f"/>
    <text x="626" y="192" fill="#94a3b8" font-size="14" font-weight="600">RTS LANDED ($${data.sampleCustomsUsd.toFixed(0)} CIF)</text>
    <text x="626" y="236" fill="#f8fafc" font-size="30" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">R$ ${data.spLandedBrl.toFixed(2)}</text>
    <text x="626" y="259" fill="#fbbf24" font-size="13">PA (${data.paIcmsPct}%): R$ ${data.paLandedBrl.toFixed(2)}</text>

    <rect x="882" y="160" width="262" height="114" rx="12" fill="#132036" stroke="#24344f"/>
    <text x="904" y="192" fill="#94a3b8" font-size="14" font-weight="600">COMEX NCM ${escapeXml(data.comexNcmChapter)}</text>
    <text x="904" y="236" fill="#34d399" font-size="32" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${escapeXml(fmtSignedPct(data.comexMomPct))}</text>
    <text x="904" y="259" fill="#94a3b8" font-size="13">MoM · YoY ${escapeXml(fmtSignedPct(data.comexYoyPct))} (${escapeXml(data.comexLatestPeriod)})</text>
  </g>

  <!-- Bar Chart Panel -->
  <rect x="56" y="298" width="1088" height="214" rx="12" fill="#0f1a2e" stroke="#24344f"/>
  <text x="80" y="330" fill="#e2e8f0" font-family="system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="16" font-weight="700">Sample SKU Landed Cost Comparison ($32 FOB + $8 Freight = $40 Customs Value)</text>

  <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14">
    <text x="80" y="368" fill="#94a3b8">Customs Value (CIF)</text>
    <rect x="290" y="352" width="${customsW}" height="24" rx="5" fill="#475569"/>
    <text x="${302 + customsW}" y="369" fill="#e2e8f0">$${data.sampleCustomsUsd.toFixed(2)}</text>

    <text x="80" y="408" fill="#94a3b8">Remessa SP (${data.spIcmsPct}% ICMS)</text>
    <rect x="290" y="392" width="${spW}" height="24" rx="5" fill="#10b981"/>
    <text x="${302 + spW}" y="409" fill="#34d399">$${data.spLandedUsd.toFixed(2)} (R$ ${data.spLandedBrl.toFixed(2)})</text>

    <text x="80" y="448" fill="#94a3b8">Remessa PA (${data.paIcmsPct}% ICMS)</text>
    <rect x="290" y="432" width="${paW}" height="24" rx="5" fill="#0ea5e9"/>
    <text x="${302 + paW}" y="449" fill="#38bdf8">$${data.paLandedUsd.toFixed(2)} (R$ ${data.paLandedBrl.toFixed(2)})</text>

    <text x="80" y="488" fill="#94a3b8">Formal Import (1-unit)</text>
    <rect x="290" y="472" width="${formalW}" height="24" rx="5" fill="#f59e0b"/>
    <text x="${302 + formalW}" y="489" fill="#fbbf24">$${data.formalSpLandedUsd.toFixed(2)}</text>
  </g>

  <!-- Price Cliff Alert Banner -->
  <rect x="56" y="534" width="1088" height="68" rx="10" fill="#2c1d07" stroke="#b45309" stroke-width="1.5"/>
  <text x="80" y="563" fill="#fbbf24" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="700">PRICE-CLIFF ALERT · SHOPEE BR</text>
  <text x="80" y="587" fill="#fef3c7" font-family="system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="16">Listing at R$ ${data.cliffSamplePriceBrl.toFixed(2)} crosses the R$ ${data.cliffThresholdBrl.toFixed(0)} fee tier jump — keep price at or below R$ ${data.cliffRecommendedBelowBrl.toFixed(2)} to protect margin.</text>

  <!-- Footer -->
  <text x="56" y="640" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">Sources: BCB SGS PTAX · Frankfurter FX · MDIC Comex Stat · Remessa Conforme 2026</text>
  <text x="1144" y="640" text-anchor="end" fill="#34d399" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="15" font-weight="700">braziltradeintel.com</text>
</svg>
`;
}

export async function generateDailySignal(options: {
  offline?: boolean;
  outDir?: string;
} = {}): Promise<{ payload: DailySignalPostPayload; svg: string; jsonPath: string; svgPath: string }> {
  const offline = options.offline ?? false;
  const generatedAt = new Date().toISOString();
  const date = generatedAt.slice(0, 10);

  let usdBrlRate = 5.5;
  let cnyBrlRate = 0.7618;
  let fxSource = 'offline_fixture';
  let comexLatestPeriod = '2026-02';
  let comexMomPct: number | null = 12.0;
  let comexYoyPct: number | null = 21.1;
  let mode: DailySignalData['mode'] = 'offline_fixture';

  if (!offline) {
    const http = createHttpClient();
    const [fx, comex] = await Promise.all([
      fetchBcbFxSnapshot(http),
      fetchComexNcmTrend(http, '3304'),
    ]);
    mode = 'live';
    usdBrlRate = fx.usdBrlRate;
    cnyBrlRate = fx.cnyBrlRate ?? Math.round((fx.usdBrlRate / 7.22) * 10000) / 10000;
    fxSource = fx.usdBrlSource;
    comexLatestPeriod = comex.latestPeriod ?? date.slice(0, 7);
    comexMomPct = comex.momPct;
    comexYoyPct = comex.yoyPct;
  }

  const [spEval, paEval, cliffEval] = await Promise.all([
    evaluateBrazilTrade({
      fobUsd: 32,
      freightUsd: 8,
      destinationUf: 'SP',
      regime: 'compare',
      usdBrlRate,
    }),
    evaluateBrazilTrade({
      fobUsd: 32,
      freightUsd: 8,
      destinationUf: 'PA',
      regime: 'compare',
      usdBrlRate,
    }),
    evaluateBrazilTrade({
      fobUsd: 10,
      freightUsd: 2,
      destinationUf: 'SP',
      regime: 'remessa_conforme',
      usdBrlRate,
      channel: 'shopee_br',
      retailPriceBrl: 85,
    }),
  ]);

  const spRts = spEval.landedCost.remessaConforme;
  const paRts = paEval.landedCost.remessaConforme;
  const formalSp = spEval.landedCost.formalImport;
  const cliff = cliffEval.landedCost.marketplaces[0]?.cliffWarnings.find(w => w.cliffKey === 'shopee_fee_jump_80');

  assert.ok(spRts && paRts && formalSp, 'Expected both Remessa Conforme and formal import evaluations');

  const dataSnapshot: DailySignalData = {
    date,
    mode,
    usdBrlRate,
    cnyBrlRate,
    fxSource,
    comexNcmChapter: '3304',
    comexLatestPeriod,
    comexMomPct,
    comexYoyPct,
    sampleCustomsUsd: spEval.landedCost.customsValueUsd,
    spLandedUsd: spRts.landedCostUsd,
    spLandedBrl: spRts.landedCostBrl,
    spIcmsPct: spRts.icmsRatePct,
    paLandedUsd: paRts.landedCostUsd,
    paLandedBrl: paRts.landedCostBrl,
    paIcmsPct: paRts.icmsRatePct,
    formalSpLandedUsd: formalSp.landedCostUsd,
    cliffChannel: 'shopee_br',
    cliffThresholdBrl: cliff?.thresholdBrl ?? 80,
    cliffSamplePriceBrl: 85,
    cliffRecommendedBelowBrl: cliff?.recommendedBelowBrl ?? 79.99,
    cliffMessage: cliff?.message ?? 'Shopee BR R$80 fee tier jump detected.',
  };

  // Strictly NO URL or domain inside the X post text (avoid X's 13x outbound URL penalty).
  const text = [
    `Brazil cross-border signal (${date}):`,
    ``,
    `• USD/BRL PTAX: ${dataSnapshot.usdBrlRate.toFixed(4)} | CNY/BRL: ${dataSnapshot.cnyBrlRate.toFixed(4)}`,
    `• $40 CIF sample under 2026 Remessa Conforme:`,
    `  - SP (${dataSnapshot.spIcmsPct}% ICMS): $${dataSnapshot.spLandedUsd.toFixed(2)} (R$ ${dataSnapshot.spLandedBrl.toFixed(2)})`,
    `  - PA (${dataSnapshot.paIcmsPct}% ICMS): $${dataSnapshot.paLandedUsd.toFixed(2)} (R$ ${dataSnapshot.paLandedBrl.toFixed(2)})`,
    `• NCM 3304 (China to Brazil) Comex Stat: ${fmtSignedPct(dataSnapshot.comexMomPct)} MoM / ${fmtSignedPct(dataSnapshot.comexYoyPct)} YoY`,
    `• Shopee BR cliff: pricing at R$ ${dataSnapshot.cliffSamplePriceBrl.toFixed(0)} crosses the R$ ${dataSnapshot.cliffThresholdBrl.toFixed(0)} fee jump — test R$ ${dataSnapshot.cliffRecommendedBelowBrl.toFixed(2)} first.`,
    ``,
    `Data chart attached. Zero-PII official public data.`,
  ].join('\n');

  assertNoUrlInPostText(text);

  const payload: DailySignalPostPayload = {
    account: '@JimmerAI',
    automated: true,
    automatedReminder: 'Keep X automated account label enabled on @JimmerAI; never paste outbound URLs in the post body.',
    hasUrlInBody: false,
    watermarkDomain: 'braziltradeintel.com',
    text,
    mediaPath: 'artifacts/daily-signal-card.svg',
    generatedAt,
    dataSnapshot,
  };

  const svg = renderDailySignalSvg(dataSnapshot);

  const outDir = resolve(options.outDir ?? 'artifacts');
  mkdirSync(outDir, { recursive: true });
  const jsonPath = join(outDir, 'daily-signal-sample.json');
  const svgPath = join(outDir, 'daily-signal-card.svg');
  writeFileSync(jsonPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  writeFileSync(svgPath, svg, 'utf8');

  return { payload, svg, jsonPath, svgPath };
}

async function main(): Promise<void> {
  const offline = process.argv.includes('--offline');
  const { payload, jsonPath, svgPath } = await generateDailySignal({ offline });
  console.log(`Daily signal generated (mode=${payload.dataSnapshot.mode}, hasUrlInBody=${payload.hasUrlInBody}):`);
  console.log(`  JSON: ${jsonPath}`);
  console.log(`  SVG:  ${svgPath}`);
}

const isEntry = Boolean(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href);
if (isEntry) {
  main().catch(err => {
    console.error('Daily signal generation failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
