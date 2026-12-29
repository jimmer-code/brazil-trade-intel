export const BRAZIL_UF_CODES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

export type BrazilUfCode = (typeof BRAZIL_UF_CODES)[number];

export type MacroRegion = 'Norte' | 'Nordeste' | 'Centro-Oeste' | 'Sudeste' | 'Sul';

export type GoodsOrigin = 'domestic' | 'imported';

export type TaxRegime = 'remessa_conforme' | 'formal_import' | 'compare' | 'domestic_brl';

export type MarketplaceChannel =
  | 'tiktok_shop_br'
  | 'mercadolivre'
  | 'shopee_br'
  | 'amazon_br';

export type MercadoLivrePlan = 'classico' | 'premium';
export type MercadoLivreFulfillment = 'full' | 'coleta' | 'agencia' | 'flex' | 'self';
export type AmazonPlan = 'professional' | 'individual';

export interface ValidationIssue {
  field: string;
  code: string;
  message: string;
}

export class ValidationError extends Error {
  readonly code = 'VALIDATION_ERROR';
  readonly issues: readonly ValidationIssue[];

  constructor(message: string, issues: readonly ValidationIssue[]) {
    super(message);
    this.name = 'ValidationError';
    this.issues = issues;
  }

  toJSON(): { code: string; message: string; issues: readonly ValidationIssue[] } {
    return {
      code: this.code,
      message: this.message,
      issues: this.issues,
    };
  }
}

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: ValidationError };

export interface FormalImportOptions {
  iiRatePct: number;
  ipiRatePct: number;
  pisRatePct: number;
  cofinsRatePct: number;
  siscomexFeeUsd?: number;
  unitsPerShipment: number;
  icmsRatePct?: number;
  goodsOrigin: GoodsOrigin;
}

export interface MarketplaceOptions {
  channel?: MarketplaceChannel;
  retailPriceBrl?: number;
  targetMarginPct?: number;
  shippingCostBrl?: number;
  tiktokShippingProgram: boolean;
  mercadoLivrePlan: MercadoLivrePlan;
  mercadoLivreFulfillment: MercadoLivreFulfillment;
  amazonPlan: AmazonPlan;
}

export interface LandedCostRequest {
  fobUsd: number;
  freightUsd: number;
  insuranceUsd: number;
  unitCostBrl?: number;
  localFreightBrl?: number;
  domesticTaxPct?: number;
  destinationUf: BrazilUfCode;
  destinationUfExplicit: boolean;
  originUf?: BrazilUfCode;
  cep?: string;
  regime: TaxRegime;
  usdBrlRate?: number;
  ncmChapter?: string;
  productKeyword?: string;
  formalImport: FormalImportOptions;
  marketplace: MarketplaceOptions;
}

export interface StateFreightReference {
  uf: BrazilUfCode;
  stateName: string;
  macroRegion: MacroRegion;
  relativeFreightMultiplier: number;
  typicalTransitDaysMin: number;
  typicalTransitDaysMax: number;
  baseInternalIcmsPct: number;
  fecpPct: number;
  internalIcmsPct: number;
  remessaConformeIcmsPct: number;
  interstateIcmsFromSpPct: 7 | 12 | null;
}

export interface RemessaConformeResult {
  regime: 'remessa_conforme';
  eligible: boolean;
  reason?: string;
  recommendedRegime: 'remessa_conforme' | 'formal_import';
  customsValueUsd: number;
  tier: 'up_to_50_usd' | 'above_50_up_to_3000_usd' | 'exceeds_3000_usd';
  destinationUf: BrazilUfCode;
  iiRatePct: number;
  iiDeductionUsd: number;
  iiUsd: number;
  icmsRatePct: number;
  icmsBaseUsd: number;
  icmsUsd: number;
  totalTaxesUsd: number;
  landedCostUsd: number;
  landedCostBrl: number;
  effectiveTaxRatePct: number;
}

export interface FormalImportResult {
  regime: 'formal_import';
  customsValueUsd: number;
  destinationUf: BrazilUfCode;
  originUf?: BrazilUfCode;
  goodsOrigin: GoodsOrigin;
  iiRatePct: number;
  iiUsd: number;
  ipiRatePct: number;
  ipiBaseUsd: number;
  ipiUsd: number;
  pisRatePct: number;
  pisUsd: number;
  cofinsRatePct: number;
  cofinsUsd: number;
  siscomexFeePerShipmentUsd: number;
  siscomexFeePerShipmentBrl: number;
  unitsPerShipment: number;
  siscomexFeeAllocatedUsd: number;
  icmsRatePct: number;
  fecpPct: number;
  icmsBaseUsd: number;
  icmsUsd: number;
  interstateIcmsPct: 4 | 7 | 12 | null;
  difalPct: number;
  totalTaxesUsd: number;
  landedCostUsd: number;
  landedCostBrl: number;
  effectiveTaxRatePct: number;
}

export interface PriceCliffWarning {
  cliffKey: string;
  thresholdBrl: number;
  kind: 'free_shipping_mandatory' | 'fee_tier_jump' | 'fee_tier_change';
  status: 'approaching' | 'crossed';
  severity: 'info' | 'warning';
  message: string;
  recommendedBelowBrl: number;
}

export interface DomesticBrlResult {
  unitCostBrl: number;
  localFreightBrl: number;
  totalCostBrl: number;
  totalCostUsd: number;
  domesticTaxPct: number;
  difalFromOriginPct: number | null;
}

export interface MarketplaceMarginResult {
  channel: MarketplaceChannel;
  label: string;
  tierKey: string;
  retailPriceBrl: number | null;
  retailPriceSource: 'input' | 'target_margin' | 'break_even_only';
  targetMarginPct: number | null;
  landedCostBrl: number;
  commissionPct: number;
  commissionBrl: number | null;
  fixedFeeBrl: number;
  shippingProgramFeeBrl: number | null;
  domesticTaxPct?: number;
  domesticTaxBrl?: number | null;
  totalMarketplaceFeesBrl: number | null;
  netProfitBrl: number | null;
  netProfitUsd: number | null;
  netMarginPct: number | null;
  breakEvenRetailPriceBrl: number | null;
  cliffWarnings: PriceCliffWarning[];
  requiresLocalCnpj: boolean;
  notes: string[];
}

export interface LandedCostEvaluation {
  customsValueUsd: number;
  usdBrlRate: number;
  destinationUf: BrazilUfCode;
  stateReference: StateFreightReference;
  requestedRegime: TaxRegime;
  recommendedRegime: 'remessa_conforme' | 'formal_import' | 'domestic_brl';
  savingsUsd: number | null;
  remessaConforme: RemessaConformeResult | null;
  formalImport: FormalImportResult | null;
  domesticBrl?: DomesticBrlResult | null;
  activeLandedCostUsd: number;
  activeLandedCostBrl: number;
  marketplaces: MarketplaceMarginResult[];
}

export type UpstreamStatus = 'ok' | 'degraded' | 'fallback' | 'error' | 'skipped';

export interface MacroPoint {
  seriesKey: string;
  period: string;
  value: number;
  unit: string;
}

export interface FxSnapshot {
  status: 'ok' | 'degraded' | 'fallback';
  usdBrlRate: number;
  usdBrlDate: string;
  usdBrlSource: string;
  usdCnyRate: number | null;
  cnyBrlRate: number | null;
  cnyBrlDate: string | null;
  cnyBrlSource: string | null;
  cnyBrlStatus: 'ok' | 'degraded' | 'invalid';
  impliedUsdCny: number | null;
  fxDateGapDays: number | null;
  metaSelicPct: number | null;
  ipcaMonthlyPct: number | null;
  series: MacroPoint[];
  warnings: string[];
  fromCache: boolean;
}

export interface CepRoutingResult {
  cep: string;
  uf: BrazilUfCode;
  municipality: string;
  ibgeCode: string | null;
  lat: number | null;
  lng: number | null;
  provider: 'brasilapi' | 'viacep';
  fromCache: boolean;
}

export interface ComexMonthlyPoint {
  period: string;
  fobUsd: number;
  momPct: number | null;
  yoyPct: number | null;
}

export interface ComexTrendResult {
  status: 'ok' | 'partial' | 'blocked' | 'error';
  ncmChapter: string;
  ncmLabel: string | null;
  originCountry: 'China';
  originCountryCode: 160;
  latestPeriod: string | null;
  latestFobUsd: number | null;
  momPct: number | null;
  yoyPct: number | null;
  chinaTotalLatestFobUsd: number | null;
  chinaTotalMomPct: number | null;
  chinaTotalYoyPct: number | null;
  series: ComexMonthlyPoint[];
  monthsRequested: string[];
  failedMonths: string[];
  fromCache: boolean;
  warnings: string[];
}

export interface AnvisaProductSample {
  productName: string;
  barrier: 'grau_1_notify' | 'grau_2_register';
  registered: boolean;
  isExpired: boolean;
  petitionType: string | null;
  expiresAt: string | null;
  updatedAt: string | null;
}

export interface AnvisaBarrierResult {
  status: 'ok' | 'partial' | 'blocked' | 'error';
  keyword: string;
  dominantBarrier: 'grau_1_notify' | 'grau_2_register' | 'unknown';
  source?: 'anvisa_csv' | 'rdc_907_2024_rule_fallback';
  grau1Count: number;
  grau2Count: number;
  matchedCount: number;
  rowsScanned: number;
  truncated: boolean;
  rangeBytes: number;
  sampleProducts: AnvisaProductSample[];
  datasetUrl: string;
  fromCache: boolean;
  warnings: string[];
}

export interface SourceAttribution {
  source: string;
  status: UpstreamStatus;
  url: string;
  fromCache: boolean;
  note?: string;
}

export interface BrazilTradeEvaluation {
  request: {
    fobUsd: number;
    freightUsd: number;
    insuranceUsd: number;
    destinationUf: BrazilUfCode;
    originUf: BrazilUfCode | null;
    cep: string | null;
    regime: TaxRegime;
    ncmChapter: string | null;
    productKeyword: string | null;
  };
  fx: FxSnapshot;
  routing: CepRoutingResult | null;
  landedCost: LandedCostEvaluation;
  comexTrend: ComexTrendResult | null;
  anvisaBarrier: AnvisaBarrierResult | null;
  sources: SourceAttribution[];
  warnings: string[];
  computedAt: string;
  billableEvents: number;
}
