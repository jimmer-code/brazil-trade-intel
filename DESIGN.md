---
world: signals-instruments-split-flap-concourse
seed: seed:51675abce0a8050d
---

# Design System — Brazil Trade Intel (Split-Flap Concourse)

## Visual World

**Split-Flap Concourse (`Departure Board`)** — dual-mode international freight & customs departure board engineered for cross-border sellers pricing SKUs into Brazil under Lei 15.502/2026:

- **Daylight Concourse (Default, `:root`)**: Warm architectural stone ground (`#F4F2EC`), sunlit white panels (`#FFFFFF`), recessed warm readout tray (`#EBE7DC`), crisp charcoal ink (`#141619`), deep ochre/amber text (`#8F5300`) with `#FFB000` primary switches, signal green (`#117A37`), and crimson (`#C62828`).
- **Night Concourse (Toggle, `html[data-theme="dark"]`)**: Brushed anodized steel chassis (`#141619`, `#1C1F24`), matte-black split-flap readout cells (`#0B0B0D`) with horizontal hinge seams, warm-white numerals (`#F2F2F2`), delay-amber (`#FFB000`), signal-green (`#30D158`), and cancel-red (`#FF5459`).
- **Instant Theme Switch**: `[data-theme-toggle]` button in the top navigation rail across `/`, `/pt`, `/cn`, `/sheets`, and all 39 SEO pages, persisted in `localStorage` (`bti_theme`) with zero-FOUC `<head>` hydration.

## Color Tokens (`src/web/theme.ts`)

| Token | Value | Role |
|---|---|---|
| `--chassis` | `#141619` | Primary brushed-steel page ground |
| `--chassis-2` | `#1c1f24` | Elevated steel bay / panel background |
| `--chassis-3` | `#24282f` | Control rail / active hover surface |
| `--bg-deep` | `#0e1013` | Deep concourse bands, telemetry strip, footer |
| `--flap` | `#0b0b0d` | Matte-black mechanical split-flap tile & input well |
| `--line` | `#2d3138` | Structural hairline divider |
| `--line-strong` | `#464b54` | Active bezel & container border |
| `--ink` | `#f2f2f2` | Primary painted letter-white copy & numerals |
| `--ink-2` | `#d8dce0` | Secondary readable table & list text |
| `--muted` | `#a7aaaf` | Supporting copy, column headers (≥6.5:1 on `--chassis`) |
| `--subtle` | `#828790` | Captions & tertiary hints |
| `--amber` | `#ffb000` | Primary CTA fill (`#0b0b0d` text), active tab/preset, $50 cliff warning |
| `--green` | `#30d158` | Positive net margin, healthy status lamp, price marker |
| `--red` | `#ff5459` | Negative net margin, validation error, formal-import tax warning |

## Typography

Loaded via lightweight Google Fonts (`FONT_LINKS_HTML` in `src/web/theme.ts`, zero `https://cdn.*`, clean CJK/system fallbacks):

- **Display (`--display`)**: `Barlow Condensed` (600, 700, 800) + `"PingFang SC", "Noto Sans SC", sans-serif` — uppercase condensed headlines, split-flap primary numbers, section headers.
- **Body (`--sans`)**: `Barlow` (400, 500, 600, 700) + `"PingFang SC", "Noto Sans SC", sans-serif` — high-legibility prose and descriptions.
- **Data / Code (`--mono`)**: `JetBrains Mono` (500, 600, 700) — tabular numerals, API endpoints, tax formulas, presets, and status lamps.

## Component & Interaction Grammar

- **Split-Flap Tiles (`.flap-cell` + `.flap-flip`)**: Matte-black hinged tiles with subtle horizontal center seam; cascade-flip smoothly (`260ms cubic-bezier(0.22, 1, 0.36, 1)`) when live numbers recalculate, disabled under `prefers-reduced-motion: reduce`.
- **Concourse Controls**: Segmented mechanical regime switches (`.regime-sw`), one-click SKU scenario presets (`.preset-btn`), and an interactive `$50 CLIFF` FOB range slider synced bi-directionally with `#fobUsd`.
- **Segmented LED Bars (`.compare-track`)**: Flat segmented blocks comparing Remessa Conforme vs. Formal Import (goods + freight vs. taxes).
- **No Eyebrow Kickers / No Generic Card Grids**: Headings stand directly on steel bays without eyebrow kickers; marketplace rules, setup steps, and product surfaces use horizontal departure-board rows instead of uniform rounded icon cards.
- **Full-Site Reach**: Shared across `/`, `/pt`, `/cn` (`src/web/landing.ts`), `/sheets` (`src/web/sheets.ts`), and all 39 localized SEO pages (`src/web/seo-pages.ts`).
