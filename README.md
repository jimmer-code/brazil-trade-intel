# Brazil Trade Intel

> **Live Web & API (EN / PT / CN):** https://br.acity.me · [Português](https://br.acity.me/pt) · [简体中文](https://br.acity.me/cn)  
> **Apify Store (Pay-Per-Event + Standby MCP):** https://apify.com/jimmer_intel/brazil-trade-intel  
> **Free Google Sheets Formula (`=BR_LANDED_COST`):** https://br.acity.me/sheets  
> **MCP Server Endpoint:** `https://br.acity.me/mcp` · `https://jimmer-intel--brazil-trade-intel.apify.actor/mcp` · [`/llms.txt`](https://br.acity.me/llms.txt) · [`/openapi.json`](https://br.acity.me/openapi.json)  
> **Partner Program (25% Lifetime + 5% Tier-2):** https://affiliates.creem.io/join/brazil-trade-partners

Zero-PII, zero-proxy, zero-dependency standalone Node 24 TypeScript engine for **2026 Brazil cross-border landed-cost calculation, tax comparison, FX, CEP routing, NCM trade momentum, and ANVISA cosmetics barrier checks**.

## Features

- **2026 Tax Engine (`src/tax-engine.ts`)**: Remessa Conforme (RTS, Lei 15.502/2026 eff. 2026-05-12: 0% II `<= $50`, `60% - $30` above `$50`) vs. formal import cascading tax (`II`, `IPI`, `PIS/COFINS`, Siscomex, ICMS *por dentro*) across all **27 Brazilian UFs** (including PA 19% effective 2026-01-01).
- **4 Marketplace Fee Cliffs**: Shopee BR, Mercado Livre, TikTok Shop BR, and Amazon BR margin analysis, break-even pricing, and fee-tier jump alerts.
- **Official Zero-PII Connectors (`src/connectors/`)**: BCB SGS PTAX + Frankfurter CNY/BRL cross-rate, BrasilAPI v2 / ViaCEP postal routing, MDIC Comex Stat NCM momentum, and ANVISA open CSV barrier scan.
- **Standalone HTTP + MCP Server (`src/server.ts`)**: Landing page, `/llms.txt`, `/openapi.json`, `/v1/healthz`, rate-limited `/v1/demo/landed-cost`, authenticated `/v1/landed-cost`, Streamable JSON-RPC 2.0 `/mcp`, and idempotent Creem.io billing webhooks.
- **Apify Store PPE Actor & Standby MCP (`src/apify-main.ts`, `.actor/`)**: Itemized Pay-Per-Event charging (`$0.004` core, `+$0.001` CEP, `+$0.002` Comex Stat, `+$0.002` ANVISA) with zero runtime dependencies in this repository (`apify` is installed at Docker build time).
- **Monitoring & Distribution Kit**: Zero-PII `ntfy` health monitor (`scripts/monitor.ts`), MCP registry manifest (`mcp-manifest.json`), and daily zero-URL X chart generator (`scripts/generate-daily-signal.ts`).

## Requirements

- Node.js `>= 24.0.0` (uses native TypeScript stripping, `node:test`, and `node:sqlite`)
- Zero third-party runtime dependencies

## Quick Start

```bash
# Run the full 6-gate verification suite
npm run check

# Individual scripts
npm run typecheck      # tsc --noEmit
npm test               # unit & integration tests (node --test)
npm run verify:e2e     # full Creem webhook + REST + MCP sandbox E2E
npm run verify:apify   # batch & Standby MCP PPE simulation
npm run monitor:dry    # self-test health monitor (dry-run, no outbound alerts)
npm run signal:sample  # generate offline X post JSON + 1200x675 SVG card

# Start standalone server locally
PORT=4370 npm start
```

## Documentation

- [Distribution & Growth Kit](docs/DISTRIBUTION-KIT.md) — Apify Store copy, MCP directory URLs, and X daily signal cadence.
- [KYC & Go-Live Checklist (中文)](docs/KYC-AND-GOLIVE.md) — 10-minute personal KYC, Creem sandbox setup, hardened deploy templates, and unit economics.
- [MCP Registry Manifest](mcp-manifest.json)
- [Environment Template](.env.example)

## Related AI Agent & MCP Tools

- **Glama Router Storefront**: https://glama.ai/router/sellers/brazil-trade-intel — Pay-per-call hosted MCP access for Brazil Trade Intel.
- **OR-Tools Optimizer**: https://apify.com/jimmer_intel/or-tools-optimizer — Deterministic Google OR-Tools CP-SAT solver for 3D carton packing and $50 Remessa Conforme PO parcel splitting (zero LLM arithmetic hallucination).
- **Global Macro Brief Intel**: https://apify.com/jimmer_intel/global-macro-brief-intel — Structured geopolitical & macro intelligence covering 28 maritime chokepoints and the global macro calendar for AI agents.

## License

MIT
