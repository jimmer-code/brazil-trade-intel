import {
  BRAZIL_UF_CODES,
  ValidationError,
  type AmazonPlan,
  type BrazilUfCode,
  type DomesticBrlResult,
  type FormalImportOptions,
  type FormalImportResult,
  type GoodsOrigin,
  type LandedCostEvaluation,
  type LandedCostRequest,
  type MacroRegion,
  type MarketplaceChannel,
  type MarketplaceMarginResult,
  type MarketplaceOptions,
  type MercadoLivreFulfillment,
  type MercadoLivrePlan,
  type ParseResult,
  type PriceCliffWarning,
  type RemessaConformeResult,
  type StateFreightReference,
  type TaxRegime,
  type ValidationIssue,
} from './types.ts';

export const DEFAULT_USD_BRL_FALLBACK = 5.68;
export const DEFAULT_SISCOMEX_FEE_BRL = 154.23;
export const REMESSA_CONFORME_MAX_CUSTOMS_USD = 3000;
export const REMESSA_CONFORME_LOW_VALUE_THRESHOLD_USD = 50;

export const DEFAULT_FORMAL_IMPORT_OPTIONS: Readonly<FormalImportOptions> = {
  iiRatePct: 18,
  ipiRatePct: 0,
  pisRatePct: 2.1,
  cofinsRatePct: 9.65,
  unitsPerShipment: 1,
  goodsOrigin: 'imported',
};

const VALID_UFS: ReadonlySet<string> = new Set(BRAZIL_UF_CODES);
const VALID_REGIMES: ReadonlySet<string> = new Set(['remessa_conforme', 'formal_import', 'compare', 'domestic_brl']);
const VALID_CHANNELS: ReadonlySet<string> = new Set([
  'tiktok_shop_br',
  'mercadolivre',
  'shopee_br',
  'amazon_br',
]);
const VALID_GOODS_ORIGIN: ReadonlySet<string> = new Set(['domestic', 'imported']);
const VALID_ML_PLANS: ReadonlySet<string> = new Set(['classico', 'premium']);
const VALID_ML_FULFILLMENT: ReadonlySet<string> = new Set(['full', 'coleta', 'agencia', 'flex', 'self']);
const VALID_AMAZON_PLANS: ReadonlySet<string> = new Set(['professional', 'individual']);

/** Sul/Sudeste states using the 12% interstate ICMS rule; ES follows the 7% rule. */
const SOUTH_SOUTHEAST_EXCLUDING_ES: ReadonlySet<BrazilUfCode> = new Set([
  'SP', 'RJ', 'MG', 'PR', 'SC', 'RS',
]);

interface StateBaseRow {
  uf: BrazilUfCode;
  stateName: string;
  macroRegion: MacroRegion;
  relativeFreightMultiplier: number;
  typicalTransitDaysMin: number;
  typicalTransitDaysMax: number;
  baseInternalIcmsPct: number;
  fecpPct: number;
  internalIcmsPct: number;
}

const STATE_BASE_ROWS: readonly StateBaseRow[] = [
  { uf: 'AC', stateName: 'Acre', macroRegion: 'Norte', relativeFreightMultiplier: 2.5, typicalTransitDaysMin: 8, typicalTransitDaysMax: 15, baseInternalIcmsPct: 19, fecpPct: 0, internalIcmsPct: 19 },
  { uf: 'AL', stateName: 'Alagoas', macroRegion: 'Nordeste', relativeFreightMultiplier: 1.85, typicalTransitDaysMin: 5, typicalTransitDaysMax: 9, baseInternalIcmsPct: 20.5, fecpPct: 0, internalIcmsPct: 20.5 },
  { uf: 'AP', stateName: 'Amapa', macroRegion: 'Norte', relativeFreightMultiplier: 2.35, typicalTransitDaysMin: 8, typicalTransitDaysMax: 14, baseInternalIcmsPct: 18, fecpPct: 0, internalIcmsPct: 18 },
  { uf: 'AM', stateName: 'Amazonas', macroRegion: 'Norte', relativeFreightMultiplier: 2.45, typicalTransitDaysMin: 8, typicalTransitDaysMax: 15, baseInternalIcmsPct: 20, fecpPct: 0, internalIcmsPct: 20 },
  { uf: 'BA', stateName: 'Bahia', macroRegion: 'Nordeste', relativeFreightMultiplier: 1.55, typicalTransitDaysMin: 4, typicalTransitDaysMax: 7, baseInternalIcmsPct: 20.5, fecpPct: 0, internalIcmsPct: 20.5 },
  { uf: 'CE', stateName: 'Ceara', macroRegion: 'Nordeste', relativeFreightMultiplier: 1.8, typicalTransitDaysMin: 5, typicalTransitDaysMax: 9, baseInternalIcmsPct: 20, fecpPct: 0, internalIcmsPct: 20 },
  { uf: 'DF', stateName: 'Distrito Federal', macroRegion: 'Centro-Oeste', relativeFreightMultiplier: 1.4, typicalTransitDaysMin: 3, typicalTransitDaysMax: 6, baseInternalIcmsPct: 20, fecpPct: 0, internalIcmsPct: 20 },
  { uf: 'ES', stateName: 'Espirito Santo', macroRegion: 'Sudeste', relativeFreightMultiplier: 1.25, typicalTransitDaysMin: 2, typicalTransitDaysMax: 4, baseInternalIcmsPct: 17, fecpPct: 0, internalIcmsPct: 17 },
  { uf: 'GO', stateName: 'Goias', macroRegion: 'Centro-Oeste', relativeFreightMultiplier: 1.35, typicalTransitDaysMin: 3, typicalTransitDaysMax: 6, baseInternalIcmsPct: 19, fecpPct: 0, internalIcmsPct: 19 },
  { uf: 'MA', stateName: 'Maranhao', macroRegion: 'Nordeste', relativeFreightMultiplier: 1.75, typicalTransitDaysMin: 5, typicalTransitDaysMax: 9, baseInternalIcmsPct: 23, fecpPct: 0, internalIcmsPct: 23 },
  { uf: 'MT', stateName: 'Mato Grosso', macroRegion: 'Centro-Oeste', relativeFreightMultiplier: 1.45, typicalTransitDaysMin: 3, typicalTransitDaysMax: 6, baseInternalIcmsPct: 17, fecpPct: 0, internalIcmsPct: 17 },
  { uf: 'MS', stateName: 'Mato Grosso do Sul', macroRegion: 'Centro-Oeste', relativeFreightMultiplier: 1.55, typicalTransitDaysMin: 4, typicalTransitDaysMax: 7, baseInternalIcmsPct: 17, fecpPct: 0, internalIcmsPct: 17 },
  { uf: 'MG', stateName: 'Minas Gerais', macroRegion: 'Sudeste', relativeFreightMultiplier: 1.2, typicalTransitDaysMin: 2, typicalTransitDaysMax: 4, baseInternalIcmsPct: 18, fecpPct: 0, internalIcmsPct: 18 },
  { uf: 'PA', stateName: 'Para', macroRegion: 'Norte', relativeFreightMultiplier: 2.1, typicalTransitDaysMin: 7, typicalTransitDaysMax: 12, baseInternalIcmsPct: 19, fecpPct: 0, internalIcmsPct: 19 },
  { uf: 'PB', stateName: 'Paraiba', macroRegion: 'Nordeste', relativeFreightMultiplier: 1.9, typicalTransitDaysMin: 5, typicalTransitDaysMax: 10, baseInternalIcmsPct: 20, fecpPct: 0, internalIcmsPct: 20 },
  { uf: 'PR', stateName: 'Parana', macroRegion: 'Sul', relativeFreightMultiplier: 1.2, typicalTransitDaysMin: 2, typicalTransitDaysMax: 4, baseInternalIcmsPct: 19.5, fecpPct: 0, internalIcmsPct: 19.5 },
  { uf: 'PE', stateName: 'Pernambuco', macroRegion: 'Nordeste', relativeFreightMultiplier: 1.8, typicalTransitDaysMin: 5, typicalTransitDaysMax: 9, baseInternalIcmsPct: 20.5, fecpPct: 0, internalIcmsPct: 20.5 },
  { uf: 'PI', stateName: 'Piaui', macroRegion: 'Nordeste', relativeFreightMultiplier: 1.75, typicalTransitDaysMin: 5, typicalTransitDaysMax: 9, baseInternalIcmsPct: 22.5, fecpPct: 0, internalIcmsPct: 22.5 },
  { uf: 'RJ', stateName: 'Rio de Janeiro', macroRegion: 'Sudeste', relativeFreightMultiplier: 1.15, typicalTransitDaysMin: 2, typicalTransitDaysMax: 3, baseInternalIcmsPct: 20, fecpPct: 2, internalIcmsPct: 22 },
  { uf: 'RN', stateName: 'Rio Grande do Norte', macroRegion: 'Nordeste', relativeFreightMultiplier: 1.9, typicalTransitDaysMin: 5, typicalTransitDaysMax: 10, baseInternalIcmsPct: 20, fecpPct: 0, internalIcmsPct: 20 },
  { uf: 'RS', stateName: 'Rio Grande do Sul', macroRegion: 'Sul', relativeFreightMultiplier: 1.35, typicalTransitDaysMin: 3, typicalTransitDaysMax: 5, baseInternalIcmsPct: 17, fecpPct: 0, internalIcmsPct: 17 },
  { uf: 'RO', stateName: 'Rondonia', macroRegion: 'Norte', relativeFreightMultiplier: 2.2, typicalTransitDaysMin: 6, typicalTransitDaysMax: 11, baseInternalIcmsPct: 19.5, fecpPct: 0, internalIcmsPct: 19.5 },
  { uf: 'RR', stateName: 'Roraima', macroRegion: 'Norte', relativeFreightMultiplier: 2.6, typicalTransitDaysMin: 8, typicalTransitDaysMax: 16, baseInternalIcmsPct: 20, fecpPct: 0, internalIcmsPct: 20 },
  { uf: 'SC', stateName: 'Santa Catarina', macroRegion: 'Sul', relativeFreightMultiplier: 1.3, typicalTransitDaysMin: 2, typicalTransitDaysMax: 5, baseInternalIcmsPct: 17, fecpPct: 0, internalIcmsPct: 17 },
  { uf: 'SP', stateName: 'Sao Paulo', macroRegion: 'Sudeste', relativeFreightMultiplier: 1.0, typicalTransitDaysMin: 1, typicalTransitDaysMax: 2, baseInternalIcmsPct: 18, fecpPct: 0, internalIcmsPct: 18 },
  { uf: 'SE', stateName: 'Sergipe', macroRegion: 'Nordeste', relativeFreightMultiplier: 1.75, typicalTransitDaysMin: 4, typicalTransitDaysMax: 8, baseInternalIcmsPct: 19, fecpPct: 1, internalIcmsPct: 20 },
  { uf: 'TO', stateName: 'Tocantins', macroRegion: 'Norte', relativeFreightMultiplier: 1.95, typicalTransitDaysMin: 5, typicalTransitDaysMax: 10, baseInternalIcmsPct: 20, fecpPct: 0, internalIcmsPct: 20 },
];

/** 2026 destination-state effective internal ICMS rates (including mandatory FECP/FECOEP for RJ +2% and SE +1%). */
export const STATE_INTERNAL_ICMS_PCT: Record<BrazilUfCode, number> = Object.fromEntries(
  STATE_BASE_ROWS.map(row => [row.uf, row.internalIcmsPct]),
) as Record<BrazilUfCode, number>;

/** Mandatory state poverty-fund surcharges (FECP/FECOEP) included in effective internal ICMS. */
export const STATE_FECP_PCT: Record<BrazilUfCode, number> = Object.fromEntries(
  STATE_BASE_ROWS.map(row => [row.uf, row.fecpPct]),
) as Record<BrazilUfCode, number>;

/**
 * 2026 Remessa Conforme (RTS / Convenio ICMS 81/2023) import ICMS rate by destination UF.
 * Includes PA 19% effective 2026-01-01 (Decreto 4.829/2025) and AP at 17%.
 */
export const REMESSA_CONFORME_ICMS_PCT: Record<BrazilUfCode, number> = {
  AC: 20,
  AL: 20,
  AP: 17,
  AM: 17,
  BA: 20,
  CE: 20,
  DF: 17,
  ES: 17,
  GO: 17,
  MA: 17,
  MT: 17,
  MS: 17,
  MG: 17,
  PA: 19,
  PB: 20,
  PR: 17,
  PE: 17,
  PI: 20,
  RJ: 17,
  RN: 20,
  RS: 17,
  RO: 17,
  RR: 20,
  SC: 17,
  SP: 17,
  SE: 20,
  TO: 17,
};

export function getInternalIcmsPct(uf: BrazilUfCode): number {
  return STATE_INTERNAL_ICMS_PCT[uf];
}

export function getStateFecpPct(uf: BrazilUfCode): number {
  return STATE_FECP_PCT[uf];
}

export function getRemessaIcmsPct(uf: BrazilUfCode): number {
  return REMESSA_CONFORME_ICMS_PCT[uf];
}

/**
 * Interstate ICMS rate per Resolucao do Senado 22/1989 and 13/2012.
 * Returns null for intra-state operations (originUf === destUf).
 */
export function getInterstateIcmsPct(
  originUf: BrazilUfCode,
  destUf: BrazilUfCode,
  goodsOrigin: GoodsOrigin = 'domestic',
): 4 | 7 | 12 | null {
  if (originUf === destUf) return null;
  if (goodsOrigin === 'imported') return 4;
  if (!SOUTH_SOUTHEAST_EXCLUDING_ES.has(originUf)) return 12;
  return SOUTH_SOUTHEAST_EXCLUDING_ES.has(destUf) ? 12 : 7;
}

/** DIFAL is the positive spread between destination internal ICMS and interstate ICMS. */
export function computeDifalPct(
  originUf: BrazilUfCode,
  destUf: BrazilUfCode,
  goodsOrigin: GoodsOrigin = 'domestic',
): number {
  if (originUf === destUf) return 0;
  const interstate = getInterstateIcmsPct(originUf, destUf, goodsOrigin);
  if (interstate === null) return 0;
  return Math.max(0, round2(getInternalIcmsPct(destUf) - interstate));
}

export const STATE_FREIGHT_TABLE: Record<BrazilUfCode, StateFreightReference> = Object.fromEntries(
  STATE_BASE_ROWS.map(row => [
    row.uf,
    {
      ...row,
      remessaConformeIcmsPct: REMESSA_CONFORME_ICMS_PCT[row.uf],
      interstateIcmsFromSpPct: getInterstateIcmsPct('SP', row.uf, 'domestic') as 7 | 12 | null,
    },
  ]),
) as Record<BrazilUfCode, StateFreightReference>;

export function getStateFreightReference(uf: BrazilUfCode): StateFreightReference {
  return STATE_FREIGHT_TABLE[uf];
}

export function isBrazilUfCode(value: string): value is BrazilUfCode {
  return VALID_UFS.has(value);
}

export function normalizeCep(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  return /^\d{8}$/.test(digits) ? digits : null;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function ceil2(value: number): number {
  return Math.ceil((value - 1e-9) * 100) / 100;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readNumberField(
  obj: Record<string, unknown>,
  field: string,
  issues: ValidationIssue[],
  opts: { required?: boolean; defaultValue?: number; min?: number; max?: number; exclusiveMax?: number; integer?: boolean } = {},
): number | undefined {
  const raw = obj[field];
  if (raw === undefined || raw === null) {
    if (opts.required) {
      issues.push({ field, code: 'required', message: `${field} is required` });
      return undefined;
    }
    return opts.defaultValue;
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    issues.push({ field, code: 'invalid_number', message: `${field} must be a finite number` });
    return undefined;
  }
  if (opts.integer && !Number.isInteger(raw)) {
    issues.push({ field, code: 'invalid_integer', message: `${field} must be an integer` });
    return undefined;
  }
  if (opts.min !== undefined && raw < opts.min) {
    issues.push({ field, code: 'out_of_range', message: `${field} must be >= ${opts.min}` });
    return undefined;
  }
  if (opts.max !== undefined && raw > opts.max) {
    issues.push({ field, code: 'out_of_range', message: `${field} must be <= ${opts.max}` });
    return undefined;
  }
  if (opts.exclusiveMax !== undefined && raw >= opts.exclusiveMax) {
    issues.push({ field, code: 'out_of_range', message: `${field} must be < ${opts.exclusiveMax}` });
    return undefined;
  }
  return raw;
}

function readEnumField<T extends string>(
  obj: Record<string, unknown>,
  field: string,
  allowed: ReadonlySet<string>,
  issues: ValidationIssue[],
  defaultValue?: T,
): T | undefined {
  const raw = obj[field];
  if (raw === undefined || raw === null) return defaultValue;
  if (typeof raw !== 'string' || !allowed.has(raw)) {
    issues.push({
      field,
      code: 'invalid_enum',
      message: `${field} must be one of: ${[...allowed].join(', ')}`,
    });
    return undefined;
  }
  return raw as T;
}

/**
 * Strictly validate an external landed-cost request at the module boundary.
 */
export function parseLandedCostRequest(raw: unknown): ParseResult<LandedCostRequest> {
  const obj = asObject(raw);
  if (!obj) {
    return {
      ok: false,
      error: new ValidationError('Request body must be a JSON object', [
        { field: 'root', code: 'invalid_type', message: 'Expected a plain object' },
      ]),
    };
  }

  const issues: ValidationIssue[] = [];

  const regime = readEnumField<TaxRegime>(obj, 'regime', VALID_REGIMES, issues, 'compare') ?? 'compare';
  const isDomestic = regime === 'domestic_brl';

  const fobUsd = isDomestic
    ? (readNumberField(obj, 'fobUsd', issues, { defaultValue: 0, min: 0, max: 1_000_000 }) ?? 0)
    : readNumberField(obj, 'fobUsd', issues, { required: true, min: 0.01, max: 1_000_000 });
  const freightUsd = readNumberField(obj, 'freightUsd', issues, { defaultValue: 0, min: 0, max: 500_000 });
  const insuranceUsd = readNumberField(obj, 'insuranceUsd', issues, { defaultValue: 0, min: 0, max: 100_000 });
  const unitCostBrl = isDomestic
    ? readNumberField(obj, 'unitCostBrl', issues, { required: true, min: 0.01, max: 5_000_000 })
    : readNumberField(obj, 'unitCostBrl', issues, { min: 0.01, max: 5_000_000 });
  const localFreightBrl = readNumberField(obj, 'localFreightBrl', issues, { defaultValue: 0, min: 0, max: 500_000 });
  const domesticTaxPct = readNumberField(obj, 'domesticTaxPct', issues, {
    defaultValue: isDomestic ? 6 : 0,
    min: 0,
    max: 45,
  });

  let cep: string | undefined;
  if (obj['cep'] !== undefined && obj['cep'] !== null) {
    const normalized = normalizeCep(obj['cep']);
    if (!normalized) {
      issues.push({ field: 'cep', code: 'invalid_cep', message: 'cep must contain exactly 8 digits' });
    } else {
      cep = normalized;
    }
  }

  let destinationUf: BrazilUfCode = 'SP';
  let destinationUfExplicit = false;
  if (obj['destinationUf'] !== undefined && obj['destinationUf'] !== null) {
    const ufRaw = typeof obj['destinationUf'] === 'string' ? obj['destinationUf'].trim().toUpperCase() : '';
    if (!isBrazilUfCode(ufRaw)) {
      issues.push({
        field: 'destinationUf',
        code: 'invalid_uf',
        message: 'destinationUf must be a valid 2-letter Brazilian UF code',
      });
    } else {
      destinationUf = ufRaw;
      destinationUfExplicit = true;
    }
  }

  let originUf: BrazilUfCode | undefined;
  if (obj['originUf'] !== undefined && obj['originUf'] !== null) {
    const ufRaw = typeof obj['originUf'] === 'string' ? obj['originUf'].trim().toUpperCase() : '';
    if (!isBrazilUfCode(ufRaw)) {
      issues.push({
        field: 'originUf',
        code: 'invalid_uf',
        message: 'originUf must be a valid 2-letter Brazilian UF code',
      });
    } else {
      originUf = ufRaw;
    }
  }

  let usdBrlRate: number | undefined;
  if (obj['usdBrlRate'] !== undefined && obj['usdBrlRate'] !== null) {
    usdBrlRate = readNumberField(obj, 'usdBrlRate', issues, { min: 1.0, max: 20.0 });
  }

  let ncmChapter: string | undefined;
  if (obj['ncmChapter'] !== undefined && obj['ncmChapter'] !== null) {
    const rawNcm = typeof obj['ncmChapter'] === 'string' ? obj['ncmChapter'].replace(/\D/g, '') : '';
    if (!/^\d{4}$/.test(rawNcm)) {
      issues.push({ field: 'ncmChapter', code: 'invalid_ncm', message: 'ncmChapter must be a 4-digit NCM heading' });
    } else {
      ncmChapter = rawNcm;
    }
  }

  let productKeyword: string | undefined;
  if (obj['productKeyword'] !== undefined && obj['productKeyword'] !== null) {
    if (typeof obj['productKeyword'] !== 'string' || obj['productKeyword'].trim().length < 2) {
      issues.push({
        field: 'productKeyword',
        code: 'invalid_keyword',
        message: 'productKeyword must be a string with at least 2 characters',
      });
    } else if (obj['productKeyword'].trim().length > 80) {
      issues.push({
        field: 'productKeyword',
        code: 'invalid_keyword',
        message: 'productKeyword must be at most 80 characters',
      });
    } else {
      productKeyword = obj['productKeyword'].trim();
    }
  }

  const formalRaw = obj['formalImport'] === undefined || obj['formalImport'] === null
    ? {}
    : asObject(obj['formalImport']);
  if (!formalRaw) {
    issues.push({ field: 'formalImport', code: 'invalid_type', message: 'formalImport must be an object' });
  }
  const fObj = formalRaw ?? {};
  const formalImport: FormalImportOptions = {
    iiRatePct: readNumberField(fObj, 'iiRatePct', issues, { defaultValue: DEFAULT_FORMAL_IMPORT_OPTIONS.iiRatePct, min: 0, max: 100 }) ?? 18,
    ipiRatePct: readNumberField(fObj, 'ipiRatePct', issues, { defaultValue: DEFAULT_FORMAL_IMPORT_OPTIONS.ipiRatePct, min: 0, max: 100 }) ?? 0,
    pisRatePct: readNumberField(fObj, 'pisRatePct', issues, { defaultValue: DEFAULT_FORMAL_IMPORT_OPTIONS.pisRatePct, min: 0, max: 100 }) ?? 2.1,
    cofinsRatePct: readNumberField(fObj, 'cofinsRatePct', issues, { defaultValue: DEFAULT_FORMAL_IMPORT_OPTIONS.cofinsRatePct, min: 0, max: 100 }) ?? 9.65,
    siscomexFeeUsd: fObj['siscomexFeeUsd'] !== undefined && fObj['siscomexFeeUsd'] !== null
      ? readNumberField(fObj, 'siscomexFeeUsd', issues, { min: 0, max: 10_000 })
      : undefined,
    unitsPerShipment: readNumberField(fObj, 'unitsPerShipment', issues, { defaultValue: 1, min: 1, max: 1_000_000, integer: true }) ?? 1,
    icmsRatePct: fObj['icmsRatePct'] !== undefined && fObj['icmsRatePct'] !== null
      ? readNumberField(fObj, 'icmsRatePct', issues, { min: 0, exclusiveMax: 100 })
      : undefined,
    goodsOrigin: readEnumField<GoodsOrigin>(fObj, 'goodsOrigin', VALID_GOODS_ORIGIN, issues, 'imported') ?? 'imported',
  };

  // Support both flat convenience fields (channel, retailPriceBrl, targetMarginPct, shippingCostBrl) and nested marketplace object.
  const marketRaw = obj['marketplace'] === undefined || obj['marketplace'] === null
    ? {}
    : asObject(obj['marketplace']);
  if (!marketRaw) {
    issues.push({ field: 'marketplace', code: 'invalid_type', message: 'marketplace must be an object' });
  }
  const mObj = marketRaw ?? {};
  const mergedMarket: Record<string, unknown> = {
    channel: mObj['channel'] ?? obj['channel'],
    retailPriceBrl: mObj['retailPriceBrl'] ?? obj['retailPriceBrl'],
    targetMarginPct: mObj['targetMarginPct'] ?? obj['targetMarginPct'],
    shippingCostBrl: mObj['shippingCostBrl'] ?? obj['shippingCostBrl'],
    tiktokShippingProgram: mObj['tiktokShippingProgram'],
    mercadoLivrePlan: mObj['mercadoLivrePlan'],
    mercadoLivreFulfillment: mObj['mercadoLivreFulfillment'],
    amazonPlan: mObj['amazonPlan'],
  };

  const channel = readEnumField<MarketplaceChannel>(mergedMarket, 'channel', VALID_CHANNELS, issues);
  const retailPriceBrl = readNumberField(mergedMarket, 'retailPriceBrl', issues, { min: 0.01, max: 1_000_000 });
  const targetMarginPct = readNumberField(mergedMarket, 'targetMarginPct', issues, { min: 0, exclusiveMax: 95 });
  const shippingCostBrl = readNumberField(mergedMarket, 'shippingCostBrl', issues, { min: 0, max: 100_000 });

  let tiktokShippingProgram = true;
  if (mergedMarket['tiktokShippingProgram'] !== undefined && mergedMarket['tiktokShippingProgram'] !== null) {
    if (typeof mergedMarket['tiktokShippingProgram'] !== 'boolean') {
      issues.push({
        field: 'marketplace.tiktokShippingProgram',
        code: 'invalid_boolean',
        message: 'tiktokShippingProgram must be a boolean',
      });
    } else {
      tiktokShippingProgram = mergedMarket['tiktokShippingProgram'];
    }
  }

  const marketplace: MarketplaceOptions = {
    channel,
    retailPriceBrl,
    targetMarginPct,
    shippingCostBrl,
    tiktokShippingProgram,
    mercadoLivrePlan: readEnumField<MercadoLivrePlan>(mergedMarket, 'mercadoLivrePlan', VALID_ML_PLANS, issues, 'classico') ?? 'classico',
    mercadoLivreFulfillment: readEnumField<MercadoLivreFulfillment>(
      mergedMarket,
      'mercadoLivreFulfillment',
      VALID_ML_FULFILLMENT,
      issues,
      'full',
    ) ?? 'full',
    amazonPlan: readEnumField<AmazonPlan>(mergedMarket, 'amazonPlan', VALID_AMAZON_PLANS, issues, 'professional') ?? 'professional',
  };

  if (issues.length > 0 || fobUsd === undefined || freightUsd === undefined || insuranceUsd === undefined) {
    return {
      ok: false,
      error: new ValidationError(`Invalid landed-cost request (${issues.length} issue${issues.length === 1 ? '' : 's'})`, issues),
    };
  }

  return {
    ok: true,
    value: {
      fobUsd,
      freightUsd,
      insuranceUsd,
      unitCostBrl,
      localFreightBrl,
      domesticTaxPct,
      destinationUf,
      destinationUfExplicit,
      originUf,
      cep,
      regime,
      usdBrlRate,
      ncmChapter,
      productKeyword,
      formalImport,
      marketplace,
    },
  };
}

/**
 * Remessa Conforme (RTS) calculation up to USD 3,000 customs value (Lei 15.502/2026, eff. 2026-05-12).
 * - <= USD 50: II = 0% of customs value
 * - > USD 50 and <= USD 3,000: II = max(0, 60% * customs value - USD 30)
 * - ICMS "por dentro": base = (customsValue + II) / (1 - icmsRate), icms = base * icmsRate
 * - > USD 3,000: ineligible, recommends formal_import
 */
export function calculateRemessaConforme(params: {
  customsValueUsd: number;
  destinationUf: BrazilUfCode;
  usdBrlRate: number;
}): RemessaConformeResult {
  const { customsValueUsd, destinationUf, usdBrlRate } = params;
  const icmsRatePct = getRemessaIcmsPct(destinationUf);
  const icmsRate = icmsRatePct / 100;

  if (customsValueUsd > REMESSA_CONFORME_MAX_CUSTOMS_USD) {
    return {
      regime: 'remessa_conforme',
      eligible: false,
      reason: `Customs value USD ${round2(customsValueUsd)} exceeds the Remessa Conforme (RTS) cap of USD ${REMESSA_CONFORME_MAX_CUSTOMS_USD}. Use formal_import.`,
      recommendedRegime: 'formal_import',
      customsValueUsd: round2(customsValueUsd),
      tier: 'exceeds_3000_usd',
      destinationUf,
      iiRatePct: 0,
      iiDeductionUsd: 0,
      iiUsd: 0,
      icmsRatePct,
      icmsBaseUsd: 0,
      icmsUsd: 0,
      totalTaxesUsd: 0,
      landedCostUsd: 0,
      landedCostBrl: 0,
      effectiveTaxRatePct: 0,
    };
  }

  const isLowValue = customsValueUsd <= REMESSA_CONFORME_LOW_VALUE_THRESHOLD_USD;
  const iiRatePct = isLowValue ? 0 : 60;
  const iiDeductionUsd = isLowValue ? 0 : 30;
  const iiUsd = isLowValue
    ? 0
    : Math.max(0, customsValueUsd * 0.6 - 30);

  const icmsBaseUsd = (customsValueUsd + iiUsd) / (1 - icmsRate);
  const icmsUsd = icmsBaseUsd * icmsRate;
  const totalTaxesUsd = iiUsd + icmsUsd;
  const landedCostUsd = customsValueUsd + totalTaxesUsd;

  return {
    regime: 'remessa_conforme',
    eligible: true,
    recommendedRegime: 'remessa_conforme',
    customsValueUsd: round2(customsValueUsd),
    tier: isLowValue ? 'up_to_50_usd' : 'above_50_up_to_3000_usd',
    destinationUf,
    iiRatePct,
    iiDeductionUsd,
    iiUsd: round2(iiUsd),
    icmsRatePct,
    icmsBaseUsd: round2(icmsBaseUsd),
    icmsUsd: round2(icmsUsd),
    totalTaxesUsd: round2(totalTaxesUsd),
    landedCostUsd: round2(landedCostUsd),
    landedCostBrl: round2(landedCostUsd * usdBrlRate),
    effectiveTaxRatePct: round2((totalTaxesUsd / customsValueUsd) * 100),
  };
}

/**
 * Brazilian Formal Import cascading tax calculation:
 * II on CIF -> IPI on (CIF + II) -> PIS/COFINS on CIF -> Siscomex fee -> ICMS "por dentro".
 */
export function calculateFormalImport(params: {
  customsValueUsd: number;
  destinationUf: BrazilUfCode;
  originUf?: BrazilUfCode;
  usdBrlRate: number;
  options?: Partial<FormalImportOptions>;
}): FormalImportResult {
  const { customsValueUsd, destinationUf, originUf, usdBrlRate } = params;
  const opts: FormalImportOptions = {
    ...DEFAULT_FORMAL_IMPORT_OPTIONS,
    ...params.options,
  };

  const iiUsd = customsValueUsd * (opts.iiRatePct / 100);
  const ipiBaseUsd = customsValueUsd + iiUsd;
  const ipiUsd = ipiBaseUsd * (opts.ipiRatePct / 100);
  const pisUsd = customsValueUsd * (opts.pisRatePct / 100);
  const cofinsUsd = customsValueUsd * (opts.cofinsRatePct / 100);

  const units = Math.max(1, opts.unitsPerShipment);
  const siscomexFeePerShipmentUsd = opts.siscomexFeeUsd !== undefined
    ? opts.siscomexFeeUsd
    : DEFAULT_SISCOMEX_FEE_BRL / usdBrlRate;
  const siscomexFeePerShipmentBrl = opts.siscomexFeeUsd !== undefined
    ? opts.siscomexFeeUsd * usdBrlRate
    : DEFAULT_SISCOMEX_FEE_BRL;
  const siscomexFeeAllocatedUsd = siscomexFeePerShipmentUsd / units;

  const icmsRatePct = opts.icmsRatePct ?? getInternalIcmsPct(destinationUf);
  const fecpPct = opts.icmsRatePct === undefined ? getStateFecpPct(destinationUf) : 0;
  const icmsRate = icmsRatePct / 100;
  const icmsBaseUsd = (customsValueUsd + iiUsd + ipiUsd + pisUsd + cofinsUsd + siscomexFeeAllocatedUsd) / (1 - icmsRate);
  const icmsUsd = icmsBaseUsd * icmsRate;

  const interstateIcmsPct = originUf
    ? getInterstateIcmsPct(originUf, destinationUf, opts.goodsOrigin)
    : null;
  const difalPct = originUf
    ? computeDifalPct(originUf, destinationUf, opts.goodsOrigin)
    : 0;

  const totalTaxesUsd = iiUsd + ipiUsd + pisUsd + cofinsUsd + icmsUsd;
  const landedCostUsd = customsValueUsd + totalTaxesUsd + siscomexFeeAllocatedUsd;

  return {
    regime: 'formal_import',
    customsValueUsd: round2(customsValueUsd),
    destinationUf,
    originUf,
    goodsOrigin: opts.goodsOrigin,
    iiRatePct: opts.iiRatePct,
    iiUsd: round2(iiUsd),
    ipiRatePct: opts.ipiRatePct,
    ipiBaseUsd: round2(ipiBaseUsd),
    ipiUsd: round2(ipiUsd),
    pisRatePct: opts.pisRatePct,
    pisUsd: round2(pisUsd),
    cofinsRatePct: opts.cofinsRatePct,
    cofinsUsd: round2(cofinsUsd),
    siscomexFeePerShipmentUsd: round2(siscomexFeePerShipmentUsd),
    siscomexFeePerShipmentBrl: round2(siscomexFeePerShipmentBrl),
    unitsPerShipment: units,
    siscomexFeeAllocatedUsd: round2(siscomexFeeAllocatedUsd),
    icmsRatePct,
    fecpPct,
    icmsBaseUsd: round2(icmsBaseUsd),
    icmsUsd: round2(icmsUsd),
    interstateIcmsPct,
    difalPct,
    totalTaxesUsd: round2(totalTaxesUsd),
    landedCostUsd: round2(landedCostUsd),
    landedCostBrl: round2(landedCostUsd * usdBrlRate),
    effectiveTaxRatePct: round2((totalTaxesUsd / customsValueUsd) * 100),
  };
}

interface MarketplaceTierRule {
  tierKey: string;
  minPriceBrl: number;
  maxPriceBrl: number | null;
  commissionPct: number;
  fixedFeeBrl: number;
}

interface CliffDefinition {
  cliffKey: string;
  thresholdBrl: number;
  kind: 'free_shipping_mandatory' | 'fee_tier_jump' | 'fee_tier_change';
  recommendedBelowBrl: number;
  approachingMessage: string;
  crossedMessage: string;
}

const MARKETPLACE_META: Record<
  MarketplaceChannel,
  { label: string; requiresLocalCnpj: boolean; notes: string[]; cliffs: CliffDefinition[] }
> = {
  tiktok_shop_br: {
    label: 'TikTok Shop Brasil',
    requiresLocalCnpj: true,
    cliffs: [
      {
        cliffKey: 'tiktok_tier_transition_50',
        thresholdBrl: 50,
        kind: 'fee_tier_change',
        recommendedBelowBrl: 49.9,
        approachingMessage: 'Approaching TikTok Shop R$50 tier boundary: below R$50 is 10% + R$4.00; R$50+ is 6% + R$6.00.',
        crossedMessage: 'Above TikTok Shop R$50 tier: fee shifts to 6% + R$6.00 (lower total fee than the <R$50 tier starting at R$50.25).',
      },
    ],
    notes: [
      'Shipping Fee Program adds 6% capped at R$50 per item (non-refundable on returns).',
      'Affiliate commissions and ads are excluded from this baseline.',
    ],
  },
  mercadolivre: {
    label: 'Mercado Livre Brasil',
    requiresLocalCnpj: true,
    cliffs: [
      {
        cliffKey: 'ml_free_shipping_79',
        thresholdBrl: 79,
        kind: 'free_shipping_mandatory',
        recommendedBelowBrl: 78.9,
        approachingMessage: 'Approaching Mercado Livre R$79 mandatory free-shipping cliff; consider pricing at or below R$78.90.',
        crossedMessage: 'Crossed Mercado Livre R$79 mandatory Mercado Envios free-shipping cliff; shipping subsidy applies.',
      },
    ],
    notes: [
      'Classico ranges 10%-14% (benchmark 12%); Premium ranges 15%-19% (benchmark 17%).',
      'Full/Coleta/Agencia include 2026 ~300g baseline handling/shipping fee estimate (<R$19 capped at 50% of price, R$19-78.99 R$7.50, >=R$79 mandatory free shipping R$16.00; pass shippingCostBrl to override). Flex/Self <R$79 adds R$6.75 fixed fee.',
    ],
  },
  shopee_br: {
    label: 'Shopee Brasil',
    requiresLocalCnpj: false,
    cliffs: [
      {
        cliffKey: 'shopee_fee_jump_80',
        thresholdBrl: 80,
        kind: 'fee_tier_jump',
        recommendedBelowBrl: 79.9,
        approachingMessage: 'Approaching Shopee R$80 fee cliff: fixed fee jumps from R$4.50 to R$16.00 (commission drops 20% to 14%).',
        crossedMessage: 'Crossed Shopee R$80 fee cliff: fixed fee is R$16.00/item (commission 14%). Verify net gain vs R$79.90.',
      },
      {
        cliffKey: 'shopee_fee_jump_100',
        thresholdBrl: 100,
        kind: 'fee_tier_jump',
        recommendedBelowBrl: 99.9,
        approachingMessage: 'Approaching Shopee R$100 fee cliff: fixed fee jumps from R$16.00 to R$20.00.',
        crossedMessage: 'Crossed Shopee R$100 fee cliff: fixed fee is R$20.00/item (commission 14%). Verify net gain vs R$99.90.',
      },
      {
        cliffKey: 'shopee_fee_jump_200',
        thresholdBrl: 200,
        kind: 'fee_tier_jump',
        recommendedBelowBrl: 199.9,
        approachingMessage: 'Approaching Shopee R$200 fee cliff: fixed fee jumps from R$20.00 to R$26.00.',
        crossedMessage: 'Crossed Shopee R$200 fee cliff: fixed fee is R$26.00/item (commission 14%). Verify net gain vs R$199.90.',
      },
    ],
    notes: [
      '2026 CNPJ/CPF tiers: <R$80 (20% + R$4.50), R$80-99.99 (14% + R$16), R$100-199.99 (14% + R$20), >=R$200 (14% + R$26).',
    ],
  },
  amazon_br: {
    label: 'Amazon Brasil',
    requiresLocalCnpj: true,
    cliffs: [
      {
        cliffKey: 'amazon_fulfillment_cliff_79',
        thresholdBrl: 79,
        kind: 'fee_tier_jump',
        recommendedBelowBrl: 78.9,
        approachingMessage: 'Approaching Amazon BR R$79 FBA/DBA fulfillment cliff; fulfillment fee rises from ~R$5.65-6.05 to ~R$10.05-15.55+.',
        crossedMessage: 'Crossed Amazon BR R$79 FBA/DBA fulfillment cliff; verify weight-based fulfillment cost jump vs R$78.90.',
      },
    ],
    notes: [
      'Category commission is typically 10%-15% (benchmark 14%). Individual plan adds R$2.00/item.',
    ],
  },
};

const TIKTOK_SHIPPING_PROGRAM_RATE = 0.06;
const TIKTOK_SHIPPING_PROGRAM_CAP_BRL = 50;
const ML_FULL_LOW_PRICE_CAP_RATE = 0.5;
const ML_FULL_MID_TIER_SHIPPING_BRL = 7.5;
const ML_FULL_FREE_SHIPPING_BRL = 16;
const ML_FULL_MID_TIER_THRESHOLD_BRL = 19;
const ML_FULL_FREE_SHIPPING_THRESHOLD_BRL = 79;

function isMercadoLivreVariableFulfillment(options: MarketplaceOptions): boolean {
  return options.mercadoLivreFulfillment === 'full'
    || options.mercadoLivreFulfillment === 'coleta'
    || options.mercadoLivreFulfillment === 'agencia';
}

function getChannelTiers(channel: MarketplaceChannel, options: MarketplaceOptions): MarketplaceTierRule[] {
  switch (channel) {
    case 'tiktok_shop_br':
      return [
        { tierKey: 'tiktok_lt_50', minPriceBrl: 0, maxPriceBrl: 50, commissionPct: 10, fixedFeeBrl: 4 },
        { tierKey: 'tiktok_gte_50', minPriceBrl: 50, maxPriceBrl: null, commissionPct: 6, fixedFeeBrl: 6 },
      ];
    case 'shopee_br':
      return [
        { tierKey: 'shopee_lt_80', minPriceBrl: 0, maxPriceBrl: 80, commissionPct: 20, fixedFeeBrl: 4.5 },
        { tierKey: 'shopee_80_to_99_99', minPriceBrl: 80, maxPriceBrl: 100, commissionPct: 14, fixedFeeBrl: 16 },
        { tierKey: 'shopee_100_to_199_99', minPriceBrl: 100, maxPriceBrl: 200, commissionPct: 14, fixedFeeBrl: 20 },
        { tierKey: 'shopee_gte_200', minPriceBrl: 200, maxPriceBrl: null, commissionPct: 14, fixedFeeBrl: 26 },
      ];
    case 'mercadolivre': {
      const commissionPct = options.mercadoLivrePlan === 'premium' ? 17 : 12;
      const isFlex = options.mercadoLivreFulfillment === 'flex' || options.mercadoLivreFulfillment === 'self';
      if (isFlex) {
        return [
          { tierKey: `mercadolivre_${options.mercadoLivrePlan}_flex_low`, minPriceBrl: 0, maxPriceBrl: 79, commissionPct, fixedFeeBrl: 6.75 },
          { tierKey: `mercadolivre_${options.mercadoLivrePlan}_flex_high`, minPriceBrl: 79, maxPriceBrl: null, commissionPct, fixedFeeBrl: 0 },
        ];
      }
      return [
        { tierKey: `mercadolivre_${options.mercadoLivrePlan}_full`, minPriceBrl: 0, maxPriceBrl: null, commissionPct, fixedFeeBrl: 0 },
      ];
    }
    case 'amazon_br':
      return [
        {
          tierKey: `amazon_${options.amazonPlan}`,
          minPriceBrl: 0,
          maxPriceBrl: null,
          commissionPct: 14,
          fixedFeeBrl: options.amazonPlan === 'individual' ? 2 : 0,
        },
      ];
  }
}

function selectTier(tiers: readonly MarketplaceTierRule[], priceBrl: number): MarketplaceTierRule {
  for (const tier of tiers) {
    const withinMin = priceBrl >= tier.minPriceBrl;
    const withinMax = tier.maxPriceBrl === null || priceBrl < tier.maxPriceBrl;
    if (withinMin && withinMax) return tier;
  }
  return tiers[tiers.length - 1]!;
}

function computeShippingProgramFee(channel: MarketplaceChannel, priceBrl: number, options: MarketplaceOptions): number {
  if (channel === 'tiktok_shop_br') {
    if (!options.tiktokShippingProgram) return 0;
    return Math.min(priceBrl * TIKTOK_SHIPPING_PROGRAM_RATE, TIKTOK_SHIPPING_PROGRAM_CAP_BRL);
  }
  if (channel === 'mercadolivre' && isMercadoLivreVariableFulfillment(options)) {
    if (options.shippingCostBrl !== undefined) return options.shippingCostBrl;
    if (priceBrl < ML_FULL_MID_TIER_THRESHOLD_BRL) {
      return Math.min(priceBrl * ML_FULL_LOW_PRICE_CAP_RATE, ML_FULL_MID_TIER_SHIPPING_BRL);
    }
    if (priceBrl < ML_FULL_FREE_SHIPPING_THRESHOLD_BRL) {
      return ML_FULL_MID_TIER_SHIPPING_BRL;
    }
    return ML_FULL_FREE_SHIPPING_BRL;
  }
  return 0;
}

/**
 * Closed-form minimum retail price across piecewise fee tiers (TikTok's R$50 shipping cap
 * and Mercado Livre 2026 Full/Coleta/Agencia baseline handling/shipping tiers)
 * that achieves at least `targetMarginRatio` net margin over `landedCostBrl`.
 */
function solvePriceForTargetMargin(
  channel: MarketplaceChannel,
  tiers: readonly MarketplaceTierRule[],
  landedCostBrl: number,
  targetMarginRatio: number,
  options: MarketplaceOptions,
  domesticTaxRatio = 0,
): number | null {
  const hasTiktokCap = channel === 'tiktok_shop_br' && options.tiktokShippingProgram;
  const capSplitPrice = TIKTOK_SHIPPING_PROGRAM_CAP_BRL / TIKTOK_SHIPPING_PROGRAM_RATE;
  const hasMlVariableShipping = channel === 'mercadolivre' && isMercadoLivreVariableFulfillment(options);

  for (const tier of tiers) {
    const segments: Array<{ lo: number; hi: number | null; extraPct: number; extraFixed: number }> = [];
    if (hasTiktokCap) {
      const tierHi = tier.maxPriceBrl;
      if (tier.minPriceBrl < capSplitPrice) {
        segments.push({
          lo: tier.minPriceBrl,
          hi: tierHi === null ? capSplitPrice : Math.min(tierHi, capSplitPrice),
          extraPct: TIKTOK_SHIPPING_PROGRAM_RATE,
          extraFixed: 0,
        });
      }
      if (tierHi === null || tierHi > capSplitPrice) {
        segments.push({
          lo: Math.max(tier.minPriceBrl, capSplitPrice),
          hi: tierHi,
          extraPct: 0,
          extraFixed: TIKTOK_SHIPPING_PROGRAM_CAP_BRL,
        });
      }
    } else if (hasMlVariableShipping) {
      if (options.shippingCostBrl !== undefined) {
        segments.push({
          lo: tier.minPriceBrl,
          hi: tier.maxPriceBrl,
          extraPct: 0,
          extraFixed: options.shippingCostBrl,
        });
      } else {
        const capPrice = ML_FULL_MID_TIER_SHIPPING_BRL / ML_FULL_LOW_PRICE_CAP_RATE; // R$ 15.00
        segments.push(
          { lo: 0, hi: capPrice, extraPct: ML_FULL_LOW_PRICE_CAP_RATE, extraFixed: 0 },
          { lo: capPrice, hi: ML_FULL_FREE_SHIPPING_THRESHOLD_BRL, extraPct: 0, extraFixed: ML_FULL_MID_TIER_SHIPPING_BRL },
          { lo: ML_FULL_FREE_SHIPPING_THRESHOLD_BRL, hi: null, extraPct: 0, extraFixed: ML_FULL_FREE_SHIPPING_BRL },
        );
      }
    } else {
      segments.push({ lo: tier.minPriceBrl, hi: tier.maxPriceBrl, extraPct: 0, extraFixed: 0 });
    }

    for (const seg of segments) {
      const denom = 1 - tier.commissionPct / 100 - seg.extraPct - domesticTaxRatio - targetMarginRatio;
      if (denom <= 0) continue;
      const raw = (landedCostBrl + tier.fixedFeeBrl + seg.extraFixed) / denom;
      const candidate = ceil2(Math.max(raw, seg.lo, 0.01));
      if (seg.hi === null || candidate < seg.hi) {
        return candidate;
      }
    }
  }
  return null;
}

function detectPriceCliffs(channel: MarketplaceChannel, priceBrl: number): PriceCliffWarning[] {
  const cliffs = MARKETPLACE_META[channel].cliffs;
  const warnings: PriceCliffWarning[] = [];

  // Identify the highest cliff already crossed (most relevant fee jump at the current price)
  // and any next cliff within 10% above the current price.
  let highestCrossed: CliffDefinition | null = null;
  for (const cliff of cliffs) {
    if (priceBrl >= cliff.thresholdBrl) {
      highestCrossed = cliff;
    } else if (priceBrl >= cliff.thresholdBrl * 0.9) {
      warnings.push({
        cliffKey: cliff.cliffKey,
        thresholdBrl: cliff.thresholdBrl,
        kind: cliff.kind,
        status: 'approaching',
        severity: cliff.kind === 'fee_tier_change' ? 'info' : 'warning',
        message: cliff.approachingMessage,
        recommendedBelowBrl: cliff.recommendedBelowBrl,
      });
    }
  }

  if (highestCrossed) {
    warnings.unshift({
      cliffKey: highestCrossed.cliffKey,
      thresholdBrl: highestCrossed.thresholdBrl,
      kind: highestCrossed.kind,
      status: 'crossed',
      severity: highestCrossed.kind === 'fee_tier_change' ? 'info' : 'warning',
      message: highestCrossed.crossedMessage,
      recommendedBelowBrl: highestCrossed.recommendedBelowBrl,
    });
  }

  return warnings;
}

export function calculateMarketplaceMargin(params: {
  channel: MarketplaceChannel;
  landedCostBrl: number;
  usdBrlRate: number;
  options: MarketplaceOptions;
  domesticTaxPct?: number;
}): MarketplaceMarginResult {
  const { channel, landedCostBrl, usdBrlRate, options } = params;
  const domesticTaxPct = params.domesticTaxPct ?? 0;
  const domesticTaxRatio = domesticTaxPct / 100;
  const meta = MARKETPLACE_META[channel];
  const tiers = getChannelTiers(channel, options);
  const breakEvenRetailPriceBrl = solvePriceForTargetMargin(channel, tiers, landedCostBrl, 0, options, domesticTaxRatio);

  let retailPriceBrl: number | null = null;
  let retailPriceSource: MarketplaceMarginResult['retailPriceSource'] = 'break_even_only';

  if (options.retailPriceBrl !== undefined) {
    retailPriceBrl = round2(options.retailPriceBrl);
    retailPriceSource = 'input';
  } else if (options.targetMarginPct !== undefined) {
    retailPriceBrl = solvePriceForTargetMargin(
      channel,
      tiers,
      landedCostBrl,
      options.targetMarginPct / 100,
      options,
      domesticTaxRatio,
    );
    retailPriceSource = 'target_margin';
  }

  if (retailPriceBrl === null) {
    const refTier = breakEvenRetailPriceBrl !== null
      ? selectTier(tiers, breakEvenRetailPriceBrl)
      : tiers[0]!;
    return {
      channel,
      label: meta.label,
      tierKey: refTier.tierKey,
      retailPriceBrl: null,
      retailPriceSource,
      targetMarginPct: options.targetMarginPct ?? null,
      landedCostBrl: round2(landedCostBrl),
      commissionPct: refTier.commissionPct,
      commissionBrl: null,
      fixedFeeBrl: refTier.fixedFeeBrl,
      shippingProgramFeeBrl: null,
      ...(domesticTaxPct > 0 ? { domesticTaxPct, domesticTaxBrl: null } : {}),
      totalMarketplaceFeesBrl: null,
      netProfitBrl: null,
      netProfitUsd: null,
      netMarginPct: null,
      breakEvenRetailPriceBrl,
      cliffWarnings: breakEvenRetailPriceBrl !== null ? detectPriceCliffs(channel, breakEvenRetailPriceBrl) : [],
      requiresLocalCnpj: meta.requiresLocalCnpj,
      notes: [...meta.notes],
    };
  }

  const tier = selectTier(tiers, retailPriceBrl);
  const commissionBrl = retailPriceBrl * (tier.commissionPct / 100);
  const shippingProgramFeeBrl = computeShippingProgramFee(channel, retailPriceBrl, options);
  const domesticTaxBrl = retailPriceBrl * domesticTaxRatio;
  const totalMarketplaceFeesBrl = commissionBrl + tier.fixedFeeBrl + shippingProgramFeeBrl;
  const netProfitBrl = retailPriceBrl - landedCostBrl - totalMarketplaceFeesBrl - domesticTaxBrl;
  const netMarginPct = (netProfitBrl / retailPriceBrl) * 100;

  const notes = [...meta.notes];
  if (domesticTaxPct > 0) {
    notes.push(`Includes ${domesticTaxPct}% domestic sales tax (Simples Nacional / DAS) on gross revenue: R$${round2(domesticTaxBrl).toFixed(2)}.`);
  }
  if (channel === 'mercadolivre' && isMercadoLivreVariableFulfillment(options)) {
    if (options.shippingCostBrl !== undefined) {
      notes.push(`Custom shippingCostBrl override applied: R$${round2(options.shippingCostBrl).toFixed(2)}.`);
    } else {
      notes.push('Includes 2026 ~300g baseline handling/shipping fee estimate (pass shippingCostBrl to override).');
    }
  }

  return {
    channel,
    label: meta.label,
    tierKey: tier.tierKey,
    retailPriceBrl,
    retailPriceSource,
    targetMarginPct: options.targetMarginPct ?? null,
    landedCostBrl: round2(landedCostBrl),
    commissionPct: tier.commissionPct,
    commissionBrl: round2(commissionBrl),
    fixedFeeBrl: tier.fixedFeeBrl,
    shippingProgramFeeBrl: round2(shippingProgramFeeBrl),
    ...(domesticTaxPct > 0 ? { domesticTaxPct, domesticTaxBrl: round2(domesticTaxBrl) } : {}),
    totalMarketplaceFeesBrl: round2(totalMarketplaceFeesBrl),
    netProfitBrl: round2(netProfitBrl),
    netProfitUsd: round2(netProfitBrl / usdBrlRate),
    netMarginPct: round2(netMarginPct),
    breakEvenRetailPriceBrl,
    cliffWarnings: detectPriceCliffs(channel, retailPriceBrl),
    requiresLocalCnpj: meta.requiresLocalCnpj,
    notes,
  };
}

const ALL_CHANNELS: readonly MarketplaceChannel[] = [
  'tiktok_shop_br',
  'mercadolivre',
  'shopee_br',
  'amazon_br',
];

export function evaluateLandedCost(request: LandedCostRequest, usdBrlRate: number): LandedCostEvaluation {
  const stateReference = getStateFreightReference(request.destinationUf);

  if (request.regime === 'domestic_brl') {
    const unitCostBrl = round2(request.unitCostBrl ?? 0);
    const localFreightBrl = round2(request.localFreightBrl ?? 0);
    const totalCostBrl = round2(unitCostBrl + localFreightBrl);
    const totalCostUsd = round2(totalCostBrl / usdBrlRate);
    const domesticTaxPct = request.domesticTaxPct ?? 6;
    const difalFromOriginPct = request.originUf
      ? computeDifalPct(request.originUf, request.destinationUf, 'domestic')
      : computeDifalPct('SP', request.destinationUf, 'domestic');

    const domesticBrl: DomesticBrlResult = {
      unitCostBrl,
      localFreightBrl,
      totalCostBrl,
      totalCostUsd,
      domesticTaxPct,
      difalFromOriginPct,
    };

    const channels = request.marketplace.channel ? [request.marketplace.channel] : ALL_CHANNELS;
    const marketplaces = channels.map(channel =>
      calculateMarketplaceMargin({
        channel,
        landedCostBrl: totalCostBrl,
        usdBrlRate,
        options: request.marketplace,
        domesticTaxPct,
      }),
    );

    return {
      customsValueUsd: 0,
      usdBrlRate,
      destinationUf: request.destinationUf,
      stateReference,
      requestedRegime: request.regime,
      recommendedRegime: 'domestic_brl',
      savingsUsd: null,
      remessaConforme: null,
      formalImport: null,
      domesticBrl,
      activeLandedCostUsd: totalCostUsd,
      activeLandedCostBrl: totalCostBrl,
      marketplaces,
    };
  }

  const customsValueUsd = round2(request.fobUsd + request.freightUsd + request.insuranceUsd);

  const remessaConforme = request.regime === 'formal_import'
    ? null
    : calculateRemessaConforme({
        customsValueUsd,
        destinationUf: request.destinationUf,
        usdBrlRate,
      });

  const formalImport = request.regime === 'remessa_conforme'
    ? null
    : calculateFormalImport({
        customsValueUsd,
        destinationUf: request.destinationUf,
        originUf: request.originUf,
        usdBrlRate,
        options: request.formalImport,
      });

  let recommendedRegime: 'remessa_conforme' | 'formal_import';
  let savingsUsd: number | null = null;
  let activeLandedCostUsd: number;
  let activeLandedCostBrl: number;

  if (request.regime === 'remessa_conforme' && remessaConforme) {
    recommendedRegime = remessaConforme.recommendedRegime;
    if (remessaConforme.eligible) {
      activeLandedCostUsd = remessaConforme.landedCostUsd;
      activeLandedCostBrl = remessaConforme.landedCostBrl;
    } else {
      const fallbackFormal = calculateFormalImport({
        customsValueUsd,
        destinationUf: request.destinationUf,
        originUf: request.originUf,
        usdBrlRate,
        options: request.formalImport,
      });
      activeLandedCostUsd = fallbackFormal.landedCostUsd;
      activeLandedCostBrl = fallbackFormal.landedCostBrl;
    }
  } else if (request.regime === 'formal_import' && formalImport) {
    recommendedRegime = 'formal_import';
    activeLandedCostUsd = formalImport.landedCostUsd;
    activeLandedCostBrl = formalImport.landedCostBrl;
  } else {
    // Compare mode
    const rts = remessaConforme!;
    const formal = formalImport!;
    if (!rts.eligible) {
      recommendedRegime = 'formal_import';
      activeLandedCostUsd = formal.landedCostUsd;
      activeLandedCostBrl = formal.landedCostBrl;
    } else if (formal.landedCostUsd < rts.landedCostUsd) {
      recommendedRegime = 'formal_import';
      savingsUsd = round2(rts.landedCostUsd - formal.landedCostUsd);
      activeLandedCostUsd = formal.landedCostUsd;
      activeLandedCostBrl = formal.landedCostBrl;
    } else {
      recommendedRegime = 'remessa_conforme';
      savingsUsd = round2(formal.landedCostUsd - rts.landedCostUsd);
      activeLandedCostUsd = rts.landedCostUsd;
      activeLandedCostBrl = rts.landedCostBrl;
    }
  }

  const channels = request.marketplace.channel ? [request.marketplace.channel] : ALL_CHANNELS;
  const marketplaces = channels.map(channel =>
    calculateMarketplaceMargin({
      channel,
      landedCostBrl: activeLandedCostBrl,
      usdBrlRate,
      options: request.marketplace,
    }),
  );

  return {
    customsValueUsd,
    usdBrlRate,
    destinationUf: request.destinationUf,
    stateReference,
    requestedRegime: request.regime,
    recommendedRegime,
    savingsUsd,
    remessaConforme,
    formalImport,
    activeLandedCostUsd,
    activeLandedCostBrl,
    marketplaces,
  };
}
