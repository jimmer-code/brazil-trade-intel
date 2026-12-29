// Shared visual system ("Split-Flap Concourse") for all server-rendered pages (/, /pt, /cn, /sheets, SEO).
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

export const BASE_CSS = `
    :root {
      --chassis: #141619;
      --chassis-2: #1c1f24;
      --chassis-3: #24282f;
      --chassis-elev: #2a2e36;
      --flap: #0b0b0d;
      --flap-top: #14161a;
      --flap-bot: #090a0c;
      --flap-seam: #030304;
      --line: #2d3138;
      --line-strong: #464b54;
      --steel-mid: #5b5e63;
      --ink: #f2f2f2;
      --ink-2: #d8dce0;
      --muted: #a7aaaf;
      --subtle: #828790;
      --amber: #ffb000;
      --amber-hover: #ffc233;
      --amber-soft: rgba(255, 176, 0, 0.14);
      --amber-border: rgba(255, 176, 0, 0.48);
      --green: #30d158;
      --green-soft: rgba(48, 209, 88, 0.14);
      --green-border: rgba(48, 209, 88, 0.42);
      --red: #ff5459;
      --red-soft: rgba(255, 84, 89, 0.15);
      --red-border: rgba(255, 84, 89, 0.48);
      --blue: #5ea3ff;
      --blue-soft: rgba(94, 163, 255, 0.14);

      /* Semantic aliases kept for cross-template consistency */
      --bg: var(--chassis);
      --bg-deep: #0e1013;
      --surface: var(--chassis-2);
      --surface-soft: var(--chassis-3);
      --radius-lg: 6px;
      --radius-md: 4px;
      --radius-sm: 3px;
      --shadow: 0 20px 44px -22px rgba(0, 0, 0, 0.72);
      --shadow-sm: 0 8px 20px -14px rgba(0, 0, 0, 0.65);

      --display: "Barlow Condensed", "DIN Condensed", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --sans: "Barlow", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    *, *::before, *::after { box-sizing: border-box; }
    html {
      -webkit-text-size-adjust: 100%;
      overscroll-behavior: none;
      overflow-x: clip;
      color-scheme: dark;
      background: var(--chassis);
    }
    @media (prefers-reduced-motion: no-preference) {
      html { scroll-behavior: smooth; }
    }
    body {
      margin: 0;
      font-family: var(--sans);
      background:
        linear-gradient(180deg, rgba(255, 255, 255, 0.025) 0%, transparent 180px),
        var(--chassis);
      color: var(--ink);
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
      overflow-x: clip;
      caret-color: var(--amber);
    }
    ::selection {
      background: var(--amber);
      color: var(--flap);
    }
    ::-webkit-scrollbar { width: 10px; height: 10px; }
    ::-webkit-scrollbar-track { background: var(--bg-deep); }
    ::-webkit-scrollbar-thumb { background: var(--line-strong); border: 2px solid var(--bg-deep); border-radius: 2px; }
    ::-webkit-scrollbar-thumb:hover { background: var(--steel-mid); }

    code, pre, .mono { font-family: var(--mono); }
    .num { font-variant-numeric: tabular-nums; }
    a { color: var(--amber); text-decoration: none; text-underline-offset: 3px; }
    a:hover { text-decoration: underline; }
    button, input, select { font: inherit; }
    button, a, [role="button"] { touch-action: manipulation; }
    input, select { font-size: max(1rem, 1em); }
    :is(input:user-invalid, select:user-invalid, .user-invalid-fallback) {
      border-color: var(--red) !important;
      background-color: rgba(255, 84, 89, 0.08);
    }
    :focus-visible {
      outline: 2px solid var(--amber);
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
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 6px rgba(0, 0, 0, 0.45);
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
      background: rgba(0, 0, 0, 0.72);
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
      box-shadow: 0 0 8px rgba(48, 209, 88, 0.65);
      flex: none;
    }
    .lamp.amber { border-color: var(--amber-border); color: var(--amber); background: var(--amber-soft); }
    .lamp.amber::before { background: var(--amber); box-shadow: 0 0 8px rgba(255, 176, 0, 0.7); }
    .lamp.red { border-color: var(--red-border); color: var(--red); background: var(--red-soft); }
    .lamp.red::before { background: var(--red); box-shadow: 0 0 8px rgba(255, 84, 89, 0.7); }

    /* Unified Sticky Steel Header */
    .site-header, .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      background: rgba(20, 22, 25, 0.94);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--line-strong);
    }
    .nav {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 64px;
      gap: 16px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 11px;
      color: var(--ink);
      font-family: var(--display);
      font-weight: 800;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      font-size: 19px;
      white-space: nowrap;
      line-height: 1;
    }
    .brand:hover { text-decoration: none; color: var(--amber); }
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
      gap: 20px;
      font-family: var(--mono);
      font-size: 12px;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .nav-links > a { color: var(--muted); font-weight: 600; }
    .nav-links > a:hover { color: var(--ink); text-decoration: none; }

    .lang-switch {
      display: inline-flex;
      padding: 2px;
      gap: 2px;
      border-radius: var(--radius-sm);
      background: var(--flap);
      border: 1px solid var(--line-strong);
    }
    .lang-switch a {
      min-width: 34px;
      text-align: center;
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
      color: var(--muted);
      padding: 5px 9px;
      border-radius: 2px;
      line-height: 1.25;
      letter-spacing: 0.04em;
    }
    .lang-switch a:hover { color: var(--ink); text-decoration: none; background: var(--chassis-3); }
    .lang-switch a.active-lang {
      background: var(--amber);
      color: var(--flap);
    }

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
      color: var(--flap);
      border-color: var(--amber);
    }
    .btn-primary:hover, .button.primary:hover, .btn-accent:hover, .button.lime:hover {
      background: var(--amber-hover);
      border-color: var(--amber-hover);
    }
    .btn-ghost, .button.secondary {
      background: var(--flap);
      color: var(--ink);
      border-color: var(--line-strong);
    }
    .btn-ghost:hover, .button.secondary:hover {
      border-color: var(--amber);
      color: var(--amber);
      background: var(--chassis-3);
    }
    .btn:disabled, .button:disabled { opacity: 0.55; cursor: progress; }

    /* Sections & Steel Surfaces */
    .section { padding-block: 68px; border-top: 1px solid var(--line); }
    .section-head, .section-heading {
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 760px;
      margin-bottom: 28px;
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
      background: var(--flap);
      color: var(--ink-2);
      overflow-x: auto;
      font-size: 12.5px;
      line-height: 1.65;
      border: 1px solid var(--line);
      scrollbar-gutter: stable;
    }
    pre.code .c-key { color: var(--amber); }

    /* Unified Steel Footer */
    .site-footer, .footer {
      background: var(--bg-deep);
      color: var(--muted);
      padding: 44px 0 36px;
      font-size: 13px;
      border-top: 1px solid var(--line-strong);
    }
    .site-footer a, .footer a { color: var(--ink-2); font-weight: 600; }
    .site-footer a:hover, .footer a:hover { color: var(--amber); }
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
    .footer-links a:hover { color: var(--amber); }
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
