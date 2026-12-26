# Brazil Trade Intel — Landed Cost, Tax & MCP

> **Deterministic 2026 Brazil cross-border landed-cost calculator, 27-UF ICMS/DIFAL tax engine, 4 marketplace fee-cliff analyzer, live BCB PTAX FX, CEP-to-UF routing, MDIC Comex Stat NCM trends, and ANVISA cosmetics barrier checks — via Apify Batch PPE or Standby Streamable HTTP MCP.**

Built for **cross-border e-commerce sellers, ERPs, pricing bots, freight forwarders, and AI agents** selling into Brazil (Shopee Brasil, Mercado Livre, TikTok Shop BR, and Amazon BR).

- **Zero scraping. Zero proxies. Zero PII.** Every calculation runs deterministically on official Brazilian tax formulas and public government APIs.
- **Standby MCP Endpoint:** `https://jimmer-intel--brazil-trade-intel.apify.actor/mcp`

---

## MCP Tools & Capabilities

| MCP Tool | Purpose | Upstream Calls | Base PPE Event |
| :--- | :--- | :--- | :--- |
| `calculate_brazil_landed_cost` | Fast 2026 Lei 15.502/2026 **Remessa Conforme (RTS)** vs. **Formal Import** comparison, 27-UF ICMS *por dentro* (including Pará 19% RTS), interstate DIFAL, and 4 marketplace net-margin & fee-cliff warnings | Live cached BCB PTAX FX (unless `usdBrlRate` is provided) | `landed-cost-calculation` |
| `get_brazil_trade_intel` | Full landed-cost evaluation **plus** optional CEP→UF routing, MDIC Comex Stat China→Brazil monthly NCM import momentum, and ANVISA cosmetics Grau 1 vs. Grau 2 barrier scan | BCB PTAX, BrasilAPI/ViaCEP, MDIC Comex Stat, ANVISA Open CSV | `landed-cost-calculation` + succeeded add-ons |

> **Fair billing guarantee:** You are only billed for enrichments that you request **and** that succeed. If an upstream government API fails or times out, that add-on event is not charged.

---

## Pay-Per-Event Pricing

Apify Store automatically applies plan-level discounts (**Bronze -10%**, **Silver -20%**, **Gold -30%**). The Store sidebar *"from $2.80 / 1,000"* reflects the **Gold-tier (-30%)** rate for the primary event; standard Free/Starter accounts are billed at the 100% list price below.

| PPE Event | What It Covers | Free / Starter (100%) | Per 1,000 (List) | Gold Tier (-30% / 1,000) |
| :--- | :--- | ---: | ---: | ---: |
| `landed-cost-calculation` *(primary)* | Core 2026 landed-cost, 27-UF ICMS/DIFAL, BCB FX & 4 marketplace fee cliffs | `$0.004` | `$4.00` | `$2.80` |
| `cep-routing` *(optional)* | 8-digit CEP → UF, municipality & IBGE code | `$0.001` | `$1.00` | `$0.70` |
| `comex-trade-trend` *(optional)* | MDIC Comex Stat monthly China→Brazil FOB USD, MoM% & YoY% for 4-digit NCM | `$0.002` | `$2.00` | `$1.40` |
| `anvisa-compliance-check` *(optional)* | ANVISA open CSV Grau 1 notification vs. Grau 2 registration barrier scan | `$0.002` | `$2.00` | `$1.40` |
| `apify-actor-start` *(platform)* | One-time batch Actor startup fee per GB of memory (billed by Apify) | `$0.00005` / GB | — | `$0.00005` / GB |

---

## Input Fields (Batch Actor & MCP)

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `fobUsd` | `number` | Yes | Merchandise FOB value in USD (`0.01` – `1,000,000`). |
| `freightUsd` | `number` | No | International freight in USD (default `0`). |
| `insuranceUsd` | `number` | No | Cargo insurance in USD (default `0`). |
| `destinationUf` | `string` | No | 2-letter Brazilian state code (`AC`–`TO`). Omit to auto-resolve from `cep` (defaults to `SP` if both omitted). |
| `cep` | `string` | No | 8-digit Brazilian postal code (e.g. `"01310-100"`). Triggers `cep-routing` (`+$0.001`). |
| `originUf` | `string` | No | Domestic origin UF for formal-import interstate ICMS & DIFAL. |
| `regime` | `string` | No | `"compare"` (default), `"remessa_conforme"`, or `"formal_import"`. |
| `usdBrlRate` | `number` | No | Optional USD/BRL override (`1`–`20`). Omit to use live BCB PTAX sell rate. |
| `channel` | `string` | No | `"shopee_br"`, `"mercadolivre"`, `"tiktok_shop_br"`, or `"amazon_br"`. |
| `retailPriceBrl` | `number` | No | Target retail price in BRL for net profit, net margin %, and fee-cliff alerts. |
| `targetMarginPct` | `number` | No | Target net margin % (`0`–`94.9`) to back-solve required BRL retail price. |
| `ncmChapter` | `string` | No | 4-digit NCM heading (e.g. `"3304"`). Triggers `comex-trade-trend` (`+$0.002`). |
| `productKeyword` | `string` | No | Cosmetics keyword (e.g. `"serum"`). Triggers `anvisa-compliance-check` (`+$0.002`). |
| `includeComexTrend` | `boolean` | No | Toggle Comex Stat lookup when `ncmChapter` is provided (default `true`). |
| `includeAnvisaCheck` | `boolean` | No | Toggle ANVISA lookup when `productKeyword` is provided (default `true`). |
| `items` | `array` | No | Batch mode: array of item objects matching the fields above (each isolated so one bad item never fails the batch). |

---

## Complete Example Call & Real Output

### Example Input (Batch Run or `get_brazil_trade_intel` MCP Tool)

```json
{
  "fobUsd": 25,
  "freightUsd": 5,
  "cep": "01310-100",
  "regime": "compare",
  "channel": "shopee_br",
  "retailPriceBrl": 199,
  "ncmChapter": "3304",
  "productKeyword": "serum"
}
```

### Example Output (Verified Live Response)

```json
{
  "request": {
    "fobUsd": 25,
    "freightUsd": 5,
    "insuranceUsd": 0,
    "destinationUf": "SP",
    "originUf": null,
    "cep": "01310100",
    "regime": "compare",
    "ncmChapter": "3304",
    "productKeyword": "serum"
  },
  "fx": {
    "status": "ok",
    "usdBrlRate": 5.6779,
    "usdBrlDate": "2026-12-24",
    "usdBrlSource": "bcb_ptax_sell",
    "cnyBrlRate": 0.845803,
    "metaSelicPct": 13.75,
    "ipcaMonthlyPct": 0.36
  },
  "routing": {
    "cep": "01310100",
    "uf": "SP",
    "municipality": "São Paulo",
    "ibgeCode": "3550308",
    "provider": "brasilapi"
  },
  "landedCost": {
    "customsValueUsd": 30,
    "usdBrlRate": 5.6779,
    "destinationUf": "SP",
    "recommendedRegime": "remessa_conforme",
    "savingsUsd": 54.01,
    "activeLandedCostUsd": 36.14,
    "activeLandedCostBrl": 205.23,
    "remessaConforme": {
      "eligible": true,
      "tier": "up_to_50_usd",
      "iiRatePct": 0,
      "iiUsd": 0,
      "icmsRatePct": 17,
      "icmsUsd": 6.14,
      "totalTaxesUsd": 6.14,
      "landedCostUsd": 36.14,
      "landedCostBrl": 205.23,
      "effectiveTaxRatePct": 20.48
    },
    "formalImport": {
      "iiUsd": 5.4,
      "pisUsd": 0.63,
      "cofinsUsd": 2.9,
      "siscomexFeeAllocatedUsd": 35,
      "icmsRatePct": 18,
      "icmsUsd": 16.23,
      "totalTaxesUsd": 25.15,
      "landedCostUsd": 90.15,
      "landedCostBrl": 511.88
    },
    "marketplaces": [
      {
        "channel": "shopee_br",
        "label": "Shopee Brasil",
        "retailPriceBrl": 199,
        "commissionPct": 14,
        "fixedFeeBrl": 20,
        "totalMarketplaceFeesBrl": 47.86,
        "netProfitBrl": -54.09,
        "netMarginPct": -27.18,
        "breakEvenRetailPriceBrl": 268.88,
        "cliffWarnings": [
          {
            "cliffKey": "shopee_fee_jump_100",
            "thresholdBrl": 100,
            "status": "crossed",
            "message": "Crossed Shopee R$100 fee cliff: fixed fee is R$20.00/item (commission 14%). Verify net gain vs R$99.90.",
            "recommendedBelowBrl": 99.9
          },
          {
            "cliffKey": "shopee_fee_jump_200",
            "thresholdBrl": 200,
            "status": "approaching",
            "message": "Approaching Shopee R$200 fee cliff: fixed fee jumps from R$20.00 to R$26.00.",
            "recommendedBelowBrl": 199.9
          }
        ]
      }
    ]
  },
  "comexTrend": {
    "status": "ok",
    "ncmChapter": "3304",
    "ncmLabel": "Beauty, cosmetics and skincare preparations",
    "latestPeriod": "2026-11",
    "latestFobUsd": 7360134,
    "momPct": -19.9,
    "yoyPct": 78.5
  },
  "anvisaBarrier": {
    "status": "ok",
    "keyword": "serum",
    "dominantBarrier": "grau_1_notify",
    "grau1Count": 43,
    "grau2Count": 0,
    "matchedCount": 43
  },
  "computedAt": "2026-12-26T02:03:55.445Z",
  "billableEvents": 4
}
```

---

## Connecting via MCP (Streamable HTTP)

```json
{
  "mcpServers": {
    "brazil-trade-intel": {
      "url": "https://jimmer-intel--brazil-trade-intel.apify.actor/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_API_TOKEN"
      }
    }
  }
}
```

---

## Data Sources, Update Cadence & Legal Disclaimer

- **Remessa Conforme (RTS) & Import Taxes:** Modeled on Brazilian federal **Lei 15.502/2026** (0% Import Tax for customs value `<= $50`; `60% - $30` deduction for `$50 < value <= $3,000`; formal import required above `$3,000`) plus 2026 27-UF ICMS *por dentro* schedules (including Pará 19% RTS) and CONFAZ interstate DIFAL rules. Tax tables are reviewed and updated via versioned releases whenever federal *Portarias* or state ICMS schedules change.
- **Live FX & Macro:** Banco Central do Brasil (BCB) SGS PTAX sell series (`bcdata.sgs.1`), Selic (`432`), IPCA (`433`), with Frankfurter/ECB cross-rate validation (fetched live with short-TTL in-memory caching; every response includes `usdBrlDate` and `computedAt`).
- **Routing, Trade & Compliance:** BrasilAPI v2 (ViaCEP fallback, zero street/PII retention), MDIC Comex Stat official monthly China→Brazil NCM statistics, and ANVISA public cosmetics open CSV (CNPJ and company/personal identifiers stripped before output).
- **Not Tax or Legal Advice:** All calculations and compliance flags are **informational commercial estimates** for pricing and pre-shipment screening. They do not constitute binding legal, customs brokerage, or tax advice. Always confirm final NCM classification, state *Substituição Tributária* (ICMS-ST), and ANVISA registration requirements with a licensed Brazilian *despachante aduaneiro* or tax advisor before shipment.
