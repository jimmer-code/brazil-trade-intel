// ANVISA cosmetics regulatory barrier connector.
// Reads the first 512 KB of the official open-data ISO-8859-1 CSV via HTTP Range.
// Privacy invariant: strictly drops NU_CNPJ_EMPRESA and NO_RAZAO_SOCIAL_EMPRESA (company/MEI
// names may embed CPF/personal names) and scrubs any accidental CPF/CNPJ digit sequences.
import type { AnvisaBarrierResult, AnvisaProductSample } from '../types.ts';
import { detectBlock, type HttpClient } from './http.ts';

export const ANVISA_COSMETICS_CSV_URL =
  'https://dados.anvisa.gov.br/dados/CONSULTAS/PRODUTOS/TA_CONSULTA_COSMETICOS.CSV';
export const ANVISA_RANGE_BYTES = 524_288;
const ANVISA_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_SAMPLE_LIMIT = 10;

/**
 * ANVISA RDC 907/2024 Annex II high-risk Grau 2 cosmetic categories.
 * Used strictly as a zero-PII rule fallback when the 512 KB CSV prefix sample has no match.
 */
const RDC_907_2024_GRAU2_KEYWORDS: readonly string[] = [
  'repelente',
  'protetor solar',
  'filtro solar',
  'bloqueador solar',
  'alisante',
  'tintura',
  'coloracao',
  'infantil',
  'clareador',
  'descolorante',
  'antisseptico',
  'agua oxigenada',
];

function matchesRdc907Grau2Rule(keyword: string): boolean {
  const normalized = normalizeText(keyword);
  if (!normalized) return false;
  return RDC_907_2024_GRAU2_KEYWORDS.some(rule => normalized.includes(rule));
}

const COLUMNS = {
  product: 'NO_PRODUTO',
  expiresAt: 'DT_VENCIMENTO',
  registration: 'NU_REGISTRO',
  petitionType: 'DS_TIPO_PETICAO',
  registered: 'ST_REGISTRADO',
  updatedAt: 'DT_ATUALIZACAO',
} as const;

function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scrubPersonalIdentifiers(raw: string): string {
  return raw
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '')
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '')
    .replace(/\b\d{14}\b/g, '')
    .replace(/\b\d{11}\b/g, '')
    .replace(/\uFFFD/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function parseDelimitedLine(line: string, delimiter = ';'): string[] {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (ch === delimiter && !quoted) {
      out.push(field);
      field = '';
    } else {
      field += ch;
    }
  }
  out.push(field);
  return out;
}

function parseIsoDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(trimmed);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return iso ? (iso[1] ?? null) : null;
}

function keywordMatches(haystack: string, keyword: string): boolean {
  const needle = normalizeText(keyword);
  if (!needle) return false;
  if (haystack.includes(needle)) return true;
  const tokens = needle.split(' ').filter(token => token.length >= 4);
  return tokens.length > 1 && tokens.every(token => haystack.includes(token));
}

function classifyBarrier(petitionType: string | null, registered: boolean): 'grau_1_notify' | 'grau_2_register' {
  if (registered) return 'grau_2_register';
  const normalized = normalizeText(petitionType ?? '');
  if (normalized.includes('isento') || normalized.includes('notific')) return 'grau_1_notify';
  if (normalized.includes('registro')) return 'grau_2_register';
  return 'grau_1_notify';
}

export async function checkAnvisaCosmeticsBarrier(
  http: HttpClient,
  rawKeyword: string,
  options: { sampleLimit?: number; now?: () => Date } = {},
): Promise<AnvisaBarrierResult> {
  const keyword = rawKeyword.trim();
  const sampleLimit = Math.max(1, Math.min(50, options.sampleLimit ?? DEFAULT_SAMPLE_LIMIT));
  const todayIso = (options.now ?? (() => new Date()))().toISOString().slice(0, 10);

  const empty = (
    status: AnvisaBarrierResult['status'],
    warning: string,
    fromCache = false,
  ): AnvisaBarrierResult => ({
    status,
    keyword,
    dominantBarrier: 'unknown',
    grau1Count: 0,
    grau2Count: 0,
    matchedCount: 0,
    rowsScanned: 0,
    truncated: false,
    rangeBytes: ANVISA_RANGE_BYTES,
    sampleProducts: [],
    datasetUrl: ANVISA_COSMETICS_CSV_URL,
    fromCache,
    warnings: [warning],
  });

  if (keyword.length < 2) {
    return empty('error', 'anvisa_keyword_too_short');
  }

  let res;
  try {
    res = await http.request(ANVISA_COSMETICS_CSV_URL, {
      method: 'GET',
      headers: {
        range: `bytes=0-${ANVISA_RANGE_BYTES - 1}`,
        accept: 'text/csv,text/plain,*/*;q=0.5',
      },
      timeoutMs: 30_000,
      maxRetries: 1,
      cacheTtlMs: ANVISA_CACHE_TTL_MS,
    });
  } catch (err) {
    return empty('error', `anvisa_request_failed:${err instanceof Error ? err.message : 'unknown'}`);
  }

  const block = detectBlock(res.status, res.text, res.headers);
  if (block.blocked) {
    return empty('blocked', block.reason ?? 'anvisa_blocked', res.fromCache);
  }
  if (!res.ok) {
    return empty('error', `anvisa_http_${res.status}`, res.fromCache);
  }

  // Decode raw bytes explicitly as ISO-8859-1 to preserve Portuguese diacritics.
  const decoded = new TextDecoder('iso-8859-1').decode(res.bytes);
  const lastNewline = decoded.lastIndexOf('\n');
  const completeText = lastNewline > 0 ? decoded.slice(0, lastNewline + 1) : decoded;
  const lines = completeText.split('\n').filter(line => line.trim().length > 0);
  const headerLine = lines.shift();
  if (!headerLine) {
    return empty('partial', 'anvisa_empty_csv', res.fromCache);
  }

  const headerFields = parseDelimitedLine(headerLine).map(h => h.replace(/^\uFEFF/, '').trim());
  const colIndex = new Map(headerFields.map((name, idx) => [name, idx]));
  const idx = (name: string): number => colIndex.get(name) ?? -1;

  const iProduct = idx(COLUMNS.product);
  const iRegistration = idx(COLUMNS.registration);
  const iPetition = idx(COLUMNS.petitionType);
  const iRegistered = idx(COLUMNS.registered);
  const iExpires = idx(COLUMNS.expiresAt);
  const iUpdated = idx(COLUMNS.updatedAt);

  if (iProduct < 0 || iRegistration < 0) {
    return empty('partial', 'anvisa_unexpected_csv_schema', res.fromCache);
  }

  let rowsScanned = 0;
  let matchedCount = 0;
  let grau1Count = 0;
  let grau2Count = 0;
  const sampleProducts: AnvisaProductSample[] = [];

  for (const line of lines) {
    const fields = parseDelimitedLine(line);
    if (fields.length < 5) continue;
    rowsScanned++;

    const rawProduct = fields[iProduct];
    if (!rawProduct) continue;
    const productName = scrubPersonalIdentifiers(rawProduct);
    if (!productName) continue;

    // Match solely on product name; CNPJ and company/MEI names are never read or exposed.
    if (!keywordMatches(normalizeText(productName), keyword)) continue;

    matchedCount++;
    const registered = (fields[iRegistered] ?? '').trim() === '1';
    const petitionRaw = iPetition >= 0 ? fields[iPetition] : undefined;
    const petitionType = petitionRaw ? scrubPersonalIdentifiers(petitionRaw) || null : null;
    const barrier = classifyBarrier(petitionType, registered);

    if (barrier === 'grau_2_register') grau2Count++;
    else grau1Count++;

    if (sampleProducts.length < sampleLimit) {
      const expiresAt = iExpires >= 0 ? parseIsoDate(fields[iExpires]) : null;
      const updatedAt = iUpdated >= 0 ? parseIsoDate(fields[iUpdated]) : null;
      sampleProducts.push({
        productName,
        barrier,
        registered,
        isExpired: expiresAt !== null && expiresAt < todayIso,
        petitionType,
        expiresAt,
        updatedAt,
      });
    }
  }

  const truncated = res.status === 206 || completeText.length < decoded.length;
  const warnings: string[] = [];
  if (truncated) {
    warnings.push('anvisa_prefix_sample_only');
  }

  if (matchedCount === 0) {
    warnings.push('anvisa_no_keyword_matches');
    if (matchesRdc907Grau2Rule(keyword)) {
      warnings.push('anvisa_rdc_907_2024_rule_fallback');
      return {
        status: 'partial',
        keyword,
        dominantBarrier: 'grau_2_register',
        source: 'rdc_907_2024_rule_fallback',
        grau1Count: 0,
        grau2Count: 0,
        matchedCount: 0,
        rowsScanned,
        truncated,
        rangeBytes: ANVISA_RANGE_BYTES,
        sampleProducts: [],
        datasetUrl: ANVISA_COSMETICS_CSV_URL,
        fromCache: res.fromCache,
        warnings,
      };
    }
    return {
      status: 'partial',
      keyword,
      dominantBarrier: 'unknown',
      source: 'anvisa_csv',
      grau1Count: 0,
      grau2Count: 0,
      matchedCount: 0,
      rowsScanned,
      truncated,
      rangeBytes: ANVISA_RANGE_BYTES,
      sampleProducts: [],
      datasetUrl: ANVISA_COSMETICS_CSV_URL,
      fromCache: res.fromCache,
      warnings,
    };
  }

  const dominantBarrier: AnvisaBarrierResult['dominantBarrier'] =
    grau2Count > grau1Count ? 'grau_2_register' : 'grau_1_notify';

  return {
    status: 'ok',
    keyword,
    dominantBarrier,
    source: 'anvisa_csv',
    grau1Count,
    grau2Count,
    matchedCount,
    rowsScanned,
    truncated,
    rangeBytes: ANVISA_RANGE_BYTES,
    sampleProducts,
    datasetUrl: ANVISA_COSMETICS_CSV_URL,
    fromCache: res.fromCache,
    warnings,
  };
}
