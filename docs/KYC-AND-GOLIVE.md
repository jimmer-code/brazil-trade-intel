# 10 分钟个人 KYC 与上线 Checklist（Brazil Trade Intel）

> 本文档只做准备，**不会自动执行部署、注册或任何外发操作**。真正部署上线或录入真实密钥前，请由 Jimmy 明确确认。

---

## 第 1 步：Apify Store 个人注册与收款（约 4 分钟）

1. 用个人邮箱注册 Apify 账号并安装 CLI：`npm i -g apify-cli && apify login`。
2. 在本仓库根目录执行（需你确认后执行）：
   ```bash
   apify push
   ```
   仓库已内置 `.actor/actor.json`、`.actor/input_schema.json`、`.actor/pay_per_event.json` 与 `Dockerfile`（Apify Cloud 构建时自动安装 `apify` SDK，本仓库保持零第三方运行时依赖）。
3. 进入 Apify Console → **Insights > Payouts**：
   - 完成个人实名 KYC。
   - **收款方式二选一**（注意最低提现门槛）：
     - **PayPal / Wise**：最低 **$20** 起付。
     - **Payoneer 虚拟美元户（走 Bank / SWIFT）**：最低 **$100** 起付。
   - **首期账期提醒**：Apify 首笔结算通常有 **35–55 天**账期，上线初期先关注 PPE 事件计数，别把账期误判为结算异常。
4. 在 Actor 的 **Publication / Monetization** 中核对 4 个 PPE 事件单价与 `.actor/pay_per_event.json` 一致：
   - `landed-cost-calculation`: `$0.004`
   - `cep-routing`: `$0.001`
   - `comex-trade-trend`: `$0.002`
   - `anvisa-compliance-check`: `$0.002`

---

## 第 2 步：Creem.io 个人注册与沙箱验证（约 4 分钟）

1. 注册 Creem.io 个人账号（大陆身份证实名 KYC + 绑定个人支付宝收款）。
2. 创建 3 个商品（价格与代码 `src/billing/plans.ts` 严格一致）：
   - `starter_credits`：**$19** 一次性（5,000 credits）→ 记录 `CREEM_PRODUCT_STARTER`
   - `pro_monthly`：**$49/月** 订阅（25,000 credits/mo）→ 记录 `CREEM_PRODUCT_PRO`
   - `scale_monthly`：**$149/月** 订阅（100,000 credits/mo）→ 记录 `CREEM_PRODUCT_SCALE`
3. 先配置 **Test 模式**：`CREEM_ENV=test`、`CREEM_API_KEY=creem_test_...` 与 Webhook Secret（回调地址 `https://<域名>/webhooks/creem`）。
4. 跑一笔真实沙箱支付回调，确认 HMAC 验签、幂等重放、API Key 派发与退款吊销均正常后，再切换到 `CREEM_ENV=live`、`CREEM_API_KEY=creem_live_...`。

---

## 第 3 步：写入密钥并部署（约 2 分钟，需 Jimmy 明确批准后执行）

1. 参考 `.env.example` 创建服务器密钥文件并锁定权限：
   ```bash
   sudo mkdir -p /etc/brazil-trade-intel
   sudo cp .env.example /etc/brazil-trade-intel/env
   sudo chmod 600 /etc/brazil-trade-intel/env
   sudo nano /etc/brazil-trade-intel/env
   ```
   至少填入：`CREEM_API_KEY`、`CREEM_WEBHOOK_SECRET`、`CREEM_PRODUCT_*`、`RESEND_API_KEY`（或 `DELIVERY_WEBHOOK_URL`）、`NTFY_TOPIC`、`PUBLIC_BASE_URL`。
2. 复制部署模板（仅在 Jimmy 批准后执行）：
   ```bash
   sudo cp deploy/brazil-trade-intel.service /etc/systemd/system/
   sudo cp deploy/brazil-trade-intel-monitor.service /etc/systemd/system/
   sudo cp deploy/brazil-trade-intel-monitor.timer /etc/systemd/system/
   sudo cp deploy/brazil-trade-intel.caddy /etc/caddy/conf.d/brazil-trade-intel.caddy
   sudo systemctl daemon-reload
   sudo systemctl enable --now brazil-trade-intel.service brazil-trade-intel-monitor.timer
   sudo systemctl reload caddy
   ```
   服务仅监听 `127.0.0.1:4370`，由 Caddy 反代对外提供 HTTPS。

---

## 第 4 步：切换主体（香港公司 / 国内公司）的硬触发条件

初期用个人 KYC 零成本验证需求，出现以下**任一**硬信号再切换主体：

| 目标主体 | 支付/收款渠道 | 硬触发条件 |
| --- | --- | --- |
| **朋友香港公司** | Stripe HK / Polar | 连续 2 个月净营收 ≥ **$2,000/月**，或单月出现 ≥ 3 位欧美 B2B 客户要求信用卡月付直收/海外企业 Invoice |
| **国内公司主体** | 对公收款 + 增值税发票 | 出现明确国内跨境 ERP/大卖客户要求 **≥ ¥10,000/年** 年付合同并开具国内对公发票 |

---

## 第 5 步：零人工运行 5 项核心监控指标与盈亏测算

### 5 项核心监控指标（`scripts/monitor.ts` 每 5 分钟自动巡检）
1. `/v1/healthz` 可用性：HTTP 200 且 `ok: true`、`dbOk: true`。
2. `/v1/demo/landed-cost` 税率校验：PA Remessa Conforme `icmsRatePct === 19` 且 Shopee R$80 断层告警正常。
3. API 延迟阈值：核心接口 P95 / 单次探测 `< 3000ms`。
4. SQLite 账本文件状态：`billing.sqlite` 可读且非空（无损坏/丢库）。
5. 外部数据源健康度（可选 `--check-fx`）：BCB PTAX 汇率可拉取且非静态 fallback。

> 告警通过 `ntfy` 推送，内容仅包含检查名、状态码和耗时，**绝不含邮箱、API Key 或任何 PII**。

### 单次与月度盈亏测算（零代理、零 LLM 成本结构）

| 渠道/套餐 | 标价 | 单次/月度直接成本估算 | 平台/支付抽成参考 | 估算毛利率 |
| --- | ---: | ---: | ---: | ---: |
| Apify Core (`landed-cost-calculation`) | `$0.004`/次 | `< $0.0001`（纯本地算力 + 免费官方 API） | Apify 20% 平台分成 | **~75%+**（扣算力后） |
| Apify Full (核心+CEP+Comex+ANVISA) | `$0.009`/次 | `< $0.0003` | Apify 20% 平台分成 | **~75%+** |
| Creem Starter (5,000 credits) | `$19` 一次性 | `< $0.30`（复用现有 VPS，边际近零） | ~3.9% + $0.40 | **~92%+** |
| Creem Pro (25,000 credits/月) | `$49`/月 | `< $0.50` | ~3.9% + $0.40 | **~94%+** |
| Creem Scale (100,000 credits/月) | `$149`/月 | `< $1.00` | ~3.9% + $0.40 | **~95%+** |

> 盈亏平衡线极低：按复用已有服务器/轻型 VPS（$5–$10/月）计算，**每月 1 位 `$19` 客户或约 3,500 次 Apify 核心调用即可打平基础设施成本**。
