import { PLAN_LIST } from '../billing/plans.ts';
import { BRAZIL_UF_CODES } from '../types.ts';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderLandingHtml(): string {
  const ufOptions = BRAZIL_UF_CODES.map(
    uf => `<option value="${uf}"${uf === 'SP' ? ' selected' : ''}>${uf}</option>`,
  ).join('');

  const pricingCards = PLAN_LIST.map(plan => {
    const cadence = plan.billing === 'one_time' ? 'one-time' : '/mo';
    const featureItems = plan.features.map(f => `<li>${escapeHtml(f)}</li>`).join('');
    const highlightClass = plan.code === 'pro_monthly' ? ' card-featured' : '';
    const badge = plan.code === 'pro_monthly' ? '<span class="pill-accent">Most popular</span>' : '';
    return `
      <article class="card pricing-card${highlightClass}" data-plan="${plan.code}">
        <div class="pricing-head">
          <h3>${escapeHtml(plan.name)}</h3>
          ${badge}
        </div>
        <div class="price-row">
          <span class="price">$${plan.priceUsd}</span>
          <span class="cadence">${cadence}</span>
        </div>
        <p class="credits-label">${escapeHtml(plan.creditsLabel)}</p>
        <p class="plan-desc">${escapeHtml(plan.description)}</p>
        <ul class="feature-list">${featureItems}</ul>
        <form class="checkout-form" data-plan-code="${plan.code}">
          <label class="sr-only" for="email-${plan.code}">Work email for ${escapeHtml(plan.name)}</label>
          <input id="email-${plan.code}" name="email" type="email" required placeholder="you@company.com" autocomplete="email" />
          <button type="submit" class="btn ${plan.code === 'pro_monthly' ? 'btn-primary' : 'btn-secondary'}">
            Buy ${escapeHtml(plan.name)}
          </button>
          <div class="checkout-status" aria-live="polite"></div>
        </form>
      </article>
    `;
  }).join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Brazil Trade Intel — Landed-Cost, Tax &amp; Marketplace API</title>
  <meta name="description" content="Zero-PII API &amp; MCP server for 2026 Brazil Remessa Conforme, formal import cascading tax, 27-UF ICMS/DIFAL, BCB FX, and marketplace fee cliffs." />
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --ink: #0f172a;
      --muted: #475569;
      --subtle: #64748b;
      --border: #e2e8f0;
      --border-strong: #cbd5e1;
      --accent: #047857;
      --accent-hover: #065f46;
      --accent-soft: #ecfdf5;
      --accent-border: #a7f3d0;
      --warn-bg: #fffbeb;
      --warn-border: #fde68a;
      --warn-ink: #92400e;
      --err-ink: #b91c1c;
      --code-bg: #0f172a;
      --code-ink: #e2e8f0;
      --radius: 12px;
      --shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -12px rgba(15, 23, 42, 0.08);
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    code, pre, .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .sr-only {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
    }
    .container { max-width: 1120px; margin: 0 auto; padding: 0 20px; }
    header {
      position: sticky; top: 0; z-index: 20;
      background: rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--border);
    }
    .nav {
      display: flex; align-items: center; justify-content: space-between;
      height: 64px; gap: 16px;
    }
    .brand {
      display: flex; align-items: center; gap: 10px;
      font-weight: 700; color: var(--ink); letter-spacing: -0.02em; font-size: 16px;
    }
    .brand-mark {
      width: 28px; height: 28px; border-radius: 7px;
      background: var(--accent); color: #fff;
      display: inline-flex; align-items: center; justify-content: center;
      font-size: 13px; font-weight: 800; letter-spacing: -0.03em;
    }
    .nav-links { display: flex; align-items: center; gap: 20px; font-size: 14px; }
    .nav-links a { color: var(--muted); font-weight: 500; }
    .nav-links a:hover { color: var(--ink); text-decoration: none; }
    .hero { padding: 56px 0 40px; }
    .badge {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 5px 12px; border-radius: 999px;
      background: var(--accent-soft); border: 1px solid var(--accent-border);
      color: var(--accent); font-size: 12px; font-weight: 600; letter-spacing: 0.01em;
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
    h1 {
      margin: 18px 0 14px;
      font-size: clamp(32px, 5vw, 48px);
      line-height: 1.08;
      letter-spacing: -0.035em;
      max-width: 780px;
    }
    .lead {
      font-size: 17px; color: var(--muted); max-width: 680px; margin: 0 0 26px;
    }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 12px; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center;
      padding: 10px 18px; border-radius: 8px; font-size: 14px; font-weight: 600;
      border: 1px solid transparent; cursor: pointer; transition: background 0.15s, border-color 0.15s;
      text-decoration: none;
    }
    .btn:hover { text-decoration: none; }
    .btn-primary { background: var(--accent); color: #fff; }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-secondary { background: var(--surface); color: var(--ink); border-color: var(--border-strong); }
    .btn-secondary:hover { background: #f1f5f9; }
    .btn:disabled { opacity: 0.65; cursor: not-allowed; }
    .trust-strip {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px; margin-top: 36px;
    }
    .trust-item {
      background: var(--surface); border: 1px solid var(--border); border-radius: 10px;
      padding: 14px 16px;
    }
    .trust-item strong { display: block; font-size: 14px; color: var(--ink); }
    .trust-item span { font-size: 12.5px; color: var(--subtle); }
    section { padding: 36px 0; }
    .section-head { margin-bottom: 22px; }
    .section-head h2 { margin: 0 0 6px; font-size: 26px; letter-spacing: -0.025em; }
    .section-head p { margin: 0; color: var(--muted); font-size: 15px; }
    .card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius); box-shadow: var(--shadow); padding: 22px;
    }
    .calc-grid {
      display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 20px;
    }
    .form-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 14px;
    }
    .field label {
      display: block; font-size: 12.5px; font-weight: 600; color: var(--muted); margin-bottom: 5px;
    }
    .field input, .field select {
      width: 100%; padding: 9px 11px; border-radius: 8px;
      border: 1px solid var(--border-strong); font-size: 14px; color: var(--ink); background: #fff;
    }
    .field input:focus, .field select:focus {
      outline: 2px solid var(--accent-border); border-color: var(--accent);
    }
    .calc-note { font-size: 12px; color: var(--subtle); margin: 12px 0 0; }
    .metrics {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px;
    }
    .metric {
      border: 1px solid var(--border); border-radius: 9px; padding: 11px 13px; background: #f8fafc;
    }
    .metric-label { font-size: 11.5px; color: var(--subtle); text-transform: uppercase; letter-spacing: 0.04em; }
    .metric-value { font-size: 19px; font-weight: 700; margin-top: 2px; color: var(--ink); }
    .metric-sub { font-size: 12px; color: var(--muted); }
    .regime-table { width: 100%; border-collapse: collapse; font-size: 13.5px; margin-top: 8px; }
    .regime-table th, .regime-table td {
      padding: 8px 6px; border-bottom: 1px solid var(--border); text-align: left;
    }
    .regime-table th { color: var(--subtle); font-weight: 600; font-size: 12px; }
    .regime-table td.num, .regime-table th.num { text-align: right; }
    .warning-box {
      margin-top: 12px; padding: 10px 12px; border-radius: 8px;
      background: var(--warn-bg); border: 1px solid var(--warn-border);
      color: var(--warn-ink); font-size: 13px;
    }
    .error-msg { color: var(--err-ink); font-size: 13px; margin-top: 8px; }
    .pricing-grid {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px;
    }
    .pricing-card { display: flex; flex-direction: column; }
    .card-featured { border-color: var(--accent); box-shadow: 0 1px 2px rgba(4, 120, 87, 0.08), 0 12px 28px -12px rgba(4, 120, 87, 0.22); }
    .pricing-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .pricing-head h3 { margin: 0; font-size: 18px; }
    .pill-accent {
      font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent); border: 1px solid var(--accent-border);
    }
    .price-row { display: flex; align-items: baseline; gap: 5px; margin: 14px 0 4px; }
    .price { font-size: 36px; font-weight: 800; letter-spacing: -0.03em; }
    .cadence { color: var(--subtle); font-size: 14px; }
    .credits-label { font-weight: 600; font-size: 13.5px; color: var(--accent); margin: 0 0 10px; }
    .plan-desc { color: var(--muted); font-size: 13.5px; margin: 0 0 14px; }
    .feature-list { list-style: none; padding: 0; margin: 0 0 18px; flex: 1; font-size: 13.5px; color: var(--ink); }
    .feature-list li { padding: 4px 0 4px 18px; position: relative; }
    .feature-list li::before { content: "✓"; position: absolute; left: 0; color: var(--accent); font-weight: 700; }
    .checkout-form { display: flex; flex-direction: column; gap: 8px; }
    .checkout-form input {
      padding: 9px 11px; border-radius: 8px; border: 1px solid var(--border-strong); font-size: 13.5px;
    }
    .checkout-status { font-size: 12.5px; color: var(--muted); min-height: 18px; }
    .tabs { display: flex; gap: 8px; margin-bottom: 12px; }
    .tab {
      padding: 6px 12px; border-radius: 7px; font-size: 13px; font-weight: 600;
      border: 1px solid var(--border-strong); background: var(--surface); color: var(--muted); cursor: pointer;
    }
    .tab.active { background: var(--ink); color: #fff; border-color: var(--ink); }
    pre.code {
      margin: 0; padding: 16px; border-radius: 10px; background: var(--code-bg);
      color: var(--code-ink); overflow-x: auto; font-size: 12.5px; line-height: 1.55;
    }
    .hidden { display: none; }
    footer {
      margin-top: 40px; border-top: 1px solid var(--border); background: var(--surface); padding: 26px 0 36px;
      font-size: 13px; color: var(--subtle);
    }
    .footer-inner {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;
    }
    .footer-links { display: flex; gap: 16px; flex-wrap: wrap; }
    .compliance {
      margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--border);
      color: var(--muted); font-size: 12.5px;
    }
    @media (max-width: 900px) {
      .calc-grid, .pricing-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 600px) {
      .nav-links a.hide-mobile { display: none; }
      .form-grid, .metrics { grid-template-columns: 1fr; }
      .hero { padding-top: 36px; }
    }
  </style>
</head>
<body>
  <header>
    <div class="container nav">
      <a href="/" class="brand">
        <span class="brand-mark">BT</span>
        <span>Brazil Trade Intel</span>
      </a>
      <nav class="nav-links" aria-label="Primary">
        <a href="#calculator" class="hide-mobile">Calculator</a>
        <a href="#pricing">Pricing</a>
        <a href="#quickstart" class="hide-mobile">API &amp; MCP</a>
        <a href="/openapi.json" class="hide-mobile">OpenAPI</a>
        <a href="/llms.txt">llms.txt</a>
      </nav>
    </div>
  </header>

  <main class="container">
    <section class="hero">
      <span class="badge"><span class="dot"></span>Zero-PII &bull; Lei 15.502/2026 Remessa Conforme &bull; 27 Brazilian UFs</span>
      <h1>Brazil landed-cost &amp; tax intelligence for APIs and AI agents.</h1>
      <p class="lead">
        Compute exact Lei 15.502/2026 Remessa Conforme (0% II &le;$50; 60% &minus; $30 above $50) vs. formal import cascading taxes, ICMS &ldquo;por dentro&rdquo; across all 27 UFs,
        live BCB PTAX FX, CEP-to-UF routing, NCM trade momentum, and Shopee / Mercado Livre / TikTok Shop / Amazon BR fee cliffs.
      </p>
      <div class="hero-actions">
        <a href="#calculator" class="btn btn-primary">Try live calculator</a>
        <a href="#pricing" class="btn btn-secondary">View USD pricing</a>
      </div>
      <div class="trust-strip">
        <div class="trust-item"><strong>27 UFs + PA 19% RTS</strong><span>Updated 2026 modal ICMS &amp; interstate DIFAL rules.</span></div>
        <div class="trust-item"><strong>4 marketplace fee engines</strong><span>Shopee R$80/100/200, ML R$79, TikTok R$50 cliffs.</span></div>
        <div class="trust-item"><strong>REST + JSON-RPC 2.0 MCP</strong><span>Drop straight into backend services or agent toolkits.</span></div>
        <div class="trust-item"><strong>SHA-256 key vault</strong><span>Plaintext keys are never stored in SQLite or logs.</span></div>
      </div>
    </section>

    <section id="calculator">
      <div class="section-head">
        <h2>Interactive landed-cost demo</h2>
        <p>Powered by <code>POST /v1/demo/landed-cost</code> (deterministic tax &amp; fee math; external scraping connectors disabled on the public demo).</p>
      </div>
      <div class="calc-grid">
        <form id="demo-form" class="card">
          <div class="form-grid">
            <div class="field">
              <label for="fobUsd">FOB value (USD)</label>
              <input id="fobUsd" name="fobUsd" type="number" step="0.01" min="0.01" value="25" required />
            </div>
            <div class="field">
              <label for="freightUsd">Freight (USD)</label>
              <input id="freightUsd" name="freightUsd" type="number" step="0.01" min="0" value="5" required />
            </div>
            <div class="field">
              <label for="destinationUf">Destination UF</label>
              <select id="destinationUf" name="destinationUf">${ufOptions}</select>
            </div>
            <div class="field">
              <label for="regime">Tax regime</label>
              <select id="regime" name="regime">
                <option value="compare" selected>Compare RTS vs. Formal</option>
                <option value="remessa_conforme">Remessa Conforme (RTS)</option>
                <option value="formal_import">Formal Import</option>
              </select>
            </div>
            <div class="field">
              <label for="channel">Marketplace channel</label>
              <select id="channel" name="channel">
                <option value="shopee_br" selected>Shopee Brasil</option>
                <option value="tiktok_shop_br">TikTok Shop Brasil</option>
                <option value="mercadolivre">Mercado Livre Brasil</option>
                <option value="amazon_br">Amazon Brasil</option>
              </select>
            </div>
            <div class="field">
              <label for="retailPriceBrl">Retail price (BRL)</label>
              <input id="retailPriceBrl" name="retailPriceBrl" type="number" step="0.01" min="0.01" value="85" required />
            </div>
          </div>
          <div style="margin-top: 16px; display: flex; align-items: center; gap: 12px;">
            <button type="submit" id="calc-submit" class="btn btn-primary">Calculate landed cost</button>
            <span class="calc-note" style="margin: 0;">Rate limit: 15 req/min per IP</span>
          </div>
          <p class="calc-note">Demo uses default/cached USD/BRL reference FX (R$ 5.50). Paid API keys support live BCB PTAX, CEP routing, Comex Stat &amp; ANVISA checks.</p>
          <div id="calc-error" class="error-msg" role="alert"></div>
        </form>

        <div class="card" id="calc-results" aria-live="polite">
          <div class="metrics">
            <div class="metric">
              <div class="metric-label">Recommended regime</div>
              <div class="metric-value" id="res-regime">&mdash;</div>
              <div class="metric-sub" id="res-savings">Submit to compare RTS vs. formal</div>
            </div>
            <div class="metric">
              <div class="metric-label">Active landed cost</div>
              <div class="metric-value" id="res-landed-usd">&mdash;</div>
              <div class="metric-sub" id="res-landed-brl">FX: R$ 5.50 / USD</div>
            </div>
            <div class="metric">
              <div class="metric-label">Marketplace net margin</div>
              <div class="metric-value" id="res-margin">&mdash;</div>
              <div class="metric-sub" id="res-profit">Net profit after fees</div>
            </div>
            <div class="metric">
              <div class="metric-label">Break-even price</div>
              <div class="metric-value" id="res-breakeven">&mdash;</div>
              <div class="metric-sub" id="res-fees">Includes commission &amp; fixed fee</div>
            </div>
          </div>
          <table class="regime-table" aria-label="Tax regime breakdown">
            <thead>
              <tr>
                <th>Regime</th>
                <th class="num">II</th>
                <th class="num">ICMS</th>
                <th class="num">Total taxes</th>
                <th class="num">Landed USD</th>
              </tr>
            </thead>
            <tbody id="res-table-body">
              <tr><td colspan="5" style="color: var(--subtle);">Calculating sample scenario&hellip;</td></tr>
            </tbody>
          </table>
          <div id="res-warnings"></div>
        </div>
      </div>
    </section>

    <section id="pricing">
      <div class="section-head">
        <h2>Simple USD credit pricing</h2>
        <p>Instant automated key issuance via Creem.io checkout &amp; HMAC-verified webhooks. Zero lock-in.</p>
      </div>
      <div class="pricing-grid">${pricingCards}</div>
    </section>

    <section id="quickstart">
      <div class="section-head">
        <h2>Integrate in two lines</h2>
        <p>Authenticate with <code>x-api-key</code> or <code>Authorization: Bearer</code>. Every paid call returns <code>X-Credits-Remaining</code>.</p>
      </div>
      <div class="card">
        <div class="tabs" role="tablist">
          <button type="button" class="tab active" data-tab="curl" role="tab" aria-selected="true">REST (curl)</button>
          <button type="button" class="tab" data-tab="mcp" role="tab" aria-selected="false">MCP (JSON-RPC 2.0)</button>
        </div>
        <pre id="code-curl" class="code"><code>curl -sS -X POST https://your-host.example/v1/landed-cost \\
  -H "content-type: application/json" \\
  -H "x-api-key: bti_live_your_key_here" \\
  -d '{
    "fobUsd": 25,
    "freightUsd": 5,
    "destinationUf": "PA",
    "regime": "compare",
    "channel": "shopee_br",
    "retailPriceBrl": 85
  }'</code></pre>
        <pre id="code-mcp" class="code hidden"><code>curl -sS -X POST https://your-host.example/mcp \\
  -H "content-type: application/json" \\
  -H "x-api-key: bti_live_your_key_here" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "calculate_brazil_landed_cost",
      "arguments": {
        "fobUsd": 25,
        "freightUsd": 5,
        "destinationUf": "SP",
        "channel": "shopee_br",
        "retailPriceBrl": 85
      }
    }
  }'</code></pre>
      </div>
    </section>
  </main>

  <footer>
    <div class="container">
      <div class="footer-inner">
        <div><strong>Brazil Trade Intel</strong> &bull; Developer API &amp; MCP Server</div>
        <div class="footer-links">
          <a href="/llms.txt">/llms.txt</a>
          <a href="/openapi.json">/openapi.json</a>
          <a href="/v1/healthz">/v1/healthz</a>
        </div>
      </div>
      <p class="compliance">Official public Brazil trade &amp; tax reference API; no PII, no personal data resale.</p>
    </div>
  </footer>

  <script>
    (function () {
      var tabs = document.querySelectorAll('.tab');
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          var target = tab.getAttribute('data-tab');
          tabs.forEach(function (t) {
            var active = t === tab;
            t.classList.toggle('active', active);
            t.setAttribute('aria-selected', String(active));
          });
          document.getElementById('code-curl').classList.toggle('hidden', target !== 'curl');
          document.getElementById('code-mcp').classList.toggle('hidden', target !== 'mcp');
        });
      });

      function fmtUsd(v) { return typeof v === 'number' ? '$' + v.toFixed(2) : '—'; }
      function fmtBrl(v) { return typeof v === 'number' ? 'R$ ' + v.toFixed(2) : '—'; }
      function fmtPct(v) { return typeof v === 'number' ? v.toFixed(1) + '%' : '—'; }

      function setRow(tbody, label, ii, icms, taxes, landed) {
        var tr = document.createElement('tr');
        var cells = [label, ii, icms, taxes, landed];
        cells.forEach(function (val, idx) {
          var td = document.createElement('td');
          if (idx > 0) td.className = 'num mono';
          td.textContent = val;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      }

      async function runDemoCalculation() {
        var errEl = document.getElementById('calc-error');
        var btn = document.getElementById('calc-submit');
        errEl.textContent = '';
        btn.disabled = true;

        var payload = {
          fobUsd: Number(document.getElementById('fobUsd').value),
          freightUsd: Number(document.getElementById('freightUsd').value),
          destinationUf: document.getElementById('destinationUf').value,
          regime: document.getElementById('regime').value,
          channel: document.getElementById('channel').value,
          retailPriceBrl: Number(document.getElementById('retailPriceBrl').value)
        };

        try {
          var res = await fetch('/v1/demo/landed-cost', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload)
          });
          var data = await res.json();
          if (!res.ok) {
            errEl.textContent = data.message || data.error || ('Request failed (HTTP ' + res.status + ')');
            return;
          }

          var lc = data.landedCost;
          var mp = lc.marketplaces && lc.marketplaces[0] ? lc.marketplaces[0] : null;
          var regimeLabel = lc.recommendedRegime === 'remessa_conforme' ? 'Remessa Conforme' : 'Formal Import';
          document.getElementById('res-regime').textContent = regimeLabel;
          document.getElementById('res-savings').textContent =
            typeof lc.savingsUsd === 'number'
              ? 'Saves ' + fmtUsd(lc.savingsUsd) + ' vs. alternative'
              : 'UF ' + lc.destinationUf + ' (' + lc.stateReference.remessaConformeIcmsPct + '% RTS ICMS)';

          document.getElementById('res-landed-usd').textContent = fmtUsd(lc.activeLandedCostUsd);
          document.getElementById('res-landed-brl').textContent =
            fmtBrl(lc.activeLandedCostBrl) + ' (FX ' + lc.usdBrlRate.toFixed(2) + ')';

          if (mp) {
            document.getElementById('res-margin').textContent = fmtPct(mp.netMarginPct);
            document.getElementById('res-profit').textContent =
              'Net ' + fmtBrl(mp.netProfitBrl) + ' / ' + fmtUsd(mp.netProfitUsd);
            document.getElementById('res-breakeven').textContent = fmtBrl(mp.breakEvenRetailPriceBrl);
            document.getElementById('res-fees').textContent =
              mp.commissionPct + '% + ' + fmtBrl(mp.fixedFeeBrl) + ' fixed';
          }

          var tbody = document.getElementById('res-table-body');
          tbody.textContent = '';
          if (lc.remessaConforme) {
            var r = lc.remessaConforme;
            if (r.eligible) {
              setRow(tbody, 'Remessa Conforme', fmtUsd(r.iiUsd), fmtUsd(r.icmsUsd) + ' (' + r.icmsRatePct + '%)', fmtUsd(r.totalTaxesUsd), fmtUsd(r.landedCostUsd));
            } else {
              setRow(tbody, 'Remessa Conforme', 'Ineligible', 'Cap $3,000', '—', '—');
            }
          }
          if (lc.formalImport) {
            var f = lc.formalImport;
            setRow(tbody, 'Formal Import', fmtUsd(f.iiUsd), fmtUsd(f.icmsUsd) + ' (' + f.icmsRatePct + '%)', fmtUsd(f.totalTaxesUsd), fmtUsd(f.landedCostUsd));
          }

          var warnContainer = document.getElementById('res-warnings');
          warnContainer.textContent = '';
          var warnings = (mp && Array.isArray(mp.cliffWarnings)) ? mp.cliffWarnings : [];
          warnings.forEach(function (w) {
            var box = document.createElement('div');
            box.className = 'warning-box';
            box.textContent = w.message;
            warnContainer.appendChild(box);
          });
        } catch (e) {
          errEl.textContent = 'Network error while running demo calculation.';
        } finally {
          btn.disabled = false;
        }
      }

      document.getElementById('demo-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        runDemoCalculation();
      });

      document.querySelectorAll('.checkout-form').forEach(function (form) {
        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          var planCode = form.getAttribute('data-plan-code');
          var emailInput = form.querySelector('input[name="email"]');
          var statusEl = form.querySelector('.checkout-status');
          var btn = form.querySelector('button[type="submit"]');
          statusEl.textContent = 'Creating secure Creem.io checkout...';
          btn.disabled = true;
          try {
            var res = await fetch('/v1/checkout', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ planCode: planCode, email: emailInput.value.trim() })
            });
            var data = await res.json();
            if (!res.ok) {
              statusEl.textContent = data.message || data.error || ('Checkout unavailable (HTTP ' + res.status + ')');
              return;
            }
            if (data.checkoutUrl) {
              statusEl.textContent = 'Redirecting to Creem.io (' + data.mode + ' mode)...';
              window.location.href = data.checkoutUrl;
            }
          } catch (e) {
            statusEl.textContent = 'Unable to reach checkout endpoint.';
          } finally {
            btn.disabled = false;
          }
        });
      });

      runDemoCalculation();
    })();
  </script>
</body>
</html>`;
}

export function renderLlmsTxt(baseUrl = 'https://braziltradeintel.com'): string {
  const origin = baseUrl.replace(/\/+$/, '');
  return `# Brazil Trade Intel

> Zero-PII REST API and Streamable JSON-RPC 2.0 MCP server for 2026 Brazil cross-border landed cost, cascading import taxes, 27-UF ICMS/DIFAL, BCB PTAX FX, CEP routing, MDIC Comex Stat NCM trends, and ANVISA cosmetics barrier checks.

## Pricing (USD, via Creem.io)
- **Starter Credits** (\`starter_credits\`): $19 one-time — 5,000 credits (never expires)
- **Pro Monthly** (\`pro_monthly\`): $49/month — 25,000 credits/month
- **Scale Monthly** (\`scale_monthly\`): $149/month — 100,000 credits/month

## Coverage (2026)
- **Remessa Conforme (RTS, Lei 15.502/2026 eff. 2026-05-12)**: <= USD 50 (0% II), > USD 50 to USD 3,000 (60% II minus USD 30 deduction), > USD 3,000 cap detection with formal import fallback.
- **27 Brazilian UFs**: Modal internal ICMS (17%–23%), 2026 Remessa Conforme ICMS (including Pará PA at 19%), interstate ICMS (4% imported, 7%/12% domestic), and DIFAL spread.
- **Formal Import Cascading Tax**: II, IPI on (CIF + II), PIS/COFINS, Siscomex allocation, and ICMS "por dentro".
- **Marketplace Fee Cliffs**: Shopee Brasil (R$80 / R$100 / R$200 fixed-fee jumps), Mercado Livre Brasil (R$79 mandatory free shipping), TikTok Shop Brasil (R$50 tier shift + 6% Shipping Program cap R$50), and Amazon Brasil (R$79 fulfillment cliff).
- **Live Official Connectors** (paid API keys): BCB SGS PTAX + Frankfurter USD/CNY cross-rate, BrasilAPI v2 / ViaCEP routing, MDIC Comex Stat NCM monthly trade trends, ANVISA open CSV cosmetics barrier checks.

## Endpoints
- \`GET ${origin}/\` — Developer landing page, pricing, and interactive calculator
- \`GET ${origin}/llms.txt\` — Machine-readable summary for AI agents & search
- \`GET ${origin}/openapi.json\` — OpenAPI 3.1.0 specification
- \`GET ${origin}/v1/healthz\` — Public liveness/DB status (\`{ status, version, dbOk, uptimeSec }\`)
- \`GET ${origin}/v1/admin/stats\` — Aggregate non-PII billing stats (Bearer \`ADMIN_TOKEN\` required)
- \`POST ${origin}/v1/demo/landed-cost\` — Rate-limited deterministic demo (15 req/min/IP, scrapers disabled)
- \`POST ${origin}/v1/landed-cost\` — Authenticated landed-cost & trade intel API (\`x-api-key\` or \`Authorization: Bearer\`; debits \`billableEvents\` credits; returns \`X-Credits-Remaining\`)
- \`POST ${origin}/mcp\` — Streamable JSON-RPC 2.0 MCP server (\`initialize\`, \`tools/list\`, \`tools/call\` for \`calculate_brazil_landed_cost\` and \`get_brazil_trade_intel\`)
- \`POST ${origin}/v1/checkout\` — Creates a Creem.io checkout session in USD
- \`POST ${origin}/webhooks/creem\` — HMAC-SHA256 verified, idempotent Creem.io billing webhook

## Compliance
Official public Brazil trade & tax reference API; no PII, no personal data resale. API keys are stored strictly as SHA-256 hashes and are never logged or returned in webhook responses.
`;
}

export function renderOpenApiSpec(baseUrl = 'https://braziltradeintel.com'): Record<string, unknown> {
  const origin = baseUrl.replace(/\/+$/, '');
  return {
    openapi: '3.1.0',
    info: {
      title: 'Brazil Trade Intel API',
      version: '0.1.0',
      description: 'Official public Brazil trade & tax reference API; no PII, no personal data resale.',
    },
    servers: [{ url: origin }],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'x-api-key',
          description: 'API key minted via Creem.io checkout (format: bti_live_<32-hex>).',
        },
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Pass the same bti_live_ API key as a Bearer token.',
        },
      },
      schemas: {
        LandedCostRequest: {
          type: 'object',
          required: ['fobUsd'],
          properties: {
            fobUsd: { type: 'number', minimum: 0.01, maximum: 1000000 },
            freightUsd: { type: 'number', minimum: 0, maximum: 500000, default: 0 },
            insuranceUsd: { type: 'number', minimum: 0, maximum: 100000, default: 0 },
            destinationUf: { type: 'string', enum: [...BRAZIL_UF_CODES], default: 'SP' },
            originUf: { type: 'string', enum: [...BRAZIL_UF_CODES] },
            cep: { type: 'string', description: '8-digit Brazilian CEP (resolved via BrasilAPI v2 / ViaCEP on paid endpoint).' },
            regime: { type: 'string', enum: ['remessa_conforme', 'formal_import', 'compare'], default: 'compare' },
            usdBrlRate: { type: 'number', minimum: 1, maximum: 20 },
            ncmChapter: { type: 'string', pattern: '^\\d{4}$' },
            productKeyword: { type: 'string', minLength: 2, maxLength: 80 },
            channel: { type: 'string', enum: ['tiktok_shop_br', 'mercadolivre', 'shopee_br', 'amazon_br'] },
            retailPriceBrl: { type: 'number', minimum: 0.01, maximum: 1000000 },
            targetMarginPct: { type: 'number', minimum: 0, exclusiveMaximum: 95 },
          },
        },
        CheckoutRequest: {
          type: 'object',
          required: ['planCode', 'email'],
          properties: {
            planCode: { type: 'string', enum: PLAN_LIST.map(p => p.code) },
            email: { type: 'string', format: 'email' },
            successUrl: { type: 'string', format: 'uri' },
          },
        },
        JsonRpcRequest: {
          type: 'object',
          required: ['jsonrpc', 'method'],
          properties: {
            jsonrpc: { type: 'string', const: '2.0' },
            id: { oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'null' }] },
            method: { type: 'string', enum: ['initialize', 'tools/list', 'tools/call', 'ping', 'notifications/initialized'] },
            params: { type: 'object' },
          },
        },
      },
    },
    paths: {
      '/v1/healthz': {
        get: {
          summary: 'Public liveness and DB connectivity status',
          responses: {
            '200': {
              description: 'Healthy response ({ status, version, dbOk, uptimeSec })',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
          },
        },
      },
      '/v1/admin/stats': {
        get: {
          summary: 'Aggregate non-PII billing stats (Bearer ADMIN_TOKEN required; 404 when unset)',
          security: [{ BearerAuth: [] }],
          responses: {
            '200': { description: 'Aggregate billing stats' },
            '401': { description: 'Missing or invalid admin bearer token' },
            '404': { description: 'ADMIN_TOKEN is not configured' },
          },
        },
      },
      '/v1/landed-cost': {
        post: {
          summary: 'Calculate Brazil landed cost, taxes, marketplace cliffs, and optional live trade intel',
          security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LandedCostRequest' } },
            },
          },
          responses: {
            '200': {
              description: 'Evaluation result',
              headers: {
                'X-Credits-Remaining': {
                  schema: { type: 'integer' },
                  description: 'Remaining credit balance after this request',
                },
              },
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '400': { description: 'Validation error (no credits charged)' },
            '401': { description: 'Missing or invalid API key' },
            '402': { description: 'Insufficient credits' },
            '403': { description: 'API key revoked' },
          },
        },
      },
      '/v1/checkout': {
        post: {
          summary: 'Create a Creem.io USD checkout session',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CheckoutRequest' } },
            },
          },
          responses: {
            '200': {
              description: 'Checkout session URL and metadata',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      checkoutUrl: { type: 'string', format: 'uri' },
                      checkoutId: { type: 'string' },
                      mode: { type: 'string', enum: ['test', 'live'] },
                      planCode: { type: 'string', enum: PLAN_LIST.map(p => p.code) },
                    },
                  },
                },
              },
            },
            '400': { description: 'Invalid planCode or email' },
            '503': { description: 'Creem billing is not configured' },
          },
        },
      },
      '/mcp': {
        post: {
          summary: 'Streamable JSON-RPC 2.0 MCP endpoint',
          description: 'initialize and tools/list are open for discovery. tools/call requires an API key and atomically debits credits.',
          security: [{}, { ApiKeyAuth: [] }, { BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/JsonRpcRequest' } },
            },
          },
          responses: {
            '200': {
              description: 'JSON-RPC 2.0 response',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '401': { description: 'Missing or invalid API key for tools/call' },
            '402': { description: 'Insufficient credits for tools/call' },
            '403': { description: 'Revoked API key for tools/call' },
          },
        },
      },
    },
  };
}
