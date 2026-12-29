import { sanitizeAffiliateRef } from '../billing/creem.ts';
import { PLAN_LIST } from '../billing/plans.ts';
import { DEFAULT_USD_BRL_FALLBACK, evaluateLandedCost, parseLandedCostRequest } from '../tax-engine.ts';
import { BRAZIL_UF_CODES, type BrazilUfCode, type MarketplaceChannel } from '../types.ts';
import {
  BASE_CSS,
  BRAND_MARK_SVG,
  FONT_LINKS_HTML,
  THEME_INIT_SCRIPT,
  THEME_TOGGLE_HTML,
  THEME_TOGGLE_SCRIPT,
  escapeHtml,
} from './theme.ts';

export type LandingLocale = 'en' | 'pt' | 'cn';

export interface ShareContext {
  fob?: number;
  freight?: number;
  uf?: BrazilUfCode;
  ch?: MarketplaceChannel;
  price?: number;
  ref?: string;
  brand?: string;
}

const VALID_UF_SET: ReadonlySet<string> = new Set(BRAZIL_UF_CODES);
const VALID_CHANNELS: ReadonlySet<string> = new Set([
  'shopee_br',
  'tiktok_shop_br',
  'mercadolivre',
  'amazon_br',
]);

function sanitizeBrand(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
  return cleaned.length > 0 ? cleaned : undefined;
}

function parsePositiveNumber(raw: string | null, max = 1_000_000): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > max) return undefined;
  return Math.round(n * 100) / 100;
}

function parseNonNegativeNumber(raw: string | null, max = 500_000): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > max) return undefined;
  return Math.round(n * 100) / 100;
}

export function parseShareContext(params: URLSearchParams): ShareContext {
  const fob = parsePositiveNumber(params.get('fob'));
  const freight = parseNonNegativeNumber(params.get('freight'));
  const price = parsePositiveNumber(params.get('price'));
  const ufRaw = params.get('uf')?.trim().toUpperCase();
  const uf = ufRaw && VALID_UF_SET.has(ufRaw) ? (ufRaw as BrazilUfCode) : undefined;
  const chRaw = params.get('ch')?.trim().toLowerCase();
  const ch = chRaw && VALID_CHANNELS.has(chRaw) ? (chRaw as MarketplaceChannel) : undefined;
  const ref = sanitizeAffiliateRef(params.get('ref'));
  const brand = sanitizeBrand(params.get('brand'));

  return { fob, freight, uf, ch, price, ref, brand };
}

interface ScriptCopy {
  rtsName: string;
  formalName: string;
  domesticName: string;
  domesticNote: string;
  saves: string;
  rtsIcmsNote: string;
  formalIcmsNote: string;
  net: string;
  fixedFee: string;
  shippingFee: string;
  ineligible: string;
  rtsCap: string;
  calculating: string;
  networkError: string;
  requestFailed: string;
  rateLimited: string;
  noCliff: string;
  best: string;
  goodsLegend: string;
  taxLegend: string;
  yourPrice: string;
  checkoutCreating: string;
  checkoutRedirect: string;
  checkoutUnavailable: string;
  checkoutNetwork: string;
}

interface LocaleCopy {
  htmlLang: string;
  title: string;
  metaDesc: string;
  badge: string;
  heroTitle: string;
  heroLead: string;
  ctaTry: string;
  ctaPricing: string;
  ctaSheets: string;
  navCalc: string;
  navPricing: string;
  navSheets: string;
  navApi: string;
  trust: Array<{ kpi: string; title: string; desc: string }>;
  calcTitle: string;
  calcLead: string;
  lblFob: string;
  lblFreight: string;
  lblUnitCostBrl: string;
  lblLocalFreightBrl: string;
  lblDomesticTaxPct: string;
  lblUf: string;
  lblRegime: string;
  lblChannel: string;
  lblPrice: string;
  optCompare: string;
  optRts: string;
  optFormal: string;
  optDomestic: string;
  btnCalc: string;
  btnShare: string;
  shareCopied: string;
  staleHint: string;
  rateNote: string;
  fxNote: string;
  resRegimeLabel: string;
  resSavingsPlaceholder: string;
  resLandedLabel: string;
  resCompareLabel: string;
  resMarginLabel: string;
  resProfitPlaceholder: string;
  resBreakEvenLabel: string;
  resFeesPlaceholder: string;
  resBreakdown: string;
  thRegime: string;
  thTotalTaxes: string;
  thLanded: string;
  cliffEyebrow: string;
  cliffTitle: string;
  cliffLead: string;
  cliffNotes: Record<MarketplaceChannel, string>;
  surfacesEyebrow: string;
  surfacesTitle: string;
  surfaces: Array<{ tag: string; title: string; desc: string; cta: string; href: string; external?: boolean }>;
  pricingEyebrow: string;
  pricingTitle: string;
  pricingLead: string;
  buyPrefix: string;
  mostPopular: string;
  oneTime: string;
  perMonth: string;
  emailLabel: string;
  partnerProgram: string;
  quickEyebrow: string;
  quickTitle: string;
  quickLead: string;
  closingTitle: string;
  closingLead: string;
  footerTagline: string;
  compliance: string;
  partnerPrefix: string;
  rmbSectionTitle?: string;
  rmbSectionLead?: string;
  script: ScriptCopy;
}

const APIFY_URL = 'https://apify.com/jimmer_intel/brazil-trade-intel';
const PARTNERS_URL = 'https://affiliates.creem.io/join/brazil-trade-partners';
const GITHUB_URL = 'https://github.com/jimmer-code/brazil-trade-intel';

const LOCALE_COPY: Record<LandingLocale, LocaleCopy> = {
  en: {
    htmlLang: 'en',
    title: 'Brazil Trade Intel — Landed-Cost, Tax & Marketplace API',
    metaDesc: 'Zero-PII API & MCP server for 2026 Brazil Remessa Conforme, formal import cascading tax, 27-UF ICMS/DIFAL, BCB FX, and marketplace fee cliffs.',
    badge: 'Lei 15.502/2026 · Remessa Conforme · 27 UFs',
    heroTitle: 'Know your Brazil landed cost before the marketplace does.',
    heroLead: 'Enter FOB, freight, and retail price to see 2026 Brazil import taxes, marketplace net profit, and fee-cliff alerts in one second.',
    ctaTry: 'Calculate now',
    ctaPricing: 'Get API Key',
    ctaSheets: 'Free Google Sheets',
    navCalc: 'Calculator',
    navPricing: 'Pricing',
    navSheets: 'Sheets',
    navApi: 'API & MCP',
    trust: [
      { kpi: '27', title: 'Brazilian UFs', desc: 'All state ICMS, 2026 RTS rates (PA 19%) & DIFAL.' },
      { kpi: '4', title: 'Marketplaces', desc: 'Shopee, Mercado Livre, TikTok Shop & Amazon BR.' },
      { kpi: '10', title: 'Free SKUs / mo', desc: 'Google Sheets & Feishu formula, no card needed.' },
      { kpi: '0', title: 'PII stored', desc: 'Keys and emails stored only as SHA-256 hashes.' },
    ],
    calcTitle: 'Landed-cost calculator',
    calcLead: '2026 tax rules · 27 UFs live',
    lblFob: 'FOB value (USD)',
    lblFreight: 'Freight (USD)',
    lblUnitCostBrl: 'Unit cost (BRL)',
    lblLocalFreightBrl: 'Local freight (BRL)',
    lblDomesticTaxPct: 'Sales tax (%)',
    lblUf: 'State (UF)',
    lblRegime: 'Tax regime',
    lblChannel: 'Marketplace',
    lblPrice: 'Retail price (BRL)',
    optCompare: 'Auto-compare RTS vs. Formal',
    optRts: 'Remessa Conforme (RTS)',
    optFormal: 'Formal Import',
    optDomestic: 'Brazil Domestic (BRL)',
    btnCalc: 'Calculate landed cost',
    btnShare: 'Copy Shareable Diagnosis Link',
    shareCopied: 'Link copied!',
    staleHint: 'Inputs changed — click Calculate to refresh.',
    rateNote: 'Free demo · 15 req/min',
    fxNote: 'Demo uses ref. FX R$ 5.68/USD. Paid keys use live BCB PTAX, CEP routing, Comex Stat & ANVISA.',
    resRegimeLabel: 'Best regime',
    resSavingsPlaceholder: 'Auto-compares RTS vs. formal',
    resLandedLabel: 'Landed cost',
    resCompareLabel: 'Landed cost by regime',
    resMarginLabel: 'Net margin',
    resProfitPlaceholder: 'After tax & fees',
    resBreakEvenLabel: 'Break-even price',
    resFeesPlaceholder: 'Commission + fixed fee',
    resBreakdown: 'Tax breakdown',
    thRegime: 'Regime',
    thTotalTaxes: 'Taxes',
    thLanded: 'Landed USD',
    cliffEyebrow: 'Fee cliffs',
    cliffTitle: 'Every marketplace has a price cliff. Spot it before listing.',
    cliffLead: 'Fixed fees and free-shipping rules jump at exact BRL thresholds. We flag when R$79.90 earns more than R$80.',
    cliffNotes: {
      shopee_br: 'Fixed fee jumps: R$4.50 → R$16 → R$20 → R$26',
      mercadolivre: 'Mandatory free shipping from R$79',
      amazon_br: 'Fulfillment fee jump at R$79',
      tiktok_shop_br: 'Tier shift at R$50 (6% Shipping Program cap)',
    },
    surfacesEyebrow: 'Ways to use',
    surfacesTitle: 'Spreadsheet, ERP, or AI agent — use it where you price.',
    surfaces: [
      { tag: 'Free', title: 'Google Sheets & Feishu', desc: 'Paste one script and type =BR_LANDED_COST() in any cell. 10 free SKUs/month.', cta: 'Get free formula', href: '/sheets' },
      { tag: 'REST · MCP', title: 'API & MCP Server', desc: 'Call POST /v1/landed-cost from your ERP or connect any MCP AI client.', cta: 'View 2-line setup', href: '#quickstart' },
      { tag: 'Pay-per-use', title: 'Apify & MCP Registry', desc: 'Pay $0.004 per call on Apify, or install directly from the Official MCP Registry.', cta: 'Open on Apify', href: APIFY_URL, external: true },
    ],
    pricingEyebrow: 'Pricing',
    pricingTitle: 'Simple USD credit pricing',
    pricingLead: 'Pay once or monthly via Creem.io. API key delivered automatically to your inbox.',
    buyPrefix: 'Buy',
    mostPopular: 'Most popular',
    oneTime: 'one-time',
    perMonth: '/mo',
    emailLabel: 'Work email for',
    partnerProgram: 'Agencies & forwarders: earn 25% lifetime commission',
    quickEyebrow: 'API & MCP',
    quickTitle: 'Integrate in two lines',
    quickLead: 'Pass x-api-key or Bearer token. Remaining credits return in response headers.',
    closingTitle: 'Price your next Brazil SKU in under a minute.',
    closingLead: 'Start free in Google Sheets or grab an API key for your store.',
    footerTagline: '2026 Brazil landed-cost, tax, and marketplace fee engine.',
    compliance: 'Official public Brazil trade & tax reference API; no PII, no personal data resale.',
    partnerPrefix: 'Powered for',
    script: {
      rtsName: 'Remessa Conforme',
      formalName: 'Formal Import',
      domesticName: 'Brazil Domestic (BRL)',
      domesticNote: 'Simples {pct}% · UF {uf}',
      saves: 'Saves {x} vs. the alternative',
      rtsIcmsNote: 'UF {uf} · {pct}% RTS ICMS',
      formalIcmsNote: 'UF {uf} · {pct}% Formal ICMS',
      net: 'Net',
      fixedFee: 'fixed',
      shippingFee: 'shipping/handling',
      ineligible: 'Ineligible',
      rtsCap: 'Over the $3,000 RTS cap',
      calculating: 'Calculating…',
      networkError: 'Network error while running demo calculation.',
      requestFailed: 'Request failed (HTTP {status})',
      rateLimited: 'Demo limit reached (15/min). Wait a moment, or use an API key.',
      noCliff: 'No fee cliff triggered at this price.',
      best: 'Best',
      goodsLegend: 'Goods + freight',
      taxLegend: 'Taxes & fees',
      yourPrice: 'Your price',
      checkoutCreating: 'Creating secure Creem.io checkout…',
      checkoutRedirect: 'Redirecting to Creem.io ({mode} mode)…',
      checkoutUnavailable: 'Checkout unavailable (HTTP {status})',
      checkoutNetwork: 'Unable to reach checkout endpoint.',
    },
  },
  pt: {
    htmlLang: 'pt-BR',
    title: 'Brazil Trade Intel — Calculadora Lei 15.502/2026, ICMS 27 UFs e API',
    metaDesc: 'API e servidor MCP para vendedores de Mercado Livre, Shopee BR e TikTok Shop BR: Remessa Conforme 2026, importação formal, ICMS por dentro nas 27 UFs e degraus de taxa.',
    badge: 'Lei 15.502/2026 · Remessa Conforme · 27 UFs',
    heroTitle: 'Saiba seu custo landed antes que o marketplace cobre.',
    heroLead: 'Informe FOB, frete e preço de venda para ver impostos 2026 (Lei 15.502/2026), lucro líquido nos 4 marketplaces e alertas de degrau em segundos.',
    ctaTry: 'Calcular agora',
    ctaPricing: 'Obter chave API',
    ctaSheets: 'Fórmula Google Sheets',
    navCalc: 'Calculadora',
    navPricing: 'Planos',
    navSheets: 'Sheets',
    navApi: 'API & MCP',
    trust: [
      { kpi: '27', title: 'UFs cobertas', desc: 'ICMS 2026, alíquota RTS (PA 19%) e DIFAL.' },
      { kpi: '4', title: 'Marketplaces BR', desc: 'Shopee, Mercado Livre, TikTok Shop e Amazon.' },
      { kpi: '10', title: 'SKUs grátis/mês', desc: 'Fórmula no Google Sheets e Feishu, sem cartão.' },
      { kpi: '0', title: 'Dados pessoais', desc: 'Chaves e e-mails guardados só como hash SHA-256.' },
    ],
    calcTitle: 'Calculadora de custo landed',
    calcLead: 'Lei 15.502/2026 · 27 UFs ao vivo',
    lblFob: 'Valor FOB (USD)',
    lblFreight: 'Frete (USD)',
    lblUnitCostBrl: 'Custo (BRL)',
    lblLocalFreightBrl: 'Frete local (BRL)',
    lblDomesticTaxPct: 'Imposto (%)',
    lblUf: 'UF destino',
    lblRegime: 'Regime tributário',
    lblChannel: 'Marketplace',
    lblPrice: 'Preço de venda (BRL)',
    optCompare: 'Comparar RTS vs. Formal',
    optRts: 'Remessa Conforme (RTS)',
    optFormal: 'Importação Formal',
    optDomestic: 'Venda Nacional (BRL)',
    btnCalc: 'Calcular custo',
    btnShare: 'Copiar link do diagnóstico',
    shareCopied: 'Link copiado!',
    staleHint: 'Dados alterados — clique em Calcular.',
    rateNote: 'Demo grátis · 15 req/min',
    fxNote: 'Demo usa câmbio ref. R$ 5,68/USD. Chaves pagas consultam PTAX BCB ao vivo, CEP, Comex Stat e ANVISA.',
    resRegimeLabel: 'Melhor regime',
    resSavingsPlaceholder: 'Compara RTS vs. importação formal',
    resLandedLabel: 'Custo landed',
    resCompareLabel: 'Custo landed por regime',
    resMarginLabel: 'Margem líquida',
    resProfitPlaceholder: 'Após impostos e taxas',
    resBreakEvenLabel: 'Preço mínimo',
    resFeesPlaceholder: 'Comissão + taxa fixa',
    resBreakdown: 'Detalhamento de impostos',
    thRegime: 'Regime',
    thTotalTaxes: 'Impostos',
    thLanded: 'Landed USD',
    cliffEyebrow: 'Degraus de taxa',
    cliffTitle: 'Todo marketplace tem um degrau de preço. Veja antes de anunciar.',
    cliffLead: 'Taxas fixas e frete grátis mudam em faixas exatas. Avisamos quando R$79,90 rende mais que R$80.',
    cliffNotes: {
      shopee_br: 'Taxa fixa salta: R$4,50 → R$16 → R$20 → R$26',
      mercadolivre: 'Frete grátis obrigatório a partir de R$79',
      amazon_br: 'Degrau de fulfillment em R$79',
      tiktok_shop_br: 'Faixa em R$50 (Programa de Frete 6%)',
    },
    surfacesEyebrow: 'Onde usar',
    surfacesTitle: 'Planilha, ERP ou agente de IA — use onde você precifica.',
    surfaces: [
      { tag: 'Grátis', title: 'Google Sheets & Feishu', desc: 'Cole o script e use =BR_LANDED_COST() na célula. 10 SKUs grátis/mês.', cta: 'Pegar fórmula grátis', href: '/pt/sheets' },
      { tag: 'REST · MCP', title: 'API & servidor MCP', desc: 'Chame POST /v1/landed-cost no ERP ou conecte seu cliente MCP.', cta: 'Ver integração', href: '#quickstart' },
      { tag: 'Sob demanda', title: 'Apify & MCP Registry', desc: 'US$0,004 por chamada na Apify ou via Official MCP Registry.', cta: 'Abrir na Apify', href: APIFY_URL, external: true },
    ],
    pricingEyebrow: 'Planos',
    pricingTitle: 'Créditos em USD, sem fidelidade',
    pricingLead: 'Pagamento via Creem.io. Chave de API enviada automaticamente para seu e-mail.',
    buyPrefix: 'Assinar',
    mostPopular: 'Mais popular',
    oneTime: 'pagamento único',
    perMonth: '/mês',
    emailLabel: 'E-mail de trabalho para',
    partnerProgram: 'Agências e despachantes: 25% vitalício como parceiro',
    quickEyebrow: 'API & MCP',
    quickTitle: 'Integre em duas linhas',
    quickLead: 'Use x-api-key ou Bearer token. O saldo volta nos headers da resposta.',
    closingTitle: 'Precifique seu próximo SKU em um minuto.',
    closingLead: 'Comece grátis no Google Sheets ou conecte via API hoje.',
    footerTagline: 'Motor de custo landed, impostos e taxas para vender no Brasil.',
    compliance: 'Referência pública tributária do Brasil. Zero dados pessoais.',
    partnerPrefix: 'Configurado para',
    script: {
      rtsName: 'Remessa Conforme',
      formalName: 'Importação Formal',
      domesticName: 'Venda Nacional (BRL)',
      domesticNote: 'Simples {pct}% · UF {uf}',
      saves: 'Economiza {x} vs. a alternativa',
      rtsIcmsNote: 'UF {uf} · ICMS RTS {pct}%',
      formalIcmsNote: 'UF {uf} · ICMS Formal {pct}%',
      net: 'Líquido',
      fixedFee: 'fixo',
      shippingFee: 'envio/operação',
      ineligible: 'Inelegível',
      rtsCap: 'Acima do teto RTS de US$3.000',
      calculating: 'Calculando…',
      networkError: 'Erro de rede ao calcular a demo.',
      requestFailed: 'Falha na requisição (HTTP {status})',
      rateLimited: 'Limite da demo atingido (15/min). Aguarde um pouco ou use uma chave de API.',
      noCliff: 'Nenhum degrau de taxa neste preço.',
      best: 'Melhor',
      goodsLegend: 'Mercadoria + frete',
      taxLegend: 'Impostos e taxas',
      yourPrice: 'Seu preço',
      checkoutCreating: 'Criando checkout seguro Creem.io…',
      checkoutRedirect: 'Redirecionando para Creem.io (modo {mode})…',
      checkoutUnavailable: 'Checkout indisponível (HTTP {status})',
      checkoutNetwork: 'Não foi possível acessar o checkout.',
    },
  },
  cn: {
    htmlLang: 'zh-CN',
    title: 'Brazil Trade Intel — 2026 巴西新税法到手价计算器 & Shopee/美客多断层预警',
    metaDesc: '专为中国跨境卖家打造的 2026 巴西新税法（Lei 15.502/2026）与 27 州 ICMS 计算引擎，支持 Shopee R$80 / 美客多 R$79 断层预警、免费 Google Sheets/飞书模板、人民币支付宝/微信付款。',
    badge: '2026 巴西新税法 Lei 15.502/2026 · 27 州 ICMS',
    heroTitle: '上架巴西之前，先算清到手成本和佣金断层。',
    heroLead: '输入货值、运费和售价，一秒算出 2026 巴西直邮/正式进口税费、四大平台净利润与佣金跳档点。',
    ctaTry: '立即算价',
    ctaPricing: '购买 API Key',
    ctaSheets: '免费表格模板',
    navCalc: '税费测算',
    navPricing: '套餐价格',
    navSheets: '表格公式',
    navApi: 'API & MCP',
    trust: [
      { kpi: '27', title: '巴西全州覆盖', desc: '2026 最新 ICMS 与直邮税率（含 PA 19%）。' },
      { kpi: '4', title: '大平台佣金引擎', desc: 'Shopee、美客多、TikTok Shop 与亚马逊。' },
      { kpi: '10', title: '次/月免费表格', desc: 'Google Sheets / 飞书免绑卡直接用。' },
      { kpi: '¥', title: '支持人民币付款', desc: '面包多Pay 支付宝 / 微信，买完自动发卡。' },
    ],
    calcTitle: '巴西到手价与毛利计算',
    calcLead: '2026 新税法 · 27 州实时算价',
    lblFob: '商品货值 (USD)',
    lblFreight: '头程运费 (USD)',
    lblUnitCostBrl: '本土进货价 (BRL)',
    lblLocalFreightBrl: '本地运费 (BRL)',
    lblDomesticTaxPct: '本土税率 (%)',
    lblUf: '目的州 UF',
    lblRegime: '清关 / 成本模式',
    lblChannel: '销售平台',
    lblPrice: '零售定价 (BRL)',
    optCompare: '自动对比直邮 vs 正式进口',
    optRts: '合规直邮 (Remessa Conforme)',
    optFormal: '正式进口 (Formal Import)',
    optDomestic: '巴西本土采购 (BRL)',
    btnCalc: '计算到手价',
    btnShare: '复制可分享诊断链接',
    shareCopied: '链接已复制！',
    staleHint: '参数已改，点击「计算到手价」更新。',
    rateNote: '免费试算 · 15 次/分钟',
    fxNote: '演示用参考汇率 R$ 5.68/USD；付费 Key 支持实时央行 PTAX、CEP 识州与 ANVISA 合规查询。',
    resRegimeLabel: '推荐清关方案',
    resSavingsPlaceholder: '自动对比直邮与正式进口',
    resLandedLabel: '到手成本',
    resCompareLabel: '两种清关方式对比',
    resMarginLabel: '平台净利率',
    resProfitPlaceholder: '扣税与平台费后',
    resBreakEvenLabel: '保本零售价',
    resFeesPlaceholder: '含佣金与固定费',
    resBreakdown: '展开税费明细',
    thRegime: '方案',
    thTotalTaxes: '总税费',
    thLanded: '到手 USD',
    cliffEyebrow: '佣金断层',
    cliffTitle: '每个平台都有佣金跳档点，上架前先避坑。',
    cliffLead: '固定费和包邮门槛会在特定雷亚尔价位突然跳涨，自动提示何时定 R$79.90 比 R$80 更赚。',
    cliffNotes: {
      shopee_br: '固定费跳档：R$4.50 → R$16 → R$20 → R$26',
      mercadolivre: 'R$79 起强制包邮',
      amazon_br: 'R$79 物流费跳档',
      tiktok_shop_br: 'R$50 档位切换（6% 运费计划封顶）',
    },
    surfacesEyebrow: '使用方式',
    surfacesTitle: '表格、ERP 或 AI Agent，随时调用。',
    surfaces: [
      { tag: '免费', title: 'Google Sheets & 飞书', desc: '粘贴一段脚本即可输入 =BR_LANDED_COST()，每月免费 10 次。', cta: '领取免费模板', href: '/cn/sheets' },
      { tag: 'REST · MCP', title: 'API & MCP Server', desc: 'ERP 直接调用 REST 接口，或在任意 MCP 客户端一键接入。', cta: '查看接入代码', href: '#quickstart' },
      { tag: '按次计费', title: 'Apify & MCP Registry', desc: '按次计费（$0.004/次），也可从官方 MCP Registry 直接安装。', cta: '打开 Apify', href: APIFY_URL, external: true },
    ],
    pricingEyebrow: '美元套餐',
    pricingTitle: '美元套餐（国际信用卡 / Creem.io）',
    pricingLead: '支持国际信用卡，付款后自动发送 API Key 到邮箱。',
    buyPrefix: '购买',
    mostPopular: '最受欢迎',
    oneTime: '一次买断',
    perMonth: '/月',
    emailLabel: '接收 API Key 的邮箱：',
    partnerProgram: '货代与服务商：加入合作伙伴计划，享终身 25% 分佣',
    quickEyebrow: 'API & MCP',
    quickTitle: '两行代码接入 ERP / AI',
    quickLead: '请求头传入 x-api-key 即可调用，响应头自动返回剩余额度。',
    closingTitle: '下一个巴西 SKU，一分钟算清利润。',
    closingLead: '先领免费表格模板试算，或直接购买 API Key 接入系统。',
    footerTagline: '2026 巴西跨境到手成本、税费与平台佣金计算引擎。',
    compliance: '巴西公开税费与贸易参考引擎，不存储任何个人隐私数据。',
    partnerPrefix: '专属合作版',
    rmbSectionTitle: '人民币套餐（面包多Pay · 支付宝 / 微信）',
    rmbSectionLead: '支持支付宝 / 微信付款，支付后自动发 API Key 到邮箱，API、MCP 与表格公式通用。',
    script: {
      rtsName: '合规直邮',
      formalName: '正式进口',
      domesticName: '巴西本土采购 (BRL)',
      domesticNote: 'Simples {pct}% · {uf} 州',
      saves: '比另一方案省 {x}',
      rtsIcmsNote: '{uf} 州 · 直邮 ICMS {pct}%',
      formalIcmsNote: '{uf} 州 · 正式进口 ICMS {pct}%',
      net: '净利',
      fixedFee: '固定费',
      shippingFee: '物流/运费计划',
      ineligible: '不适用',
      rtsCap: '超过直邮 $3,000 上限',
      calculating: '计算中…',
      networkError: '网络错误，演示计算失败。',
      requestFailed: '请求失败（HTTP {status}）',
      rateLimited: '演示次数已达上限（15 次/分钟），请稍候或使用 API Key。',
      noCliff: '当前定价未触发佣金断层。',
      best: '推荐',
      goodsLegend: '货值 + 运费',
      taxLegend: '税费',
      yourPrice: '你的定价',
      checkoutCreating: '正在创建 Creem.io 安全收银台…',
      checkoutRedirect: '正在跳转 Creem.io（{mode} 模式）…',
      checkoutUnavailable: '收银台暂不可用（HTTP {status}）',
      checkoutNetwork: '无法连接收银台。',
    },
  },
};

function buildDynamicOg(locale: LandingLocale, ctx: ShareContext): { title: string; description: string } {
  const copy = LOCALE_COPY[locale];
  if (ctx.fob === undefined) {
    return { title: copy.title, description: copy.metaDesc };
  }

  const parsed = parseLandedCostRequest({
    fobUsd: ctx.fob,
    freightUsd: ctx.freight ?? 5,
    destinationUf: ctx.uf ?? 'SP',
    regime: 'compare',
    channel: ctx.ch ?? 'shopee_br',
    retailPriceBrl: ctx.price,
    usdBrlRate: DEFAULT_USD_BRL_FALLBACK,
  });

  if (!parsed.ok) {
    return { title: copy.title, description: copy.metaDesc };
  }

  const lc = evaluateLandedCost(parsed.value, DEFAULT_USD_BRL_FALLBACK);
  const mp = lc.marketplaces[0];
  const isRts = lc.recommendedRegime === 'remessa_conforme' && Boolean(lc.remessaConforme?.eligible);
  const regimeShort = isRts ? 'RTS' : 'Formal';
  const icms = isRts
    ? lc.remessaConforme!.icmsRatePct
    : lc.formalImport?.icmsRatePct ?? lc.stateReference.internalIcmsPct;
  const cliff = mp?.cliffWarnings?.[0];

  const brandSuffix = ctx.brand ? ` | ${ctx.brand}` : '';
  const channelLabel = mp?.label ?? (ctx.ch ?? 'shopee_br');

  if (locale === 'cn') {
    const cliffTxt = cliff ? ` 预警：${cliff.message}` : '';
    return {
      title: `巴西新税法测算：FOB $${ctx.fob.toFixed(2)} → 到手 $${lc.activeLandedCostUsd.toFixed(2)} (${lc.destinationUf} ${icms}% ICMS)${brandSuffix}`,
      description: `Lei 15.502/2026 ${regimeShort} 方案，到手 R$${lc.activeLandedCostBrl.toFixed(2)}（${channelLabel}）。${cliffTxt}`.trim(),
    };
  }
  if (locale === 'pt') {
    const cliffTxt = cliff ? ` Alerta: ${cliff.message}` : '';
    return {
      title: `Diagnóstico Lei 15.502/2026: FOB US$${ctx.fob.toFixed(2)} → Landed US$${lc.activeLandedCostUsd.toFixed(2)} (${lc.destinationUf} ${icms}%)${brandSuffix}`,
      description: `Regime ${regimeShort}: R$${lc.activeLandedCostBrl.toFixed(2)} em ${channelLabel}.${cliffTxt}`.trim(),
    };
  }
  const cliffTxt = cliff ? ` CLIFF ALERT: ${cliff.message}` : '';
  return {
    title: `Lei 15.502/2026 Diagnosis: FOB $${ctx.fob.toFixed(2)} → $${lc.activeLandedCostUsd.toFixed(2)} (${lc.destinationUf} ${icms}% ICMS)${brandSuffix}`,
    description: `${regimeShort} landed cost R$${lc.activeLandedCostBrl.toFixed(2)} on ${channelLabel}.${cliffTxt}`.trim(),
  };
}

export function renderLandingHtml(shareCtx: ShareContext = {}): string {
  return renderLocalizedLandingHtml('en', shareCtx);
}

const CLIFF_SCALE_MAX_BRL = 240;

const CHANNELS: ReadonlyArray<{ value: MarketplaceChannel; label: string; cliffs: readonly number[] }> = [
  { value: 'shopee_br', label: 'Shopee Brasil', cliffs: [80, 100, 200] },
  { value: 'mercadolivre', label: 'Mercado Livre Brasil', cliffs: [79] },
  { value: 'amazon_br', label: 'Amazon Brasil', cliffs: [79] },
  { value: 'tiktok_shop_br', label: 'TikTok Shop Brasil', cliffs: [50] },
];

function pctOfScale(brl: number): string {
  return `${Math.min(100, (brl / CLIFF_SCALE_MAX_BRL) * 100).toFixed(2)}%`;
}

// JSON embedded in an inline <script>; escape "<" so no value can close the tag.
function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

const PAGE_CSS = `    /* Split-Flap Concourse layout for /, /pt, /cn */
    .partner-banner {
      padding: 8px 0;
      background: var(--amber);
      color: var(--btn-dark-ink);
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 700;
      text-align: center;
      letter-spacing: 0.03em;
    }
    .partner-banner strong { text-decoration: underline; text-underline-offset: 2px; }

    .nav-cta {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 40px;
      padding: 8px 15px;
      border-radius: var(--radius-sm);
      background: var(--amber);
      color: var(--btn-dark-ink);
      font-family: var(--display);
      font-size: 15px;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      white-space: nowrap;
      border: 1px solid var(--amber);
    }
    .nav-cta:hover { background: var(--amber-hover); text-decoration: none; }

    /* Concourse Top Status Strip */
    .concourse-strip {
      background: var(--bg-deep);
      border-bottom: 1px solid var(--line-strong);
      padding-block: 7px;
    }
    .strip-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .strip-row::-webkit-scrollbar { display: none; }
    .strip-cells {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: nowrap;
      flex: none;
    }
    .strip-cell {
      padding: 4px 8px;
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      gap: 6px;
      white-space: nowrap;
    }
    .strip-cell span { color: var(--muted); font-weight: 600; }
    .strip-cell b { color: var(--ink); }
    .strip-cell.warn b { color: var(--amber-ink); }

    /* Hero + First-Viewport Live Departure Board */
    .hero {
      padding-block: 16px 32px;
      border-bottom: 1px solid var(--line-strong);
    }
    .hero-head {
      display: grid;
      grid-template-columns: minmax(0, 1.4fr) auto;
      gap: 20px;
      align-items: end;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--line);
      margin-bottom: 14px;
    }
    .hero-head h1 {
      font-family: var(--display);
      font-size: clamp(28px, 3.3vw, 42px);
      font-weight: 800;
      line-height: 1;
      letter-spacing: 0.015em;
      text-transform: uppercase;
      color: var(--ink);
      max-width: 28ch;
    }
    .hero-head p {
      margin: 7px 0 0;
      color: var(--muted);
      font-size: 14.5px;
      max-width: 68ch;
      line-height: 1.45;
    }
    .hero-meta {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 10px;
    }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 8px; }

    /* Main Departure Board Chassis */
    .calculator {
      scroll-margin-top: 76px;
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-md);
      background: var(--chassis-2);
      box-shadow: var(--shadow);
      overflow: clip;
    }
    .calc-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 18px;
      background: var(--bg-deep);
      border-bottom: 1px solid var(--line-strong);
    }
    .calc-top-title { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
    .calc-top h2 {
      font-family: var(--display);
      font-size: 18px;
      font-weight: 800;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--ink);
    }
    .calc-top p {
      margin: 0;
      color: var(--muted);
      font-size: 11px;
    }
    .preset-bar {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
      padding: 8px 18px;
      background: var(--chassis-3);
      border-bottom: 1px solid var(--line);
    }
    .preset-label {
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
      margin-right: 4px;
    }
    .preset-btn {
      min-height: 28px;
      padding: 4px 10px;
      border: 1px solid var(--line-strong);
      border-radius: 2px;
      background: var(--flap);
      color: var(--ink-2);
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 120ms ease, color 120ms ease, background-color 120ms ease;
    }
    .preset-btn:hover { border-color: var(--amber-ink); color: var(--amber-ink); }
    .preset-btn.active { background: var(--amber); color: var(--btn-dark-ink); border-color: var(--amber); font-weight: 700; }

    .calc-grid {
      display: grid;
      grid-template-columns: minmax(310px, 0.86fr) minmax(380px, 1.14fr);
    }
    .calc-form {
      padding: 15px 18px;
      border-right: 1px solid var(--line-strong);
      background: var(--chassis-2);
    }
    .calc-form fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
    .calc-form legend {
      margin-bottom: 8px;
      padding: 0;
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
    }

    /* Segmented Regime Switches */
    .regime-switches {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 4px;
      padding: 3px;
      background: var(--flap);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-sm);
      margin-bottom: 10px;
    }
    .regime-sw {
      min-height: 32px;
      padding: 5px 6px;
      border: 0;
      border-radius: 2px;
      background: transparent;
      color: var(--muted);
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.03em;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .regime-sw:hover { color: var(--ink); background: var(--chassis-3); }
    .regime-sw[aria-pressed="true"] { background: var(--amber); color: var(--btn-dark-ink); }

    /* Interactive $50 Cliff FOB Scrubber */
    .cliff-scrubber {
      margin-bottom: 10px;
      padding: 8px 11px 10px;
      background: var(--chassis-3);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
    }
    .scrubber-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: var(--mono);
      font-size: 10.5px;
      margin-bottom: 5px;
    }
    .scrubber-head span { color: var(--muted); }
    .scrubber-head strong { color: var(--amber-ink); }
    .scrubber-track { position: relative; padding-bottom: 14px; }
    .scrubber-track input[type="range"] {
      width: 100%;
      margin: 0;
      accent-color: var(--amber-ink);
      cursor: pointer;
    }
    .scrubber-notch {
      position: absolute;
      left: 39.13%;
      bottom: 0;
      transform: translateX(-50%);
      font-family: var(--mono);
      font-size: 9.5px;
      font-weight: 700;
      color: var(--amber-ink);
      white-space: nowrap;
    }
    .scrubber-notch::before {
      content: "";
      position: absolute;
      top: -11px;
      left: 50%;
      width: 2px;
      height: 9px;
      background: var(--amber-ink);
    }

    .field-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px 11px; align-items: start; }
    .field { display: grid; grid-template-rows: auto auto 1fr; gap: 4px; min-width: 0; }
    .field.full { grid-column: 1 / -1; }
    .field label {
      color: var(--ink-2);
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      line-height: 1.25;
    }
    .field input, .field select {
      width: 100%;
      min-height: 40px;
      padding: 7px 11px;
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-sm);
      background: var(--flap);
      color: var(--ink);
      font-family: var(--mono);
      font-size: 14.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .field input:focus, .field select:focus {
      border-color: var(--amber);
      outline: 2px solid var(--amber-soft);
    }
    .field .hint { color: var(--subtle); font-size: 10.5px; line-height: 1.25; }
    .field select {
      appearance: none;
      -webkit-appearance: none;
      background-image: linear-gradient(45deg, transparent 50%, var(--amber) 50%), linear-gradient(135deg, var(--amber) 50%, transparent 50%);
      background-position: calc(100% - 15px) 17px, calc(100% - 10px) 17px;
      background-size: 5px 5px;
      background-repeat: no-repeat;
      padding-right: 30px;
    }
    .calc-actions { margin-top: 12px; display: grid; grid-template-columns: 1.2fr 1fr; gap: 8px; }
    .calc-actions .button { width: 100%; min-height: 42px; }
    .calc-note {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      margin-top: 9px;
      padding-top: 8px;
      border-top: 1px solid var(--line);
      color: var(--subtle);
      font-family: var(--mono);
      font-size: 10px;
    }
    .status { min-height: 18px; margin-top: 8px; color: var(--muted); font-size: 12px; }
    .status.error, .error-msg { color: var(--red); font-weight: 700; }
    .share-status { grid-column: 1 / -1; min-height: 16px; color: var(--green); font-family: var(--mono); font-size: 11px; overflow-wrap: anywhere; }
    .share-status.stale-hint { color: var(--amber); }

    /* Right Bay: Split-Flap Readout Board */
    .calc-result {
      min-width: 0;
      padding: 18px 20px;
      background: var(--readout-bg);
      display: flex;
      flex-direction: column;
      gap: 13px;
    }
    .result-kicker {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--line);
      font-family: var(--mono);
      font-size: 11px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .result-kicker strong { color: var(--ink-2); }
    .result-kicker span { color: var(--muted); }

    .result-lead {
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(170px, 0.85fr);
      gap: 10px;
    }
    .recommend, .active-cost {
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 5px;
      background: var(--flap);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-sm);
      box-shadow: var(--flap-shadow);
    }
    .recommend {
      border-color: var(--amber-border);
    }
    .recommend small, .active-cost small {
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.09em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .recommend strong {
      font-family: var(--display);
      font-size: 28px;
      font-weight: 800;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--amber-ink);
      line-height: 1.05;
    }
    .recommend p { margin: 0; color: var(--ink-2); font-family: var(--mono); font-size: 11.5px; }
    .active-cost strong {
      font-family: var(--display);
      font-size: 34px;
      font-weight: 800;
      letter-spacing: 0.03em;
      color: var(--ink);
      line-height: 1;
      font-variant-numeric: tabular-nums;
    }
    .active-cost span { color: var(--muted); font-family: var(--mono); font-size: 11.5px; }

    .metric-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
    .metric {
      padding: 12px 13px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      background: var(--flap);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-sm);
      box-shadow: var(--flap-shadow);
    }
    .metric small {
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .metric strong {
      font-family: var(--display);
      font-size: 24px;
      font-weight: 800;
      letter-spacing: 0.03em;
      line-height: 1.1;
      color: var(--ink);
      font-variant-numeric: tabular-nums;
    }
    .metric strong.pos { color: var(--green); }
    .metric strong.neg { color: var(--red); }
    .metric span { color: var(--subtle); font-family: var(--mono); font-size: 10.5px; line-height: 1.35; }

    /* Segmented LED Regime Comparison */
    .compare {
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      background: var(--flap);
      overflow: hidden;
    }
    .compare-head {
      display: grid;
      grid-template-columns: 1.15fr 1fr 0.7fr;
      gap: 10px;
      align-items: center;
      padding: 8px 12px;
      background: var(--chassis-2);
      border-bottom: 1px solid var(--line);
      color: var(--muted);
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.07em;
    }
    .compare-head span:last-child { text-align: right; }
    .calc-result .compare-row {
      display: grid;
      grid-template-columns: 1.15fr 1fr 0.7fr;
      gap: 10px;
      align-items: center;
      padding: 10px 12px;
      font-size: 12px;
      border-top: 1px solid var(--line);
    }
    .calc-result .compare-row:first-child { border-top: 0; }
    .calc-result .compare-row.recommended { background: rgba(48, 209, 88, 0.06); }
    .calc-result .compare-row.recommended strong { color: var(--green); }
    .calc-result .compare-row strong { font-family: var(--mono); font-size: 11.5px; font-weight: 700; color: var(--ink-2); }
    .calc-result .compare-row span:last-child { text-align: right; font-family: var(--mono); font-weight: 700; color: var(--ink); }
    .compare-bar-wrap { display: grid; gap: 4px; min-width: 0; }
    .compare-track {
      display: flex;
      height: 10px;
      width: 100%;
      background: var(--chassis-2);
      border: 1px solid var(--line);
      overflow: hidden;
      mask-image: repeating-linear-gradient(90deg, #000 0 8px, transparent 8px 10px);
      -webkit-mask-image: repeating-linear-gradient(90deg, #000 0 8px, transparent 8px 10px);
    }
    .compare-goods { height: 100%; background: var(--steel-mid); }
    .compare-tax { height: 100%; background: var(--amber); }
    .compare-row.alt .compare-tax { background: var(--red); }
    .compare-tax-amt { font-size: 10px; color: var(--muted); font-family: var(--mono); }
    .calc-result .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      padding: 7px 12px;
      border-top: 1px solid var(--line);
      background: var(--chassis-2);
      color: var(--muted);
      font-family: var(--mono);
      font-size: 10px;
      text-transform: uppercase;
    }
    .calc-result .legend i { display: inline-block; width: 10px; height: 8px; margin-right: 6px; vertical-align: -1px; }
    .calc-result .seg-goods { background: var(--steel-mid); }
    .calc-result .seg-tax { background: var(--amber); }

    .calc-result #res-warnings { display: grid; gap: 8px; }
    .warning-box, .ok-box {
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      font-family: var(--mono);
      font-size: 11.5px;
      line-height: 1.45;
      display: flex;
      align-items: flex-start;
      gap: 9px;
    }
    .warning-box {
      border: 1px solid var(--amber-border);
      background: var(--amber-soft);
      color: var(--warn-ink);
    }
    .warning-box::before {
      content: "WARN";
      flex: none;
      padding: 1px 5px;
      background: var(--amber);
      color: var(--btn-dark-ink);
      font-size: 9.5px;
      font-weight: 800;
      border-radius: 2px;
    }
    .ok-box {
      border: 1px solid var(--green-border);
      background: var(--green-soft);
      color: var(--ok-ink);
    }
    .ok-box::before {
      content: "OK";
      flex: none;
      padding: 1px 6px;
      background: var(--green);
      color: #fff;
      font-size: 9.5px;
      font-weight: 800;
      border-radius: 2px;
    }

    .breakdown { border-top: 1px solid var(--line); padding-top: 12px; }
    .breakdown summary {
      cursor: pointer;
      color: var(--ink-2);
      font-family: var(--mono);
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .breakdown summary:hover { color: var(--amber); }
    .table-scroll { width: 100%; max-width: 100%; min-width: 0; overflow-x: auto; scrollbar-gutter: stable; margin-top: 10px; }
    .regime-table { width: 100%; min-width: 420px; border-collapse: separate; border-spacing: 0; font-family: var(--mono); font-size: 11.5px; }
    .regime-table th, .regime-table td { padding: 8px 8px; border-bottom: 1px solid var(--line); text-align: left; white-space: nowrap; }
    .regime-table th { color: var(--muted); font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; background: var(--chassis-2); }
    .regime-table td.num, .regime-table th.num { text-align: right; }
    .calc-result.is-stale { opacity: 0.62; }
    .calc-result.is-loading .active-cost strong { opacity: 0.45; }

    /* Telemetry Strip */
    .signal-strip {
      padding-block: 18px;
      background: var(--bg-deep);
      border-bottom: 1px solid var(--line);
    }
    .signal-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }
    .signal {
      padding: 12px 14px;
      background: var(--flap);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
    }
    .signal b {
      display: block;
      font-family: var(--display);
      font-size: 28px;
      font-weight: 800;
      letter-spacing: 0.03em;
      color: var(--amber-ink);
      line-height: 1.05;
      font-variant-numeric: tabular-nums;
    }
    .signal span {
      display: block;
      margin-top: 4px;
      color: var(--muted);
      font-family: var(--mono);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    /* Marketplace Fee-Cliff Departure Board */
    .departure-board {
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-md);
      background: var(--flap);
      overflow: hidden;
    }
    .board-cols {
      display: grid;
      grid-template-columns: 74px 180px 180px minmax(0, 1fr);
      gap: 16px;
      padding: 10px 18px;
      background: var(--chassis-2);
      border-bottom: 1px solid var(--line-strong);
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .board-row {
      display: grid;
      grid-template-columns: 74px 180px 180px minmax(0, 1fr);
      gap: 16px;
      align-items: center;
      padding: 14px 18px;
      border-bottom: 1px solid var(--line);
    }
    .board-row:last-child { border-bottom: 0; }
    .board-code {
      padding: 6px 10px;
      justify-content: center;
      font-family: var(--display);
      font-size: 18px;
      font-weight: 800;
      letter-spacing: 0.08em;
      background: var(--badge-bg);
      color: var(--badge-ink);
      border-color: var(--line-strong);
    }
    .board-channel {
      font-family: var(--display);
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      color: var(--ink);
    }
    .board-tiers {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 700;
      color: var(--amber-ink);
    }
    .board-note { color: var(--muted); font-size: 13.5px; }

    .cliff-ladder {
      margin-top: 20px;
      padding: 20px;
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-md);
      background: var(--chassis-2);
    }
    .ladder-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
    .ladder-heading h3 { font-family: var(--display); font-size: 20px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; }
    .ladder-heading span { color: var(--muted); font-family: var(--mono); font-size: 11px; }
    .ladder-head { display: grid; grid-template-columns: 180px minmax(0, 1fr) 260px; gap: 24px; padding-bottom: 8px; border-bottom: 1px solid var(--line-strong); }
    .ladder { display: grid; }
    .ladder-row { display: grid; grid-template-columns: 180px minmax(0, 1fr) 260px; gap: 24px; align-items: center; padding: 16px 0; border-bottom: 1px solid var(--line); }
    .ladder-row:last-child { border-bottom: 0; }
    .ladder-name { font-family: var(--mono); font-size: 12.5px; font-weight: 700; color: var(--ink); }
    .ladder-note { color: var(--muted); font-size: 12px; }
    .track { position: relative; height: 44px; }
    .track::before { content: ""; position: absolute; left: 0; right: 0; top: 50%; height: 2px; background: var(--line-strong); }
    .track-scale { position: relative; height: 18px; color: var(--subtle); font: 10px var(--mono); }
    .track-scale span { position: absolute; transform: translateX(-50%); }
    .track-scale span:first-child { transform: none; }
    .track-scale span:last-child { transform: translateX(-100%); }
    .cliff { position: absolute; top: 50%; width: 10px; height: 10px; margin: -5px 0 0 -5px; background: var(--amber-ink); transform: rotate(45deg); }
    .cliff-label { position: absolute; top: 0; color: var(--amber-ink); font: 700 10px var(--mono); white-space: nowrap; transform: translateX(-50%); }
    .cliff-label.below { top: auto; bottom: -2px; }
    .your-price { position: absolute; z-index: 1; top: 14px; bottom: 6px; width: 2px; margin-left: -1px; background: var(--green); }
    .your-price span { position: absolute; top: 100%; left: 50%; padding: 2px 6px; margin-top: 2px; border-radius: 2px; color: #fff; background: var(--green); font-family: var(--mono); font-size: 10px; font-weight: 800; white-space: nowrap; transform: translateX(-50%); }

    /* Workflow Index Rows (Replaces Generic Card Grid) */
    .surface-board {
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-md);
      background: var(--flap);
      overflow: hidden;
    }
    .surface-row {
      display: grid;
      grid-template-columns: 140px 230px minmax(0, 1fr) auto;
      gap: 20px;
      align-items: center;
      padding: 18px 20px;
      border-bottom: 1px solid var(--line);
      transition: background-color 140ms ease;
    }
    .surface-row:last-child { border-bottom: 0; }
    .surface-row:hover { background: var(--chassis-2); }
    .surface-row .tag {
      padding: 5px 10px;
      justify-content: center;
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      background: var(--badge-bg);
      color: var(--badge-ink);
    }
    .surface-row h3 {
      font-family: var(--display);
      font-size: 21px;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      color: var(--ink);
    }
    .surface-row p { margin: 0; color: var(--muted); font-size: 14px; }
    .surface-row a.more {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 700;
      color: var(--amber-ink);
      white-space: nowrap;
      padding: 8px 12px;
      border: 1px solid var(--line-strong);
      border-radius: 2px;
      background: var(--chassis-2);
    }
    .surface-row a.more:hover { border-color: var(--amber-ink); text-decoration: none; }

    /* Developer & MCP Terminal */
    .integration {
      padding-block: 68px;
      background: var(--bg-deep);
      border-top: 1px solid var(--line-strong);
    }
    .integration-grid { display: grid; grid-template-columns: minmax(280px, 0.78fr) minmax(0, 1.22fr); gap: 36px; align-items: start; }
    .integration-grid > * { min-width: 0; }
    .integration-list { display: grid; gap: 8px; margin: 22px 0 0; padding: 0; list-style: none; }
    .integration-list li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      padding: 10px 12px;
      background: var(--flap);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      font-size: 12px;
      min-width: 0;
    }
    .integration-list code { color: var(--amber-ink); font-weight: 700; overflow-wrap: anywhere; }
    .integration-list li > span:last-child { color: var(--muted); font-family: var(--mono); font-size: 11px; overflow-wrap: anywhere; }
    .integration-code { display: inline-flex; gap: 4px; flex-wrap: wrap; min-width: 0; }

    .tabs {
      display: flex;
      gap: 4px;
      padding: 4px;
      border: 1px solid var(--line-strong);
      border-bottom: 0;
      border-radius: var(--radius-sm) var(--radius-sm) 0 0;
      background: var(--chassis-2);
      overflow-x: auto;
    }
    .tab {
      position: relative;
      flex: 1 0 auto;
      min-height: 40px;
      padding: 0 14px;
      border: 1px solid transparent;
      border-radius: 2px;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      white-space: nowrap;
    }
    .tab:hover { color: var(--ink); }
    .tab[aria-selected="true"] {
      color: var(--btn-dark-ink);
      background: var(--amber);
      border-color: var(--amber);
    }
    .code-panel {
      border: 1px solid var(--code-line);
      border-radius: 0 0 var(--radius-sm) var(--radius-sm);
      background: var(--code-bg);
      overflow: hidden;
    }
    .code-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 16px;
      background: var(--code-bar);
      border-bottom: 1px solid var(--code-line);
      color: var(--code-muted);
      font-family: var(--mono);
      font-size: 11px;
    }
    .code-toolbar button {
      min-height: 30px;
      padding: 4px 10px;
      border: 1px solid rgba(255, 176, 0, 0.5);
      border-radius: 2px;
      background: rgba(255, 176, 0, 0.14);
      color: var(--amber);
      cursor: pointer;
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
    }
    .code-toolbar button:hover { background: var(--amber); color: var(--btn-dark-ink); }
    .code-panel pre { border: 0; border-radius: 0; }
    .code-panel[hidden] { display: none; }

    /* Pricing Tariff Schedule */
    .pricing { padding-block: 68px; border-top: 1px solid var(--line-strong); }
    .pricing-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
    .rmb-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); max-width: 840px; }
    .plan {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 22px;
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-md);
      background: var(--chassis-2);
    }
    .plan.popular {
      border: 2px solid var(--amber);
      background: var(--flap);
    }
    .plan-tag {
      align-self: flex-start;
      padding: 3px 9px;
      border-radius: 2px;
      background: var(--chassis-3);
      border: 1px solid var(--line-strong);
      color: var(--muted);
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .plan.popular .plan-tag { background: var(--amber); color: var(--btn-dark-ink); border-color: var(--amber); }
    .plan h3 { font-family: var(--display); font-size: 26px; font-weight: 800; letter-spacing: 0.03em; text-transform: uppercase; }
    .plan p { margin: 0; color: var(--muted); font-size: 13.5px; }
    .price { display: flex; align-items: baseline; gap: 8px; padding-block: 8px; border-block: 1px solid var(--line); }
    .price strong { font-family: var(--display); font-size: 44px; font-weight: 800; letter-spacing: 0.02em; color: var(--ink); line-height: 1; font-variant-numeric: tabular-nums; }
    .plan.popular .price strong { color: var(--amber-ink); }
    .price span { color: var(--muted); font-family: var(--mono); font-size: 12px; font-weight: 600; }
    .plan ul { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; flex: 1; }
    .plan li { display: flex; gap: 8px; color: var(--ink-2); font-size: 13px; }
    .plan li::before { content: "▪"; color: var(--amber-ink); font-weight: 900; }
    .checkout-form, .cn-checkout-form { display: grid; gap: 9px; margin-top: 8px; }
    .checkout-form input, .cn-checkout-form input, .cn-claim-form input {
      width: 100%;
      min-height: 44px;
      padding: 9px 12px;
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-sm);
      background: var(--flap);
      color: var(--ink);
      font-family: var(--mono);
      font-size: 13.5px;
    }
    .plan.popular input { background: var(--chassis-2); }
    .checkout-form input:focus, .cn-checkout-form input:focus, .cn-claim-form input:focus { border-color: var(--amber-ink); outline: 2px solid var(--amber-soft); }
    .plan .button { width: 100%; }
    .checkout-status { min-height: 16px; color: var(--amber-ink); font-family: var(--mono); font-size: 11px; }
    .pricing-foot { margin: 20px 0 0; font-family: var(--mono); font-size: 13px; }

    .cn-claim-box {
      margin-top: 20px;
      padding: 20px;
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-md);
      background: var(--chassis-2);
    }
    .cn-claim-box h3 { font-family: var(--display); font-size: 20px; font-weight: 800; margin-bottom: 6px; }
    .cn-claim-box p { margin: 0 0 14px; color: var(--muted); font-size: 13.5px; }
    .cn-claim-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; align-items: center; }

    .anchor-target { display: block; height: 0; scroll-margin-top: 84px; }
    .closing { text-align: center; background: var(--bg-deep); }
    .closing .display { max-width: 780px; margin: 0 auto 12px; }
    .closing p { max-width: 560px; margin: 0 auto 24px; color: var(--muted); font-size: 16px; }
    .closing .hero-actions { justify-content: center; }

    @media (max-width: 1040px) {
      .hero-head { grid-template-columns: 1fr; align-items: start; }
      .hero-meta { align-items: flex-start; }
      .calc-grid { grid-template-columns: 1fr; }
      .calc-form { border-right: 0; border-bottom: 1px solid var(--line-strong); }
      .integration-grid { grid-template-columns: 1fr; }
      .board-cols, .board-row { grid-template-columns: 64px 150px 140px minmax(0, 1fr); gap: 12px; }
      .surface-row { grid-template-columns: 120px 180px minmax(0, 1fr) auto; gap: 14px; }
      .ladder-row, .ladder-head { grid-template-columns: 150px minmax(0, 1fr); }
      .ladder-note { grid-column: 2; margin-top: -10px; }
      .ladder-head > span:last-child { display: none; }
    }
    @media (max-width: 780px) {
      .topbar { position: static; }
      .nav { flex-wrap: wrap; padding-block: 8px; gap: 8px; min-height: 54px; }
      .nav-links { order: 3; width: 100%; justify-content: space-between; overflow-x: auto; gap: 12px; }
      .nav-cta { margin-left: auto; min-height: 36px; padding: 6px 12px; font-size: 13px; }
      .hero { padding-block: 12px 28px; }
      .hero-head { gap: 10px; padding-bottom: 10px; margin-bottom: 10px; }
      .hero-head h1 { font-size: clamp(24px, 7vw, 32px); }
      .hero-head p { font-size: 13.5px; margin-top: 5px; }
      .hero-meta { display: none; }
      .signal-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .pricing-grid, .rmb-grid { grid-template-columns: 1fr; }
      .board-cols { display: none; }
      .board-row { grid-template-columns: 56px 1fr; gap: 8px 12px; }
      .board-tiers, .board-note { grid-column: 2; }
      .surface-row { grid-template-columns: 1fr; gap: 8px; }
      .surface-row a.more { justify-self: start; }
      .ladder-row, .ladder-head { grid-template-columns: 1fr; gap: 6px; }
      .ladder-head > span:first-child { display: none; }
      .ladder-note { grid-column: auto; margin-top: 0; }
    }
    @media (max-width: 520px) {
      .field-grid, .result-lead, .calc-actions { grid-template-columns: 1fr; }
      .metric-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .metric:last-child { grid-column: 1 / -1; }
      .regime-switches { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    /* 429 inline conversion card + no-code web Key unlock bar */
    .paywall-card {
      margin-top: 12px;
      padding: 16px;
      border-radius: 12px;
      border: 1.5px solid var(--accent, #0f766e);
      background: var(--surface, #fff);
      display: grid;
      gap: 10px;
    }
    .paywall-card.hidden { display: none; }
    .paywall-card h4 { margin: 0; font-size: 15px; line-height: 1.35; color: var(--ink, #111); }
    .paywall-card p { margin: 0; font-size: 13px; line-height: 1.55; color: var(--muted, #4b5563); }
    .paywall-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; }
    .paywall-row input {
      min-width: 0;
      width: 100%;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--border, #d1d5db);
      background: var(--bg, #f9fafb);
      color: var(--ink, #111);
      font-size: 14px;
    }
    .paywall-status { font-size: 12.5px; color: var(--muted, #4b5563); min-height: 1em; }
    .web-key-bar {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px dashed var(--border, #d1d5db);
      display: grid;
      gap: 8px;
      font-size: 12.5px;
      color: var(--muted, #4b5563);
    }
    .web-key-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .web-key-link {
      background: none;
      border: 0;
      padding: 0;
      color: var(--accent, #0f766e);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .web-key-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 9px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.14);
      color: var(--accent, #047857);
      font-weight: 600;
      font-size: 12px;
    }
    .web-key-form { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
    .web-key-form.hidden { display: none; }
    .web-key-form input {
      min-width: 0;
      width: 100%;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--border, #d1d5db);
      background: var(--bg, #f9fafb);
      color: var(--ink, #111);
      font-size: 13px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    @media (max-width: 520px) {
      .paywall-row, .web-key-form { grid-template-columns: 1fr; }
    }
`;

export interface LandingRenderOptions {
  cnMianbaoduoEnabled?: boolean;
}

export function renderLocalizedLandingHtml(
  locale: LandingLocale,
  shareCtx: ShareContext = {},
  options: LandingRenderOptions = {},
): string {
  const copy = LOCALE_COPY[locale];
  const og = buildDynamicOg(locale, shareCtx);
  const cnMianbaoduoEnabled = options.cnMianbaoduoEnabled ?? false;

  const initialFob = shareCtx.fob ?? 15;
  const initialFreight = shareCtx.freight ?? 4;
  const initialUf = shareCtx.uf ?? 'SP';
  const initialChannel = shareCtx.ch ?? 'shopee_br';
  const initialPrice = shareCtx.price ?? 199;
  const safeRef = shareCtx.ref ?? '';
  const safeBrand = shareCtx.brand ?? '';
  const homeHref = locale === 'en' ? '/' : `/${locale}`;
  const sheetsHref = locale === 'en' ? '/sheets' : `/${locale}/sheets`;
  const pricingHref = locale === 'cn' ? '#rmb-pricing' : '#pricing';

  // Pre-compute initial SSR readout so first paint already shows exact deterministic 2026 figures.
  const parsedInit = parseLandedCostRequest({
    fobUsd: initialFob,
    freightUsd: initialFreight,
    destinationUf: initialUf,
    regime: 'compare',
    channel: initialChannel,
    retailPriceBrl: initialPrice,
    usdBrlRate: DEFAULT_USD_BRL_FALLBACK,
  });
  const initEval = parsedInit.ok ? evaluateLandedCost(parsedInit.value, DEFAULT_USD_BRL_FALLBACK) : null;
  const initMp = initEval?.marketplaces[0] ?? null;
  const initIsRts = Boolean(initEval && initEval.recommendedRegime === 'remessa_conforme' && initEval.remessaConforme?.eligible);
  const initActiveIcms = initIsRts
    ? (initEval?.remessaConforme?.icmsRatePct ?? 17)
    : (initEval?.formalImport?.icmsRatePct ?? initEval?.stateReference.internalIcmsPct ?? 18);
  const ssrRegime = initEval ? (initIsRts ? copy.script.rtsName : copy.script.formalName) : '—';
  const ssrSavings = initEval
    ? (typeof initEval.savingsUsd === 'number'
      ? copy.script.saves.replace('{x}', `$${initEval.savingsUsd.toFixed(2)}`)
      : (initIsRts ? copy.script.rtsIcmsNote : copy.script.formalIcmsNote)
          .replace('{uf}', initEval.destinationUf)
          .replace('{pct}', String(initActiveIcms)))
    : copy.resSavingsPlaceholder;
  const ssrLandedUsd = initEval ? `$${initEval.activeLandedCostUsd.toFixed(2)}` : '—';
  const ssrLandedBrl = initEval
    ? `R$ ${initEval.activeLandedCostBrl.toFixed(2)} · FX ${initEval.usdBrlRate.toFixed(2)}`
    : `FX: R$ ${DEFAULT_USD_BRL_FALLBACK.toFixed(2)} / USD`;
  const ssrMargin = initMp && typeof initMp.netMarginPct === 'number' ? `${initMp.netMarginPct.toFixed(1)}%` : '—';
  const ssrMarginCls = initMp && typeof initMp.netMarginPct === 'number' ? (initMp.netMarginPct >= 0 ? ' class="pos"' : ' class="neg"') : '';
  const ssrProfit = initMp && typeof initMp.netProfitBrl === 'number'
    ? `R$ ${initMp.netProfitBrl.toFixed(2)}`
    : '—';
  const ssrProfitSub = initMp && typeof initMp.netProfitUsd === 'number'
    ? (locale === 'cn' ? `约 $${initMp.netProfitUsd.toFixed(2)} / 件` : locale === 'pt' ? `≈ US$ ${initMp.netProfitUsd.toFixed(2)} / un.` : `≈ $${initMp.netProfitUsd.toFixed(2)} / unit`)
    : copy.resProfitPlaceholder;
  const ssrBreakEven = initMp && typeof initMp.breakEvenRetailPriceBrl === 'number'
    ? `R$ ${initMp.breakEvenRetailPriceBrl.toFixed(2)}`
    : '—';
  const ssrFees = initMp
    ? `${initMp.commissionPct}% + R$ ${initMp.fixedFeeBrl.toFixed(2)} ${copy.script.fixedFee}${
        typeof initMp.shippingProgramFeeBrl === 'number' && initMp.shippingProgramFeeBrl > 0
          ? ` + R$ ${initMp.shippingProgramFeeBrl.toFixed(2)} ${copy.script.shippingFee}`
          : ''
      }`
    : copy.resFeesPlaceholder;

  const ufOptions = BRAZIL_UF_CODES.map(
    uf => `<option value="${uf}"${uf === initialUf ? ' selected' : ''}>${uf}</option>`,
  ).join('');
  const channelOptions = CHANNELS.map(
    ch => `<option value="${ch.value}"${ch.value === initialChannel ? ' selected' : ''}>${ch.label}</option>`,
  ).join('');

  const proofChips = copy.trust.slice(0, 3).map(item => `
          <span class="proof-chip"><b>${escapeHtml(item.kpi)}</b> ${escapeHtml(item.title)}</span>`).join('');
  const signals = copy.trust.map(item => `
        <div class="signal"><b>${escapeHtml(item.kpi)}</b><span>${escapeHtml(item.title)}</span></div>`).join('');
  const scaleTicks = [0, 50, 100, 150, 200, CLIFF_SCALE_MAX_BRL]
    .map(value => `<span style="left:${pctOfScale(value)}">R$${value}</span>`)
    .join('');
  const ladderRows = CHANNELS.map(channel => {
    const markers = channel.cliffs.map((brl, index) => `
            <span class="cliff" style="left:${pctOfScale(brl)}" aria-hidden="true"></span>
            <span class="cliff-label${index % 2 === 1 ? ' below' : ''}" style="left:${pctOfScale(brl)}">R$${brl}</span>`).join('');
    return `
          <div class="ladder-row">
            <div class="ladder-name">${escapeHtml(channel.label)}</div>
            <div class="track" role="img" aria-label="${escapeHtml(`${channel.label}: ${channel.cliffs.map(value => `R$${value}`).join(', ')}`)}">${markers}
              <span class="your-price hidden" data-channel="${channel.value}"><span></span></span>
            </div>
            <div class="ladder-note">${escapeHtml(copy.cliffNotes[channel.value])}</div>
          </div>`;
  }).join('');
  const surfaceCards = copy.surfaces.map(surface => `
          <article class="surface-row">
            <span class="tag flap-cell">${escapeHtml(surface.tag)}</span>
            <h3>${escapeHtml(surface.title)}</h3>
            <p>${escapeHtml(surface.desc)}</p>
            <a class="more" href="${escapeHtml(surface.href)}"${surface.external ? ' target="_blank" rel="noopener"' : ''}>${escapeHtml(surface.cta)} <span aria-hidden="true">→</span></a>
          </article>`).join('');

  const pricingCards = PLAN_LIST.map(plan => {
    const cadence = plan.billing === 'one_time' ? copy.oneTime : copy.perMonth;
    const featureItems = plan.features.slice(0, 3).map(f => `<li>${escapeHtml(f)}</li>`).join('');
    const featured = plan.code === 'pro_monthly';
    const badge = featured ? `<span class="plan-tag">${escapeHtml(copy.mostPopular)}</span>` : `<span class="plan-tag">${escapeHtml(plan.billing === 'one_time' ? copy.oneTime : copy.perMonth)}</span>`;
    return `
          <article class="plan${featured ? ' popular' : ''}" data-plan="${plan.code}">
            ${badge}
            <h3>${escapeHtml(plan.name)}</h3>
            <p>${escapeHtml(plan.description)}</p>
            <div class="price"><strong>$${plan.priceUsd}</strong><span>${escapeHtml(cadence)}</span></div>
            <ul>${featureItems}</ul>
            <form class="checkout-form" data-plan-code="${plan.code}">
              <label class="sr-only" for="email-${plan.code}">${escapeHtml(copy.emailLabel)} ${escapeHtml(plan.name)}</label>
              <input id="email-${plan.code}" name="email" type="email" required placeholder="you@company.com" autocomplete="email" autocorrect="off" autocapitalize="none" spellcheck="false" />
              <button type="submit" class="button ${featured ? 'lime' : 'secondary'}">${escapeHtml(copy.buyPrefix)} ${escapeHtml(plan.name)}</button>
              <div class="checkout-status" aria-live="polite"></div>
            </form>
          </article>`;
  }).join('');

  const rmbStarterCta = cnMianbaoduoEnabled
    ? `<form class="cn-checkout-form" data-cn-sku="cn_starter_5k">
              <label class="sr-only" for="email-cn-starter">接收 API Key 的邮箱</label>
              <input id="email-cn-starter" name="email" type="email" required placeholder="接收 API Key 的邮箱 (you@company.com)" autocomplete="email" />
              <button type="submit" class="button secondary">微信 / 支付宝购买 ¥139</button>
              <div class="checkout-status" aria-live="polite"></div>
            </form>`
    : `<a href="#pricing" class="button primary">立即购买（$19 永久包）</a>`;
  const rmbProCta = cnMianbaoduoEnabled
    ? `<form class="cn-checkout-form" data-cn-sku="cn_pro_25k">
              <label class="sr-only" for="email-cn-pro">接收 API Key 的邮箱</label>
              <input id="email-cn-pro" name="email" type="email" required placeholder="接收 API Key 的邮箱 (you@company.com)" autocomplete="email" />
              <button type="submit" class="button lime">微信 / 支付宝购买 ¥349</button>
              <div class="checkout-status" aria-live="polite"></div>
            </form>`
    : `<a href="/cn/sheets" class="button secondary">先领免费表格模板（10 次/月）</a>`;
  const rmbClaimBox = cnMianbaoduoEnabled
    ? `<div class="cn-claim-box">
          <h3>已在面包多完成支付？输入订单号 2 秒自动发卡</h3>
          <p>系统直连面包多官方订单接口实时核验，通过后立刻签发并发送 API Key 到您的邮箱（幂等防重复）。</p>
          <form id="cn-claim-form" class="cn-claim-form">
            <input name="orderId" type="text" required placeholder="32 位面包多订单号" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
            <input name="email" type="email" required placeholder="接收 API Key 的邮箱" autocomplete="email" autocorrect="off" autocapitalize="none" spellcheck="false" />
            <button type="submit" class="button primary">核验订单并发送 Key</button>
          </form>
          <div id="cn-claim-status" class="checkout-status" aria-live="polite"></div>
        </div>`
    : '';
  const rmbSection = locale === 'cn' ? `
    <section id="rmb-pricing" class="pricing">
      <div class="wrap">
        <div class="section-heading">
          <h2>${escapeHtml(copy.rmbSectionTitle ?? '')}</h2>
          <p>${escapeHtml(copy.rmbSectionLead ?? '')}</p>
        </div>
        <div class="pricing-grid rmb-grid">
          <article class="plan${cnMianbaoduoEnabled ? '' : ' popular'}">
            <span class="plan-tag">cn_starter_5k</span>
            <h3>永久包（1,000 次）</h3>
            <p>支持支付宝 / 微信（面包多Pay），额度永不过期。</p>
            <div class="price"><strong>¥139</strong><span>一次买断</span></div>
            <ul><li>1,000 次 API / MCP / 表格调用</li><li>实时 BCB PTAX 汇率与 27 州 ICMS</li><li>Shopee / 美客多 / TikTok 断层预警</li></ul>
            ${rmbStarterCta}
          </article>
          <article class="plan${cnMianbaoduoEnabled ? ' popular' : ''}">
            <span class="plan-tag">cn_pro_25k</span>
            <h3>专业月卡（10,000 次）</h3>
            <p>适合选品团队、ERP 插件与 n8n 自动改价。</p>
            <div class="price"><strong>¥349</strong><span>/月</span></div>
            <ul><li>10,000 次 API / MCP / 表格调用</li><li>CEP 自动识别州 + Comex Stat 贸易趋势</li><li>ANVISA 美妆合规门槛查询</li></ul>
            ${rmbProCta}
          </article>
        </div>
        ${rmbClaimBox}
      </div>
    </section>` : '';

  const partnerBanner = safeBrand
    ? `<div id="partner-banner" class="partner-banner"><div class="wrap">${escapeHtml(copy.partnerPrefix)} <strong id="partner-brand-text">${escapeHtml(safeBrand)}</strong> &times; Brazil Trade Intel</div></div>`
    : `<div id="partner-banner" class="partner-banner hidden"><div class="wrap">${escapeHtml(copy.partnerPrefix)} <strong id="partner-brand-text"></strong> &times; Brazil Trade Intel</div></div>`;
  const scriptConfig = { ...copy.script, shareCopied: copy.shareCopied, staleHint: copy.staleHint };

  const presets = locale === 'cn'
    ? [
        { label: '$15 轻小件 (RTS 免关税)', fob: 15, freight: 4, uf: 'SP', ch: 'shopee_br', price: 199, regime: 'compare' },
        { label: '$52 跨过 $50 悬崖', fob: 52, freight: 6, uf: 'SP', ch: 'shopee_br', price: 540, regime: 'compare' },
        { label: '$220 正式报关对比', fob: 220, freight: 25, uf: 'PA', ch: 'mercadolivre', price: 2490, regime: 'compare' },
        { label: 'Shopee R$85 佣金跳档', fob: 25, freight: 5, uf: 'PA', ch: 'shopee_br', price: 85, regime: 'compare' },
      ]
    : locale === 'pt'
      ? [
          { label: '$15 RTS (0% II)', fob: 15, freight: 4, uf: 'SP', ch: 'shopee_br', price: 199, regime: 'compare' },
          { label: '$52 Degrau US$50', fob: 52, freight: 6, uf: 'SP', ch: 'shopee_br', price: 540, regime: 'compare' },
          { label: '$220 Importação Formal', fob: 220, freight: 25, uf: 'PA', ch: 'mercadolivre', price: 2490, regime: 'compare' },
          { label: 'Shopee R$85 Degrau', fob: 25, freight: 5, uf: 'PA', ch: 'shopee_br', price: 85, regime: 'compare' },
        ]
      : [
          { label: '$15 RTS (0% II)', fob: 15, freight: 4, uf: 'SP', ch: 'shopee_br', price: 199, regime: 'compare' },
          { label: '$52 Over $50 Cliff', fob: 52, freight: 6, uf: 'SP', ch: 'shopee_br', price: 540, regime: 'compare' },
          { label: '$220 Formal Import', fob: 220, freight: 25, uf: 'PA', ch: 'mercadolivre', price: 2490, regime: 'compare' },
          { label: 'Shopee R$85 Cliff', fob: 25, freight: 5, uf: 'PA', ch: 'shopee_br', price: 85, regime: 'compare' },
        ];
  const presetButtons = presets.map((p, idx) => `
            <button type="button" class="preset-btn${idx === 0 ? ' active' : ''}" data-preset-fob="${p.fob}" data-preset-freight="${p.freight}" data-preset-uf="${p.uf}" data-preset-ch="${p.ch}" data-preset-price="${p.price}" data-preset-regime="${p.regime}">${escapeHtml(p.label)}</button>`).join('');

  const regimeShortLabels = locale === 'cn'
    ? { compare: '自动对比', remessa_conforme: 'RTS 包邮', formal_import: '一般贸易', domestic_brl: '本土仓' }
    : locale === 'pt'
      ? { compare: 'Comparar', remessa_conforme: 'RTS', formal_import: 'Formal', domestic_brl: 'Nacional' }
      : { compare: 'Compare', remessa_conforme: 'RTS', formal_import: 'Formal', domestic_brl: 'Domestic' };

  return `<!doctype html>
<html lang="${escapeHtml(copy.htmlLang)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#f4f2ec" />
  <title>${escapeHtml(og.title)}</title>
  <meta name="description" content="${escapeHtml(og.description)}" />
  <meta property="og:title" content="${escapeHtml(og.title)}" />
  <meta property="og:description" content="${escapeHtml(og.description)}" />
  <meta property="og:type" content="website" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${escapeHtml(og.title)}" />
  <meta name="twitter:description" content="${escapeHtml(og.description)}" />
  <link rel="alternate" hreflang="en" href="/" />
  <link rel="alternate" hreflang="pt-BR" href="/pt" />
  <link rel="alternate" hreflang="zh-CN" href="/cn" />
  ${FONT_LINKS_HTML}
  <link rel="icon" href="data:image/svg+xml,${encodeURIComponent(BRAND_MARK_SVG.replace('class="brand-mark" ', 'xmlns="http://www.w3.org/2000/svg" '))}" />
  ${THEME_INIT_SCRIPT}
  <style>${BASE_CSS}${PAGE_CSS}</style>
</head>
<body>
  ${partnerBanner}
  <header class="topbar">
    <div class="wrap nav">
      <a class="brand" href="${homeHref}" aria-label="Brazil Trade Intel home">
        ${BRAND_MARK_SVG}
        <span class="brand-copy">Brazil Trade Intel<small>${locale === 'cn' ? '巴西跨境算价引擎' : locale === 'pt' ? 'Custo Landed 2026' : '2026 Brazil Tax Engine'}</small></span>
      </a>
      <nav class="nav-links" aria-label="Primary navigation">
        <a href="#calculator">${escapeHtml(copy.navCalc)}</a>
        <a href="#marketplaces">${escapeHtml(copy.cliffEyebrow)}</a>
        <a href="#api">${escapeHtml(copy.navApi)}</a>
        <a href="${sheetsHref}">${escapeHtml(copy.navSheets)}</a>
        <a href="${pricingHref}">${escapeHtml(copy.navPricing)}</a>
      </nav>
      <div class="nav-controls">
        <span class="lang-switch" aria-label="Language">
          <a href="/" class="${locale === 'en' ? 'active-lang' : ''}" hreflang="en">EN</a>
          <a href="/pt" class="${locale === 'pt' ? 'active-lang' : ''}" hreflang="pt-BR">PT</a>
          <a href="/cn" class="${locale === 'cn' ? 'active-lang' : ''}" hreflang="zh-CN">中文</a>
        </span>
        ${THEME_TOGGLE_HTML}
      </div>
      <a class="nav-cta" href="${pricingHref}">${escapeHtml(copy.ctaPricing)}</a>
    </div>
  </header>

  <main id="top">
    <div class="concourse-strip" aria-label="Live engine telemetry">
      <div class="wrap strip-row">
        <div class="strip-cells">
          <span class="strip-cell flap-cell"><span>${locale === 'cn' ? '税法' : locale === 'pt' ? 'Lei' : 'Rule'}</span><b>${locale === 'cn' ? '2026 巴西新税法' : 'Lei 15.502/2026'}</b></span>
          <span class="strip-cell flap-cell warn"><span>${locale === 'cn' ? '免税线' : locale === 'pt' ? 'Degrau' : 'RTS Cliff'}</span><b>USD 50</b></span>
          <span class="strip-cell flap-cell"><span>${locale === 'cn' ? '覆盖' : locale === 'pt' ? 'Cobertura' : 'Coverage'}</span><b>${locale === 'cn' ? '27 州 · 4 大平台' : locale === 'pt' ? '27 UFs · 4 Canais' : '27 UFs · 4 Channels'}</b></span>
          <span class="strip-cell flap-cell"><span>${locale === 'cn' ? '汇率' : locale === 'pt' ? 'Câmbio' : 'FX'}</span><b>${locale === 'pt' ? '5,68' : '5.68'}</b></span>
        </div>
        <span class="lamp" id="board-status-lamp">${locale === 'cn' ? '实时可用' : locale === 'pt' ? 'Ao vivo' : 'Live'}</span>
      </div>
    </div>

    <section class="hero">
      <div class="wrap">
        <div class="hero-head">
          <div>
            <h1>${escapeHtml(copy.heroTitle)}</h1>
            <p>${escapeHtml(copy.heroLead)}</p>
          </div>
          <div class="hero-meta">
            <div class="hero-actions">
              <a class="button primary" href="${sheetsHref}">${escapeHtml(copy.ctaSheets)}</a>
              <a class="button secondary" href="#api">${escapeHtml(copy.navApi)}</a>
            </div>
          </div>
        </div>

        <section class="calculator" id="calculator" aria-labelledby="calc-title">
          <div class="calc-top">
            <div class="calc-top-title">
              <h2 id="calc-title">${escapeHtml(copy.calcTitle)}</h2>
              <p class="mono">${escapeHtml(copy.calcLead)}</p>
            </div>
            <span class="lamp" id="cliff-lamp">RTS · FORMAL · 27 UFS</span>
          </div>
          <div class="preset-bar" role="group" aria-label="SKU quick presets">
            <span class="preset-label">${locale === 'cn' ? '快捷场景' : locale === 'pt' ? 'Cenários' : 'Presets'}:</span>
            ${presetButtons}
          </div>
          <div class="calc-grid">
            <form class="calc-form" id="demo-form" data-affiliate-ref="${escapeHtml(safeRef)}" data-brand="${escapeHtml(safeBrand)}">
              <fieldset>
                <legend>${escapeHtml(copy.lblRegime)}</legend>
                <div class="regime-switches" role="group" aria-label="${escapeHtml(copy.lblRegime)}">
                  <button type="button" class="regime-sw" data-regime="compare" aria-pressed="true">${escapeHtml(regimeShortLabels.compare)}</button>
                  <button type="button" class="regime-sw" data-regime="remessa_conforme" aria-pressed="false">${escapeHtml(regimeShortLabels.remessa_conforme)}</button>
                  <button type="button" class="regime-sw" data-regime="formal_import" aria-pressed="false">${escapeHtml(regimeShortLabels.formal_import)}</button>
                  <button type="button" class="regime-sw" data-regime="domestic_brl" aria-pressed="false">${escapeHtml(regimeShortLabels.domestic_brl)}</button>
                </div>
                <div class="cliff-scrubber import-field">
                  <div class="scrubber-head">
                    <span>${locale === 'cn' ? '拖动试探 $50 免税线' : locale === 'pt' ? 'Arraste sobre o degrau de US$50' : 'Drag across the $50 cliff'}</span>
                    <strong id="scrubber-val">$${initialFob}</strong>
                  </div>
                  <div class="scrubber-track">
                    <input id="fob-slider" type="range" min="5" max="120" step="1" value="${Math.min(120, Math.max(5, Math.round(initialFob)))}" aria-label="${escapeHtml(copy.lblFob)}" />
                    <span class="scrubber-notch" aria-hidden="true">$50</span>
                  </div>
                </div>
                <div class="field-grid">
                  <div class="field full sr-only"><label for="regime">${escapeHtml(copy.lblRegime)}</label><select id="regime" name="regime"><option value="compare" selected>${escapeHtml(copy.optCompare)}</option><option value="remessa_conforme">${escapeHtml(copy.optRts)}</option><option value="formal_import">${escapeHtml(copy.optFormal)}</option><option value="domestic_brl">${escapeHtml(copy.optDomestic)}</option></select></div>
                  <div class="field import-field"><label for="fobUsd">${escapeHtml(copy.lblFob)}</label><input id="fobUsd" name="fobUsd" type="number" min="0.01" max="1000000" step="0.01" inputmode="decimal" aria-describedby="hint-fob" value="${initialFob}" required><span id="hint-fob" class="hint">${locale === 'cn' ? '商品采购价' : locale === 'pt' ? 'Valor do produto' : 'Product cost'}</span></div>
                  <div class="field import-field"><label for="freightUsd">${escapeHtml(copy.lblFreight)}</label><input id="freightUsd" name="freightUsd" type="number" min="0" max="500000" step="0.01" inputmode="decimal" aria-describedby="hint-freight" value="${initialFreight}" required><span id="hint-freight" class="hint">${locale === 'cn' ? '国际头程运费' : locale === 'pt' ? 'Frete internacional' : 'International shipping'}</span></div>
                  <div class="field domestic-field hidden"><label for="unitCostBrl">${escapeHtml(copy.lblUnitCostBrl)}</label><input id="unitCostBrl" name="unitCostBrl" type="number" min="0.01" max="5000000" step="0.01" inputmode="decimal" value="80"><span class="hint">${locale === 'cn' ? '本地采购价' : locale === 'pt' ? 'Custo local' : 'Local unit cost'}</span></div>
                  <div class="field domestic-field hidden"><label for="localFreightBrl">${escapeHtml(copy.lblLocalFreightBrl)}</label><input id="localFreightBrl" name="localFreightBrl" type="number" min="0" max="500000" step="0.01" inputmode="decimal" value="5"><span class="hint">${locale === 'cn' ? '打包与本地运费' : locale === 'pt' ? 'Embalagem e envio' : 'Packing & local shipping'}</span></div>
                  <div class="field full domestic-field hidden"><label for="domesticTaxPct">${escapeHtml(copy.lblDomesticTaxPct)}</label><input id="domesticTaxPct" name="domesticTaxPct" type="number" min="0" max="45" step="0.1" inputmode="decimal" value="6"><span class="hint">${locale === 'cn' ? '常见 4%–14%' : locale === 'pt' ? 'Comum 4%–14%' : 'Typical 4%–14%'}</span></div>
                  <div class="field"><label for="destinationUf">${escapeHtml(copy.lblUf)}</label><select id="destinationUf" name="destinationUf" required>${ufOptions}</select></div>
                  <div class="field"><label for="channel">${escapeHtml(copy.lblChannel)}</label><select id="channel" name="channel" required>${channelOptions}</select></div>
                  <div class="field full"><label for="retailPriceBrl">${escapeHtml(copy.lblPrice)}</label><input id="retailPriceBrl" name="retailPriceBrl" type="number" min="0.01" max="1000000" step="0.01" inputmode="decimal" aria-describedby="hint-price" value="${initialPrice}" required><span id="hint-price" class="hint">${locale === 'cn' ? '前台销售价（用于算利润与跳档预警）' : locale === 'pt' ? 'Preço no anúncio (margem e degraus)' : 'Listing price (for margin & fee cliffs)'}</span></div>
                </div>
              </fieldset>
              <div class="calc-actions">
                <button class="button primary" type="submit" id="calc-submit">${escapeHtml(copy.btnCalc)}</button>
                <button class="button secondary" type="button" id="copy-share-btn">${escapeHtml(copy.btnShare)}</button>
                <span id="share-status" class="share-status" aria-live="polite"></span>
              </div>
              <div class="status" id="calc-error" role="alert"></div>
              <div class="paywall-card hidden" id="paywall-card" role="region" aria-live="polite">
                <h4>${locale === 'cn' ? '今日 5 次免费试算已用完' : locale === 'pt' ? 'Limite diário de 5 cálculos grátis atingido' : 'Daily limit of 5 free calculations reached'}</h4>
                <p>${locale === 'cn' ? '$19 一次性解锁 1,000 次（永不过期）— 无需写代码，网页计算器 + Google Sheets 表格 + API 通用。' : locale === 'pt' ? 'Desbloqueie 1.000 cálculos por US$ 19 (sem expirar) — sem código, válido na calculadora web, Google Sheets e API.' : 'Unlock 1,000 runs for $19 one-time (never expires) — no coding needed, works in this web calculator, Google Sheets, and API.'}</p>
                <div class="paywall-row">
                  <input id="paywall-email" type="email" placeholder="${locale === 'cn' ? '输入接收通行证 Key 的邮箱' : locale === 'pt' ? 'Seu e-mail para receber a chave' : 'Email to receive your pass key'}" autocomplete="email" autocorrect="off" autocapitalize="none" spellcheck="false" />
                  <button type="button" class="button primary" id="paywall-buy-btn">${locale === 'cn' ? '解锁 1,000 次 · $19' : locale === 'pt' ? 'Desbloquear 1.000 · $19' : 'Unlock 1,000 runs · $19'}</button>
                </div>
                <div class="paywall-status" id="paywall-status" aria-live="polite"></div>
              </div>
              <div class="web-key-bar" id="web-key-bar">
                <div class="web-key-toggle">
                  <span id="web-key-state">${locale === 'cn' ? '免费试算：5 次/天（免注册）' : locale === 'pt' ? 'Grátis: 5 cálculos/dia (sem cadastro)' : 'Free demo: 5 runs/day (no sign-up)'}</span>
                  <button type="button" class="web-key-link" id="web-key-toggle-btn">${locale === 'cn' ? '已有通行证 Key？粘贴解锁' : locale === 'pt' ? 'Já tem uma chave? Desbloquear' : 'Have a pass key? Unlock'}</button>
                </div>
                <div class="web-key-form hidden" id="web-key-form">
                  <input id="web-key-input" type="password" placeholder="bti_live_..." autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
                  <button type="button" class="button secondary" id="web-key-save-btn">${locale === 'cn' ? '启用 Key' : locale === 'pt' ? 'Ativar' : 'Activate'}</button>
                </div>
              </div>
              <div class="calc-note"><span class="mono">${escapeHtml(copy.rateNote)}</span><span>USD/BRL ${locale === 'pt' ? 'R$ 5,68' : 'R$ 5.68'} / USD</span></div>
            </form>

            <section class="calc-result" id="calc-results" aria-live="polite" aria-label="${escapeHtml(copy.resLandedLabel)}">
              <div class="result-kicker"><strong>${locale === 'cn' ? '实时测算结果' : locale === 'pt' ? 'Resultado ao vivo' : 'Live readout'}</strong><span id="result-freshness">${locale === 'cn' ? '参考汇率 R$ 5.68 / USD' : locale === 'pt' ? 'Câmbio ref. R$ 5,68 / USD' : 'Ref. FX R$ 5.68 / USD'}</span></div>
              <div class="result-lead">
                <div class="recommend readout-tile"><small>${escapeHtml(copy.resRegimeLabel)}</small><strong id="res-regime">${escapeHtml(ssrRegime)}</strong><p id="res-savings">${escapeHtml(ssrSavings)}</p></div>
                <div class="active-cost readout-tile"><small>${escapeHtml(copy.resLandedLabel)}</small><strong id="res-landed-usd">${escapeHtml(ssrLandedUsd)}</strong><span id="res-landed-brl">${escapeHtml(ssrLandedBrl)}</span></div>
              </div>
              <div class="metric-grid">
                <div class="metric readout-tile"><small>${escapeHtml(copy.resMarginLabel)}</small><strong id="res-margin"${ssrMarginCls}>${escapeHtml(ssrMargin)}</strong><span>${escapeHtml(copy.resProfitPlaceholder)}</span></div>
                <div class="metric readout-tile"><small>${locale === 'cn' ? '净利润' : locale === 'pt' ? 'Lucro líquido' : 'Net profit'}</small><strong id="res-profit">${escapeHtml(ssrProfit)}</strong><span id="res-profit-sub">${escapeHtml(ssrProfitSub)}</span></div>
                <div class="metric readout-tile"><small>${escapeHtml(copy.resBreakEvenLabel)}</small><strong id="res-breakeven">${escapeHtml(ssrBreakEven)}</strong><span id="res-fees">${escapeHtml(ssrFees)}</span></div>
              </div>
              <div class="compare" aria-label="${escapeHtml(copy.resCompareLabel)}">
                <div class="compare-head"><span>${escapeHtml(copy.thRegime)}</span><span>${escapeHtml(copy.thTotalTaxes)}</span><span>${escapeHtml(copy.thLanded)}</span></div>
                <div id="res-compare"></div>
                <div class="legend"><span><i class="seg-goods"></i>${escapeHtml(copy.script.goodsLegend)}</span><span><i class="seg-tax"></i>${escapeHtml(copy.script.taxLegend)}</span></div>
              </div>
              <div id="res-warnings"></div>
              <details class="breakdown">
                <summary>${escapeHtml(copy.resBreakdown)}</summary>
                <div class="table-scroll" tabindex="0" role="region" aria-label="${escapeHtml(copy.resBreakdown)}"><table class="regime-table" aria-label="${escapeHtml(copy.resBreakdown)}"><thead><tr><th>${escapeHtml(copy.thRegime)}</th><th class="num">II</th><th class="num">ICMS</th><th class="num">${escapeHtml(copy.thTotalTaxes)}</th><th class="num">${escapeHtml(copy.thLanded)}</th></tr></thead><tbody id="res-table-body"><tr><td colspan="5">${escapeHtml(copy.script.calculating)}</td></tr></tbody></table></div>
              </details>
            </section>
          </div>
        </section>
      </div>
    </section>

    <section class="signal-strip" aria-label="Coverage"><div class="wrap signal-grid">${signals}</div></section>

    <section class="section" id="marketplaces">
      <div class="wrap">
        <span id="fee-cliffs" class="anchor-target" aria-hidden="true"></span>
        <div class="section-heading"><h2>${escapeHtml(copy.cliffTitle)}</h2><p>${escapeHtml(copy.cliffLead)}</p></div>
        <div class="departure-board" role="region" aria-label="${escapeHtml(copy.cliffTitle)}">
          <div class="board-cols" aria-hidden="true"><span>CODE</span><span>CHANNEL</span><span>FEE CLIFFS</span><span>2026 RULE</span></div>
          <div class="board-row"><span class="board-code flap-cell">SH</span><strong class="board-channel">Shopee Brasil</strong><span class="board-tiers">R$80 · R$100 · R$200</span><span class="board-note">${escapeHtml(copy.cliffNotes.shopee_br)}</span></div>
          <div class="board-row"><span class="board-code flap-cell">ML</span><strong class="board-channel">Mercado Livre</strong><span class="board-tiers">R$79 FREE-SHIP CLIFF</span><span class="board-note">${escapeHtml(copy.cliffNotes.mercadolivre)}</span></div>
          <div class="board-row"><span class="board-code flap-cell">TK</span><strong class="board-channel">TikTok Shop BR</strong><span class="board-tiers">R$50 TIER BOUNDARY</span><span class="board-note">${escapeHtml(copy.cliffNotes.tiktok_shop_br)}</span></div>
          <div class="board-row"><span class="board-code flap-cell">AM</span><strong class="board-channel">Amazon Brasil</strong><span class="board-tiers">R$79 FULFILLMENT CLIFF</span><span class="board-note">${escapeHtml(copy.cliffNotes.amazon_br)}</span></div>
        </div>
        <div class="cliff-ladder">
          <div class="ladder-heading"><h3>${escapeHtml(copy.cliffEyebrow)}</h3><span class="mono">${escapeHtml(copy.lblPrice)}</span></div>
          <div class="ladder-head" aria-hidden="true"><span></span><div class="track-scale">${scaleTicks}</div><span></span></div>
          <div class="ladder">${ladderRows}</div>
        </div>
      </div>
    </section>

    <section class="section" id="surfaces">
      <div class="wrap">
        <div class="section-heading"><h2>${escapeHtml(copy.surfacesTitle)}</h2></div>
        <div class="surface-board">${surfaceCards}</div>
      </div>
    </section>

    <section class="integration" id="api">
      <span id="quickstart" class="anchor-target" aria-hidden="true"></span>
      <div class="wrap integration-grid">
        <div>
          <div class="section-heading"><h2>${escapeHtml(copy.quickTitle)}</h2><p>${escapeHtml(copy.quickLead)}</p></div>
          <ul class="integration-list">
            <li><code>POST /v1/demo/landed-cost</code><span>${escapeHtml(copy.calcLead)}</span></li>
            <li><code>POST /v1/landed-cost</code><span>REST with x-api-key or Bearer</span></li>
            <li><code>POST /mcp</code><span>Streamable JSON-RPC 2.0</span></li>
            <li><span class="integration-code"><code>POST /v1/checkout</code><span aria-hidden="true"> · </span><code>POST /v1/cn/checkout</code></span><span>USD and RMB checkout</span></li>
            <li><code>POST /v1/cn/claim</code><span>Idempotent RMB key claim</span></li>
          </ul>
        </div>
        <div>
          <div class="tabs" role="tablist" aria-label="Integration examples">
            <button class="tab" id="tab-curl" type="button" role="tab" data-tab="curl" aria-selected="true" tabindex="0">REST / curl</button>
            <button class="tab" id="tab-mcp" type="button" role="tab" data-tab="mcp" aria-selected="false" tabindex="-1">MCP / JSON-RPC</button>
            <button class="tab" id="tab-sheets" type="button" role="tab" data-tab="sheets" aria-selected="false" tabindex="-1">Sheets / Feishu</button>
          </div>
          <div class="code-panel" id="code-curl" role="tabpanel" aria-labelledby="tab-curl" tabindex="0"><div class="code-toolbar"><span>POST https://br.acity.me/v1/landed-cost</span><button type="button" data-copy-code="curl">Copy code</button></div><pre><code>curl -sS -X POST https://br.acity.me/v1/landed-cost \\
  -H "content-type: application/json" \\
  -H "x-api-key: $BTI_API_KEY" \\
  -d '{
    "fobUsd": ${initialFob},
    "freightUsd": ${initialFreight},
    "destinationUf": "${initialUf}",
    "regime": "compare",
    "channel": "${initialChannel}",
    "retailPriceBrl": ${initialPrice}
  }'</code></pre></div>
          <div class="code-panel" id="code-mcp" role="tabpanel" aria-labelledby="tab-mcp" hidden><div class="code-toolbar"><span>POST https://br.acity.me/mcp</span><button type="button" data-copy-code="mcp">Copy code</button></div><pre><code>curl -sS -X POST https://br.acity.me/mcp \\
  -H "content-type: application/json" \\
  -H "x-api-key: $BTI_API_KEY" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": { "name": "calculate_brazil_landed_cost", "arguments": { "fobUsd": ${initialFob}, "freightUsd": ${initialFreight}, "destinationUf": "${initialUf}", "channel": "${initialChannel}", "retailPriceBrl": ${initialPrice} } }
  }'</code></pre></div>
          <div class="code-panel" id="code-sheets" role="tabpanel" aria-labelledby="tab-sheets" hidden><div class="code-toolbar"><span>GET /sheets</span><button type="button" data-copy-code="sheets">Copy code</button></div><pre><code>1. Open https://br.acity.me/sheets
2. Add the Apps Script once
3. Use =BR_LANDED_COST(${initialFob}, ${initialFreight}, "${initialUf}", "${initialChannel}", ${initialPrice})</code></pre></div>
        </div>
      </div>
    </section>

    ${rmbSection}

    <section class="pricing" id="pricing">
      <div class="wrap">
        <div class="section-heading"><h2>${escapeHtml(copy.pricingTitle)}</h2><p>${escapeHtml(copy.pricingLead)}</p></div>
        <div class="pricing-grid">${pricingCards}</div>
        <p class="pricing-foot"><a href="${PARTNERS_URL}" target="_blank" rel="noopener">${escapeHtml(copy.partnerProgram)} <span aria-hidden="true">→</span></a></p>
      </div>
    </section>

    <section class="section closing"><div class="wrap"><h2 class="display">${escapeHtml(copy.closingTitle)}</h2><p>${escapeHtml(copy.closingLead)}</p><div class="hero-actions"><a class="button secondary" href="${sheetsHref}">${escapeHtml(copy.ctaSheets)}</a><a class="button primary" href="${pricingHref}">${escapeHtml(copy.ctaPricing)} <span aria-hidden="true">→</span></a></div></div></section>
  </main>

  <footer class="footer">
    <div class="wrap">
      <div class="footer-top">
        <div><a class="brand" href="${homeHref}">${BRAND_MARK_SVG}<span class="brand-copy">Brazil Trade Intel<small>developer API + MCP server</small></span></a><p>${escapeHtml(copy.footerTagline)}</p></div>
        <nav class="footer-links" aria-label="Footer">
          <a href="/sheets">/sheets</a><a href="/pt">/pt</a><a href="/cn">/cn</a><a href="/pt/calculadora-remessa-conforme-2026">Remessa Conforme 2026</a><a href="/cn/remessa-conforme-50-usd">50 美元新税法</a><a href="/pt/icms/sp">ICMS SP (27 UFs)</a><a href="${APIFY_URL}" target="_blank" rel="noopener">Apify PPE</a><a href="${PARTNERS_URL}" target="_blank" rel="noopener">Partners (25%)</a><a href="${GITHUB_URL}" target="_blank" rel="noopener">GitHub</a><a href="/llms.txt">/llms.txt</a><a href="/openapi.json">/openapi.json</a><a href="/v1/healthz">/v1/healthz</a>
        </nav>
      </div>
      <p class="disclaimer">${escapeHtml(copy.compliance)}</p>
    </div>
  </footer>

  <script>
    (function () {
      var T = ${jsonForScript(scriptConfig)};
      var params = new URLSearchParams(window.location.search);
      var form = document.getElementById('demo-form');
      var affiliateRef = (params.get('ref') || form.getAttribute('data-affiliate-ref') || '').trim().slice(0, 64);
      var brandParam = (params.get('brand') || '').trim().slice(0, 40);
      var $ = function (id) { return document.getElementById(id); };
      function fill(tpl, vars) { return tpl.replace(/\\{(\\w+)\\}/g, function (_, k) { return vars[k] === undefined ? '' : String(vars[k]); }); }

      // White-label brand is rendered via textContent only (XSS-safe).
      if (brandParam) {
        var banner = $('partner-banner');
        var brandText = $('partner-brand-text');
        if (banner && brandText) {
          brandText.textContent = brandParam;
          banner.classList.remove('hidden');
        }
      }

      var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
      function activateTab(tab, moveFocus) {
        var target = tab.getAttribute('data-tab');
        tabs.forEach(function (t) {
          var active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
          t.setAttribute('tabindex', active ? '0' : '-1');
        });
        document.querySelectorAll('.code-panel').forEach(function (panel) {
          var isActive = panel.id === 'code-' + target;
          panel.hidden = !isActive;
          if (isActive) panel.setAttribute('tabindex', '0');
          else panel.removeAttribute('tabindex');
        });
        if (moveFocus) tab.focus();
      }
      tabs.forEach(function (tab, idx) {
        tab.addEventListener('click', function () { activateTab(tab, false); });
        tab.addEventListener('keydown', function (ev) {
          var nextIdx = -1;
          if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
          else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
          else if (ev.key === 'Home') nextIdx = 0;
          else if (ev.key === 'End') nextIdx = tabs.length - 1;
          if (nextIdx >= 0) { ev.preventDefault(); activateTab(tabs[nextIdx], true); }
        });
      });

      document.querySelectorAll('[data-copy-code]').forEach(function (button) {
        button.addEventListener('click', async function () {
          var panel = $('code-' + button.getAttribute('data-copy-code'));
          var value = panel ? panel.textContent : '';
          try { await navigator.clipboard.writeText(value); button.textContent = 'Copied'; setTimeout(function () { button.textContent = 'Copy code'; }, 1200); } catch (e) { button.textContent = 'Copy code'; }
        });
      });

      function fmtUsd(v) { return typeof v === 'number' ? '$' + v.toFixed(2) : '—'; }
      function fmtBrl(v) { return typeof v === 'number' ? 'R$ ' + v.toFixed(2) : '—'; }
      function fmtPct(v) { return typeof v === 'number' ? v.toFixed(1) + '%' : '—'; }
      function el(tag, cls, text) {
        var node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
      }

      function setRow(tbody, label, ii, icms, taxes, landed) {
        var tr = document.createElement('tr');
        [label, ii, icms, taxes, landed].forEach(function (val, idx) {
          tr.appendChild(el('td', idx > 0 ? 'num mono' : '', val));
        });
        tbody.appendChild(tr);
      }

      function barRow(name, result, maxLanded, isBest, isAlt) {
        var row = el('div', 'compare-row' + (isBest ? ' recommended' : '') + (isAlt ? ' alt' : ''));
        var label = el('strong', '', (isBest ? '✓ ' : '') + name);
        if (isBest) label.title = T.best;
        row.appendChild(label);
        if (result) {
          var wrap = el('div', 'compare-bar-wrap');
          var track = el('div', 'compare-track');
          var goodsVal = Math.max(0, result.landedCostUsd - result.totalTaxesUsd);
          var goodsPct = Math.min(100, (goodsVal / maxLanded) * 100);
          var taxPct = Math.min(100 - goodsPct, (result.totalTaxesUsd / maxLanded) * 100);
          var segGoods = el('span', 'compare-goods');
          segGoods.style.width = goodsPct.toFixed(1) + '%';
          var segTax = el('span', 'compare-tax');
          segTax.style.width = taxPct.toFixed(1) + '%';
          track.appendChild(segGoods);
          track.appendChild(segTax);
          wrap.appendChild(track);
          wrap.appendChild(el('span', 'compare-tax-amt', '+' + fmtUsd(result.totalTaxesUsd)));
          row.appendChild(wrap);
          row.appendChild(el('span', 'num', fmtUsd(result.landedCostUsd)));
        } else {
          row.appendChild(el('span', 'num', T.ineligible));
          row.appendChild(el('span', 'num', '—'));
        }
        return row;
      }

      function updateLadder(channel, priceBrl) {
        document.querySelectorAll('.your-price').forEach(function (m) {
          var show = m.getAttribute('data-channel') === channel && priceBrl > 0;
          m.classList.toggle('hidden', !show);
          if (!show) return;
          var pct = Math.min(100, (priceBrl / ${CLIFF_SCALE_MAX_BRL}) * 100);
          m.style.left = pct.toFixed(2) + '%';
          m.firstChild.textContent = T.yourPrice + ' R$' + (priceBrl % 1 ? priceBrl.toFixed(2) : priceBrl.toFixed(0)) + (priceBrl > ${CLIFF_SCALE_MAX_BRL} ? ' →' : '');
        });
      }

      function buildShareUrl() {
        var u = new URL(window.location.href);
        u.search = '';
        u.hash = '';
        u.searchParams.set('fob', $('fobUsd').value);
        u.searchParams.set('freight', $('freightUsd').value);
        u.searchParams.set('uf', $('destinationUf').value);
        u.searchParams.set('ch', $('channel').value);
        u.searchParams.set('price', $('retailPriceBrl').value);
        if (affiliateRef) u.searchParams.set('ref', affiliateRef);
        if (brandParam) u.searchParams.set('brand', brandParam);
        return u.toString();
      }

      $('copy-share-btn').addEventListener('click', function () {
        var shareUrl = buildShareUrl();
        var statusEl = $('share-status');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(function () { statusEl.textContent = T.shareCopied; }).catch(function () { statusEl.textContent = shareUrl; });
        } else statusEl.textContent = shareUrl;
      });

      var out = $('calc-results');
      var hasResult = false;
      var fobSlider = $('fob-slider');
      var scrubberVal = $('scrubber-val');
      var cliffLamp = $('cliff-lamp');
      var regimeBtns = Array.prototype.slice.call(document.querySelectorAll('.regime-sw'));
      var presetBtns = Array.prototype.slice.call(document.querySelectorAll('.preset-btn'));
      var flapTiles = Array.prototype.slice.call(document.querySelectorAll('#calc-results .readout-tile'));
      var sliderTimer = null;

      function triggerFlapFlip() {
        flapTiles.forEach(function (tile) {
          tile.classList.remove('flap-flip');
          void tile.offsetWidth;
          tile.classList.add('flap-flip');
        });
      }

      function syncScrubber() {
        if (!fobSlider || !scrubberVal) return;
        var v = Number($('fobUsd').value);
        if (!Number.isFinite(v)) return;
        fobSlider.value = String(Math.min(120, Math.max(5, Math.round(v))));
        scrubberVal.textContent = '$' + (v % 1 ? v.toFixed(2) : v.toFixed(0));
      }

      function syncRegimeFields() {
        var val = $('regime').value;
        var isDom = val === 'domestic_brl';
        document.querySelectorAll('.import-field').forEach(function (n) { n.classList.toggle('hidden', isDom); });
        document.querySelectorAll('.domestic-field').forEach(function (n) { n.classList.toggle('hidden', !isDom); });
        $('fobUsd').required = !isDom;
        $('freightUsd').required = !isDom;
        $('unitCostBrl').required = isDom;
        $('localFreightBrl').required = isDom;
        $('domesticTaxPct').required = isDom;
        regimeBtns.forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.getAttribute('data-regime') === val));
        });
      }
      $('regime').addEventListener('change', syncRegimeFields);
      regimeBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          $('regime').value = btn.getAttribute('data-regime');
          syncRegimeFields();
          runDemoCalculation();
        });
      });
      presetBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          presetBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
          $('regime').value = btn.getAttribute('data-preset-regime') || 'compare';
          $('fobUsd').value = btn.getAttribute('data-preset-fob') || '15';
          $('freightUsd').value = btn.getAttribute('data-preset-freight') || '4';
          $('destinationUf').value = btn.getAttribute('data-preset-uf') || 'SP';
          $('channel').value = btn.getAttribute('data-preset-ch') || 'shopee_br';
          $('retailPriceBrl').value = btn.getAttribute('data-preset-price') || '199';
          syncRegimeFields();
          syncScrubber();
          runDemoCalculation();
        });
      });
      if (fobSlider) {
        fobSlider.addEventListener('input', function () {
          $('fobUsd').value = fobSlider.value;
          syncScrubber();
          presetBtns.forEach(function (b) { b.classList.remove('active'); });
          clearTimeout(sliderTimer);
          sliderTimer = setTimeout(runDemoCalculation, 180);
        });
        fobSlider.addEventListener('change', function () {
          clearTimeout(sliderTimer);
          runDemoCalculation();
        });
      }
      $('fobUsd').addEventListener('input', syncScrubber);
      syncRegimeFields();
      syncScrubber();

      form.addEventListener('input', function () {
        if (!hasResult) return;
        out.classList.add('is-stale');
        $('share-status').textContent = T.staleHint;
        $('share-status').className = 'share-status stale-hint';
      });

      async function runDemoCalculation() {
        var errEl = $('calc-error');
        var btn = $('calc-submit');
        errEl.textContent = '';
        btn.disabled = true;
        out.classList.add('is-loading');
        var selectedRegime = $('regime').value;
        var payload = selectedRegime === 'domestic_brl'
          ? {
              regime: 'domestic_brl',
              unitCostBrl: Number($('unitCostBrl').value),
              localFreightBrl: Number($('localFreightBrl').value),
              domesticTaxPct: Number($('domesticTaxPct').value),
              destinationUf: $('destinationUf').value,
              channel: $('channel').value,
              retailPriceBrl: Number($('retailPriceBrl').value)
            }
          : {
              fobUsd: Number($('fobUsd').value),
              freightUsd: Number($('freightUsd').value),
              destinationUf: $('destinationUf').value,
              regime: selectedRegime,
              channel: $('channel').value,
              retailPriceBrl: Number($('retailPriceBrl').value)
            };

        try {
          var savedKey = '';
          try { savedKey = (localStorage.getItem('bti_web_api_key') || '').trim(); } catch (e) {}
          var endpoint = savedKey ? '/v1/landed-cost' : '/v1/demo/landed-cost';
          var reqHeaders = { 'content-type': 'application/json' };
          if (savedKey) reqHeaders['x-api-key'] = savedKey;
          var res = await fetch(endpoint, { method: 'POST', headers: reqHeaders, body: JSON.stringify(payload) });
          var data = await res.json();
          var paywallCard = $('paywall-card');
          if (!res.ok) {
            if (res.status === 429 && !savedKey) {
              errEl.textContent = '';
              if (paywallCard) paywallCard.classList.remove('hidden');
              return;
            }
            if ((res.status === 401 || res.status === 403) && savedKey) {
              errEl.textContent = ${locale === 'cn' ? "'通行证 Key 无效或已失效，请重新粘贴或清除后使用免费试算。'" : locale === 'pt' ? "'Chave inválida ou revogada. Verifique ou limpe para usar o modo grátis.'" : "'Pass key is invalid or revoked. Re-enter or clear it to use the free demo.'"};
              if ($('web-key-form')) $('web-key-form').classList.remove('hidden');
              return;
            }
            errEl.textContent = (res.status === 429 && data.error === 'demo_daily_limit_reached')
              ? (data.message || T.rateLimited)
              : (res.status === 429 ? T.rateLimited : (data.message || data.error || fill(T.requestFailed, { status: res.status })));
            return;
          }
          if (paywallCard) paywallCard.classList.add('hidden');
          var remHdr = res.headers.get('X-Credits-Remaining');
          if (savedKey && remHdr !== null) {
            syncWebKeyUi(Number(remHdr));
          }
          var lc = data.landedCost;
          var mp = lc.marketplaces && lc.marketplaces[0] ? lc.marketplaces[0] : null;
          var isDomestic = lc.recommendedRegime === 'domestic_brl' && !!lc.domesticBrl;
          var isRts = lc.recommendedRegime === 'remessa_conforme' && !!(lc.remessaConforme && lc.remessaConforme.eligible);
          var activeIcms = isRts ? lc.remessaConforme.icmsRatePct : (lc.formalImport ? lc.formalImport.icmsRatePct : lc.stateReference.internalIcmsPct);
          if (isDomestic) {
            $('res-regime').textContent = T.domesticName;
            $('res-savings').textContent = fill(T.domesticNote, { uf: lc.destinationUf, pct: lc.domesticBrl.domesticTaxPct });
            $('res-landed-usd').textContent = fmtBrl(lc.activeLandedCostBrl);
            $('res-landed-brl').textContent = fmtUsd(lc.activeLandedCostUsd) + ' · FX ' + lc.usdBrlRate.toFixed(2);
          } else {
            $('res-regime').textContent = isRts ? T.rtsName : T.formalName;
            $('res-savings').textContent = typeof lc.savingsUsd === 'number' ? fill(T.saves, { x: fmtUsd(lc.savingsUsd) }) : fill(isRts ? T.rtsIcmsNote : T.formalIcmsNote, { uf: lc.destinationUf, pct: activeIcms });
            $('res-landed-usd').textContent = fmtUsd(lc.activeLandedCostUsd);
            $('res-landed-brl').textContent = fmtBrl(lc.activeLandedCostBrl) + ' · FX ' + lc.usdBrlRate.toFixed(2);
          }

          var marginEl = $('res-margin');
          marginEl.classList.remove('pos', 'neg');
          if (mp) {
            marginEl.textContent = fmtPct(mp.netMarginPct);
            marginEl.classList.add(mp.netMarginPct >= 0 ? 'pos' : 'neg');
            $('res-profit').textContent = fmtBrl(mp.netProfitBrl);
            var profitSubEl = $('res-profit-sub');
            if (profitSubEl) profitSubEl.textContent = (${locale === 'cn' ? "'约 '" : "'≈ '"}) + fmtUsd(mp.netProfitUsd) + (${locale === 'cn' ? "' / 件'" : locale === 'pt' ? "' / un.'" : "' / unit'"});
            $('res-breakeven').textContent = fmtBrl(mp.breakEvenRetailPriceBrl);
            var feeText = mp.commissionPct + '% + ' + fmtBrl(mp.fixedFeeBrl) + ' ' + T.fixedFee;
            if (typeof mp.shippingProgramFeeBrl === 'number' && mp.shippingProgramFeeBrl > 0) feeText += ' + ' + fmtBrl(mp.shippingProgramFeeBrl) + ' ' + T.shippingFee;
            if (typeof mp.domesticTaxPct === 'number' && mp.domesticTaxPct > 0) feeText += ' + ' + mp.domesticTaxPct + '% Simples';
            $('res-fees').textContent = feeText;
          }

          var rts = lc.remessaConforme && lc.remessaConforme.eligible ? lc.remessaConforme : null;
          var formal = lc.formalImport || null;
          var maxLanded = Math.max(rts ? rts.landedCostUsd : 0, formal ? formal.landedCostUsd : 0, isDomestic ? lc.activeLandedCostUsd : 0) || 1;
          var compare = $('res-compare');
          compare.textContent = '';
          if (isDomestic) {
            var domTaxUsd = mp && typeof mp.domesticTaxBrl === 'number' ? mp.domesticTaxBrl / lc.usdBrlRate : 0;
            compare.appendChild(barRow(T.domesticName, { landedCostUsd: lc.activeLandedCostUsd + domTaxUsd, totalTaxesUsd: domTaxUsd }, lc.activeLandedCostUsd + domTaxUsd || 1, true, false));
          } else {
            if (lc.remessaConforme) compare.appendChild(barRow(T.rtsName, rts, maxLanded, isRts && !!formal, false));
            if (formal) compare.appendChild(barRow(T.formalName, formal, maxLanded, !isRts && !!lc.remessaConforme, true));
          }

          var tbody = $('res-table-body');
          tbody.textContent = '';
          if (isDomestic) {
            setRow(tbody, T.domesticName, 'R$ 0.00', (lc.domesticBrl.domesticTaxPct + '% Simples'), (mp && typeof mp.domesticTaxBrl === 'number' ? fmtBrl(mp.domesticTaxBrl) : 'R$ 0.00'), fmtBrl(lc.activeLandedCostBrl));
          }
          if (lc.remessaConforme) {
            var r = lc.remessaConforme;
            if (r.eligible) setRow(tbody, T.rtsName, fmtUsd(r.iiUsd), fmtUsd(r.icmsUsd) + ' (' + r.icmsRatePct + '%)', fmtUsd(r.totalTaxesUsd), fmtUsd(r.landedCostUsd));
            else setRow(tbody, T.rtsName, T.ineligible, T.rtsCap, '—', '—');
          }
          if (formal) setRow(tbody, T.formalName, fmtUsd(formal.iiUsd), fmtUsd(formal.icmsUsd) + ' (' + formal.icmsRatePct + '%)', fmtUsd(formal.totalTaxesUsd), fmtUsd(formal.landedCostUsd));

          var warnContainer = $('res-warnings');
          warnContainer.textContent = '';
          var warnings = (mp && Array.isArray(mp.cliffWarnings)) ? mp.cliffWarnings : [];
          warnings.forEach(function (w) { warnContainer.appendChild(el('div', 'warning-box', w.message)); });
          if (mp && warnings.length === 0) warnContainer.appendChild(el('div', 'ok-box', T.noCliff));
          if (cliffLamp) {
            cliffLamp.classList.remove('amber', 'red');
            if (mp && mp.netMarginPct < 0) {
              cliffLamp.classList.add('red');
              cliffLamp.textContent = 'MARGIN LOSS · ' + fmtPct(mp.netMarginPct);
            } else if (warnings.length > 0 || (!isDomestic && (payload.fobUsd + payload.freightUsd) > 50)) {
              cliffLamp.classList.add('amber');
              cliffLamp.textContent = warnings.length > 0 ? 'CLIFF ALERT (' + warnings.length + ')' : 'OVER $50 RTS CLIFF';
            } else {
              cliffLamp.textContent = 'ON TIME · ' + lc.destinationUf + ' ' + activeIcms + '% ICMS';
            }
          }
          if (hasResult) triggerFlapFlip();
          updateLadder(payload.channel, payload.retailPriceBrl);
          hasResult = true;
          out.classList.remove('is-stale');
          if ($('share-status').classList.contains('stale-hint')) { $('share-status').textContent = ''; $('share-status').className = 'share-status'; }
        } catch (e) {
          errEl.textContent = T.networkError;
        } finally {
          btn.disabled = false;
          out.classList.remove('is-loading');
        }
      }

      var KEY_STORAGE = 'bti_web_api_key';
      function getSavedKey() {
        try { return (localStorage.getItem(KEY_STORAGE) || '').trim(); } catch (e) { return ''; }
      }
      function syncWebKeyUi(creditsRemaining) {
        var stateEl = $('web-key-state');
        var toggleBtn = $('web-key-toggle-btn');
        var k = getSavedKey();
        if (!stateEl || !toggleBtn) return;
        if (k) {
          var suffix = typeof creditsRemaining === 'number' && !isNaN(creditsRemaining)
            ? (${locale === 'cn' ? "' · 剩余 ' + creditsRemaining + ' 次'" : locale === 'pt' ? "' · ' + creditsRemaining + ' créditos'" : "' · ' + creditsRemaining + ' credits left'"})
            : '';
          stateEl.innerHTML = '<span class="web-key-badge">' + (${locale === 'cn' ? "'通行证已解锁'" : locale === 'pt' ? "'Chave ativa'" : "'Pass key active'"}) + suffix + '</span>';
          toggleBtn.textContent = ${locale === 'cn' ? "'更换 / 清除 Key'" : locale === 'pt' ? "'Alterar / limpar chave'" : "'Change / clear key'"};
        } else {
          stateEl.textContent = ${locale === 'cn' ? "'免费试算：5 次/天（免注册）'" : locale === 'pt' ? "'Grátis: 5 cálculos/dia (sem cadastro)'" : "'Free demo: 5 runs/day (no sign-up)'"};
          toggleBtn.textContent = ${locale === 'cn' ? "'已有通行证 Key？粘贴解锁'" : locale === 'pt' ? "'Já tem uma chave? Desbloquear'" : "'Have a pass key? Unlock'"};
        }
      }
      (function initWebKeyControls() {
        var urlParams = new URLSearchParams(window.location.search);
        var urlKey = (urlParams.get('key') || '').trim();
        if (urlKey && urlKey.indexOf('bti_') === 0) {
          try { localStorage.setItem(KEY_STORAGE, urlKey); } catch (e) {}
          urlParams.delete('key');
          var qs = urlParams.toString();
          window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
        }
        syncWebKeyUi();
        var toggleBtn = $('web-key-toggle-btn');
        var keyForm = $('web-key-form');
        var keyInput = $('web-key-input');
        var saveBtn = $('web-key-save-btn');
        if (toggleBtn && keyForm) {
          toggleBtn.addEventListener('click', function () {
            if (getSavedKey() && keyForm.classList.contains('hidden')) {
              if (keyInput) keyInput.value = '';
            }
            keyForm.classList.toggle('hidden');
            if (!keyForm.classList.contains('hidden') && keyInput) keyInput.focus();
          });
        }
        if (saveBtn && keyInput) {
          saveBtn.addEventListener('click', function () {
            var val = keyInput.value.trim();
            try {
              if (val) localStorage.setItem(KEY_STORAGE, val);
              else localStorage.removeItem(KEY_STORAGE);
            } catch (e) {}
            if (keyForm) keyForm.classList.add('hidden');
            if ($('paywall-card')) $('paywall-card').classList.add('hidden');
            syncWebKeyUi();
            runDemoCalculation();
          });
        }
        var pwBuyBtn = $('paywall-buy-btn');
        var pwEmail = $('paywall-email');
        var pwStatus = $('paywall-status');
        if (pwBuyBtn && pwEmail && pwStatus) {
          pwBuyBtn.addEventListener('click', async function () {
            var email = pwEmail.value.trim();
            if (!email || !pwEmail.checkValidity()) {
              pwStatus.textContent = ${locale === 'cn' ? "'请先输入有效邮箱，用于接收通行证 Key。'" : locale === 'pt' ? "'Digite um e-mail válido para receber sua chave.'" : "'Enter a valid email address to receive your pass key.'"};
              pwEmail.focus();
              return;
            }
            pwBuyBtn.disabled = true;
            pwStatus.textContent = T.checkoutCreating;
            try {
              var p = { planCode: 'starter_credits', email: email };
              if (affiliateRef) p.ref = affiliateRef;
              var r = await fetch('/v1/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) });
              var d = await r.json();
              if (!r.ok) { pwStatus.textContent = d.message || d.error || fill(T.checkoutUnavailable, { status: r.status }); return; }
              if (d.checkoutUrl) { pwStatus.textContent = fill(T.checkoutRedirect, { mode: d.mode }); window.location.href = d.checkoutUrl; }
            } catch (e) { pwStatus.textContent = T.checkoutNetwork; } finally { pwBuyBtn.disabled = false; }
          });
        }
      })();

      form.addEventListener('submit', function (ev) { ev.preventDefault(); runDemoCalculation(); });

      document.querySelectorAll('.checkout-form').forEach(function (checkoutForm) {
        checkoutForm.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          var planCode = checkoutForm.getAttribute('data-plan-code');
          var emailInput = checkoutForm.querySelector('input[name="email"]');
          var statusEl = checkoutForm.querySelector('.checkout-status');
          var btn = checkoutForm.querySelector('button[type="submit"]');
          statusEl.textContent = T.checkoutCreating;
          btn.disabled = true;
          try {
            var checkoutPayload = { planCode: planCode, email: emailInput.value.trim() };
            if (affiliateRef) checkoutPayload.ref = affiliateRef;
            var res = await fetch('/v1/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(checkoutPayload) });
            var data = await res.json();
            if (!res.ok) { statusEl.textContent = data.message || data.error || fill(T.checkoutUnavailable, { status: res.status }); return; }
            if (data.checkoutUrl) { statusEl.textContent = fill(T.checkoutRedirect, { mode: data.mode }); window.location.href = data.checkoutUrl; }
          } catch (e) { statusEl.textContent = T.checkoutNetwork; } finally { btn.disabled = false; }
        });
      });

      document.querySelectorAll('.cn-checkout-form').forEach(function (cnForm) {
        cnForm.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          var sku = cnForm.getAttribute('data-cn-sku');
          var emailInput = cnForm.querySelector('input[name="email"]');
          var statusEl = cnForm.querySelector('.checkout-status');
          var btn = cnForm.querySelector('button[type="submit"]');
          statusEl.textContent = '正在创建面包多微信/支付宝订单…';
          btn.disabled = true;
          try {
            var res = await fetch('/v1/cn/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sku: sku, email: emailInput.value.trim() }) });
            var data = await res.json();
            if (!res.ok) { statusEl.textContent = data.message || data.error || '暂时无法创建订单（HTTP ' + res.status + '）'; return; }
            if (data.checkoutUrl) { statusEl.textContent = '正在跳转面包多微信/支付宝收银台…'; window.location.href = data.checkoutUrl; }
          } catch (e) { statusEl.textContent = '网络异常，请稍后重试。'; } finally { btn.disabled = false; }
        });
      });

      var claimForm = document.getElementById('cn-claim-form');
      if (claimForm) {
        claimForm.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          var orderId = claimForm.querySelector('input[name="orderId"]').value.trim();
          var email = claimForm.querySelector('input[name="email"]').value.trim();
          var statusEl = document.getElementById('cn-claim-status');
          var btn = claimForm.querySelector('button[type="submit"]');
          statusEl.textContent = '正在向面包多核验订单…';
          btn.disabled = true;
          try {
            var res = await fetch('/v1/cn/claim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId: orderId, email: email }) });
            var data = await res.json();
            if (!res.ok) { statusEl.textContent = data.message || data.error || '核验失败（HTTP ' + res.status + '）'; return; }
            statusEl.textContent = data.idempotent ? '该订单已发卡，剩余额度 ' + data.creditsRemaining + ' 次（请查收邮箱）。' : '核验成功！API Key（' + (data.keyPrefix || '') + '…）已发送至您的邮箱，当前额度 ' + data.creditsRemaining + ' 次。';
          } catch (e) { statusEl.textContent = '网络异常，请稍后重试。'; } finally { btn.disabled = false; }
        });
      }

      runDemoCalculation();
    })();
  </script>
  ${THEME_TOGGLE_SCRIPT}
</body>
</html>`;
}
export function renderLlmsTxt(baseUrl = 'https://br.acity.me'): string {
  const origin = baseUrl.replace(/\/+$/, '');
  return `# Brazil Trade Intel

> Zero-PII REST API and Streamable JSON-RPC 2.0 MCP server for 2026 Brazil cross-border landed cost, cascading import taxes, 27-UF ICMS/DIFAL, BCB PTAX FX, CEP routing, MDIC Comex Stat NCM trends, and ANVISA cosmetics barrier checks.

## Pricing (USD via Creem.io, RMB via MianbaoduoPay)
- **Starter Credits** (\`starter_credits\`): $19 one-time — 1,000 credits (never expires) | RMB: \`cn_starter_5k\` ¥139
- **Pro Monthly** (\`pro_monthly\`): $49/month — 10,000 credits/month | RMB: \`cn_pro_25k\` ¥349
- **Scale Monthly** (\`scale_monthly\`): $149/month — 50,000 credits/month
- **Apify Store Pay-Per-Event (PPE) & Standby MCP**: https://apify.com/jimmer_intel/brazil-trade-intel ($0.004 core / $0.001 CEP / $0.002 Comex Stat / $0.002 ANVISA)
- **Glama Router Storefront (Pay-Per-Call MCP)**: https://glama.ai/router/sellers/brazil-trade-intel
- **Official MCP Registry**: \`io.github.jimmer-code/brazil-trade-intel\` (https://registry.modelcontextprotocol.io)
- **Partner Program (25% Lifetime + 5% Tier-2)**: https://affiliates.creem.io/join/brazil-trade-partners
- **Open-Source Repository**: https://github.com/jimmer-code/brazil-trade-intel

## Companion AI Agent & MCP Tools
- **OR-Tools Optimizer**: https://apify.com/jimmer_intel/or-tools-optimizer — Deterministic Google OR-Tools CP-SAT 3D carton packing & $50 PO parcel splitting for Remessa Conforme (zero LLM hallucination).
- **Global Macro Brief Intel**: https://apify.com/jimmer_intel/global-macro-brief-intel — 28 maritime chokepoints, macro calendar & structured geopolitical brief for AI agents.

## Coverage (2026)
- **Remessa Conforme (RTS, Lei 15.502/2026 eff. 2026-05-12)**: <= USD 50 (0% II), > USD 50 to USD 3,000 (60% II minus USD 30 deduction), > USD 3,000 cap detection with formal import fallback.
- **27 Brazilian UFs**: Modal internal ICMS (17%–23%), 2026 Remessa Conforme ICMS (including Pará PA at 19%), interstate ICMS (4% imported, 7%/12% domestic), and DIFAL spread.
- **Formal Import Cascading Tax**: II, IPI on (CIF + II), PIS/COFINS, Siscomex allocation, and ICMS "por dentro".
- **Marketplace Fee Cliffs**: Shopee Brasil (R$80 / R$100 / R$200 fixed-fee jumps), Mercado Livre Brasil (R$79 mandatory free shipping), TikTok Shop Brasil (R$50 tier shift + 6% Shipping Program cap R$50), and Amazon Brasil (R$79 fulfillment cliff).
- **Live Official Connectors** (paid API keys): BCB SGS PTAX + Frankfurter USD/CNY cross-rate, BrasilAPI v2 / ViaCEP routing, MDIC Comex Stat NCM monthly trade trends, ANVISA open CSV cosmetics barrier checks.

## Endpoints
- \`GET ${origin}/\` — Developer landing page (EN), pricing, and interactive calculator (supports \`?fob=&freight=&uf=&ch=&price=&ref=&brand=\`)
- \`GET ${origin}/pt\` — Brazilian Portuguese landing page
- \`GET ${origin}/cn\` — Simplified Chinese landing page (with RMB pricing)
- \`GET ${origin}/sheets\` — Free Google Sheets & Feishu/Lark formula setup guide (10 free calls/mo)
- \`GET ${origin}/llms.txt\` (alias \`/ai.txt\`) — Machine-readable summary for AI agents & search
- \`GET ${origin}/.well-known/agent-card.json\` (alias \`/.well-known/agent.json\`) — A2A Agent Card discovery document
- \`GET ${origin}/.well-known/mcp.json\` (alias \`/.well-known/mcp\`) — MCP Streamable HTTP discovery manifest
- \`GET ${origin}/.well-known/pricing\` (alias \`/.well-known/monetization\`) — Machine-readable USD / pay-per-call pricing JSON
- \`GET ${origin}/openapi.json\` — OpenAPI 3.1.0 specification
- \`GET ${origin}/v1/healthz\` — Public liveness/DB status (\`{ status, version, dbOk, uptimeSec }\`)
- \`GET ${origin}/v1/admin/stats\` — Aggregate non-PII billing stats (Bearer \`ADMIN_TOKEN\` required)
- \`POST ${origin}/v1/demo/landed-cost\` — Metered deterministic demo (5 free/day/IP, scrapers disabled)
- \`POST ${origin}/v1/sheets/calc\` — Google Sheets & Feishu calculation endpoint (10 free/mo per SHA-256 email hash, or paid \`apiKey\`)
- \`POST ${origin}/v1/landed-cost\` — Authenticated landed-cost & trade intel API (\`x-api-key\` or \`Authorization: Bearer\`; debits \`billableEvents\` credits; returns \`X-Credits-Remaining\`)
- \`POST ${origin}/mcp\` — Streamable JSON-RPC 2.0 MCP server (\`initialize\`, \`tools/list\`, \`tools/call\` for \`calculate_brazil_landed_cost\` and \`get_brazil_trade_intel\`)
- \`POST ${origin}/v1/checkout\` — Creates a Creem.io checkout session in USD (passes optional \`ref\` as \`metadata.affiliate_ref\`)
- \`POST ${origin}/v1/cn/checkout\` — Creates a MianbaoduoPay RMB checkout URL (WeChat Pay / Alipay) for \`cn_starter_5k\` or \`cn_pro_25k\`
- \`POST ${origin}/v1/cn/claim\` — Verifies a paid MianbaoduoPay order ID and idempotently issues & emails the API key
- \`POST ${origin}/webhooks/creem\` — HMAC-SHA256 verified, idempotent Creem.io billing webhook
- \`POST ${origin}/webhooks/mianbaoduo\` — Verified, idempotent MianbaoduoPay RMB billing webhook

## Compliance
Official public Brazil trade & tax reference API; no PII, no personal data resale. API keys are stored strictly as SHA-256 hashes and are never logged or returned in webhook responses.
`;
}

export function renderOpenApiSpec(baseUrl = 'https://br.acity.me'): Record<string, unknown> {
  const origin = baseUrl.replace(/\/+$/, '');
  return {
    openapi: '3.1.0',
    info: {
      title: 'Brazil Trade Intel API',
      version: '0.1.0',
      description: 'Official public Brazil trade & tax reference API; no PII, no personal data resale.',
    },
    servers: [{ url: origin }],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'x-api-key',
          description: 'API key minted via Creem.io or MianbaoduoPay checkout (format: bti_live_<32-hex>).',
        },
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Pass the same bti_live_ API key as a Bearer token.',
        },
      },
      schemas: {
        LandedCostRequest: {
          type: 'object',
          properties: {
            fobUsd: { type: 'number', minimum: 0.01, maximum: 1000000, description: 'Required for import regimes (compare, remessa_conforme, formal_import).' },
            freightUsd: { type: 'number', minimum: 0, maximum: 500000, default: 0 },
            insuranceUsd: { type: 'number', minimum: 0, maximum: 100000, default: 0 },
            unitCostBrl: { type: 'number', minimum: 0.01, maximum: 5000000, description: 'Required when regime is domestic_brl (Brazil domestic seller cost in BRL).' },
            localFreightBrl: { type: 'number', minimum: 0, maximum: 500000, default: 0 },
            domesticTaxPct: { type: 'number', minimum: 0, maximum: 45, default: 6, description: 'Simples Nacional / domestic revenue tax % for domestic_brl.' },
            destinationUf: { type: 'string', enum: [...BRAZIL_UF_CODES], default: 'SP' },
            originUf: { type: 'string', enum: [...BRAZIL_UF_CODES] },
            cep: { type: 'string', description: '8-digit Brazilian CEP (resolved via BrasilAPI v2 / ViaCEP on paid endpoint).' },
            regime: { type: 'string', enum: ['remessa_conforme', 'formal_import', 'compare', 'domestic_brl'], default: 'compare' },
            usdBrlRate: { type: 'number', minimum: 1, maximum: 20 },
            ncmChapter: { type: 'string', pattern: '^\\d{4}$' },
            productKeyword: { type: 'string', minLength: 2, maxLength: 80 },
            channel: { type: 'string', enum: ['tiktok_shop_br', 'mercadolivre', 'shopee_br', 'amazon_br'] },
            retailPriceBrl: { type: 'number', minimum: 0.01, maximum: 1000000 },
            targetMarginPct: { type: 'number', minimum: 0, exclusiveMaximum: 95 },
          },
        },
        CheckoutRequest: {
          type: 'object',
          required: ['planCode', 'email'],
          properties: {
            planCode: { type: 'string', enum: PLAN_LIST.map(p => p.code) },
            email: { type: 'string', format: 'email' },
            successUrl: { type: 'string', format: 'uri' },
            ref: { type: 'string', maxLength: 64 },
          },
        },
        CnCheckoutRequest: {
          type: 'object',
          required: ['sku', 'email'],
          properties: {
            sku: { type: 'string', enum: ['cn_starter_5k', 'cn_pro_25k'] },
            email: { type: 'string', format: 'email' },
          },
        },
        CnClaimRequest: {
          type: 'object',
          required: ['orderId', 'email'],
          properties: {
            orderId: { type: 'string', minLength: 4, maxLength: 128 },
            email: { type: 'string', format: 'email' },
          },
        },
        SheetsCalcRequest: {
          type: 'object',
          required: ['fobUsd'],
          properties: {
            email: { type: 'string', format: 'email' },
            apiKey: { type: 'string' },
            fobUsd: { type: 'number', minimum: 0.01 },
            freightUsd: { type: 'number', minimum: 0, default: 0 },
            uf: { type: 'string', enum: [...BRAZIL_UF_CODES], default: 'SP' },
            channel: { type: 'string', enum: ['tiktok_shop_br', 'mercadolivre', 'shopee_br', 'amazon_br'] },
            retailPriceBrl: { type: 'number', minimum: 0.01 },
          },
        },
        JsonRpcRequest: {
          type: 'object',
          required: ['jsonrpc', 'method'],
          properties: {
            jsonrpc: { type: 'string', const: '2.0' },
            id: { oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'null' }] },
            method: { type: 'string', enum: ['initialize', 'tools/list', 'tools/call', 'ping', 'notifications/initialized'] },
            params: { type: 'object' },
          },
        },
      },
    },
    paths: {
      '/v1/healthz': {
        get: {
          summary: 'Public liveness and DB connectivity status',
          responses: {
            '200': {
              description: 'Healthy response ({ status, version, dbOk, uptimeSec })',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
          },
        },
      },
      '/v1/admin/stats': {
        get: {
          summary: 'Aggregate non-PII billing stats (Bearer ADMIN_TOKEN required; 404 when unset)',
          security: [{ BearerAuth: [] }],
          responses: {
            '200': { description: 'Aggregate billing stats' },
            '401': { description: 'Missing or invalid admin bearer token' },
            '404': { description: 'ADMIN_TOKEN is not configured' },
          },
        },
      },
      '/v1/demo/landed-cost': {
        post: {
          summary: 'Rate-limited public landed-cost calculator demo (15 req/min/IP, external connectors disabled)',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LandedCostRequest' } },
            },
          },
          responses: {
            '200': {
              description: 'Deterministic landed-cost evaluation using reference FX',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '400': { description: 'Validation error' },
            '429': { description: 'Rate limit exceeded (15 req/min/IP)' },
          },
        },
      },
      '/v1/sheets/calc': {
        post: {
          summary: 'Google Sheets & Feishu calculation endpoint (10 free/mo per SHA-256 email hash, or paid API key)',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/SheetsCalcRequest' } },
            },
          },
          responses: {
            '200': { description: 'Calculation result or quotaReached cellMessage' },
            '400': { description: 'Validation error' },
            '401': { description: 'Missing email/apiKey or invalid apiKey' },
            '429': { description: 'Rate limit exceeded (20 req/min/IP)' },
          },
        },
      },
      '/v1/landed-cost': {
        post: {
          summary: 'Calculate Brazil landed cost, taxes, marketplace cliffs, and optional live trade intel',
          security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/LandedCostRequest' } },
            },
          },
          responses: {
            '200': {
              description: 'Evaluation result',
              headers: {
                'X-Credits-Remaining': {
                  schema: { type: 'integer' },
                  description: 'Remaining credit balance after this request',
                },
              },
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '400': { description: 'Validation error (no credits charged)' },
            '401': { description: 'Missing or invalid API key' },
            '402': { description: 'Insufficient credits' },
            '403': { description: 'API key revoked' },
          },
        },
      },
      '/v1/checkout': {
        post: {
          summary: 'Create a Creem.io USD checkout session',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CheckoutRequest' } },
            },
          },
          responses: {
            '200': {
              description: 'Checkout session URL and metadata',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      checkoutUrl: { type: 'string', format: 'uri' },
                      checkoutId: { type: 'string' },
                      mode: { type: 'string', enum: ['test', 'live'] },
                      planCode: { type: 'string', enum: PLAN_LIST.map(p => p.code) },
                    },
                  },
                },
              },
            },
            '400': { description: 'Invalid planCode or email' },
            '503': { description: 'Creem billing is not configured' },
          },
        },
      },
      '/v1/cn/checkout': {
        post: {
          summary: 'Create a MianbaoduoPay RMB checkout URL (WeChat Pay / Alipay)',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CnCheckoutRequest' } },
            },
          },
          responses: {
            '200': { description: 'RMB checkout URL and SKU metadata' },
            '400': { description: 'Invalid sku or email' },
            '429': { description: 'Rate limit exceeded' },
            '503': { description: 'MianbaoduoPay billing is not configured' },
          },
        },
      },
      '/v1/cn/claim': {
        post: {
          summary: 'Verify a paid MianbaoduoPay order ID and idempotently issue & email the API key',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CnClaimRequest' } },
            },
          },
          responses: {
            '200': { description: 'Order verified and API key delivered (idempotent)' },
            '400': { description: 'Invalid orderId or email' },
            '402': { description: 'Order not paid or refunded' },
            '429': { description: 'Rate limit exceeded' },
            '503': { description: 'MianbaoduoPay billing is not configured' },
          },
        },
      },
      '/mcp': {
        post: {
          summary: 'Streamable JSON-RPC 2.0 MCP endpoint',
          description: 'initialize and tools/list are open for discovery. tools/call requires an API key and atomically debits credits.',
          security: [{}, { ApiKeyAuth: [] }, { BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/JsonRpcRequest' } },
            },
          },
          responses: {
            '200': {
              description: 'JSON-RPC 2.0 response',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '401': { description: 'Missing or invalid API key for tools/call' },
            '402': { description: 'Insufficient credits for tools/call' },
            '403': { description: 'Revoked API key for tools/call' },
          },
        },
      },
    },
  };
}
