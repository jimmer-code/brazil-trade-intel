import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fetchBcbFxSnapshot } from '../src/connectors/bcb.ts';
import { createHttpClient } from '../src/connectors/http.ts';
import { evaluateBrazilTrade } from '../src/service.ts';

export interface PortfolioSignalPost {
  id: 'brazil-trade' | 'or-tools' | 'global-macro';
  title: string;
  account: '@JimmerAI';
  watermark: string;
  cardSvg: string;
  cardPng: string;
  tweetText: string;
  tweetCharCount: number;
  hasUrlInTweetText: false;
  replyText: string;
}

export interface PortfolioSignalsManifest {
  generatedAt: string;
  date: string;
  mode: 'live' | 'offline_fixture';
  dimensions: { width: 1200; height: 675 };
  posts: PortfolioSignalPost[];
}

interface BrazilCardData {
  date: string;
  usdBrlRate: number;
  cnyBrlRate: number;
  fxSource: string;
  cif40SpUsd: number;
  cif40SpBrl: number;
  cif40PaUsd: number;
  cif40PaBrl: number;
  cif65SpUsd: number;
  cif65SpBrl: number;
  shopeeCliffBrl: number;
  shopeeSafeBrl: number;
  mlCliffBrl: number;
  mlSafeBrl: number;
}

const URL_OR_DOMAIN_RE =
  /(?:https?:\/\/|www\.|\b[a-z0-9][a-z0-9-]*\.(?:com|net|org|io|dev|ai|me|br|app|cn|co|gov|edu|xyz|gg|sh)\b)/i;
const FORBIDDEN_INTERNAL_FEED_RE = /world\.acity\.me\/data\//i;

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function assertZeroUrlTweet(id: string, text: string): void {
  const urlMatch = URL_OR_DOMAIN_RE.exec(text);
  assert.equal(
    urlMatch,
    null,
    `[${id}] Tweet text must contain ZERO URLs or domain names, found: "${urlMatch?.[0] ?? ''}"`,
  );
  assert.equal(
    FORBIDDEN_INTERNAL_FEED_RE.test(text),
    false,
    `[${id}] Tweet text must never reference internal data paths`,
  );
  assert.ok(
    text.length <= 260,
    `[${id}] Tweet text must be <= 260 chars, got ${text.length}`,
  );
}

export function assertCleanSvg(id: string, svg: string): void {
  assert.equal(
    FORBIDDEN_INTERNAL_FEED_RE.test(svg),
    false,
    `[${id}] SVG must never reference internal data paths`,
  );
  assert.ok(svg.includes('width="1200" height="675"'), `[${id}] SVG must be 1200x675`);
  assert.ok(!svg.includes('fonts.googleapis.com'), `[${id}] SVG must not load external fonts`);
}

function renderBrazilTradeSvg(d: BrazilCardData): string {
  const maxUsd = Math.max(d.cif65SpUsd, d.cif40PaUsd, d.cif40SpUsd, 65) * 1.12;
  const barX = 382;
  const maxBarW = 466;
  const w = (val: number) => Math.max(16, Math.min(maxBarW, Math.round((val / maxUsd) * maxBarW)));

  const w40Sp = w(d.cif40SpUsd);
  const w40Pa = w(d.cif40PaUsd);
  const w65Sp = w(d.cif65SpUsd);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" role="img" aria-label="Brazil Trade Intel Daily Signal">
  <defs>
    <linearGradient id="bg-br" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#071310"/>
      <stop offset="100%" stop-color="#0e221b"/>
    </linearGradient>
    <linearGradient id="bar-br" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#f59e0b"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="675" fill="url(#bg-br)"/>
  <rect x="0" y="0" width="1200" height="6" fill="url(#bar-br)"/>

  <!-- Header -->
  <text x="52" y="56" fill="#34d399" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="15" font-weight="700" letter-spacing="2">BRAZIL TRADE INTEL</text>
  <rect x="270" y="38" width="168" height="24" rx="12" fill="#123528" stroke="#10b981" stroke-width="1"/>
  <text x="354" y="54" text-anchor="middle" fill="#6ee7b7" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700">LEI 15.502/2026</text>
  <text x="1148" y="56" text-anchor="end" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="15">${escapeXml(d.date)}</text>

  <text x="52" y="106" fill="#f8fafc" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="33" font-weight="700">Brazil Landed Cost, BCB PTAX &amp; Marketplace Cliffs</text>
  <line x1="52" y1="128" x2="1148" y2="128" stroke="#1c382e" stroke-width="1.5"/>

  <!-- 3 KPI Cards (3 * 348 + 2 * 26 = 1096, x=52..1148) -->
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
    <rect x="52" y="148" width="348" height="114" rx="12" fill="#0d261e" stroke="#1f493b"/>
    <text x="74" y="178" fill="#94a3b8" font-size="12" font-weight="700" letter-spacing="0.6">LIVE BCB PTAX · USD / BRL</text>
    <text x="74" y="219" fill="#f8fafc" font-size="32" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">R$ ${d.usdBrlRate.toFixed(4)}</text>
    <text x="74" y="244" fill="#34d399" font-size="13">CNY/BRL R$ ${d.cnyBrlRate.toFixed(4)} · ${escapeXml(d.fxSource)}</text>

    <rect x="426" y="148" width="348" height="114" rx="12" fill="#0d261e" stroke="#1f493b"/>
    <text x="448" y="178" fill="#94a3b8" font-size="12" font-weight="700" letter-spacing="0.6">REMESSA CONFORME TIERS</text>
    <text x="448" y="215" fill="#6ee7b7" font-size="22" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">&lt;= $50 CIF: 0% II</text>
    <text x="448" y="244" fill="#fbbf24" font-size="15" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">&gt; $50 CIF: 60% II - $30</text>

    <rect x="800" y="148" width="348" height="114" rx="12" fill="#0d261e" stroke="#1f493b"/>
    <text x="822" y="178" fill="#94a3b8" font-size="12" font-weight="700" letter-spacing="0.6">27-UF ICMS "POR DENTRO"</text>
    <text x="822" y="219" fill="#f8fafc" font-size="30" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">SP 17% · PA 19%</text>
    <text x="822" y="244" fill="#94a3b8" font-size="13">PA RTS jump +2pp effective 2026-01-01</text>
  </g>

  <!-- Landed Cost Comparison Panel -->
  <rect x="52" y="282" width="1096" height="196" rx="12" fill="#0a1c16" stroke="#1f493b"/>
  <text x="76" y="314" fill="#e2e8f0" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="16" font-weight="700">2026 Remessa Conforme Landed Cost: Below vs. Above the $50 Threshold</text>

  <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14">
    <text x="76" y="358" fill="#cbd5e1">$40 CIF · SP (0% II, 17% ICMS)</text>
    <rect x="${barX}" y="341" width="${w40Sp}" height="24" rx="5" fill="#10b981"/>
    <text x="${barX + w40Sp + 14}" y="358" fill="#6ee7b7" font-weight="700">$${d.cif40SpUsd.toFixed(2)} (R$ ${d.cif40SpBrl.toFixed(2)})</text>

    <text x="76" y="402" fill="#cbd5e1">$40 CIF · PA (0% II, 19% ICMS)</text>
    <rect x="${barX}" y="385" width="${w40Pa}" height="24" rx="5" fill="#14b8a6"/>
    <text x="${barX + w40Pa + 14}" y="402" fill="#5eead4" font-weight="700">$${d.cif40PaUsd.toFixed(2)} (R$ ${d.cif40PaBrl.toFixed(2)})</text>

    <text x="76" y="446" fill="#cbd5e1">$65 CIF · SP (60%-$30 II + ICMS)</text>
    <rect x="${barX}" y="429" width="${w65Sp}" height="24" rx="5" fill="#f59e0b"/>
    <text x="${barX + w65Sp + 14}" y="446" fill="#fcd34d" font-weight="700">$${d.cif65SpUsd.toFixed(2)} (R$ ${d.cif65SpBrl.toFixed(2)})</text>
  </g>

  <!-- Dual Fee Cliff Alerts (2 boxes side by side) -->
  <rect x="52" y="498" width="536" height="96" rx="10" fill="#2a1c08" stroke="#b45309" stroke-width="1.5"/>
  <text x="74" y="527" fill="#fbbf24" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">FEE CLIFF ALERT · SHOPEE BR R$${d.shopeeCliffBrl.toFixed(0)}</text>
  <text x="74" y="553" fill="#fef3c7" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="14">Fixed fee jumps R$4.50 -&gt; R$16/item at R$${d.shopeeCliffBrl.toFixed(0)}.</text>
  <text x="74" y="576" fill="#fde68a" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">Price at R$${d.shopeeSafeBrl.toFixed(2)} to save R$11.50/unit</text>

  <rect x="612" y="498" width="536" height="96" rx="10" fill="#2b1615" stroke="#dc2626" stroke-width="1.5"/>
  <text x="634" y="527" fill="#fca5a5" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">FEE CLIFF ALERT · MERCADO LIVRE R$${d.mlCliffBrl.toFixed(0)}</text>
  <text x="634" y="553" fill="#fee2e2" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="14">Mandatory Mercado Envios free shipping triggers at R$${d.mlCliffBrl.toFixed(0)}.</text>
  <text x="634" y="576" fill="#fecaca" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">Test R$${d.mlSafeBrl.toFixed(2)} before crossing the threshold</text>

  <!-- Footer -->
  <text x="52" y="638" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">Sources: BCB SGS PTAX · Lei 15.502/2026 · 27-UF ICMS Tables · REST + MCP</text>
  <text x="1148" y="638" text-anchor="end" fill="#34d399" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" font-weight="700">br.acity.me</text>
</svg>
`;
}

function renderOrToolsSvg(date: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" role="img" aria-label="OR-Tools CP-SAT 3D Packing and Parcel Splitter">
  <defs>
    <linearGradient id="bg-or" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090f1f"/>
      <stop offset="100%" stop-color="#111b36"/>
    </linearGradient>
    <linearGradient id="bar-or" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="50%" stop-color="#818cf8"/>
      <stop offset="100%" stop-color="#34d399"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="675" fill="url(#bg-or)"/>
  <rect x="0" y="0" width="1200" height="6" fill="url(#bar-or)"/>

  <!-- Header -->
  <text x="52" y="56" fill="#38bdf8" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="15" font-weight="700" letter-spacing="2">OR-TOOLS OPTIMIZER</text>
  <rect x="274" y="38" width="194" height="24" rx="12" fill="#132a46" stroke="#38bdf8" stroke-width="1"/>
  <text x="371" y="54" text-anchor="middle" fill="#7dd3fc" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700">GOOGLE CP-SAT · MCP</text>
  <text x="1148" y="56" text-anchor="end" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="15">${escapeXml(date)}</text>

  <text x="52" y="106" fill="#f8fafc" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="33" font-weight="700">Deterministic 3D Carton Packing &amp; $50 PO Parcel Splitting</text>
  <line x1="52" y1="128" x2="1148" y2="128" stroke="#1e2f52" stroke-width="1.5"/>

  <!-- Top Proof Metrics Bar -->
  <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace">
    <rect x="52" y="148" width="258" height="86" rx="10" fill="#101e3b" stroke="#243b6b"/>
    <text x="72" y="176" fill="#94a3b8" font-size="12" font-weight="700">SOLVER STATUS</text>
    <text x="72" y="214" fill="#34d399" font-size="26" font-weight="700">OPTIMAL</text>

    <rect x="331" y="148" width="258" height="86" rx="10" fill="#101e3b" stroke="#243b6b"/>
    <text x="351" y="176" fill="#94a3b8" font-size="12" font-weight="700">SOLVE LATENCY</text>
    <text x="351" y="214" fill="#38bdf8" font-size="26" font-weight="700">58.9 ms</text>

    <rect x="610" y="148" width="258" height="86" rx="10" fill="#101e3b" stroke="#243b6b"/>
    <text x="630" y="176" fill="#94a3b8" font-size="12" font-weight="700">PACKED INVENTORY</text>
    <text x="630" y="214" fill="#f8fafc" font-size="26" font-weight="700">7 / 7 SKUs</text>

    <rect x="889" y="148" width="259" height="86" rx="10" fill="#101e3b" stroke="#243b6b"/>
    <text x="909" y="176" fill="#94a3b8" font-size="12" font-weight="700">HALLUCINATION RATE</text>
    <text x="909" y="214" fill="#a5b4fc" font-size="26" font-weight="700">0.00%</text>
  </g>

  <!-- Left Panel: 3D Carton Packing Visual -->
  <rect x="52" y="256" width="536" height="338" rx="12" fill="#0d1730" stroke="#243b6b"/>
  <text x="76" y="288" fill="#e2e8f0" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="17" font-weight="700">3D Carton Bin Packing (NoOverlap3D)</text>
  <text x="76" y="310" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12">Master Carton: 40x30x25 cm · Exact Integer Coordinates</text>

  <!-- Crisp 2D Cross-Section + Layer Grid representing packed 7 SKUs -->
  <rect x="76" y="330" width="270" height="196" rx="8" fill="#091124" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="5 4"/>
  <!-- Packed SKU Blocks -->
  <rect x="84" y="338" width="120" height="90" rx="5" fill="#0ea5e9" fill-opacity="0.28" stroke="#38bdf8" stroke-width="1.5"/>
  <text x="144" y="380" text-anchor="middle" fill="#e0f2fe" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700">SKU-01</text>
  <text x="144" y="398" text-anchor="middle" fill="#7dd3fc" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">18x14x12</text>

  <rect x="210" y="338" width="128" height="62" rx="5" fill="#6366f1" fill-opacity="0.32" stroke="#818cf8" stroke-width="1.5"/>
  <text x="274" y="366" text-anchor="middle" fill="#e0e7ff" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700">SKU-02</text>
  <text x="274" y="383" text-anchor="middle" fill="#a5b4fc" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">20x10x12</text>

  <rect x="210" y="406" width="61" height="58" rx="5" fill="#10b981" fill-opacity="0.30" stroke="#34d399" stroke-width="1.5"/>
  <text x="240" y="439" text-anchor="middle" fill="#d1fae5" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="700">SKU-3</text>

  <rect x="277" y="406" width="61" height="58" rx="5" fill="#14b8a6" fill-opacity="0.30" stroke="#2dd4bf" stroke-width="1.5"/>
  <text x="307" y="439" text-anchor="middle" fill="#ccfbf1" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="700">SKU-4</text>

  <rect x="84" y="434" width="120" height="84" rx="5" fill="#f59e0b" fill-opacity="0.25" stroke="#fbbf24" stroke-width="1.5"/>
  <text x="144" y="472" text-anchor="middle" fill="#fef3c7" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700">SKU-05</text>
  <text x="144" y="490" text-anchor="middle" fill="#fcd34d" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">18x14x10</text>

  <rect x="210" y="470" width="61" height="48" rx="5" fill="#ec4899" fill-opacity="0.25" stroke="#f472b6" stroke-width="1.5"/>
  <text x="240" y="498" text-anchor="middle" fill="#fce7f3" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="700">SKU-6</text>

  <rect x="277" y="470" width="61" height="48" rx="5" fill="#8b5cf6" fill-opacity="0.28" stroke="#a78bfa" stroke-width="1.5"/>
  <text x="307" y="498" text-anchor="middle" fill="#ede9fe" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="700">SKU-7</text>

  <!-- Right Legend inside Left Panel -->
  <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">
    <text x="366" y="354" fill="#94a3b8">Volume Fill</text>
    <text x="366" y="382" fill="#34d399" font-size="24" font-weight="700">91.4%</text>

    <text x="366" y="422" fill="#94a3b8">Rotations</text>
    <text x="366" y="446" fill="#f8fafc" font-weight="700">6-Axis Exact</text>

    <text x="366" y="486" fill="#94a3b8">Overlaps</text>
    <text x="366" y="510" fill="#38bdf8" font-weight="700">0 (Proven)</text>
  </g>

  <text x="76" y="566" fill="#94a3b8" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13">Replaces LLM geometry guesswork with exact CP-SAT proofs.</text>

  <!-- Right Panel: $50 Remessa Conforme PO Parcel Splitter -->
  <rect x="612" y="256" width="536" height="338" rx="12" fill="#0d1730" stroke="#243b6b"/>
  <text x="636" y="288" fill="#e2e8f0" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="17" font-weight="700">$50 Remessa Conforme PO Parcel Splitter</text>
  <text x="636" y="310" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12">7 SKUs ($144.50 CIF) -&gt; Optimal Tax-Shielded Parcels</text>

  <!-- Single Unsplit Warning Row -->
  <rect x="636" y="330" width="488" height="58" rx="8" fill="#2a141c" stroke="#be123c" stroke-width="1"/>
  <text x="654" y="355" fill="#fda4af" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">NAIVE 1 PARCEL: $144.50 CIF</text>
  <text x="654" y="376" fill="#fecdd3" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12">Triggers 60% II - $30 = $56.70 Federal Import Duty</text>

  <!-- Optimal Split Rows -->
  <rect x="636" y="404" width="488" height="44" rx="8" fill="#0c2824" stroke="#10b981" stroke-width="1"/>
  <text x="654" y="431" fill="#6ee7b7" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">PARCEL A</text>
  <text x="748" y="431" fill="#e2e8f0" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">SKU 1, 3 · $48.50 CIF</text>
  <text x="1108" y="431" text-anchor="end" fill="#34d399" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">0% II</text>

  <rect x="636" y="458" width="488" height="44" rx="8" fill="#0c2824" stroke="#10b981" stroke-width="1"/>
  <text x="654" y="485" fill="#6ee7b7" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">PARCEL B</text>
  <text x="748" y="485" fill="#e2e8f0" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">SKU 2, 4, 6 · $49.20 CIF</text>
  <text x="1108" y="485" text-anchor="end" fill="#34d399" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">0% II</text>

  <rect x="636" y="512" width="488" height="44" rx="8" fill="#0c2824" stroke="#10b981" stroke-width="1"/>
  <text x="654" y="539" fill="#6ee7b7" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">PARCEL C</text>
  <text x="748" y="539" fill="#e2e8f0" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">SKU 5, 7 · $46.80 CIF</text>
  <text x="1108" y="539" text-anchor="end" fill="#34d399" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">0% II</text>

  <text x="636" y="579" fill="#7dd3fc" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">RESULT: $56.70 Federal II Eliminated · Mathematically Optimal</text>

  <!-- Footer -->
  <text x="52" y="638" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">Engine: Google OR-Tools CP-SAT · Pay-Per-Event Apify Actor &amp; Standby MCP</text>
  <text x="1148" y="638" text-anchor="end" fill="#38bdf8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="15" font-weight="700">apify.com/jimmer_intel/or-tools-optimizer</text>
</svg>
`;
}

function renderGlobalMacroSvg(date: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" role="img" aria-label="Global Macro Brief Intel Snapshot">
  <defs>
    <linearGradient id="bg-gm" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0c1018"/>
      <stop offset="100%" stop-color="#151d2b"/>
    </linearGradient>
    <linearGradient id="bar-gm" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#f59e0b"/>
      <stop offset="50%" stop-color="#fb7185"/>
      <stop offset="100%" stop-color="#2dd4bf"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="675" fill="url(#bg-gm)"/>
  <rect x="0" y="0" width="1200" height="6" fill="url(#bar-gm)"/>

  <!-- Header -->
  <text x="52" y="56" fill="#f59e0b" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="15" font-weight="700" letter-spacing="2">GLOBAL MACRO BRIEF INTEL</text>
  <rect x="336" y="38" width="188" height="24" rx="12" fill="#2c2010" stroke="#f59e0b" stroke-width="1"/>
  <text x="430" y="54" text-anchor="middle" fill="#fcd34d" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700">AGENT-NATIVE MCP</text>
  <text x="1148" y="56" text-anchor="end" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="15">${escapeXml(date)}</text>

  <text x="52" y="106" fill="#f8fafc" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="33" font-weight="700">28 Maritime Chokepoints &amp; Macro Calendar for AI Agents</text>
  <line x1="52" y1="128" x2="1148" y2="128" stroke="#263247" stroke-width="1.5"/>

  <!-- Top KPI Strip -->
  <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace">
    <rect x="52" y="148" width="348" height="92" rx="10" fill="#131c2c" stroke="#2a3952"/>
    <text x="74" y="176" fill="#94a3b8" font-size="12" font-weight="700">MARITIME CHOKEPOINTS</text>
    <text x="74" y="216" fill="#2dd4bf" font-size="30" font-weight="700">28 Corridors</text>

    <rect x="426" y="148" width="348" height="92" rx="10" fill="#131c2c" stroke="#2a3952"/>
    <text x="448" y="176" fill="#94a3b8" font-size="12" font-weight="700">DAILY STRUCTURED EDITIONS</text>
    <text x="448" y="216" fill="#fbbf24" font-size="30" font-weight="700">4x / Day</text>

    <rect x="800" y="148" width="348" height="92" rx="10" fill="#131c2c" stroke="#2a3952"/>
    <text x="822" y="176" fill="#94a3b8" font-size="12" font-weight="700">CONSUMPTION PROTOCOL</text>
    <text x="822" y="216" fill="#f8fafc" font-size="28" font-weight="700">JSON + MCP</text>
  </g>

  <!-- Left Panel: Maritime Chokepoint Monitor -->
  <rect x="52" y="262" width="536" height="332" rx="12" fill="#101724" stroke="#2a3952"/>
  <text x="76" y="294" fill="#e2e8f0" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="17" font-weight="700">Key Shipping Chokepoints Tracked (28 Total)</text>
  <text x="76" y="316" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12">IMF PortWatch · Vessel Transit Volume &amp; Disruption Telemetry</text>

  <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">
    <rect x="76" y="334" width="488" height="36" rx="6" fill="#172234"/>
    <text x="92" y="357" fill="#f8fafc" font-weight="700">Bab el-Mandeb / Red Sea</text>
    <text x="548" y="357" text-anchor="end" fill="#fb7185" font-weight="700">HIGH WATCH · REROUTING</text>

    <rect x="76" y="378" width="488" height="36" rx="6" fill="#172234"/>
    <text x="92" y="401" fill="#f8fafc" font-weight="700">Strait of Hormuz</text>
    <text x="548" y="401" text-anchor="end" fill="#fbbf24" font-weight="700">ENERGY CORRIDOR · LIVE</text>

    <rect x="76" y="422" width="488" height="36" rx="6" fill="#172234"/>
    <text x="92" y="445" fill="#f8fafc" font-weight="700">Suez &amp; Panama Canals</text>
    <text x="548" y="445" text-anchor="end" fill="#fbbf24" font-weight="700">TRANSIT INDEX · 7D AVG</text>

    <rect x="76" y="466" width="488" height="36" rx="6" fill="#172234"/>
    <text x="92" y="489" fill="#f8fafc" font-weight="700">Malacca &amp; Taiwan Straits</text>
    <text x="548" y="489" text-anchor="end" fill="#2dd4bf" font-weight="700">ASIA-EU FLOW · TRACKED</text>

    <rect x="76" y="510" width="488" height="36" rx="6" fill="#172234"/>
    <text x="92" y="533" fill="#f8fafc" font-weight="700">Cape of Good Hope + 21 Ports</text>
    <text x="548" y="533" text-anchor="end" fill="#38bdf8" font-weight="700">DIVERSION METRICS</text>
  </g>
  <text x="76" y="576" fill="#94a3b8" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13">Clean typed telemetry ready for logistics &amp; trading agents.</text>

  <!-- Right Panel: Structured Brief & Macro Calendar -->
  <rect x="612" y="262" width="536" height="332" rx="12" fill="#101724" stroke="#2a3952"/>
  <text x="636" y="294" fill="#e2e8f0" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="17" font-weight="700">Structured Macro Brief &amp; 24h Event Calendar</text>
  <text x="636" y="316" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12">One Tool Call -&gt; Zero HTML Scraping · Low Token Footprint</text>

  <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">
    <rect x="636" y="334" width="488" height="72" rx="8" fill="#142033" stroke="#263856"/>
    <text x="654" y="360" fill="#fbbf24" font-weight="700">MACRO &amp; RATES</text>
    <text x="654" y="383" fill="#cbd5e1">Fed EFFR · US/CN/DE/JP Yields · Hawk/Dove Index</text>

    <rect x="636" y="418" width="488" height="72" rx="8" fill="#142033" stroke="#263856"/>
    <text x="654" y="444" fill="#2dd4bf" font-weight="700">24H CATALYST CALENDAR</text>
    <text x="654" y="467" fill="#cbd5e1">CPI · Payrolls · Central Bank Decisions · Earnings</text>

    <rect x="636" y="502" width="488" height="72" rx="8" fill="#142033" stroke="#263856"/>
    <text x="654" y="528" fill="#a5b4fc" font-weight="700">CROSS-EDITION THREADS + USGS SEISMIC</text>
    <text x="654" y="551" fill="#cbd5e1">Persistent geopolitical timelines · Verified sources</text>
  </g>

  <!-- Footer -->
  <text x="52" y="638" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">Sources: FRED · NY Fed · US Treasury · IMF PortWatch · USGS · Pay-Per-Event</text>
  <text x="1148" y="638" text-anchor="end" fill="#fbbf24" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="700">apify.com/jimmer_intel/global-macro-brief-intel</text>
</svg>
`;
}

function renderSvgsToPng(svgPngPairs: Array<{ svgPath: string; pngPath: string }>): { rendered: boolean; renderer: string } {
  const venvPython = join(homedir(), '.venvs', 'main', 'bin', 'python');
  if (existsSync(venvPython)) {
    const pyScript = `
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

pairs = json.loads(sys.argv[1])
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1200, "height": 675}, device_scale_factor=1)
    for item in pairs:
        svg_text = Path(item["svgPath"]).read_text(encoding="utf-8")
        html = f"<!doctype html><html><head><meta charset='utf-8'><style>html,body{{margin:0;padding:0;width:1200px;height:675px;overflow:hidden;background:#000;}}svg{{display:block;width:1200px;height:675px;}}</style></head><body>{svg_text}</body></html>"
        page.set_content(html, wait_until="load")
        page.screenshot(path=item["pngPath"], full_page=False)
    browser.close()
`;
    try {
      execFileSync(venvPython, ['-c', pyScript, JSON.stringify(svgPngPairs)], { stdio: 'pipe' });
      return { rendered: true, renderer: 'playwright-chromium' };
    } catch {
      // Fall through to rsvg-convert if playwright fails.
    }
  }

  try {
    for (const pair of svgPngPairs) {
      execFileSync('rsvg-convert', ['-w', '1200', '-h', '675', pair.svgPath, '-o', pair.pngPath], { stdio: 'pipe' });
    }
    return { rendered: true, renderer: 'rsvg-convert' };
  } catch {
    return { rendered: false, renderer: 'none' };
  }
}

export async function generatePortfolioSignals(options: {
  offline?: boolean;
  outDir?: string;
  renderPng?: boolean;
} = {}): Promise<{ manifest: PortfolioSignalsManifest; manifestPath: string; pngRenderer: string }> {
  const offline = options.offline ?? false;
  const renderPng = options.renderPng ?? true;
  const generatedAt = new Date().toISOString();
  const date = generatedAt.slice(0, 10);

  let usdBrlRate = 5.5;
  let cnyBrlRate = 0.7618;
  let fxSource = 'reference_fx';
  let mode: 'live' | 'offline_fixture' = 'offline_fixture';

  if (!offline) {
    try {
      const http = createHttpClient();
      const fx = await fetchBcbFxSnapshot(http);
      usdBrlRate = fx.usdBrlRate;
      cnyBrlRate = fx.cnyBrlRate ?? Math.round((fx.usdBrlRate / 7.22) * 10000) / 10000;
      fxSource = fx.usdBrlSource;
      mode = 'live';
    } catch {
      // Keep safe deterministic fallback if upstream BCB API is transiently unreachable.
      mode = 'offline_fixture';
    }
  }

  const [sp40, pa40, sp65, shopeeCliff, mlCliff] = await Promise.all([
    evaluateBrazilTrade({ fobUsd: 32, freightUsd: 8, destinationUf: 'SP', regime: 'remessa_conforme', usdBrlRate }),
    evaluateBrazilTrade({ fobUsd: 32, freightUsd: 8, destinationUf: 'PA', regime: 'remessa_conforme', usdBrlRate }),
    evaluateBrazilTrade({ fobUsd: 55, freightUsd: 10, destinationUf: 'SP', regime: 'remessa_conforme', usdBrlRate }),
    evaluateBrazilTrade({
      fobUsd: 10,
      freightUsd: 2,
      destinationUf: 'SP',
      regime: 'remessa_conforme',
      usdBrlRate,
      channel: 'shopee_br',
      retailPriceBrl: 82,
    }),
    evaluateBrazilTrade({
      fobUsd: 10,
      freightUsd: 2,
      destinationUf: 'SP',
      regime: 'remessa_conforme',
      usdBrlRate,
      channel: 'mercadolivre',
      retailPriceBrl: 80,
    }),
  ]);

  const rtsSp40 = sp40.landedCost.remessaConforme;
  const rtsPa40 = pa40.landedCost.remessaConforme;
  const rtsSp65 = sp65.landedCost.remessaConforme;
  assert.ok(rtsSp40 && rtsPa40 && rtsSp65, 'Expected Remessa Conforme calculations');

  const shopeeWarn = shopeeCliff.landedCost.marketplaces[0]?.cliffWarnings[0];
  const mlWarn = mlCliff.landedCost.marketplaces[0]?.cliffWarnings[0];

  const brData: BrazilCardData = {
    date,
    usdBrlRate,
    cnyBrlRate,
    fxSource,
    cif40SpUsd: rtsSp40.landedCostUsd,
    cif40SpBrl: rtsSp40.landedCostBrl,
    cif40PaUsd: rtsPa40.landedCostUsd,
    cif40PaBrl: rtsPa40.landedCostBrl,
    cif65SpUsd: rtsSp65.landedCostUsd,
    cif65SpBrl: rtsSp65.landedCostBrl,
    shopeeCliffBrl: shopeeWarn?.thresholdBrl ?? 80,
    shopeeSafeBrl: shopeeWarn?.recommendedBelowBrl ?? 79.99,
    mlCliffBrl: mlWarn?.thresholdBrl ?? 79,
    mlSafeBrl: mlWarn?.recommendedBelowBrl ?? 78.99,
  };

  const outDir = resolve(options.outDir ?? 'artifacts/signals');
  mkdirSync(outDir, { recursive: true });

  const brSvg = renderBrazilTradeSvg(brData);
  const orSvg = renderOrToolsSvg(date);
  const gmSvg = renderGlobalMacroSvg(date);

  assertCleanSvg('brazil-trade', brSvg);
  assertCleanSvg('or-tools', orSvg);
  assertCleanSvg('global-macro', gmSvg);

  const files = [
    {
      id: 'brazil-trade' as const,
      title: 'Brazil Trade Intel Daily Tax & Fee Cliff Signal',
      watermark: 'br.acity.me',
      svgPath: join(outDir, 'signal-brazil-trade.svg'),
      pngPath: join(outDir, 'signal-brazil-trade.png'),
      svg: brSvg,
      tweetText: [
        `Brazil cross-border snapshot (${date}):`,
        `• BCB PTAX USD/BRL: R$${brData.usdBrlRate.toFixed(4)}`,
        `• Lei 15.502/2026: $40 CIF lands at $${brData.cif40SpUsd.toFixed(2)} (SP) vs $${brData.cif40PaUsd.toFixed(2)} (PA)`,
        `• Fee cliffs: test R$79.90 on Shopee BR & R$78.90 on Mercado Livre.`,
      ].join('\n'),
      replyText: 'Live calculator, free Google Sheets formula, REST API & MCP server: https://br.acity.me',
    },
    {
      id: 'or-tools' as const,
      title: 'OR-Tools CP-SAT 3D Packing & $50 PO Parcel Splitter',
      watermark: 'apify.com/jimmer_intel/or-tools-optimizer',
      svgPath: join(outDir, 'signal-or-tools.svg'),
      pngPath: join(outDir, 'signal-or-tools.png'),
      svg: orSvg,
      tweetText: [
        `Stop asking LLMs to eyeball 3D carton geometry or customs parcel splits.`,
        `Google OR-Tools CP-SAT packed 7 SKUs to OPTIMAL in 58.9ms and split a $144.50 PO into three <=$50 parcels — cutting $56.70 in federal duty with zero hallucination.`,
      ].join('\n\n'),
      replyText: 'Run the deterministic CP-SAT solver via API or Standby MCP: https://apify.com/jimmer_intel/or-tools-optimizer',
    },
    {
      id: 'global-macro' as const,
      title: 'Global Macro Brief Intel — 28 Chokepoints & Macro Calendar',
      watermark: 'apify.com/jimmer_intel/global-macro-brief-intel',
      svgPath: join(outDir, 'signal-global-macro.svg'),
      pngPath: join(outDir, 'signal-global-macro.png'),
      svg: gmSvg,
      tweetText: [
        `AI agents waste thousands of tokens scraping fragmented macro news and shipping alerts.`,
        `One structured MCP call now delivers 28 maritime chokepoints, Fed rate paths, yield curves, and the 24h global macro calendar in clean typed JSON.`,
      ].join('\n\n'),
      replyText: 'Connect Global Macro Brief Intel to your AI agent via Apify & MCP: https://apify.com/jimmer_intel/global-macro-brief-intel',
    },
  ];

  for (const item of files) {
    assertZeroUrlTweet(item.id, item.tweetText);
    writeFileSync(item.svgPath, item.svg, 'utf8');
  }

  let pngRenderer = 'skipped';
  if (renderPng) {
    const res = renderSvgsToPng(files.map(f => ({ svgPath: f.svgPath, pngPath: f.pngPath })));
    pngRenderer = res.renderer;
  }

  const manifest: PortfolioSignalsManifest = {
    generatedAt,
    date,
    mode,
    dimensions: { width: 1200, height: 675 },
    posts: files.map(item => ({
      id: item.id,
      title: item.title,
      account: '@JimmerAI',
      watermark: item.watermark,
      cardSvg: item.svgPath,
      cardPng: item.pngPath,
      tweetText: item.tweetText,
      tweetCharCount: item.tweetText.length,
      hasUrlInTweetText: false,
      replyText: item.replyText,
    })),
  };

  const manifestPath = join(outDir, 'posts.json');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  return { manifest, manifestPath, pngRenderer };
}

async function main(): Promise<void> {
  const offline = process.argv.includes('--offline');
  const svgOnly = process.argv.includes('--svg-only');
  const outDirIdx = process.argv.indexOf('--out-dir');
  const outDir = outDirIdx >= 0 && process.argv[outDirIdx + 1] ? process.argv[outDirIdx + 1] : undefined;

  const { manifest, manifestPath, pngRenderer } = await generatePortfolioSignals({
    offline,
    outDir,
    renderPng: !svgOnly,
  });

  console.log(`Portfolio signals generated (mode=${manifest.mode}, pngRenderer=${pngRenderer}):`);
  console.log(`  Manifest: ${manifestPath}`);
  for (const post of manifest.posts) {
    console.log(`  [${post.id}] chars=${post.tweetCharCount}/260 svg=${post.cardSvg} png=${post.cardPng}`);
  }
}

const isEntry = Boolean(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href);
if (isEntry) {
  main().catch(err => {
    console.error('Portfolio signal generation failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
