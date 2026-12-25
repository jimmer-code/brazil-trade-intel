import { sanitizeAffiliateRef } from '../billing/creem.ts';
import { PLAN_LIST } from '../billing/plans.ts';
import { DEFAULT_USD_BRL_FALLBACK, evaluateLandedCost, parseLandedCostRequest } from '../tax-engine.ts';
import { BRAZIL_UF_CODES, type BrazilUfCode, type MarketplaceChannel } from '../types.ts';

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

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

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
  trust: Array<{ title: string; desc: string }>;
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
  rateNote: string;
  fxNote: string;
  resRegimeLabel: string;
  resSavingsPlaceholder: string;
  resLandedLabel: string;
  resMarginLabel: string;
  resProfitPlaceholder: string;
  resBreakEvenLabel: string;
  resFeesPlaceholder: string;
  thRegime: string;
  thTotalTaxes: string;
  thLanded: string;
  pricingTitle: string;
  pricingLead: string;
  buyPrefix: string;
  mostPopular: string;
  oneTime: string;
  perMonth: string;
  quickTitle: string;
  quickLead: string;
  compliance: string;
  partnerPrefix: string;
  rmbSectionTitle?: string;
  rmbSectionLead?: string;
}

const LOCALE_COPY: Record<LandingLocale, LocaleCopy> = {
  en: {
    htmlLang: 'en',
    title: 'Brazil Trade Intel — Landed-Cost, Tax & Marketplace API',
    metaDesc: 'Zero-PII API & MCP server for 2026 Brazil Remessa Conforme, formal import cascading tax, 27-UF ICMS/DIFAL, BCB FX, and marketplace fee cliffs.',
    badge: 'Zero-PII • Lei 15.502/2026 Remessa Conforme • 27 Brazilian UFs',
    heroTitle: 'Brazil landed-cost & tax intelligence for APIs and AI agents.',
    heroLead: 'Compute exact Lei 15.502/2026 Remessa Conforme (0% II ≤$50; 60% − $30 above $50) vs. formal import cascading taxes, ICMS “por dentro” across all 27 UFs, live BCB PTAX FX, CEP-to-UF routing, NCM trade momentum, and Shopee / Mercado Livre / TikTok Shop / Amazon BR fee cliffs.',
    ctaTry: 'Try live calculator',
    ctaPricing: 'View USD pricing',
    ctaSheets: 'Free Google Sheets Add-in',
    navCalc: 'Calculator',
    navPricing: 'Pricing',
    navSheets: 'Sheets',
    navApi: 'API & MCP',
    trust: [
      { title: '27 UFs + PA 19% RTS', desc: 'Updated 2026 modal ICMS & interstate DIFAL rules.' },
      { title: '4 marketplace fee engines', desc: 'Shopee R$80/100/200, ML R$79, TikTok R$50 cliffs.' },
      { title: 'REST + JSON-RPC 2.0 MCP', desc: 'Drop straight into backend services or agent toolkits.' },
      { title: 'SHA-256 key vault', desc: 'Plaintext keys are never stored in SQLite or logs.' },
    ],
    calcTitle: 'Interactive landed-cost demo',
    calcLead: 'Powered by POST /v1/demo/landed-cost (deterministic tax & fee math; external scraping connectors disabled on the public demo).',
    lblFob: 'FOB value (USD)',
    lblFreight: 'Freight (USD)',
    lblUf: 'Destination UF',
    lblRegime: 'Tax regime',
    lblChannel: 'Marketplace channel',
    lblPrice: 'Retail price (BRL)',
    optCompare: 'Compare RTS vs. Formal',
    optRts: 'Remessa Conforme (RTS)',
    optFormal: 'Formal Import',
    btnCalc: 'Calculate landed cost',
    btnShare: 'Copy Shareable Diagnosis Link',
    shareCopied: 'Shareable link copied!',
    rateNote: 'Rate limit: 15 req/min per IP',
    fxNote: 'Demo uses default/cached USD/BRL reference FX (R$ 5.50). Paid API keys support live BCB PTAX, CEP routing, Comex Stat & ANVISA checks.',
    resRegimeLabel: 'Recommended regime',
    resSavingsPlaceholder: 'Submit to compare RTS vs. formal',
    resLandedLabel: 'Active landed cost',
    resMarginLabel: 'Marketplace net margin',
    resProfitPlaceholder: 'Net profit after fees',
    resBreakEvenLabel: 'Break-even price',
    resFeesPlaceholder: 'Includes commission & fixed fee',
    thRegime: 'Regime',
    thTotalTaxes: 'Total taxes',
    thLanded: 'Landed USD',
    pricingTitle: 'Simple USD credit pricing',
    pricingLead: 'Instant automated key issuance via Creem.io checkout & HMAC-verified webhooks. Zero lock-in.',
    buyPrefix: 'Buy',
    mostPopular: 'Most popular',
    oneTime: 'one-time',
    perMonth: '/mo',
    quickTitle: 'Integrate in two lines',
    quickLead: 'Authenticate with x-api-key or Authorization: Bearer. Every paid call returns X-Credits-Remaining.',
    compliance: 'Official public Brazil trade & tax reference API; no PII, no personal data resale.',
    partnerPrefix: 'Powered for',
  },
  pt: {
    htmlLang: 'pt-BR',
    title: 'Brazil Trade Intel — Calculadora Lei 15.502/2026, ICMS 27 UFs e API',
    metaDesc: 'API e servidor MCP para vendedores de Mercado Livre, Shopee BR e TikTok Shop BR: Remessa Conforme 2026, importação formal, ICMS por dentro nas 27 UFs e degraus de taxa.',
    badge: 'Zero PII • Lei 15.502/2026 Remessa Conforme • 27 UFs',
    heroTitle: 'Custo landed, ICMS e degraus de taxa para Mercado Livre, Shopee e TikTok Shop.',
    heroLead: 'Calcule com precisão a Lei 15.502/2026 (0% II até US$50; 60% − US$30 acima de US$50) vs. importação formal em cascata, ICMS “por dentro” nas 27 UFs (incluindo PA 19%), câmbio PTAX BCB e alertas de R$79 (ML/Amazon), R$80/100/200 (Shopee) e R$50 (TikTok Shop).',
    ctaTry: 'Testar calculadora',
    ctaPricing: 'Ver planos em USD',
    ctaSheets: 'Fórmula grátis Google Sheets',
    navCalc: 'Calculadora',
    navPricing: 'Planos',
    navSheets: 'Sheets',
    navApi: 'API & MCP',
    trust: [
      { title: '27 UFs + PA 19% RTS', desc: 'ICMS modal 2026, alíquota interestadual e DIFAL.' },
      { title: '4 marketplaces BR', desc: 'Degraus Shopee R$80/100/200, ML R$79 e TikTok R$50.' },
      { title: 'Google Sheets & n8n', desc: 'Fórmula grátis 50 SKUs/mês e nó pronto para automação.' },
      { title: 'API REST + MCP', desc: 'Integre direto no ERP, precificador ou agente de IA.' },
    ],
    calcTitle: 'Simulador interativo de custo landed',
    calcLead: 'Baseado em POST /v1/demo/landed-cost (cálculo determinístico imediato para agências e sellers BR).',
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
    shareCopied: 'Link copiável pronto!',
    rateNote: 'Limite: 15 req/min por IP',
    fxNote: 'A demo usa câmbio de referência USD/BRL R$ 5,50. Chaves pagas consultam PTAX BCB ao vivo, CEP, Comex Stat e ANVISA.',
    resRegimeLabel: 'Regime recomendado',
    resSavingsPlaceholder: 'Envie para comparar RTS vs. formal',
    resLandedLabel: 'Custo landed ativo',
    resMarginLabel: 'Margem líquida',
    resProfitPlaceholder: 'Lucro líquido após taxas',
    resBreakEvenLabel: 'Preço break-even',
    resFeesPlaceholder: 'Inclui comissão e taxa fixa',
    thRegime: 'Regime',
    thTotalTaxes: 'Total impostos',
    thLanded: 'Landed USD',
    pricingTitle: 'Créditos em USD sem fidelidade',
    pricingLead: 'Chave emitida automaticamente via Creem.io com webhook assinado. Use na API, MCP, n8n ou Google Sheets.',
    buyPrefix: 'Assinar',
    mostPopular: 'Mais popular',
    oneTime: 'pagamento único',
    perMonth: '/mês',
    quickTitle: 'Integre em duas linhas',
    quickLead: 'Autentique via x-api-key ou Authorization: Bearer. Cada chamada retorna X-Credits-Remaining.',
    compliance: 'API pública de referência tributária e comércio exterior do Brasil; sem PII.',
    partnerPrefix: 'Configurado para',
  },
  cn: {
    htmlLang: 'zh-CN',
    title: 'Brazil Trade Intel — 2026 巴西新税法到手价计算器 & Shopee/美客多断层预警',
    metaDesc: '专为中国跨境卖家打造的 2026 巴西新税法（Lei 15.502/2026）与 27 州 ICMS 计算引擎，支持 Shopee R$80 / 美客多 R$79 断层预警、免费 Google Sheets/飞书模板、人民币支付宝/微信付款。',
    badge: '零隐私存储 • 2026 巴西新税法 Lei 15.502/2026 • 27 州 ICMS',
    heroTitle: '2026 巴西新税法到手价 & Shopee / 美客多断层预警。',
    heroLead: '精准测算 Remessa Conforme（≤$50 免 II 关税；>$50 按 60% − $30 减免）对比正式进口级联税率、27 州 ICMS 价内税（含帕拉州 PA 19%），实时预警 Shopee R$80/100/200、美客多 R$79、TikTok Shop R$50 平台佣金断层。',
    ctaTry: '立即在线测算',
    ctaPricing: '查看人民币 / 美元套餐',
    ctaSheets: '免费 Google Sheets / 飞书模板',
    navCalc: '税费测算',
    navPricing: '套餐价格',
    navSheets: '表格公式',
    navApi: 'API & MCP',
    trust: [
      { title: '2026 新税法 + 27 州', desc: '覆盖 PA 19% 等 2026 最新 ICMS 与 DIFAL 规则。' },
      { title: '4 大平台断层预警', desc: 'Shopee R$80/100/200、美客多 R$79、TikTok R$50。' },
      { title: '免费表格公式 50次/月', desc: 'Google Sheets & 飞书多维表格零代码接入。' },
      { title: '支持人民币付款', desc: '面包多Pay 支付宝/微信 ¥139 永久包 / ¥349 月卡。' },
    ],
    calcTitle: '交互式巴西到手价与毛利测算器',
    calcLead: '由 POST /v1/demo/landed-cost 驱动（确定性税费与平台佣金算法，结果秒出）。',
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
    rateNote: '频率限制：15 次/分钟/IP',
    fxNote: '演示默认采用 USD/BRL 参考汇率 R$ 5.50。付费 API Key 支持实时央行 PTAX 汇率、CEP 州识别、Comex Stat 与 ANVISA 查询。',
    resRegimeLabel: '推荐清关方案',
    resSavingsPlaceholder: '提交后自动对比直邮与正式进口',
    resLandedLabel: '当前到手成本',
    resMarginLabel: '平台净利率',
    resProfitPlaceholder: '扣除佣金及固定费后净利润',
    resBreakEvenLabel: '保本零售价',
    resFeesPlaceholder: '含佣金与平台固定费',
    thRegime: '方案',
    thTotalTaxes: '总税费',
    thLanded: '到手 USD',
    pricingTitle: '美元 Credit 套餐（国际卡 / Creem.io）',
    pricingLead: '海外信用卡付款后自动签发 API Key（支持 REST / MCP / n8n / Google Sheets）。',
    buyPrefix: '购买',
    mostPopular: '最受欢迎',
    oneTime: '买断永久有效',
    perMonth: '/月',
    quickTitle: '两行代码接入 ERP / AI Agent',
    quickLead: '使用 x-api-key 或 Authorization: Bearer 鉴权，每次调用在响应头返回 X-Credits-Remaining。',
    compliance: '巴西公开税费与贸易参考 API，零个人隐私数据存储。',
    partnerPrefix: '专属合作版',
    rmbSectionTitle: '人民币套餐（面包多Pay · 支付宝 / 微信）',
    rmbSectionLead: '无需海外信用卡！付款后通过同一套 SQLite 账本自动签发 API Key，发往您的下单邮箱，全球 API / 表格公式通用。',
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
  const regimeShort = lc.recommendedRegime === 'remessa_conforme' ? 'RTS' : 'Formal';
  const icms = lc.remessaConforme?.eligible
    ? lc.remessaConforme.icmsRatePct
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

export function renderLocalizedLandingHtml(locale: LandingLocale, shareCtx: ShareContext = {}): string {
  const copy = LOCALE_COPY[locale];
  const og = buildDynamicOg(locale, shareCtx);

  const initialFob = shareCtx.fob ?? 25;
  const initialFreight = shareCtx.freight ?? 5;
  const initialUf = shareCtx.uf ?? 'SP';
  const initialChannel = shareCtx.ch ?? 'shopee_br';
  const initialPrice = shareCtx.price ?? 85;
  const safeRef = shareCtx.ref ?? '';
  const safeBrand = shareCtx.brand ?? '';

  const ufOptions = BRAZIL_UF_CODES.map(
    uf => `<option value="${uf}"${uf === initialUf ? ' selected' : ''}>${uf}</option>`,
  ).join('');

  const channelOptions = [
    { value: 'shopee_br', label: 'Shopee Brasil' },
    { value: 'tiktok_shop_br', label: 'TikTok Shop Brasil' },
    { value: 'mercadolivre', label: 'Mercado Livre Brasil' },
    { value: 'amazon_br', label: 'Amazon Brasil' },
  ].map(
    ch => `<option value="${ch.value}"${ch.value === initialChannel ? ' selected' : ''}>${ch.label}</option>`,
  ).join('');

  const trustHtml = copy.trust.map(
    item => `<div class="trust-item"><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.desc)}</span></div>`,
  ).join('');

  const pricingCards = PLAN_LIST.map(plan => {
    const cadence = plan.billing === 'one_time' ? copy.oneTime : copy.perMonth;
    const featureItems = plan.features.map(f => `<li>${escapeHtml(f)}</li>`).join('');
    const highlightClass = plan.code === 'pro_monthly' ? ' card-featured' : '';
    const badge = plan.code === 'pro_monthly' ? `<span class="pill-accent">${escapeHtml(copy.mostPopular)}</span>` : '';
    return `
      <article class="card pricing-card${highlightClass}" data-plan="${plan.code}">
        <div class="pricing-head">
          <h3>${escapeHtml(plan.name)}</h3>
          ${badge}
        </div>
        <div class="price-row">
          <span class="price">$${plan.priceUsd}</span>
          <span class="cadence">${escapeHtml(cadence)}</span>
        </div>
        <p class="credits-label">${escapeHtml(plan.creditsLabel)}</p>
        <p class="plan-desc">${escapeHtml(plan.description)}</p>
        <ul class="feature-list">${featureItems}</ul>
        <form class="checkout-form" data-plan-code="${plan.code}">
          <label class="sr-only" for="email-${plan.code}">Work email for ${escapeHtml(plan.name)}</label>
          <input id="email-${plan.code}" name="email" type="email" required placeholder="you@company.com" autocomplete="email" />
          <button type="submit" class="btn ${plan.code === 'pro_monthly' ? 'btn-primary' : 'btn-secondary'}">
            ${escapeHtml(copy.buyPrefix)} ${escapeHtml(plan.name)}
          </button>
          <div class="checkout-status" aria-live="polite"></div>
        </form>
      </article>
    `;
  }).join('');

  const rmbSection = locale === 'cn' ? `
    <section id="rmb-pricing">
      <div class="section-head">
        <h2>${escapeHtml(copy.rmbSectionTitle ?? '')}</h2>
        <p>${escapeHtml(copy.rmbSectionLead ?? '')}</p>
      </div>
      <div class="rmb-grid">
        <article class="card pricing-card">
          <div class="pricing-head"><h3>永久包（5,000 次）</h3><span class="pill-accent">cn_starter_5k</span></div>
          <div class="price-row"><span class="price">¥139</span><span class="cadence">一次买断</span></div>
          <p class="credits-label">5,000 次 API / MCP / 表格调用（永不过期）</p>
          <ul class="feature-list">
            <li>支持支付宝 / 微信（面包多Pay）</li>
            <li>实时 BCB PTAX 汇率与 27 州 ICMS</li>
            <li>Shopee / 美客多 / TikTok 断层预警</li>
          </ul>
          <a href="#quickstart" class="btn btn-primary">面包多Pay Webhook 自动发卡</a>
        </article>
        <article class="card pricing-card card-featured">
          <div class="pricing-head"><h3>专业月卡（25,000 次）</h3><span class="pill-accent">cn_pro_25k</span></div>
          <div class="price-row"><span class="price">¥349</span><span class="cadence">/月</span></div>
          <p class="credits-label">25,000 次 API / MCP / 表格调用</p>
          <ul class="feature-list">
            <li>适合选品团队、ERP 插件与 n8n 自动改价</li>
            <li>CEP 自动识别州 + Comex Stat 贸易趋势</li>
            <li>ANVISA 美妆合规门槛查询</li>
          </ul>
          <a href="/sheets" class="btn btn-secondary">先用免费 50 次/月 Google Sheets 模板</a>
        </article>
      </div>
    </section>
  ` : '';

  const partnerBanner = safeBrand
    ? `<div id="partner-banner" class="partner-banner"><div class="container">${escapeHtml(copy.partnerPrefix)} <strong id="partner-brand-text">${escapeHtml(safeBrand)}</strong> &times; Brazil Trade Intel</div></div>`
    : `<div id="partner-banner" class="partner-banner hidden"><div class="container">${escapeHtml(copy.partnerPrefix)} <strong id="partner-brand-text"></strong> &times; Brazil Trade Intel</div></div>`;

  return `<!doctype html>
<html lang="${escapeHtml(copy.htmlLang)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(og.title)}</title>
  <meta name="description" content="${escapeHtml(og.description)}" />
  <meta property="og:title" content="${escapeHtml(og.title)}" />
  <meta property="og:description" content="${escapeHtml(og.description)}" />
  <meta property="og:type" content="website" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${escapeHtml(og.title)}" />
  <meta name="twitter:description" content="${escapeHtml(og.description)}" />
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --ink: #0f172a;
      --muted: #475569;
      --subtle: #64748b;
      --border: #e2e8f0;
      --border-strong: #cbd5e1;
      --accent: #047857;
      --accent-hover: #065f46;
      --accent-soft: #ecfdf5;
      --accent-border: #a7f3d0;
      --warn-bg: #fffbeb;
      --warn-border: #fde68a;
      --warn-ink: #92400e;
      --err-ink: #b91c1c;
      --code-bg: #0f172a;
      --code-ink: #e2e8f0;
      --radius: 12px;
      --shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -12px rgba(15, 23, 42, 0.08);
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    code, pre, .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .sr-only {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
    }
    .container { max-width: 1120px; margin: 0 auto; padding: 0 20px; }
    .partner-banner {
      background: #0f172a; color: #f8fafc; font-size: 13px; padding: 7px 0; text-align: center;
    }
    .partner-banner strong { color: #6ee7b7; }
    header {
      position: sticky; top: 0; z-index: 20;
      background: rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--border);
    }
    .nav {
      display: flex; align-items: center; justify-content: space-between;
      height: 64px; gap: 16px;
    }
    .brand {
      display: flex; align-items: center; gap: 10px;
      font-weight: 700; color: var(--ink); letter-spacing: -0.02em; font-size: 16px;
    }
    .brand-mark {
      width: 28px; height: 28px; border-radius: 7px;
      background: var(--accent); color: #fff;
      display: inline-flex; align-items: center; justify-content: center;
      font-size: 13px; font-weight: 800; letter-spacing: -0.03em;
    }
    .nav-links { display: flex; align-items: center; gap: 16px; font-size: 14px; }
    .nav-links a { color: var(--muted); font-weight: 500; }
    .nav-links a:hover, .nav-links a.active-lang { color: var(--accent); text-decoration: none; font-weight: 700; }
    .lang-switch { display: inline-flex; gap: 8px; padding-left: 10px; border-left: 1px solid var(--border); font-size: 12.5px; }
    .hero { padding: 52px 0 36px; }
    .badge {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 5px 12px; border-radius: 999px;
      background: var(--accent-soft); border: 1px solid var(--accent-border);
      color: var(--accent); font-size: 12px; font-weight: 600; letter-spacing: 0.01em;
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
    h1 {
      margin: 18px 0 14px;
      font-size: clamp(30px, 5vw, 46px);
      line-height: 1.09;
      letter-spacing: -0.035em;
      max-width: 820px;
    }
    .lead { font-size: 17px; color: var(--muted); max-width: 700px; margin: 0 0 24px; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 12px; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center;
      padding: 10px 18px; border-radius: 8px; font-size: 14px; font-weight: 600;
      border: 1px solid transparent; cursor: pointer; transition: background 0.15s, border-color 0.15s;
      text-decoration: none;
    }
    .btn:hover { text-decoration: none; }
    .btn-primary { background: var(--accent); color: #fff; }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-secondary { background: var(--surface); color: var(--ink); border-color: var(--border-strong); }
    .btn-secondary:hover { background: #f1f5f9; }
    .btn:disabled { opacity: 0.65; cursor: not-allowed; }
    .trust-strip {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px; margin-top: 34px;
    }
    .trust-item {
      background: var(--surface); border: 1px solid var(--border); border-radius: 10px;
      padding: 14px 16px;
    }
    .trust-item strong { display: block; font-size: 14px; color: var(--ink); }
    .trust-item span { font-size: 12.5px; color: var(--subtle); }
    section { padding: 34px 0; }
    .section-head { margin-bottom: 20px; }
    .section-head h2 { margin: 0 0 6px; font-size: 26px; letter-spacing: -0.025em; }
    .section-head p { margin: 0; color: var(--muted); font-size: 15px; }
    .card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius); box-shadow: var(--shadow); padding: 22px;
    }
    .calc-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 20px; }
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .field label { display: block; font-size: 12.5px; font-weight: 600; color: var(--muted); margin-bottom: 5px; }
    .field input, .field select {
      width: 100%; padding: 9px 11px; border-radius: 8px;
      border: 1px solid var(--border-strong); font-size: 14px; color: var(--ink); background: #fff;
    }
    .field input:focus, .field select:focus { outline: 2px solid var(--accent-border); border-color: var(--accent); }
    .calc-note { font-size: 12px; color: var(--subtle); margin: 12px 0 0; }
    .calc-actions { margin-top: 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .share-status { font-size: 12.5px; color: var(--accent); font-weight: 600; min-height: 18px; }
    .metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; }
    .metric { border: 1px solid var(--border); border-radius: 9px; padding: 11px 13px; background: #f8fafc; }
    .metric-label { font-size: 11.5px; color: var(--subtle); text-transform: uppercase; letter-spacing: 0.04em; }
    .metric-value { font-size: 19px; font-weight: 700; margin-top: 2px; color: var(--ink); }
    .metric-sub { font-size: 12px; color: var(--muted); }
    .regime-table { width: 100%; border-collapse: collapse; font-size: 13.5px; margin-top: 8px; }
    .regime-table th, .regime-table td { padding: 8px 6px; border-bottom: 1px solid var(--border); text-align: left; }
    .regime-table th { color: var(--subtle); font-weight: 600; font-size: 12px; }
    .regime-table td.num, .regime-table th.num { text-align: right; }
    .warning-box {
      margin-top: 12px; padding: 10px 12px; border-radius: 8px;
      background: var(--warn-bg); border: 1px solid var(--warn-border);
      color: var(--warn-ink); font-size: 13px;
    }
    .error-msg { color: var(--err-ink); font-size: 13px; margin-top: 8px; }
    .pricing-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
    .rmb-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
    .pricing-card { display: flex; flex-direction: column; }
    .card-featured { border-color: var(--accent); box-shadow: 0 1px 2px rgba(4, 120, 87, 0.08), 0 12px 28px -12px rgba(4, 120, 87, 0.22); }
    .pricing-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .pricing-head h3 { margin: 0; font-size: 18px; }
    .pill-accent {
      font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent); border: 1px solid var(--accent-border);
    }
    .price-row { display: flex; align-items: baseline; gap: 5px; margin: 14px 0 4px; }
    .price { font-size: 36px; font-weight: 800; letter-spacing: -0.03em; }
    .cadence { color: var(--subtle); font-size: 14px; }
    .credits-label { font-weight: 600; font-size: 13.5px; color: var(--accent); margin: 0 0 10px; }
    .plan-desc { color: var(--muted); font-size: 13.5px; margin: 0 0 14px; }
    .feature-list { list-style: none; padding: 0; margin: 0 0 18px; flex: 1; font-size: 13.5px; color: var(--ink); }
    .feature-list li { padding: 4px 0 4px 18px; position: relative; }
    .feature-list li::before { content: "✓"; position: absolute; left: 0; color: var(--accent); font-weight: 700; }
    .checkout-form { display: flex; flex-direction: column; gap: 8px; }
    .checkout-form input { padding: 9px 11px; border-radius: 8px; border: 1px solid var(--border-strong); font-size: 13.5px; }
    .checkout-status { font-size: 12.5px; color: var(--muted); min-height: 18px; }
    .tabs { display: flex; gap: 8px; margin-bottom: 12px; }
    .tab {
      padding: 6px 12px; border-radius: 7px; font-size: 13px; font-weight: 600;
      border: 1px solid var(--border-strong); background: var(--surface); color: var(--muted); cursor: pointer;
    }
    .tab.active { background: var(--ink); color: #fff; border-color: var(--ink); }
    pre.code {
      margin: 0; padding: 16px; border-radius: 10px; background: var(--code-bg);
      color: var(--code-ink); overflow-x: auto; font-size: 12.5px; line-height: 1.55;
    }
    .hidden { display: none; }
    footer {
      margin-top: 40px; border-top: 1px solid var(--border); background: var(--surface); padding: 26px 0 36px;
      font-size: 13px; color: var(--subtle);
    }
    .footer-inner { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
    .footer-links { display: flex; gap: 16px; flex-wrap: wrap; }
    .compliance { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--border); color: var(--muted); font-size: 12.5px; }
    @media (max-width: 900px) { .calc-grid, .pricing-grid, .rmb-grid { grid-template-columns: 1fr; } }
    @media (max-width: 600px) {
      .nav-links a.hide-mobile { display: none; }
      .form-grid, .metrics { grid-template-columns: 1fr; }
      .hero { padding-top: 32px; }
    }
  </style>
</head>
<body>
  ${partnerBanner}
  <header>
    <div class="container nav">
      <a href="${locale === 'en' ? '/' : `/${locale}`}" class="brand">
        <span class="brand-mark">BT</span>
        <span>Brazil Trade Intel</span>
      </a>
      <nav class="nav-links" aria-label="Primary">
        <a href="#calculator" class="hide-mobile">${escapeHtml(copy.navCalc)}</a>
        <a href="#pricing">${escapeHtml(copy.navPricing)}</a>
        <a href="/sheets">${escapeHtml(copy.navSheets)}</a>
        <a href="#quickstart" class="hide-mobile">${escapeHtml(copy.navApi)}</a>
        <span class="lang-switch">
          <a href="/" class="${locale === 'en' ? 'active-lang' : ''}">EN</a>
          <a href="/pt" class="${locale === 'pt' ? 'active-lang' : ''}">PT</a>
          <a href="/cn" class="${locale === 'cn' ? 'active-lang' : ''}">中文</a>
        </span>
      </nav>
    </div>
  </header>

  <main class="container">
    <section class="hero">
      <span class="badge"><span class="dot"></span>${escapeHtml(copy.badge)}</span>
      <h1>${escapeHtml(copy.heroTitle)}</h1>
      <p class="lead">${escapeHtml(copy.heroLead)}</p>
      <div class="hero-actions">
        <a href="#calculator" class="btn btn-primary">${escapeHtml(copy.ctaTry)}</a>
        <a href="${locale === 'cn' ? '#rmb-pricing' : '#pricing'}" class="btn btn-secondary">${escapeHtml(copy.ctaPricing)}</a>
        <a href="/sheets" class="btn btn-secondary">${escapeHtml(copy.ctaSheets)}</a>
      </div>
      <div class="trust-strip">${trustHtml}</div>
    </section>

    <section id="calculator">
      <div class="section-head">
        <h2>${escapeHtml(copy.calcTitle)}</h2>
        <p>${escapeHtml(copy.calcLead)}</p>
      </div>
      <div class="calc-grid">
        <form id="demo-form" class="card" data-affiliate-ref="${escapeHtml(safeRef)}" data-brand="${escapeHtml(safeBrand)}">
          <div class="form-grid">
            <div class="field">
              <label for="fobUsd">${escapeHtml(copy.lblFob)}</label>
              <input id="fobUsd" name="fobUsd" type="number" step="0.01" min="0.01" value="${initialFob}" required />
            </div>
            <div class="field">
              <label for="freightUsd">${escapeHtml(copy.lblFreight)}</label>
              <input id="freightUsd" name="freightUsd" type="number" step="0.01" min="0" value="${initialFreight}" required />
            </div>
            <div class="field">
              <label for="destinationUf">${escapeHtml(copy.lblUf)}</label>
              <select id="destinationUf" name="destinationUf">${ufOptions}</select>
            </div>
            <div class="field">
              <label for="regime">${escapeHtml(copy.lblRegime)}</label>
              <select id="regime" name="regime">
                <option value="compare" selected>${escapeHtml(copy.optCompare)}</option>
                <option value="remessa_conforme">${escapeHtml(copy.optRts)}</option>
                <option value="formal_import">${escapeHtml(copy.optFormal)}</option>
              </select>
            </div>
            <div class="field">
              <label for="channel">${escapeHtml(copy.lblChannel)}</label>
              <select id="channel" name="channel">${channelOptions}</select>
            </div>
            <div class="field">
              <label for="retailPriceBrl">${escapeHtml(copy.lblPrice)}</label>
              <input id="retailPriceBrl" name="retailPriceBrl" type="number" step="0.01" min="0.01" value="${initialPrice}" required />
            </div>
          </div>
          <div class="calc-actions">
            <button type="submit" id="calc-submit" class="btn btn-primary">${escapeHtml(copy.btnCalc)}</button>
            <button type="button" id="copy-share-btn" class="btn btn-secondary">${escapeHtml(copy.btnShare)}</button>
            <span id="share-status" class="share-status" aria-live="polite"></span>
          </div>
          <p class="calc-note">${escapeHtml(copy.rateNote)} &bull; ${escapeHtml(copy.fxNote)}</p>
          <div id="calc-error" class="error-msg" role="alert"></div>
        </form>

        <div class="card" id="calc-results" aria-live="polite">
          <div class="metrics">
            <div class="metric">
              <div class="metric-label">${escapeHtml(copy.resRegimeLabel)}</div>
              <div class="metric-value" id="res-regime">&mdash;</div>
              <div class="metric-sub" id="res-savings">${escapeHtml(copy.resSavingsPlaceholder)}</div>
            </div>
            <div class="metric">
              <div class="metric-label">${escapeHtml(copy.resLandedLabel)}</div>
              <div class="metric-value" id="res-landed-usd">&mdash;</div>
              <div class="metric-sub" id="res-landed-brl">FX: R$ 5.50 / USD</div>
            </div>
            <div class="metric">
              <div class="metric-label">${escapeHtml(copy.resMarginLabel)}</div>
              <div class="metric-value" id="res-margin">&mdash;</div>
              <div class="metric-sub" id="res-profit">${escapeHtml(copy.resProfitPlaceholder)}</div>
            </div>
            <div class="metric">
              <div class="metric-label">${escapeHtml(copy.resBreakEvenLabel)}</div>
              <div class="metric-value" id="res-breakeven">&mdash;</div>
              <div class="metric-sub" id="res-fees">${escapeHtml(copy.resFeesPlaceholder)}</div>
            </div>
          </div>
          <table class="regime-table" aria-label="Tax regime breakdown">
            <thead>
              <tr>
                <th>${escapeHtml(copy.thRegime)}</th>
                <th class="num">II</th>
                <th class="num">ICMS</th>
                <th class="num">${escapeHtml(copy.thTotalTaxes)}</th>
                <th class="num">${escapeHtml(copy.thLanded)}</th>
              </tr>
            </thead>
            <tbody id="res-table-body">
              <tr><td colspan="5" style="color: var(--subtle);">Calculating&hellip;</td></tr>
            </tbody>
          </table>
          <div id="res-warnings"></div>
        </div>
      </div>
    </section>

    ${rmbSection}

    <section id="pricing">
      <div class="section-head">
        <h2>${escapeHtml(copy.pricingTitle)}</h2>
        <p>${escapeHtml(copy.pricingLead)}</p>
      </div>
      <div class="pricing-grid">${pricingCards}</div>
    </section>

    <section id="quickstart">
      <div class="section-head">
        <h2>${escapeHtml(copy.quickTitle)}</h2>
        <p>${escapeHtml(copy.quickLead)}</p>
      </div>
      <div class="card">
        <div class="tabs" role="tablist">
          <button type="button" class="tab active" data-tab="curl" role="tab" aria-selected="true">REST (curl)</button>
          <button type="button" class="tab" data-tab="mcp" role="tab" aria-selected="false">MCP (JSON-RPC 2.0)</button>
        </div>
        <pre id="code-curl" class="code"><code>curl -sS -X POST https://br.acity.me/v1/landed-cost \\
  -H "content-type: application/json" \\
  -H "x-api-key: bti_live_your_key_here" \\
  -d '{
    "fobUsd": ${initialFob},
    "freightUsd": ${initialFreight},
    "destinationUf": "${initialUf}",
    "regime": "compare",
    "channel": "${initialChannel}",
    "retailPriceBrl": ${initialPrice}
  }'</code></pre>
        <pre id="code-mcp" class="code hidden"><code>curl -sS -X POST https://br.acity.me/mcp \\
  -H "content-type: application/json" \\
  -H "x-api-key: bti_live_your_key_here" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "calculate_brazil_landed_cost",
      "arguments": {
        "fobUsd": ${initialFob},
        "freightUsd": ${initialFreight},
        "destinationUf": "${initialUf}",
        "channel": "${initialChannel}",
        "retailPriceBrl": ${initialPrice}
      }
    }
  }'</code></pre>
      </div>
    </section>
  </main>

  <footer>
    <div class="container">
      <div class="footer-inner">
        <div><strong>Brazil Trade Intel</strong> &bull; Developer API &amp; MCP Server</div>
        <div class="footer-links">
          <a href="/sheets">/sheets</a>
          <a href="/pt">/pt</a>
          <a href="/cn">/cn</a>
          <a href="https://apify.com/jimmer_intel/brazil-trade-intel" target="_blank" rel="noopener">Apify PPE</a>
          <a href="https://affiliates.creem.io/join/brazil-trade-partners" target="_blank" rel="noopener">Partners (25%)</a>
          <a href="https://github.com/jimmer-code/brazil-trade-intel" target="_blank" rel="noopener">GitHub</a>
          <a href="/llms.txt">/llms.txt</a>
          <a href="/openapi.json">/openapi.json</a>
          <a href="/v1/healthz">/v1/healthz</a>
        </div>
      </div>
      <p class="compliance">${escapeHtml(copy.compliance)}</p>
    </div>
  </footer>

  <script>
    (function () {
      var shareCopiedLabel = ${JSON.stringify(copy.shareCopied)};
      var params = new URLSearchParams(window.location.search);
      var affiliateRef = (params.get('ref') || document.getElementById('demo-form').getAttribute('data-affiliate-ref') || '').trim().slice(0, 64);
      var brandParam = (params.get('brand') || '').trim().slice(0, 40);

      // Strictly render white-label brand via textContent (XSS-safe).
      if (brandParam) {
        var banner = document.getElementById('partner-banner');
        var brandText = document.getElementById('partner-brand-text');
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
          document.getElementById('code-curl').classList.toggle('hidden', target !== 'curl');
          document.getElementById('code-mcp').classList.toggle('hidden', target !== 'mcp');
        });
      });

      function fmtUsd(v) { return typeof v === 'number' ? '$' + v.toFixed(2) : '—'; }
      function fmtBrl(v) { return typeof v === 'number' ? 'R$ ' + v.toFixed(2) : '—'; }
      function fmtPct(v) { return typeof v === 'number' ? v.toFixed(1) + '%' : '—'; }

      function setRow(tbody, label, ii, icms, taxes, landed) {
        var tr = document.createElement('tr');
        [label, ii, icms, taxes, landed].forEach(function (val, idx) {
          var td = document.createElement('td');
          if (idx > 0) td.className = 'num mono';
          td.textContent = val;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      }

      function buildShareUrl() {
        var u = new URL(window.location.href);
        u.search = '';
        u.hash = '';
        u.searchParams.set('fob', document.getElementById('fobUsd').value);
        u.searchParams.set('freight', document.getElementById('freightUsd').value);
        u.searchParams.set('uf', document.getElementById('destinationUf').value);
        u.searchParams.set('ch', document.getElementById('channel').value);
        u.searchParams.set('price', document.getElementById('retailPriceBrl').value);
        if (affiliateRef) u.searchParams.set('ref', affiliateRef);
        if (brandParam) u.searchParams.set('brand', brandParam);
        return u.toString();
      }

      document.getElementById('copy-share-btn').addEventListener('click', function () {
        var shareUrl = buildShareUrl();
        var statusEl = document.getElementById('share-status');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(function () {
            statusEl.textContent = shareCopiedLabel;
          }).catch(function () {
            statusEl.textContent = shareUrl;
          });
        } else {
          statusEl.textContent = shareUrl;
        }
      });

      async function runDemoCalculation() {
        var errEl = document.getElementById('calc-error');
        var btn = document.getElementById('calc-submit');
        errEl.textContent = '';
        btn.disabled = true;

        var payload = {
          fobUsd: Number(document.getElementById('fobUsd').value),
          freightUsd: Number(document.getElementById('freightUsd').value),
          destinationUf: document.getElementById('destinationUf').value,
          regime: document.getElementById('regime').value,
          channel: document.getElementById('channel').value,
          retailPriceBrl: Number(document.getElementById('retailPriceBrl').value)
        };

        try {
          var res = await fetch('/v1/demo/landed-cost', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload)
          });
          var data = await res.json();
          if (!res.ok) {
            errEl.textContent = data.message || data.error || ('Request failed (HTTP ' + res.status + ')');
            return;
          }

          var lc = data.landedCost;
          var mp = lc.marketplaces && lc.marketplaces[0] ? lc.marketplaces[0] : null;
          var regimeLabel = lc.recommendedRegime === 'remessa_conforme' ? 'Remessa Conforme' : 'Formal Import';
          document.getElementById('res-regime').textContent = regimeLabel;
          document.getElementById('res-savings').textContent =
            typeof lc.savingsUsd === 'number'
              ? 'Saves ' + fmtUsd(lc.savingsUsd) + ' vs. alternative'
              : 'UF ' + lc.destinationUf + ' (' + lc.stateReference.remessaConformeIcmsPct + '% RTS ICMS)';

          document.getElementById('res-landed-usd').textContent = fmtUsd(lc.activeLandedCostUsd);
          document.getElementById('res-landed-brl').textContent =
            fmtBrl(lc.activeLandedCostBrl) + ' (FX ' + lc.usdBrlRate.toFixed(2) + ')';

          if (mp) {
            document.getElementById('res-margin').textContent = fmtPct(mp.netMarginPct);
            document.getElementById('res-profit').textContent =
              'Net ' + fmtBrl(mp.netProfitBrl) + ' / ' + fmtUsd(mp.netProfitUsd);
            document.getElementById('res-breakeven').textContent = fmtBrl(mp.breakEvenRetailPriceBrl);
            document.getElementById('res-fees').textContent =
              mp.commissionPct + '% + ' + fmtBrl(mp.fixedFeeBrl) + ' fixed';
          }

          var tbody = document.getElementById('res-table-body');
          tbody.textContent = '';
          if (lc.remessaConforme) {
            var r = lc.remessaConforme;
            if (r.eligible) {
              setRow(tbody, 'Remessa Conforme', fmtUsd(r.iiUsd), fmtUsd(r.icmsUsd) + ' (' + r.icmsRatePct + '%)', fmtUsd(r.totalTaxesUsd), fmtUsd(r.landedCostUsd));
            } else {
              setRow(tbody, 'Remessa Conforme', 'Ineligible', 'Cap $3,000', '—', '—');
            }
          }
          if (lc.formalImport) {
            var f = lc.formalImport;
            setRow(tbody, 'Formal Import', fmtUsd(f.iiUsd), fmtUsd(f.icmsUsd) + ' (' + f.icmsRatePct + '%)', fmtUsd(f.totalTaxesUsd), fmtUsd(f.landedCostUsd));
          }

          var warnContainer = document.getElementById('res-warnings');
          warnContainer.textContent = '';
          var warnings = (mp && Array.isArray(mp.cliffWarnings)) ? mp.cliffWarnings : [];
          warnings.forEach(function (w) {
            var box = document.createElement('div');
            box.className = 'warning-box';
            box.textContent = w.message;
            warnContainer.appendChild(box);
          });
        } catch (e) {
          errEl.textContent = 'Network error while running demo calculation.';
        } finally {
          btn.disabled = false;
        }
      }

      document.getElementById('demo-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        runDemoCalculation();
      });

      document.querySelectorAll('.checkout-form').forEach(function (form) {
        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          var planCode = form.getAttribute('data-plan-code');
          var emailInput = form.querySelector('input[name="email"]');
          var statusEl = form.querySelector('.checkout-status');
          var btn = form.querySelector('button[type="submit"]');
          statusEl.textContent = 'Creating secure Creem.io checkout...';
          btn.disabled = true;
          try {
            var checkoutPayload = { planCode: planCode, email: emailInput.value.trim() };
            if (affiliateRef) checkoutPayload.ref = affiliateRef;
            var res = await fetch('/v1/checkout', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(checkoutPayload)
            });
            var data = await res.json();
            if (!res.ok) {
              statusEl.textContent = data.message || data.error || ('Checkout unavailable (HTTP ' + res.status + ')');
              return;
            }
            if (data.checkoutUrl) {
              statusEl.textContent = 'Redirecting to Creem.io (' + data.mode + ' mode)...';
              window.location.href = data.checkoutUrl;
            }
          } catch (e) {
            statusEl.textContent = 'Unable to reach checkout endpoint.';
          } finally {
            btn.disabled = false;
          }
        });
      });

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
- **Starter Credits** (\`starter_credits\`): $19 one-time — 5,000 credits (never expires) | RMB: \`cn_starter_5k\` ¥139
- **Pro Monthly** (\`pro_monthly\`): $49/month — 25,000 credits/month | RMB: \`cn_pro_25k\` ¥349
- **Scale Monthly** (\`scale_monthly\`): $149/month — 100,000 credits/month
- **Apify Store Pay-Per-Event (PPE) & Standby MCP**: https://apify.com/jimmer_intel/brazil-trade-intel ($0.004 core / $0.001 CEP / $0.002 Comex Stat / $0.002 ANVISA)
- **Official MCP Registry**: \`io.github.jimmer-code/brazil-trade-intel\` (https://registry.modelcontextprotocol.io)
- **Partner Program (25% Lifetime + 5% Tier-2)**: https://affiliates.creem.io/join/brazil-trade-partners
- **Open-Source Repository**: https://github.com/jimmer-code/brazil-trade-intel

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
- \`GET ${origin}/sheets\` — Free Google Sheets & Feishu/Lark formula setup guide (50 free calls/mo)
- \`GET ${origin}/llms.txt\` — Machine-readable summary for AI agents & search
- \`GET ${origin}/openapi.json\` — OpenAPI 3.1.0 specification
- \`GET ${origin}/v1/healthz\` — Public liveness/DB status (\`{ status, version, dbOk, uptimeSec }\`)
- \`GET ${origin}/v1/admin/stats\` — Aggregate non-PII billing stats (Bearer \`ADMIN_TOKEN\` required)
- \`POST ${origin}/v1/demo/landed-cost\` — Rate-limited deterministic demo (15 req/min/IP, scrapers disabled)
- \`POST ${origin}/v1/sheets/calc\` — Google Sheets & Feishu calculation endpoint (50 free/mo per SHA-256 email hash, or paid \`apiKey\`)
- \`POST ${origin}/v1/landed-cost\` — Authenticated landed-cost & trade intel API (\`x-api-key\` or \`Authorization: Bearer\`; debits \`billableEvents\` credits; returns \`X-Credits-Remaining\`)
- \`POST ${origin}/mcp\` — Streamable JSON-RPC 2.0 MCP server (\`initialize\`, \`tools/list\`, \`tools/call\` for \`calculate_brazil_landed_cost\` and \`get_brazil_trade_intel\`)
- \`POST ${origin}/v1/checkout\` — Creates a Creem.io checkout session in USD (passes optional \`ref\` as \`metadata.affiliate_ref\`)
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
      '/v1/sheets/calc': {
        post: {
          summary: 'Google Sheets & Feishu calculation endpoint (50 free/mo per SHA-256 email hash, or paid API key)',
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
