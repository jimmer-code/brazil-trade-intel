import { sanitizeAffiliateRef } from '../billing/creem.ts';
import { PLAN_LIST } from '../billing/plans.ts';
import { DEFAULT_USD_BRL_FALLBACK, evaluateLandedCost, parseLandedCostRequest } from '../tax-engine.ts';
import { BRAZIL_UF_CODES, type BrazilUfCode, type MarketplaceChannel } from '../types.ts';
import { BASE_CSS, BRAND_MARK_SVG, escapeHtml } from './theme.ts';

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
  lblUf: string;
  lblRegime: string;
  lblChannel: string;
  lblPrice: string;
  optCompare: string;
  optRts: string;
  optFormal: string;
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
    heroLead: 'Remessa Conforme vs. formal import, ICMS “por dentro” for all 27 UFs, live BCB PTAX FX, and the Shopee / Mercado Livre / TikTok Shop / Amazon fee cliffs — in one API call, one MCP tool, or one spreadsheet formula.',
    ctaTry: 'Try the live calculator',
    ctaPricing: 'Get an API key',
    ctaSheets: 'Free Google Sheets formula',
    navCalc: 'Calculator',
    navPricing: 'Pricing',
    navSheets: 'Sheets',
    navApi: 'API & MCP',
    trust: [
      { kpi: '27', title: 'Brazilian UFs', desc: 'Modal ICMS, 2026 RTS rates (PA 19%) and interstate DIFAL.' },
      { kpi: '4', title: 'Marketplace fee engines', desc: 'Shopee R$80/100/200, Mercado Livre & Amazon R$79, TikTok R$50.' },
      { kpi: '2', title: 'Interfaces', desc: 'REST + JSON-RPC 2.0 MCP for backends and AI agents.' },
      { kpi: '0', title: 'PII stored', desc: 'API keys and emails are kept only as SHA-256 hashes.' },
    ],
    calcTitle: 'Landed-cost diagnosis',
    calcLead: 'Live demo of POST /v1/demo/landed-cost',
    lblFob: 'FOB value (USD)',
    lblFreight: 'Freight (USD)',
    lblUf: 'State (UF)',
    lblRegime: 'Tax regime',
    lblChannel: 'Marketplace',
    lblPrice: 'Retail price (BRL)',
    optCompare: 'Compare RTS vs. Formal',
    optRts: 'Remessa Conforme (RTS)',
    optFormal: 'Formal Import',
    btnCalc: 'Calculate landed cost',
    btnShare: 'Copy Shareable Diagnosis Link',
    shareCopied: 'Shareable link copied!',
    staleHint: 'Inputs changed — recalculate to update.',
    rateNote: 'Rate limit: 15 req/min per IP',
    fxNote: 'Demo uses the reference USD/BRL rate (R$ 5.68). Paid keys use live BCB PTAX, CEP routing, Comex Stat & ANVISA checks.',
    resRegimeLabel: 'Recommended regime',
    resSavingsPlaceholder: 'Submit to compare RTS vs. formal',
    resLandedLabel: 'Active landed cost',
    resCompareLabel: 'Landed cost by regime',
    resMarginLabel: 'Net margin',
    resProfitPlaceholder: 'Net profit after fees',
    resBreakEvenLabel: 'Break-even price',
    resFeesPlaceholder: 'Includes commission & fixed fee',
    resBreakdown: 'Full tax breakdown',
    thRegime: 'Regime',
    thTotalTaxes: 'Total taxes',
    thLanded: 'Landed USD',
    cliffEyebrow: 'Fee cliffs',
    cliffTitle: 'Every marketplace has a price cliff. Find it before your margin does.',
    cliffLead: 'Fixed fees and shipping obligations jump at specific BRL price points. Every calculation checks your price against them and tells you when R$79.90 beats R$80.',
    cliffNotes: {
      shopee_br: 'Fixed fee R$4.50 → R$16 → R$20 → R$26 per item',
      mercadolivre: 'Mercado Envios free shipping mandatory from R$79',
      amazon_br: 'Fulfillment fee cliff at R$79',
      tiktok_shop_br: 'Tier shift at R$50; 6% Shipping Program capped at R$50',
    },
    surfacesEyebrow: 'Wherever you price',
    surfacesTitle: 'Use it in a spreadsheet, a backend, or an AI agent.',
    surfaces: [
      { tag: 'Free', title: 'Google Sheets & Feishu', desc: 'Paste one Apps Script and type =BR_LANDED_COST() in any cell. 10 free SKUs a month, no card.', cta: 'Get the free formula', href: '/sheets' },
      { tag: 'REST · MCP', title: 'API & MCP server', desc: 'POST /v1/landed-cost from your ERP, or call calculate_brazil_landed_cost from any MCP client.', cta: 'See the two-line setup', href: '#quickstart' },
      { tag: 'PPE', title: 'Apify Store & MCP Registry', desc: 'Pay per event on Apify ($0.004 per core call), or install io.github.jimmer-code/brazil-trade-intel from the Official MCP Registry.', cta: 'Open on Apify', href: APIFY_URL, external: true },
    ],
    pricingEyebrow: 'Pricing',
    pricingTitle: 'Simple USD credit pricing',
    pricingLead: 'Instant automated key issuance via Creem.io checkout & HMAC-verified webhooks. Zero lock-in.',
    buyPrefix: 'Buy',
    mostPopular: 'Most popular',
    oneTime: 'one-time',
    perMonth: '/mo',
    emailLabel: 'Work email for',
    partnerProgram: 'Agencies & forwarders: earn 25% lifetime with the partner program',
    quickEyebrow: 'API & MCP',
    quickTitle: 'Integrate in two lines',
    quickLead: 'Authenticate with x-api-key or Authorization: Bearer. Every paid call returns X-Credits-Remaining.',
    closingTitle: 'Price your next Brazil SKU in the next minute.',
    closingLead: 'Start free in Google Sheets, or get an API key and wire it into your stack today.',
    footerTagline: 'Landed-cost, tax and marketplace-fee engine for selling into Brazil. Developer API & MCP server.',
    compliance: 'Official public Brazil trade & tax reference API; no PII, no personal data resale.',
    partnerPrefix: 'Powered for',
    script: {
      rtsName: 'Remessa Conforme',
      formalName: 'Formal Import',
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
    heroLead: 'Remessa Conforme vs. importação formal, ICMS “por dentro” nas 27 UFs (PA 19%), câmbio PTAX BCB e os degraus de taxa de Shopee, Mercado Livre, TikTok Shop e Amazon — numa chamada de API, numa ferramenta MCP ou numa fórmula de planilha.',
    ctaTry: 'Testar a calculadora',
    ctaPricing: 'Obter chave de API',
    ctaSheets: 'Fórmula grátis no Google Sheets',
    navCalc: 'Calculadora',
    navPricing: 'Planos',
    navSheets: 'Sheets',
    navApi: 'API & MCP',
    trust: [
      { kpi: '27', title: 'UFs cobertas', desc: 'ICMS modal 2026, alíquota RTS (PA 19%), interestadual e DIFAL.' },
      { kpi: '4', title: 'Marketplaces BR', desc: 'Degraus Shopee R$80/100/200, Mercado Livre e Amazon R$79, TikTok R$50.' },
      { kpi: '10', title: 'SKUs grátis/mês', desc: 'Fórmula no Google Sheets e Feishu, sem cartão.' },
      { kpi: '0', title: 'Dados pessoais', desc: 'Chaves e e-mails guardados só como hash SHA-256.' },
    ],
    calcTitle: 'Diagnóstico de custo landed',
    calcLead: 'Demo ao vivo de POST /v1/demo/landed-cost',
    lblFob: 'Valor FOB (USD)',
    lblFreight: 'Frete (USD)',
    lblUf: 'UF destino',
    lblRegime: 'Regime tributário',
    lblChannel: 'Marketplace',
    lblPrice: 'Preço de venda (BRL)',
    optCompare: 'Comparar RTS vs. Formal',
    optRts: 'Remessa Conforme (RTS)',
    optFormal: 'Importação Formal',
    btnCalc: 'Calcular custo landed',
    btnShare: 'Copiar link do diagnóstico',
    shareCopied: 'Link copiado!',
    staleHint: 'Dados alterados — recalcule para atualizar.',
    rateNote: 'Limite: 15 req/min por IP',
    fxNote: 'A demo usa câmbio de referência USD/BRL R$ 5,68. Chaves pagas consultam PTAX BCB ao vivo, CEP, Comex Stat e ANVISA.',
    resRegimeLabel: 'Regime recomendado',
    resSavingsPlaceholder: 'Envie para comparar RTS vs. formal',
    resLandedLabel: 'Custo landed ativo',
    resCompareLabel: 'Custo landed por regime',
    resMarginLabel: 'Margem líquida',
    resProfitPlaceholder: 'Lucro líquido após taxas',
    resBreakEvenLabel: 'Preço break-even',
    resFeesPlaceholder: 'Inclui comissão e taxa fixa',
    resBreakdown: 'Detalhamento de impostos',
    thRegime: 'Regime',
    thTotalTaxes: 'Total impostos',
    thLanded: 'Landed USD',
    cliffEyebrow: 'Degraus de taxa',
    cliffTitle: 'Todo marketplace tem um degrau de preço. Encontre-o antes da sua margem.',
    cliffLead: 'Taxas fixas e frete obrigatório mudam em preços exatos em reais. Cada cálculo confere seu preço com esses degraus e avisa quando R$79,90 rende mais que R$80.',
    cliffNotes: {
      shopee_br: 'Taxa fixa R$4,50 → R$16 → R$20 → R$26 por item',
      mercadolivre: 'Frete grátis Mercado Envios obrigatório a partir de R$79',
      amazon_br: 'Degrau da taxa de fulfillment em R$79',
      tiktok_shop_br: 'Mudança de faixa em R$50; Programa de Frete 6% com teto de R$50',
    },
    surfacesEyebrow: 'Onde você precifica',
    surfacesTitle: 'Use na planilha, no backend ou no seu agente de IA.',
    surfaces: [
      { tag: 'Grátis', title: 'Google Sheets & Feishu', desc: 'Cole um Apps Script e digite =BR_LANDED_COST() em qualquer célula. 10 SKUs grátis por mês, sem cartão.', cta: 'Pegar a fórmula grátis', href: '/sheets' },
      { tag: 'REST · MCP', title: 'API & servidor MCP', desc: 'POST /v1/landed-cost no seu ERP ou chame calculate_brazil_landed_cost em qualquer cliente MCP.', cta: 'Ver a integração', href: '#quickstart' },
      { tag: 'PPE', title: 'Apify Store & MCP Registry', desc: 'Pague por evento na Apify (US$0,004 por chamada) ou instale io.github.jimmer-code/brazil-trade-intel pelo Official MCP Registry.', cta: 'Abrir na Apify', href: APIFY_URL, external: true },
    ],
    pricingEyebrow: 'Planos',
    pricingTitle: 'Créditos em USD, sem fidelidade',
    pricingLead: 'Chave emitida automaticamente via Creem.io com webhook assinado. Use na API, MCP, n8n ou Google Sheets.',
    buyPrefix: 'Assinar',
    mostPopular: 'Mais popular',
    oneTime: 'pagamento único',
    perMonth: '/mês',
    emailLabel: 'E-mail de trabalho para',
    partnerProgram: 'Agências e despachantes: ganhe 25% vitalício no programa de parceiros',
    quickEyebrow: 'API & MCP',
    quickTitle: 'Integre em duas linhas',
    quickLead: 'Autentique via x-api-key ou Authorization: Bearer. Cada chamada retorna X-Credits-Remaining.',
    closingTitle: 'Precifique seu próximo SKU em um minuto.',
    closingLead: 'Comece grátis no Google Sheets ou obtenha uma chave de API e conecte ao seu sistema hoje.',
    footerTagline: 'Motor de custo landed, impostos e taxas de marketplace para vender no Brasil. API & servidor MCP.',
    compliance: 'API pública de referência tributária e comércio exterior do Brasil; sem PII.',
    partnerPrefix: 'Configurado para',
    script: {
      rtsName: 'Remessa Conforme',
      formalName: 'Importação Formal',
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
    heroLead: '一次算清合规直邮 Remessa Conforme（≤$50 免 II；>$50 按 60% − $30）与正式进口的级联税负、27 州 ICMS 价内税（含帕拉州 PA 19%）、央行 PTAX 汇率，并预警 Shopee R$80/100/200、美客多 R$79、TikTok Shop R$50 佣金断层。',
    ctaTry: '立即在线测算',
    ctaPricing: '购买 API Key（支持人民币）',
    ctaSheets: '免费 Google Sheets / 飞书模板',
    navCalc: '税费测算',
    navPricing: '套餐价格',
    navSheets: '表格公式',
    navApi: 'API & MCP',
    trust: [
      { kpi: '27', title: '州全覆盖', desc: '2026 最新 ICMS、直邮税率（PA 19%）与 DIFAL。' },
      { kpi: '4', title: '大平台断层预警', desc: 'Shopee R$80/100/200、美客多与亚马逊 R$79、TikTok R$50。' },
      { kpi: '10', title: '次/月免费', desc: 'Google Sheets 与飞书多维表格零代码接入。' },
      { kpi: '¥', title: '人民币付款', desc: '面包多Pay 支付宝 / 微信，¥139 永久包 / ¥349 月卡。' },
    ],
    calcTitle: '巴西到手价与毛利诊断',
    calcLead: '实时调用 POST /v1/demo/landed-cost',
    lblFob: 'FOB 货值 (USD)',
    lblFreight: '头程运费 (USD)',
    lblUf: '目的州 UF',
    lblRegime: '清关模式',
    lblChannel: '销售平台',
    lblPrice: '零售定价 (BRL)',
    optCompare: '自动对比直邮 vs 正式进口',
    optRts: '合规直邮 (Remessa Conforme)',
    optFormal: '正式进口 (Formal Import)',
    btnCalc: '计算到手价',
    btnShare: '复制可分享诊断链接',
    shareCopied: '诊断链接已复制！',
    staleHint: '参数已修改，请重新计算。',
    rateNote: '频率限制：15 次/分钟/IP',
    fxNote: '演示采用 USD/BRL 参考汇率 R$ 5.68。付费 API Key 支持实时央行 PTAX 汇率、CEP 州识别、Comex Stat 与 ANVISA 查询。',
    resRegimeLabel: '推荐清关方案',
    resSavingsPlaceholder: '提交后自动对比直邮与正式进口',
    resLandedLabel: '当前到手成本',
    resCompareLabel: '两种清关方式到手成本对比',
    resMarginLabel: '平台净利率',
    resProfitPlaceholder: '扣除佣金及固定费后净利润',
    resBreakEvenLabel: '保本零售价',
    resFeesPlaceholder: '含佣金与平台固定费',
    resBreakdown: '完整税费明细',
    thRegime: '方案',
    thTotalTaxes: '总税费',
    thLanded: '到手 USD',
    cliffEyebrow: '佣金断层',
    cliffTitle: '每个平台都有价格断层，别等利润被吃掉才发现。',
    cliffLead: '固定费和包邮义务会在特定雷亚尔价位突然跳档。每次测算都会把你的定价和这些断层比对，告诉你什么时候定 R$79.90 比 R$80 更赚。',
    cliffNotes: {
      shopee_br: '固定费 R$4.50 → R$16 → R$20 → R$26 / 件',
      mercadolivre: 'R$79 起强制 Mercado Envios 包邮',
      amazon_br: 'R$79 物流配送费断层',
      tiktok_shop_br: 'R$50 档位切换；6% 运费计划封顶 R$50',
    },
    surfacesEyebrow: '接入方式',
    surfacesTitle: '表格、ERP、AI Agent，哪里定价就在哪里用。',
    surfaces: [
      { tag: '免费', title: 'Google Sheets & 飞书', desc: '粘贴一段 Apps Script，在任意单元格输入 =BR_LANDED_COST()。每月 10 次免费，无需绑卡。', cta: '领取免费模板', href: '/sheets' },
      { tag: 'REST · MCP', title: 'API & MCP Server', desc: 'ERP 直接 POST /v1/landed-cost，或在任意 MCP 客户端调用 calculate_brazil_landed_cost。', cta: '查看两行接入代码', href: '#quickstart' },
      { tag: '按次计费', title: 'Apify Store & MCP Registry', desc: '在 Apify 按事件计费（核心调用 $0.004/次），或从官方 MCP Registry 安装 io.github.jimmer-code/brazil-trade-intel。', cta: '在 Apify 打开', href: APIFY_URL, external: true },
    ],
    pricingEyebrow: '美元套餐',
    pricingTitle: '美元 Credit 套餐（国际卡 / Creem.io）',
    pricingLead: '海外信用卡付款后自动签发 API Key（支持 REST / MCP / n8n / Google Sheets）。',
    buyPrefix: '购买',
    mostPopular: '最受欢迎',
    oneTime: '买断永久有效',
    perMonth: '/月',
    emailLabel: '接收 API Key 的邮箱：',
    partnerProgram: '货代与服务商：加入合作伙伴计划，终身 25% 分佣',
    quickEyebrow: 'API & MCP',
    quickTitle: '两行代码接入 ERP / AI Agent',
    quickLead: '使用 x-api-key 或 Authorization: Bearer 鉴权，每次调用在响应头返回 X-Credits-Remaining。',
    closingTitle: '下一个巴西 SKU，一分钟算清。',
    closingLead: '先用免费表格模板试算，或者直接购买 API Key 接入你的 ERP。',
    footerTagline: '面向巴西市场的到手成本、税费与平台佣金计算引擎。开发者 API & MCP Server。',
    compliance: '巴西公开税费与贸易参考 API，零个人隐私数据存储。',
    partnerPrefix: '专属合作版',
    rmbSectionTitle: '人民币套餐（面包多Pay · 支付宝 / 微信）',
    rmbSectionLead: '无需海外信用卡！付款后通过同一套 SQLite 账本自动签发 API Key，发往您的下单邮箱，全球 API / 表格公式通用。',
    script: {
      rtsName: '合规直邮',
      formalName: '正式进口',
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

const PAGE_CSS = `    :root {
      --bg: #f4f6f1;
      --bg-deep: #e9eee8;
      --surface: #ffffff;
      --surface-soft: #f8faf7;
      --ink: #12221b;
      --muted: #5f6f65;
      --muted-2: #849188;
      --line: #dbe3dc;
      --line-strong: #c8d4ca;
      --green: #126447;
      --green-strong: #0c4b36;
      --green-soft: #dff1e7;
      --lime: #d7f35e;
      --lime-soft: #f1facd;
      --amber: #9d6100;
      --amber-soft: #fff3cf;
      --red: #a23b2b;
      --red-soft: #fde9e5;
      --blue: #315f9d;
      --blue-soft: #e8f0ff;
      --shadow: 0 24px 56px -32px rgba(25, 49, 38, .28);
      --shadow-sm: 0 10px 24px -18px rgba(25, 49, 38, .22);
      --radius-xl: 26px;
      --radius-lg: 18px;
      --radius-md: 12px;
      --sans: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; -webkit-text-size-adjust: 100%; overscroll-behavior: none; overflow-x: hidden; }
    body { margin: 0; color: var(--ink); background: var(--bg); font-family: var(--sans); line-height: 1.5; -webkit-font-smoothing: antialiased; overflow-x: hidden; }
    a { color: inherit; text-decoration: none; }
    button, input, select { font: inherit; }
    button, a, [role="button"] { touch-action: manipulation; }
    button { user-select: none; -webkit-user-select: none; }
    input, select { font-size: max(1rem, 1em); }
    :focus-visible { outline: 3px solid rgba(35, 126, 82, .44); outline-offset: 3px; }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }
    .wrap { width: min(1180px, calc(100% - 40px)); margin-inline: auto; }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    .mono { font-family: var(--mono); }
    .num { font-variant-numeric: tabular-nums; }
    .eyebrow { display: inline-flex; align-items: center; gap: 9px; color: var(--green); font-size: 11px; font-weight: 800; letter-spacing: .13em; text-transform: uppercase; }
    .eyebrow::before { content: ""; width: 22px; height: 2px; border-radius: 99px; background: var(--lime); }
    .section { padding-block: 92px; }
    .section-heading { max-width: 700px; margin-bottom: 34px; }
    .section-heading h2 { margin: 12px 0 12px; font-size: clamp(30px, 4vw, 48px); line-height: 1.04; letter-spacing: -.045em; }
    .section-heading p { margin: 0; color: var(--muted); font-size: 17px; max-width: 62ch; }

    .topbar { position: sticky; top: 0; z-index: 40; border-bottom: 1px solid rgba(200, 212, 202, .78); background: rgba(244, 246, 241, .86); backdrop-filter: saturate(1.3) blur(16px); -webkit-backdrop-filter: saturate(1.3) blur(16px); }
    .nav { min-height: 70px; display: flex; align-items: center; gap: 24px; }
    .brand { display: inline-flex; align-items: center; gap: 11px; min-width: max-content; font-size: 15px; font-weight: 800; letter-spacing: -.02em; }
    .brand-mark { width: 34px; height: 34px; display: block; }
    .brand-copy { display: grid; gap: 1px; }
    .brand-copy small { color: var(--muted-2); font-size: 10px; font-weight: 700; letter-spacing: .11em; text-transform: uppercase; }
    .lang-switch a { min-width: 34px; min-height: 30px; padding: 4px 8px; border-radius: 999px; color: var(--muted); font-size: 11px; font-weight: 800; text-align: center; }
    .lang-switch a.active-lang { color: var(--ink); background: var(--lime); box-shadow: 0 2px 6px rgba(28, 59, 39, .14); }
    .lang-switch a:hover { color: var(--ink); text-decoration: none; }
    .nav-links { display: flex; align-items: center; gap: 23px; margin-left: auto; color: var(--muted); font-size: 13px; font-weight: 700; }
    .nav-links a { padding-block: 22px; border-bottom: 2px solid transparent; }
    .nav-links a:hover, .nav-links a:focus-visible { color: var(--ink); border-bottom-color: var(--lime); }
    .lang-switch { display: inline-flex; gap: 2px; padding: 3px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); }
    .lang-switch button { min-width: 34px; min-height: 30px; padding: 4px 8px; border: 0; border-radius: 999px; color: var(--muted); background: transparent; cursor: pointer; font-size: 11px; font-weight: 800; }
    .lang-switch button[aria-pressed="true"] { color: var(--ink); background: var(--lime); box-shadow: 0 2px 6px rgba(28, 59, 39, .14); }
    .nav-cta { min-height: 42px; padding: 10px 15px; border-radius: 999px; background: var(--green); color: white; font-size: 12px; font-weight: 800; box-shadow: 0 10px 20px -14px rgba(18, 100, 71, .9); }
    .nav-cta:hover { background: var(--green-strong); }

    .hero { padding-block: 74px 34px; }
    .hero-layout { display: grid; grid-template-columns: minmax(280px, .83fr) minmax(560px, 1.17fr); gap: 62px; align-items: center; }
    .hero-copy h1 { margin: 18px 0 18px; max-width: 590px; font-size: clamp(44px, 6vw, 76px); line-height: .96; letter-spacing: -.068em; }
    .hero-copy h1 span { color: var(--green); }
    .hero-copy p { margin: 0; max-width: 570px; color: var(--muted); font-size: 18px; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 11px; margin-top: 27px; }
    .button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 12px 18px; border: 1px solid transparent; border-radius: 12px; cursor: pointer; font-size: 14px; font-weight: 800; transition: transform .18s ease, background .18s ease, border-color .18s ease, box-shadow .18s ease; }
    .button:hover { transform: translateY(-1px); }
    .button.primary { background: var(--green); color: white; box-shadow: 0 14px 22px -17px rgba(18, 100, 71, .95); }
    .button.primary:hover { background: var(--green-strong); }
    .button.secondary { border-color: var(--line-strong); background: var(--surface); color: var(--ink); }
    .button.secondary:hover { border-color: var(--green); background: var(--surface-soft); }
    .button.lime { background: var(--lime); color: var(--ink); }
    .button.lime:hover { background: #c9e64c; }
    .hero-proof { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 36px; }
    .proof-chip { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; padding: 7px 10px; border: 1px solid var(--line); border-radius: 999px; background: rgba(255,255,255,.62); color: var(--muted); font-size: 11px; font-weight: 700; }
    .proof-chip b { color: var(--ink); font-size: 13px; }
    .hero-aside { position: relative; }
    .hero-aside::before { content: ""; position: absolute; inset: -28px -38px -30px -28px; border-radius: 42px; background: radial-gradient(circle at 78% 12%, rgba(215, 243, 94, .5), transparent 48%), linear-gradient(135deg, rgba(223, 241, 231, .72), rgba(244, 246, 241, 0)); z-index: -1; }

    .calculator { scroll-margin-top: 92px; border: 1px solid var(--line-strong); border-radius: var(--radius-xl); background: var(--surface); box-shadow: var(--shadow); overflow: clip; }
    .calc-top { display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 20px 24px; border-bottom: 1px solid var(--line); background: var(--surface-soft); }
    .calc-top h2 { margin: 0; font-size: 15px; letter-spacing: -.01em; }
    .calc-top p { margin: 4px 0 0; color: var(--muted-2); font-size: 11px; }
    .live-badge { display: inline-flex; align-items: center; gap: 7px; color: var(--green); font-size: 10px; font-weight: 900; letter-spacing: .12em; text-transform: uppercase; white-space: nowrap; }
    .live-badge::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: #47bf7d; box-shadow: 0 0 0 4px var(--green-soft); animation: pulse 1.8s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: .35; } }
    .calc-grid { display: grid; grid-template-columns: minmax(260px, .82fr) minmax(310px, 1.18fr); }
    .calc-form { padding: 24px; border-right: 1px solid var(--line); }
    .calc-form fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
    .calc-form legend { margin-bottom: 17px; padding: 0; font-size: 12px; font-weight: 850; letter-spacing: .04em; text-transform: uppercase; }
    .field-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .field-grid .field:nth-child(3), .field-grid .field:nth-child(4) { grid-column: 1 / -1; }
    .field-grid .field:nth-child(5) { grid-column: 1 / -1; }
    .field { display: grid; gap: 7px; min-width: 0; }
    .field.full { grid-column: 1 / -1; }
    .field label { color: var(--muted); font-size: 11px; font-weight: 800; }
    .field input, .field select { width: 100%; min-height: 48px; padding: 11px 12px; border: 1px solid var(--line-strong); border-radius: var(--radius-md); background: var(--surface); color: var(--ink); font-size: 16px; font-variant-numeric: tabular-nums; }
    .field input:focus, .field select:focus { border-color: var(--green); outline: 3px solid rgba(18, 100, 71, .14); }
    .field .hint { color: var(--muted-2); font-size: 10px; }
    .field select { appearance: none; -webkit-appearance: none; background-image: linear-gradient(45deg, transparent 50%, var(--muted) 50%), linear-gradient(135deg, var(--muted) 50%, transparent 50%); background-position: calc(100% - 17px) 21px, calc(100% - 12px) 21px; background-size: 5px 5px; background-repeat: no-repeat; padding-right: 34px; }
    .context-toggle { display: inline-flex; align-items: center; gap: 7px; margin-top: 17px; padding: 0; border: 0; background: transparent; color: var(--green); cursor: pointer; font-size: 11px; font-weight: 800; }
    .context-toggle span { display: inline-block; font-size: 16px; line-height: 1; transition: transform .18s ease; }
    .context-toggle[aria-expanded="true"] span { transform: rotate(45deg); }
    .context-fields { display: none; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 14px; }
    .context-fields[data-open="true"] { display: grid; }
    .calc-form .button { width: 100%; margin-top: 20px; }
    .calc-note { display: flex; justify-content: space-between; gap: 12px; margin-top: 12px; color: var(--muted-2); font-size: 10px; }
    .status { min-height: 18px; margin-top: 10px; color: var(--muted); font-size: 11px; }
    .status.warn { color: var(--amber); }
    .status.error { color: var(--red); }

    .calc-result { min-width: 0; padding: 24px; background: linear-gradient(180deg, #fbfdf9, #f4f8f3); overflow: hidden; }
    .result-kicker { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .result-kicker strong { font-size: 12px; }
    .result-kicker span { color: var(--muted-2); font-size: 10px; }
    .result-lead { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(130px, .75fr); gap: 14px; align-items: stretch; margin-top: 17px; }
    .recommend { padding: 17px; border-radius: var(--radius-lg); background: var(--green); color: white; }
    .recommend small { display: block; color: #c5e6d4; font-size: 10px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; }
    .recommend strong { display: block; margin-top: 7px; font-size: 22px; letter-spacing: -.03em; }
    .recommend p { margin: 6px 0 0; color: #d9f0e2; font-size: 11px; }
    .active-cost { padding: 17px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface); }
    .active-cost small { display: block; color: var(--muted); font-size: 10px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; }
    .active-cost strong { display: block; margin-top: 7px; color: var(--green-strong); font-size: 26px; letter-spacing: -.04em; }
    .active-cost span { color: var(--muted); font-size: 11px; }
    .metric-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; margin-top: 12px; }
    .metric { padding: 12px 11px; border: 1px solid var(--line); border-radius: 13px; background: var(--surface); }
    .metric small { display: block; color: var(--muted); font-size: 10px; font-weight: 750; }
    .metric strong { display: block; margin-top: 5px; font-size: 18px; letter-spacing: -.03em; }
    .metric span { display: block; margin-top: 2px; color: var(--muted-2); font-size: 10px; }
    .compare { margin-top: 15px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); overflow: hidden; }
    .compare-head, .compare-row { display: grid; grid-template-columns: 1.2fr .85fr .85fr; gap: 10px; align-items: center; padding: 10px 12px; font-size: 11px; }
    .compare-head { color: var(--muted); background: var(--surface-soft); font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; }
    .compare-row + .compare-row { border-top: 1px solid var(--line); }
    .compare-row strong { font-size: 12px; }
    .compare-row .recommended { color: var(--green); font-weight: 850; }
    .breakdown { margin-top: 15px; padding-top: 15px; border-top: 1px solid var(--line); }
    .breakdown summary { cursor: pointer; color: var(--ink); font-size: 12px; font-weight: 850; }
    .breakdown-list { display: grid; gap: 7px; margin-top: 11px; }
    .breakdown-row { display: flex; justify-content: space-between; gap: 12px; color: var(--muted); font-size: 11px; }
    .breakdown-row strong { color: var(--ink); font-weight: 800; }
    .fee-cliff { display: grid; grid-template-columns: auto 1fr; gap: 11px; align-items: start; margin-top: 15px; padding: 12px; border: 1px solid #f1d58c; border-radius: 14px; background: var(--amber-soft); color: #6f4b00; }
    .fee-cliff.info { border-color: #c8dafa; background: var(--blue-soft); color: #274e86; }
    .fee-cliff svg { width: 17px; height: 17px; margin-top: 2px; }
    .fee-cliff strong { display: block; font-size: 11px; }
    .fee-cliff p { margin: 3px 0 0; font-size: 11px; line-height: 1.45; }

    .signal-strip { padding-block: 26px; border-block: 1px solid var(--line); background: rgba(255,255,255,.34); }
    .signal-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
    .signal { padding: 12px 15px; border-left: 2px solid var(--lime); }
    .signal b { display: block; font-size: 20px; letter-spacing: -.04em; }
    .signal span { display: block; margin-top: 2px; color: var(--muted); font-size: 11px; }

    .steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 13px; }
    .step { min-height: 190px; padding: 21px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-sm); }
    .step-num { display: inline-flex; align-items: center; justify-content: center; width: 29px; height: 29px; border-radius: 9px; background: var(--lime); color: var(--ink); font-size: 12px; font-weight: 900; }
    .step h3 { margin: 20px 0 7px; font-size: 18px; letter-spacing: -.03em; }
    .step p { margin: 0; color: var(--muted); font-size: 13px; }

    .integration { padding-block: 92px; background: var(--bg-deep); border-block: 1px solid var(--line); }
    .integration-grid { display: grid; grid-template-columns: minmax(260px, .72fr) minmax(430px, 1.28fr); gap: 48px; align-items: start; }
    .integration-list { display: grid; gap: 9px; margin: 26px 0 0; padding: 0; list-style: none; }
    .integration-list li { display: flex; align-items: center; gap: 9px; color: var(--muted); font-size: 12px; }
    .integration-list li::before { content: ""; width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--green); }
    .tabs { display: flex; gap: 7px; padding: 6px; border: 1px solid var(--line-strong); border-radius: 14px; background: rgba(255,255,255,.66); }
    .tab { flex: 1; min-height: 42px; border: 0; border-radius: 10px; background: transparent; color: var(--muted); cursor: pointer; font-size: 12px; font-weight: 800; }
    .tab[aria-selected="true"] { color: var(--ink); background: var(--surface); box-shadow: 0 5px 12px -10px rgba(18, 34, 27, .5); }
    .code-panel { margin-top: 10px; border: 1px solid #29473a; border-radius: 16px; background: #10231c; overflow: hidden; box-shadow: 0 18px 42px -30px rgba(10, 39, 25, .72); }
    .code-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 11px 14px; border-bottom: 1px solid #29473a; color: #9eb7a8; font-family: var(--mono); font-size: 10px; }
    .code-toolbar button { min-height: 30px; padding: 5px 9px; border: 1px solid #436a56; border-radius: 8px; background: transparent; color: #d7f35e; cursor: pointer; font-size: 10px; font-weight: 800; }
    pre { margin: 0; padding: 18px; color: #ecf7ed; font: 12px/1.65 var(--mono); white-space: pre; overflow-x: auto; }
    .code-panel[hidden] { display: none; }

    .surface-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 13px; align-items: stretch; }
    .surface { display: flex; min-width: 0; flex-direction: column; gap: 10px; padding: 22px; transition: transform .18s ease, box-shadow .18s ease; }
    .surface:hover { transform: translateY(-2px); box-shadow: 0 16px 30px -22px rgba(25, 49, 38, .35); }
    .surface .tag { align-self: flex-start; padding: 3px 9px; border-radius: 999px; background: var(--green-soft); color: var(--green); font-size: 10px; font-weight: 850; letter-spacing: .06em; text-transform: uppercase; }
    .surface h3 { margin: 4px 0 0; font-size: 18px; letter-spacing: -.03em; }
    .surface p { flex: 1; min-width: 0; margin: 0; color: var(--muted); font-size: 13px; overflow-wrap: anywhere; }
    .surface a.more { margin-top: 5px; color: var(--green); font-size: 12px; font-weight: 850; }

    .market-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
    .market-card { padding: 18px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface); }
    .market-icon { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 11px; background: var(--green-soft); color: var(--green); font-size: 13px; font-weight: 900; }
    .market-card h3 { margin: 15px 0 7px; font-size: 16px; letter-spacing: -.025em; }
    .market-card p { min-height: 54px; margin: 0; color: var(--muted); font-size: 12px; }
    .market-card small { display: block; margin-top: 15px; color: var(--green); font-size: 11px; font-weight: 850; }
    .cliff-ladder { margin-top: 30px; padding: 20px 22px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface); }
    .ladder-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
    .ladder-heading h3 { margin: 0; font-size: 15px; }
    .ladder-heading span { color: var(--muted-2); font-size: 10px; }
    .ladder { display: grid; gap: 4px; }
    .ladder-row { display: grid; grid-template-columns: 190px minmax(0, 1fr) 270px; gap: 28px; align-items: center; padding: 18px 0; border-bottom: 1px dashed var(--line-strong); }
    .ladder-row:last-child { border-bottom: none; }
    .ladder-name { font-size: 13px; font-weight: 800; }
    .ladder-note { color: var(--muted); font-size: 11px; }
    .track { position: relative; height: 44px; }
    .track::before { content: ""; position: absolute; left: 0; right: 0; top: 50%; height: 2px; background: var(--bg-deep); border-radius: 2px; }
    .track-scale { position: relative; height: 18px; color: var(--muted-2); font: 10px var(--mono); }
    .track-scale span { position: absolute; transform: translateX(-50%); }
    .track-scale span:first-child { transform: none; }
    .track-scale span:last-child { transform: translateX(-100%); }
    .cliff { position: absolute; top: 50%; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 3px; background: var(--ink); transform: rotate(45deg); }
    .cliff-label { position: absolute; top: -2px; color: var(--ink); font: 700 10px var(--mono); white-space: nowrap; transform: translateX(-50%); }
    .cliff-label.below { top: auto; bottom: -4px; }
    .your-price { position: absolute; z-index: 1; top: 16px; bottom: 6px; width: 2px; margin-left: -1px; border-radius: 2px; background: var(--green); }
    .your-price span { position: absolute; top: 100%; left: 50%; padding: 1px 6px; margin-top: 2px; border-radius: 4px; color: #fff; background: var(--green); font-size: 10px; font-weight: 750; white-space: nowrap; transform: translateX(-50%); }
    .ladder-head { display: grid; grid-template-columns: 190px minmax(0, 1fr) 270px; gap: 28px; padding-bottom: 6px; border-bottom: 1px solid var(--line-strong); }

    .pricing { padding-block: 92px; border-top: 1px solid var(--line); }
    .pricing-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 13px; }
    .rmb-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); max-width: 820px; }
    .plan { position: relative; padding: 23px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-sm); }
    .plan.popular { border-color: var(--green); box-shadow: 0 22px 46px -32px rgba(18, 100, 71, .72); }
    .plan-tag { min-height: 20px; color: var(--green); font-size: 10px; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; }
    .plan h3 { margin: 16px 0 5px; font-size: 20px; letter-spacing: -.04em; }
    .plan p { min-height: 38px; margin: 0; color: var(--muted); font-size: 12px; }
    .price { display: flex; align-items: baseline; gap: 6px; margin: 20px 0 15px; }
    .price strong { font-size: 38px; letter-spacing: -.06em; }
    .price span { color: var(--muted); font-size: 11px; font-weight: 800; }
    .plan ul { display: grid; gap: 9px; min-height: 133px; margin: 0; padding: 0; list-style: none; }
    .plan li { display: flex; gap: 8px; color: var(--muted); font-size: 12px; }
    .plan li::before { content: "✓"; color: var(--green); font-weight: 900; }
    .plan .button { width: 100%; margin-top: 20px; }
    .quota-note { margin-top: 18px; padding: 15px 17px; border: 1px solid #d3e6a1; border-radius: 14px; background: var(--lime-soft); color: #4c5b1c; font-size: 12px; }
    .quota-note b { color: var(--ink); }
    .pricing-foot { margin: 22px 0 0; color: var(--muted); font-size: 13px; }
    .table-scroll { width: 100%; max-width: 100%; min-width: 0; overflow-x: auto; }

    .footer { padding-block: 38px 48px; border-top: 1px solid var(--line); background: #e8eee8; }
    .footer-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 28px; }
    .footer p { max-width: 520px; margin: 10px 0 0; color: var(--muted); font-size: 12px; }
    .footer-links { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 14px 18px; color: var(--muted); font-size: 11px; font-weight: 750; }
    .disclaimer { margin-top: 28px; padding-top: 17px; border-top: 1px solid var(--line-strong); color: var(--muted-2); font-size: 10px; }

    @media (max-width: 1040px) {
      .hero-layout { grid-template-columns: 1fr; gap: 40px; }
      .hero-copy { max-width: 700px; }
      .hero-aside::before { inset: -24px -22px; }
      .nav-links { gap: 14px; }
      .integration-grid { gap: 30px; }
    }
    @media (max-width: 780px) {
      .wrap { width: min(100% - 28px, 620px); }
      .topbar { position: static; }
      .nav { min-height: 64px; height: auto; flex-wrap: wrap; padding-block: 9px; gap: 10px 14px; }
      .nav-links { order: 3; width: 100%; justify-content: space-between; gap: 12px; overflow-x: auto; }
      .nav-links a { padding-block: 7px; white-space: nowrap; }
      .nav-cta { margin-left: auto; }
      .hero { padding-block: 48px 25px; }
      .hero-copy h1 { font-size: clamp(42px, 12vw, 64px); }
      .hero-copy p { font-size: 16px; }
      .calculator { border-radius: 20px; }
      .calc-top { padding: 16px; }
      .calc-grid { grid-template-columns: 1fr; }
      .calc-form { border-right: 0; border-bottom: 1px solid var(--line); padding: 18px 16px 20px; }
      .calc-result { padding: 18px 16px 20px; }
      .signal-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .section, .integration, .pricing { padding-block: 66px; }
      .steps, .market-grid, .pricing-grid, .surface-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .integration-grid { grid-template-columns: minmax(0, 1fr); }
      .integration-grid > *, .integration-list li, .tabs, .code-panel { min-width: 0; }
      .integration-list li > span:last-child { min-width: 0; overflow-wrap: anywhere; }
      .footer-top { flex-direction: column; }
      .footer-links { justify-content: flex-start; }
    }
    @media (max-width: 480px) {
      .nav { display: grid; grid-template-columns: minmax(0, 1fr) auto; min-height: 0; height: auto; }
      .brand { min-width: 0; }
      .brand-copy { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .nav-cta { grid-column: 1 / -1; width: 100%; }
      .nav-links { grid-column: 1 / -1; width: 100%; }
      .hero-actions .button { width: 100%; }
      .field-grid, .context-fields { grid-template-columns: 1fr; }
      .result-lead { grid-template-columns: 1fr; }
      .metric-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .metric:last-child { grid-column: 1 / -1; }
      .compare-head, .compare-row { grid-template-columns: 1.25fr .9fr .9fr; font-size: 10px; }
      .steps, .market-grid, .pricing-grid, .surface-grid, .rmb-grid { grid-template-columns: 1fr; }
      .step { min-height: auto; }
      .plan p, .plan ul { min-height: auto; }
      .price strong { font-size: 34px; }
      .code-panel pre { font-size: 11px; }
    }
    /* Production bindings for the approved workbench layout. */
    .hidden { display: none !important; }
    .partner-banner { padding: 9px 0; background: var(--green-strong); color: #ecf7ed; font-size: 12px; text-align: center; }
    .partner-banner strong { color: var(--lime); }
    .brand-copy { display: grid; gap: 1px; }
    .brand-copy small { color: var(--muted-2); font-size: 10px; font-weight: 700; letter-spacing: .11em; text-transform: uppercase; }
    .footer .brand { color: var(--ink); }
    .footer .brand-copy small { color: var(--muted); }
    .surface { border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-sm); }
    .surface .more { color: var(--green); }
    .checkout-form, .cn-checkout-form { display: grid; gap: 9px; margin-top: auto; }
    .checkout-form input, .cn-checkout-form input, .cn-claim-form input { width: 100%; min-height: 44px; padding: 10px 13px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--ink); font-size: 14px; }
    .checkout-form input:focus, .cn-checkout-form input:focus, .cn-claim-form input:focus { border-color: var(--green); outline: 3px solid rgba(18, 100, 71, .14); }
    .checkout-status { min-height: 18px; color: var(--muted); font-size: 11px; }
    .cn-claim-box { margin-top: 20px; padding: 20px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-sm); }
    .cn-claim-box h3 { margin: 0 0 6px; font-size: 1rem; }
    .cn-claim-box p { margin: 0 0 14px; color: var(--muted); font-size: .9rem; }
    .cn-claim-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; align-items: center; }
    .calc-form fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
    .calc-form legend { margin-bottom: 17px; padding: 0; font-size: 12px; font-weight: 850; letter-spacing: .04em; text-transform: uppercase; }
    .field { display: grid; gap: 7px; min-width: 0; }
    .field .hint { color: var(--muted-2); font-size: 10px; }
    .calc-actions { margin-top: 20px; display: grid; gap: 9px; }
    .calc-actions .button { width: 100%; margin-top: 0; }
    .calc-note { display: flex; justify-content: space-between; gap: 12px; margin-top: 12px; color: var(--muted-2); font-size: 10px; }
    .share-status { min-height: 18px; color: var(--green); font-size: 11px; overflow-wrap: anywhere; }
    .status { min-height: 18px; margin-top: 10px; color: var(--muted); font-size: 11px; }
    .status.warn { color: var(--amber); }
    .status.error, .error-msg { color: var(--red); }
    .calc-result .compare { margin-top: 15px; }
    .calc-result .compare-row { display: grid; grid-template-columns: 1.2fr .85fr .85fr; gap: 10px; align-items: center; padding: 10px 12px; font-size: 11px; }
    .calc-result .compare-row + .compare-row { border-top: 1px solid var(--line); }
    .calc-result .compare-row.recommended { color: var(--green); background: var(--surface-soft); }
    .calc-result .compare-row span:last-child { text-align: right; font-family: var(--mono); }
    .calc-result .legend { display: flex; gap: 16px; margin-top: 10px; color: var(--muted-2); font-size: 10px; }
    .calc-result .legend i { display: inline-block; width: 9px; height: 9px; margin-right: 5px; border-radius: 2px; vertical-align: -1px; }
    .calc-result .seg-goods { background: #82988b; }
    .calc-result .seg-tax { background: var(--lime); }
    .calc-result #res-warnings { display: grid; gap: 8px; margin-top: 15px; }
    .warning-box, .ok-box { padding: 11px 12px; border: 1px solid #f1d58c; border-radius: 14px; background: var(--amber-soft); color: #6f4b00; font-size: 11px; line-height: 1.45; }
    .warning-box::before { content: "!"; display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; margin-right: 8px; border-radius: 50%; background: var(--amber); color: white; font-weight: 900; }
    .ok-box { border-color: #c8dafa; background: var(--blue-soft); color: #274e86; }
    .regime-table { width: 100%; min-width: 420px; border-collapse: collapse; font-size: 11px; }
    .regime-table th, .regime-table td { padding: 8px 6px; border-bottom: 1px solid var(--line); text-align: left; white-space: nowrap; }
    .regime-table th { color: var(--muted); font-size: 10px; text-transform: uppercase; letter-spacing: .05em; }
    .regime-table td.num, .regime-table th.num { text-align: right; }
    .calc-result.is-stale { opacity: .55; }
    .calc-result.is-loading .active-cost strong { opacity: .5; }
    .code-panel[hidden] { display: none; }
    .integration-code { display: inline-flex; gap: 4px; flex-wrap: nowrap; white-space: nowrap; }
    .integration-list li { align-items: flex-start; flex-wrap: wrap; }
    .integration-list li > span:last-child { color: var(--muted); }
    .anchor-target { display: block; height: 0; scroll-margin-top: 92px; }
    .footer { padding-block: 38px 48px; border-top: 1px solid var(--line); background: var(--bg-deep); }
    .footer p { max-width: 520px; margin: 10px 0 0; color: var(--muted); font-size: 12px; }
    .footer-links a { color: var(--muted); }
    .disclaimer { margin-top: 28px; padding-top: 17px; border-top: 1px solid var(--line-strong); color: var(--muted-2); font-size: 10px; }
    .closing { text-align: center; }
    .closing .display { max-width: 760px; margin: 0 auto 14px; }
    .closing p { max-width: 560px; margin: 0 auto 28px; color: var(--muted); font-size: 16px; }
    .closing .hero-actions { justify-content: center; }
    @media (max-width: 1020px) { .ladder-row, .ladder-head { grid-template-columns: 150px minmax(0, 1fr); } .ladder-note { grid-column: 2; margin-top: -12px; } .ladder-head > span:last-child { display: none; } }
    @media (max-width: 780px) { .integration-code { white-space: normal; } .ladder-row, .ladder-head { grid-template-columns: minmax(0, 1fr); gap: 6px; } .ladder-head > span:first-child { display: none; } .ladder-note { grid-column: auto; margin-top: 0; } }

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
  const pricingHref = locale === 'cn' ? '#rmb-pricing' : '#pricing';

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
  const [workflowOne, workflowTwo, workflowThree] = copy.trust;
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
          <article class="surface">
            <span class="tag">${escapeHtml(surface.tag)}</span>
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
              <input id="email-${plan.code}" name="email" type="email" required placeholder="you@company.com" autocomplete="email" />
              <button type="submit" class="button ${featured ? 'lime' : 'secondary'}">${escapeHtml(copy.buyPrefix)} ${escapeHtml(plan.name)}</button>
              <div class="checkout-status" aria-live="polite"></div>
            </form>
          </article>`;
  }).join('');

  const rmbStarterCta = cnMianbaoduoEnabled
    ? `<form class="cn-checkout-form" data-cn-sku="cn_starter_5k">
              <label class="sr-only" for="email-cn-starter">接收 API Key 的邮箱</label>
              <input id="email-cn-starter" name="email" type="email" required placeholder="接收 API Key 的邮箱 (you@company.com)" autocomplete="email" />
              <button type="submit" class="button primary">微信 / 支付宝购买 ¥139</button>
              <div class="checkout-status" aria-live="polite"></div>
            </form>`
    : `<a href="#pricing" class="button primary">使用下方收银台即时购买（$19 永久包 · 自动发卡）</a>`;
  const rmbProCta = cnMianbaoduoEnabled
    ? `<form class="cn-checkout-form" data-cn-sku="cn_pro_25k">
              <label class="sr-only" for="email-cn-pro">接收 API Key 的邮箱</label>
              <input id="email-cn-pro" name="email" type="email" required placeholder="接收 API Key 的邮箱 (you@company.com)" autocomplete="email" />
              <button type="submit" class="button lime">微信 / 支付宝购买 ¥349</button>
              <div class="checkout-status" aria-live="polite"></div>
            </form>`
    : `<a href="/sheets" class="button secondary">先领免费 10 次/月 Google Sheets & 飞书模板</a>`;
  const rmbClaimBox = cnMianbaoduoEnabled
    ? `<div class="cn-claim-box">
          <h3>已在面包多完成支付？输入订单号 2 秒自动发卡</h3>
          <p>系统直连面包多官方订单接口实时核验，通过后立刻签发并发送 API Key 到您的邮箱（幂等防重复）。</p>
          <form id="cn-claim-form" class="cn-claim-form">
            <input name="orderId" type="text" required placeholder="32 位面包多订单号" autocomplete="off" />
            <input name="email" type="email" required placeholder="接收 API Key 的邮箱" autocomplete="email" />
            <button type="submit" class="button primary">核验订单并发送 Key</button>
          </form>
          <div id="cn-claim-status" class="checkout-status" aria-live="polite"></div>
        </div>`
    : '';
  const rmbSection = locale === 'cn' ? `
    <section id="rmb-pricing" class="pricing">
      <div class="wrap">
        <div class="section-heading">
          <span class="eyebrow">人民币套餐</span>
          <h2>${escapeHtml(copy.rmbSectionTitle ?? '')}</h2>
          <p>${escapeHtml(copy.rmbSectionLead ?? '')}</p>
        </div>
        <div class="pricing-grid rmb-grid">
          <article class="plan">
            <span class="plan-tag">cn_starter_5k</span>
            <h3>永久包（1,000 次）</h3>
            <p>支持支付宝 / 微信（面包多Pay），额度永不过期。</p>
            <div class="price"><strong>¥139</strong><span>一次买断</span></div>
            <ul><li>1,000 次 API / MCP / 表格调用</li><li>实时 BCB PTAX 汇率与 27 州 ICMS</li><li>Shopee / 美客多 / TikTok 断层预警</li></ul>
            ${rmbStarterCta}
          </article>
          <article class="plan popular">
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

  return `<!doctype html>
<html lang="${escapeHtml(copy.htmlLang)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#f4f6f1" />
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
  <link rel="icon" href="data:image/svg+xml,${encodeURIComponent(BRAND_MARK_SVG.replace('class="brand-mark" ', 'xmlns="http://www.w3.org/2000/svg" '))}" />
  <style>${BASE_CSS}${PAGE_CSS}</style>
</head>
<body>
  ${partnerBanner}
  <header class="topbar">
    <div class="wrap nav">
      <a class="brand" href="${homeHref}" aria-label="Brazil Trade Intel home">
        ${BRAND_MARK_SVG}
        <span class="brand-copy">Brazil Trade Intel<small>landed-cost workbench</small></span>
      </a>
      <nav class="nav-links" aria-label="Primary navigation">
        <a href="#calculator">${escapeHtml(copy.navCalc)}</a>
        <a href="#workflow">Workflow</a>
        <a href="#api">${escapeHtml(copy.navApi)}</a>
        <a href="/sheets">${escapeHtml(copy.navSheets)}</a>
        <a href="${pricingHref}">${escapeHtml(copy.navPricing)}</a>
      </nav>
      <span class="lang-switch" aria-label="Language">
        <a href="/" class="${locale === 'en' ? 'active-lang' : ''}" hreflang="en">EN</a>
        <a href="/pt" class="${locale === 'pt' ? 'active-lang' : ''}" hreflang="pt-BR">PT</a>
        <a href="/cn" class="${locale === 'cn' ? 'active-lang' : ''}" hreflang="zh-CN">中文</a>
      </span>
      <a class="nav-cta" href="#calculator">${escapeHtml(copy.ctaTry)}</a>
    </div>
  </header>

  <main id="top">
    <section class="hero">
      <div class="wrap hero-layout">
        <div class="hero-copy">
          <span class="eyebrow">${escapeHtml(copy.badge)}</span>
          <h1>${escapeHtml(copy.heroTitle)}</h1>
          <p>${escapeHtml(copy.heroLead)}</p>
          <div class="hero-actions">
            <a class="button primary" href="#calculator">${escapeHtml(copy.ctaTry)} <span aria-hidden="true">↘</span></a>
            <a class="button secondary" href="#api">${escapeHtml(copy.navApi)}</a>
          </div>
          <div class="hero-proof" aria-label="Product facts">${proofChips}</div>
        </div>

        <div class="hero-aside">
          <section class="calculator" id="calculator" aria-labelledby="calc-title">
            <div class="calc-top">
              <div><h2 id="calc-title">${escapeHtml(copy.calcTitle)}</h2><p class="mono">${escapeHtml(copy.calcLead)}</p></div>
              <span class="live-badge">Live</span>
            </div>
            <div class="calc-grid">
              <form class="calc-form" id="demo-form" data-affiliate-ref="${escapeHtml(safeRef)}" data-brand="${escapeHtml(safeBrand)}">
                <fieldset>
                  <legend>${escapeHtml(copy.calcTitle)}</legend>
                  <div class="field-grid">
                    <div class="field"><label for="fobUsd">${escapeHtml(copy.lblFob)}</label><input id="fobUsd" name="fobUsd" type="number" min="0.01" max="1000000" step="0.01" inputmode="decimal" value="${initialFob}" required><span class="hint">${locale === 'cn' ? '不含头程运费的货值' : locale === 'pt' ? 'Mercadoria antes do frete' : 'Goods value before freight'}</span></div>
                    <div class="field"><label for="freightUsd">${escapeHtml(copy.lblFreight)}</label><input id="freightUsd" name="freightUsd" type="number" min="0" max="500000" step="0.01" inputmode="decimal" value="${initialFreight}" required><span class="hint">${locale === 'cn' ? '本演示保险按 0 计算' : locale === 'pt' ? 'Seguro é 0 nesta demo' : 'Insurance is 0 in this demo'}</span></div>
                    <div class="field"><label for="destinationUf">${escapeHtml(copy.lblUf)}</label><select id="destinationUf" name="destinationUf" required>${ufOptions}</select></div>
                    <div class="field"><label for="channel">${escapeHtml(copy.lblChannel)}</label><select id="channel" name="channel" required>${channelOptions}</select></div>
                    <div class="field"><label for="regime">${escapeHtml(copy.lblRegime)}</label><select id="regime" name="regime"><option value="compare" selected>${escapeHtml(copy.optCompare)}</option><option value="remessa_conforme">${escapeHtml(copy.optRts)}</option><option value="formal_import">${escapeHtml(copy.optFormal)}</option></select></div>
                    <div class="field"><label for="retailPriceBrl">${escapeHtml(copy.lblPrice)}</label><input id="retailPriceBrl" name="retailPriceBrl" type="number" min="0.01" max="1000000" step="0.01" inputmode="decimal" value="${initialPrice}" required><span class="hint">${locale === 'cn' ? '用于净利率和断层提醒' : locale === 'pt' ? 'Usado para margem e degraus' : 'Used for margin and fee-cliff checks'}</span></div>
                  </div>
                </fieldset>
                <div class="calc-actions">
                  <button class="button primary" type="submit" id="calc-submit">${escapeHtml(copy.btnCalc)}</button>
                  <button class="button secondary" type="button" id="copy-share-btn">${escapeHtml(copy.btnShare)}</button>
                  <span id="share-status" class="share-status" aria-live="polite"></span>
                </div>
                <div class="status" id="calc-error" role="alert"></div>
                <div class="calc-note"><span class="mono">${escapeHtml(copy.rateNote)}</span><span>USD/BRL ${locale === 'pt' ? 'R$ 5,68' : 'R$ 5.68'} / USD</span></div>
              </form>

              <section class="calc-result" id="calc-results" aria-live="polite" aria-label="${escapeHtml(copy.resLandedLabel)}">
                <div class="result-kicker"><strong>${escapeHtml(copy.resRegimeLabel)}</strong><span id="result-freshness">${escapeHtml(copy.calcLead)}</span></div>
                <div class="result-lead">
                  <div class="recommend"><small>${escapeHtml(copy.resRegimeLabel)}</small><strong id="res-regime">&mdash;</strong><p id="res-savings">${escapeHtml(copy.resSavingsPlaceholder)}</p></div>
                  <div class="active-cost"><small>${escapeHtml(copy.resLandedLabel)}</small><strong id="res-landed-usd">&mdash;</strong><span id="res-landed-brl">FX: R$ 5.68 / USD</span></div>
                </div>
                <div class="metric-grid">
                  <div class="metric"><small>${escapeHtml(copy.resMarginLabel)}</small><strong id="res-margin">&mdash;</strong><span>${escapeHtml(copy.resProfitPlaceholder)}</span></div>
                  <div class="metric"><small>${locale === 'cn' ? '净利润' : locale === 'pt' ? 'Lucro líquido' : 'Net profit'}</small><strong id="res-profit">&mdash;</strong><span>${escapeHtml(copy.resProfitPlaceholder)}</span></div>
                  <div class="metric"><small>${escapeHtml(copy.resBreakEvenLabel)}</small><strong id="res-breakeven">&mdash;</strong><span id="res-fees">${escapeHtml(copy.resFeesPlaceholder)}</span></div>
                </div>
                <div class="compare" aria-label="${escapeHtml(copy.resCompareLabel)}">
                  <div class="compare-head"><span>${escapeHtml(copy.thRegime)}</span><span>${escapeHtml(copy.thTotalTaxes)}</span><span>${escapeHtml(copy.thLanded)}</span></div>
                  <div id="res-compare"></div>
                  <div class="legend"><span><i class="seg-goods"></i>${escapeHtml(copy.script.goodsLegend)}</span><span><i class="seg-tax"></i>${escapeHtml(copy.script.taxLegend)}</span></div>
                </div>
                <div id="res-warnings"></div>
                <details class="breakdown">
                  <summary>${escapeHtml(copy.resBreakdown)}</summary>
                  <div class="table-scroll"><table class="regime-table" aria-label="${escapeHtml(copy.resBreakdown)}"><thead><tr><th>${escapeHtml(copy.thRegime)}</th><th class="num">II</th><th class="num">ICMS</th><th class="num">${escapeHtml(copy.thTotalTaxes)}</th><th class="num">${escapeHtml(copy.thLanded)}</th></tr></thead><tbody id="res-table-body"><tr><td colspan="5">${escapeHtml(copy.script.calculating)}</td></tr></tbody></table></div>
                </details>
              </section>
            </div>
          </section>
        </div>
      </div>
    </section>

    <section class="signal-strip" aria-label="Coverage"><div class="wrap signal-grid">${signals}</div></section>

    <section class="section" id="workflow">
      <div class="wrap">
        <div class="section-heading"><span class="eyebrow">${escapeHtml(copy.surfacesEyebrow)}</span><h2>${escapeHtml(copy.surfacesTitle)}</h2><p>${escapeHtml(copy.cliffLead)}</p></div>
        <div class="steps">
          <article class="step"><span class="step-num">01</span><h3>${escapeHtml(workflowOne?.title ?? '')}</h3><p>${escapeHtml(workflowOne?.desc ?? '')}</p></article>
          <article class="step"><span class="step-num">02</span><h3>${escapeHtml(workflowTwo?.title ?? '')}</h3><p>${escapeHtml(workflowTwo?.desc ?? '')}</p></article>
          <article class="step"><span class="step-num">03</span><h3>${escapeHtml(workflowThree?.title ?? '')}</h3><p>${escapeHtml(workflowThree?.desc ?? '')}</p></article>
        </div>
      </div>
    </section>

    <section class="section" id="surfaces">
      <div class="wrap">
        <div class="section-heading"><span class="eyebrow">${escapeHtml(copy.surfacesEyebrow)}</span><h2>${escapeHtml(copy.surfacesTitle)}</h2></div>
        <div class="surface-grid">${surfaceCards}</div>
      </div>
    </section>

    <section class="integration" id="api">
      <span id="quickstart" class="anchor-target" aria-hidden="true"></span>
      <div class="wrap integration-grid">
        <div>
          <div class="section-heading"><span class="eyebrow">${escapeHtml(copy.quickEyebrow)}</span><h2>${escapeHtml(copy.quickTitle)}</h2><p>${escapeHtml(copy.quickLead)}</p></div>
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
            <button class="tab" type="button" role="tab" data-tab="curl" aria-selected="true">REST / curl</button>
            <button class="tab" type="button" role="tab" data-tab="mcp" aria-selected="false">MCP / JSON-RPC</button>
            <button class="tab" type="button" role="tab" data-tab="sheets" aria-selected="false">Sheets / Feishu</button>
          </div>
          <div class="code-panel" id="code-curl"><div class="code-toolbar"><span>POST https://br.acity.me/v1/landed-cost</span><button type="button" data-copy-code="curl">Copy code</button></div><pre><code>curl -sS -X POST https://br.acity.me/v1/landed-cost \\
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
          <div class="code-panel" id="code-mcp" hidden><div class="code-toolbar"><span>POST https://br.acity.me/mcp</span><button type="button" data-copy-code="mcp">Copy code</button></div><pre><code>curl -sS -X POST https://br.acity.me/mcp \\
  -H "content-type: application/json" \\
  -H "x-api-key: $BTI_API_KEY" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": { "name": "calculate_brazil_landed_cost", "arguments": { "fobUsd": ${initialFob}, "freightUsd": ${initialFreight}, "destinationUf": "${initialUf}", "channel": "${initialChannel}", "retailPriceBrl": ${initialPrice} } }
  }'</code></pre></div>
          <div class="code-panel" id="code-sheets" hidden><div class="code-toolbar"><span>GET /sheets</span><button type="button" data-copy-code="sheets">Copy code</button></div><pre><code>1. Open https://br.acity.me/sheets
2. Add the Apps Script once
3. Use =BR_LANDED_COST(${initialFob}, ${initialFreight}, "${initialUf}", "${initialChannel}", ${initialPrice})</code></pre></div>
        </div>
      </div>
    </section>

    <section class="section" id="marketplaces">
      <div class="wrap">
        <span id="fee-cliffs" class="anchor-target" aria-hidden="true"></span>
        <div class="section-heading"><span class="eyebrow">${escapeHtml(copy.cliffEyebrow)}</span><h2>${escapeHtml(copy.cliffTitle)}</h2><p>${escapeHtml(copy.cliffLead)}</p></div>
        <div class="market-grid">
          <article class="market-card"><span class="market-icon">SH</span><h3>Shopee Brasil</h3><p>${escapeHtml(copy.cliffNotes.shopee_br)}</p><small>R$80 · R$100 · R$200</small></article>
          <article class="market-card"><span class="market-icon">ML</span><h3>Mercado Livre</h3><p>${escapeHtml(copy.cliffNotes.mercadolivre)}</p><small>R$79 free-shipping cliff</small></article>
          <article class="market-card"><span class="market-icon">TK</span><h3>TikTok Shop BR</h3><p>${escapeHtml(copy.cliffNotes.tiktok_shop_br)}</p><small>R$50 tier boundary</small></article>
          <article class="market-card"><span class="market-icon">AM</span><h3>Amazon Brasil</h3><p>${escapeHtml(copy.cliffNotes.amazon_br)}</p><small>R$79 fulfillment cliff</small></article>
        </div>
        <div class="cliff-ladder">
          <div class="ladder-heading"><h3>${escapeHtml(copy.cliffEyebrow)}</h3><span class="mono">${escapeHtml(copy.lblPrice)}</span></div>
          <div class="ladder-head" aria-hidden="true"><span></span><div class="track-scale">${scaleTicks}</div><span></span></div>
          <div class="ladder">${ladderRows}</div>
        </div>
      </div>
    </section>

    ${rmbSection}

    <section class="pricing" id="pricing">
      <div class="wrap">
        <div class="section-heading"><span class="eyebrow">${escapeHtml(copy.pricingEyebrow)}</span><h2>${escapeHtml(copy.pricingTitle)}</h2><p>${escapeHtml(copy.pricingLead)}</p></div>
        <div class="pricing-grid">${pricingCards}</div>
        <p class="pricing-foot"><a href="${PARTNERS_URL}" target="_blank" rel="noopener">${escapeHtml(copy.partnerProgram)} <span aria-hidden="true">→</span></a></p>
      </div>
    </section>

    <section class="section closing"><div class="wrap"><h2 class="display">${escapeHtml(copy.closingTitle)}</h2><p>${escapeHtml(copy.closingLead)}</p><div class="hero-actions"><a class="button secondary" href="/sheets">${escapeHtml(copy.ctaSheets)}</a><a class="button primary" href="${pricingHref}">${escapeHtml(copy.ctaPricing)} <span aria-hidden="true">→</span></a></div></div></section>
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

      var tabs = document.querySelectorAll('.tab');
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          var target = tab.getAttribute('data-tab');
          tabs.forEach(function (t) {
            var active = t === tab;
            t.classList.toggle('active', active);
            t.setAttribute('aria-selected', String(active));
          });
          document.querySelectorAll('.code-panel').forEach(function (panel) {
            panel.hidden = panel.id !== 'code-' + target;
          });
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
        row.appendChild(el('span', 'num', result ? fmtUsd(result.totalTaxesUsd) : T.ineligible));
        row.appendChild(el('span', 'num', result ? fmtUsd(result.landedCostUsd) : '—'));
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
        var payload = {
          fobUsd: Number($('fobUsd').value),
          freightUsd: Number($('freightUsd').value),
          destinationUf: $('destinationUf').value,
          regime: $('regime').value,
          channel: $('channel').value,
          retailPriceBrl: Number($('retailPriceBrl').value)
        };

        try {
          var res = await fetch('/v1/demo/landed-cost', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
          var data = await res.json();
          if (!res.ok) {
            errEl.textContent = (res.status === 429 && data.error === 'demo_daily_limit_reached')
              ? (data.message || T.rateLimited)
              : (res.status === 429 ? T.rateLimited : (data.message || data.error || fill(T.requestFailed, { status: res.status })));
            return;
          }
          var lc = data.landedCost;
          var mp = lc.marketplaces && lc.marketplaces[0] ? lc.marketplaces[0] : null;
          var isRts = lc.recommendedRegime === 'remessa_conforme' && !!(lc.remessaConforme && lc.remessaConforme.eligible);
          var activeIcms = isRts ? lc.remessaConforme.icmsRatePct : (lc.formalImport ? lc.formalImport.icmsRatePct : lc.stateReference.internalIcmsPct);
          $('res-regime').textContent = isRts ? T.rtsName : T.formalName;
          $('res-savings').textContent = typeof lc.savingsUsd === 'number' ? fill(T.saves, { x: fmtUsd(lc.savingsUsd) }) : fill(isRts ? T.rtsIcmsNote : T.formalIcmsNote, { uf: lc.destinationUf, pct: activeIcms });
          $('res-landed-usd').textContent = fmtUsd(lc.activeLandedCostUsd);
          $('res-landed-brl').textContent = fmtBrl(lc.activeLandedCostBrl) + ' · FX ' + lc.usdBrlRate.toFixed(2);

          var marginEl = $('res-margin');
          marginEl.classList.remove('pos', 'neg');
          if (mp) {
            marginEl.textContent = fmtPct(mp.netMarginPct);
            marginEl.classList.add(mp.netMarginPct >= 0 ? 'pos' : 'neg');
            $('res-profit').textContent = T.net + ' ' + fmtBrl(mp.netProfitBrl) + ' / ' + fmtUsd(mp.netProfitUsd);
            $('res-breakeven').textContent = fmtBrl(mp.breakEvenRetailPriceBrl);
            var feeText = mp.commissionPct + '% + ' + fmtBrl(mp.fixedFeeBrl) + ' ' + T.fixedFee;
            if (typeof mp.shippingProgramFeeBrl === 'number' && mp.shippingProgramFeeBrl > 0) feeText += ' + ' + fmtBrl(mp.shippingProgramFeeBrl) + ' ' + T.shippingFee;
            $('res-fees').textContent = feeText;
          }

          var rts = lc.remessaConforme && lc.remessaConforme.eligible ? lc.remessaConforme : null;
          var formal = lc.formalImport || null;
          var maxLanded = Math.max(rts ? rts.landedCostUsd : 0, formal ? formal.landedCostUsd : 0) || 1;
          var compare = $('res-compare');
          compare.textContent = '';
          if (lc.remessaConforme) compare.appendChild(barRow(T.rtsName, rts, maxLanded, isRts && !!formal, false));
          if (formal) compare.appendChild(barRow(T.formalName, formal, maxLanded, !isRts && !!lc.remessaConforme, true));

          var tbody = $('res-table-body');
          tbody.textContent = '';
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
          required: ['fobUsd'],
          properties: {
            fobUsd: { type: 'number', minimum: 0.01, maximum: 1000000 },
            freightUsd: { type: 'number', minimum: 0, maximum: 500000, default: 0 },
            insuranceUsd: { type: 'number', minimum: 0, maximum: 100000, default: 0 },
            destinationUf: { type: 'string', enum: [...BRAZIL_UF_CODES], default: 'SP' },
            originUf: { type: 'string', enum: [...BRAZIL_UF_CODES] },
            cep: { type: 'string', description: '8-digit Brazilian CEP (resolved via BrasilAPI v2 / ViaCEP on paid endpoint).' },
            regime: { type: 'string', enum: ['remessa_conforme', 'formal_import', 'compare'], default: 'compare' },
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
