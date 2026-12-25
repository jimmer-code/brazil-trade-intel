import { readFileSync } from 'node:fs';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

let cachedAppsScript: string | null = null;

function loadAppsScriptTemplate(): string {
  if (cachedAppsScript !== null) return cachedAppsScript;
  const scriptUrl = new URL('../../templates/google-sheets-addon.gs', import.meta.url);
  cachedAppsScript = readFileSync(scriptUrl, 'utf8');
  return cachedAppsScript;
}

export function renderSheetsHtml(): string {
  const scriptSource = loadAppsScriptTemplate();

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Free Google Sheets &amp; Feishu Add-in — Brazil Trade Intel</title>
  <meta name="description" content="Drop =BR_LANDED_COST() and =BR_CLIFF_ALERT() directly into Google Sheets or Feishu/Lark. 50 free calculations per month, zero login, Lei 15.502/2026 &amp; 27 UFs." />
  <meta property="og:title" content="Free Google Sheets Formula for Brazil 2026 Taxes — Brazil Trade Intel" />
  <meta property="og:description" content="=BR_LANDED_COST(25, &quot;PA&quot;, &quot;shopee_br&quot;, 85) &amp; =BR_CLIFF_ALERT() — 50 free SKUs/mo. Instant setup in 60 seconds." />
  <meta name="twitter:card" content="summary" />
  <style>
    :root {
      --bg: #f8fafc; --surface: #ffffff; --ink: #0f172a; --muted: #475569; --subtle: #64748b;
      --border: #e2e8f0; --border-strong: #cbd5e1; --accent: #047857; --accent-hover: #065f46;
      --accent-soft: #ecfdf5; --accent-border: #a7f3d0; --code-bg: #0f172a; --code-ink: #e2e8f0;
      --radius: 12px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      background: var(--bg); color: var(--ink); line-height: 1.55;
    }
    code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .container { max-width: 960px; margin: 0 auto; padding: 0 20px; }
    header {
      background: #fff; border-bottom: 1px solid var(--border); padding: 14px 0;
    }
    .nav { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; color: var(--ink); }
    .brand-mark {
      width: 28px; height: 28px; border-radius: 7px; background: var(--accent); color: #fff;
      display: inline-flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 800;
    }
    .nav-links { display: flex; gap: 16px; font-size: 14px; }
    .nav-links a { color: var(--muted); font-weight: 500; }
    .hero { padding: 42px 0 24px; }
    .badge {
      display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 600;
      background: var(--accent-soft); border: 1px solid var(--accent-border); color: var(--accent);
    }
    h1 { margin: 14px 0 10px; font-size: clamp(28px, 4.5vw, 40px); line-height: 1.12; letter-spacing: -0.03em; }
    .lead { color: var(--muted); font-size: 16px; max-width: 680px; margin: 0 0 20px; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center;
      padding: 10px 18px; border-radius: 8px; font-size: 14px; font-weight: 600;
      border: 1px solid transparent; cursor: pointer; background: var(--accent); color: #fff;
    }
    .btn:hover { background: var(--accent-hover); text-decoration: none; }
    .btn-secondary { background: #fff; color: var(--ink); border-color: var(--border-strong); }
    .btn-secondary:hover { background: #f1f5f9; }
    .steps {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin: 22px 0;
    }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 18px;
    }
    .step-num {
      display: inline-flex; width: 26px; height: 26px; border-radius: 50%; background: var(--accent-soft);
      color: var(--accent); font-weight: 700; font-size: 13px; align-items: center; justify-content: center;
      margin-bottom: 8px;
    }
    .card h3 { margin: 0 0 6px; font-size: 16px; }
    .card p { margin: 0; color: var(--muted); font-size: 13.5px; }
    .script-head {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      margin-bottom: 10px; flex-wrap: wrap;
    }
    pre.code {
      margin: 0; padding: 16px; border-radius: 10px; background: var(--code-bg);
      color: var(--code-ink); overflow-x: auto; font-size: 12px; line-height: 1.5; max-height: 460px;
    }
    .formula-table { width: 100%; border-collapse: collapse; font-size: 13.5px; margin-top: 8px; }
    .formula-table th, .formula-table td {
      padding: 9px 8px; border-bottom: 1px solid var(--border); text-align: left;
    }
    .formula-table th { color: var(--subtle); font-weight: 600; font-size: 12px; }
    .status { font-size: 13px; color: var(--accent); font-weight: 600; min-height: 20px; }
    footer {
      margin-top: 36px; border-top: 1px solid var(--border); padding: 20px 0 32px;
      font-size: 13px; color: var(--subtle);
    }
    @media (max-width: 760px) { .steps { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <header>
    <div class="container nav">
      <a href="/" class="brand"><span class="brand-mark">BT</span><span>Brazil Trade Intel</span></a>
      <nav class="nav-links" aria-label="Primary">
        <a href="/">EN</a>
        <a href="/pt">PT-BR</a>
        <a href="/cn">中文</a>
        <a href="/#pricing">Pricing</a>
      </nav>
    </div>
  </header>

  <main class="container">
    <section class="hero">
      <span class="badge">Free &bull; 50 SKUs / month &bull; Zero credit card</span>
      <h1>Google Sheets &amp; Feishu formula for Brazil 2026 taxes.</h1>
      <p class="lead">
        Paste one zero-dependency Apps Script into your pricing sheet to get live Lei 15.502/2026 landed costs,
        27-UF ICMS, and Shopee R$80 / Mercado Livre R$79 cliff warnings directly inside every cell.
      </p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <button type="button" id="copy-script-btn" class="btn">Copy Apps Script</button>
        <a href="/#pricing" class="btn btn-secondary">Unlock 5,000 SKUs ($19)</a>
        <span id="copy-status" class="status" aria-live="polite"></span>
      </div>
    </section>

    <section class="steps" aria-label="3-step setup guide">
      <div class="card">
        <div class="step-num">1</div>
        <h3>Open Apps Script</h3>
        <p>In Google Sheets, go to <strong>Extensions &rarr; Apps Script</strong>, clear the starter code, and paste the script below. Save.</p>
      </div>
      <div class="card">
        <div class="step-num">2</div>
        <h3>Set email or API key</h3>
        <p>Reload the Sheet and open <strong>Brazil Trade Intel &rarr; Set Email (50 free/mo)</strong>. Only a SHA-256 hash is stored on our server.</p>
      </div>
      <div class="card">
        <div class="step-num">3</div>
        <h3>Run formulas</h3>
        <p>Type <code>=BR_LANDED_COST(A2, "PA", "shopee_br", D2)</code> or <code>=BR_CLIFF_ALERT(A2, "SP", "mercadolivre", D2)</code> in any row.</p>
      </div>
    </section>

    <section class="card" style="margin-bottom: 20px;">
      <h3 style="margin-top:0;">Available Formulas</h3>
      <table class="formula-table">
        <thead>
          <tr><th>Formula</th><th>Example</th><th>Returns</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><code>=BR_LANDED_COST(fobUsd, uf, channel, retailPriceBrl, [freightUsd])</code></td>
            <td><code>=BR_LANDED_COST(25, "PA", "shopee_br", 85)</code></td>
            <td><code>$37.04 | (R$203.72) | RTS | ICMS 19% | Margin ...</code></td>
          </tr>
          <tr>
            <td><code>=BR_CLIFF_ALERT(fobUsd, uf, channel, retailPriceBrl, [freightUsd])</code></td>
            <td><code>=BR_CLIFF_ALERT(25, "SP", "mercadolivre", 79)</code></td>
            <td>Cliff warning or <code>OK - No cliff triggered</code></td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="card" style="margin-bottom: 20px;">
      <h3 style="margin-top:0;">Feishu / Lark Bitable (飞书多维表格)</h3>
      <p style="color: var(--muted); font-size: 13.5px; margin-bottom: 8px;">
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
      <p style="color: var(--muted); font-size: 13px; margin: 10px 0 0;">
        Write back <code>$.summary</code> and <code>$.cliffAlert</code> into your table columns. Paid users can replace <code>email</code> with <code>apiKey</code> (or pass <code>x-api-key</code>).
      </p>
    </section>

    <section class="card">
      <div class="script-head">
        <h3 style="margin:0;">templates/google-sheets-addon.gs</h3>
        <button type="button" id="copy-script-btn-2" class="btn btn-secondary">Copy Script</button>
      </div>
      <pre class="code"><code id="apps-script-source">${escapeHtml(scriptSource)}</code></pre>
    </section>
  </main>

  <footer>
    <div class="container">
      <strong>Brazil Trade Intel</strong> &bull; Endpoint: <code>POST https://br.acity.me/v1/sheets/calc</code> &bull; Zero plaintext email stored (SHA-256 hash only).
    </div>
  </footer>

  <script>
    (function () {
      var codeEl = document.getElementById('apps-script-source');
      var statusEl = document.getElementById('copy-status');
      function copyScript() {
        var text = codeEl ? codeEl.textContent : '';
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            statusEl.textContent = 'Copied! Paste into Extensions -> Apps Script.';
          }).catch(function () {
            statusEl.textContent = 'Copy failed — please select the script block manually.';
          });
        } else {
          var ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try {
            document.execCommand('copy');
            statusEl.textContent = 'Copied! Paste into Extensions -> Apps Script.';
          } catch (e) {
            statusEl.textContent = 'Select the script block and press Ctrl/Cmd+C.';
          }
          document.body.removeChild(ta);
        }
      }
      document.getElementById('copy-script-btn').addEventListener('click', copyScript);
      document.getElementById('copy-script-btn-2').addEventListener('click', copyScript);
    })();
  </script>
</body>
</html>`;
}
