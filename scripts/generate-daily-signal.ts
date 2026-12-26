import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fetchBcbFxSnapshot } from '../src/connectors/bcb.ts';
import { fetchComexNcmTrend } from '../src/connectors/comex-stat.ts';
import { createHttpClient } from '../src/connectors/http.ts';
import { evaluateBrazilTrade } from '../src/service.ts';
import { DEFAULT_USD_BRL_FALLBACK } from '../src/tax-engine.ts';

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
  watermarkDomain: 'br.acity.me';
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
  const maxUsd = Math.max(data.formalSpLandedUsd, data.paLandedUsd, data.spLandedUsd, data.sampleCustomsUsd) * 1.12;
  const barX = 290;
  const maxBarW = 570; // barX + maxBarW === 860, leaving >= 270px for right-side labels inside x=1130.
  const barWidth = (val: number) => Math.max(12, Math.min(maxBarW, Math.round((val / maxUsd) * maxBarW)));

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

  <!-- Header (x=48..1152) -->
  <text x="48" y="62" fill="#34d399" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" font-weight="700" letter-spacing="2">BRAZIL TRADE INTEL</text>
  <text x="296" y="62" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="15">DAILY SIGNAL</text>
  <text x="1152" y="62" text-anchor="end" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16">${escapeXml(data.date)}</text>

  <text x="48" y="112" fill="#f8fafc" font-family="system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="34" font-weight="700">2026 Cross-Border Landed Cost &amp; FX Snapshot</text>
  <line x1="48" y1="136" x2="1152" y2="136" stroke="#1e293b" stroke-width="1.5"/>

  <!-- 3 KPI Cards (3 * 348 + 2 * 30 = 1104, x=48..1152) -->
  <g font-family="system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif">
    <rect x="48" y="158" width="348" height="116" rx="12" fill="#132036" stroke="#24344f"/>
    <text x="72" y="190" fill="#94a3b8" font-size="13" font-weight="600">USD / BRL PTAX &amp; CNY / BRL</text>
    <text x="72" y="232" fill="#f8fafc" font-size="32" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${data.usdBrlRate.toFixed(4)}</text>
    <text x="72" y="257" fill="#34d399" font-size="13">CNY/BRL ${data.cnyBrlRate.toFixed(4)} · ${escapeXml(data.fxSource)}</text>

    <rect x="426" y="158" width="348" height="116" rx="12" fill="#132036" stroke="#24344f"/>
    <text x="450" y="190" fill="#94a3b8" font-size="13" font-weight="600">RTS LANDED ($${data.sampleCustomsUsd.toFixed(0)} CIF · LEI 15.502/26)</text>
    <text x="450" y="232" fill="#f8fafc" font-size="30" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">$${data.spLandedUsd.toFixed(2)} SP</text>
    <text x="450" y="257" fill="#fbbf24" font-size="13">R$ ${data.spLandedBrl.toFixed(2)} · PA (${data.paIcmsPct}%): $${data.paLandedUsd.toFixed(2)}</text>

    <rect x="804" y="158" width="348" height="116" rx="12" fill="#132036" stroke="#24344f"/>
    <text x="828" y="190" fill="#94a3b8" font-size="13" font-weight="600">COMEX NCM ${escapeXml(data.comexNcmChapter)} (CN -&gt; BR)</text>
    <text x="828" y="232" fill="#34d399" font-size="32" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${escapeXml(fmtSignedPct(data.comexMomPct))}</text>
    <text x="828" y="257" fill="#94a3b8" font-size="13">MoM · YoY ${escapeXml(fmtSignedPct(data.comexYoyPct))} (${escapeXml(data.comexLatestPeriod)})</text>
  </g>

  <!-- Bar Chart Panel (x=48..1152, barX + barWidth <= 860, labels <= 1130) -->
  <rect x="48" y="296" width="1104" height="216" rx="12" fill="#0f1a2e" stroke="#24344f"/>
  <text x="72" y="328" fill="#e2e8f0" font-family="system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="16" font-weight="700">Sample SKU Landed Cost ($32 FOB + $8 Freight = $40 CIF · Lei 15.502/2026)</text>

  <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14">
    <text x="72" y="368" fill="#94a3b8">Customs Value (CIF)</text>
    <rect x="${barX}" y="352" width="${customsW}" height="24" rx="5" fill="#475569"/>
    <text x="${barX + customsW + 12}" y="369" fill="#e2e8f0">$${data.sampleCustomsUsd.toFixed(2)}</text>

    <text x="72" y="408" fill="#94a3b8">Remessa SP (${data.spIcmsPct}% ICMS)</text>
    <rect x="${barX}" y="392" width="${spW}" height="24" rx="5" fill="#10b981"/>
    <text x="${barX + spW + 12}" y="409" fill="#34d399">$${data.spLandedUsd.toFixed(2)} (R$ ${data.spLandedBrl.toFixed(2)})</text>

    <text x="72" y="448" fill="#94a3b8">Remessa PA (${data.paIcmsPct}% ICMS)</text>
    <rect x="${barX}" y="432" width="${paW}" height="24" rx="5" fill="#0ea5e9"/>
    <text x="${barX + paW + 12}" y="449" fill="#38bdf8">$${data.paLandedUsd.toFixed(2)} (R$ ${data.paLandedBrl.toFixed(2)})</text>

    <text x="72" y="488" fill="#94a3b8">Formal Import (1-unit)</text>
    <rect x="${barX}" y="472" width="${formalW}" height="24" rx="5" fill="#f59e0b"/>
    <text x="${barX + formalW + 12}" y="489" fill="#fbbf24">$${data.formalSpLandedUsd.toFixed(2)}</text>
  </g>

  <!-- Price Cliff Alert Banner (text comfortably inside x=72..1128) -->
  <rect x="48" y="534" width="1104" height="68" rx="10" fill="#2c1d07" stroke="#b45309" stroke-width="1.5"/>
  <text x="72" y="563" fill="#fbbf24" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="700">PRICE-CLIFF ALERT · SHOPEE BR</text>
  <text x="72" y="587" fill="#fef3c7" font-family="system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="15">R$ ${data.cliffSamplePriceBrl.toFixed(2)} crosses the R$ ${data.cliffThresholdBrl.toFixed(0)} fee jump — cap listing at R$ ${data.cliffRecommendedBelowBrl.toFixed(2)} to protect margin.</text>

  <!-- Footer -->
  <text x="48" y="640" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">Sources: BCB SGS PTAX · Frankfurter FX · MDIC Comex Stat · Lei 15.502/2026 RTS</text>
  <text x="1152" y="640" text-anchor="end" fill="#34d399" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="15" font-weight="700">br.acity.me</text>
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

  let usdBrlRate = DEFAULT_USD_BRL_FALLBACK;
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

  // Strictly NO URL or domain inside the X post text (avoid X's 13x outbound URL penalty),
  // and keep strictly <= 280 characters for standard X posting limits.
  const text = [
    `Brazil cross-border signal (${date}):`,
    ``,
    `• USD/BRL PTAX: ${dataSnapshot.usdBrlRate.toFixed(4)} | CNY/BRL: ${dataSnapshot.cnyBrlRate.toFixed(4)}`,
    `• $40 CIF (Lei 15.502/2026): SP $${dataSnapshot.spLandedUsd.toFixed(2)} vs PA $${dataSnapshot.paLandedUsd.toFixed(2)}`,
    `• NCM 3304 (CN->BR): ${fmtSignedPct(dataSnapshot.comexYoyPct)} YoY`,
    `• Shopee BR cliff: R$${dataSnapshot.cliffSamplePriceBrl.toFixed(0)} hits R$${dataSnapshot.cliffThresholdBrl.toFixed(0)} jump — test R$${dataSnapshot.cliffRecommendedBelowBrl.toFixed(2)}`,
    ``,
    `Chart attached. Official public data.`,
  ].join('\n');

  assertNoUrlInPostText(text);
  assert.ok(text.length <= 280, `X post body exceeded 280 chars (${text.length})`);

  const payload: DailySignalPostPayload = {
    account: '@JimmerAI',
    automated: true,
    automatedReminder: 'Keep X automated account label enabled on @JimmerAI; never paste outbound URLs in the post body.',
    hasUrlInBody: false,
    watermarkDomain: 'br.acity.me',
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
  const outDirIdx = process.argv.indexOf('--out-dir');
  const outDir = outDirIdx >= 0 && process.argv[outDirIdx + 1] ? process.argv[outDirIdx + 1] : undefined;
  const { payload, jsonPath, svgPath } = await generateDailySignal({ offline, outDir });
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
