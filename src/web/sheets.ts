import { readFileSync } from 'node:fs';
import { DEFAULT_USD_BRL_FALLBACK, evaluateLandedCost, parseLandedCostRequest } from '../tax-engine.ts';
import type { BrazilUfCode, MarketplaceChannel } from '../types.ts';
import {
  BASE_CSS,
  BRAND_MARK_SVG,
  FONT_LINKS_HTML,
  THEME_INIT_SCRIPT,
  THEME_TOGGLE_HTML,
  THEME_TOGGLE_SCRIPT,
  escapeHtml,
} from './theme.ts';

let cachedAppsScript: string | null = null;

function loadAppsScriptTemplate(): string {
  if (cachedAppsScript !== null) return cachedAppsScript;
  const scriptUrl = new URL('../../templates/google-sheets-addon.gs', import.meta.url);
  cachedAppsScript = readFileSync(scriptUrl, 'utf8');
  return cachedAppsScript;
}

interface SampleSkuSpec {
  sku: string;
  fobUsd: number;
  freightUsd: number;
  uf: BrazilUfCode;
  channel: MarketplaceChannel;
  retailPriceBrl: number;
}

const SAMPLE_SPECS: readonly SampleSkuSpec[] = [
  { sku: 'LED lamp · Shopee', fobUsd: 15, freightUsd: 5, uf: 'SP', channel: 'shopee_br', retailPriceBrl: 199 },
  { sku: 'Phone case · ML', fobUsd: 12, freightUsd: 5, uf: 'RJ', channel: 'mercadolivre', retailPriceBrl: 159 },
  { sku: 'Hair clip · TikTok', fobUsd: 9, freightUsd: 5, uf: 'MG', channel: 'tiktok_shop_br', retailPriceBrl: 119 },
  { sku: 'Sticker set · Shopee', fobUsd: 8, freightUsd: 5, uf: 'PA', channel: 'shopee_br', retailPriceBrl: 79.9 },
];

function computeSampleRow(spec: SampleSkuSpec): {
  sku: string;
  fob: string;
  uf: string;
  price: string;
  landed: string;
  cliff: string;
  warn: boolean;
} {
  const parsed = parseLandedCostRequest({
    fobUsd: spec.fobUsd,
    freightUsd: spec.freightUsd,
    destinationUf: spec.uf,
    channel: spec.channel,
    retailPriceBrl: spec.retailPriceBrl,
    usdBrlRate: DEFAULT_USD_BRL_FALLBACK,
  });
  if (!parsed.ok) {
    throw new Error(`Invalid sheets sample spec for ${spec.sku}: ${parsed.error.message}`);
  }
  const lc = evaluateLandedCost(parsed.value, DEFAULT_USD_BRL_FALLBACK);
  const mp = lc.marketplaces[0]!;
  const isRts = lc.recommendedRegime === 'remessa_conforme' && Boolean(lc.remessaConforme?.eligible);
  const icmsPct = isRts
    ? lc.remessaConforme!.icmsRatePct
    : lc.formalImport?.icmsRatePct ?? lc.stateReference.internalIcmsPct;
  const regimeShort = isRts ? 'RTS' : 'Formal';
  const parts = [
    `$${lc.activeLandedCostUsd.toFixed(2)}`,
    `(R$${lc.activeLandedCostBrl.toFixed(2)})`,
    regimeShort,
    `ICMS ${icmsPct}%`,
  ];
  if (typeof mp.netMarginPct === 'number') {
    parts.push(`Margin ${mp.netMarginPct.toFixed(1)}%`);
  }
  const cliff = mp.cliffWarnings[0];
  return {
    sku: spec.sku,
    fob: spec.fobUsd.toFixed(2),
    uf: spec.uf,
    price: spec.retailPriceBrl.toFixed(2),
    landed: parts.join(' | '),
    cliff: cliff ? cliff.message : 'OK - No cliff triggered',
    warn: cliff?.severity === 'warning',
  };
}

// Sample rows for the spreadsheet preview, computed dynamically by the real tax engine
// at DEFAULT_USD_BRL_FALLBACK with the formula's default $5 freight.
const SAMPLE_ROWS = SAMPLE_SPECS.map(computeSampleRow);

const EXAMPLE_FORMULA_OUTPUT = (() => {
  const parsed = parseLandedCostRequest({
    fobUsd: 25,
    freightUsd: 5,
    destinationUf: 'PA',
    channel: 'shopee_br',
    retailPriceBrl: 85,
    usdBrlRate: DEFAULT_USD_BRL_FALLBACK,
  });
  if (!parsed.ok) return '$37.04 | (R$210.37) | RTS | ICMS 19% | Margin ...';
  const lc = evaluateLandedCost(parsed.value, DEFAULT_USD_BRL_FALLBACK);
  return `$${lc.activeLandedCostUsd.toFixed(2)} | (R$${lc.activeLandedCostBrl.toFixed(2)}) | RTS | ICMS ${lc.remessaConforme?.icmsRatePct ?? 19}% | Margin ...`;
})();

const SHEETS_CSS = `
    .hero { padding: 40px 0 56px; border-bottom: 1px solid var(--line-strong); }
    .hero-grid { display: grid; grid-template-columns: minmax(0, 0.86fr) minmax(0, 1.14fr); gap: 38px; align-items: center; }
    .hero h1 {
      font-family: var(--display); font-weight: 800; letter-spacing: 0.02em; text-transform: uppercase;
      line-height: 0.98; font-size: clamp(34px, 4.5vw, 54px); margin: 14px 0 14px; color: var(--ink);
    }
    .lead { font-size: 16px; color: var(--muted); margin: 0 0 24px; max-width: 540px; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .status { font-family: var(--mono); font-size: 12px; color: var(--green); font-weight: 700; min-height: 20px; margin-top: 12px; }

    /* Concourse Spreadsheet Preview */
    .sheet { overflow: hidden; box-shadow: var(--shadow); border: 1px solid var(--line-strong); background: var(--flap); border-radius: var(--radius-md); }
    .sheet-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; border-bottom: 1px solid var(--line-strong); background: var(--chassis-2); font-family: var(--mono); font-size: 11.5px; }
    .sheet-bar .file { font-weight: 700; color: var(--ink-2); text-transform: uppercase; letter-spacing: 0.06em; }
    .formula-bar { display: flex; align-items: center; gap: 10px; padding: 9px 14px; border-bottom: 1px solid var(--line); font-family: var(--mono); font-size: 12px; background: var(--bg-deep); }
    .formula-bar .ref { color: var(--muted); min-width: 26px; font-weight: 700; }
    .formula-bar .fx { font-weight: 800; color: var(--amber-ink); }
    .formula-bar code { color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .formula-bar code b { color: var(--amber-ink); }
    .grid-scroll { overflow-x: auto; scrollbar-gutter: stable; }
    .grid { width: 100%; min-width: 560px; border-collapse: separate; border-spacing: 0; table-layout: fixed; font-size: 12px; font-variant-numeric: tabular-nums; }
    .grid th, .grid td { border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); padding: 8px 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; }
    .grid thead th { background: var(--chassis-3); color: var(--muted); font-family: var(--mono); font-weight: 700; font-size: 10.5px; text-align: center; }
    .grid tbody th { background: var(--chassis-3); color: var(--muted); font-family: var(--mono); font-weight: 700; text-align: center; }
    .grid .col-head td { font-family: var(--mono); font-weight: 700; color: var(--ink); background: var(--bg-deep); text-transform: uppercase; font-size: 10.5px; letter-spacing: 0.05em; }
    .grid td { color: var(--ink-2); }
    .grid td.n { text-align: right; font-family: var(--mono); }
    .grid td.out { color: var(--green); font-family: var(--mono); font-size: 11px; }
    .grid td.warn { color: var(--warn-ink); background: var(--amber-soft); font-family: var(--mono); font-size: 11px; font-weight: 700; }
    .grid td.ok { color: var(--muted); font-family: var(--mono); font-size: 11px; }
    .grid td.selected { box-shadow: inset 0 0 0 2px var(--amber-ink); background: var(--amber-soft); color: var(--ink); font-weight: 700; }

    /* Horizontal Setup Steps Board */
    .steps { border: 1px solid var(--line-strong); border-radius: var(--radius-md); background: var(--flap); overflow: hidden; }
    .step { display: grid; grid-template-columns: 64px 220px minmax(0, 1fr); gap: 18px; align-items: center; padding: 18px 20px; border-bottom: 1px solid var(--line); }
    .step:last-child { border-bottom: 0; }
    .step-num { justify-content: center; width: 44px; height: 40px; font-family: var(--display); font-size: 22px; font-weight: 800; background: var(--badge-bg); color: var(--badge-ink); }
    .step h3 { margin: 0; font-family: var(--display); font-size: 22px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; color: var(--ink); }
    .step p { margin: 0; color: var(--muted); font-size: 14px; }
    .step code, .panel code { font-size: 12px; background: var(--chassis-3); color: var(--amber-ink); padding: 2px 6px; border-radius: 2px; overflow-wrap: anywhere; }

    .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 18px; align-items: start; }
    .panel { padding: 24px; }
    .panel h3 { margin: 0 0 8px; font-family: var(--display); font-size: 24px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; color: var(--ink); }
    .panel > p { color: var(--muted); font-size: 14px; margin: 0 0 14px; }
    .table-scroll { overflow-x: auto; scrollbar-gutter: stable; }
    .formula-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12.5px; }
    .formula-table th, .formula-table td { padding: 12px 10px 12px 0; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
    .formula-table th { color: var(--muted); font-family: var(--mono); font-weight: 700; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.07em; }
    .formula-table td code { background: none; padding: 0; font-size: 12px; color: var(--ink-2); }
    .formula-table td:first-child code { color: var(--amber-ink); font-weight: 700; }
    .panel pre.code { font-size: 12px; }
    .panel pre.code code { background: none; padding: 0; font-size: inherit; color: var(--code-ink); }

    .script-section { background: var(--bg-deep); border-top: 1px solid var(--line-strong); }
    .script-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
    .script-head h2 { margin: 0; font-family: var(--display); font-weight: 800; letter-spacing: 0.03em; text-transform: uppercase; font-size: clamp(24px, 3vw, 34px); color: var(--ink); }
    .script-head .file { font-family: var(--mono); font-size: 12px; color: var(--muted); margin-top: 4px; }
    .script-section pre.code { max-height: 480px; background: var(--code-bg); border-color: var(--code-line); }

    @media (max-width: 980px) {
      .hero-grid, .split { grid-template-columns: minmax(0, 1fr); }
      .step { grid-template-columns: 52px minmax(0, 1fr); gap: 8px 14px; }
      .step p { grid-column: 2; }
    }
    @media (max-width: 640px) {
      .hero { padding: 28px 0 40px; }
      .hero-actions .btn { flex: 1 1 100%; }
      .nav-links > a { display: none; }
      .panel { padding: 18px; }
    }
    @media (max-width: 340px) { .brand-text { display: none; } }
`;

export type SheetsLocale = 'en' | 'pt' | 'cn';

interface SheetsCopy {
  htmlLang: string;
  title: string;
  metaDesc: string;
  homeHref: string;
  pricingHref: string;
  brandSub: string;
  navCalc: string;
  navPricing: string;
  navApi: string;
  lamp: string;
  h1: string;
  lead: string;
  copyBtn: string;
  copyBtn2: string;
  unlockBtn: string;
  sheetBarTitle: string;
  sheetLamp: string;
  stepsTitle: string;
  steps: Array<{ title: string; bodyHtml: string }>;
  formulasTitle: string;
  formulasLeadHtml: string;
  thFormula: string;
  thExample: string;
  thReturns: string;
  cliffReturnsHtml: string;
  feishuTitle: string;
  feishuLeadHtml: string;
  feishuFootHtml: string;
  scriptTitle: string;
  footerCompliance: string;
  copiedMsg: string;
  copiedBtn: string;
  copyFailMsg: string;
}

const SHEETS_COPY: Record<SheetsLocale, SheetsCopy> = {
  en: {
    htmlLang: 'en',
    title: 'Free Google Sheets & Feishu Formula — Brazil Trade Intel',
    metaDesc: 'Drop =BR_LANDED_COST() and =BR_CLIFF_ALERT() directly into Google Sheets or Feishu/Lark. 10 free calculations per month, zero login, Lei 15.502/2026 & 27 UFs.',
    homeHref: '/',
    pricingHref: '/#pricing',
    brandSub: '2026 Brazil Tax Engine',
    navCalc: 'Calculator',
    navPricing: 'Pricing',
    navApi: 'API & MCP',
    lamp: 'FREE · 10 SKUS / MONTH · NO CARD',
    h1: 'Brazil 2026 taxes, right inside your pricing sheet.',
    lead: 'Paste one script into Google Sheets (or connect Feishu/Lark) to pull 2026 Brazil landed costs, 27-UF ICMS, and marketplace fee-cliff alerts into every row.',
    copyBtn: 'Copy Apps Script',
    copyBtn2: 'Copy Script',
    unlockBtn: 'Unlock 1,000 SKUs ($19)',
    sheetBarTitle: 'BRAZIL PRICING — LIVE SHEET',
    sheetLamp: 'ENGINE SYNCED',
    stepsTitle: 'Three steps, no add-on install.',
    steps: [
      { title: 'Open Apps Script', bodyHtml: 'In Google Sheets, click <strong>Extensions &rarr; Apps Script</strong>, replace the default code with the script below, and save.' },
      { title: 'Set email or API key', bodyHtml: 'Reload the sheet and open <strong>Brazil Trade Intel &rarr; Set Email (10 free/mo)</strong>. Only a SHA-256 hash is stored.' },
      { title: 'Use the formulas', bodyHtml: 'Type <code>=BR_LANDED_COST(A2, "PA", "shopee_br", D2)</code> or <code>=BR_CLIFF_ALERT(A2, "SP", "mercadolivre", D2)</code> in any cell.' },
    ],
    formulasTitle: 'Available Formulas',
    formulasLeadHtml: 'Channels: <code>shopee_br</code> · <code>mercadolivre</code> · <code>tiktok_shop_br</code> · <code>amazon_br</code>. Freight defaults to $5.',
    thFormula: 'Formula',
    thExample: 'Example',
    thReturns: 'Returns',
    cliffReturnsHtml: 'Cliff warning or <code>OK - No cliff triggered</code>',
    feishuTitle: 'Feishu / Lark Bitable',
    feishuLeadHtml: 'Add an <strong>HTTP Request</strong> step sending <code>POST https://br.acity.me/v1/sheets/calc</code> with JSON body:',
    feishuFootHtml: 'Write <code>$.summary</code> and <code>$.cliffAlert</code> back to your table columns. Paid users can swap <code>email</code> for <code>apiKey</code>.',
    scriptTitle: 'Paste this into Extensions &rarr; Apps Script',
    footerCompliance: 'Zero plaintext email stored (SHA-256 hash only).',
    copiedMsg: 'Copied! Paste into Extensions -> Apps Script.',
    copiedBtn: 'Copied ✓',
    copyFailMsg: 'Copy failed — please select the script block manually.',
  },
  pt: {
    htmlLang: 'pt-BR',
    title: 'Fórmula Grátis Google Sheets & Feishu — Brazil Trade Intel',
    metaDesc: 'Use =BR_LANDED_COST() e =BR_CLIFF_ALERT() direto no Google Sheets ou Feishu. 10 SKUs grátis por mês, Lei 15.502/2026 e 27 UFs.',
    homeHref: '/pt',
    pricingHref: '/pt#pricing',
    brandSub: 'Custo Landed 2026',
    navCalc: 'Calculadora',
    navPricing: 'Planos',
    navApi: 'API & MCP',
    lamp: 'GRÁTIS · 10 SKUS / MÊS · SEM CARTÃO',
    h1: 'Impostos do Brasil 2026 direto na sua planilha.',
    lead: 'Cole um único script no Google Sheets (ou conecte ao Feishu) para calcular custo landed, ICMS das 27 UFs e degraus de taxa em cada linha.',
    copyBtn: 'Copiar Apps Script',
    copyBtn2: 'Copiar Script',
    unlockBtn: 'Liberar 1.000 SKUs (US$19)',
    sheetBarTitle: 'PLANILHA BRASIL — EXEMPLO AO VIVO',
    sheetLamp: 'SINCRONIZADO',
    stepsTitle: 'Três passos, sem instalar extensão.',
    steps: [
      { title: 'Abra o Apps Script', bodyHtml: 'No Google Sheets, vá em <strong>Extensões &rarr; Apps Script</strong>, apague o código inicial, cole o script abaixo e salve.' },
      { title: 'Informe e-mail ou chave', bodyHtml: 'Recarregue a planilha e abra <strong>Brazil Trade Intel &rarr; Set Email (10 free/mo)</strong>. Guardamos apenas o hash SHA-256.' },
      { title: 'Use as fórmulas', bodyHtml: 'Digite <code>=BR_LANDED_COST(A2, "PA", "shopee_br", D2)</code> ou <code>=BR_CLIFF_ALERT(A2, "SP", "mercadolivre", D2)</code> em qualquer célula.' },
    ],
    formulasTitle: 'Fórmulas disponíveis',
    formulasLeadHtml: 'Canais: <code>shopee_br</code> · <code>mercadolivre</code> · <code>tiktok_shop_br</code> · <code>amazon_br</code>. Frete padrão: US$5.',
    thFormula: 'Fórmula',
    thExample: 'Exemplo',
    thReturns: 'Retorno',
    cliffReturnsHtml: 'Alerta de degrau ou <code>OK - No cliff triggered</code>',
    feishuTitle: 'Feishu / Lark Bitable',
    feishuLeadHtml: 'Adicione uma etapa <strong>HTTP Request</strong> enviando <code>POST https://br.acity.me/v1/sheets/calc</code> com corpo JSON:',
    feishuFootHtml: 'Grave <code>$.summary</code> e <code>$.cliffAlert</code> nas colunas da tabela. Planos pagos podem trocar <code>email</code> por <code>apiKey</code>.',
    scriptTitle: 'Cole em Extensões &rarr; Apps Script',
    footerCompliance: 'Nenhum e-mail em texto puro é armazenado (apenas hash SHA-256).',
    copiedMsg: 'Copiado! Cole em Extensões -> Apps Script.',
    copiedBtn: 'Copiado ✓',
    copyFailMsg: 'Falha ao copiar — selecione o código manualmente.',
  },
  cn: {
    htmlLang: 'zh-CN',
    title: '免费 Google Sheets & 飞书算价模板 — Brazil Trade Intel',
    metaDesc: '在 Google Sheets 或飞书多维表格中直接调用 =BR_LANDED_COST() 与 =BR_CLIFF_ALERT()，每月免费 10 次，支持 2026 巴西新税法与 27 州 ICMS。',
    homeHref: '/cn',
    pricingHref: '/cn#rmb-pricing',
    brandSub: '巴西跨境算价引擎',
    navCalc: '税费测算',
    navPricing: '套餐价格',
    navApi: 'API & MCP',
    lamp: '免费 · 每月 10 个 SKU · 无需绑卡',
    h1: '把 2026 巴西税费公式直接搬进你的报价表。',
    lead: '复制一段脚本粘贴到 Google Sheets（或飞书多维表格），每一行自动算出巴西到手成本、27 州 ICMS 和 Shopee / 美客多佣金跳档提醒。',
    copyBtn: '一键复制 Apps Script',
    copyBtn2: '复制全部代码',
    unlockBtn: '升级 1,000 次额度（¥139）',
    sheetBarTitle: '巴西选品报价表 — 实时效果预览',
    sheetLamp: '引擎直连',
    stepsTitle: '三步接入，不用装任何插件。',
    steps: [
      { title: '打开 Apps Script', bodyHtml: '在 Google Sheets 顶部点击 <strong>扩展程序 &rarr; Apps Script</strong>，清空默认代码，粘贴下方脚本并保存。' },
      { title: '填写邮箱或 API Key', bodyHtml: '刷新表格，点击菜单 <strong>Brazil Trade Intel &rarr; Set Email (10 free/mo)</strong>。服务端仅保存邮箱 SHA-256 哈希，不存明文。' },
      { title: '单元格直接用公式', bodyHtml: '在任意单元格输入 <code>=BR_LANDED_COST(A2, "PA", "shopee_br", D2)</code> 或 <code>=BR_CLIFF_ALERT(A2, "SP", "mercadolivre", D2)</code>。' },
    ],
    formulasTitle: '可用表格公式',
    formulasLeadHtml: '支持平台：<code>shopee_br</code> · <code>mercadolivre</code> · <code>tiktok_shop_br</code> · <code>amazon_br</code>；头程运费默认 $5。',
    thFormula: '公式写法',
    thExample: '示例',
    thReturns: '返回结果',
    cliffReturnsHtml: '佣金跳档提醒，或返回 <code>OK - No cliff triggered</code>',
    feishuTitle: '飞书多维表格（Feishu / Lark）',
    feishuLeadHtml: '在飞书自动化中添加 <strong>发送 HTTP 请求</strong>，请求 <code>POST https://br.acity.me/v1/sheets/calc</code>，请求体填 JSON：',
    feishuFootHtml: '将返回的 <code>$.summary</code> 和 <code>$.cliffAlert</code> 写回表格列即可。付费用户把 <code>email</code> 换成 <code>apiKey</code> 即可解除免费额度限制。',
    scriptTitle: '复制下面整段代码到 扩展程序 &rarr; Apps Script',
    footerCompliance: '零明文邮箱存储（仅存 SHA-256 哈希）。',
    copiedMsg: '已复制！请直接粘贴到 Google Sheets 的 Apps Script 编辑器。',
    copiedBtn: '已复制 ✓',
    copyFailMsg: '复制失败，请手动全选下方代码块复制。',
  },
};

export function renderSheetsHtml(locale: SheetsLocale = 'en'): string {
  const copy = SHEETS_COPY[locale];
  const scriptSource = loadAppsScriptTemplate();

  const sampleRows = SAMPLE_ROWS.map((row, i) => `
                <tr>
                  <th scope="row">${i + 2}</th>
                  <td>${escapeHtml(row.sku)}</td>
                  <td class="n">${row.fob}</td>
                  <td>${row.uf}</td>
                  <td class="n">${row.price}</td>
                  <td class="out${i === 1 ? ' selected' : ''}" title="${escapeHtml(row.landed)}">${escapeHtml(row.landed)}</td>
                  <td class="${row.warn ? 'warn' : 'ok'}" title="${escapeHtml(row.cliff)}">${escapeHtml(row.cliff)}</td>
                </tr>`).join('');

  return `<!doctype html>
<html lang="${copy.htmlLang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#f4f2ec" />
  <title>${escapeHtml(copy.title)}</title>
  <meta name="description" content="${escapeHtml(copy.metaDesc)}" />
  <meta property="og:title" content="${escapeHtml(copy.title)}" />
  <meta property="og:description" content="${escapeHtml(copy.metaDesc)}" />
  <meta name="twitter:card" content="summary" />
  <link rel="alternate" hreflang="en" href="/sheets" />
  <link rel="alternate" hreflang="pt-BR" href="/pt/sheets" />
  <link rel="alternate" hreflang="zh-CN" href="/cn/sheets" />
  ${FONT_LINKS_HTML}
  <link rel="icon" href="data:image/svg+xml,${encodeURIComponent(BRAND_MARK_SVG.replace('class="brand-mark" ', 'xmlns="http://www.w3.org/2000/svg" '))}" />
  ${THEME_INIT_SCRIPT}
  <style>${BASE_CSS}${SHEETS_CSS}</style>
</head>
<body>
  <header class="site-header">
    <div class="container nav">
      <a href="${copy.homeHref}" class="brand">${BRAND_MARK_SVG}<span class="brand-copy"><span class="brand-text">Brazil Trade Intel</span><small>${escapeHtml(copy.brandSub)}</small></span></a>
      <nav class="nav-links" aria-label="Primary">
        <a href="${copy.homeHref}#calculator">${escapeHtml(copy.navCalc)}</a>
        <a href="${copy.pricingHref}">${escapeHtml(copy.navPricing)}</a>
        <a href="${copy.homeHref}#quickstart">${escapeHtml(copy.navApi)}</a>
        <span class="lang-switch" aria-label="Language">
          <a href="/sheets" class="${locale === 'en' ? 'active-lang' : ''}" hreflang="en">EN</a>
          <a href="/pt/sheets" class="${locale === 'pt' ? 'active-lang' : ''}" hreflang="pt-BR">PT</a>
          <a href="/cn/sheets" class="${locale === 'cn' ? 'active-lang' : ''}" hreflang="zh-CN">中文</a>
        </span>
        ${THEME_TOGGLE_HTML}
      </nav>
    </div>
  </header>

  <main>
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <span class="lamp">${escapeHtml(copy.lamp)}</span>
          <h1>${escapeHtml(copy.h1)}</h1>
          <p class="lead">${escapeHtml(copy.lead)}</p>
          <div class="hero-actions">
            <button type="button" id="copy-script-btn" class="btn btn-primary">${escapeHtml(copy.copyBtn)}</button>
            <a href="${copy.pricingHref}" class="btn btn-ghost">${escapeHtml(copy.unlockBtn)}</a>
          </div>
          <div id="copy-status" class="status" aria-live="polite"></div>
        </div>

        <div class="sheet" role="img" aria-label="Spreadsheet preview: BR_LANDED_COST and BR_CLIFF_ALERT results for four sample SKUs">
          <div class="sheet-bar"><span class="file">${escapeHtml(copy.sheetBarTitle)}</span><span class="lamp">${escapeHtml(copy.sheetLamp)}</span></div>
          <div class="formula-bar"><span class="ref">F3</span><span class="fx">fx</span><code>=<b>BR_LANDED_COST</b>(C3, D3, "mercadolivre", E3)</code></div>
          <div class="grid-scroll" tabindex="0" role="region" aria-label="Sample Google Sheets landed-cost rows">
            <table class="grid" aria-hidden="true">
              <colgroup><col style="width:30px" /><col style="width:21%" /><col style="width:10%" /><col style="width:7%" /><col style="width:11%" /><col style="width:31%" /><col /></colgroup>
              <thead><tr><th></th><th>B</th><th>C</th><th>D</th><th>E</th><th>F</th><th>G</th></tr></thead>
              <tbody>
                <tr class="col-head"><th scope="row">1</th><td>SKU</td><td>FOB $</td><td>UF</td><td>Price</td><td>BR_LANDED_COST</td><td>BR_CLIFF_ALERT</td></tr>${sampleRows}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-head">
          <h2>${escapeHtml(copy.stepsTitle)}</h2>
        </div>
        <div class="steps" aria-label="3-step setup guide">
          ${copy.steps.map((s, idx) => `<div class="step">
            <div class="step-num flap-cell">0${idx + 1}</div>
            <h3>${escapeHtml(s.title)}</h3>
            <p>${s.bodyHtml}</p>
          </div>`).join('\n          ')}
        </div>
      </div>
    </section>

    <section class="section" style="padding-top: 0;">
      <div class="container split">
        <div class="card panel">
          <h3>${escapeHtml(copy.formulasTitle)}</h3>
          <p>${copy.formulasLeadHtml}</p>
          <div class="table-scroll" tabindex="0" role="region" aria-label="Available spreadsheet formulas">
            <table class="formula-table">
              <thead>
                <tr><th>${escapeHtml(copy.thFormula)}</th><th>${escapeHtml(copy.thExample)}</th><th>${escapeHtml(copy.thReturns)}</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>=BR_LANDED_COST(fobUsd, uf, channel, retailPriceBrl, [freightUsd])</code></td>
                  <td><code>=BR_LANDED_COST(25, "PA", "shopee_br", 85)</code></td>
                  <td><code>${escapeHtml(EXAMPLE_FORMULA_OUTPUT)}</code></td>
                </tr>
                <tr>
                  <td><code>=BR_CLIFF_ALERT(fobUsd, uf, channel, retailPriceBrl, [freightUsd])</code></td>
                  <td><code>=BR_CLIFF_ALERT(25, "SP", "mercadolivre", 79)</code></td>
                  <td>${copy.cliffReturnsHtml}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="card panel">
          <h3>${escapeHtml(copy.feishuTitle)}</h3>
          <p>${copy.feishuLeadHtml}</p>
          <pre class="code"><code>{
  "email": "you@company.com",
  "fobUsd": 25,
  "freightUsd": 5,
  "uf": "PA",
  "channel": "shopee_br",
  "retailPriceBrl": 85
}</code></pre>
          <p style="margin: 14px 0 0;">${copy.feishuFootHtml}</p>
        </div>
      </div>
    </section>

    <section class="section script-section">
      <div class="container">
        <div class="script-head">
          <div>
            <h2>${copy.scriptTitle}</h2>
            <div class="file">templates/google-sheets-addon.gs</div>
          </div>
          <button type="button" id="copy-script-btn-2" class="btn btn-accent">${escapeHtml(copy.copyBtn2)}</button>
        </div>
        <pre class="code"><code id="apps-script-source">${escapeHtml(scriptSource)}</code></pre>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand">
          <a href="${copy.homeHref}" class="brand">${BRAND_MARK_SVG}<span>Brazil Trade Intel</span></a>
          <p>Endpoint: <code>POST https://br.acity.me/v1/sheets/calc</code></p>
        </div>
        <nav class="footer-links" aria-label="Footer">
          <a href="/">/</a>
          <a href="/pt">/pt</a>
          <a href="/cn">/cn</a>
          <a href="/llms.txt">/llms.txt</a>
          <a href="/openapi.json">/openapi.json</a>
          <a href="/v1/healthz">/v1/healthz</a>
        </nav>
      </div>
      <p class="compliance">${escapeHtml(copy.footerCompliance)}</p>
    </div>
  </footer>

  <script>
    (function () {
      var codeEl = document.getElementById('apps-script-source');
      var statusEl = document.getElementById('copy-status');
      var copiedMsg = ${JSON.stringify(copy.copiedMsg)};
      var copiedBtn = ${JSON.stringify(copy.copiedBtn)};
      var copyFailMsg = ${JSON.stringify(copy.copyFailMsg)};
      function copyScript(ev) {
        var text = codeEl ? codeEl.textContent : '';
        var btn = ev && ev.currentTarget;
        function done(msg) {
          statusEl.textContent = msg;
          if (btn && msg === copiedMsg) {
            if (!btn.hasAttribute('data-label')) btn.setAttribute('data-label', btn.textContent);
            var label = btn.getAttribute('data-label');
            btn.textContent = copiedBtn;
            setTimeout(function () { btn.textContent = label; }, 1800);
          }
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            done(copiedMsg);
          }).catch(function () {
            done(copyFailMsg);
          });
        } else {
          var ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try {
            document.execCommand('copy');
            done(copiedMsg);
          } catch (e) {
            done(copyFailMsg);
          }
          document.body.removeChild(ta);
        }
      }
      document.getElementById('copy-script-btn').addEventListener('click', copyScript);
      document.getElementById('copy-script-btn-2').addEventListener('click', copyScript);
    })();
  </script>
  ${THEME_TOGGLE_SCRIPT}
</body>
</html>`;
}
