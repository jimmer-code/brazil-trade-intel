# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are China-to-Brazil and Brazil cross-border e-commerce sellers, pricing operators, and sourcing teams selling on Shopee BR, Mercado Livre, TikTok Shop BR, and Amazon BR. They need to price SKUs accurately under 2026 Brazilian import tax rules (Remessa Conforme $50 threshold vs. formal import cascading taxes across 27 UFs) and verify real net margin before shipping or listing.

Secondary users are e-commerce tool builders, ERP/spreadsheet operators, and AI agent developers integrating deterministic landed-cost, FX, CEP routing, NCM trade momentum, and ANVISA compliance checks via Google Sheets (`=BR_LANDED_COST`), REST API, MCP, or Apify.

## Product Purpose

Brazil Trade Intel (`https://br.acity.me`) is a deterministic 2026 Brazil import landed-cost, tax comparison, and compliance calculation engine. Success means a cross-border seller lands on the homepage, immediately calculates their exact Brazil landed cost, tax cliff, and marketplace net profit in the first viewport, trusts the verified 2026 numbers, and converts to a paid API key (Creem.io / Mianbaoduo), free Google Sheets formula, or MCP/Apify integration.

## Positioning

Unlike generic currency converters, outdated blog spreadsheets, or LLM guesses that hallucinate Brazilian cascading taxes (`ICMS por dentro`, `II`, `IPI`, `PIS/COFINS`, Siscomex), Brazil Trade Intel runs a deterministic, zero-PII, zero-proxy 2026 engine covering Lei 15.502/2026 Remessa Conforme rules (effective 2026-05-12), all 27 Brazilian UFs (including PA 19%), all 4 major marketplace fee cliffs (Shopee BR, Mercado Livre, TikTok Shop BR, Amazon BR), and live official data connectors (BCB PTAX, BrasilAPI/ViaCEP, MDIC Comex Stat, ANVISA).

## Operating Context

Sellers and operators evaluate pricing on desktop and mobile browsers across English (`/`), Portuguese (`/pt`), and Simplified Chinese (`/cn`), often switching between supplier quotes in USD/CNY and target retail prices in BRL while comparing RTS vs. formal import routes or copying numbers into Google Sheets and team chats via shareable calculation URLs.

## Capabilities and Constraints

- **Full-site unified redesign scope**: `/`, `/pt`, `/cn` landing + interactive landed-cost workbench, `/sheets` Google Sheets formula page, and all 39 localized SEO calculator/state-ICMS pages share one cohesive design and interaction system.
- **Zero third-party runtime dependencies & zero CDN**: Node 24 native TypeScript server rendering self-contained inline HTML/CSS/JS; `package.json` must remain dependency-free; HTML must not load external CDN scripts (`https://cdn.*`).
- **Typography**: Lightweight browser Web Fonts (e.g., Google Fonts) are permitted for stronger typographic distinction, with clean system fallbacks for EN/PT/CN.
- **Information architecture & interaction**: Full structural and interactive redesign is explicitly authorized (not a reskin)—reorganizing sections, elevating the calculator into a real-time interactive workbench, and upgrading result presentation.
- **Preserved product truth**: Keep all real 2026 tax/marketplace/connector calculations, trilingual routes (`/`, `/pt`, `/cn`), Creem.io and Mianbaoduo pricing/checkout flows, partner affiliate links, shareable URL parameters (`parseShareContext`), `/llms.txt`, `/openapi.json`, `/mcp`, and SEO structured data (JSON-LD, canonical tags, accessible tables/disclosures).
- **Zero PII**: No plaintext keys, emails, CPF/CNPJ, or user tracking PII anywhere in UI, logs, or telemetry.

## Brand Commitments

- **Name & Domain**: Brazil Trade Intel (`br.acity.me`)
- **Trilingual Parity**: Equal first-class experience across English (`/`), Português (`/pt`), and 简体中文 (`/cn`).
- **Redesign Mandate**: Replace the old "Emerald Workbench" visual identity, palette, layout, and interaction model completely rather than polishing it.

## Evidence on Hand

- Live deterministic tax engine (`src/tax-engine.ts`) with 2026 Remessa Conforme (Lei 15.502/2026) and formal import cascading tax math across 27 UFs and 4 marketplaces.
- Live demo API endpoint (`/v1/demo/landed-cost`) and authenticated API/MCP endpoints (`/v1/landed-cost`, `/mcp`).
- Real localized copy, FAQ, pricing tiers, Google Sheets Apps Script (`src/web/sheets.ts`), and 39 SEO calculator specs (`src/web/seo-pages.ts`).
- Do not fabricate customer testimonials, fake user counts, or unverified revenue claims.

## Product Principles

- **Calculate first, explain second**: Put the live landed-cost & margin workbench at the center of the first viewport so sellers prove the tool on their own SKU within seconds.
- **Make tax cliffs and hidden fees unmistakable**: Surface the $50 Remessa Conforme cliff, ICMS *por dentro* compounding, and marketplace fee-tier jumps visually rather than burying them in prose.
- **Zero-friction path from calculation to workflow**: Every calculation should lead naturally to sharing a quote, pulling it into Google Sheets, or automating it via API/MCP.
- **Trilingual clarity at equal density**: Chinese, Portuguese, and English copy must read natively without layout breakage or CJK/Latin hierarchy collapse.

## Accessibility & Inclusion

- Preserve semantic HTML landmarks, keyboard operability, accessible tables (`<caption id="tier-table-caption">`, `<th scope="row">`), `<details>` disclosures without nested headings inside `<summary>`, and sufficient contrast across all surfaces.
