// Banco Central do Brasil (BCB) SGS macro series + Frankfurter USD/CNY cross-rate connector.
// Public read-only JSON APIs, no authentication required.
import { DEFAULT_USD_BRL_FALLBACK } from '../tax-engine.ts';
import type { FxSnapshot, MacroPoint } from '../types.ts';
import type { HttpClient } from './http.ts';

export const BCB_SGS_BASE_URL = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs';
export const FRANKFURTER_LATEST_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY,BRL';

const FX_CACHE_TTL_MS = 60 * 60 * 1000;
const IMPLIED_USD_CNY_MIN = 5.0;
const IMPLIED_USD_CNY_MAX = 9.5;
const ALIGNED_MAX_GAP_DAYS = 3;
const DEGRADED_MAX_GAP_DAYS = 7;
const SOURCE_WARN_DIFF_PCT = 5;
const SOURCE_INVALID_DIFF_PCT = 15;
const MS_PER_DAY = 86_400_000;

interface BcbSeriesSpec {
  code: number;
  seriesKey: string;
  unit: string;
}

const BCB_SERIES: readonly BcbSeriesSpec[] = [
  { code: 1, seriesKey: 'usd_brl_ptax_sell', unit: 'BRL' },
  { code: 432, seriesKey: 'meta_selic', unit: '% a.a.' },
  { code: 433, seriesKey: 'ipca_monthly', unit: '% a.m.' },
];

interface BcbRow {
  data?: unknown;
  valor?: unknown;
}

interface FrankfurterPayload {
  date?: unknown;
  rates?: { CNY?: unknown; BRL?: unknown };
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function toIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  if (!day || !month || !year) return null;
  return `${year}-${month}-${day}`;
}

function parseLocaleNumber(raw: unknown): number | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const text = String(raw).trim();
  if (!text) return null;
  const normalized = text.includes(',') ? text.replaceAll('.', '').replace(',', '.') : text;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function utcDay(isoDate: string): number | null {
  const ms = Date.parse(`${isoDate}T00:00:00.000Z`);
  return Number.isFinite(ms) ? Math.round(ms / MS_PER_DAY) : null;
}

function daysBetween(a: string, b: string): number | null {
  const dayA = utcDay(a);
  const dayB = utcDay(b);
  if (dayA === null || dayB === null) return null;
  return Math.abs(dayA - dayB);
}

function latestOf(points: readonly MacroPoint[], seriesKey: string): MacroPoint | null {
  let best: MacroPoint | null = null;
  for (const point of points) {
    if (point.seriesKey !== seriesKey) continue;
    if (!best || point.period > best.period) best = point;
  }
  return best;
}

function inUsdCnyBounds(rate: number | null): boolean {
  return rate !== null && Number.isFinite(rate) && rate >= IMPLIED_USD_CNY_MIN && rate <= IMPLIED_USD_CNY_MAX;
}

async function fetchJsonSafe<T>(
  http: HttpClient,
  url: string,
): Promise<{ data: T | null; fromCache: boolean; error: string | null }> {
  try {
    const res = await http.getJson<T>(url, {
      timeoutMs: 15_000,
      maxRetries: 1,
      cacheTtlMs: FX_CACHE_TTL_MS,
      headers: { accept: 'application/json' },
    });
    if (!res.ok || res.data === null) {
      return {
        data: null,
        fromCache: res.fromCache,
        error: res.ok ? 'invalid_json' : `http_${res.status}`,
      };
    }
    return { data: res.data, fromCache: res.fromCache, error: null };
  } catch (err) {
    return {
      data: null,
      fromCache: false,
      error: err instanceof Error ? err.message : 'request_failed',
    };
  }
}

export async function fetchBcbFxSnapshot(
  http: HttpClient,
  options: { count?: number; now?: () => Date } = {},
): Promise<FxSnapshot> {
  const count = Math.max(1, Math.min(20, options.count ?? 5));
  const nowDate = (options.now ?? (() => new Date()))().toISOString().slice(0, 10);
  const warnings: string[] = [];
  const series: MacroPoint[] = [];

  const [sgsResults, frankfurterResult] = await Promise.all([
    Promise.all(
      BCB_SERIES.map(async spec => ({
        spec,
        res: await fetchJsonSafe<BcbRow[]>(http, `${BCB_SGS_BASE_URL}.${spec.code}/dados/ultimos/${count}?formato=json`),
      })),
    ),
    fetchJsonSafe<FrankfurterPayload>(http, FRANKFURTER_LATEST_URL),
  ]);

  let anyCacheHit = frankfurterResult.fromCache;
  let anyLiveFetch = !frankfurterResult.fromCache && frankfurterResult.error === null;

  for (const { spec, res } of sgsResults) {
    if (res.fromCache) anyCacheHit = true;
    else if (res.error === null) anyLiveFetch = true;

    if (!Array.isArray(res.data) || res.data.length === 0) {
      warnings.push(`bcb_sgs_${spec.code}_failed:${res.error ?? 'empty'}`);
      continue;
    }
    let added = 0;
    for (const row of res.data) {
      if (!row || typeof row !== 'object') continue;
      const period = toIsoDate(row.data);
      const value = parseLocaleNumber(row.valor);
      if (!period || value === null) continue;
      series.push({ seriesKey: spec.seriesKey, period, value, unit: spec.unit });
      added++;
    }
    if (added === 0) {
      warnings.push(`bcb_sgs_${spec.code}_no_valid_rows`);
    }
  }

  const usdBrlPoint = latestOf(series, 'usd_brl_ptax_sell');
  const selicPoint = latestOf(series, 'meta_selic');
  const ipcaPoint = latestOf(series, 'ipca_monthly');

  const ecbDateRaw = frankfurterResult.data?.date;
  const ecbDate = typeof ecbDateRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ecbDateRaw) ? ecbDateRaw : null;
  const ecbCny = parseLocaleNumber(frankfurterResult.data?.rates?.CNY);
  const ecbBrl = parseLocaleNumber(frankfurterResult.data?.rates?.BRL);

  if (!frankfurterResult.data || ecbCny === null || !ecbDate) {
    warnings.push(`frankfurter_usd_cny_failed:${frankfurterResult.error ?? 'invalid_payload'}`);
  } else {
    series.push({ seriesKey: 'usd_cny', period: ecbDate, value: ecbCny, unit: 'CNY' });
  }

  // Primary USD/BRL resolution with graceful fallback.
  let status: FxSnapshot['status'] = 'ok';
  let usdBrlRate = DEFAULT_USD_BRL_FALLBACK;
  let usdBrlDate = nowDate;
  let usdBrlSource = 'static_fallback';

  if (usdBrlPoint && usdBrlPoint.value > 0) {
    usdBrlRate = round4(usdBrlPoint.value);
    usdBrlDate = usdBrlPoint.period;
    usdBrlSource = 'bcb_ptax_sell';
    if (warnings.some(w => w.startsWith('bcb_sgs_'))) {
      status = 'degraded';
    }
  } else if (ecbBrl !== null && ecbBrl > 0 && ecbDate) {
    usdBrlRate = round4(ecbBrl);
    usdBrlDate = ecbDate;
    usdBrlSource = 'frankfurter_ecb_fallback';
    status = 'fallback';
    warnings.push('usd_brl_using_frankfurter_fallback');
  } else {
    status = 'fallback';
    warnings.push('usd_brl_using_static_fallback');
  }

  // Validated CNY/BRL cross-rate.
  let cnyBrlRate: number | null = null;
  let cnyBrlDate: string | null = null;
  let cnyBrlSource: string | null = null;
  let cnyBrlStatus: FxSnapshot['cnyBrlStatus'] = 'degraded';
  let impliedUsdCny: number | null = null;
  let fxDateGapDays: number | null = null;

  if (ecbCny !== null && ecbCny > 0 && ecbDate) {
    cnyBrlDate = ecbDate;
    if (!inUsdCnyBounds(ecbCny)) {
      cnyBrlStatus = 'invalid';
      impliedUsdCny = round4(ecbCny);
      warnings.push('cny_brl_implied_usd_cny_out_of_range');
      if (status === 'ok') status = 'degraded';
    } else if (usdBrlPoint && usdBrlPoint.value > 0) {
      fxDateGapDays = daysBetween(usdBrlPoint.period, ecbDate);
      const bcbCross = round6(usdBrlPoint.value / ecbCny);
      const ecbCross = ecbBrl !== null && ecbBrl > 0 ? round6(ecbBrl / ecbCny) : null;

      if (ecbCross !== null) {
        const diffPct = Math.abs((bcbCross - ecbCross) / ecbCross) * 100;
        if (diffPct > SOURCE_INVALID_DIFF_PCT) {
          cnyBrlStatus = 'invalid';
          cnyBrlSource = 'frankfurter_ecb_cross';
          impliedUsdCny = round4(usdBrlPoint.value / ecbCross);
          warnings.push('cny_brl_source_divergence_extreme');
          if (status === 'ok') status = 'degraded';
        } else {
          cnyBrlRate = ecbCross;
          cnyBrlSource = 'frankfurter_ecb_cross';
          cnyBrlStatus = 'ok';
          impliedUsdCny = round4(usdBrlPoint.value / ecbCross);
          if (fxDateGapDays !== null && fxDateGapDays > DEGRADED_MAX_GAP_DAYS) {
            cnyBrlStatus = 'degraded';
            warnings.push('cny_brl_date_mismatch');
          } else if (diffPct > SOURCE_WARN_DIFF_PCT) {
            cnyBrlStatus = 'degraded';
            warnings.push('cny_brl_source_divergence');
          } else if (fxDateGapDays !== null && fxDateGapDays > ALIGNED_MAX_GAP_DAYS) {
            cnyBrlStatus = 'degraded';
            warnings.push('cny_brl_date_lag');
          }
          if (!inUsdCnyBounds(impliedUsdCny)) {
            cnyBrlRate = null;
            cnyBrlStatus = 'invalid';
            warnings.push('cny_brl_implied_usd_cny_out_of_range');
          }
          if (cnyBrlStatus !== 'ok' && status === 'ok') status = 'degraded';
        }
      } else {
        cnyBrlRate = bcbCross;
        cnyBrlSource = 'bcb_cross_rate';
        cnyBrlStatus = fxDateGapDays !== null && fxDateGapDays > ALIGNED_MAX_GAP_DAYS ? 'degraded' : 'ok';
        impliedUsdCny = round4(usdBrlPoint.value / bcbCross);
        if (cnyBrlStatus !== 'ok') {
          warnings.push('cny_brl_date_lag');
          if (status === 'ok') status = 'degraded';
        }
      }
    } else if (ecbBrl !== null && ecbBrl > 0) {
      cnyBrlRate = round6(ecbBrl / ecbCny);
      cnyBrlSource = 'frankfurter_ecb_cross';
      cnyBrlStatus = 'ok';
      impliedUsdCny = round4(ecbCny);
    }
  } else {
    warnings.push('cny_brl_series_missing');
    if (status === 'ok') status = 'degraded';
  }

  return {
    status,
    usdBrlRate,
    usdBrlDate,
    usdBrlSource,
    usdCnyRate: ecbCny !== null && ecbCny > 0 ? round4(ecbCny) : null,
    cnyBrlRate,
    cnyBrlDate,
    cnyBrlSource,
    cnyBrlStatus,
    impliedUsdCny,
    fxDateGapDays,
    metaSelicPct: selicPoint ? selicPoint.value : null,
    ipcaMonthlyPct: ipcaPoint ? ipcaPoint.value : null,
    series,
    warnings,
    fromCache: anyCacheHit && !anyLiveFetch,
  };
}
