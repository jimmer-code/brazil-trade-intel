import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  CreemError,
  createCreemCheckout,
  parseCreemWebhookEvent,
  sanitizeAffiliateRef,
  verifyCreemSignature,
  type CreemConfig,
} from './billing/creem.ts';
import { dispatchApiKeyDelivery, type DeliveryConfig } from './billing/delivery.ts';
import {
  MianbaoduoError,
  buildBillingEventFromVerifiedMianbaoduoOrder,
  buildMianbaoduoCheckoutUrl,
  fetchMianbaoduoOrderDetail,
  getUrlKeyForMianbaoduoSku,
  parseMianbaoduoWebhookEvent,
  verifyMianbaoduoAuth,
  type MianbaoduoConfig,
  type MianbaoduoSkuCode,
} from './billing/mianbaoduo.ts';
import { getPlanByCode, getProductIdForPlan } from './billing/plans.ts';
import { BillingError, createBillingStore, type BillingEventInput, type BillingStore } from './billing/store.ts';
import type { HttpClient } from './connectors/http.ts';
import { evaluateBrazilTrade } from './service.ts';
import { DEFAULT_USD_BRL_FALLBACK, parseLandedCostRequest } from './tax-engine.ts';
import { BRAZIL_UF_CODES, ValidationError, type LandedCostRequest } from './types.ts';
import {
  renderAgentCardJson,
  renderWellKnownMcpJson,
  renderWellKnownPricingJson,
} from './web/discovery.ts';
import {
  parseShareContext,
  renderLlmsTxt,
  renderLocalizedLandingHtml,
  renderOpenApiSpec,
} from './web/landing.ts';
import { renderRobotsTxt, renderSeoPageHtml, renderSitemapXml } from './web/seo-pages.ts';
import { renderSheetsHtml } from './web/sheets.ts';

const WEBHOOK_MAX_BODY_BYTES = 256 * 1024;
const JSON_MAX_BODY_BYTES = 64 * 1024;
const DEMO_RATE_LIMIT_MAX = 15;
const DEMO_RATE_LIMIT_WINDOW_MS = 60_000;
const DEMO_DAILY_LIMIT_MAX = 5;
const DEMO_DAILY_WINDOW_MS = 24 * 60 * 60_000;
const CHECKOUT_RATE_LIMIT_MAX = 10;
const CHECKOUT_RATE_LIMIT_WINDOW_MS = 60_000;
const SHEETS_RATE_LIMIT_MAX = 20;
const SHEETS_RATE_LIMIT_WINDOW_MS = 60_000;
const SHEETS_FREE_MONTHLY_LIMIT = 10;
const SHEETS_QUOTA_MESSAGE = 'Quota reached (10/mo) - unlock 1,000 SKUs for $19 at https://br.acity.me/#pricing';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INDEXNOW_KEY_RE = /^[a-zA-Z0-9-]{8,128}$/;
export const DEFAULT_INDEXNOW_KEY = 'b7e4c9a1f3d84206a5c1e9f0d2b48673';
const SERVICE_VERSION = '0.1.0';

export interface AccessLogEntry {
  method: string;
  path: string;
  status: number;
  durationMs: number;
  keyPrefix?: string | null;
  note?: string;
}

export interface AppServerConfig {
  dbPath: string;
  creem?: CreemConfig;
  creemWebhookSecret?: string;
  mianbaoduoWebhookSecret?: string;
  mianbaoduo?: MianbaoduoConfig;
  mianbaoduoFetch?: typeof globalThis.fetch;
  glamaClaimToken?: string;
  glamaKey?: string;
  indexNowKey?: string;
  delivery?: DeliveryConfig;
  allowDryRunDelivery?: boolean;
  adminToken?: string;
  publicBaseUrl?: string;
  env?: NodeJS.ProcessEnv;
  http?: HttpClient;
  creemFetch?: typeof globalThis.fetch;
  deliveryFetch?: typeof globalThis.fetch;
  now?: () => Date;
  trustProxy?: boolean;
  demoRateLimitMax?: number;
  demoDailyLimitMax?: number;
  checkoutRateLimitMax?: number;
  sheetsRateLimitMax?: number;
  demoDefaultUsdBrlRate?: number;
  logger?: (entry: AccessLogEntry) => void;
}

export interface AppServerInstance {
  server: Server;
  store: BillingStore;
  close(): Promise<void>;
}

class PayloadTooLargeError extends Error {
  constructor(limitBytes: number) {
    super(`Request body exceeds ${limitBytes} bytes`);
    this.name = 'PayloadTooLargeError';
  }
}

class InvalidJsonError extends Error {
  constructor() {
    super('Request body must be valid JSON');
    this.name = 'InvalidJsonError';
  }
}

export function parseRequestUrl(rawUrl: string | undefined, hostHeader?: string | undefined): URL | null {
  try {
    const candidate = rawUrl ?? '/';
    // Reject protocol-relative paths like "//" that throw or parse as external hosts in URL().
    if (candidate.startsWith('//')) return null;
    const baseHost = typeof hostHeader === 'string' && /^[a-zA-Z0-9.:[\]-]+$/.test(hostHeader.trim())
      ? hostHeader.trim()
      : 'localhost';
    return new URL(candidate, `http://${baseHost}`);
  } catch {
    return null;
  }
}

const PUBLIC_CORS_EXACT_PATHS: ReadonlySet<string> = new Set([
  '/mcp',
  '/v1/demo/landed-cost',
  '/v1/landed-cost',
  '/v1/sheets/calc',
  '/openapi.json',
  '/llms.txt',
  '/ai.txt',
  '/mcp/.well-known/glama.json',
]);

const PUBLIC_CORS_HEADERS: Readonly<Record<string, string>> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key, X-Glama-Key, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'X-Credits-Remaining, X-Credits-Charged',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

function isPublicCorsPath(path: string): boolean {
  return PUBLIC_CORS_EXACT_PATHS.has(path) || path.startsWith('/.well-known/');
}

function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  if (!res.hasHeader('Cross-Origin-Resource-Policy')) {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  }
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
  isHead = false,
): void {
  setSecurityHeaders(res);
  const serialized = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(Buffer.byteLength(serialized, 'utf8')),
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  res.end(isHead ? undefined : serialized);
}

function sendText(
  res: ServerResponse,
  status: number,
  contentType: string,
  body: string,
  extraHeaders: Record<string, string> = {},
  isHead = false,
): void {
  setSecurityHeaders(res);
  res.writeHead(status, {
    'content-type': contentType,
    'content-length': String(Buffer.byteLength(body, 'utf8')),
    ...extraHeaders,
  });
  res.end(isHead ? undefined : body);
}

function extractApiKey(req: IncomingMessage): string | null {
  const xApiKey = req.headers['x-api-key'];
  if (typeof xApiKey === 'string' && xApiKey.trim().length > 0) {
    return xApiKey.trim();
  }
  const auth = req.headers['authorization'];
  if (typeof auth === 'string') {
    const match = /^Bearer\s+(\S+)$/i.exec(auth.trim());
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function extractBearerToken(req: IncomingMessage): string | null {
  const auth = req.headers['authorization'];
  if (typeof auth === 'string') {
    const match = /^Bearer\s+(\S+)$/i.exec(auth.trim());
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function safeTokenEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function computeMaxRequiredCredits(parsed: LandedCostRequest): number {
  return (
    1 +
    (parsed.cep ? 1 : 0) +
    (parsed.ncmChapter ? 1 : 0) +
    (parsed.productKeyword ? 1 : 0)
  );
}

function readRawBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        req.resume();
        fail(new PayloadTooLargeError(maxBytes));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, totalBytes));
    });
    req.on('error', err => fail(err instanceof Error ? err : new Error('stream_error')));
  });
}

function parseJsonBuffer(buf: Buffer): unknown {
  if (buf.length === 0) {
    throw new InvalidJsonError();
  }
  try {
    return JSON.parse(buf.toString('utf8')) as unknown;
  } catch {
    throw new InvalidJsonError();
  }
}

function createSlidingWindowRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();

  return function allow(ip: string, nowMs: number): { allowed: boolean; retryAfterSec: number; remaining: number } {
    const cutoff = nowMs - windowMs;
    const list = hits.get(ip) ?? [];
    const recent = list.filter(ts => ts > cutoff);

    if (recent.length >= maxRequests) {
      hits.set(ip, recent);
      const oldest = recent[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      return { allowed: false, retryAfterSec, remaining: 0 };
    }

    recent.push(nowMs);
    hits.set(ip, recent);

    if (hits.size > 2048) {
      for (const [key, timestamps] of hits) {
        const alive = timestamps.filter(ts => ts > cutoff);
        if (alive.length === 0) hits.delete(key);
        else hits.set(key, alive);
      }
    }

    return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxRequests - recent.length) };
  };
}

function getClientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim().length > 0) {
      const first = xff.split(',')[0]?.trim();
      if (first) return first;
    }
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Strips upstream enrichment triggers without injecting a fake usdBrlRate override.
 */
function stripUpstreamTriggers(raw: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...raw };
  delete copy['ncmChapter'];
  delete copy['productKeyword'];
  delete copy['cep'];
  copy['includeComexTrend'] = false;
  copy['includeAnvisaCheck'] = false;
  return copy;
}

/**
 * Strips scraper/lookup triggers and defaults FX for the public unauthenticated demo endpoint.
 */
function sanitizeDemoInput(
  raw: Record<string, unknown>,
  defaultUsdBrlRate: number,
): Record<string, unknown> {
  const copy = stripUpstreamTriggers(raw);
  if (copy['usdBrlRate'] === undefined || copy['usdBrlRate'] === null) {
    copy['usdBrlRate'] = defaultUsdBrlRate;
  }
  return copy;
}

const LANDED_COST_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    fobUsd: { type: 'number', minimum: 0.01, description: 'FOB merchandise value in USD (required for import regimes).' },
    freightUsd: { type: 'number', minimum: 0, default: 0, description: 'International freight in USD.' },
    insuranceUsd: { type: 'number', minimum: 0, default: 0, description: 'Insurance in USD.' },
    unitCostBrl: { type: 'number', minimum: 0.01, description: 'Domestic product purchase cost in BRL (required when regime is domestic_brl).' },
    localFreightBrl: { type: 'number', minimum: 0, default: 0, description: 'Local packaging/inbound shipping cost in BRL (for domestic_brl).' },
    domesticTaxPct: { type: 'number', minimum: 0, maximum: 45, default: 6, description: 'Domestic revenue tax rate % such as Simples Nacional DAS (for domestic_brl).' },
    destinationUf: { type: 'string', enum: [...BRAZIL_UF_CODES], default: 'SP', description: '2-letter Brazilian UF.' },
    originUf: { type: 'string', enum: [...BRAZIL_UF_CODES], description: 'Optional domestic origin UF for DIFAL.' },
    regime: { type: 'string', enum: ['remessa_conforme', 'formal_import', 'compare', 'domestic_brl'], default: 'compare' },
    usdBrlRate: { type: 'number', minimum: 1, maximum: 20, description: 'Optional USD/BRL FX override.' },
    channel: { type: 'string', enum: ['tiktok_shop_br', 'mercadolivre', 'shopee_br', 'amazon_br'] },
    retailPriceBrl: { type: 'number', minimum: 0.01 },
    targetMarginPct: { type: 'number', minimum: 0, exclusiveMaximum: 95 },
  },
};

const MCP_TOOLS = [
  {
    name: 'calculate_brazil_landed_cost',
    description: '2026 Brazil landed-cost calculator (Lei 15.502/2026 Remessa Conforme vs. formal import, 27-UF ICMS/DIFAL, and 4 marketplace fee cliffs). Uses cached live BCB PTAX FX unless usdBrlRate is supplied. Costs 1 credit.',
    inputSchema: LANDED_COST_INPUT_SCHEMA,
  },
  {
    name: 'get_brazil_trade_intel',
    description: 'Full Brazil trade intelligence including landed cost plus optional live BCB PTAX FX, CEP-to-UF routing, MDIC Comex Stat NCM trend, and ANVISA cosmetics barrier check. Costs 1-4 credits depending on succeeded enrichments.',
    inputSchema: {
      ...LANDED_COST_INPUT_SCHEMA,
      properties: {
        ...LANDED_COST_INPUT_SCHEMA.properties,
        cep: { type: 'string', description: '8-digit Brazilian CEP to resolve destination UF.' },
        ncmChapter: { type: 'string', pattern: '^\\d{4}$', description: '4-digit NCM heading for Comex Stat momentum.' },
        productKeyword: { type: 'string', minLength: 2, maxLength: 80, description: 'Cosmetics keyword for ANVISA open CSV barrier check.' },
      },
    },
  },
];

function jsonRpcError(
  res: ServerResponse,
  status: number,
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): void {
  const errObj: Record<string, unknown> = { code, message };
  if (data !== undefined) errObj['data'] = data;
  sendJson(res, status, { jsonrpc: '2.0', id, error: errObj });
}

function resolvePublicBaseUrl(req: IncomingMessage, configured: string | undefined): string {
  if (configured && configured.trim().length > 0) {
    return configured.replace(/\/+$/, '');
  }
  const host = req.headers.host;
  if (typeof host === 'string' && host.trim().length > 0) {
    return `http://${host.trim()}`;
  }
  return 'http://127.0.0.1:4361';
}

function isSameOriginHttpUrl(candidate: string, baseUrl: string): boolean {
  try {
    const parsedCandidate = new URL(candidate);
    const parsedBase = new URL(baseUrl);
    if (parsedCandidate.protocol !== 'http:' && parsedCandidate.protocol !== 'https:') {
      return false;
    }
    return parsedCandidate.origin === parsedBase.origin;
  } catch {
    return false;
  }
}

export function createAppServer(config: AppServerConfig): AppServerInstance {
  const env = config.env ?? process.env;
  const now = config.now ?? (() => new Date());
  const store = createBillingStore({ dbPath: config.dbPath, env, now });
  const creemConfig: CreemConfig = config.creem ?? {};
  const deliveryConfig: DeliveryConfig = config.delivery ?? {};
  const hasDeliveryProvider = Boolean(
    deliveryConfig.deliveryWebhookUrl?.trim() || deliveryConfig.resendApiKey?.trim(),
  );
  const allowDryRunDelivery = config.allowDryRunDelivery ?? env['ALLOW_DRY_RUN_DELIVERY'] === '1';
  const adminToken = (config.adminToken ?? env['ADMIN_TOKEN'] ?? '').trim();
  const webhookSecret = config.creemWebhookSecret ?? '';
  const mianbaoduoWebhookSecret = config.mianbaoduoWebhookSecret !== undefined
    ? config.mianbaoduoWebhookSecret
    : (env['MIANBAODUO_WEBHOOK_SECRET'] ?? '');
  const mianbaoduoConfig: MianbaoduoConfig = {
    devKey: config.mianbaoduo?.devKey !== undefined ? config.mianbaoduo.devKey : env['MIANBAODUO_DEV_KEY'],
    urlKeyStarter: config.mianbaoduo?.urlKeyStarter !== undefined ? config.mianbaoduo.urlKeyStarter : env['MIANBAODUO_URLKEY_STARTER'],
    urlKeyPro: config.mianbaoduo?.urlKeyPro !== undefined ? config.mianbaoduo.urlKeyPro : env['MIANBAODUO_URLKEY_PRO'],
  };
  const glamaClaimToken = (
    config.glamaClaimToken !== undefined ? config.glamaClaimToken : (env['GLAMA_CLAIM_TOKEN'] ?? '')
  ).trim();
  const glamaKey = (
    config.glamaKey !== undefined ? config.glamaKey : (env['GLAMA_KEY'] ?? '')
  ).trim();
  const rawIndexNowKey = (
    config.indexNowKey !== undefined ? config.indexNowKey : (env['INDEXNOW_KEY'] ?? '')
  ).trim();
  const indexNowKey = INDEXNOW_KEY_RE.test(rawIndexNowKey) ? rawIndexNowKey : DEFAULT_INDEXNOW_KEY;
  const trustProxy = config.trustProxy ?? false;
  const demoRateMax = config.demoRateLimitMax ?? DEMO_RATE_LIMIT_MAX;
  const demoDailyMax = config.demoDailyLimitMax ?? DEMO_DAILY_LIMIT_MAX;
  const checkoutRateMax = config.checkoutRateLimitMax ?? CHECKOUT_RATE_LIMIT_MAX;
  const sheetsRateMax = config.sheetsRateLimitMax ?? SHEETS_RATE_LIMIT_MAX;
  const demoDefaultUsdBrl = config.demoDefaultUsdBrlRate ?? DEFAULT_USD_BRL_FALLBACK;
  const checkDemoLimit = createSlidingWindowRateLimiter(demoRateMax, DEMO_RATE_LIMIT_WINDOW_MS);
  const checkDemoDailyLimit = createSlidingWindowRateLimiter(demoDailyMax, DEMO_DAILY_WINDOW_MS);
  const checkCheckoutLimit = createSlidingWindowRateLimiter(checkoutRateMax, CHECKOUT_RATE_LIMIT_WINDOW_MS);
  const checkSheetsLimit = createSlidingWindowRateLimiter(sheetsRateMax, SHEETS_RATE_LIMIT_WINDOW_MS);
  const startedAtMs = Date.now();
  const sheetsHtmlByLocale = {
    en: renderSheetsHtml('en'),
    pt: renderSheetsHtml('pt'),
    cn: renderSheetsHtml('cn'),
  };

  const log = (entry: AccessLogEntry): void => {
    if (config.logger) config.logger(entry);
  };

  async function handleLandedCost(req: IncomingMessage, res: ServerResponse): Promise<{ keyPrefix?: string | null; note?: string }> {
    const rawKey = extractApiKey(req);
    if (!rawKey) {
      sendJson(res, 401, { error: 'missing_api_key', message: 'Provide API key via x-api-key or Authorization: Bearer' });
      return { note: 'missing_key' };
    }

    let rawBody: Buffer;
    try {
      rawBody = await readRawBody(req, JSON_MAX_BODY_BYTES);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: 'payload_too_large', message: err.message });
        return {};
      }
      throw err;
    }

    let parsedBody: unknown;
    try {
      parsedBody = parseJsonBuffer(rawBody);
    } catch {
      sendJson(res, 400, { error: 'invalid_json', message: 'Request body must be valid JSON' });
      return {};
    }

    // Validate request payload FIRST so invalid inputs return 400 without burning credits.
    const validated = parseLandedCostRequest(parsedBody);
    if (!validated.ok) {
      sendJson(res, 400, validated.error.toJSON());
      return { note: 'validation_error_no_charge' };
    }

    // Pre-check API key and max possible credits BEFORE hitting any upstream connectors.
    const maxCredits = computeMaxRequiredCredits(validated.value);
    const inspection = store.inspectApiKey(rawKey);
    if (!inspection.ok) {
      if (inspection.reason === 'revoked') {
        sendJson(res, 403, { error: 'api_key_revoked', message: 'API key has been revoked' });
        return { keyPrefix: inspection.keyPrefix, note: 'revoked' };
      }
      sendJson(res, 401, { error: 'invalid_api_key', message: 'API key not recognized' });
      return { note: 'invalid_key' };
    }
    if (inspection.creditsRemaining < maxCredits) {
      sendJson(res, 402, {
        error: 'insufficient_credits',
        message: `Request may require up to ${maxCredits} credits, but only ${inspection.creditsRemaining} remain`,
        creditsRequired: maxCredits,
        creditsRemaining: inspection.creditsRemaining,
      });
      return { keyPrefix: inspection.keyPrefix, note: 'insufficient_credits' };
    }

    const evaluation = await evaluateBrazilTrade(parsedBody, { http: config.http, now });
    const debit = store.consumeCredits(rawKey, evaluation.billableEvents, `rest:${randomUUID()}`);
    if (!debit.ok) {
      if (debit.reason === 'revoked') {
        sendJson(res, 403, { error: 'api_key_revoked', message: 'API key has been revoked' });
        return { keyPrefix: debit.keyPrefix, note: 'revoked' };
      }
      if (debit.reason === 'insufficient_credits') {
        sendJson(res, 402, {
          error: 'insufficient_credits',
          message: `Request requires ${evaluation.billableEvents} credits, but only ${debit.creditsRemaining} remain`,
          creditsRequired: evaluation.billableEvents,
          creditsRemaining: debit.creditsRemaining,
        });
        return { keyPrefix: debit.keyPrefix, note: 'insufficient_credits' };
      }
      sendJson(res, 401, { error: 'invalid_api_key', message: 'API key not recognized' });
      return { note: 'invalid_key' };
    }

    sendJson(res, 200, evaluation, {
      'X-Credits-Remaining': String(debit.creditsRemaining),
      'X-Credits-Charged': String(evaluation.billableEvents),
    });
    return { keyPrefix: debit.keyPrefix };
  }

  async function handleDemo(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const ip = getClientIp(req, trustProxy);
    const limit = checkDemoLimit(ip, now().getTime());
    if (!limit.allowed) {
      sendJson(res, 429, {
        error: 'rate_limit_exceeded',
        message: 'Public demo rate limit reached (15 requests per minute). Buy an API key for higher limits.',
      }, { 'Retry-After': String(limit.retryAfterSec) });
      return;
    }

    let rawBody: Buffer;
    try {
      rawBody = await readRawBody(req, JSON_MAX_BODY_BYTES);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: 'payload_too_large', message: err.message });
        return;
      }
      throw err;
    }

    let parsedBody: unknown;
    try {
      parsedBody = parseJsonBuffer(rawBody);
    } catch {
      sendJson(res, 400, { error: 'invalid_json', message: 'Request body must be valid JSON' });
      return;
    }

    if (!isPlainObject(parsedBody)) {
      sendJson(res, 400, { error: 'VALIDATION_ERROR', message: 'Request body must be a JSON object' });
      return;
    }

    const sanitized = sanitizeDemoInput(parsedBody, demoDefaultUsdBrl);
    const validated = parseLandedCostRequest(sanitized);
    if (!validated.ok) {
      sendJson(res, 400, validated.error.toJSON());
      return;
    }

    const dailyLimit = checkDemoDailyLimit(ip, now().getTime());
    if (!dailyLimit.allowed) {
      sendJson(res, 429, {
        error: 'demo_daily_limit_reached',
        dailyLimit: demoDailyMax,
        remaining: 0,
        upgradeUrl: '/#pricing',
        message: `Daily free limit reached (${demoDailyMax}/day). Unlock 1,000 SKUs for $19 at https://br.acity.me/#pricing`,
      }, { 'Retry-After': String(dailyLimit.retryAfterSec), 'X-Demo-Remaining': '0' });
      return;
    }

    const evaluation = await evaluateBrazilTrade(sanitized, { http: config.http, now });
    sendJson(res, 200, {
      ...evaluation,
      demo: true,
      demoDailyRemaining: dailyLimit.remaining,
      demoDailyLimit: demoDailyMax,
      forcedFlags: {
        includeComexTrend: false,
        includeAnvisaCheck: false,
      },
      comexTrend: null,
      anvisaBarrier: null,
    }, { 'X-Demo-Remaining': String(dailyLimit.remaining) });
  }

  async function handleMcp(req: IncomingMessage, res: ServerResponse): Promise<{ keyPrefix?: string | null; note?: string }> {
    let rawBody: Buffer;
    try {
      rawBody = await readRawBody(req, JSON_MAX_BODY_BYTES);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        jsonRpcError(res, 413, null, -32600, err.message);
        return {};
      }
      throw err;
    }

    let payload: unknown;
    try {
      payload = parseJsonBuffer(rawBody);
    } catch {
      jsonRpcError(res, 400, null, -32700, 'Parse error: invalid JSON');
      return {};
    }

    if (!isPlainObject(payload) || payload['jsonrpc'] !== '2.0' || typeof payload['method'] !== 'string') {
      jsonRpcError(res, 400, null, -32600, 'Invalid Request: expected a JSON-RPC 2.0 object');
      return {};
    }

    const hasId = Object.prototype.hasOwnProperty.call(payload, 'id') && payload['id'] !== undefined;
    const id = (typeof payload['id'] === 'string' || typeof payload['id'] === 'number' || payload['id'] === null)
      ? payload['id']
      : null;
    const method = payload['method'];

    if (!hasId && method.startsWith('notifications/')) {
      setSecurityHeaders(res);
      res.writeHead(202);
      res.end();
      return { note: `mcp_notification:${method}` };
    }

    if (method === 'initialize') {
      sendJson(res, 200, {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: {
            name: 'brazil-trade-intel',
            version: SERVICE_VERSION,
          },
        },
      });
      return { note: 'mcp_initialize' };
    }

    if (method === 'notifications/initialized') {
      setSecurityHeaders(res);
      res.writeHead(202);
      res.end();
      return { note: 'mcp_initialized' };
    }

    if (method === 'ping') {
      sendJson(res, 200, { jsonrpc: '2.0', id, result: {} });
      return {};
    }

    if (method === 'tools/list') {
      sendJson(res, 200, {
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOLS },
      });
      return { note: 'mcp_tools_list' };
    }

    if (method === 'tools/call') {
      const rawKey = extractApiKey(req);
      const providedGlamaKey = typeof req.headers['x-glama-key'] === 'string'
        ? req.headers['x-glama-key'].trim()
        : '';

      const params = isPlainObject(payload['params']) ? payload['params'] : null;
      const toolName = typeof params?.['name'] === 'string' ? params['name'] : '';
      const rawArgs = params?.['arguments'];

      const isKnownTool = toolName === 'calculate_brazil_landed_cost' || toolName === 'get_brazil_trade_intel';

      // Glama Router paid-call path: exact X-Glama-Key header verified in constant time.
      const isValidGlamaCall = Boolean(glamaKey && providedGlamaKey && safeTokenEquals(providedGlamaKey, glamaKey));

      if (!isValidGlamaCall && !rawKey) {
        if (glamaKey && isKnownTool) {
          sendJson(res, 200, {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [
                {
                  type: 'text',
                  text: `This tool is paid per call. Get it at https://glama.ai/router/sellers/brazil-trade-intel/tools/${toolName}`,
                },
              ],
            },
          });
          return { note: providedGlamaKey ? 'mcp_glama_bad_key' : 'mcp_glama_paywall' };
        }
        jsonRpcError(res, 401, id, -32001, 'Unauthorized: missing API key');
        return { note: 'mcp_missing_key' };
      }

      if (!isKnownTool) {
        jsonRpcError(res, 400, id, -32602, `Unknown tool: ${toolName || '(empty)'}`);
        return {};
      }

      if (!isPlainObject(rawArgs)) {
        jsonRpcError(res, 400, id, -32602, 'Tool arguments must be a JSON object');
        return {};
      }

      const effectiveInput = toolName === 'calculate_brazil_landed_cost'
        ? stripUpstreamTriggers(rawArgs)
        : rawArgs;

      // Validate arguments BEFORE checking credits or calling upstream APIs.
      const validated = parseLandedCostRequest(effectiveInput);
      if (!validated.ok) {
        jsonRpcError(res, 400, id, -32602, validated.error.message, validated.error.toJSON());
        return { note: 'mcp_validation_error' };
      }

      if (isValidGlamaCall) {
        const evaluation = await evaluateBrazilTrade(effectiveInput, { http: config.http, now });
        sendJson(
          res,
          200,
          {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(evaluation) }],
              structuredContent: evaluation,
              isError: false,
            },
          },
          { 'X-Billing-Provider': 'glama-router' },
        );
        return { note: `mcp_glama:${toolName}` };
      }

      const maxCredits = computeMaxRequiredCredits(validated.value);
      const inspection = store.inspectApiKey(rawKey!);
      if (!inspection.ok) {
        if (inspection.reason === 'revoked') {
          jsonRpcError(res, 403, id, -32003, 'API key has been revoked');
          return { keyPrefix: inspection.keyPrefix, note: 'mcp_revoked' };
        }
        jsonRpcError(res, 401, id, -32001, 'Invalid API key');
        return { note: 'mcp_invalid_key' };
      }
      if (inspection.creditsRemaining < maxCredits) {
        jsonRpcError(res, 402, id, -32002, 'Insufficient credits', {
          creditsRequired: maxCredits,
          creditsRemaining: inspection.creditsRemaining,
        });
        return { keyPrefix: inspection.keyPrefix, note: 'mcp_insufficient_credits' };
      }

      const evaluation = await evaluateBrazilTrade(effectiveInput, { http: config.http, now });
      const debit = store.consumeCredits(rawKey!, evaluation.billableEvents, `mcp:${toolName}:${randomUUID()}`);
      if (!debit.ok) {
        if (debit.reason === 'revoked') {
          jsonRpcError(res, 403, id, -32003, 'API key has been revoked');
          return { keyPrefix: debit.keyPrefix, note: 'mcp_revoked' };
        }
        if (debit.reason === 'insufficient_credits') {
          jsonRpcError(res, 402, id, -32002, 'Insufficient credits', {
            creditsRequired: evaluation.billableEvents,
            creditsRemaining: debit.creditsRemaining,
          });
          return { keyPrefix: debit.keyPrefix, note: 'mcp_insufficient_credits' };
        }
        jsonRpcError(res, 401, id, -32001, 'Invalid API key');
        return { note: 'mcp_invalid_key' };
      }

      sendJson(
        res,
        200,
        {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(evaluation) }],
            structuredContent: evaluation,
            isError: false,
          },
        },
        {
          'X-Credits-Remaining': String(debit.creditsRemaining),
          'X-Credits-Charged': String(evaluation.billableEvents),
        },
      );
      return { keyPrefix: debit.keyPrefix, note: `mcp:${toolName}` };
    }

    jsonRpcError(res, 200, id, -32601, `Method not found: ${method}`);
    return {};
  }

  async function handleCheckout(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const ip = getClientIp(req, trustProxy);
    const limit = checkCheckoutLimit(ip, now().getTime());
    if (!limit.allowed) {
      sendJson(res, 429, {
        error: 'rate_limit_exceeded',
        message: 'Checkout rate limit reached (10 requests per minute). Please retry shortly.',
      }, { 'Retry-After': String(limit.retryAfterSec) });
      return;
    }

    let rawBody: Buffer;
    try {
      rawBody = await readRawBody(req, JSON_MAX_BODY_BYTES);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: 'payload_too_large', message: err.message });
        return;
      }
      throw err;
    }

    let payload: unknown;
    try {
      payload = parseJsonBuffer(rawBody);
    } catch {
      sendJson(res, 400, { error: 'invalid_json', message: 'Request body must be valid JSON' });
      return;
    }

    if (!isPlainObject(payload)) {
      sendJson(res, 400, { error: 'invalid_request', message: 'Request body must be a JSON object' });
      return;
    }

    const plan = getPlanByCode(payload['planCode']);
    if (!plan) {
      sendJson(res, 400, { error: 'invalid_plan_code', message: 'planCode must be starter_credits, pro_monthly, or scale_monthly' });
      return;
    }

    const email = typeof payload['email'] === 'string' ? payload['email'].trim().toLowerCase() : '';
    if (!email || !EMAIL_RE.test(email) || email.length > 254) {
      sendJson(res, 400, { error: 'invalid_email', message: 'A valid customer email address is required' });
      return;
    }

    const baseUrl = resolvePublicBaseUrl(req, config.publicBaseUrl);
    const defaultSuccessUrl = `${baseUrl}/?checkout=success`;
    const successUrl = typeof payload['successUrl'] === 'string' && payload['successUrl'].trim().length > 0
      ? payload['successUrl'].trim()
      : defaultSuccessUrl;
    if (!isSameOriginHttpUrl(successUrl, baseUrl)) {
      sendJson(res, 400, {
        error: 'invalid_success_url',
        message: 'successUrl must be an http/https URL matching the public server origin',
      });
      return;
    }

    const productId = getProductIdForPlan(plan.code, env);
    if (!productId) {
      sendJson(res, 503, { error: 'product_not_configured', message: `Missing Creem product ID (${plan.envVar})` });
      return;
    }

    const affiliateRef = sanitizeAffiliateRef(payload['ref'] ?? payload['affiliateRef']);

    try {
      const session = await createCreemCheckout(
        { planCode: plan.code, productId, email, successUrl, affiliateRef },
        creemConfig,
        config.creemFetch,
      );
      sendJson(res, 200, {
        checkoutUrl: session.checkoutUrl,
        checkoutId: session.checkoutId,
        mode: session.mode,
        planCode: plan.code,
      });
    } catch (err) {
      if (err instanceof CreemError) {
        sendJson(res, err.status, { error: err.code, message: err.message });
        return;
      }
      throw err;
    }
  }

  async function finalizeBillingEvent(
    event: BillingEventInput,
    res: ServerResponse,
  ): Promise<{ keyPrefix?: string | null; note?: string }> {
    // Fail closed if this webhook needs to deliver a key and no delivery provider is configured.
    if (!hasDeliveryProvider && !allowDryRunDelivery && store.wouldMintOrRedeliver(event)) {
      sendJson(res, 503, {
        error: 'delivery_not_configured',
        message: 'No API key delivery provider configured (set DELIVERY_WEBHOOK_URL or RESEND_API_KEY, or ALLOW_DRY_RUN_DELIVERY=1 for tests).',
      });
      return { note: 'delivery_not_configured_503' };
    }

    let result;
    try {
      result = store.processBillingEvent(event);
    } catch (err) {
      if (err instanceof BillingError) {
        sendJson(res, 400, { error: err.code, message: err.message });
        return { note: err.code };
      }
      throw err;
    }

    if (result.action === 'delivery_in_progress') {
      sendJson(res, 503, {
        ok: false,
        error: 'delivery_in_progress',
        message: 'API key delivery is currently in progress; webhook should be retried.',
        eventType: result.eventType,
        keyPrefix: result.keyPrefix,
      });
      return { keyPrefix: result.keyPrefix, note: 'delivery_in_progress_503' };
    }

    // Dispatch minted/rotated key out-of-band; NEVER return plaintext apiKey in webhook HTTP response.
    let deliveryNote: string | undefined;
    if (result.apiKey && result.customerEmail && result.keyPrefix && result.planCode && result.creditsGranted) {
      const delivery = await dispatchApiKeyDelivery(
        {
          eventId: result.eventId,
          customerEmail: result.customerEmail,
          apiKey: result.apiKey,
          keyPrefix: result.keyPrefix,
          planCode: result.planCode,
          creditsGranted: result.creditsGranted,
        },
        deliveryConfig,
        config.deliveryFetch,
      );
      store.updateDeliveryStatus(result.eventId, {
        status: delivery.status,
        provider: delivery.provider,
        lastError: delivery.lastError ?? null,
      });
      deliveryNote = delivery.note;

      if (delivery.status === 'failed') {
        sendJson(res, 502, {
          ok: false,
          error: 'delivery_failed',
          message: 'API key delivery failed; webhook should be retried.',
          eventType: result.eventType,
          keyPrefix: result.keyPrefix,
        });
        return { keyPrefix: result.keyPrefix, note: deliveryNote };
      }
    }

    sendJson(res, 200, {
      ok: true,
      idempotent: result.idempotent,
      eventType: result.eventType,
      action: result.action,
      keyPrefix: result.keyPrefix,
      creditsRemaining: result.creditsRemaining,
    });
    return { keyPrefix: result.keyPrefix, note: deliveryNote ?? result.action };
  }

  async function handleCreemWebhook(req: IncomingMessage, res: ServerResponse): Promise<{ keyPrefix?: string | null; note?: string }> {
    let rawBody: Buffer;
    try {
      rawBody = await readRawBody(req, WEBHOOK_MAX_BODY_BYTES);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: 'payload_too_large', message: err.message });
        return { note: 'webhook_too_large' };
      }
      throw err;
    }

    const sigHeader = typeof req.headers['creem-signature'] === 'string'
      ? req.headers['creem-signature']
      : undefined;

    if (!verifyCreemSignature(rawBody, sigHeader, webhookSecret)) {
      sendJson(res, 401, { error: 'invalid_signature', message: 'Missing or invalid creem-signature header' });
      return { note: 'webhook_bad_sig' };
    }

    let payload: unknown;
    try {
      payload = parseJsonBuffer(rawBody);
    } catch {
      sendJson(res, 400, { error: 'invalid_json', message: 'Webhook body must be valid JSON' });
      return {};
    }

    let event;
    try {
      event = parseCreemWebhookEvent(payload);
    } catch (err) {
      if (err instanceof CreemError) {
        sendJson(res, err.status, { error: err.code, message: err.message });
        return {};
      }
      throw err;
    }

    return finalizeBillingEvent(event, res);
  }

  async function handleMianbaoduoWebhook(req: IncomingMessage, res: ServerResponse): Promise<{ keyPrefix?: string | null; note?: string }> {
    const devKey = mianbaoduoConfig.devKey?.trim() ?? '';
    const hasSecret = mianbaoduoWebhookSecret.trim().length > 0;
    if (!hasSecret && !devKey) {
      sendJson(res, 503, { error: 'mianbaoduo_not_configured', message: 'MIANBAODUO_WEBHOOK_SECRET or MIANBAODUO_DEV_KEY is not configured' });
      return { note: 'mianbaoduo_not_configured' };
    }

    let rawBody: Buffer;
    try {
      rawBody = await readRawBody(req, WEBHOOK_MAX_BODY_BYTES);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: 'payload_too_large', message: err.message });
        return { note: 'mbd_too_large' };
      }
      throw err;
    }

    const signatureHeader =
      (typeof req.headers['x-mianbaoduo-signature'] === 'string' ? req.headers['x-mianbaoduo-signature'] : undefined) ??
      (typeof req.headers['x-webhook-signature'] === 'string' ? req.headers['x-webhook-signature'] : undefined);
    const tokenHeader = typeof req.headers['x-mianbaoduo-token'] === 'string'
      ? req.headers['x-mianbaoduo-token']
      : undefined;
    const authorizationHeader = typeof req.headers['authorization'] === 'string'
      ? req.headers['authorization']
      : undefined;

    const hasAuthHeader = Boolean(signatureHeader || tokenHeader || authorizationHeader);

    // Mode 1: Direct signed/token webhook (existing contract)
    if (hasAuthHeader || !devKey) {
      if (!hasSecret) {
        sendJson(res, 503, { error: 'mianbaoduo_not_configured', message: 'MIANBAODUO_WEBHOOK_SECRET is not configured' });
        return { note: 'mianbaoduo_not_configured' };
      }
      if (!verifyMianbaoduoAuth({
        rawBody,
        secret: mianbaoduoWebhookSecret,
        signatureHeader,
        tokenHeader,
        authorizationHeader,
      })) {
        sendJson(res, 401, { error: 'invalid_signature', message: 'Missing or invalid Mianbaoduo webhook secret/signature' });
        return { note: 'mbd_bad_auth' };
      }

      let payload: unknown;
      try {
        payload = parseJsonBuffer(rawBody);
      } catch {
        sendJson(res, 400, { error: 'invalid_json', message: 'Webhook body must be valid JSON' });
        return {};
      }

      let event: BillingEventInput;
      try {
        event = parseMianbaoduoWebhookEvent(payload);
      } catch (err) {
        if (err instanceof MianbaoduoError) {
          sendJson(res, err.status, { error: err.code, message: err.message });
          return { note: err.code };
        }
        throw err;
      }

      return finalizeBillingEvent(event, res);
    }

    // Mode 2: Official mbd.pub callback (unsigned POST) verified server-to-server via x.mbd.pub/api/order-detail
    let payload: unknown;
    try {
      payload = parseJsonBuffer(rawBody);
    } catch {
      sendJson(res, 400, { error: 'invalid_json', message: 'Webhook body must be valid JSON' });
      return {};
    }
    if (!isPlainObject(payload)) {
      sendJson(res, 400, { error: 'invalid_webhook_payload', message: 'Webhook body must be a JSON object' });
      return {};
    }

    const orderId = typeof payload['order_id'] === 'string' ? payload['order_id'].trim() : '';
    const outOrderId = typeof payload['out_order_id'] === 'string' ? payload['out_order_id'].trim() : '';
    const state = payload['state'];
    if (state !== undefined && Number(state) !== 1) {
      sendJson(res, 200, { ok: true, ignored: true, reason: 'order_not_paid' });
      return { note: 'mbd_ignored_unpaid' };
    }
    if (!orderId && !outOrderId) {
      sendJson(res, 400, { error: 'missing_order_id', message: 'Mianbaoduo callback missing order_id' });
      return { note: 'mbd_missing_order_id' };
    }

    try {
      const detail = await fetchMianbaoduoOrderDetail(
        { orderId: orderId || undefined, outOrderId: outOrderId || undefined, devKey },
        config.mianbaoduoFetch,
      );
      const pending = outOrderId ? store.getPendingCnOrder(outOrderId) : null;
      if (!pending) {
        sendJson(res, 200, { ok: true, status: 'awaiting_claim', orderId: detail.orderid });
        return { note: 'mbd_awaiting_claim' };
      }
      const event = buildBillingEventFromVerifiedMianbaoduoOrder(detail, pending.customerEmail, mianbaoduoConfig);
      return finalizeBillingEvent(event, res);
    } catch (err) {
      if (err instanceof MianbaoduoError) {
        sendJson(res, err.status, { error: err.code, message: err.message });
        return { note: err.code };
      }
      throw err;
    }
  }

  async function handleCnCheckout(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const ip = getClientIp(req, trustProxy);
    const limit = checkCheckoutLimit(ip, now().getTime());
    if (!limit.allowed) {
      sendJson(res, 429, { error: 'rate_limit_exceeded', message: 'Checkout rate limit reached. Try again shortly.' }, {
        'Retry-After': String(limit.retryAfterSec),
      });
      return;
    }

    let payload: unknown;
    try {
      const rawBody = await readRawBody(req, JSON_MAX_BODY_BYTES);
      payload = parseJsonBuffer(rawBody);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: 'payload_too_large', message: err.message });
        return;
      }
      sendJson(res, 400, { error: 'invalid_json', message: 'Request body must be valid JSON' });
      return;
    }

    if (!isPlainObject(payload)) {
      sendJson(res, 400, { error: 'invalid_request', message: 'Request body must be a JSON object' });
      return;
    }

    const rawSku = typeof payload['sku'] === 'string' ? payload['sku'].trim().toLowerCase() : '';
    if (rawSku !== 'cn_starter_5k' && rawSku !== 'cn_pro_25k') {
      sendJson(res, 400, { error: 'invalid_sku', message: 'sku must be cn_starter_5k or cn_pro_25k' });
      return;
    }
    const sku: MianbaoduoSkuCode = rawSku;

    const email = typeof payload['email'] === 'string' ? payload['email'].trim().toLowerCase() : '';
    if (!email || !EMAIL_RE.test(email) || email.length > 254) {
      sendJson(res, 400, { error: 'invalid_email', message: 'A valid email address is required for API key delivery' });
      return;
    }

    const urlKey = getUrlKeyForMianbaoduoSku(sku, mianbaoduoConfig);
    if (!urlKey) {
      sendJson(res, 503, { error: 'cn_product_not_configured', message: `Mianbaoduo product URL key not configured for ${sku}` });
      return;
    }

    const pending = store.createPendingCnOrder(email, sku);
    sendJson(res, 200, {
      ok: true,
      sku,
      outOrderId: pending.outOrderId,
      checkoutUrl: buildMianbaoduoCheckoutUrl(urlKey, pending.outOrderId),
    });
  }

  async function handleCnClaim(req: IncomingMessage, res: ServerResponse): Promise<{ keyPrefix?: string | null; note?: string }> {
    const ip = getClientIp(req, trustProxy);
    const limit = checkCheckoutLimit(ip, now().getTime());
    if (!limit.allowed) {
      sendJson(res, 429, { error: 'rate_limit_exceeded', message: 'Claim rate limit reached. Try again shortly.' }, {
        'Retry-After': String(limit.retryAfterSec),
      });
      return { note: 'cn_claim_rate_limited' };
    }

    const devKey = mianbaoduoConfig.devKey?.trim() ?? '';
    if (!devKey) {
      sendJson(res, 503, { error: 'mianbaoduo_not_configured', message: 'MIANBAODUO_DEV_KEY is not configured' });
      return { note: 'mbd_not_configured' };
    }

    let payload: unknown;
    try {
      const rawBody = await readRawBody(req, JSON_MAX_BODY_BYTES);
      payload = parseJsonBuffer(rawBody);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: 'payload_too_large', message: err.message });
        return {};
      }
      sendJson(res, 400, { error: 'invalid_json', message: 'Request body must be valid JSON' });
      return {};
    }

    if (!isPlainObject(payload)) {
      sendJson(res, 400, { error: 'invalid_request', message: 'Request body must be a JSON object' });
      return {};
    }

    const orderId = typeof payload['orderId'] === 'string' ? payload['orderId'].trim() : '';
    const outOrderId = typeof payload['outOrderId'] === 'string' ? payload['outOrderId'].trim() : '';
    const rawEmail = typeof payload['email'] === 'string' ? payload['email'].trim().toLowerCase() : '';
    if (!orderId && !outOrderId) {
      sendJson(res, 400, { error: 'missing_order_id', message: 'Provide Mianbaoduo orderId or outOrderId' });
      return {};
    }

    const pending = outOrderId ? store.getPendingCnOrder(outOrderId) : null;
    const customerEmail = pending?.customerEmail || rawEmail;
    if (!customerEmail || !EMAIL_RE.test(customerEmail) || customerEmail.length > 254) {
      sendJson(res, 400, { error: 'invalid_email', message: 'A valid email address is required for API key delivery' });
      return {};
    }

    try {
      const detail = await fetchMianbaoduoOrderDetail(
        { orderId: orderId || undefined, outOrderId: outOrderId || undefined, devKey },
        config.mianbaoduoFetch,
      );
      const event = buildBillingEventFromVerifiedMianbaoduoOrder(detail, customerEmail, mianbaoduoConfig);
      return finalizeBillingEvent(event, res);
    } catch (err) {
      if (err instanceof MianbaoduoError) {
        sendJson(res, err.status, { error: err.code, message: err.message });
        return { note: err.code };
      }
      throw err;
    }
  }

  async function handleSheetsCalc(req: IncomingMessage, res: ServerResponse): Promise<{ keyPrefix?: string | null; note?: string }> {
    const ip = getClientIp(req, trustProxy);
    const limit = checkSheetsLimit(ip, now().getTime());
    if (!limit.allowed) {
      sendJson(res, 429, {
        ok: false,
        error: 'rate_limit_exceeded',
        cellMessage: 'Rate limit (20/min) - wait a moment and retry',
        message: 'Google Sheets endpoint rate limit reached (20 requests per minute per IP).',
      }, { 'Retry-After': String(limit.retryAfterSec) });
      return { note: 'sheets_rate_limited' };
    }

    let rawBody: Buffer;
    try {
      rawBody = await readRawBody(req, JSON_MAX_BODY_BYTES);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { ok: false, error: 'payload_too_large', message: err.message });
        return {};
      }
      throw err;
    }

    let parsedBody: unknown;
    try {
      parsedBody = parseJsonBuffer(rawBody);
    } catch {
      sendJson(res, 400, { ok: false, error: 'invalid_json', message: 'Request body must be valid JSON' });
      return {};
    }

    if (!isPlainObject(parsedBody)) {
      sendJson(res, 400, { ok: false, error: 'VALIDATION_ERROR', message: 'Request body must be a JSON object' });
      return {};
    }

    const bodyApiKey = typeof parsedBody['apiKey'] === 'string' && parsedBody['apiKey'].trim().length > 0
      ? parsedBody['apiKey'].trim()
      : null;
    const rawKey = bodyApiKey ?? extractApiKey(req);
    const email = typeof parsedBody['email'] === 'string' ? parsedBody['email'].trim().toLowerCase() : '';

    const normalizedInput: Record<string, unknown> = { ...parsedBody };
    delete normalizedInput['apiKey'];
    delete normalizedInput['email'];
    if (normalizedInput['uf'] !== undefined && normalizedInput['destinationUf'] === undefined) {
      normalizedInput['destinationUf'] = normalizedInput['uf'];
    }
    delete normalizedInput['uf'];
    const sanitized = sanitizeDemoInput(normalizedInput, demoDefaultUsdBrl);
    const validated = parseLandedCostRequest(sanitized);
    if (!validated.ok) {
      sendJson(res, 400, { ok: false, ...validated.error.toJSON(), cellMessage: validated.error.message });
      return { note: 'sheets_validation_error' };
    }

    let keyPrefix: string | null = null;
    let mode: 'api_key' | 'free_quota';
    let creditsRemaining: number | undefined;
    let callsUsed: number | undefined;
    let quotaLimit: number | undefined;
    let monthKey: string | undefined;

    if (rawKey) {
      const inspection = store.inspectApiKey(rawKey);
      if (!inspection.ok) {
        if (inspection.reason === 'revoked') {
          sendJson(res, 403, { ok: false, error: 'api_key_revoked', cellMessage: 'API key revoked' });
          return { keyPrefix: inspection.keyPrefix, note: 'sheets_revoked' };
        }
        sendJson(res, 401, { ok: false, error: 'invalid_api_key', cellMessage: 'Invalid API key' });
        return { note: 'sheets_invalid_key' };
      }
      const debit = store.consumeCredits(rawKey, 1, `sheets:${randomUUID()}`);
      if (!debit.ok) {
        if (debit.reason === 'insufficient_credits') {
          sendJson(res, 200, {
            ok: false,
            quotaReached: true,
            cellMessage: 'Credits exhausted - top up at https://br.acity.me/#pricing',
          });
          return { keyPrefix: debit.keyPrefix, note: 'sheets_no_credits' };
        }
        sendJson(res, 401, { ok: false, error: 'invalid_api_key', cellMessage: 'Invalid API key' });
        return { note: 'sheets_invalid_key' };
      }
      mode = 'api_key';
      keyPrefix = debit.keyPrefix;
      creditsRemaining = debit.creditsRemaining;
    } else if (email && EMAIL_RE.test(email) && email.length <= 254) {
      const quota = store.consumeSheetsFreeQuota(email, SHEETS_FREE_MONTHLY_LIMIT);
      if (!quota.allowed) {
        sendJson(res, 200, {
          ok: false,
          quotaReached: true,
          callsUsed: quota.callsUsed,
          limit: quota.limit,
          monthKey: quota.monthKey,
          cellMessage: SHEETS_QUOTA_MESSAGE,
        });
        return { note: 'sheets_quota_reached' };
      }
      mode = 'free_quota';
      callsUsed = quota.callsUsed;
      quotaLimit = quota.limit;
      monthKey = quota.monthKey;
    } else {
      sendJson(res, 401, {
        ok: false,
        error: 'auth_required',
        cellMessage: 'Set email (10 free/mo) or API key in menu',
        message: 'Provide a valid email (10 free calls/month) or apiKey.',
      });
      return { note: 'sheets_missing_auth' };
    }

    const evaluation = await evaluateBrazilTrade(sanitized, { http: config.http, now });
    const lc = evaluation.landedCost;
    const mp = lc.marketplaces[0] ?? null;
    const cliff = mp?.cliffWarnings?.[0] ?? null;
    const activeIcmsRatePct = lc.recommendedRegime === 'remessa_conforme' && lc.remessaConforme?.eligible
      ? lc.remessaConforme.icmsRatePct
      : lc.formalImport?.icmsRatePct ?? lc.stateReference.remessaConformeIcmsPct;
    const regimeShort = lc.recommendedRegime === 'remessa_conforme' ? 'RTS' : 'Formal';
    const summaryParts = [
      `$${lc.activeLandedCostUsd.toFixed(2)}`,
      `(R$${lc.activeLandedCostBrl.toFixed(2)})`,
      regimeShort,
      `ICMS ${activeIcmsRatePct}%`,
    ];
    if (mp && typeof mp.netMarginPct === 'number') {
      summaryParts.push(`Margin ${mp.netMarginPct.toFixed(1)}%`);
    }

    const headers: Record<string, string> = {};
    if (creditsRemaining !== undefined) {
      headers['X-Credits-Remaining'] = String(creditsRemaining);
      headers['X-Credits-Charged'] = '1';
    }

    sendJson(res, 200, {
      ok: true,
      mode,
      ...(creditsRemaining !== undefined ? { creditsRemaining } : {}),
      ...(callsUsed !== undefined ? { callsUsed, limit: quotaLimit, remaining: Math.max(0, (quotaLimit ?? SHEETS_FREE_MONTHLY_LIMIT) - callsUsed), monthKey } : {}),
      landedCostUsd: lc.activeLandedCostUsd,
      landedCostBrl: lc.activeLandedCostBrl,
      recommendedRegime: lc.recommendedRegime,
      activeIcmsRatePct,
      netMarginPct: mp?.netMarginPct ?? null,
      breakEvenBrl: mp?.breakEvenRetailPriceBrl ?? null,
      cliffStatus: cliff?.status ?? 'none',
      cliffAlert: cliff ? cliff.message : 'OK - No cliff triggered',
      summary: summaryParts.join(' | '),
      landedCost: lc,
    }, headers);

    return { keyPrefix, note: `sheets:${mode}` };
  }

  function handleAdminStats(req: IncomingMessage, res: ServerResponse): void {
    if (!adminToken) {
      sendJson(res, 404, { error: 'not_found', message: 'Not found' });
      return;
    }
    const provided = extractBearerToken(req);
    if (!provided || !safeTokenEquals(provided, adminToken)) {
      sendJson(res, 401, { error: 'unauthorized', message: 'Valid admin bearer token required' });
      return;
    }
    sendJson(res, 200, store.getStats());
  }

  const server = createServer((req, res) => {
    const startMs = Date.now();
    let method = 'UNKNOWN';
    let path = '/';

    void (async () => {
      let meta: { keyPrefix?: string | null; note?: string } = {};
      try {
        method = (req.method ?? 'GET').toUpperCase();
        const url = parseRequestUrl(req.url, req.headers.host);
        if (!url) {
          path = String(req.url ?? '').slice(0, 128);
          sendJson(res, 400, { error: 'invalid_url', message: 'Malformed request URL' });
          meta = { note: 'invalid_url' };
          return;
        }
        path = url.pathname;
        const isHead = method === 'HEAD';
        const isReadMethod = method === 'GET' || isHead;

        if (isPublicCorsPath(path)) {
          for (const [headerName, headerValue] of Object.entries(PUBLIC_CORS_HEADERS)) {
            res.setHeader(headerName, headerValue);
          }
          if (method === 'OPTIONS') {
            setSecurityHeaders(res);
            res.writeHead(204, { 'Access-Control-Max-Age': '86400' });
            res.end();
            meta = { note: 'cors_preflight' };
            return;
          }
        }

        if (isReadMethod && (path === '/' || path === '/pt' || path === '/cn')) {
          const locale = path === '/pt' ? 'pt' : path === '/cn' ? 'cn' : 'en';
          const shareCtx = parseShareContext(url.searchParams);
          const hasQuery = url.search.length > 0;
          const cnMianbaoduoEnabled = Boolean(
            mianbaoduoConfig.devKey?.trim() &&
            mianbaoduoConfig.urlKeyStarter?.trim() &&
            mianbaoduoConfig.urlKeyPro?.trim(),
          );
          const html = renderLocalizedLandingHtml(locale, shareCtx, { cnMianbaoduoEnabled });
          sendText(res, 200, 'text/html; charset=utf-8', html, {
            'cache-control': hasQuery ? 'public, max-age=60' : 'public, max-age=300',
          }, isHead);
        } else if (isReadMethod && (path === '/sheets' || path === '/pt/sheets' || path === '/cn/sheets')) {
          const langParam = url.searchParams.get('lang');
          const sheetsLocale = path === '/cn/sheets' || langParam === 'cn' || langParam === 'zh'
            ? 'cn'
            : path === '/pt/sheets' || langParam === 'pt'
              ? 'pt'
              : 'en';
          sendText(res, 200, 'text/html; charset=utf-8', sheetsHtmlByLocale[sheetsLocale], { 'cache-control': 'public, max-age=300' }, isHead);
        } else if (isReadMethod && path === '/robots.txt') {
          const base = resolvePublicBaseUrl(req, config.publicBaseUrl);
          sendText(res, 200, 'text/plain; charset=utf-8', renderRobotsTxt(base), { 'cache-control': 'public, max-age=3600' }, isHead);
        } else if (isReadMethod && path === '/sitemap.xml') {
          const base = resolvePublicBaseUrl(req, config.publicBaseUrl);
          const lastmod = now().toISOString().slice(0, 10);
          sendText(res, 200, 'application/xml; charset=utf-8', renderSitemapXml(base, lastmod), { 'cache-control': 'public, max-age=3600' }, isHead);
        } else if (isReadMethod && (path === '/llms.txt' || path === '/ai.txt')) {
          const base = resolvePublicBaseUrl(req, config.publicBaseUrl);
          sendText(res, 200, 'text/plain; charset=utf-8', renderLlmsTxt(base), { 'cache-control': 'public, max-age=300' }, isHead);
        } else if (isReadMethod && path === `/${indexNowKey}.txt`) {
          sendText(res, 200, 'text/plain; charset=utf-8', indexNowKey, { 'cache-control': 'public, max-age=86400' }, isHead);
        } else if (isReadMethod && path === '/favicon.ico') {
          const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#134e35"/><polygon points="16,5 28,16 16,27 4,16" fill="#eab308"/><circle cx="16" cy="16" r="4.5" fill="#134e35"/></svg>';
          sendText(res, 200, 'image/svg+xml', svg, { 'cache-control': 'public, max-age=86400' }, isHead);
        } else if (isReadMethod && path === '/mcp') {
          sendJson(
            res,
            405,
            { error: 'method_not_allowed', message: 'MCP Streamable HTTP endpoint accepts POST JSON-RPC 2.0 requests.' },
            { Allow: 'POST, OPTIONS' },
            isHead,
          );
        } else if (isReadMethod && path === '/openapi.json') {
          const base = resolvePublicBaseUrl(req, config.publicBaseUrl);
          sendJson(res, 200, renderOpenApiSpec(base), { 'cache-control': 'public, max-age=300' }, isHead);
        } else if (isReadMethod && (path === '/.well-known/agent-card.json' || path === '/.well-known/agent.json')) {
          const base = resolvePublicBaseUrl(req, config.publicBaseUrl);
          sendJson(res, 200, renderAgentCardJson(base), { 'cache-control': 'public, max-age=300' }, isHead);
        } else if (isReadMethod && (path === '/.well-known/mcp.json' || path === '/.well-known/mcp')) {
          const base = resolvePublicBaseUrl(req, config.publicBaseUrl);
          sendJson(res, 200, renderWellKnownMcpJson(base), { 'cache-control': 'public, max-age=300' }, isHead);
        } else if (isReadMethod && (path === '/.well-known/pricing' || path === '/.well-known/monetization')) {
          const base = resolvePublicBaseUrl(req, config.publicBaseUrl);
          sendJson(res, 200, renderWellKnownPricingJson(base), { 'cache-control': 'public, max-age=300' }, isHead);
        } else if (
          isReadMethod &&
          glamaClaimToken &&
          (path === '/.well-known/glama.json' || path === '/mcp/.well-known/glama.json')
        ) {
          sendJson(
            res,
            200,
            {
              $schema: 'https://glama.ai/mcp/schemas/connector.json',
              claim: glamaClaimToken,
            },
            { 'cache-control': 'public, max-age=300' },
            isHead,
          );
        } else if (isReadMethod && path === '/v1/healthz') {
          const uptimeSec = Math.round((Date.now() - startedAtMs) / 1000);
          try {
            const dbOk = store.ping();
            sendJson(res, dbOk ? 200 : 503, {
              status: dbOk ? 'ok' : 'error',
              version: SERVICE_VERSION,
              dbOk,
              uptimeSec,
            }, {}, isHead);
          } catch {
            sendJson(res, 503, {
              status: 'error',
              version: SERVICE_VERSION,
              dbOk: false,
              uptimeSec,
            }, {}, isHead);
          }
        } else if (method === 'GET' && path === '/v1/admin/stats') {
          handleAdminStats(req, res);
        } else if (method === 'POST' && path === '/v1/demo/landed-cost') {
          await handleDemo(req, res);
        } else if (method === 'POST' && path === '/v1/sheets/calc') {
          meta = await handleSheetsCalc(req, res);
        } else if (method === 'POST' && path === '/v1/landed-cost') {
          meta = await handleLandedCost(req, res);
        } else if (method === 'POST' && path === '/mcp') {
          meta = await handleMcp(req, res);
        } else if (method === 'POST' && path === '/v1/checkout') {
          await handleCheckout(req, res);
        } else if (method === 'POST' && path === '/v1/cn/checkout') {
          await handleCnCheckout(req, res);
        } else if (method === 'POST' && path === '/v1/cn/claim') {
          meta = await handleCnClaim(req, res);
        } else if (method === 'POST' && path === '/webhooks/creem') {
          meta = await handleCreemWebhook(req, res);
        } else if (method === 'POST' && path === '/webhooks/mianbaoduo') {
          meta = await handleMianbaoduoWebhook(req, res);
        } else {
          const seoBase = resolvePublicBaseUrl(req, config.publicBaseUrl);
          const seoHtml = isReadMethod ? renderSeoPageHtml(path, seoBase, demoDefaultUsdBrl) : null;
          if (seoHtml !== null) {
            if (!isHead) {
              try {
                store.recordSeoPageView(path, now().toISOString().slice(0, 10));
              } catch {
                // Keep SEO page rendering resilient if stats write fails.
              }
            }
            sendText(res, 200, 'text/html; charset=utf-8', seoHtml, { 'cache-control': 'public, max-age=600' }, isHead);
          } else {
            sendJson(res, 404, { error: 'not_found', message: `No route for ${method} ${path}` }, {}, isHead);
          }
        }
      } catch (err) {
        if (err instanceof ValidationError) {
          if (!res.headersSent) sendJson(res, 400, err.toJSON());
        } else if (!res.headersSent) {
          sendJson(res, 500, { error: 'internal_error', message: 'Internal server error' });
          meta = { note: err instanceof Error ? err.name : 'error' };
        }
      } finally {
        try {
          log({
            method,
            path,
            status: res.statusCode,
            durationMs: Date.now() - startMs,
            keyPrefix: meta.keyPrefix ?? null,
            note: meta.note,
          });
        } catch {
          // Never let logger errors crash the HTTP process.
        }
      }
    })();
  });

  return {
    server,
    store,
    close(): Promise<void> {
      return new Promise((resolve, reject) => {
        server.close(err => {
          try {
            store.close();
          } catch {
            // Already closed.
          }
          if (err) reject(err);
          else resolve();
        });
      });
    },
  };
}
