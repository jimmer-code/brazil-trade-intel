// Shared visual system for the server-rendered pages (/, /pt, /cn, /sheets).
// Everything is inline: no web fonts, no CDN, no third-party assets.

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const BRAND_MARK_SVG = `<svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><rect width="32" height="32" rx="8" fill="#0d4f36"/><path d="M16 6.5 27 16 16 25.5 5 16Z" fill="#f2c230"/><circle cx="16" cy="16" r="5.2" fill="#1d3f8f"/><path d="M11.2 15.1c3.3-1 6.6-.7 9.6.9" stroke="#fffdf8" stroke-width="1.1" fill="none" stroke-linecap="round"/></svg>`;

export const BASE_CSS = `
    :root {
      --paper: #f5f1e8;
      --paper-2: #ede7da;
      --surface: #fffdf8;
      --ink: #13201a;
      --ink-2: #1c2d25;
      --muted: #56625b;
      --subtle: #7a847e;
      --line: #e2dccd;
      --line-strong: #cdc5b2;
      --green: #0d4f36;
      --green-2: #13804f;
      --green-soft: #e3efe6;
      --yellow: #f2c230;
      --yellow-soft: #fdf3cf;
      --blue: #1d3f8f;
      --red: #b4381f;
      --night: #0f1a15;
      --night-2: #17251e;
      --night-line: #2a3a32;
      --night-ink: #eef2ec;
      --night-muted: #9fb0a6;
      --radius: 14px;
      --radius-sm: 9px;
      --shadow: 0 1px 0 rgba(19, 32, 26, 0.04), 0 18px 40px -24px rgba(19, 32, 26, 0.28);
      --serif: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, "Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", serif;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; -webkit-text-size-adjust: 100%; }
    @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } *, *::before, *::after { transition: none !important; animation: none !important; } }
    body {
      margin: 0; font-family: var(--sans); background: var(--paper); color: var(--ink);
      line-height: 1.55; -webkit-font-smoothing: antialiased; overflow-x: hidden;
    }
    code, pre, .mono { font-family: var(--mono); }
    .num { font-variant-numeric: tabular-nums; }
    a { color: var(--green); text-decoration: none; }
    a:hover { text-decoration: underline; text-underline-offset: 3px; }
    :focus-visible { outline: 2px solid var(--green-2); outline-offset: 2px; }
    .sr-only {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
    }
    .hidden { display: none !important; }
    .container { width: 100%; max-width: 1180px; margin: 0 auto; padding: 0 22px; }
    .eyebrow {
      display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700;
      letter-spacing: 0.08em; text-transform: uppercase; color: var(--green);
    }
    .eyebrow::before { content: ""; width: 18px; height: 2px; background: var(--yellow); border-radius: 2px; }

    /* Header */
    .site-header {
      position: sticky; top: 0; z-index: 30;
      background: rgba(245, 241, 232, 0.88); backdrop-filter: saturate(1.4) blur(10px);
      -webkit-backdrop-filter: saturate(1.4) blur(10px);
      border-bottom: 1px solid var(--line);
    }
    .nav { display: flex; align-items: center; justify-content: space-between; height: 64px; gap: 14px; }
    .brand { display: inline-flex; align-items: center; gap: 10px; color: var(--ink); font-weight: 750; letter-spacing: -0.015em; font-size: 15.5px; white-space: nowrap; }
    .brand:hover { text-decoration: none; }
    .brand-mark { width: 30px; height: 30px; flex: none; }
    .brand small { font-weight: 600; color: var(--subtle); font-size: 12px; letter-spacing: 0.02em; }
    .nav-links { display: flex; align-items: center; gap: 22px; font-size: 14px; }
    .nav-links > a { color: var(--muted); font-weight: 560; }
    .nav-links > a:hover { color: var(--ink); text-decoration: none; }
    .lang-switch {
      display: inline-flex; padding: 3px; gap: 2px; border-radius: 999px;
      background: var(--paper-2); border: 1px solid var(--line);
    }
    .lang-switch a {
      font-size: 12px; font-weight: 650; color: var(--muted); padding: 4px 10px; border-radius: 999px; line-height: 1.4;
    }
    .lang-switch a:hover { color: var(--ink); text-decoration: none; }
    .lang-switch a.active-lang { background: var(--surface); color: var(--ink); box-shadow: 0 1px 2px rgba(19, 32, 26, 0.12); }

    /* Buttons */
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      min-height: 44px; padding: 11px 20px; border-radius: 999px; font: inherit; font-size: 14.5px; font-weight: 650;
      border: 1px solid transparent; cursor: pointer; text-decoration: none; white-space: nowrap;
      transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
    }
    .btn:hover { text-decoration: none; }
    .btn:active { transform: translateY(1px); }
    .btn-primary { background: var(--green); color: #fff; box-shadow: 0 8px 20px -12px rgba(13, 79, 54, 0.8); }
    .btn-primary:hover { background: #0a3f2b; }
    .btn-accent { background: var(--yellow); color: var(--ink); box-shadow: 0 8px 20px -12px rgba(170, 128, 0, 0.9); }
    .btn-accent:hover { background: #e7b51d; }
    .btn-ghost { background: transparent; color: var(--ink); border-color: var(--line-strong); }
    .btn-ghost:hover { background: var(--surface); border-color: var(--ink); }
    .btn-on-dark { background: transparent; color: var(--night-ink); border-color: var(--night-line); }
    .btn-on-dark:hover { border-color: var(--night-muted); }
    .btn:disabled { opacity: 0.6; cursor: progress; }
    .btn .arrow { transition: transform 0.15s ease; }
    .btn:hover .arrow { transform: translateX(2px); }

    /* Sections */
    .section { padding: 84px 0; }
    .section-head { max-width: 720px; margin-bottom: 36px; }
    h1, h2, h3 { text-wrap: balance; }
    .section-head h2, .display {
      font-family: var(--serif); font-weight: 600; letter-spacing: -0.02em; line-height: 1.12;
      font-size: clamp(28px, 3.6vw, 40px); margin: 12px 0 12px;
    }
    .section-head p { margin: 0; color: var(--muted); font-size: 16.5px; }
    .card {
      background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow);
    }
    pre.code {
      margin: 0; padding: 20px 22px; border-radius: var(--radius-sm); background: var(--night); color: #d9e4dd;
      overflow-x: auto; font-size: 12.5px; line-height: 1.65; border: 1px solid var(--night-line);
    }
    pre.code .c-key { color: #f2c230; }

    /* Footer */
    .site-footer { background: var(--night); color: var(--night-muted); padding: 56px 0 40px; font-size: 13.5px; }
    .site-footer a { color: var(--night-ink); }
    .footer-grid { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 28px; }
    .footer-brand { max-width: 380px; }
    .footer-brand .brand { color: var(--night-ink); }
    .footer-brand p { margin: 12px 0 0; }
    .footer-links { display: grid; grid-template-columns: repeat(3, auto); gap: 10px 32px; align-content: start; }
    .footer-links a { opacity: 0.85; }
    .footer-links a:hover { opacity: 1; }
    .compliance { margin-top: 36px; padding-top: 20px; border-top: 1px solid var(--night-line); font-size: 12.5px; }

    @media (max-width: 720px) {
      .section { padding: 60px 0; }
      .container { padding: 0 18px; }
      .footer-links { grid-template-columns: repeat(2, auto); }
    }
`;
