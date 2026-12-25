# n8n-nodes-brazil-trade

Official n8n community node and workflow blueprint for **[Brazil Trade Intel](https://br.acity.me)** — 2026 Lei 15.502/2026 landed cost, 27-UF ICMS/DIFAL, live BCB PTAX FX, and marketplace fee-cliff alerts (Shopee R$80/100/200, Mercado Livre R$79, TikTok Shop R$50, Amazon BR R$79).

## English Quickstart

1. Install this node in n8n: **Settings → Community Nodes → Install → `n8n-nodes-brazil-trade`**.
2. Create credentials **Brazil Trade Intel API** with:
   - **Base URL**: `https://br.acity.me`
   - **API Key**: your `bti_live_...` key from [https://br.acity.me/#pricing](https://br.acity.me/#pricing) (or test with the free Google Sheets tier at `/sheets`).
3. Import the ready-to-run workflow:
   - `workflows/auto-reprice-br-ptax-cliff.json`
   - Runs daily at 09:00 BRT, checks live BCB PTAX FX + landed cost via `/v1/landed-cost`, detects Shopee R$80 / Mercado Livre R$79 price cliffs, and alerts WhatsApp, Slack, or Feishu/Lark automatically!

### Operations
- **Calculate Landed Cost** (`POST /v1/landed-cost`): Remessa Conforme vs. formal import, 27-UF ICMS, net margin, break-even price, and cliff warnings.
- **Full Trade Intel** (`POST /v1/landed-cost` with CEP/NCM/ANVISA): Adds CEP-to-UF routing, MDIC Comex Stat NCM momentum, and ANVISA cosmetics barrier check.

---

## Guia Rápido (Português BR)

Nó comunitário oficial para **n8n** integrado à API **[Brazil Trade Intel](https://br.acity.me/pt)** — custo landed sob a **Lei 15.502/2026**, ICMS nas 27 UFs (incluindo PA 19%), câmbio PTAX do Banco Central e alertas automáticos dos degraus de taxa do **Mercado Livre (R$79)**, **Shopee BR (R$80/100/200)**, **TikTok Shop BR (R$50)** e **Amazon BR (R$79)**.

1. Instale em **Settings → Community Nodes → Install → `n8n-nodes-brazil-trade`**.
2. Configure a credencial **Brazil Trade Intel API**:
   - **Base URL**: `https://br.acity.me`
   - **API Key**: sua chave `bti_live_...` obtida em [https://br.acity.me/pt#pricing](https://br.acity.me/pt#pricing).
3. Importe o workflow pronto `workflows/auto-reprice-br-ptax-cliff.json`:
   - Dispara todo dia às 09:00 BRT.
   - Consulta PTAX + custo landed atualizado por SKU.
   - Envia alerta automático no **WhatsApp**, **Slack** ou **Feishu** sempre que o câmbio empurrar o preço de break-even para cima de R$79 (ML) ou R$80 (Shopee)!
