import { readFileSync } from 'node:fs';
import { DEFAULT_USD_BRL_FALLBACK, evaluateLandedCost, parseLandedCostRequest } from '../tax-engine.ts';
import type { BrazilUfCode, MarketplaceChannel } from '../types.ts';
import {
  BASE_CSS,
  BRAND_MARK_SVG,
  FONT_LINKS_HTML,
  THEME_INIT_SCRIPT,
  THEME_TOGGLE_HTML,
  THEME_TOGGLE_SCRIPT,
  escapeHtml,
} from './theme.ts';

let cachedAppsScript: string | null = null;

function loadAppsScriptTemplate(): string {
  if (cachedAppsScript !== null) return cachedAppsScript;
  const scriptUrl = new URL('../../templates/google-sheets-addon.gs', import.meta.url);
  cachedAppsScript = readFileSync(scriptUrl, 'utf8');
  return cachedAppsScript;
}

interface SampleSkuSpec {
  sku: string;
  fobUsd: number;
  freightUsd: number;
  uf: BrazilUfCode;
  channel: MarketplaceChannel;
  retailPriceBrl: number;
}

const SAMPLE_SPECS: readonly SampleSkuSpec[] = [
  { sku: 'LED lamp · Shopee', fobUsd: 15, freightUsd: 5, uf: 'SP', channel: 'shopee_br', retailPriceBrl: 199 },
  { sku: 'Phone case · ML', fobUsd: 12, freightUsd: 5, uf: 'RJ', channel: 'mercadolivre', retailPriceBrl: 159 },
  { sku: 'Hair clip · TikTok', fobUsd: 9, freightUsd: 5, uf: 'MG', channel: 'tiktok_shop_br', retailPriceBrl: 119 },
  { sku: 'Sticker set · Shopee', fobUsd: 8, freightUsd: 5, uf: 'PA', channel: 'shopee_br', retailPriceBrl: 79.9 },
];

function computeSampleRow(spec: SampleSkuSpec): {
  sku: string;
  fob: string;
  uf: string;
  price: string;
  landed: string;
  cliff: string;
  warn: boolean;
} {
  const parsed = parseLandedCostRequest({
    fobUsd: spec.fobUsd,
    freightUsd: spec.freightUsd,
    destinationUf: spec.uf,
    channel: spec.channel,
    retailPriceBrl: spec.retailPriceBrl,
    usdBrlRate: DEFAULT_USD_BRL_FALLBACK,
  });
  if (!parsed.ok) {
    throw new Error(`Invalid sheets sample spec for ${spec.sku}: ${parsed.error.message}`);
  }
  const lc = evaluateLandedCost(parsed.value, DEFAULT_USD_BRL_FALLBACK);
  const mp = lc.marketplaces[0]!;
  const isRts = lc.recommendedRegime === 'remessa_conforme' && Boolean(lc.remessaConforme?.eligible);
  const icmsPct = isRts
    ? lc.remessaConforme!.icmsRatePct
    : lc.formalImport?.icmsRatePct ?? lc.stateReference.internalIcmsPct;
  const regimeShort = isRts ? 'RTS' : 'Formal';
  const parts = [
    `$${lc.activeLandedCostUsd.toFixed(2)}`,
    `(R$${lc.activeLandedCostBrl.toFixed(2)})`,
    regimeShort,
    `ICMS ${icmsPct}%`,
  ];
  if (typeof mp.netMarginPct === 'number') {
    parts.push(`Margin ${mp.netMarginPct.toFixed(1)}%`);
  }
  const cliff = mp.cliffWarnings[0];
  return {
    sku: spec.sku,
    fob: spec.fobUsd.toFixed(2),
    uf: spec.uf,
    price: spec.retailPriceBrl.toFixed(2),
    landed: parts.join(' | '),
    cliff: cliff ? cliff.message : 'OK - No cliff triggered',
    warn: cliff?.severity === 'warning',
  };
}

// Sample rows for the spreadsheet preview, computed dynamically by the real tax engine
// at DEFAULT_USD_BRL_FALLBACK with the formula's default $5 freight.
const SAMPLE_ROWS = SAMPLE_SPECS.map(computeSampleRow);

const EXAMPLE_FORMULA_OUTPUT = (() => {
  const parsed = parseLandedCostRequest({
    fobUsd: 25,
    freightUsd: 5,
    destinationUf: 'PA',
    channel: 'shopee_br',
    retailPriceBrl: 85,
    usdBrlRate: DEFAULT_USD_BRL_FALLBACK,
  });
  if (!parsed.ok) return '$37.04 | (R$210.37) | RTS | ICMS 19% | Margin ...';
  const lc = evaluateLandedCost(parsed.value, DEFAULT_USD_BRL_FALLBACK);
  return `$${lc.activeLandedCostUsd.toFixed(2)} | (R$${lc.activeLandedCostBrl.toFixed(2)}) | RTS | ICMS ${lc.remessaConforme?.icmsRatePct ?? 19}% | Margin ...`;
})();

const SHEETS_CSS = `
    .hero { padding: 40px 0 56px; border-bottom: 1px solid var(--line-strong); }
    .hero-grid { display: grid; grid-template-columns: minmax(0, 0.86fr) minmax(0, 1.14fr); gap: 38px; align-items: center; }
    .hero h1 {
      font-family: var(--display); font-weight: 800; letter-spacing: 0.02em; text-transform: uppercase;
      line-height: 0.98; font-size: clamp(34px, 4.5vw, 54px); margin: 14px 0 14px; color: var(--ink);
    }
    .lead { font-size: 16px; color: var(--muted); margin: 0 0 24px; max-width: 540px; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .status { font-family: var(--mono); font-size: 12px; color: var(--green); font-weight: 700; min-height: 20px; margin-top: 12px; }

    /* Concourse Spreadsheet Preview */
    .sheet { overflow: hidden; box-shadow: var(--shadow); border: 1px solid var(--line-strong); background: var(--flap); border-radius: var(--radius-md); }
    .sheet-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; border-bottom: 1px solid var(--line-strong); background: var(--chassis-2); font-family: var(--mono); font-size: 11.5px; }
    .sheet-bar .file { font-weight: 700; color: var(--ink-2); text-transform: uppercase; letter-spacing: 0.06em; }
    .formula-bar { display: flex; align-items: center; gap: 10px; padding: 9px 14px; border-bottom: 1px solid var(--line); font-family: var(--mono); font-size: 12px; background: var(--bg-deep); }
    .formula-bar .ref { color: var(--muted); min-width: 26px; font-weight: 700; }
    .formula-bar .fx { font-weight: 800; color: var(--amber-ink); }
    .formula-bar code { color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .formula-bar code b { color: var(--amber-ink); }
    .grid-scroll { overflow-x: auto; scrollbar-gutter: stable; }
    .grid { width: 100%; min-width: 560px; border-collapse: separate; border-spacing: 0; table-layout: fixed; font-size: 12px; font-variant-numeric: tabular-nums; }
    .grid th, .grid td { border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); padding: 8px 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; }
    .grid thead th { background: var(--chassis-3); color: var(--muted); font-family: var(--mono); font-weight: 700; font-size: 10.5px; text-align: center; }
    .grid tbody th { background: var(--chassis-3); color: var(--muted); font-family: var(--mono); font-weight: 700; text-align: center; }
    .grid .col-head td { font-family: var(--mono); font-weight: 700; color: var(--ink); background: var(--bg-deep); text-transform: uppercase; font-size: 10.5px; letter-spacing: 0.05em; }
    .grid td { color: var(--ink-2); }
    .grid td.n { text-align: right; font-family: var(--mono); }
    .grid td.out { color: var(--green); font-family: var(--mono); font-size: 11px; }
    .grid td.warn { color: var(--warn-ink); background: var(--amber-soft); font-family: var(--mono); font-size: 11px; font-weight: 700; }
    .grid td.ok { color: var(--muted); font-family: var(--mono); font-size: 11px; }
    .grid td.selected { box-shadow: inset 0 0 0 2px var(--amber-ink); background: var(--amber-soft); color: var(--ink); font-weight: 700; }

    /* Horizontal Setup Steps Board */
    .steps { border: 1px solid var(--line-strong); border-radius: var(--radius-md); background: var(--flap); overflow: hidden; }
    .step { display: grid; grid-template-columns: 64px 220px minmax(0, 1fr); gap: 18px; align-items: center; padding: 18px 20px; border-bottom: 1px solid var(--line); }
    .step:last-child { border-bottom: 0; }
    .step-num { justify-content: center; width: 44px; height: 40px; font-family: var(--display); font-size: 22px; font-weight: 800; background: var(--badge-bg); color: var(--badge-ink); }
    .step h3 { margin: 0; font-family: var(--display); font-size: 22px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; color: var(--ink); }
    .step p { margin: 0; color: var(--muted); font-size: 14px; }
    .step code, .panel code { font-size: 12px; background: var(--chassis-3); color: var(--amber-ink); padding: 2px 6px; border-radius: 2px; overflow-wrap: anywhere; }

    .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 18px; align-items: start; }
    .panel { padding: 24px; }
    .panel h3 { margin: 0 0 8px; font-family: var(--display); font-size: 24px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; color: var(--ink); }
    .panel > p { color: var(--muted); font-size: 14px; margin: 0 0 14px; }
    .table-scroll { overflow-x: auto; scrollbar-gutter: stable; }
    .formula-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12.5px; }
    .formula-table th, .formula-table td { padding: 12px 10px 12px 0; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
    .formula-table th { color: var(--muted); font-family: var(--mono); font-weight: 700; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.07em; }
    .formula-table td code { background: none; padding: 0; font-size: 12px; color: var(--ink-2); }
    .formula-table td:first-child code { color: var(--amber-ink); font-weight: 700; }
    .panel pre.code { font-size: 12px; }
    .panel pre.code code { background: none; padding: 0; font-size: inherit; color: var(--code-ink); }

    .script-section { background: var(--bg-deep); border-top: 1px solid var(--line-strong); }
    .script-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
    .script-head h2 { margin: 0; font-family: var(--display); font-weight: 800; letter-spacing: 0.03em; text-transform: uppercase; font-size: clamp(24px, 3vw, 34px); color: var(--ink); }
    .script-head .file { font-family: var(--mono); font-size: 12px; color: var(--muted); margin-top: 4px; }
    .script-section pre.code { max-height: 480px; background: var(--code-bg); border-color: var(--code-line); }

    @media (max-width: 980px) {
      .hero-grid, .split { grid-template-columns: minmax(0, 1fr); }
      .step { grid-template-columns: 52px minmax(0, 1fr); gap: 8px 14px; }
      .step p { grid-column: 2; }
    }
    @media (max-width: 640px) {
      .hero { padding: 28px 0 40px; }
      .hero-actions .btn { flex: 1 1 100%; }
      .nav-links > a { display: none; }
      .panel { padding: 18px; }
    }
    @media (max-width: 340px) { .brand-text { display: none; } }
`;

export function renderSheetsHtml(): string {
  const scriptSource = loadAppsScriptTemplate();

  const sampleRows = SAMPLE_ROWS.map((row, i) => `
                <tr>
                  <th scope="row">${i + 2}</th>
                  <td>${escapeHtml(row.sku)}</td>
                  <td class="n">${row.fob}</td>
                  <td>${row.uf}</td>
                  <td class="n">${row.price}</td>
                  <td class="out${i === 1 ? ' selected' : ''}" title="${escapeHtml(row.landed)}">${escapeHtml(row.landed)}</td>
                  <td class="${row.warn ? 'warn' : 'ok'}" title="${escapeHtml(row.cliff)}">${escapeHtml(row.cliff)}</td>
                </tr>`).join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#f4f2ec" />
  <title>Free Google Sheets &amp; Feishu Add-in — Brazil Trade Intel</title>
  <meta name="description" content="Drop =BR_LANDED_COST() and =BR_CLIFF_ALERT() directly into Google Sheets or Feishu/Lark. 10 free calculations per month, zero login, Lei 15.502/2026 &amp; 27 UFs." />
  <meta property="og:title" content="Free Google Sheets Formula for Brazil 2026 Taxes — Brazil Trade Intel" />
  <meta property="og:description" content="=BR_LANDED_COST(25, &quot;PA&quot;, &quot;shopee_br&quot;, 85) &amp; =BR_CLIFF_ALERT() — 10 free SKUs/mo. Instant setup in 60 seconds." />
  <meta name="twitter:card" content="summary" />
  ${FONT_LINKS_HTML}
  <link rel="icon" href="data:image/svg+xml,${encodeURIComponent(BRAND_MARK_SVG.replace('class="brand-mark" ', 'xmlns="http://www.w3.org/2000/svg" '))}" />
  ${THEME_INIT_SCRIPT}
  <style>${BASE_CSS}${SHEETS_CSS}</style>
</head>
<body>
  <header class="site-header">
    <div class="container nav">
      <a href="/" class="brand">${BRAND_MARK_SVG}<span class="brand-text">Brazil Trade Intel</span></a>
      <nav class="nav-links" aria-label="Primary">
        <a href="/#calculator">Calculator</a>
        <a href="/#pricing">Pricing</a>
        <a href="/#quickstart">API &amp; MCP</a>
        <span class="lang-switch" aria-label="Language">
          <a href="/" hreflang="en">EN</a>
          <a href="/pt" hreflang="pt-BR">PT-BR</a>
          <a href="/cn" hreflang="zh-CN">中文</a>
        </span>
        ${THEME_TOGGLE_HTML}
      </nav>
    </div>
  </header>

  <main>
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <span class="lamp">FREE · 10 SKUS / MONTH · ZERO CARD</span>
          <h1>Brazil 2026 taxes, right inside your pricing sheet.</h1>
          <p class="lead">
            Paste one zero-dependency Apps Script into Google Sheets (or call it from Feishu/Lark) to get live
            Lei 15.502/2026 landed costs, 27-UF ICMS, and Shopee R$80 / Mercado Livre R$79 cliff warnings in every row.
          </p>
          <div class="hero-actions">
            <button type="button" id="copy-script-btn" class="btn btn-primary">Copy Apps Script</button>
            <a href="/#pricing" class="btn btn-ghost">Unlock 1,000 SKUs ($19)</a>
          </div>
          <div id="copy-status" class="status" aria-live="polite"></div>
        </div>

        <div class="sheet" role="img" aria-label="Spreadsheet preview: BR_LANDED_COST and BR_CLIFF_ALERT results for four sample SKUs">
          <div class="sheet-bar"><span class="file">BRAZIL PRICING — LIVE SHEET</span><span class="lamp">ENGINE SYNCED</span></div>
          <div class="formula-bar"><span class="ref">F3</span><span class="fx">fx</span><code>=<b>BR_LANDED_COST</b>(C3, D3, "mercadolivre", E3)</code></div>
          <div class="grid-scroll" tabindex="0" role="region" aria-label="Sample Google Sheets landed-cost rows">
            <table class="grid" aria-hidden="true">
              <colgroup><col style="width:30px" /><col style="width:21%" /><col style="width:10%" /><col style="width:7%" /><col style="width:11%" /><col style="width:31%" /><col /></colgroup>
              <thead><tr><th></th><th>B</th><th>C</th><th>D</th><th>E</th><th>F</th><th>G</th></tr></thead>
              <tbody>
                <tr class="col-head"><th scope="row">1</th><td>SKU</td><td>FOB $</td><td>UF</td><td>Price</td><td>BR_LANDED_COST</td><td>BR_CLIFF_ALERT</td></tr>${sampleRows}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-head">
          <h2>Three steps, no add-on install.</h2>
        </div>
        <div class="steps" aria-label="3-step setup guide">
          <div class="step">
            <div class="step-num flap-cell">01</div>
            <h3>Open Apps Script</h3>
            <p>In Google Sheets, go to <strong>Extensions &rarr; Apps Script</strong>, clear the starter code, and paste the script below. Save.</p>
          </div>
          <div class="step">
            <div class="step-num flap-cell">02</div>
            <h3>Set email or API key</h3>
            <p>Reload the Sheet and open <strong>Brazil Trade Intel &rarr; Set Email (10 free/mo)</strong>. Only a SHA-256 hash is stored on our server.</p>
          </div>
          <div class="step">
            <div class="step-num flap-cell">03</div>
            <h3>Run formulas</h3>
            <p>Type <code>=BR_LANDED_COST(A2, "PA", "shopee_br", D2)</code> or <code>=BR_CLIFF_ALERT(A2, "SP", "mercadolivre", D2)</code> in any row.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="section" style="padding-top: 0;">
      <div class="container split">
        <div class="card panel">
          <h3>Available Formulas</h3>
          <p>Channels: <code>shopee_br</code> · <code>mercadolivre</code> · <code>tiktok_shop_br</code> · <code>amazon_br</code>. Freight defaults to $5.</p>
          <div class="table-scroll" tabindex="0" role="region" aria-label="Available spreadsheet formulas">
            <table class="formula-table">
              <thead>
                <tr><th>Formula</th><th>Example</th><th>Returns</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>=BR_LANDED_COST(fobUsd, uf, channel, retailPriceBrl, [freightUsd])</code></td>
                  <td><code>=BR_LANDED_COST(25, "PA", "shopee_br", 85)</code></td>
                  <td><code>${escapeHtml(EXAMPLE_FORMULA_OUTPUT)}</code></td>
                </tr>
                <tr>
                  <td><code>=BR_CLIFF_ALERT(fobUsd, uf, channel, retailPriceBrl, [freightUsd])</code></td>
                  <td><code>=BR_CLIFF_ALERT(25, "SP", "mercadolivre", 79)</code></td>
                  <td>Cliff warning or <code>OK - No cliff triggered</code></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="card panel">
          <h3>Feishu / Lark Bitable (飞书多维表格)</h3>
          <p>
            Add an <strong>Automation / HTTP Request</strong> step sending <code>POST https://br.acity.me/v1/sheets/calc</code>
            with header <code>content-type: application/json</code> and body:
          </p>
          <pre class="code"><code>{
  "email": "you@company.com",
  "fobUsd": 25,
  "freightUsd": 5,
  "uf": "PA",
  "channel": "shopee_br",
  "retailPriceBrl": 85
}</code></pre>
          <p style="margin: 14px 0 0;">
            Write back <code>$.summary</code> and <code>$.cliffAlert</code> into your table columns. Paid users can replace <code>email</code> with <code>apiKey</code> (or pass <code>x-api-key</code>).
          </p>
        </div>
      </div>
    </section>

    <section class="section script-section">
      <div class="container">
        <div class="script-head">
          <div>
            <h2>Paste this into Extensions &rarr; Apps Script</h2>
            <div class="file">templates/google-sheets-addon.gs</div>
          </div>
          <button type="button" id="copy-script-btn-2" class="btn btn-accent">Copy Script</button>
        </div>
        <pre class="code"><code id="apps-script-source">${escapeHtml(scriptSource)}</code></pre>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand">
          <a href="/" class="brand">${BRAND_MARK_SVG}<span>Brazil Trade Intel</span></a>
          <p>Endpoint: <code>POST https://br.acity.me/v1/sheets/calc</code></p>
        </div>
        <nav class="footer-links" aria-label="Footer">
          <a href="/">/</a>
          <a href="/pt">/pt</a>
          <a href="/cn">/cn</a>
          <a href="/llms.txt">/llms.txt</a>
          <a href="/openapi.json">/openapi.json</a>
          <a href="/v1/healthz">/v1/healthz</a>
        </nav>
      </div>
      <p class="compliance">Zero plaintext email stored (SHA-256 hash only).</p>
    </div>
  </footer>

  <script>
    (function () {
      var codeEl = document.getElementById('apps-script-source');
      var statusEl = document.getElementById('copy-status');
      var copiedMsg = 'Copied! Paste into Extensions -> Apps Script.';
      function copyScript(ev) {
        var text = codeEl ? codeEl.textContent : '';
        var btn = ev && ev.currentTarget;
        function done(msg) {
          statusEl.textContent = msg;
          if (btn && msg === copiedMsg) {
            if (!btn.hasAttribute('data-label')) btn.setAttribute('data-label', btn.textContent);
            var label = btn.getAttribute('data-label');
            btn.textContent = 'Copied ✓';
            setTimeout(function () { btn.textContent = label; }, 1800);
          }
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            done(copiedMsg);
          }).catch(function () {
            done('Copy failed — please select the script block manually.');
          });
        } else {
          var ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try {
            document.execCommand('copy');
            done(copiedMsg);
          } catch (e) {
            done('Select the script block and press Ctrl/Cmd+C.');
          }
          document.body.removeChild(ta);
        }
      }
      document.getElementById('copy-script-btn').addEventListener('click', copyScript);
      document.getElementById('copy-script-btn-2').addEventListener('click', copyScript);
    })();
  </script>
  ${THEME_TOGGLE_SCRIPT}
</body>
</html>`;
}
