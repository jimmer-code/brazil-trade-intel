# Brazil Trade Intel — Distribution & Growth Kit

Everything needed to list, distribute, and drive zero-paid-ad discovery across Apify Store, MCP directories, GitHub, and X (`@JimmerAI`).

---

## 1. Apify Store Listing Copy (Ready to Paste)

**Title**
`Brazil Trade Intel — Landed Cost, Tax & MCP`

**SEO Tagline**
`Zero-PII 2026 Brazil landed-cost API & MCP server: Remessa Conforme vs. formal import, 27-UF ICMS/DIFAL, BCB PTAX FX, CEP routing, Comex Stat trends & ANVISA checks.`

**Description**
Calculate true landed cost, net margin, and regulatory risk for China-to-Brazil cross-border SKUs — deterministically and with **zero PII, zero proxies, and official public sources only**.

### What it computes
- **Lei 15.502/2026 Remessa Conforme (RTS) vs. Formal Import**: 0% II up to USD 50, `max(0, 60% * CIF - $30)` above USD 50 up to USD 3,000, formal import cascading `II`, `IPI`, `PIS/COFINS`, Siscomex allocation, and **ICMS "por dentro"** across **all 27 Brazilian UFs** (including PA 19% effective 2026-01-01).
- **4 Marketplace Fee Cliffs**: Shopee BR (R$80 fee jump), Mercado Livre, TikTok Shop BR, and Amazon BR net margins, break-even pricing, and cliff alerts.
- **Official Live Connectors (Pay-Per-Event)**:
  - **BCB SGS PTAX** USD/BRL sell rate & Frankfurter CNY/BRL cross-rate.
  - **CEP-to-UF Routing** via BrasilAPI v2 with ViaCEP fallback.
  - **MDIC Comex Stat** monthly China → Brazil FOB USD momentum (MoM / YoY) by 4-digit NCM heading.
  - **ANVISA Open CSV** cosmetics regulatory barrier check (Grau 1 notify vs. Grau 2 register).
- **Dual Mode**: run batch SKU arrays through Apify Console/API, or connect AI agents directly via **Standby MCP** (`POST /mcp`).

### Pay-Per-Event (PPE) Pricing Table

| Event Name | Title | Price (USD) | When Charged |
| --- | --- | ---: | --- |
| `landed-cost-calculation` | Landed-Cost & Tax Calculation | `$0.004` | Every SKU evaluated (core tax engine + FX + 4 marketplaces) |
| `cep-routing` | CEP-to-UF Routing Lookup | `$0.001` | Only when `cep` is provided and resolved |
| `comex-trade-trend` | MDIC Comex Stat NCM Trend | `$0.002` | Only when `ncmChapter` is requested and returned |
| `anvisa-compliance-check` | ANVISA Cosmetics Barrier Check | `$0.002` | Only when `productKeyword` is requested and returned |

*Typical calls:*
- Core landed cost + marketplace cliffs: **`$0.004`**
- Landed cost + CEP routing: **`$0.005`**
- Full intel (core + CEP + Comex Stat + ANVISA): **`$0.009`**

### Example Input (Batch Mode)
```json
{
  "items": [
    {
      "fobUsd": 32,
      "freightUsd": 8,
      "cep": "01310-100",
      "regime": "compare",
      "channel": "shopee_br",
      "retailPriceBrl": 299,
      "ncmChapter": "3304",
      "productKeyword": "serum",
      "includeComexTrend": true,
      "includeAnvisaCheck": true
    }
  ]
}
```

### Example Output Summary
```json
{
  "request": { "fobUsd": 32, "freightUsd": 8, "destinationUf": "SP", "cep": "01310100" },
  "landedCost": {
    "recommendedRegime": "remessa_conforme",
    "activeLandedCostUsd": 48.19,
    "activeLandedCostBrl": 265.06
  },
  "ppeBilling": {
    "events": [
      { "eventName": "landed-cost-calculation", "count": 1, "unitPriceUsd": 0.004, "totalUsd": 0.004 },
      { "eventName": "cep-routing", "count": 1, "unitPriceUsd": 0.001, "totalUsd": 0.001 },
      { "eventName": "comex-trade-trend", "count": 1, "unitPriceUsd": 0.002, "totalUsd": 0.002 },
      { "eventName": "anvisa-compliance-check", "count": 1, "unitPriceUsd": 0.002, "totalUsd": 0.002 }
    ],
    "totalUsd": 0.009
  }
}
```

---

## 2. MCP Directory Submissions

Source manifest: [`mcp-manifest.json`](../mcp-manifest.json).

| Directory | Submission URL | Notes |
| --- | --- | --- |
| Official MCP Registry | `https://registry.modelcontextprotocol.io` | Publish `io.github.brazil-trade-intel/brazil-trade-intel` with `streamable-http` remote URL |
| Smithery | `https://smithery.ai` | Submit GitHub repo + Standby MCP endpoint |
| Glama | `https://glama.ai/mcp/servers` | Register server metadata + MIT license badge |
| PulseMCP | `https://www.pulsemcp.com` | Submit listing pointing to docs & Apify Standby URL |
| Apify Store | `https://apify.com/store` | Deploy via `apify push` from repo root (uses `.actor/actor.json` & `.actor/pay_per_event.json`) |

---

## 3. GitHub Open-Core + X (`@JimmerAI`) Automated Cadence

### GitHub Open-Core Positioning
- Keep the deterministic tax engine (`src/tax-engine.ts`), zero-PII official connectors, and Apify PPE adapter MIT-licensed and zero-dependency.
- Monetize convenience & hosted execution via **Apify Store PPE** and **Creem.io hosted API keys** (`$19 / $49 / $149`).

### X (`@JimmerAI`) Daily Pure-Image Signal Cadence
Run the generator daily (after live BCB PTAX closes):
```bash
node scripts/generate-daily-signal.ts
# Offline deterministic smoke test:
npm run signal:sample
```
Outputs:
- `artifacts/daily-signal-sample.json` — post payload (`automated: true`, `hasUrlInBody: false`)
- `artifacts/daily-signal-card.svg` — 1200×675 self-contained chart card (zero external fonts/CDNs)

**Strict X distribution rules:**
1. **Zero URLs or domains in the post body** (prevents X's ~13× outbound-link reach penalty). Domain watermark (`braziltradeintel.com`) stays **inside the image only**.
2. **Keep the `automated: true` label enabled** on `@JimmerAI`.
3. **Cadence**: 1 chart post/day (PTAX + CNY/BRL + Remessa Conforme SP vs. PA landed cost + Shopee/ML price-cliff alert); reply with links only when someone asks in comments.
4. **Weekly thread (1×/week)**: deep dive on one NCM chapter (e.g., `3304`, `8517`, `9503`) comparing Comex Stat MoM/YoY momentum vs. ANVISA/tax barriers.
