# AGENTS.md — brazil-trade-intel

面向跨境卖家的零 PII、零代理、零第三方运行时依赖的巴西进口落地成本与合规数据引擎（Node 24 原生 TypeScript + `node:sqlite` + Apify Store PPE Actor + Creem.io 计费）。

## 硬规矩

- **零第三方运行时依赖**：`package.json` 不得新增 `dependencies`；`apify` SDK 仅在 `Dockerfile` 云端构建时通过 `--no-save` 安装，本地用动态 `import('apify')` + simulator 兜底。
- **零 PII / 零密钥泄漏**：日志、监控告警（`ntfy`）、测试产物与开源文档中绝不出现明文 API Key、邮箱、CNPJ/CPF 或真实客户数据。
- **部署与外发需批准**：未经 Jimmy 明确批准，不执行 `apify push`、服务器部署、DNS 修改、真实付款切换或对外发送告警/推文。
- **X 发帖规则**：`scripts/generate-daily-signal.ts` 生成的正文严格不含任何 URL 或域名（防 13x 降权），域名水印仅留在 SVG 图片内，保持 `automated: true`。
- **代码与契约一致性**：修改 `.actor/pay_per_event.json` 或 `src/apify-main.ts` 的 PPE 事件单价时必须同步更新并通过 `npm run verify:apify`。

## 验收门禁

提交前必须运行并全绿通过：

```bash
npm run check
```

包含 6 项检查：`typecheck` → `test` → `verify:e2e` → `verify:apify` → `monitor:dry` → `signal:sample`。

## 关键文件

- `src/tax-engine.ts`：2026 Remessa Conforme 与一般贸易税费引擎（27 UF + 4 大平台佣金断层）
- `src/service.ts`：统一编排入口（FX / CEP / Comex Stat / ANVISA）
- `src/server.ts`：HTTP + MCP + Creem.io Webhook 服务（`/v1/healthz` 含 `dbOk`）
- `src/apify-main.ts`：Apify PPE Actor 与 Standby MCP 入口
- `scripts/monitor.ts`：5 分钟巡检与零 PII `ntfy` 告警脚本
- `scripts/generate-daily-signal.ts`：每日零 URL 推文 + 1200×675 SVG 信号卡生成器
- `deploy/`：加固版 systemd + Caddy + monitor timer 与一键部署脚本 `deploy/deploy.sh`
- `docs/KYC-AND-GOLIVE.md`：10 分钟个人 KYC、上线步骤与盈亏测算表

## 运维登记

线上 https://br.acity.me，首尔 `tencent`（`43.131.233.151`），`brazil-trade-intel.service`（独立 `/opt/node24/bin/node`）与 `brazil-trade-intel-monitor.timer`，端口 4370。登记在 `~/ops-hub/portfolio.yaml` 的 `brazil-trade-intel`。
