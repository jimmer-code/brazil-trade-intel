# 10 分钟个人 KYC 与上线 Checklist（Brazil Trade Intel）

> 本文档只做准备，**不会自动执行部署、注册或任何外发操作**。真正部署上线或录入真实密钥前，请由 Jimmy 明确确认。

---

## 第 1 步：Apify Store 个人注册与收款（约 4 分钟）

1. 用个人邮箱注册 Apify 账号并安装 CLI：`npm i -g apify-cli && apify login`。
2. 在本仓库根目录执行（需你确认后执行）：
   ```bash
   apify push
   ```
   仓库已内置 `.actor/actor.json`、`.actor/input_schema.json`、`.actor/pay_per_event.json` 与 `Dockerfile`（Apify Cloud 构建时自动安装 `apify` SDK，本仓库保持零第三方运行时依赖；Standby 模式优先读取 `ACTOR_WEB_SERVER_PORT`）。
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

## 第 2 步：部署代码、创建静态系统用户与 HTTPS 入口（需 Jimmy 明确批准后执行）

**必须先完成服务部署与 HTTPS 回调地址就绪，再去配置 Creem Webhook URL。**

1. 同步代码到 `/opt/brazil-trade-intel` 并创建专用静态系统用户与数据目录（权限 `0750`，确保主服务停止时监控单元仍可读取账本）：
   ```bash
   sudo useradd --system --home-dir /var/lib/brazil-trade-intel --shell /usr/sbin/nologin brazil-trade-intel
   sudo mkdir -p /opt/brazil-trade-intel /var/lib/brazil-trade-intel /etc/brazil-trade-intel
   sudo rsync -av --exclude node_modules --exclude .git ./ /opt/brazil-trade-intel/
   sudo chown -R root:brazil-trade-intel /opt/brazil-trade-intel
   sudo chown -R brazil-trade-intel:brazil-trade-intel /var/lib/brazil-trade-intel
   sudo chmod 0750 /var/lib/brazil-trade-intel
   ```
2. 写入环境密钥文件并锁定权限：
   ```bash
   sudo cp .env.example /etc/brazil-trade-intel/env
   sudo chown root:brazil-trade-intel /etc/brazil-trade-intel/env
   sudo chmod 640 /etc/brazil-trade-intel/env
   sudo nano /etc/brazil-trade-intel/env
   ```
   至少填入：`PUBLIC_BASE_URL`、`RESEND_API_KEY`（或 `DELIVERY_WEBHOOK_URL` — 生产环境未配置时 `/webhooks/creem` 对新铸 Key 事件会 fail-closed 返回 `503`）、`ADMIN_TOKEN`（保护 `GET /v1/admin/stats`）、`NTFY_TOPIC`。Creem 变量先填沙箱占位，下一步替换。
3. 配置域名 DNS 与发信域名验证（**切 `creem_live_` 前必须完成**）：
   - **(a) DNS 指向首尔服务器**：在域名 DNS 控制台添加 `A`（及如有则 `AAAA`）记录，将你的正式域名（如 `api.yourdomain.com`）指向首尔服务器公网 IP，等待解析生效。
   - **(b) 替换 Caddy 占位域名**：编辑 `deploy/brazil-trade-intel.caddy`，将模板中的 `api.braziltradeintel.com` 占位符替换为真实上线域名，再复制到 `/etc/caddy/conf.d/brazil-trade-intel.caddy`。
   - **(c) Resend 发信域名校验**：若使用 Resend 派发 API Key，在 Resend 控制台添加并验证发信域名对应的 **SPF 与 DKIM DNS 记录**（确保状态为 `Verified`），并在 `/etc/brazil-trade-intel/env` 中将 `RESEND_FROM` 设为已验证域名下的发件地址。务必在切换到 `creem_live_` 前完成验证，避免首单邮件进垃圾箱或投递失败。
4. 安装 systemd 与 Caddy HTTPS 反代：
   ```bash
   sudo cp deploy/brazil-trade-intel.service /etc/systemd/system/
   sudo cp deploy/brazil-trade-intel-monitor.service /etc/systemd/system/
   sudo cp deploy/brazil-trade-intel-monitor.timer /etc/systemd/system/
   sudo cp deploy/brazil-trade-intel.caddy /etc/caddy/conf.d/brazil-trade-intel.caddy
   sudo systemctl daemon-reload
   sudo systemctl enable --now brazil-trade-intel.service brazil-trade-intel-monitor.timer
   sudo systemctl reload caddy
   ```
   验证公网 HTTPS 入口：`curl -fsS https://<域名>/v1/healthz` 应返回 `{"status":"ok","version":"0.1.0","dbOk":true,"uptimeSec":...}`。

---

## 第 3 步：Creem.io 个人注册、沙箱验证与切 Live（约 4 分钟）

1. 注册 Creem.io 个人账号（大陆身份证实名 KYC + 绑定个人支付宝收款）。
2. 创建 3 个商品（价格与代码 `src/billing/plans.ts` 严格一致）：
   - `starter_credits`：**$19** 一次性（5,000 credits）→ 记录 `CREEM_PRODUCT_STARTER`
   - `pro_monthly`：**$49/月** 订阅（25,000 credits/mo）→ 记录 `CREEM_PRODUCT_PRO`
   - `scale_monthly`：**$149/月** 订阅（100,000 credits/mo）→ 记录 `CREEM_PRODUCT_SCALE`
3. 先配置 **Test 沙箱模式**：
   - `CREEM_ENV=test`、`CREEM_API_KEY=creem_test_...`、`CREEM_WEBHOOK_SECRET=whsec_...`
   - Webhook 回调地址填：`https://<域名>/webhooks/creem`
   - 重启服务：`sudo systemctl restart brazil-trade-intel.service`
4. 跑一笔真实沙箱支付（`starter_credits` 与 `pro_monthly` 各一笔），确认 HMAC 验签、幂等重放、订阅仅 `subscription.paid` 发放 25,000 credits、API Key 邮件/Webhook 派发、部分/全额退款与 `dispute.created` 吊销均正常。
5. 沙箱全绿后，再切换到 `CREEM_ENV=live`、`CREEM_API_KEY=creem_live_...` 与 live 商品 ID / Webhook Secret，并重启服务。

> **人工补发 Key 工具**：若客户丢失 API Key 或邮件投递长期失败，使用 `node scripts/reissue-key.ts --db /var/lib/brazil-trade-intel/billing.sqlite --order-id <ord_id>` 原子轮换哈希并一次性输出新 Key。

---

## 第 4 步：切换主体（香港公司 / 国内公司）的硬触发条件

初期用个人 KYC 零成本验证需求，出现以下**任一**硬信号再切换主体：

| 目标主体 | 支付/收款渠道 | 硬触发条件 |
| --- | --- | --- |
| **朋友香港公司** | Stripe HK / Polar | 连续 2 个月净营收 ≥ **$2,000/月**，或单月出现 ≥ 3 位欧美 B2B 客户要求信用卡月付直收/海外企业 Invoice |
| **国内公司主体** | 对公收款 + 增值税发票 | 出现明确国内跨境 ERP/大卖客户要求 **≥ ¥10,000/年** 年付合同并开具国内对公发票 |

---

## 第 5 步：零人工运行 5 项核心监控指标与盈亏公式估算

### 5 项核心监控指标（`scripts/monitor.ts` 每 5 分钟自动巡检）
1. `/v1/healthz` 可用性：HTTP 200 且 `status: "ok"`、`dbOk: true`（不含任何商业指标或 PII）。
2. `/v1/demo/landed-cost` 税率校验：PA Remessa Conforme `icmsRatePct === 19` 且 Shopee R$80 断层告警正常。
3. API 延迟阈值：核心接口 P95 / 单次探测 `< 3000ms`。
4. SQLite 账本文件状态：`billing.sqlite` 可读且非空（无损坏/丢库）。
5. 外部数据源健康度（可选 `--check-fx`）：BCB PTAX 汇率可拉取且非静态 fallback。

> 告警通过 `ntfy` 推送，内容仅包含检查名、状态码和耗时，**绝不含邮箱、API Key 或任何 PII**。业务汇总统计仅通过 `GET /v1/admin/stats`（需 `Authorization: Bearer <ADMIN_TOKEN>`）查看。

### 单次与月度盈亏测算（公式估算，待首次真实 Apify Cloud 运行校准）

| 渠道/套餐 | 标价 | 估算直接计算成本 | 平台/支付抽成参考 | 公式估算毛利率（待实测） |
| --- | ---: | ---: | ---: | ---: |
| Apify Standby / Warm（`landed-cost-calculation`） | `$0.004`/次 | `~$0.04–$0.06 / 1k events`（约 `$0.00004–$0.00006`/次） | Apify 20% 平台分成 | **~78%–79%**（公式估算） |
| Apify Cold 单条 Batch（512MB, `$0.20/CU`） | `$0.004`/次 | `~$0.18–$0.28 / 1k events`（约 `$0.00018–$0.00028`/次） | Apify 20% 平台分成 | **~73%–75%**（公式估算） |
| Apify Full（核心+CEP+Comex+ANVISA） | `$0.009`/次 | 视冷/热容器与并发情况，估算 `$0.0001–$0.0005`/次 | Apify 20% 平台分成 | **~74%–79%**（公式估算） |
| Creem Starter (5,000 credits) | `$19` 一次性 | `< $0.30`（复用现有 VPS，边际近零） | ~3.9% + $0.40 | **~92%+**（公式估算） |
| Creem Pro (25,000 credits/月) | `$49`/月 | `< $0.50` | ~3.9% + $0.40 | **~94%+**（公式估算） |
| Creem Scale (100,000 credits/月) | `$149`/月 | `< $1.00` | ~3.9% + $0.40 | **~95%+**（公式估算） |

> 注：以上 Apify 算力成本与毛利率均为按 `$0.20/CU`、512MB 内存假设的**公式估算值**，正式放量前需以首次真实 Apify Cloud 运行账单为准。
