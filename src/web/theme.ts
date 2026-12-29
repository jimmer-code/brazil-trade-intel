// Shared visual system ("Split-Flap Concourse" — Daylight default + Night Black/Amber toggle)
// for all server-rendered pages (/, /pt, /cn, /sheets, SEO).
// Zero third-party runtime dependencies; zero external CDN scripts; lightweight Google Fonts with crisp system fallbacks.

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const FONT_LINKS_HTML = `<link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Barlow:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&display=swap" />`;

export const BRAND_MARK_SVG = `<svg class="brand-mark" viewBox="0 0 36 36" aria-hidden="true" focusable="false"><rect x="1" y="1" width="34" height="34" rx="4" fill="#0b0b0d" stroke="#464b54" stroke-width="1.5"/><rect x="2.5" y="2.5" width="31" height="15" rx="2" fill="#15171c"/><line x1="2" y1="18" x2="34" y2="18" stroke="#040405" stroke-width="2"/><circle cx="5.5" cy="18" r="1.2" fill="#5b5e63"/><circle cx="30.5" cy="18" r="1.2" fill="#5b5e63"/><text x="18" y="24.5" text-anchor="middle" fill="#ffb000" font-family="'Barlow Condensed', sans-serif" font-weight="800" font-size="18" letter-spacing="0.04em">BR</text></svg>`;

export const THEME_INIT_SCRIPT = `<script>(function(){try{var t=localStorage.getItem('bti_theme');if(t==='dark'){document.documentElement.setAttribute('data-theme','dark');var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content','#141619');}}catch(e){}})();</script>`;

export const THEME_TOGGLE_HTML = `<button type="button" class="theme-toggle" data-theme-toggle aria-label="Toggle light and dark theme" title="Switch Day / Dark mode"><svg class="icon-sun" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"/></svg><svg class="icon-moon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.2 9.8A5.6 5.6 0 0 1 6.2 2.8a5.6 5.6 0 1 0 7 7Z"/></svg><span class="theme-label-light">DARK</span><span class="theme-label-dark">DAY</span></button>`;

export const THEME_TOGGLE_SCRIPT = `<script>(function(){function apply(mode){var root=document.documentElement;if(mode==='dark')root.setAttribute('data-theme','dark');else root.removeAttribute('data-theme');var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',mode==='dark'?'#141619':'#f4f2ec');document.querySelectorAll('[data-theme-toggle]').forEach(function(b){b.setAttribute('aria-pressed',String(mode==='dark'));});}var cur=document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light';apply(cur);document.querySelectorAll('[data-theme-toggle]').forEach(function(btn){btn.addEventListener('click',function(){var next=document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark';apply(next);try{localStorage.setItem('bti_theme',next);}catch(e){}});});})();</script>`;

export const BASE_CSS = `
    :root {
      /* Daylight Concourse (Default) */
      --chassis: #f4f2ec;
      --chassis-2: #ffffff;
      --chassis-3: #eae6dc;
      --chassis-elev: #e0dbd0;
      --bg-deep: #e6e2d8;
      --readout-bg: #ebe7dc;
      --flap: #ffffff;
      --flap-top: #ffffff;
      --flap-bot: #f5f3ed;
      --flap-seam: rgba(20, 22, 25, 0.11);
      --flap-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 2px 5px rgba(20, 22, 25, 0.08);
      --flap-seam-line: rgba(20, 22, 25, 0.12);
      --header-bg: rgba(244, 242, 236, 0.92);
      --line: #d6d1c4;
      --line-strong: #b6b0a0;
      --steel-mid: #7d796e;
      --ink: #141619;
      --ink-2: #2b2f36;
      --muted: #525862;
      --subtle: #666c77;
      --amber: #ffb000;
      --amber-hover: #eba200;
      --amber-ink: #8f5300;
      --amber-soft: rgba(255, 176, 0, 0.18);
      --amber-border: rgba(168, 102, 0, 0.45);
      --warn-ink: #6b3d00;
      --green: #117a37;
      --green-soft: rgba(17, 122, 55, 0.11);
      --green-border: rgba(17, 122, 55, 0.36);
      --ok-ink: #0d5c2a;
      --red: #c62828;
      --red-soft: rgba(198, 40, 40, 0.1);
      --red-border: rgba(198, 40, 40, 0.4);
      --blue: #1a56b0;
      --blue-soft: rgba(26, 86, 176, 0.1);
      --badge-bg: #141619;
      --badge-ink: #ffb000;
      --code-bg: #141619;
      --code-bar: #1f2329;
      --code-line: #2d3138;
      --code-ink: #f2f2f2;
      --code-muted: #a7aaaf;
      --btn-dark-ink: #0b0b0d;

      /* Semantic aliases */
      --bg: var(--chassis);
      --surface: var(--chassis-2);
      --surface-soft: var(--chassis-3);
      --radius-lg: 6px;
      --radius-md: 4px;
      --radius-sm: 3px;
      --shadow: 0 18px 40px -24px rgba(20, 22, 25, 0.22);
      --shadow-sm: 0 6px 16px -12px rgba(20, 22, 25, 0.16);

      --display: "Barlow Condensed", "DIN Condensed", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --sans: "Barlow", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      color-scheme: light;
    }

    html[data-theme="dark"] {
      /* Night Concourse (Black & Amber Split-Flap) */
      --chassis: #141619;
      --chassis-2: #1c1f24;
      --chassis-3: #24282f;
      --chassis-elev: #2a2e36;
      --bg-deep: #0e1013;
      --readout-bg: #0f1114;
      --flap: #0b0b0d;
      --flap-top: #14161a;
      --flap-bot: #090a0c;
      --flap-seam: #030304;
      --flap-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 6px rgba(0, 0, 0, 0.45);
      --flap-seam-line: rgba(0, 0, 0, 0.72);
      --header-bg: rgba(20, 22, 25, 0.94);
      --line: #2d3138;
      --line-strong: #464b54;
      --steel-mid: #5b5e63;
      --ink: #f2f2f2;
      --ink-2: #d8dce0;
      --muted: #a7aaaf;
      --subtle: #828790;
      --amber: #ffb000;
      --amber-hover: #ffc233;
      --amber-ink: #ffb000;
      --amber-soft: rgba(255, 176, 0, 0.14);
      --amber-border: rgba(255, 176, 0, 0.48);
      --warn-ink: #ffd573;
      --green: #30d158;
      --green-soft: rgba(48, 209, 88, 0.14);
      --green-border: rgba(48, 209, 88, 0.42);
      --ok-ink: #8ce9a4;
      --red: #ff5459;
      --red-soft: rgba(255, 84, 89, 0.15);
      --red-border: rgba(255, 84, 89, 0.48);
      --blue: #5ea3ff;
      --blue-soft: rgba(94, 163, 255, 0.14);
      --badge-bg: #0b0b0d;
      --badge-ink: #ffb000;
      --code-bg: #0b0b0d;
      --code-bar: #1c1f24;
      --code-line: #2d3138;
      --code-ink: #d8dce0;
      --code-muted: #a7aaaf;
      --shadow: 0 20px 44px -22px rgba(0, 0, 0, 0.72);
      --shadow-sm: 0 8px 20px -14px rgba(0, 0, 0, 0.65);
      color-scheme: dark;
    }

    *, *::before, *::after { box-sizing: border-box; }
    html {
      -webkit-text-size-adjust: 100%;
      overscroll-behavior: none;
      overflow-x: clip;
      background: var(--chassis);
    }
    @media (prefers-reduced-motion: no-preference) {
      html { scroll-behavior: smooth; }
    }
    body {
      margin: 0;
      font-family: var(--sans);
      background: var(--chassis);
      color: var(--ink);
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
      overflow-x: clip;
      caret-color: var(--amber-ink);
    }
    ::selection {
      background: var(--amber);
      color: var(--btn-dark-ink);
    }
    ::-webkit-scrollbar { width: 10px; height: 10px; }
    ::-webkit-scrollbar-track { background: var(--bg-deep); }
    ::-webkit-scrollbar-thumb { background: var(--line-strong); border: 2px solid var(--bg-deep); border-radius: 2px; }
    ::-webkit-scrollbar-thumb:hover { background: var(--steel-mid); }

    code, pre, .mono { font-family: var(--mono); }
    .num { font-variant-numeric: tabular-nums; }
    a { color: var(--amber-ink); text-decoration: none; text-underline-offset: 3px; }
    a:hover { text-decoration: underline; }
    button, input, select { font: inherit; }
    button, a, [role="button"] { touch-action: manipulation; }
    input, select { font-size: max(1rem, 1em); }
    :is(input:user-invalid, select:user-invalid, .user-invalid-fallback) {
      border-color: var(--red) !important;
      background-color: var(--red-soft);
    }
    :focus-visible {
      outline: 2px solid var(--amber-ink);
      outline-offset: 2px;
    }
    .sr-only {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
    }
    .hidden { display: none !important; }
    .container, .wrap { width: min(1220px, calc(100% - 36px)); margin-inline: auto; }

    /* Mechanical Split-Flap Cell */
    .flap-cell {
      position: relative;
      display: inline-flex;
      align-items: center;
      background: linear-gradient(180deg, var(--flap-top) 0%, var(--flap-top) 49%, var(--flap-seam) 49.5%, var(--flap-seam) 51.5%, var(--flap-bot) 52%, var(--flap-bot) 100%);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-sm);
      box-shadow: var(--flap-shadow);
      color: var(--ink);
      font-variant-numeric: tabular-nums;
    }
    .flap-cell::after {
      content: "";
      position: absolute;
      left: 0;
      right: 0;
      top: 50%;
      height: 1px;
      background: var(--flap-seam-line);
      pointer-events: none;
    }
    @keyframes flapCascade {
      0% { transform: perspective(480px) rotateX(-55deg); opacity: 0.45; }
      55% { transform: perspective(480px) rotateX(10deg); opacity: 1; }
      100% { transform: perspective(480px) rotateX(0deg); opacity: 1; }
    }
    @media (prefers-reduced-motion: no-preference) {
      .flap-flip {
        animation: flapCascade 260ms cubic-bezier(0.22, 1, 0.36, 1);
        transform-origin: center 50%;
      }
    }

    /* Status Lamp */
    .lamp {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      padding: 4px 9px;
      border-radius: 2px;
      border: 1px solid var(--line-strong);
      background: var(--flap);
      color: var(--ink-2);
    }
    .lamp::before {
      content: "";
      width: 7px;
      height: 7px;
      border-radius: 1px;
      background: var(--green);
      flex: none;
    }
    .lamp.amber { border-color: var(--amber-border); color: var(--warn-ink); background: var(--amber-soft); }
    .lamp.amber::before { background: var(--amber); }
    .lamp.red { border-color: var(--red-border); color: var(--red); background: var(--red-soft); }
    .lamp.red::before { background: var(--red); }

    /* Unified Sticky Header */
    .site-header, .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      background: var(--header-bg);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--line-strong);
    }
    .nav {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 62px;
      gap: 14px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: var(--ink);
      font-family: var(--display);
      font-weight: 800;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      font-size: 19px;
      white-space: nowrap;
      line-height: 1;
    }
    .brand:hover { text-decoration: none; color: var(--amber-ink); }
    .brand-mark { width: 34px; height: 34px; flex: none; display: block; }
    .brand-copy { display: flex; flex-direction: column; gap: 2px; }
    .brand small {
      font-family: var(--mono);
      font-weight: 600;
      color: var(--muted);
      font-size: 10px;
      letter-spacing: 0.1em;
      text-transform: uppercase;
    }
    .nav-links {
      display: flex;
      align-items: center;
      gap: 18px;
      font-family: var(--mono);
      font-size: 12px;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .nav-links > a { color: var(--muted); font-weight: 600; }
    .nav-links > a:hover { color: var(--ink); text-decoration: none; }

    .nav-controls {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .lang-switch {
      display: inline-flex;
      padding: 2px;
      gap: 2px;
      border-radius: var(--radius-sm);
      background: var(--chassis-3);
      border: 1px solid var(--line-strong);
    }
    .lang-switch a {
      min-width: 32px;
      text-align: center;
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
      color: var(--muted);
      padding: 5px 8px;
      border-radius: 2px;
      line-height: 1.25;
      letter-spacing: 0.04em;
    }
    .lang-switch a:hover { color: var(--ink); text-decoration: none; background: var(--chassis-2); }
    .lang-switch a.active-lang {
      background: var(--amber);
      color: var(--btn-dark-ink);
    }

    /* Day / Night Theme Switch */
    .theme-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 32px;
      padding: 4px 10px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--line-strong);
      background: var(--chassis-2);
      color: var(--ink);
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.05em;
      cursor: pointer;
      white-space: nowrap;
      transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;
    }
    .theme-toggle:hover { border-color: var(--amber-ink); background: var(--chassis-3); }
    .theme-toggle .icon-sun, .theme-toggle .theme-label-dark { display: none; }
    .theme-toggle .icon-moon, .theme-toggle .theme-label-light { display: inline; }
    html[data-theme="dark"] .theme-toggle .icon-sun,
    html[data-theme="dark"] .theme-toggle .theme-label-dark { display: inline; }
    html[data-theme="dark"] .theme-toggle .icon-moon,
    html[data-theme="dark"] .theme-toggle .theme-label-light { display: none; }

    /* Buttons (Mechanical Switch Vocabulary) */
    .btn, .button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 44px;
      padding: 10px 18px;
      border-radius: var(--radius-sm);
      font-family: var(--display);
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      border: 1px solid var(--line-strong);
      cursor: pointer;
      text-decoration: none;
      white-space: nowrap;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, transform 120ms ease;
    }
    .btn:hover, .button:hover { text-decoration: none; }
    .btn:active, .button:active { transform: translateY(1px); }
    .btn-primary, .button.primary, .btn-accent, .button.lime {
      background: var(--amber);
      color: var(--btn-dark-ink);
      border-color: var(--amber);
    }
    .btn-primary:hover, .button.primary:hover, .btn-accent:hover, .button.lime:hover {
      background: var(--amber-hover);
      border-color: var(--amber-hover);
    }
    .btn-ghost, .button.secondary {
      background: var(--chassis-2);
      color: var(--ink);
      border-color: var(--line-strong);
    }
    .btn-ghost:hover, .button.secondary:hover {
      border-color: var(--amber-ink);
      color: var(--amber-ink);
      background: var(--chassis-3);
    }
    .btn:disabled, .button:disabled { opacity: 0.55; cursor: progress; }

    /* Sections & Steel Surfaces */
    .section { padding-block: 64px; border-top: 1px solid var(--line); }
    .section-head, .section-heading {
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 760px;
      margin-bottom: 26px;
    }
    h1, h2, h3 { text-wrap: balance; margin: 0; }
    .section-head h2, .section-heading h2, .display {
      font-family: var(--display);
      font-weight: 800;
      letter-spacing: 0.02em;
      text-transform: uppercase;
      line-height: 1.04;
      font-size: clamp(28px, 3.6vw, 42px);
      color: var(--ink);
    }
    .section-head p, .section-heading p {
      margin: 0;
      color: var(--muted);
      font-size: 16px;
      max-width: 68ch;
    }
    .card {
      background: var(--chassis-2);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-md);
    }
    pre.code, pre {
      margin: 0;
      padding: 18px 20px;
      border-radius: var(--radius-sm);
      background: var(--code-bg);
      color: var(--code-ink);
      overflow-x: auto;
      font-size: 12.5px;
      line-height: 1.65;
      border: 1px solid var(--code-line);
      scrollbar-gutter: stable;
    }
    pre.code .c-key { color: var(--amber); }

    /* Unified Footer */
    .site-footer, .footer {
      background: var(--bg-deep);
      color: var(--muted);
      padding: 44px 0 36px;
      font-size: 13px;
      border-top: 1px solid var(--line-strong);
    }
    .site-footer a, .footer a { color: var(--ink-2); font-weight: 600; }
    .site-footer a:hover, .footer a:hover { color: var(--amber-ink); }
    .footer-grid, .footer-top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 28px;
    }
    .footer-brand { max-width: 420px; }
    .footer-brand p, .footer-top p { margin: 10px 0 0; color: var(--muted); max-width: 44ch; }
    .footer-links {
      display: grid;
      grid-template-columns: repeat(3, auto);
      gap: 9px 26px;
      align-content: start;
      font-family: var(--mono);
      font-size: 12px;
    }
    .footer-links a { color: var(--muted); }
    .footer-links a:hover { color: var(--amber-ink); }
    .compliance, .disclaimer {
      margin-top: 28px;
      padding-top: 16px;
      border-top: 1px solid var(--line);
      font-size: 12px;
      color: var(--subtle);
      line-height: 1.6;
    }

    @media (pointer: coarse) {
      input, select { min-height: 48px; }
    }
    @media (max-width: 760px) {
      .section { padding-block: 48px; }
      .container, .wrap { width: min(100% - 24px, 720px); }
      .footer-links { grid-template-columns: repeat(2, auto); }
    }
`;
