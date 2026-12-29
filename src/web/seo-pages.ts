import {
  DEFAULT_USD_BRL_FALLBACK,
  calculateFormalImport,
  calculateRemessaConforme,
  computeDifalPct,
  evaluateLandedCost,
  getInternalIcmsPct,
  getRemessaIcmsPct,
  getStateFreightReference,
  parseLandedCostRequest,
} from '../tax-engine.ts';
import {
  BRAZIL_UF_CODES,
  type BrazilUfCode,
  type MacroRegion,
  type MarketplaceChannel,
  type TaxRegime,
} from '../types.ts';
import {
  BASE_CSS,
  BRAND_MARK_SVG,
  FONT_LINKS_HTML,
  THEME_INIT_SCRIPT,
  THEME_TOGGLE_HTML,
  THEME_TOGGLE_SCRIPT,
  escapeHtml,
} from './theme.ts';

export type SeoLocale = 'pt' | 'cn' | 'en';

export interface SeoDefaults {
  customsValueUsd: number;
  freightUsd: number;
  destinationUf: BrazilUfCode;
  regime: TaxRegime;
  channel: MarketplaceChannel;
  retailPriceBrl: number;
}

export interface SeoFaq {
  q: string;
  a: string;
}

export interface SeoPageSpec {
  path: string;
  kind: 'scenario' | 'state';
  locale: SeoLocale;
  htmlLang: 'pt-BR' | 'zh-CN' | 'en';
  hreflangGroup?: string;
  uf?: BrazilUfCode;
  title: string;
  metaDescription: string;
  eyebrow: string;
  h1: string;
  lead: string;
  defaults: SeoDefaults;
  comparisonTiersUsd: readonly number[];
  formulaNotes: readonly string[];
  faqs: readonly SeoFaq[];
  relatedPaths: readonly string[];
}

const PARTNERS_URL = 'https://affiliates.creem.io/join/brazil-trade-partners';
const DEFAULT_TIERS_USD: readonly number[] = [30, 49, 51, 100, 300];
const TOP_STATE_UFS: readonly BrazilUfCode[] = ['SP', 'RJ', 'MG', 'PA', 'BA', 'PR'];

const STATE_DISPLAY_NAMES: Record<BrazilUfCode, string> = {
  AC: 'Acre',
  AL: 'Alagoas',
  AP: 'Amapá',
  AM: 'Amazonas',
  BA: 'Bahia',
  CE: 'Ceará',
  DF: 'Distrito Federal',
  ES: 'Espírito Santo',
  GO: 'Goiás',
  MA: 'Maranhão',
  MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais',
  PA: 'Pará',
  PB: 'Paraíba',
  PR: 'Paraná',
  PE: 'Pernambuco',
  PI: 'Piauí',
  RJ: 'Rio de Janeiro',
  RN: 'Rio Grande do Norte',
  RS: 'Rio Grande do Sul',
  RO: 'Rondônia',
  RR: 'Roraima',
  SC: 'Santa Catarina',
  SP: 'São Paulo',
  SE: 'Sergipe',
  TO: 'Tocantins',
};

const CORE_PT_SCENARIO_PATHS: readonly string[] = [
  '/pt/calculadora-remessa-conforme-2026',
  '/pt/calculadora-icms-por-dentro',
  '/pt/calculadora-taxas-shopee-mercado-livre',
  '/pt/calculadora-importacao-china-brasil',
  '/pt/calculadora-difal-importados',
  '/pt/calculadora-lucro-tiktok-shop-brasil',
];

const CHANNELS: ReadonlyArray<{ value: MarketplaceChannel; label: string }> = [
  { value: 'shopee_br', label: 'Shopee Brasil' },
  { value: 'mercadolivre', label: 'Mercado Livre Brasil' },
  { value: 'tiktok_shop_br', label: 'TikTok Shop Brasil' },
  { value: 'amazon_br', label: 'Amazon Brasil' },
];

const CHEVRON_SVG_DATA = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg>',
)}`;

const SCENARIO_SPECS: readonly SeoPageSpec[] = [
  {
    path: '/pt/calculadora-remessa-conforme-2026',
    kind: 'scenario',
    locale: 'pt',
    htmlLang: 'pt-BR',
    hreflangGroup: 'remessa-conforme',
    title: 'Calculadora Remessa Conforme 2026 (Lei 15.502) — II e ICMS 27 UFs',
    metaDescription: 'Simule compras internacionais até US$ 50 e acima de US$ 50 no Remessa Conforme 2026 (Lei 15.502/2026), com dedução de US$ 30 no II e ICMS por dentro nas 27 UFs.',
    eyebrow: 'Lei 15.502/2026 · RTS',
    h1: 'Calculadora Remessa Conforme 2026',
    lead: 'Calcule na hora o imposto de importação (0% até US$ 50; 60% menos US$ 30 acima de US$ 50 até US$ 3.000) e o ICMS “por dentro” atualizado para as 27 UFs, incluindo PA 19%.',
    defaults: {
      customsValueUsd: 55,
      freightUsd: 6,
      destinationUf: 'SP',
      regime: 'compare',
      channel: 'shopee_br',
      retailPriceBrl: 499,
    },
    comparisonTiersUsd: DEFAULT_TIERS_USD,
    formulaNotes: [
      'Faixa até US$ 50,00 (produto + frete + seguro): II = 0%. Apenas ICMS estadual por dentro.',
      'Faixa de US$ 50,01 a US$ 3.000,00: II = max(0, 60% × valor aduaneiro − US$ 30,00).',
      'Base do ICMS “por dentro”: (Valor Aduaneiro + II) ÷ (1 − alíquota ICMS RTS da UF).',
      'Acima de US$ 3.000,00: operação inelegível ao RTS; o motor recomenda importação formal.',
    ],
    faqs: [
      {
        q: 'Qual é a regra do Remessa Conforme em 2026 pela Lei 15.502/2026?',
        a: 'Remessas certificadas de até US$ 50 pagam 0% de Imposto de Importação (II) e recolhem apenas o ICMS estadual. Acima de US$ 50 até US$ 3.000, o II é de 60% com dedução fixa de US$ 30 antes do cálculo do ICMS por dentro.',
      },
      {
        q: 'O frete entra no cálculo do limite de US$ 50?',
        a: 'Sim. A base tributável do Regime de Tributação Simplificada (RTS) é o valor aduaneiro completo, somando mercadoria (FOB), frete internacional e seguro.',
      },
      {
        q: 'Por que o Pará (PA) aparece com ICMS diferente de São Paulo (SP)?',
        a: 'No RTS de 2026, a alíquota varia por UF de destino conforme o Convênio ICMS 81/2023 e decretos estaduais: SP aplica 17%, PA aplica 19% e estados como AC, AL, BA, CE, PB, PI, RN, RR e SE aplicam 20%.',
      },
    ],
    relatedPaths: [
      '/pt/calculadora-icms-por-dentro',
      '/pt/calculadora-taxas-shopee-mercado-livre',
      '/pt/calculadora-importacao-china-brasil',
      '/cn/remessa-conforme-50-usd',
      '/en/brazil-remessa-conforme-calculator',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/pt/calculadora-icms-por-dentro',
    kind: 'scenario',
    locale: 'pt',
    htmlLang: 'pt-BR',
    hreflangGroup: 'icms-por-dentro',
    title: 'Calculadora ICMS por Dentro 2026 — Alíquota Efetiva por Estado',
    metaDescription: 'Entenda e calcule o ICMS por dentro na importação e no Remessa Conforme em 2026. Compare alíquota nominal vs. efetiva nas 27 UFs brasileiras.',
    eyebrow: 'Tributação estadual · 27 UFs',
    h1: 'Calculadora de ICMS “por Dentro” 2026',
    lead: 'Veja quanto uma alíquota nominal de 17%, 19% ou 23% pesa de verdade quando o imposto compõe a própria base de cálculo na importação.',
    defaults: {
      customsValueUsd: 80,
      freightUsd: 10,
      destinationUf: 'PA',
      regime: 'compare',
      channel: 'mercadolivre',
      retailPriceBrl: 890,
    },
    comparisonTiersUsd: DEFAULT_TIERS_USD,
    formulaNotes: [
      'Fórmula por dentro: Base ICMS = (Valor Aduaneiro + tributos anteriores) ÷ (1 − alíquota).',
      'Com alíquota nominal de 17%, o impacto efetivo sobre a base é 0,17 ÷ 0,83 = 20,48%.',
      'Com alíquota nominal de 19% (ex.: PA RTS 2026), o impacto efetivo sobe para 23,46%.',
      'No modal interno de importação formal, alíquotas chegam a 23% (MA), equivalendo a 29,87% efetivos.',
    ],
    faqs: [
      {
        q: 'O que significa ICMS calculado “por dentro”?',
        a: 'Significa que o próprio valor do ICMS faz parte da sua base de cálculo. Na prática, você divide o custo acumulado por (1 − alíquota) e depois aplica a alíquota sobre esse novo total.',
      },
      {
        q: 'Qual é a diferença entre alíquota nominal e alíquota efetiva do ICMS?',
        a: 'Em 17% nominal, você paga 20,48% sobre o valor antes do ICMS. Em 20% nominal, paga 25,00%. Quanto maior a alíquota da UF, maior o efeito multiplicador.',
      },
      {
        q: 'Como funciona o DIFAL para produtos importados vindos de SP?',
        a: 'Pela Resolução do Senado 13/2012, operações interestaduais com mercadorias importadas têm alíquota interestadual de 4%. O DIFAL corresponde à diferença entre o ICMS interno da UF de destino e esses 4%.',
      },
    ],
    relatedPaths: [
      '/pt/calculadora-remessa-conforme-2026',
      '/pt/calculadora-importacao-china-brasil',
      '/pt/calculadora-taxas-shopee-mercado-livre',
      '/cn/brazil-icms-calculator',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/pt/calculadora-taxas-shopee-mercado-livre',
    kind: 'scenario',
    locale: 'pt',
    htmlLang: 'pt-BR',
    hreflangGroup: 'marketplace-fees',
    title: 'Calculadora de Taxas Shopee, Mercado Livre e TikTok Shop BR 2026',
    metaDescription: 'Calcule margem líquida, ponto de equilíbrio e degraus de taxa em 2026: Shopee R$80/100/200, Mercado Livre R$79, Amazon R$79 e TikTok Shop R$50.',
    eyebrow: 'Margem e degraus de comissão',
    h1: 'Calculadora de Taxas Shopee e Mercado Livre',
    lead: 'Descubra se o seu preço cruza um degrau de taxa fixa ou frete grátis obrigatório antes que a margem desapareça.',
    defaults: {
      customsValueUsd: 16,
      freightUsd: 4,
      destinationUf: 'SP',
      regime: 'compare',
      channel: 'shopee_br',
      retailPriceBrl: 199,
    },
    comparisonTiersUsd: [15, 25, 45, 75, 120],
    formulaNotes: [
      'Shopee BR 2026: <R$80 (20% + R$4,50), R$80–99,99 (14% + R$16), R$100–199,99 (14% + R$20), ≥R$200 (14% + R$26).',
      'Mercado Livre: Clássico (~12%) ou Premium (~17%) + degrau de frete grátis obrigatório a partir de R$79.',
      'TikTok Shop BR: <R$50 (10% + R$4,00), ≥R$50 (6% + R$6,00) + Programa de Frete 6% (teto R$50).',
      'Amazon BR: comissão média de 14% e degrau de logística FBA/DBA em R$79.',
    ],
    faqs: [
      {
        q: 'Por que vender por R$ 80 pode dar menos lucro que R$ 79,90 na Shopee?',
        a: 'No patamar de R$ 80 a taxa fixa por item salta de R$ 4,50 para R$ 16,00 (mesmo com redução da comissão de 20% para 14%), gerando aumento líquido imediato na taxa cobrada logo acima do degrau.',
      },
      {
        q: 'O que acontece ao cruzar R$ 79 no Mercado Livre?',
        a: 'A partir de R$ 79, o frete grátis pelo Mercado Envios passa a ser obrigatório na maioria das categorias, elevando o custo logístico do vendedor caso não seja embutido no preço.',
      },
      {
        q: 'O cálculo inclui custo landed de importação?',
        a: 'Sim. A calculadora soma custo FOB, frete, impostos (RTS ou formal) e depois aplica comissão e taxa fixa do canal para entregar lucro líquido e preço break-even.',
      },
    ],
    relatedPaths: [
      '/pt/calculadora-remessa-conforme-2026',
      '/pt/calculadora-icms-por-dentro',
      '/pt/calculadora-importacao-china-brasil',
      '/cn/shopee-mercado-livre-brazil-profit',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/pt/calculadora-importacao-china-brasil',
    kind: 'scenario',
    locale: 'pt',
    htmlLang: 'pt-BR',
    hreflangGroup: 'formal-import',
    title: 'Calculadora de Importação China-Brasil 2026 — Formal vs. RTS',
    metaDescription: 'Compare importação formal (II, IPI, PIS, COFINS, Siscomex e ICMS por dentro) contra o Remessa Conforme para trazer produtos da China ao Brasil.',
    eyebrow: 'Importação formal · DI / DUIMP',
    h1: 'Calculadora de Importação China–Brasil',
    lead: 'Compare lado a lado o custo em cascata da importação formal (II, IPI, PIS/COFINS, Siscomex e ICMS) com o regime simplificado para decidir o melhor lote.',
    defaults: {
      customsValueUsd: 260,
      freightUsd: 40,
      destinationUf: 'SC',
      regime: 'compare',
      channel: 'mercadolivre',
      retailPriceBrl: 3490,
    },
    comparisonTiersUsd: [50, 100, 300, 1000, 3000],
    formulaNotes: [
      'Referência padrão de importação formal: II 18% sobre CIF, IPI 0% sobre (CIF + II), PIS 2,1%, COFINS 9,65%.',
      'Taxa Siscomex padrão de US$ 35 por declaração, rateada pelas unidades do lote.',
      'ICMS modal interno da UF calculado “por dentro” sobre CIF + II + IPI + PIS + COFINS + Siscomex.',
      'Acima de US$ 3.000 por remessa, o Remessa Conforme é bloqueado e apenas a importação formal se aplica.',
    ],
    faqs: [
      {
        q: 'Quando a importação formal compensa mais que o Remessa Conforme?',
        a: 'Quando o valor aduaneiro cresce acima de algumas centenas de dólares ou quando o Siscomex é diluído em lotes maiores, o II de referência (18%) costuma ficar bem abaixo da alíquota marginal de 60% do RTS.',
      },
      {
        q: 'Qual é a diferença do ICMS entre formal e RTS?',
        a: 'O RTS utiliza alíquotas específicas do Convênio ICMS 81/2023 (17% a 20%). A importação formal usa a alíquota modal interna de cada estado (de 17% em SC/RS/MT/MS/ES até 23% no MA).',
      },
      {
        q: 'Posso automatizar o cálculo de 500 SKUs em planilha?',
        a: 'Sim. Use a fórmula grátis =BR_LANDED_COST() em Google Sheets ou Feishu (/sheets) ou conecte seu ERP via API REST/MCP.',
      },
    ],
    relatedPaths: [
      '/pt/calculadora-remessa-conforme-2026',
      '/pt/calculadora-icms-por-dentro',
      '/pt/calculadora-taxas-shopee-mercado-livre',
      '/en/brazil-landed-cost-calculator-2026',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/cn/remessa-conforme-50-usd',
    kind: 'scenario',
    locale: 'cn',
    htmlLang: 'zh-CN',
    hreflangGroup: 'remessa-conforme',
    title: '2026 巴西 Remessa Conforme 50 美元新税法计算器（Lei 15.502）',
    metaDescription: '免费测算 2026 巴西新税法 Lei 15.502/2026 合规直邮税费：≤$50 免 II，>$50 按 60% 减 $30 抵扣，叠加 27 州 ICMS 价内税（含帕拉州 PA 19%）。',
    eyebrow: 'Lei 15.502/2026 · 合规直邮',
    h1: '巴西 Remessa Conforme 50 美元税费计算器',
    lead: '一键对比 $50 以下免关税与超过 $50（60% − $30 速算扣除）的实际到手成本，自动计入目的州 ICMS 价内税。',
    defaults: {
      customsValueUsd: 49,
      freightUsd: 0,
      destinationUf: 'SP',
      regime: 'compare',
      channel: 'shopee_br',
      retailPriceBrl: 399,
    },
    comparisonTiersUsd: DEFAULT_TIERS_USD,
    formulaNotes: [
      '≤ $50（货值 + 运费 + 保险）：II = 0%，仅按目的州直邮 ICMS 价内税计税。',
      '$50.01 至 $3,000：II = max(0, 60% × 完税价格 − $30)。',
      'ICMS 价内税公式：计税基础 = (完税价格 + II) ÷ (1 − 州直邮 ICMS 税率)。',
      '超过 $3,000 无法走 Remessa Conforme，需自动切换正式进口模式。',
    ],
    faqs: [
      {
        q: '2026 巴西新税法下 $50 以下和以上差多少？',
        a: '$50 以内 II 为 0%，例如发往圣保罗 SP（17% ICMS）综合税负约为 20.48%；超过 $50 后超出部分面临 60% 关税（减去 $30 抵扣）并再次叠加 ICMS 价内税。',
      },
      {
        q: '运费是否计入 $50 门槛？',
        a: '计入。完税价格（Customs Value）包含 FOB 货值、国际运费与保险费三项之和，超过 $50 哪怕 $1 也会进入 60% − $30 档位。',
      },
      {
        q: '不同巴西州的直邮 ICMS 税率一样吗？',
        a: '不一样。2026 年多数州为 17%（如 SP、RJ、MG），帕拉州 PA 为 19%，AC/AL/BA/CE/PB/PI/RN/RR/SE 等州为 20%。',
      },
    ],
    relatedPaths: [
      '/cn/brazil-icms-calculator',
      '/cn/shopee-mercado-livre-brazil-profit',
      '/pt/calculadora-remessa-conforme-2026',
      '/en/brazil-remessa-conforme-calculator',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/cn/brazil-icms-calculator',
    kind: 'scenario',
    locale: 'cn',
    htmlLang: 'zh-CN',
    hreflangGroup: 'icms-por-dentro',
    title: '巴西 ICMS 价内税计算器 2026 — 27 州税率与实际税负',
    metaDescription: '专为中国跨境卖家打造的巴西 27 州 ICMS “价内税（por dentro）”计算器，直观对比名义税率 17%–23% 与真实有效税率差异。',
    eyebrow: '27 州 ICMS · 价内税',
    h1: '巴西 ICMS 价内税计算器',
    lead: '看清巴西特有的“税中税”价内公式：同样 17% 或 23% 的名义税率，折算到货值上的真实税负远高于字面数字。',
    defaults: {
      customsValueUsd: 80,
      freightUsd: 10,
      destinationUf: 'PA',
      regime: 'compare',
      channel: 'mercadolivre',
      retailPriceBrl: 890,
    },
    comparisonTiersUsd: DEFAULT_TIERS_USD,
    formulaNotes: [
      '价内税基数 = (完税价格 + 关税/联邦税) ÷ (1 − ICMS 税率)。',
      '名义 17% 对应实际负担 20.48%；名义 19%（如 PA 直邮）对应 23.46%。',
      '名义 20% 对应 25.00%；马拉尼昂州 MA 正式进口 23% 对应高达 29.87%。',
      '跨州销售进口商品（如从 SP 发往其他州）通常适用 4% 跨州税率，其余差额计为 DIFAL。',
    ],
    faqs: [
      {
        q: '为什么巴西 ICMS 算出来总是比 17% 高？',
        a: '因为巴西采用“por dentro”（价内税）计算法，ICMS 本身也包含在计税基数里。实际乘数等于 税率 ÷ (1 − 税率)，因此 17% 实际约为 20.48%。',
      },
      {
        q: '正式进口 ICMS 和直邮 RTS ICMS 有什么区别？',
        a: '直邮 RTS 适用各州统一协议税率（17%–20%）；正式进口则适用各州一般内部税率（17%–23%），且可按批次摊销 Siscomex 报关费。',
      },
      {
        q: '怎样批量测算发往不同州的利润差异？',
        a: '可以使用免费 Google Sheets / 飞书模板（每月 10 次），或通过 API / MCP 直接传入 27 个州的 UF 代码批量运算。',
      },
    ],
    relatedPaths: [
      '/cn/remessa-conforme-50-usd',
      '/cn/shopee-mercado-livre-brazil-profit',
      '/pt/calculadora-icms-por-dentro',
      '/en/brazil-landed-cost-calculator-2026',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/cn/shopee-mercado-livre-brazil-profit',
    kind: 'scenario',
    locale: 'cn',
    htmlLang: 'zh-CN',
    hreflangGroup: 'marketplace-fees',
    title: 'Shopee 巴西 & 美客多利润与佣金断层计算器 2026',
    metaDescription: '测算 Shopee 巴西（R$80/100/200 跳档）、美客多（R$79 包邮线）、TikTok Shop（R$50 切档）到手价、平台佣金与真实净利率。',
    eyebrow: '平台佣金断层 · 选品定价',
    h1: 'Shopee 与美客多巴西利润计算器',
    lead: '在上架定价前自动识别固定费跳档与强制包邮门槛，避免定价跨过 R$79 或 R$80 导致每单利润倒挂。',
    defaults: {
      customsValueUsd: 16,
      freightUsd: 4,
      destinationUf: 'SP',
      regime: 'compare',
      channel: 'shopee_br',
      retailPriceBrl: 199,
    },
    comparisonTiersUsd: [15, 25, 45, 75, 120],
    formulaNotes: [
      'Shopee BR：＜R$80（20%+R$4.50）、R$80–99.99（14%+R$16）、R$100–199.99（14%+R$20）、≥R$200（14%+R$26）。',
      '美客多 Mercado Livre：Clássico 约 12% / Premium 约 17%，R$79 起强制包邮。',
      'TikTok Shop BR：＜R$50（10%+R$4）、≥R$50（6%+R$6），叠加 6% 运费计划（封顶 R$50）。',
      'Amazon BR：默认 14% 佣金，R$79 存在 FBA/DBA 配送费跳档。',
    ],
    faqs: [
      {
        q: 'Shopee 巴西定价 R$80 为什么可能不如 R$79.90 赚？',
        a: '虽然佣金率从 20% 降到 14%，但固定费从 R$4.50 飙升至 R$16.00，跨档瞬间净成本跳涨，低客单价 SKU 容易利润被吞噬。',
      },
      {
        q: '美客多 R$79 断层怎么处理？',
        a: '定价 ≥ R$79 会触发强制 Mercado Envios 包邮义务，建议定价时对比 R$78.90 与 R$89+ 两个区间，确保邮费补贴已被售价覆盖。',
      },
      {
        q: '支持人民币购买批量 API 额度吗？',
        a: '支持。前往 /cn#rmb-pricing 可使用支付宝或微信购买永久包（¥139 / 5,000 次）或专业月卡（¥349 / 25,000 次）。',
      },
    ],
    relatedPaths: [
      '/cn/remessa-conforme-50-usd',
      '/cn/brazil-icms-calculator',
      '/pt/calculadora-taxas-shopee-mercado-livre',
      '/en/brazil-landed-cost-calculator-2026',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/en/brazil-landed-cost-calculator-2026',
    kind: 'scenario',
    locale: 'en',
    htmlLang: 'en',
    hreflangGroup: 'formal-import',
    title: 'Brazil Landed Cost Calculator 2026 — Formal Import vs. RTS',
    metaDescription: 'Free 2026 Brazil landed-cost calculator comparing formal import cascading taxes (II, IPI, PIS/COFINS, Siscomex, ICMS) against Remessa Conforme across all 27 UFs.',
    eyebrow: '2026 Import Duty & ICMS Engine',
    h1: 'Brazil Landed Cost Calculator (2026)',
    lead: 'Compare Remessa Conforme against formal import cascading taxes with state-level ICMS “por dentro” across all 27 Brazilian UFs and 4 marketplace fee engines.',
    defaults: {
      customsValueUsd: 260,
      freightUsd: 40,
      destinationUf: 'SP',
      regime: 'compare',
      channel: 'mercadolivre',
      retailPriceBrl: 3490,
    },
    comparisonTiersUsd: [50, 100, 300, 1000, 3000],
    formulaNotes: [
      'Formal import baseline: II 18% on CIF, IPI 0% on (CIF + II), PIS 2.1%, COFINS 9.65%, Siscomex $35/shipment.',
      'ICMS “por dentro”: (CIF + II + IPI + PIS + COFINS + allocated Siscomex) ÷ (1 − UF modal ICMS).',
      'RTS (Lei 15.502/2026): 0% II up to $50; 60% II minus $30 above $50 up to $3,000; ineligible above $3,000.',
      'Marketplace margin checks include Shopee R$80/100/200, Mercado Livre & Amazon R$79, and TikTok Shop R$50.',
    ],
    faqs: [
      {
        q: 'How is Brazil formal import landed cost calculated?',
        a: 'Federal taxes cascade first (II on CIF, IPI on CIF + II, PIS/COFINS on CIF, plus allocated Siscomex), then destination-state modal ICMS is grossed up “por dentro” on top of the entire sum.',
      },
      {
        q: 'When does formal import beat Remessa Conforme?',
        a: 'Above roughly a few hundred dollars per shipment—or when shipping multi-unit lots that dilute the $35 Siscomex fee—the 18% benchmark II rate under formal import typically beats the 60% RTS marginal rate.',
      },
      {
        q: 'Can I integrate this calculator into an ERP or AI agent?',
        a: 'Yes. Call POST /v1/landed-cost with an API key, use the MCP endpoint at POST /mcp, or pull =BR_LANDED_COST() into Google Sheets.',
      },
    ],
    relatedPaths: [
      '/en/brazil-remessa-conforme-calculator',
      '/pt/calculadora-importacao-china-brasil',
      '/cn/remessa-conforme-50-usd',
      '/pt/calculadora-taxas-shopee-mercado-livre',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/en/brazil-remessa-conforme-calculator',
    kind: 'scenario',
    locale: 'en',
    htmlLang: 'en',
    hreflangGroup: 'remessa-conforme',
    title: 'Brazil Remessa Conforme Calculator 2026 (Lei 15.502) — All 27 UFs',
    metaDescription: 'Compute 2026 Brazil Remessa Conforme (RTS) import duty and state ICMS “por dentro”: 0% II up to $50, 60% minus $30 above $50 up to $3,000, PA 19% included.',
    eyebrow: 'Lei 15.502/2026 · RTS',
    h1: 'Brazil Remessa Conforme Calculator',
    lead: 'Check exact cross-border tax obligations under Brazil’s 2026 Remessa Conforme schedule, including the $50 cliff, $30 duty deduction, and 27-UF ICMS gross-up.',
    defaults: {
      customsValueUsd: 55,
      freightUsd: 6,
      destinationUf: 'SP',
      regime: 'compare',
      channel: 'shopee_br',
      retailPriceBrl: 499,
    },
    comparisonTiersUsd: DEFAULT_TIERS_USD,
    formulaNotes: [
      'Up to $50 customs value (FOB + freight + insurance): 0% Import Duty (II). State RTS ICMS still applies.',
      'Above $50 up to $3,000: II = max(0, 60% × customs value − $30).',
      'ICMS “por dentro”: base = (customs value + II) ÷ (1 − UF RTS ICMS rate).',
      'Shipments above $3,000 exceed the RTS cap and must clear via formal import.',
    ],
    faqs: [
      {
        q: 'Does shipping count toward the $50 Remessa Conforme threshold?',
        a: 'Yes. Customs value includes merchandise (FOB), international freight, and insurance combined.',
      },
      {
        q: 'Why does ICMS differ by Brazilian state under RTS?',
        a: 'Destination states set their RTS ICMS rate between 17% and 20% under Convênio ICMS 81/2023 and state decrees—for example SP is 17%, Pará (PA) is 19% in 2026, and Bahia (BA) is 20%.',
      },
      {
        q: 'How does the $30 deduction work above $50?',
        a: 'Under Lei 15.502/2026, a shipment at $51 pays max(0, 60% × $51 − $30) = $0.60 in II before state ICMS is grossed up on ($51 + $0.60).',
      },
    ],
    relatedPaths: [
      '/en/brazil-landed-cost-calculator-2026',
      '/en/brazil-import-tax-calculator',
      '/pt/calculadora-remessa-conforme-2026',
      '/cn/remessa-conforme-50-usd',
      '/pt/calculadora-icms-por-dentro',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/en/brazil-import-tax-calculator',
    kind: 'scenario',
    locale: 'en',
    htmlLang: 'en',
    hreflangGroup: 'brazil-import-tax',
    title: 'Brazil Import Tax Calculator 2026 — Free Duty, ICMS & Landed Cost',
    metaDescription: 'Free 2026 Brazil import tax calculator: simulate Remessa Conforme (0% II ≤$50, 60%-$30 >$50) vs. formal import (II, IPI, PIS/COFINS, Siscomex) and 27-state ICMS por dentro.',
    eyebrow: '2026 Brazil Customs · RTS & Formal',
    h1: 'Brazil Import Tax Calculator (2026)',
    lead: 'Estimate exact Brazil import duties, 27-state ICMS “por dentro” gross-up, and marketplace net margin in seconds — comparing Lei 15.502/2026 Remessa Conforme against formal DI/DUIMP clearance.',
    defaults: {
      customsValueUsd: 48,
      freightUsd: 6,
      destinationUf: 'SP',
      regime: 'compare',
      channel: 'shopee_br',
      retailPriceBrl: 389,
    },
    comparisonTiersUsd: DEFAULT_TIERS_USD,
    formulaNotes: [
      'Remessa Conforme (≤$50 CIF): 0% Import Duty (II) + destination state RTS ICMS (17%–20%) calculated “por dentro”.',
      'Remessa Conforme ($50.01–$3,000 CIF): II = 60% × CIF − $30, then state RTS ICMS grossed up on (CIF + II).',
      'Formal Import (DI/DUIMP): II + IPI + PIS (2.1%) + COFINS (9.65%) + Siscomex + state internal modal ICMS (17%–23%).',
      'Includes marketplace commission & fixed-fee cliff detection for Shopee BR, Mercado Livre, TikTok Shop BR, and Amazon BR.',
    ],
    faqs: [
      {
        q: 'How much is Brazil import tax in 2026?',
        a: 'Under Lei 15.502/2026 Remessa Conforme, orders up to $50 (including freight) pay 0% federal Import Duty and only state ICMS (17%–20% grossed up, or 20.48%–25% effective). Orders from $50.01 to $3,000 pay 60% II minus a $30 deduction, plus state ICMS.',
      },
      {
        q: 'Why is the effective Brazil tax rate higher than the nominal percentage?',
        a: 'Brazil calculates ICMS “por dentro” (tax-inclusive): the tax base is divided by (1 − ICMS rate), so a nominal 17% ICMS adds 20.48% to the pre-ICMS total, and 20% nominal adds 25%.',
      },
      {
        q: 'Can I bulk-calculate Brazil import taxes for 100+ SKUs?',
        a: 'Yes — connect our Google Sheets / Feishu formula (=BR_LANDED_COST) or call the REST/MCP API directly with a Starter credit pack ($19 for 1,000 calls).',
      },
    ],
    relatedPaths: [
      '/en/brazil-remessa-conforme-calculator',
      '/en/brazil-landed-cost-calculator-2026',
      '/pt/calculadora-remessa-conforme-2026',
      '/pt/calculadora-importacao-china-brasil',
      '/cn/remessa-conforme-50-usd',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/pt/calculadora-difal-importados',
    kind: 'scenario',
    locale: 'pt',
    htmlLang: 'pt-BR',
    hreflangGroup: 'difal-importados',
    title: 'Calculadora DIFAL Produtos Importados 2026 (Alíquota 4% × 27 UFs)',
    metaDescription: 'Calcule o DIFAL de mercadorias importadas (alíquota interestadual de 4% — Res. Senado 13/2012) saindo de SP para todas as 27 UFs em 2026, com ICMS interno + FECP.',
    eyebrow: 'Res. Senado 13/2012 · DIFAL 4%',
    h1: 'Calculadora DIFAL de Produtos Importados 2026',
    lead: 'Simule o diferencial de alíquota (DIFAL) de mercadorias importadas com alíquota interestadual de 4% contra o ICMS interno + FECP das 27 UFs e veja o impacto real na margem.',
    defaults: {
      customsValueUsd: 70,
      freightUsd: 10,
      destinationUf: 'PE',
      regime: 'compare',
      channel: 'mercadolivre',
      retailPriceBrl: 799,
    },
    comparisonTiersUsd: DEFAULT_TIERS_USD,
    formulaNotes: [
      'Resolução do Senado 13/2012: operações interestaduais com mercadorias importadas (conteúdo de importação > 40%) usam alíquota interestadual fixa de 4%.',
      'DIFAL importados = Alíquota interna da UF destino (incluindo FECP/FECOEP) − 4%.',
      'Exemplo SP → PE (20,5% interno): DIFAL de 16,5%; SP → RJ (22% com FECP): DIFAL de 18%; SP → MA (23%): DIFAL de 19%.',
      'Para operações dentro do mesmo estado (ex.: SP → SP), o DIFAL é 0%.',
    ],
    faqs: [
      {
        q: 'Por que produtos importados pagam 4% na alíquota interestadual?',
        a: 'A Resolução do Senado Federal nº 13/2012 fixou em 4% a alíquota interestadual de ICMS para bens e mercadorias importados do exterior com conteúdo de importação superior a 40%.',
      },
      {
        q: 'O FECP entra no cálculo do DIFAL?',
        a: 'Sim. Estados que cobram Fundo Estadual de Combate à Pobreza (como RJ, BA, CE, SE, MG em itens específicos) somam o adicional na carga efetiva de destino.',
      },
      {
        q: 'Qual a diferença entre o DIFAL de produto importado e nacional?',
        a: 'Saindo de SP para o Norte/Nordeste/Centro-Oeste/ES, o produto nacional usa 7% interestadual (12% para Sul/Sudeste), enquanto o importado usa sempre 4%, elevando o DIFAL devido ao estado de destino.',
      },
    ],
    relatedPaths: [
      '/pt/calculadora-icms-por-dentro',
      '/pt/calculadora-remessa-conforme-2026',
      '/pt/calculadora-importacao-china-brasil',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
  {
    path: '/pt/calculadora-lucro-tiktok-shop-brasil',
    kind: 'scenario',
    locale: 'pt',
    htmlLang: 'pt-BR',
    hreflangGroup: 'tiktok-shop-br',
    title: 'Calculadora de Lucro e Taxas TikTok Shop Brasil 2026 (Degrau R$50)',
    metaDescription: 'Calcule comissão, taxa fixa (degrau R$50), Programa de Frete (6% teto R$50) e margem líquida real no TikTok Shop Brasil 2026 com imposto de importação incluso.',
    eyebrow: 'TikTok Shop BR · 2026',
    h1: 'Calculadora de Lucro TikTok Shop Brasil 2026',
    lead: 'Simule a margem líquida real no TikTok Shop Brasil somando custo landed da China, degrau de comissão em R$50 e Programa de Frete (6% com teto de R$50).',
    defaults: {
      customsValueUsd: 12,
      freightUsd: 3,
      destinationUf: 'SP',
      regime: 'compare',
      channel: 'tiktok_shop_br',
      retailPriceBrl: 149,
    },
    comparisonTiersUsd: [10, 20, 35, 50, 100],
    formulaNotes: [
      'TikTok Shop BR (< R$50): comissão de 10% + taxa fixa de R$4,00 por item.',
      'TikTok Shop BR (≥ R$50): comissão cai para 6% + taxa fixa de R$6,00 por item.',
      'Programa de Frete TikTok Shop BR: adicional de 6% sobre o preço de venda, com teto de R$50 por pedido.',
      'Cruze o cálculo com Remessa Conforme (≤US$50) ou importação formal para achar seu preço break-even.',
    ],
    faqs: [
      {
        q: 'Qual é a comissão do TikTok Shop Brasil em 2026?',
        a: 'Produtos abaixo de R$50 pagam 10% + R$4,00 fixo; a partir de R$50 a comissão cai para 6% + R$6,00 fixo, somados a 6% (teto R$50) caso o vendedor participe do Programa de Frete.',
      },
      {
        q: 'Como precificar um produto importado da China para o TikTok Shop BR?',
        a: 'Some FOB + frete internacional + imposto Remessa Conforme (ou formal) + comissão + Programa de Frete + margem de afiliado/creator (10%–20%) antes de travar o preço promocional.',
      },
      {
        q: 'Posso comparar TikTok Shop BR com Shopee e Mercado Livre?',
        a: 'Sim. Basta trocar o seletor de canal na calculadora acima para comparar a margem líquida e os degraus de taxa entre os 4 marketplaces do Brasil.',
      },
    ],
    relatedPaths: [
      '/pt/calculadora-taxas-shopee-mercado-livre',
      '/pt/calculadora-remessa-conforme-2026',
      '/pt/calculadora-difal-importados',
      '/cn/shopee-mercado-livre-brazil-profit',
      ...TOP_STATE_UFS.map(uf => `/pt/icms/${uf.toLowerCase()}`),
    ],
  },
];

const UFS_BY_REGION: ReadonlyMap<MacroRegion, readonly BrazilUfCode[]> = (() => {
  const map = new Map<MacroRegion, BrazilUfCode[]>();
  for (const uf of BRAZIL_UF_CODES) {
    const region = getStateFreightReference(uf).macroRegion;
    const list = map.get(region) ?? [];
    list.push(uf);
    map.set(region, list);
  }
  return map;
})();

function buildStateSpec(uf: BrazilUfCode): SeoPageSpec {
  const ref = getStateFreightReference(uf);
  const stateName = STATE_DISPLAY_NAMES[uf];
  const internalPct = getInternalIcmsPct(uf);
  const rtsPct = getRemessaIcmsPct(uf);
  const difalImportedPct = computeDifalPct('SP', uf, 'imported');
  const difalDomesticPct = computeDifalPct('SP', uf, 'domestic');
  const effectiveRtsPct = ((rtsPct / (100 - rtsPct)) * 100).toFixed(2);
  const effectiveInternalPct = ((internalPct / (100 - internalPct)) * 100).toFixed(2);
  const slug = uf.toLowerCase();

  const regionalNeighbors = (UFS_BY_REGION.get(ref.macroRegion) ?? [])
    .filter(other => other !== uf)
    .slice(0, 6)
    .map(other => `/pt/icms/${other.toLowerCase()}`);

  const fecpLabel = uf === 'SE' ? 'FECOEP' : 'FECP';
  const internalBreakdown = ref.fecpPct > 0
    ? `${ref.baseInternalIcmsPct}% + ${ref.fecpPct}% ${fecpLabel} = ${internalPct}%`
    : `${internalPct}%`;

  const difalSummary = uf === 'SP'
    ? 'Operação intraestadual em SP não gera DIFAL (0%). Para saídas de SP rumo a outras UFs, produtos importados usam interestadual de 4%.'
    : `Vindo de SP com mercadoria importada (interestadual 4%), o DIFAL para ${uf} é ${difalImportedPct}% (${internalBreakdown} − 4%). Para origem nacional (interestadual ${ref.interstateIcmsFromSpPct}%), o DIFAL é ${difalDomesticPct}%.`;

  return {
    path: `/pt/icms/${slug}`,
    kind: 'state',
    locale: 'pt',
    htmlLang: 'pt-BR',
    uf,
    title: `Alíquota ICMS ${stateName} (${uf}) 2026: ${internalPct}% Interno, ${rtsPct}% RTS — Calculadora`,
    metaDescription: `Calcule o ICMS por dentro de ${stateName} (${uf}) em 2026: ${internalBreakdown} modal interno (${effectiveInternalPct}% efetivo), ${rtsPct}% Remessa Conforme (${effectiveRtsPct}% efetivo), DIFAL de ${difalImportedPct}% vs SP e prazo médio de ${ref.typicalTransitDaysMin}–${ref.typicalTransitDaysMax} dias.`,
    eyebrow: `ICMS 2026 · ${ref.macroRegion} · ${uf}`,
    h1: `Calculadora ICMS ${stateName} (${uf}) 2026`,
    lead: `${stateName} (${uf}) opera com alíquota modal interna de ${internalBreakdown}, Remessa Conforme em ${rtsPct}% e DIFAL de ${difalImportedPct}% para mercadorias importadas originadas em SP. Prazo típico de entrega: ${ref.typicalTransitDaysMin} a ${ref.typicalTransitDaysMax} dias úteis.`,
    defaults: {
      customsValueUsd: 55,
      freightUsd: 6,
      destinationUf: uf,
      regime: 'compare',
      channel: 'shopee_br',
      retailPriceBrl: 499,
    },
    comparisonTiersUsd: DEFAULT_TIERS_USD,
    formulaNotes: [
      `ICMS Remessa Conforme (${uf}): ${rtsPct}% nominal → ${effectiveRtsPct}% efetivo sobre a base (Valor Aduaneiro + II).`,
      `ICMS modal interno (${uf}): ${internalBreakdown} nominal → ${effectiveInternalPct}% efetivo na importação formal.`,
      difalSummary,
      `Referência logística (${ref.macroRegion}): multiplicador relativo de frete ${ref.relativeFreightMultiplier.toFixed(2)}× vs. SP, trânsito típico de ${ref.typicalTransitDaysMin}–${ref.typicalTransitDaysMax} dias.`,
    ],
    faqs: [
      {
        q: `Qual é a alíquota do ICMS em ${stateName} (${uf}) em 2026?`,
        a: `A alíquota modal interna de ${stateName} (${uf}) é de ${internalBreakdown} (equivalente a ${effectiveInternalPct}% efetivos por dentro). Nas compras pelo Remessa Conforme, aplica-se ${rtsPct}% (${effectiveRtsPct}% efetivos).`,
      },
      {
        q: `Quanto é o DIFAL de São Paulo (SP) para ${stateName} (${uf})?`,
        a: uf === 'SP'
          ? 'Como origem e destino são São Paulo, a operação é intraestadual e não há cobrança de DIFAL (0%).'
          : `Para mercadorias importadas sujeitas à alíquota interestadual de 4% (Res. Senado 13/2012), o DIFAL para ${uf} é ${difalImportedPct}% (${internalPct}% − 4%). Para produtos nacionais, a alíquota interestadual saindo de SP é ${ref.interstateIcmsFromSpPct}%, resultando em DIFAL de ${difalDomesticPct}%.`,
      },
      {
        q: `Qual é o prazo médio e fator de frete para entregas em ${uf}?`,
        a: `Na região ${ref.macroRegion}, a referência de trânsito a partir do eixo SP é de ${ref.typicalTransitDaysMin} a ${ref.typicalTransitDaysMax} dias úteis, com multiplicador relativo de frete de ${ref.relativeFreightMultiplier.toFixed(2)}×.`,
      },
    ],
    relatedPaths: [
      ...CORE_PT_SCENARIO_PATHS,
      ...regionalNeighbors,
    ],
  };
}

export const SEO_PAGE_SPECS: readonly SeoPageSpec[] = [
  ...SCENARIO_SPECS,
  ...BRAZIL_UF_CODES.map(buildStateSpec),
];

export const SEO_PAGE_BY_PATH: ReadonlyMap<string, SeoPageSpec> = new Map(
  SEO_PAGE_SPECS.map(spec => [spec.path, spec]),
);

const HREFLANG_GROUPS: ReadonlyMap<string, readonly SeoPageSpec[]> = (() => {
  const map = new Map<string, SeoPageSpec[]>();
  for (const spec of SEO_PAGE_SPECS) {
    if (!spec.hreflangGroup) continue;
    const list = map.get(spec.hreflangGroup) ?? [];
    list.push(spec);
    map.set(spec.hreflangGroup, list);
  }
  return map;
})();

export function getSeoPagePaths(): readonly string[] {
  return SEO_PAGE_SPECS.map(spec => spec.path);
}

interface UiStrings {
  homeHref: string;
  pricingHref: string;
  navCalc: string;
  navPricing: string;
  navSheets: string;
  calcTitle: string;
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
  rateNote: string;
  resLandedLabel: string;
  resRegimeLabel: string;
  resMarginLabel: string;
  resBreakEvenLabel: string;
  rtsName: string;
  formalName: string;
  saves: string;
  ctaSheetsTitle: string;
  ctaSheetsDesc: string;
  ctaSheetsBtn: string;
  ctaApiTitle: string;
  ctaApiDesc: string;
  ctaApiBtn: string;
  ctaPartnerTitle: string;
  ctaPartnerDesc: string;
  ctaPartnerBtn: string;
  tableEyebrow: string;
  tableHeading: string;
  tableCaption: string;
  thTier: string;
  thRtsUsd: string;
  thRtsBrl: string;
  thRtsRate: string;
  thFormalUsd: string;
  thFormalBrl: string;
  thFormalRate: string;
  thBest: string;
  formulaEyebrow: string;
  formulaHeading: string;
  faqEyebrow: string;
  faqHeading: string;
  relatedEyebrow: string;
  relatedHeading: string;
  stateSummaryHeading: string;
  stateInternalLabel: string;
  stateRtsLabel: string;
  stateDifalLabel: string;
  stateTransitLabel: string;
  daysUnit: string;
  effectivePrefix: string;
  calculating: string;
  networkError: string;
  rateLimited: string;
  requestFailed: string;
  ineligible: string;
  net: string;
  fixedFee: string;
  shippingFee: string;
  rtsIcmsNote: string;
  formalIcmsNote: string;
  noCliff: string;
  footerTagline: string;
}

const UI_STRINGS: Record<SeoLocale, UiStrings> = {
  pt: {
    homeHref: '/pt',
    pricingHref: '/pt#pricing',
    navCalc: 'Calculadora',
    navPricing: 'Planos',
    navSheets: 'Sheets grátis',
    calcTitle: 'Simulador ao vivo (Lei 15.502/2026)',
    lblFob: 'Valor FOB (USD)',
    lblFreight: 'Frete (USD)',
    lblUf: 'UF destino',
    lblRegime: 'Regime',
    lblChannel: 'Marketplace',
    lblPrice: 'Preço venda (BRL)',
    optCompare: 'Comparar RTS vs. Formal',
    optRts: 'Remessa Conforme (RTS)',
    optFormal: 'Importação Formal',
    btnCalc: 'Recalcular agora',
    rateNote: 'Demo usa câmbio de referência R$ 5,68/USD · 15 req/min por IP',
    resLandedLabel: 'Custo landed ativo',
    resRegimeLabel: 'Melhor regime',
    resMarginLabel: 'Margem líquida',
    resBreakEvenLabel: 'Break-even',
    rtsName: 'Remessa Conforme',
    formalName: 'Importação Formal',
    saves: 'Economiza {x} vs. alternativa',
    ctaSheetsTitle: 'Calcular 500 SKUs em lote',
    ctaSheetsDesc: 'Use =BR_LANDED_COST() no Google Sheets ou Feishu. 10 SKUs grátis/mês.',
    ctaSheetsBtn: 'Abrir /sheets',
    ctaApiTitle: 'Conectar API / ERP / IA',
    ctaApiDesc: 'PTAX BCB ao vivo, CEP, Comex Stat, ANVISA e servidor MCP em JSON-RPC.',
    ctaApiBtn: 'Ver planos de API',
    ctaPartnerTitle: 'White-label e 25% recorrente',
    ctaPartnerDesc: 'Link ?brand= para despachantes e agências com 25% vitalício.',
    ctaPartnerBtn: 'Virar parceiro',
    tableEyebrow: 'Comparativo real do motor',
    tableHeading: 'Remessa Conforme vs. Importação Formal por faixa',
    tableCaption: 'Comparativo de custo landed em USD e BRL e alíquota efetiva por faixa de valor aduaneiro',
    thTier: 'Faixa (CIF)',
    thRtsUsd: 'RTS USD',
    thRtsBrl: 'RTS BRL',
    thRtsRate: 'Taxa RTS',
    thFormalUsd: 'Formal USD',
    thFormalBrl: 'Formal BRL',
    thFormalRate: 'Taxa Formal',
    thBest: 'Melhor',
    formulaEyebrow: 'Regras e fórmulas',
    formulaHeading: 'Como este cálculo funciona em 2026',
    faqEyebrow: 'Perguntas frequentes',
    faqHeading: 'Dúvidas comuns',
    relatedEyebrow: 'Calculadoras relacionadas',
    relatedHeading: 'Explore outros estados e cenários',
    stateSummaryHeading: 'Parâmetros tributários e logísticos de 2026',
    stateInternalLabel: 'ICMS interno modal',
    stateRtsLabel: 'ICMS Remessa Conforme',
    stateDifalLabel: 'DIFAL vs. SP (importado)',
    stateTransitLabel: 'Trânsito típico (eixo SP)',
    daysUnit: 'dias',
    effectivePrefix: 'efetivo',
    calculating: 'Calculando…',
    networkError: 'Erro de rede ao consultar a demo.',
    rateLimited: 'Limite da demo atingido (15/min). Aguarde um instante.',
    requestFailed: 'Falha na requisição (HTTP {status})',
    ineligible: 'Inelegível (> $3.000)',
    net: 'Líquido',
    fixedFee: 'fixo',
    shippingFee: 'envio/operação',
    rtsIcmsNote: '{uf} · {pct}% ICMS RTS',
    formalIcmsNote: '{uf} · {pct}% ICMS Formal',
    noCliff: 'Nenhum degrau de taxa neste preço.',
    footerTagline: 'Motor público de custo landed, ICMS 27 UFs e taxas de marketplace para o Brasil.',
  },
  cn: {
    homeHref: '/cn',
    pricingHref: '/cn#rmb-pricing',
    navCalc: '在线计算',
    navPricing: '套餐价格',
    navSheets: '表格模板',
    calcTitle: '实时税费测算（Lei 15.502/2026）',
    lblFob: 'FOB 货值 (USD)',
    lblFreight: '头程运费 (USD)',
    lblUf: '目的州 UF',
    lblRegime: '清关模式',
    lblChannel: '销售平台',
    lblPrice: '零售定价 (BRL)',
    optCompare: '自动对比直邮 vs 正式进口',
    optRts: '合规直邮 (RTS)',
    optFormal: '正式进口 (Formal)',
    btnCalc: '立即重新计算',
    rateNote: '演示采用参考汇率 R$ 5.68/USD · 15 次/分钟/IP',
    resLandedLabel: '当前到手成本',
    resRegimeLabel: '推荐方案',
    resMarginLabel: '平台净利率',
    resBreakEvenLabel: '保本售价',
    rtsName: '合规直邮',
    formalName: '正式进口',
    saves: '比另一方案省 {x}',
    ctaSheetsTitle: '批量算 500 个 SKU',
    ctaSheetsDesc: 'Google Sheets / 飞书输入 =BR_LANDED_COST()，每月 10 次免费。',
    ctaSheetsBtn: '领取 /sheets 模板',
    ctaApiTitle: '接入 API / ERP / AI',
    ctaApiDesc: '实时 PTAX 汇率、CEP、Comex Stat 与 MCP，支持人民币支付。',
    ctaApiBtn: '查看套餐价格',
    ctaPartnerTitle: '货代贴牌 & 25% 终身返佣',
    ctaPartnerDesc: '使用 ?brand= 生成专属计算器链接，享 25% 持续分成。',
    ctaPartnerBtn: '加入合作计划',
    tableEyebrow: '引擎实算对比',
    tableHeading: '不同货值档位：直邮 vs 正式进口到手价',
    tableCaption: '各完税价格档位下的 Remessa Conforme 与正式进口到手价及有效税率对比',
    thTier: '货值档位',
    thRtsUsd: '直邮 USD',
    thRtsBrl: '直邮 BRL',
    thRtsRate: '直邮税率',
    thFormalUsd: '正式 USD',
    thFormalBrl: '正式 BRL',
    thFormalRate: '正式税率',
    thBest: '推荐',
    formulaEyebrow: '计算公式',
    formulaHeading: '2026 巴西税费规则说明',
    faqEyebrow: '常见问题',
    faqHeading: 'FAQ',
    relatedEyebrow: '相关计算器',
    relatedHeading: '查看更多巴西税费与州税率页面',
    stateSummaryHeading: '2026 州税率与物流参考',
    stateInternalLabel: '州内名义 ICMS',
    stateRtsLabel: '直邮 ICMS',
    stateDifalLabel: '自 SP 进口 DIFAL',
    stateTransitLabel: '参考时效（SP 发出）',
    daysUnit: '天',
    effectivePrefix: '实际有效',
    calculating: '计算中…',
    networkError: '网络错误，测算请求失败。',
    rateLimited: '演示限频（15 次/分钟），请稍后再试。',
    requestFailed: '请求失败（HTTP {status}）',
    ineligible: '不适用（>$3,000）',
    net: '净利',
    fixedFee: '固定费',
    shippingFee: '物流/运费计划',
    rtsIcmsNote: '{uf} · {pct}% 直邮 ICMS',
    formalIcmsNote: '{uf} · {pct}% 正式进口 ICMS',
    noCliff: '当前定价未触发佣金断层。',
    footerTagline: '面向巴西跨境卖家的到手成本、27 州 ICMS 与平台断层计算引擎。',
  },
  en: {
    homeHref: '/',
    pricingHref: '/#pricing',
    navCalc: 'Calculator',
    navPricing: 'Pricing',
    navSheets: 'Free Sheets',
    calcTitle: 'Live calculator (Lei 15.502/2026)',
    lblFob: 'FOB value (USD)',
    lblFreight: 'Freight (USD)',
    lblUf: 'State (UF)',
    lblRegime: 'Tax regime',
    lblChannel: 'Marketplace',
    lblPrice: 'Retail price (BRL)',
    optCompare: 'Compare RTS vs. Formal',
    optRts: 'Remessa Conforme (RTS)',
    optFormal: 'Formal Import',
    btnCalc: 'Recalculate',
    rateNote: 'Demo uses reference FX R$ 5.68/USD · 15 req/min per IP',
    resLandedLabel: 'Active landed cost',
    resRegimeLabel: 'Recommended regime',
    resMarginLabel: 'Net margin',
    resBreakEvenLabel: 'Break-even price',
    rtsName: 'Remessa Conforme',
    formalName: 'Formal Import',
    saves: 'Saves {x} vs. alternative',
    ctaSheetsTitle: 'Bulk-price 500 SKUs',
    ctaSheetsDesc: 'Drop =BR_LANDED_COST() into Google Sheets or Feishu. 10 free/mo.',
    ctaSheetsBtn: 'Open /sheets',
    ctaApiTitle: 'API, ERP & AI Agent key',
    ctaApiDesc: 'Live BCB PTAX FX, CEP routing, Comex Stat, ANVISA & MCP endpoint.',
    ctaApiBtn: 'View pricing',
    ctaPartnerTitle: 'White-label & 25% recurring',
    ctaPartnerDesc: 'Share ?brand= calculators with clients and earn 25% lifetime.',
    ctaPartnerBtn: 'Join partners',
    tableEyebrow: 'Live engine comparison',
    tableHeading: 'Remessa Conforme vs. Formal Import by value tier',
    tableCaption: 'Comparison of landed cost in USD and BRL and effective tax rate across customs value tiers',
    thTier: 'Customs tier',
    thRtsUsd: 'RTS USD',
    thRtsBrl: 'RTS BRL',
    thRtsRate: 'RTS rate',
    thFormalUsd: 'Formal USD',
    thFormalBrl: 'Formal BRL',
    thFormalRate: 'Formal rate',
    thBest: 'Best',
    formulaEyebrow: 'Methodology',
    formulaHeading: 'How this 2026 calculation works',
    faqEyebrow: 'FAQ',
    faqHeading: 'Frequently asked questions',
    relatedEyebrow: 'Related calculators',
    relatedHeading: 'Explore more Brazil tax & state guides',
    stateSummaryHeading: '2026 tax and logistics reference',
    stateInternalLabel: 'Modal internal ICMS',
    stateRtsLabel: 'Remessa Conforme ICMS',
    stateDifalLabel: 'DIFAL vs. SP (imported)',
    stateTransitLabel: 'Typical transit (from SP)',
    daysUnit: 'days',
    effectivePrefix: 'effective',
    calculating: 'Calculating…',
    networkError: 'Network error while running calculation.',
    rateLimited: 'Demo rate limit reached (15/min). Please retry shortly.',
    requestFailed: 'Request failed (HTTP {status})',
    ineligible: 'Ineligible (> $3,000)',
    net: 'Net',
    fixedFee: 'fixed',
    shippingFee: 'shipping/handling',
    rtsIcmsNote: '{uf} · {pct}% RTS ICMS',
    formalIcmsNote: '{uf} · {pct}% Formal ICMS',
    noCliff: 'No marketplace fee cliff triggered at this price.',
    footerTagline: 'Zero-PII landed-cost, 27-UF ICMS and marketplace fee engine for selling into Brazil.',
  },
};

function safeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('</', '<\\/')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

function fmtUsd(v: number): string {
  return `$${v.toFixed(2)}`;
}

function fmtBrl(v: number): string {
  return `R$ ${v.toFixed(2)}`;
}

function fmtPct(v: number): string {
  return `${v.toFixed(1)}%`;
}

function effectiveRatePct(nominalPct: number): string {
  return ((nominalPct / (100 - nominalPct)) * 100).toFixed(2);
}

const SEO_CSS = `
    .seo-hero { padding: 36px 0 48px; border-bottom: 1px solid var(--line-strong); }
    .seo-hero-grid { display: grid; grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr); gap: 36px; align-items: start; }
    .seo-hero h1 {
      font-family: var(--display); font-weight: 800; letter-spacing: 0.02em; text-transform: uppercase;
      line-height: 0.98; font-size: clamp(32px, 4.4vw, 52px); margin: 0 0 14px; color: var(--ink);
    }
    .seo-lead { font-size: 16px; color: var(--muted); margin: 0 0 22px; max-width: 560px; }
    .state-kpis { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 18px; }
    .state-kpi {
      background: var(--flap); border: 1px solid var(--line-strong); border-radius: var(--radius-sm);
      padding: 13px 15px; display: flex; flex-direction: column; gap: 3px;
    }
    .state-kpi .lbl { font-family: var(--mono); font-size: 10.5px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }
    .state-kpi .val { font-family: var(--display); font-size: 30px; font-weight: 800; color: var(--amber-ink); line-height: 1.05; }
    .state-kpi .sub { font-family: var(--mono); font-size: 11px; color: var(--subtle); }

    .calc-card { overflow: hidden; scroll-margin-top: 84px; background: var(--chassis-2); border: 1px solid var(--line-strong); border-radius: var(--radius-md); }
    .calc-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 13px 20px; background: var(--bg-deep); border-bottom: 1px solid var(--line-strong); }
    .calc-head h2 { margin: 0; font-family: var(--display); font-size: 19px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink); }
    .calc-form { padding: 16px 20px 18px; }
    .form-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; align-items: end; }
    .form-grid .field { grid-column: span 2; }
    .form-grid .field-uf { grid-column: span 1; }
    .form-grid .field-regime { grid-column: span 3; }
    .field label { display: block; font-family: var(--mono); font-size: 10.5px; font-weight: 700; color: var(--ink-2); text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 4px; }
    .field input, .field select {
      width: 100%; height: 42px; padding: 0 10px; border-radius: var(--radius-sm); border: 1px solid var(--line-strong);
      font-family: var(--mono); font-size: 14px; font-weight: 600; color: var(--ink); background: var(--flap); font-variant-numeric: tabular-nums;
    }
    .field input:focus, .field select:focus { outline: 2px solid var(--amber-soft); border-color: var(--amber); }
    .calc-actions { margin-top: 14px; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
    .calc-note { font-family: var(--mono); font-size: 11px; color: var(--subtle); margin: 10px 0 0; }
    .error-msg { color: var(--red); font-family: var(--mono); font-size: 12px; font-weight: 700; margin-top: 8px; }
    .error-msg:empty { display: none; }

    .calc-out { background: var(--readout-bg); color: var(--ink); padding: 18px 20px; border-top: 1px solid var(--line-strong); }
    .out-label { font-family: var(--mono); font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); }
    .out-top { display: flex; justify-content: space-between; gap: 14px; align-items: flex-start; flex-wrap: wrap; }
    .out-big { font-family: var(--display); font-size: clamp(34px, 4.2vw, 46px); font-weight: 800; line-height: 1; color: var(--ink); margin-top: 4px; }
    .out-sub { font-family: var(--mono); font-size: 11.5px; color: var(--muted); margin-top: 4px; }
    .regime-box { text-align: right; }
    .regime-value { display: inline-block; margin-top: 6px; padding: 4px 10px; border-radius: 2px; background: var(--amber); color: var(--btn-dark-ink); font-family: var(--mono); font-weight: 800; font-size: 12px; text-transform: uppercase; }
    .out-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
    .metric { background: var(--flap); border: 1px solid var(--line-strong); border-radius: var(--radius-sm); padding: 12px 14px; }
    .metric-value { font-family: var(--display); font-size: 24px; font-weight: 800; margin-top: 3px; font-variant-numeric: tabular-nums; color: var(--ink); }
    .metric-value.pos { color: var(--green); }
    .metric-value.neg { color: var(--red); }
    .metric-sub { font-family: var(--mono); font-size: 11px; color: var(--subtle); margin-top: 2px; }
    #res-warnings { margin-top: 12px; display: grid; gap: 6px; }
    .warning-box { display: flex; gap: 8px; padding: 9px 11px; border-radius: var(--radius-sm); background: var(--amber-soft); border: 1px solid var(--amber-border); color: var(--warn-ink); font-family: var(--mono); font-size: 11.5px; line-height: 1.45; }
    .warning-box::before { content: "WARN"; flex: none; padding: 1px 5px; border-radius: 2px; background: var(--amber); color: var(--btn-dark-ink); font-weight: 800; font-size: 9.5px; align-self: flex-start; }
    .ok-box { padding: 9px 11px; border-radius: var(--radius-sm); background: var(--green-soft); border: 1px solid var(--green-border); color: var(--ok-ink); font-family: var(--mono); font-size: 11.5px; }

    .cta-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 22px; }
    .cta-card { background: var(--flap); border: 1px solid var(--line-strong); border-radius: var(--radius-md); padding: 18px 20px; display: flex; flex-direction: column; gap: 7px; }
    .cta-card h3 { margin: 0; font-family: var(--display); font-size: 20px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; color: var(--ink); }
    .cta-card p { margin: 0; font-size: 13.5px; color: var(--muted); flex: 1; }
    .cta-card .btn { align-self: flex-start; min-height: 38px; padding: 8px 14px; font-size: 14px; margin-top: 6px; }

    /* Responsive comparison table (per responsive-table guidance) */
    .table-wrapper {
      overflow: auto;
      max-inline-size: 100%;
      max-block-size: min(520px, 80vh);
      container-type: inline-size;
      background: var(--flap);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-md);
    }
    .tier-table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }
    .tier-table caption {
      caption-side: top;
      text-align: left;
      padding: 13px 16px 10px;
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 700;
      color: var(--muted);
      background: var(--chassis-2);
      border-bottom: 1px solid var(--line);
    }
    .tier-table thead {
      position: sticky;
      inset-block-start: 0;
      z-index: 1;
      background: var(--chassis-3);
    }
    .tier-table th, .tier-table td {
      padding: 12px 14px;
      border-bottom: 1px solid var(--line);
      text-align: left;
      white-space: nowrap;
    }
    .tier-table thead th {
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
      background: var(--chassis-3);
    }
    .tier-table tbody th {
      position: sticky;
      inset-inline-start: 0;
      background: var(--flap);
      font-weight: 700;
      color: var(--ink);
      border-right: 1px solid var(--line);
    }
    .tier-table td { color: var(--ink-2); }
    .tier-table td.num, .tier-table th.num { text-align: right; }
    .best-badge {
      display: inline-block; padding: 3px 8px; border-radius: 2px;
      background: var(--green-soft); border: 1px solid var(--green-border); color: var(--green); font-family: var(--mono); font-size: 11px; font-weight: 700; text-transform: uppercase;
    }
    .best-badge.formal { background: var(--amber-soft); border-color: var(--amber-border); color: var(--warn-ink); }

    @container (width < 600px) {
      .tier-table, .tier-table caption, .tier-table thead, .tier-table tbody, .tier-table tr, .tier-table th, .tier-table td {
        display: block;
      }
      .tier-table thead {
        display: none;
      }
      .tier-table caption { padding: 14px 14px 10px; width: 100%; }
      .tier-table tr {
        margin: 12px;
        border: 1px solid var(--line-strong);
        border-radius: var(--radius-sm);
        overflow: hidden;
        background: var(--chassis-2);
      }
      .tier-table tbody th {
        position: sticky;
        inset-block-start: 0;
        z-index: 2;
        background: var(--chassis-3);
        border-right: 0;
        border-bottom: 1px solid var(--line);
      }
      .tier-table td {
        display: flex;
        justify-content: space-between;
        align-items: center;
        text-align: right;
        padding: 9px 12px;
      }
      .tier-table td::before {
        font-family: var(--mono);
        font-size: 11px;
        font-weight: 700;
        color: var(--muted);
        text-align: left;
        margin-right: 12px;
      }
      .tier-table td:nth-child(2)::before { content: var(--label-2) ": "; }
      .tier-table td:nth-child(3)::before { content: var(--label-3) ": "; }
      .tier-table td:nth-child(4)::before { content: var(--label-4) ": "; }
      .tier-table td:nth-child(5)::before { content: var(--label-5) ": "; }
      .tier-table td:nth-child(6)::before { content: var(--label-6) ": "; }
      .tier-table td:nth-child(7)::before { content: var(--label-7) ": "; }
      .tier-table td:nth-child(8)::before { content: var(--label-8) ": "; }
    }

    .notes-list { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .notes-list li {
      background: var(--flap); border: 1px solid var(--line); border-radius: var(--radius-sm);
      padding: 15px 17px; font-size: 14px; color: var(--ink-2);
    }

    /* Accessible FAQ accordion */
    .accordion { display: grid; gap: 10px; max-width: 840px; }
    .accordion details {
      background: var(--flap);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-sm);
      padding: 0 18px;
    }
    .accordion summary {
      list-style: none;
      display: flex;
      align-items: center;
      gap: 0.65ch;
      padding: 15px 0;
      font-weight: 700;
      font-size: 15.5px;
      cursor: pointer;
      color: var(--ink);
    }
    .accordion summary::-webkit-details-marker { display: none; }
    .accordion summary::before {
      content: "";
      inline-size: 1em;
      block-size: 1em;
      flex-shrink: 0;
      background-color: var(--amber-ink);
      -webkit-mask: url("${CHEVRON_SVG_DATA}") no-repeat center / contain;
      mask: url("${CHEVRON_SVG_DATA}") no-repeat center / contain;
      rotate: -90deg;
    }
    .accordion details[open] > summary::before { rotate: 0deg; }
    .accordion details::details-content {
      interpolate-size: allow-keywords;
      overflow: clip;
      contain: layout;
    }
    .accordion details:not([open])::details-content { block-size: 0; }
    .accordion .faq-answer {
      margin: 0;
      padding: 0 0 16px 24px;
      color: var(--muted);
      font-size: 14.5px;
      line-height: 1.6;
    }
    @media (prefers-reduced-motion: no-preference) {
      .accordion summary::before { transition: rotate 0.2s; }
      .accordion details::details-content {
        transition: block-size, content-visibility, display;
        transition-duration: 0.3s;
        transition-timing-function: ease-in-out;
        transition-behavior: allow-discrete;
      }
    }

    .related-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    .related-link {
      display: flex; flex-direction: column; gap: 5px; padding: 15px 17px;
      background: var(--flap); border: 1px solid var(--line-strong); border-radius: var(--radius-sm);
      color: var(--ink); transition: border-color 0.14s ease;
    }
    .related-link:hover { border-color: var(--amber-ink); text-decoration: none; }
    .related-link strong { font-size: 14px; color: var(--amber-ink); }
    .related-link span { font-family: var(--mono); font-size: 11px; color: var(--subtle); text-transform: uppercase; }

    @media (max-width: 960px) {
      .seo-hero-grid { grid-template-columns: minmax(0, 1fr); gap: 28px; }
      .cta-strip, .related-grid { grid-template-columns: minmax(0, 1fr); }
      .notes-list { grid-template-columns: minmax(0, 1fr); }
    }
    @media (max-width: 640px) {
      .seo-hero { padding: 28px 0 38px; }
      .form-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .form-grid .field, .form-grid .field-uf { grid-column: span 1; }
      .form-grid .field-regime, .form-grid .field-channel { grid-column: span 2; }
      .nav-links > a { display: none; }
      .regime-box { text-align: left; }
    }
    .paywall-card {
      margin-top: 12px;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1.5px solid var(--accent, #0f766e);
      background: var(--surface, #fff);
      display: grid;
      gap: 9px;
    }
    .paywall-card.hidden { display: none; }
    .paywall-card h4 { margin: 0; font-size: 14.5px; color: var(--ink, #111); }
    .paywall-card p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted, #4b5563); }
    .paywall-row, .web-key-form { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; }
    .web-key-form.hidden { display: none; }
    .paywall-row input, .web-key-form input {
      min-width: 0;
      width: 100%;
      padding: 9px 11px;
      border-radius: 8px;
      border: 1px solid var(--border, #d1d5db);
      background: var(--bg, #f9fafb);
      color: var(--ink, #111);
      font-size: 13.5px;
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
    .web-key-toggle { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .web-key-link { background: none; border: 0; padding: 0; color: var(--accent, #0f766e); font: inherit; font-weight: 600; cursor: pointer; text-decoration: underline; }
    .web-key-badge { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; background: rgba(16, 185, 129, 0.14); color: var(--accent, #047857); font-weight: 600; font-size: 12px; }
    @media (max-width: 520px) {
      .paywall-row, .web-key-form { grid-template-columns: 1fr; }
    }
`;

export function renderSeoPageHtml(
  pathname: string,
  baseUrl: string,
  usdBrlRate = DEFAULT_USD_BRL_FALLBACK,
): string | null {
  const spec = SEO_PAGE_BY_PATH.get(pathname);
  if (!spec) return null;

  const origin = baseUrl.replace(/\/+$/, '');
  const canonicalUrl = `${origin}${spec.path}`;
  const ui = UI_STRINGS[spec.locale];
  const activeFx = Number.isFinite(usdBrlRate) && usdBrlRate >= 1 && usdBrlRate <= 20
    ? usdBrlRate
    : DEFAULT_USD_BRL_FALLBACK;

  // Compute initial SSR result from spec.defaults
  const fobDefault = Math.max(0.01, Math.round((spec.defaults.customsValueUsd - spec.defaults.freightUsd) * 100) / 100);
  const parsedDefaults = parseLandedCostRequest({
    fobUsd: fobDefault,
    freightUsd: spec.defaults.freightUsd,
    destinationUf: spec.defaults.destinationUf,
    regime: spec.defaults.regime,
    channel: spec.defaults.channel,
    retailPriceBrl: spec.defaults.retailPriceBrl,
    usdBrlRate: activeFx,
  });
  const initialEval = parsedDefaults.ok
    ? evaluateLandedCost(parsedDefaults.value, activeFx)
    : null;
  const initialMp = initialEval?.marketplaces[0] ?? null;

  // Build 5-tier comparison table rows directly via tax-engine
  const tierRowsHtml = spec.comparisonTiersUsd.map(tierUsd => {
    const rts = calculateRemessaConforme({
      customsValueUsd: tierUsd,
      destinationUf: spec.defaults.destinationUf,
      usdBrlRate: activeFx,
    });
    const formal = calculateFormalImport({
      customsValueUsd: tierUsd,
      destinationUf: spec.defaults.destinationUf,
      usdBrlRate: activeFx,
    });
    const formalWins = !rts.eligible || formal.landedCostUsd < rts.landedCostUsd;
    const rtsUsdText = rts.eligible ? fmtUsd(rts.landedCostUsd) : ui.ineligible;
    const rtsBrlText = rts.eligible ? fmtBrl(rts.landedCostBrl) : '—';
    const rtsRateText = rts.eligible ? fmtPct(rts.effectiveTaxRatePct) : '—';
    const bestLabel = formalWins ? ui.formalName : ui.rtsName;
    return `
                <tr>
                  <th scope="row" class="mono">${fmtUsd(tierUsd)}</th>
                  <td class="num mono">${escapeHtml(rtsUsdText)}</td>
                  <td class="num mono">${escapeHtml(rtsBrlText)}</td>
                  <td class="num mono">${escapeHtml(rtsRateText)}</td>
                  <td class="num mono">${escapeHtml(fmtUsd(formal.landedCostUsd))}</td>
                  <td class="num mono">${escapeHtml(fmtBrl(formal.landedCostBrl))}</td>
                  <td class="num mono">${escapeHtml(fmtPct(formal.effectiveTaxRatePct))}</td>
                  <td><span class="best-badge${formalWins ? ' formal' : ''}">${escapeHtml(bestLabel)}</span></td>
                </tr>`;
  }).join('');

  const cssQuoted = (s: string) => `'${escapeHtml(s).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
  const tableLabelVars = [
    `--label-2:${cssQuoted(ui.thRtsUsd)}`,
    `--label-3:${cssQuoted(ui.thRtsBrl)}`,
    `--label-4:${cssQuoted(ui.thRtsRate)}`,
    `--label-5:${cssQuoted(ui.thFormalUsd)}`,
    `--label-6:${cssQuoted(ui.thFormalBrl)}`,
    `--label-7:${cssQuoted(ui.thFormalRate)}`,
    `--label-8:${cssQuoted(ui.thBest)}`,
  ].join(';');

  // Optional state KPI grid
  let stateKpisHtml = '';
  if (spec.kind === 'state' && spec.uf) {
    const ref = getStateFreightReference(spec.uf);
    const internalPct = getInternalIcmsPct(spec.uf);
    const rtsPct = getRemessaIcmsPct(spec.uf);
    const difalImportedPct = computeDifalPct('SP', spec.uf, 'imported');
    const fecpLabel = spec.uf === 'SE' ? 'FECOEP' : 'FECP';
    const internalSub = ref.fecpPct > 0
      ? `${ref.baseInternalIcmsPct}% + ${ref.fecpPct}% ${fecpLabel} · ${ui.effectivePrefix} ${effectiveRatePct(internalPct)}%`
      : `${ui.effectivePrefix} ${effectiveRatePct(internalPct)}%`;
    stateKpisHtml = `
          <div class="state-kpis" aria-label="${escapeHtml(ui.stateSummaryHeading)}">
            <div class="state-kpi">
              <div class="lbl">${escapeHtml(ui.stateInternalLabel)}</div>
              <div class="val num">${internalPct}%</div>
              <div class="sub">${escapeHtml(internalSub)}</div>
            </div>
            <div class="state-kpi">
              <div class="lbl">${escapeHtml(ui.stateRtsLabel)}</div>
              <div class="val num">${rtsPct}%</div>
              <div class="sub">${escapeHtml(ui.effectivePrefix)} ${effectiveRatePct(rtsPct)}%</div>
            </div>
            <div class="state-kpi">
              <div class="lbl">${escapeHtml(ui.stateDifalLabel)}</div>
              <div class="val num">${difalImportedPct}%</div>
              <div class="sub">${escapeHtml(spec.uf)} · ${escapeHtml(ref.macroRegion)}</div>
            </div>
            <div class="state-kpi">
              <div class="lbl">${escapeHtml(ui.stateTransitLabel)}</div>
              <div class="val num">${ref.typicalTransitDaysMin}–${ref.typicalTransitDaysMax}</div>
              <div class="sub">${escapeHtml(ui.daysUnit)} · ${ref.relativeFreightMultiplier.toFixed(2)}× frete</div>
            </div>
          </div>`;
  }

  // Hreflang alternates for grouped scenario pages
  const groupMembers = spec.hreflangGroup ? (HREFLANG_GROUPS.get(spec.hreflangGroup) ?? []) : [];
  let hreflangLinksHtml = '';
  if (groupMembers.length > 1) {
    hreflangLinksHtml = groupMembers
      .map(member => `<link rel="alternate" hreflang="${member.htmlLang}" href="${escapeHtml(`${origin}${member.path}`)}" />`)
      .join('\n  ');
    const xDefaultMember = groupMembers.find(m => m.locale === 'en') ?? groupMembers.find(m => m.locale === 'pt') ?? groupMembers[0];
    if (xDefaultMember) {
      hreflangLinksHtml += `\n  <link rel="alternate" hreflang="x-default" href="${escapeHtml(`${origin}${xDefaultMember.path}`)}" />`;
    }
  }

  // JSON-LD structured data (SoftwareApplication + FAQPage)
  const softwareAppSchema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: spec.h1,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web',
    inLanguage: spec.htmlLang,
    url: canonicalUrl,
    description: spec.metaDescription,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: spec.faqs.map(faq => ({
      '@type': 'Question',
      name: faq.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.a,
      },
    })),
  };

  const ufOptionsHtml = BRAZIL_UF_CODES.map(
    uf => `<option value="${uf}"${uf === spec.defaults.destinationUf ? ' selected' : ''}>${uf}</option>`,
  ).join('');

  const channelOptionsHtml = CHANNELS.map(
    ch => `<option value="${ch.value}"${ch.value === spec.defaults.channel ? ' selected' : ''}>${escapeHtml(ch.label)}</option>`,
  ).join('');

  const formulaNotesHtml = spec.formulaNotes
    .map(note => `<li>${escapeHtml(note)}</li>`)
    .join('');

  const faqHtml = spec.faqs
    .map(faq => `
          <details>
            <summary>${escapeHtml(faq.q)}</summary>
            <p class="faq-answer">${escapeHtml(faq.a)}</p>
          </details>`)
    .join('');

  const relatedHtml = spec.relatedPaths
    .map(relPath => SEO_PAGE_BY_PATH.get(relPath))
    .filter((rel): rel is SeoPageSpec => rel !== undefined && rel.path !== spec.path)
    .map(rel => `
          <a class="related-link" href="${escapeHtml(rel.path)}">
            <strong>${escapeHtml(rel.h1)}</strong>
            <span>${escapeHtml(rel.eyebrow)}</span>
          </a>`)
    .join('');

  const initIsRts = Boolean(initialEval && initialEval.recommendedRegime === 'remessa_conforme' && initialEval.remessaConforme?.eligible);
  const initActiveIcms = initIsRts
    ? (initialEval?.remessaConforme?.icmsRatePct ?? getRemessaIcmsPct(spec.defaults.destinationUf))
    : (initialEval?.formalImport?.icmsRatePct ?? getInternalIcmsPct(spec.defaults.destinationUf));
  const initRegimeLabel = initialEval
    ? (initIsRts ? ui.rtsName : ui.formalName)
    : '—';
  const initSavings = initialEval && typeof initialEval.savingsUsd === 'number'
    ? ui.saves.replace('{x}', fmtUsd(initialEval.savingsUsd))
    : (initIsRts ? ui.rtsIcmsNote : ui.formalIcmsNote)
        .replace('{uf}', spec.defaults.destinationUf)
        .replace('{pct}', String(initActiveIcms));
  const initFeeText = initialMp
    ? `${initialMp.commissionPct}% + ${fmtBrl(initialMp.fixedFeeBrl)} ${ui.fixedFee}${
        typeof initialMp.shippingProgramFeeBrl === 'number' && initialMp.shippingProgramFeeBrl > 0
          ? ` + ${fmtBrl(initialMp.shippingProgramFeeBrl)} ${ui.shippingFee}`
          : ''
      }`
    : '—';
  const initMarginClass = initialMp && typeof initialMp.netMarginPct === 'number'
    ? (initialMp.netMarginPct >= 0 ? ' pos' : ' neg')
    : '';
  const initWarningsHtml = initialMp
    ? (initialMp.cliffWarnings.length > 0
      ? initialMp.cliffWarnings.map(w => `<div class="warning-box">${escapeHtml(w.message)}</div>`).join('')
      : `<div class="ok-box">${escapeHtml(ui.noCliff)}</div>`)
    : '';

  const clientCopy = {
    rtsName: ui.rtsName,
    formalName: ui.formalName,
    saves: ui.saves,
    net: ui.net,
    fixedFee: ui.fixedFee,
    shippingFee: ui.shippingFee,
    rtsIcmsNote: ui.rtsIcmsNote,
    formalIcmsNote: ui.formalIcmsNote,
    noCliff: ui.noCliff,
    networkError: ui.networkError,
    rateLimited: ui.rateLimited,
    requestFailed: ui.requestFailed,
  };

  return `<!doctype html>
<html lang="${spec.htmlLang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#f4f2ec" />
  <title>${escapeHtml(spec.title)}</title>
  <meta name="description" content="${escapeHtml(spec.metaDescription)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  ${hreflangLinksHtml}
  <meta property="og:title" content="${escapeHtml(spec.title)}" />
  <meta property="og:description" content="${escapeHtml(spec.metaDescription)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${escapeHtml(spec.title)}" />
  <meta name="twitter:description" content="${escapeHtml(spec.metaDescription)}" />
  ${FONT_LINKS_HTML}
  <link rel="icon" href="data:image/svg+xml,${encodeURIComponent(BRAND_MARK_SVG.replace('class="brand-mark" ', 'xmlns="http://www.w3.org/2000/svg" '))}" />
  <script type="application/ld+json">${safeJsonLd(softwareAppSchema)}</script>
  <script type="application/ld+json">${safeJsonLd(faqSchema)}</script>
  ${THEME_INIT_SCRIPT}
  <style>${BASE_CSS}${SEO_CSS}</style>
</head>
<body>
  <header class="site-header">
    <div class="container nav">
      <a href="${ui.homeHref}" class="brand">${BRAND_MARK_SVG}<span class="brand-text">Brazil Trade Intel</span></a>
      <nav class="nav-links" aria-label="Primary">
        <a href="#calculator">${escapeHtml(ui.navCalc)}</a>
        <a href="${spec.locale === 'en' ? '/sheets' : `/${spec.locale}/sheets`}">${escapeHtml(ui.navSheets)}</a>
        <a href="${ui.pricingHref}">${escapeHtml(ui.navPricing)}</a>
        <span class="lang-switch" aria-label="Language">
          <a href="/" class="${spec.locale === 'en' ? 'active-lang' : ''}" hreflang="en">EN</a>
          <a href="/pt" class="${spec.locale === 'pt' ? 'active-lang' : ''}" hreflang="pt-BR">PT</a>
          <a href="/cn" class="${spec.locale === 'cn' ? 'active-lang' : ''}" hreflang="zh-CN">中文</a>
        </span>
        ${THEME_TOGGLE_HTML}
      </nav>
    </div>
  </header>

  <main>
    <section class="seo-hero">
      <div class="container">
        <div class="seo-hero-grid">
          <div>
            <h1>${escapeHtml(spec.h1)}</h1>
            <p class="seo-lead">${escapeHtml(spec.lead)}</p>
            ${stateKpisHtml}
          </div>

          <div class="calc-card" id="calculator">
            <div class="calc-head">
              <h2>${escapeHtml(ui.calcTitle)}</h2>
              <span class="lamp">LIVE</span>
            </div>
            <form id="seo-calc-form" class="calc-form">
              <div class="form-grid">
                <div class="field">
                  <label for="fobUsd">${escapeHtml(ui.lblFob)}</label>
                  <input id="fobUsd" name="fobUsd" type="number" inputmode="decimal" step="0.01" min="0.01" value="${fobDefault}" required />
                </div>
                <div class="field">
                  <label for="freightUsd">${escapeHtml(ui.lblFreight)}</label>
                  <input id="freightUsd" name="freightUsd" type="number" inputmode="decimal" step="0.01" min="0" value="${spec.defaults.freightUsd}" required />
                </div>
                <div class="field">
                  <label for="retailPriceBrl">${escapeHtml(ui.lblPrice)}</label>
                  <input id="retailPriceBrl" name="retailPriceBrl" type="number" inputmode="decimal" step="0.01" min="0.01" value="${spec.defaults.retailPriceBrl}" required />
                </div>
                <div class="field field-channel">
                  <label for="channel">${escapeHtml(ui.lblChannel)}</label>
                  <select id="channel" name="channel">${channelOptionsHtml}</select>
                </div>
                <div class="field field-uf">
                  <label for="destinationUf">${escapeHtml(ui.lblUf)}</label>
                  <select id="destinationUf" name="destinationUf">${ufOptionsHtml}</select>
                </div>
                <div class="field field-regime">
                  <label for="regime">${escapeHtml(ui.lblRegime)}</label>
                  <select id="regime" name="regime">
                    <option value="compare"${spec.defaults.regime === 'compare' ? ' selected' : ''}>${escapeHtml(ui.optCompare)}</option>
                    <option value="remessa_conforme"${spec.defaults.regime === 'remessa_conforme' ? ' selected' : ''}>${escapeHtml(ui.optRts)}</option>
                    <option value="formal_import"${spec.defaults.regime === 'formal_import' ? ' selected' : ''}>${escapeHtml(ui.optFormal)}</option>
                  </select>
                </div>
              </div>
              <div class="calc-actions">
                <button type="submit" id="seo-calc-submit" class="btn btn-primary">${escapeHtml(ui.btnCalc)}</button>
              </div>
              <div id="seo-calc-error" class="error-msg" role="alert"></div>
              <div id="seo-paywall-card" class="paywall-card hidden" role="region" aria-live="polite">
                <h4>${spec.locale === 'cn' ? '今日 5 次免费试算已用完' : spec.locale === 'pt' ? 'Limite diário de 5 cálculos grátis atingido' : 'Daily limit of 5 free calculations reached'}</h4>
                <p>${spec.locale === 'cn' ? '$19 一次性解锁 1,000 次（永不过期）— 无需写代码，网页计算器 + Google Sheets 表格 + API 通用。' : spec.locale === 'pt' ? 'Desbloqueie 1.000 cálculos por US$ 19 (sem expirar) — sem código, válido na calculadora web, Google Sheets e API.' : 'Unlock 1,000 runs for $19 one-time (never expires) — no coding needed, works in this web calculator, Google Sheets, and API.'}</p>
                <div class="paywall-row">
                  <input id="seo-paywall-email" type="email" placeholder="${spec.locale === 'cn' ? '输入接收通行证 Key 的邮箱' : spec.locale === 'pt' ? 'Seu e-mail para receber a chave' : 'Email to receive your pass key'}" autocomplete="email" />
                  <button type="button" id="seo-paywall-buy" class="btn btn-primary">${spec.locale === 'cn' ? '解锁 1,000 次 · $19' : spec.locale === 'pt' ? 'Desbloquear 1.000 · $19' : 'Unlock 1,000 runs · $19'}</button>
                </div>
                <div id="seo-paywall-status" class="paywall-status" aria-live="polite"></div>
              </div>
              <div class="web-key-bar" id="seo-web-key-bar">
                <div class="web-key-toggle">
                  <span id="seo-web-key-state">${spec.locale === 'cn' ? '免费试算：5 次/天（免注册）' : spec.locale === 'pt' ? 'Grátis: 5 cálculos/dia (sem cadastro)' : 'Free demo: 5 runs/day (no sign-up)'}</span>
                  <button type="button" id="seo-web-key-toggle" class="web-key-link">${spec.locale === 'cn' ? '已有通行证 Key？粘贴解锁' : spec.locale === 'pt' ? 'Já tem uma chave? Desbloquear' : 'Have a pass key? Unlock'}</button>
                </div>
                <div id="seo-web-key-form" class="web-key-form hidden">
                  <input id="seo-web-key-input" type="password" placeholder="bti_live_..." autocomplete="off" />
                  <button type="button" id="seo-web-key-save" class="btn btn-ghost">${spec.locale === 'cn' ? '启用 Key' : spec.locale === 'pt' ? 'Ativar' : 'Activate'}</button>
                </div>
              </div>
              <p class="calc-note">${escapeHtml(ui.rateNote)}</p>
            </form>

            <div class="calc-out" id="seo-calc-results" aria-live="polite">
              <div class="out-top">
                <div>
                  <div class="out-label">${escapeHtml(ui.resLandedLabel)}</div>
                  <div class="out-big num" id="res-landed-usd">${initialEval ? escapeHtml(fmtUsd(initialEval.activeLandedCostUsd)) : '—'}</div>
                  <div class="out-sub num" id="res-landed-brl">${initialEval ? `${escapeHtml(fmtBrl(initialEval.activeLandedCostBrl))} · FX ${activeFx.toFixed(2)}` : `FX ${activeFx.toFixed(2)}`}</div>
                </div>
                <div class="regime-box">
                  <div class="out-label">${escapeHtml(ui.resRegimeLabel)}</div>
                  <div class="regime-value" id="res-regime">${escapeHtml(initRegimeLabel)}</div>
                  <div class="out-sub" id="res-savings">${escapeHtml(initSavings)}</div>
                </div>
              </div>
              <div class="out-metrics">
                <div class="metric">
                  <div class="out-label">${escapeHtml(ui.resMarginLabel)}</div>
                  <div class="metric-value${initMarginClass}" id="res-margin">${initialMp && typeof initialMp.netMarginPct === 'number' ? escapeHtml(fmtPct(initialMp.netMarginPct)) : '—'}</div>
                  <div class="metric-sub" id="res-profit">${initialMp && typeof initialMp.netProfitBrl === 'number' && typeof initialMp.netProfitUsd === 'number' ? `${escapeHtml(ui.net)} ${escapeHtml(fmtBrl(initialMp.netProfitBrl))} / ${escapeHtml(fmtUsd(initialMp.netProfitUsd))}` : '—'}</div>
                </div>
                <div class="metric">
                  <div class="out-label">${escapeHtml(ui.resBreakEvenLabel)}</div>
                  <div class="metric-value" id="res-breakeven">${initialMp && typeof initialMp.breakEvenRetailPriceBrl === 'number' ? escapeHtml(fmtBrl(initialMp.breakEvenRetailPriceBrl)) : '—'}</div>
                  <div class="metric-sub" id="res-fees">${escapeHtml(initFeeText)}</div>
                </div>
              </div>
              <div id="res-warnings">${initWarningsHtml}</div>
            </div>
          </div>
        </div>

        <div class="cta-strip">
          <div class="cta-card">
            <h3>${escapeHtml(ui.ctaSheetsTitle)}</h3>
            <p>${escapeHtml(ui.ctaSheetsDesc)}</p>
            <a href="${spec.locale === 'en' ? '/sheets' : `/${spec.locale}/sheets`}" class="btn btn-primary">${escapeHtml(ui.ctaSheetsBtn)}</a>
          </div>
          <div class="cta-card">
            <h3>${escapeHtml(ui.ctaApiTitle)}</h3>
            <p>${escapeHtml(ui.ctaApiDesc)}</p>
            <a href="${ui.pricingHref}" class="btn btn-accent">${escapeHtml(ui.ctaApiBtn)}</a>
          </div>
          <div class="cta-card">
            <h3>${escapeHtml(ui.ctaPartnerTitle)}</h3>
            <p>${escapeHtml(ui.ctaPartnerDesc)}</p>
            <a href="${PARTNERS_URL}" target="_blank" rel="noopener" class="btn btn-ghost">${escapeHtml(ui.ctaPartnerBtn)}</a>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-head">
          <h2>${escapeHtml(ui.tableHeading)}</h2>
        </div>
        <div tabindex="0" role="region" aria-labelledby="tier-table-caption" class="table-wrapper">
          <table class="tier-table" style="${tableLabelVars}">
            <caption id="tier-table-caption">${escapeHtml(ui.tableCaption)} (${escapeHtml(spec.defaults.destinationUf)} · FX ${activeFx.toFixed(2)})</caption>
            <thead>
              <tr>
                <th scope="col">${escapeHtml(ui.thTier)}</th>
                <th scope="col" class="num">${escapeHtml(ui.thRtsUsd)}</th>
                <th scope="col" class="num">${escapeHtml(ui.thRtsBrl)}</th>
                <th scope="col" class="num">${escapeHtml(ui.thRtsRate)}</th>
                <th scope="col" class="num">${escapeHtml(ui.thFormalUsd)}</th>
                <th scope="col" class="num">${escapeHtml(ui.thFormalBrl)}</th>
                <th scope="col" class="num">${escapeHtml(ui.thFormalRate)}</th>
                <th scope="col">${escapeHtml(ui.thBest)}</th>
              </tr>
            </thead>
            <tbody>${tierRowsHtml}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-head">
          <h2>${escapeHtml(ui.formulaHeading)}</h2>
        </div>
        <ul class="notes-list">${formulaNotesHtml}</ul>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="accordion" aria-labelledby="faq-heading">
          <div class="section-head" style="margin-bottom: 18px;">
            <h2 id="faq-heading">${escapeHtml(ui.faqHeading)}</h2>
          </div>${faqHtml}
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-head" style="margin-bottom: 22px;">
          <h2>${escapeHtml(ui.relatedHeading)}</h2>
        </div>
        <div class="related-grid">${relatedHtml}
        </div>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand">
          <a href="${ui.homeHref}" class="brand">${BRAND_MARK_SVG}<span>Brazil Trade Intel</span></a>
          <p>${escapeHtml(ui.footerTagline)}</p>
        </div>
        <nav class="footer-links" aria-label="Footer">
          <a href="/">/</a>
          <a href="/pt">/pt</a>
          <a href="/cn">/cn</a>
          <a href="/sheets">/sheets</a>
          <a href="/pt/calculadora-remessa-conforme-2026">RTS 2026</a>
          <a href="/cn/remessa-conforme-50-usd">50 美元新税法</a>
          <a href="/pt/icms/sp">ICMS SP</a>
          <a href="/sitemap.xml">/sitemap.xml</a>
          <a href="/llms.txt">/llms.txt</a>
        </nav>
      </div>
      <p class="compliance">Official public Brazil trade &amp; tax reference API; no PII stored.</p>
    </div>
  </footer>

  <script>
    (function () {
      var T = ${jsonForScript(clientCopy)};
      var form = document.getElementById('seo-calc-form');
      var $ = function (id) { return document.getElementById(id); };
      function fmtUsd(v) { return typeof v === 'number' ? '$' + v.toFixed(2) : '—'; }
      function fmtBrl(v) { return typeof v === 'number' ? 'R$ ' + v.toFixed(2) : '—'; }
      function fmtPct(v) { return typeof v === 'number' ? v.toFixed(1) + '%' : '—'; }
      function fill(tpl, vars) { return tpl.replace(/\\{(\\w+)\\}/g, function (_, k) { return vars[k] === undefined ? '' : String(vars[k]); }); }

      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var errEl = $('seo-calc-error');
        var btn = $('seo-calc-submit');
        errEl.textContent = '';
        btn.disabled = true;

        var payload = {
          fobUsd: Number($('fobUsd').value),
          freightUsd: Number($('freightUsd').value),
          destinationUf: $('destinationUf').value,
          regime: $('regime').value,
          channel: $('channel').value,
          retailPriceBrl: Number($('retailPriceBrl').value)
        };

        try {
          var savedKey = '';
          try { savedKey = (localStorage.getItem('bti_web_api_key') || '').trim(); } catch (e) {}
          var endpoint = savedKey ? '/v1/landed-cost' : '/v1/demo/landed-cost';
          var reqHeaders = { 'content-type': 'application/json' };
          if (savedKey) reqHeaders['x-api-key'] = savedKey;
          var res = await fetch(endpoint, {
            method: 'POST',
            headers: reqHeaders,
            body: JSON.stringify(payload)
          });
          var data = await res.json();
          var pwCard = $('seo-paywall-card');
          if (!res.ok) {
            if (res.status === 429 && !savedKey) {
              errEl.textContent = '';
              if (pwCard) pwCard.classList.remove('hidden');
              return;
            }
            if ((res.status === 401 || res.status === 403) && savedKey) {
              errEl.textContent = ${spec.locale === 'cn' ? "'通行证 Key 无效或已失效，请重新粘贴或清除后使用免费试算。'" : spec.locale === 'pt' ? "'Chave inválida ou revogada. Verifique ou limpe para usar o modo grátis.'" : "'Pass key is invalid or revoked. Re-enter or clear it to use the free demo.'"};
              if ($('seo-web-key-form')) $('seo-web-key-form').classList.remove('hidden');
              return;
            }
            errEl.textContent = res.status === 429 ? T.rateLimited : (data.message || data.error || fill(T.requestFailed, { status: res.status }));
            return;
          }
          if (pwCard) pwCard.classList.add('hidden');
          var remHdr = res.headers.get('X-Credits-Remaining');
          if (savedKey && remHdr !== null) syncSeoKeyUi(Number(remHdr));
          var lc = data.landedCost;
          var mp = lc.marketplaces && lc.marketplaces[0] ? lc.marketplaces[0] : null;
          var isRts = lc.recommendedRegime === 'remessa_conforme' && !!(lc.remessaConforme && lc.remessaConforme.eligible);
          var activeIcms = isRts
            ? lc.remessaConforme.icmsRatePct
            : (lc.formalImport ? lc.formalImport.icmsRatePct : lc.stateReference.internalIcmsPct);
          $('res-regime').textContent = isRts ? T.rtsName : T.formalName;
          $('res-savings').textContent = typeof lc.savingsUsd === 'number'
            ? fill(T.saves, { x: fmtUsd(lc.savingsUsd) })
            : fill(isRts ? T.rtsIcmsNote : T.formalIcmsNote, { uf: lc.destinationUf, pct: activeIcms });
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
            if (typeof mp.shippingProgramFeeBrl === 'number' && mp.shippingProgramFeeBrl > 0) {
              feeText += ' + ' + fmtBrl(mp.shippingProgramFeeBrl) + ' ' + T.shippingFee;
            }
            $('res-fees').textContent = feeText;
          }

          var warnContainer = $('res-warnings');
          warnContainer.textContent = '';
          var warnings = mp && Array.isArray(mp.cliffWarnings) ? mp.cliffWarnings : [];
          warnings.forEach(function (w) {
            var d = document.createElement('div');
            d.className = 'warning-box';
            d.textContent = w.message;
            warnContainer.appendChild(d);
          });
          if (mp && warnings.length === 0) {
            var ok = document.createElement('div');
            ok.className = 'ok-box';
            ok.textContent = T.noCliff;
            warnContainer.appendChild(ok);
          }
        } catch (e) {
          errEl.textContent = T.networkError;
        } finally {
          btn.disabled = false;
        }
      });

      var KEY_STORAGE = 'bti_web_api_key';
      function getSavedKey() {
        try { return (localStorage.getItem(KEY_STORAGE) || '').trim(); } catch (e) { return ''; }
      }
      function syncSeoKeyUi(creditsRemaining) {
        var stateEl = $('seo-web-key-state');
        var toggleBtn = $('seo-web-key-toggle');
        var k = getSavedKey();
        if (!stateEl || !toggleBtn) return;
        if (k) {
          var suffix = typeof creditsRemaining === 'number' && !isNaN(creditsRemaining)
            ? (${spec.locale === 'cn' ? "' · 剩余 ' + creditsRemaining + ' 次'" : spec.locale === 'pt' ? "' · ' + creditsRemaining + ' créditos'" : "' · ' + creditsRemaining + ' credits left'"})
            : '';
          stateEl.innerHTML = '<span class="web-key-badge">' + (${spec.locale === 'cn' ? "'通行证已解锁'" : spec.locale === 'pt' ? "'Chave ativa'" : "'Pass key active'"}) + suffix + '</span>';
          toggleBtn.textContent = ${spec.locale === 'cn' ? "'更换 / 清除 Key'" : spec.locale === 'pt' ? "'Alterar / limpar chave'" : "'Change / clear key'"};
        } else {
          stateEl.textContent = ${spec.locale === 'cn' ? "'免费试算：5 次/天（免注册）'" : spec.locale === 'pt' ? "'Grátis: 5 cálculos/dia (sem cadastro)'" : "'Free demo: 5 runs/day (no sign-up)'"};
          toggleBtn.textContent = ${spec.locale === 'cn' ? "'已有通行证 Key？粘贴解锁'" : spec.locale === 'pt' ? "'Já tem uma chave? Desbloquear'" : "'Have a pass key? Unlock'"};
        }
      }
      syncSeoKeyUi();
      var seoToggle = $('seo-web-key-toggle');
      var seoKeyForm = $('seo-web-key-form');
      var seoKeyInput = $('seo-web-key-input');
      var seoKeySave = $('seo-web-key-save');
      if (seoToggle && seoKeyForm) {
        seoToggle.addEventListener('click', function () {
          seoKeyForm.classList.toggle('hidden');
          if (!seoKeyForm.classList.contains('hidden') && seoKeyInput) seoKeyInput.focus();
        });
      }
      if (seoKeySave && seoKeyInput) {
        seoKeySave.addEventListener('click', function () {
          var val = seoKeyInput.value.trim();
          try {
            if (val) localStorage.setItem(KEY_STORAGE, val);
            else localStorage.removeItem(KEY_STORAGE);
          } catch (e) {}
          if (seoKeyForm) seoKeyForm.classList.add('hidden');
          if ($('seo-paywall-card')) $('seo-paywall-card').classList.add('hidden');
          syncSeoKeyUi();
        });
      }
      var seoPwBuy = $('seo-paywall-buy');
      var seoPwEmail = $('seo-paywall-email');
      var seoPwStatus = $('seo-paywall-status');
      if (seoPwBuy && seoPwEmail && seoPwStatus) {
        seoPwBuy.addEventListener('click', async function () {
          var email = seoPwEmail.value.trim();
          if (!email || !seoPwEmail.checkValidity()) {
            seoPwStatus.textContent = ${spec.locale === 'cn' ? "'请先输入有效邮箱，用于接收通行证 Key。'" : spec.locale === 'pt' ? "'Digite um e-mail válido para receber sua chave.'" : "'Enter a valid email address to receive your pass key.'"};
            seoPwEmail.focus();
            return;
          }
          seoPwBuy.disabled = true;
          seoPwStatus.textContent = ${spec.locale === 'cn' ? "'正在创建安全结账页…'" : spec.locale === 'pt' ? "'Criando checkout seguro…'" : "'Creating secure checkout…'"};
          try {
            var r = await fetch('/v1/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ planCode: 'starter_credits', email: email }) });
            var d = await r.json();
            if (!r.ok) { seoPwStatus.textContent = d.message || d.error || ('HTTP ' + r.status); return; }
            if (d.checkoutUrl) window.location.href = d.checkoutUrl;
          } catch (e) {
            seoPwStatus.textContent = T.networkError;
          } finally {
            seoPwBuy.disabled = false;
          }
        });
      }
    })();
  </script>
  ${THEME_TOGGLE_SCRIPT}
</body>
</html>`;
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function renderSitemapXml(baseUrl: string, lastmodDate: string): string {
  const origin = baseUrl.replace(/\/+$/, '');
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(lastmodDate) ? lastmodDate : '2026-01-01';
  const urls = [
    { path: '/', priority: '1.0' },
    { path: '/pt', priority: '0.9' },
    { path: '/cn', priority: '0.9' },
    { path: '/sheets', priority: '0.8' },
    { path: '/store/wire2mcp', priority: '0.9' },
    { path: '/store/epub', priority: '0.9' },
    ...SEO_PAGE_SPECS.map(spec => ({
      path: spec.path,
      priority: spec.kind === 'scenario' ? '0.8' : '0.7',
    })),
  ];
  const entries = urls
    .map(u => `  <url><loc>${escapeXml(`${origin}${u.path}`)}</loc><lastmod>${safeDate}</lastmod><priority>${u.priority}</priority></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export function renderRobotsTxt(baseUrl: string): string {
  const origin = baseUrl.replace(/\/+$/, '');
  return `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`;
}
