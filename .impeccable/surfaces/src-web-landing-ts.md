---
version: 1
slug: "src-web-landing-ts"
primary_target: "src/web/landing.ts"
related_targets: ["src/web/theme.ts","src/web/sheets.ts","src/web/seo-pages.ts"]
---

# Surface Brief: Brazil Trade Intel Full-Site Redesign

- **Scope:** Full-site unified visual and interactive redesign across `/` (`/pt`, `/cn`) in `src/web/landing.ts`, shared visual system in `src/web/theme.ts`, `/sheets` in `src/web/sheets.ts`, and all 39 SEO pages in `src/web/seo-pages.ts`.
- **Mode:** Persuade (with a live Operate-grade calculator board in the first viewport).
- **Audience:** Cross-border China/Brazil e-commerce sellers on Shopee BR, Mercado Livre, TikTok Shop BR, and Amazon BR, plus developers integrating Google Sheets, REST API, and MCP.
- **Job:** Immediately calculate 2026 Brazil landed cost, Remessa Conforme $50 tax cliff, ICMS *por dentro*, and 4-marketplace net profit in the first viewport, then convert to paid API keys, free Google Sheets formula, or MCP.
- **Proof:** Live `/v1/demo/landed-cost` deterministic engine, 27-UF ICMS coverage, 4 marketplace fee cliffs, real Creem.io / Mianbaoduo pricing, and shareable deep-linked SKU URLs.
- **Constraints:** Zero third-party runtime dependencies in `package.json`, zero `https://cdn.*` URLs, zero PII, full EN/PT/CN parity, all existing tests and 6-gate `npm run check` passing. Lightweight Google Fonts permitted with clean fallbacks.

## Direction contract

- **THESIS:** Replace the generic green-and-lime Brazil SaaS template with an international freight concourse split-flap departure board (`Departure Board`), turning every 2026 Brazil landed-cost, $50 tax cliff, and marketplace margin calculation into a live, scannable mechanical departure readout.
- **OWN-WORLD:** Brushed anodized steel chassis (`#141619`, `#1E2126`, `#2A2D31`), matte-black split-flap tiles (`#0B0B0D`) with crisp horizontal hinge seams, painted warm-white condensed display and tabular numerals (`#F2F2F2`), delay-amber (`#FFB000`) for primary actions and $50 tax cliff / fee-tier jump alerts, signal-green (`#2ECC71`) for profitable routes, and cancel-red (`#E03A3E`) for margin losses.
- **STORY:** Sellers land, see live 2026 tax and marketplace numbers already active on the board, drag or edit FOB/freight/UF/channel to watch the flaps flip across the $50 Remessa Conforme cliff in real time, trust the exact deterministic breakdown, and immediately copy a share link, install the free Google Sheets formula, or purchase API/MCP access.
- **FIRST VIEWPORT:** Compact brushed-steel top rail (brand mark, trilingual EN/PT/CN switch, concise section links, primary API key action) directly above a full-width split-flap concourse headline and the working Live Landed-Cost Departure Board (scenario quick-presets, interactive FOB/freight/UF/retail-price console with live $50 cliff slider, and cascading split-flap readout for Landed Cost, Effective Tax Rate, and Net Margin across all 4 marketplaces).
- **FORM:** Split-Flap Concourse (`signals-instruments-split-flap-concourse`, competitive catalog challenger chosen by user), `seed:51675abce0a8050d`.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
