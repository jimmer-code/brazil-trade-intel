// MDIC Comex Stat official public /general connector.
// Queries monthly Brazil imports from China (countryCode 160) FOB USD by 4-digit NCM chapter
// and computes MoM % and YoY % momentum. Responses are cached for 6 hours.
import type { ComexMonthlyPoint, ComexTrendResult } from '../types.ts';
import { detectBlock, type HttpClient } from './http.ts';

export const COMEX_STAT_GENERAL_URL = 'https://api-comexstat.mdic.gov.br/general';
const CHINA_COUNTRY_CODE = 160;
const COMEX_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const RECENT_MONTHS_COUNT = 3;

const NCM_CHAPTER_LABELS: Readonly<Record<string, string>> = {
  '2106': 'Food preparations and supplements',
  '3303': 'Perfumes and toilet waters',
  '3304': 'Beauty, cosmetics and skincare preparations',
  '3305': 'Hair care preparations',
  '3306': 'Oral hygiene preparations',
  '3924': 'Plastic household articles',
  '4202': 'Bags, backpacks and travel goods',
  '6109': 'Cotton t-shirts and knitted garments',
  '6204': 'Women apparel and outerwear',
  '6302': 'Bed, table and kitchen linens',
  '8504': 'Chargers, power supplies and converters',
  '8509': 'Electromechanical domestic appliances',
  '8510': 'Shavers, clippers and hair-removal devices',
  '8512': 'Automotive electrical lighting equipment',
  '8516': 'Electric thermal domestic and beauty appliances',
  '8517': 'Telecom equipment and mobile accessories',
  '8518': 'Headphones, speakers and audio equipment',
  '9102': 'Wristwatches and smartwatches',
  '9405': 'Luminaires and lighting fittings',
  '9503': 'Toys and leisure items',
  '9506': 'Fitness and sports equipment',
};

interface ComexRow {
  coNcm?: unknown;
  year?: unknown;
  monthNumber?: unknown;
  metricFOB?: unknown;
}

interface ComexPayload {
  data?: { list?: unknown };
}

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(date: Date, delta: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + delta, 1));
}

function shiftPeriod(period: string, deltaMonths: number): string {
  const [yRaw, mRaw] = period.split('-');
  const year = Number(yRaw);
  const month = Number(mRaw);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return period;
  return monthKey(new Date(Date.UTC(year, month - 1 + deltaMonths, 1)));
}

function periodKey(row: ComexRow): string | null {
  const year = Number(row.year);
  const month = Number(row.monthNumber);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

function metricValue(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : 0;
  return Number.isFinite(num) ? num : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function pctChange(current: number, baseline: number | undefined): number | null {
  if (baseline === undefined || baseline <= 0) return null;
  return Math.round((current / baseline - 1) * 1000) / 10;
}

function normalizeNcmPrefix(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (!/^\d{4}$/.test(digits)) {
    throw new Error(`Invalid NCM chapter: expected 4 digits, got "${raw}"`);
  }
  return digits;
}

export async function fetchComexNcmTrend(
  http: HttpClient,
  rawNcmChapter: string,
  options: { now?: () => Date } = {},
): Promise<ComexTrendResult> {
  const ncmChapter = normalizeNcmPrefix(rawNcmChapter);
  const nowDate = (options.now ?? (() => new Date()))();
  const monthsRequested: string[] = [];
  for (let i = RECENT_MONTHS_COUNT; i >= 1; i--) {
    monthsRequested.push(monthKey(shiftMonth(nowDate, -i)));
  }

  const failedMonths: string[] = [];
  const warnings: string[] = [];
  const collected: Array<{ row: ComexRow; month: string }> = [];
  let anyCacheHit = false;
  let anyLiveFetch = false;

  const fetchMonth = async (month: string): Promise<{ blocked: boolean; reason?: string }> => {
    const body = JSON.stringify({
      flow: 'import',
      monthDetail: true,
      period: { from: month, to: month },
      filters: [{ filter: 'country', values: [CHINA_COUNTRY_CODE] }],
      details: ['ncm'],
      metrics: ['metricFOB'],
    });

    try {
      const res = await http.getJson<ComexPayload>(COMEX_STAT_GENERAL_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body,
        timeoutMs: 45_000,
        maxRetries: 1,
        cacheTtlMs: COMEX_CACHE_TTL_MS,
      });

      if (res.fromCache) anyCacheHit = true;
      else anyLiveFetch = true;

      const block = detectBlock(res.status, res.text, res.headers);
      if (block.blocked) {
        return { blocked: true, reason: block.reason ?? 'comex_stat_blocked' };
      }
      if (!res.ok || !res.data || typeof res.data !== 'object') {
        failedMonths.push(month);
        warnings.push(`comex_stat_month_${month}_http_${res.status}`);
        return { blocked: false };
      }
      const list = Array.isArray(res.data.data?.list) ? res.data.data.list : [];
      for (const raw of list) {
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          collected.push({ row: raw as ComexRow, month });
        }
      }
      return { blocked: false };
    } catch (err) {
      failedMonths.push(month);
      warnings.push(`comex_stat_month_${month}_error:${err instanceof Error ? err.message : 'request_failed'}`);
      return { blocked: false };
    }
  };

  const latestExpectedMonth = monthsRequested.at(-1);
  const speculativeYoyMonth = latestExpectedMonth ? shiftPeriod(latestExpectedMonth, -12) : null;
  const initialMonths = speculativeYoyMonth && !monthsRequested.includes(speculativeYoyMonth)
    ? [...monthsRequested, speculativeYoyMonth]
    : [...monthsRequested];
  if (speculativeYoyMonth && !monthsRequested.includes(speculativeYoyMonth)) {
    monthsRequested.push(speculativeYoyMonth);
  }

  // Fetch recent months + expected YoY baseline concurrently to cut cold-start latency.
  const initialOutcomes = await Promise.all(initialMonths.map(month => fetchMonth(month)));
  const blockedOutcome = initialOutcomes.find(outcome => outcome.blocked);
  if (blockedOutcome) {
    return {
      status: 'blocked',
      ncmChapter,
      ncmLabel: NCM_CHAPTER_LABELS[ncmChapter] ?? null,
      originCountry: 'China',
      originCountryCode: CHINA_COUNTRY_CODE,
      latestPeriod: null,
      latestFobUsd: null,
      momPct: null,
      yoyPct: null,
      chinaTotalLatestFobUsd: null,
      chinaTotalMomPct: null,
      chinaTotalYoyPct: null,
      series: [],
      monthsRequested,
      failedMonths,
      fromCache: anyCacheHit && !anyLiveFetch,
      warnings: [blockedOutcome.reason ?? 'comex_stat_blocked'],
    };
  }

  // If the newest month with data is earlier than expected, fetch its YoY baseline month.
  const monthsWithData = [...new Set(
    collected
      .filter(({ row, month }) => periodKey(row) === month && metricValue(row.metricFOB) > 0)
      .map(({ month }) => month),
  )].sort();

  const latestDataMonth = monthsWithData.at(-1);
  if (latestDataMonth) {
    const yoyMonth = shiftPeriod(latestDataMonth, -12);
    if (!monthsRequested.includes(yoyMonth)) {
      monthsRequested.push(yoyMonth);
      const outcome = await fetchMonth(yoyMonth);
      if (outcome.blocked) {
        warnings.push(outcome.reason ?? 'comex_stat_yoy_blocked');
      }
    }
  }

  const chapterTotals = new Map<string, number>();
  const chinaTotals = new Map<string, number>();

  for (const { row, month } of collected) {
    const period = periodKey(row);
    if (!period || period !== month) continue;
    const rawCode = row.coNcm === undefined || row.coNcm === null ? '' : String(row.coNcm);
    const ncmCode = rawCode.replace(/\D/g, '');
    if (ncmCode.length < 4) continue;
    const fobUsd = metricValue(row.metricFOB);
    if (fobUsd <= 0) continue;

    chinaTotals.set(period, (chinaTotals.get(period) ?? 0) + fobUsd);
    if (ncmCode.startsWith(ncmChapter)) {
      chapterTotals.set(period, (chapterTotals.get(period) ?? 0) + fobUsd);
    }
  }

  const allPeriods = [...chinaTotals.keys()].sort();
  if (allPeriods.length === 0) {
    return {
      status: failedMonths.length === monthsRequested.length ? 'error' : 'partial',
      ncmChapter,
      ncmLabel: NCM_CHAPTER_LABELS[ncmChapter] ?? null,
      originCountry: 'China',
      originCountryCode: CHINA_COUNTRY_CODE,
      latestPeriod: null,
      latestFobUsd: null,
      momPct: null,
      yoyPct: null,
      chinaTotalLatestFobUsd: null,
      chinaTotalMomPct: null,
      chinaTotalYoyPct: null,
      series: [],
      monthsRequested,
      failedMonths,
      fromCache: anyCacheHit && !anyLiveFetch,
      warnings: warnings.length > 0 ? warnings : ['comex_stat_empty_response'],
    };
  }

  const chapterPeriods = [...chapterTotals.keys()].sort();
  const series: ComexMonthlyPoint[] = chapterPeriods.map(period => {
    const value = chapterTotals.get(period) ?? 0;
    return {
      period,
      fobUsd: round2(value),
      momPct: pctChange(value, chapterTotals.get(shiftPeriod(period, -1))),
      yoyPct: pctChange(value, chapterTotals.get(shiftPeriod(period, -12))),
    };
  });

  const latestChapter = series.at(-1) ?? null;
  const latestTotalPeriod = allPeriods.at(-1) ?? null;
  const latestTotalValue = latestTotalPeriod ? chinaTotals.get(latestTotalPeriod) : undefined;

  if (!latestChapter) {
    warnings.push(`comex_stat_no_rows_for_ncm_${ncmChapter}`);
  }

  return {
    status: failedMonths.length > 0 || !latestChapter ? 'partial' : 'ok',
    ncmChapter,
    ncmLabel: NCM_CHAPTER_LABELS[ncmChapter] ?? null,
    originCountry: 'China',
    originCountryCode: CHINA_COUNTRY_CODE,
    latestPeriod: latestChapter?.period ?? latestTotalPeriod,
    latestFobUsd: latestChapter?.fobUsd ?? null,
    momPct: latestChapter?.momPct ?? null,
    yoyPct: latestChapter?.yoyPct ?? null,
    chinaTotalLatestFobUsd: latestTotalValue !== undefined ? round2(latestTotalValue) : null,
    chinaTotalMomPct: latestTotalPeriod && latestTotalValue !== undefined
      ? pctChange(latestTotalValue, chinaTotals.get(shiftPeriod(latestTotalPeriod, -1)))
      : null,
    chinaTotalYoyPct: latestTotalPeriod && latestTotalValue !== undefined
      ? pctChange(latestTotalValue, chinaTotals.get(shiftPeriod(latestTotalPeriod, -12)))
      : null,
    series,
    monthsRequested,
    failedMonths,
    fromCache: anyCacheHit && !anyLiveFetch,
    warnings,
  };
}
