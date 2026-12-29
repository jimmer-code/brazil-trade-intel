// Shared visual system ("Emerald Workbench") for all server-rendered pages (/, /pt, /cn, /sheets, SEO).
// Everything is inline: zero web fonts, zero CDN, zero third-party runtime assets.

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const BRAND_MARK_SVG = `<svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><rect width="32" height="32" rx="8" fill="#0f5c41"/><path d="M16 6.5 27 16 16 25.5 5 16Z" fill="#d7f35e"/><circle cx="16" cy="16" r="5.2" fill="#102119"/><path d="M11.2 15.1c3.3-1 6.6-.7 9.6.9" stroke="#f4f6f1" stroke-width="1.2" fill="none" stroke-linecap="round"/></svg>`;

export const BASE_CSS = `
    :root {
      --bg: #f4f6f1;
      --bg-deep: #e9eee8;
      --paper: #f4f6f1;
      --paper-2: #e9eee8;
      --surface: #ffffff;
      --surface-soft: #f8faf7;
      --ink: #102119;
      --ink-2: #1c2f25;
      --muted: #4e5e54;
      --muted-2: #66756c;
      --subtle: #66756c;
      --line: #d7e0d8;
      --line-strong: #c4d1c7;
      --green: #0f5c41;
      --green-strong: #0a3f2d;
      --green-2: #147a55;
      --green-soft: #e1f1e8;
      --lime: #d7f35e;
      --lime-soft: #f1facd;
      --yellow: #d7f35e;
      --yellow-soft: #f1facd;
      --amber: #8d5500;
      --amber-soft: #fff6db;
      --blue: #274e86;
      --blue-soft: #e8f0ff;
      --red: #a23b2b;
      --red-soft: #fde9e5;
      --night: #0e1f18;
      --night-2: #162b22;
      --night-line: #243e33;
      --night-ink: #eef5f0;
      --night-muted: #a4bdb0;
      --radius-xl: 24px;
      --radius-lg: 18px;
      --radius-md: 12px;
      --radius: 18px;
      --radius-sm: 12px;
      --shadow: 0 24px 56px -32px rgba(16, 33, 25, 0.24);
      --shadow-sm: 0 10px 24px -18px rgba(16, 33, 25, 0.2);
      --sans: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --serif: var(--sans);
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html {
      -webkit-text-size-adjust: 100%;
      overscroll-behavior: none;
      overflow-x: clip;
    }
    @media (prefers-reduced-motion: no-preference) {
      html { scroll-behavior: smooth; }
    }
    body {
      margin: 0; font-family: var(--sans); background: var(--bg); color: var(--ink);
      line-height: 1.55; -webkit-font-smoothing: antialiased; overflow-x: clip;
    }
    code, pre, .mono { font-family: var(--mono); }
    .num { font-variant-numeric: tabular-nums; }
    a { color: var(--green); text-decoration: none; }
    a:hover { text-decoration: underline; text-underline-offset: 3px; }
    button, input, select { font: inherit; }
    button, a, [role="button"] { touch-action: manipulation; }
    input, select { font-size: max(1rem, 1em); }
    input:user-invalid, select:user-invalid { border-color: var(--red); }
    :focus-visible { outline: 3px solid rgba(15, 92, 65, 0.45); outline-offset: 3px; }
    .sr-only {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
    }
    .hidden { display: none !important; }
    .container { width: min(1180px, calc(100% - 40px)); margin-inline: auto; }
    .eyebrow {
      display: inline-flex; align-items: center; gap: 9px; font-size: 11px; font-weight: 800;
      letter-spacing: 0.12em; text-transform: uppercase; color: var(--green);
    }
    .eyebrow::before { content: ""; width: 20px; height: 2px; background: var(--lime); border-radius: 99px; }

    /* Unified Sticky Header */
    .site-header {
      position: sticky; top: 0; z-index: 40;
      background: rgba(244, 246, 241, 0.88);
      backdrop-filter: saturate(1.3) blur(14px);
      -webkit-backdrop-filter: saturate(1.3) blur(14px);
      border-bottom: 1px solid rgba(196, 209, 199, 0.85);
    }
    .nav { display: flex; align-items: center; justify-content: space-between; min-height: 70px; gap: 16px; }
    .brand { display: inline-flex; align-items: center; gap: 11px; color: var(--ink); font-weight: 800; letter-spacing: -0.02em; font-size: 15px; white-space: nowrap; }
    .brand:hover { text-decoration: none; }
    .brand-mark { width: 32px; height: 32px; flex: none; display: block; }
    .brand small { font-weight: 700; color: var(--muted-2); font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; }
    .nav-links { display: flex; align-items: center; gap: 22px; font-size: 13.5px; }
    .nav-links > a { color: var(--muted); font-weight: 700; }
    .nav-links > a:hover { color: var(--ink); text-decoration: none; }
    .lang-switch {
      display: inline-flex; padding: 3px; gap: 2px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--line);
    }
    .lang-switch a {
      min-width: 34px; text-align: center; font-size: 11px; font-weight: 800;
      color: var(--muted); padding: 5px 10px; border-radius: 999px; line-height: 1.3;
    }
    .lang-switch a:hover { color: var(--ink); text-decoration: none; }
    .lang-switch a.active-lang { background: var(--lime); color: var(--ink); box-shadow: 0 2px 6px rgba(16, 33, 25, 0.14); }

    /* Buttons */
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      min-height: 48px; padding: 12px 20px; border-radius: var(--radius-md); font: inherit; font-size: 14px; font-weight: 800;
      border: 1px solid transparent; cursor: pointer; text-decoration: none; white-space: nowrap;
      transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
    }
    @media (prefers-reduced-motion: no-preference) {
      .btn { transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease; }
      .btn:hover { transform: translateY(-1px); }
      .btn:active { transform: translateY(0); }
      .btn .arrow { transition: transform 0.16s ease; }
      .btn:hover .arrow { transform: translateX(2px); }
    }
    .btn:hover { text-decoration: none; }
    .btn-primary { background: var(--green); color: #fff; box-shadow: 0 12px 22px -16px rgba(15, 92, 65, 0.9); }
    .btn-primary:hover { background: var(--green-strong); }
    .btn-accent { background: var(--lime); color: var(--ink); }
    .btn-accent:hover { background: #c9e64c; }
    .btn-ghost { background: var(--surface); color: var(--ink); border-color: var(--line-strong); }
    .btn-ghost:hover { background: var(--surface-soft); border-color: var(--green); }
    .btn-on-dark { background: transparent; color: var(--night-ink); border-color: var(--night-line); }
    .btn-on-dark:hover { border-color: var(--night-muted); }
    .btn:disabled { opacity: 0.6; cursor: progress; }

    /* Sections & Surfaces */
    .section { padding-block: 80px; }
    .section-head { max-width: 720px; margin-bottom: 34px; }
    h1, h2, h3 { text-wrap: balance; }
    .section-head h2, .display {
      font-weight: 850; letter-spacing: -0.04em; line-height: 1.08;
      font-size: clamp(28px, 3.6vw, 42px); margin: 12px 0 12px;
    }
    .section-head p { margin: 0; color: var(--muted); font-size: 16px; }
    .card {
      background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm);
    }
    pre.code {
      margin: 0; padding: 20px 22px; border-radius: var(--radius-md); background: var(--night); color: var(--night-ink);
      overflow-x: auto; font-size: 12.5px; line-height: 1.65; border: 1px solid var(--night-line);
      scrollbar-gutter: stable;
    }
    pre.code .c-key { color: var(--lime); }

    /* Unified Footer */
    .site-footer { background: var(--bg-deep); color: var(--muted); padding: 48px 0 40px; font-size: 13px; border-top: 1px solid var(--line); }
    .site-footer a { color: var(--ink); font-weight: 650; }
    .footer-grid { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 28px; }
    .footer-brand { max-width: 420px; }
    .footer-brand .brand { color: var(--ink); }
    .footer-brand p { margin: 10px 0 0; color: var(--muted); }
    .footer-links { display: grid; grid-template-columns: repeat(3, auto); gap: 10px 28px; align-content: start; }
    .footer-links a { color: var(--muted); }
    .footer-links a:hover { color: var(--ink); }
    .compliance { margin-top: 32px; padding-top: 18px; border-top: 1px solid var(--line-strong); font-size: 12px; color: var(--muted-2); }

    @media (pointer: coarse) {
      input, select { min-height: 52px; }
    }
    @media (max-width: 720px) {
      .section { padding-block: 56px; }
      .container { width: min(100% - 28px, 680px); }
      .footer-links { grid-template-columns: repeat(2, auto); }
    }
`;
