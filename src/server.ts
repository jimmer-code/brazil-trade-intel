import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  CreemError,
  createCreemCheckout,
  parseCreemWebhookEvent,
  verifyCreemSignature,
  type CreemConfig,
} from './billing/creem.ts';
import { dispatchApiKeyDelivery, type DeliveryConfig } from './billing/delivery.ts';
import { getPlanByCode, getProductIdForPlan } from './billing/plans.ts';
import { BillingError, createBillingStore, type BillingStore } from './billing/store.ts';
import type { HttpClient } from './connectors/http.ts';
import { evaluateBrazilTrade } from './service.ts';
import { DEFAULT_USD_BRL_FALLBACK, parseLandedCostRequest } from './tax-engine.ts';
import { BRAZIL_UF_CODES, ValidationError } from './types.ts';
import { renderLandingHtml, renderLlmsTxt, renderOpenApiSpec } from './web/landing.ts';

const WEBHOOK_MAX_BODY_BYTES = 256 * 1024;
const JSON_MAX_BODY_BYTES = 64 * 1024;
const DEMO_RATE_LIMIT_MAX = 15;
const DEMO_RATE_LIMIT_WINDOW_MS = 60_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
  delivery?: DeliveryConfig;
  publicBaseUrl?: string;
  env?: NodeJS.ProcessEnv;
  http?: HttpClient;
  creemFetch?: typeof globalThis.fetch;
  deliveryFetch?: typeof globalThis.fetch;
  now?: () => Date;
  trustProxy?: boolean;
  demoRateLimitMax?: number;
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

function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  setSecurityHeaders(res);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function sendText(
  res: ServerResponse,
  status: number,
  contentType: string,
  body: string,
  extraHeaders: Record<string, string> = {},
): void {
  setSecurityHeaders(res);
  res.writeHead(status, {
    'content-type': contentType,
    ...extraHeaders,
  });
  res.end(body);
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

  return function allow(ip: string, nowMs: number): { allowed: boolean; retryAfterSec: number } {
    const cutoff = nowMs - windowMs;
    const list = hits.get(ip) ?? [];
    const recent = list.filter(ts => ts > cutoff);

    if (recent.length >= maxRequests) {
      hits.set(ip, recent);
      const oldest = recent[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      return { allowed: false, retryAfterSec };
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

    return { allowed: true, retryAfterSec: 0 };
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
 * Strips scraper/lookup triggers so public demo and deterministic MCP calls never scrape external sites.
 */
function sanitizeDeterministicInput(
  raw: Record<string, unknown>,
  defaultUsdBrlRate: number,
): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...raw };
  delete copy['ncmChapter'];
  delete copy['productKeyword'];
  delete copy['cep'];
  copy['includeComexTrend'] = false;
  copy['includeAnvisaCheck'] = false;
  if (copy['usdBrlRate'] === undefined || copy['usdBrlRate'] === null) {
    copy['usdBrlRate'] = defaultUsdBrlRate;
  }
  return copy;
}

const LANDED_COST_INPUT_SCHEMA = {
  type: 'object',
  required: ['fobUsd'],
  properties: {
    fobUsd: { type: 'number', minimum: 0.01, description: 'FOB merchandise value in USD.' },
    freightUsd: { type: 'number', minimum: 0, default: 0, description: 'International freight in USD.' },
    insuranceUsd: { type: 'number', minimum: 0, default: 0, description: 'Insurance in USD.' },
    destinationUf: { type: 'string', enum: [...BRAZIL_UF_CODES], default: 'SP', description: '2-letter Brazilian UF.' },
    originUf: { type: 'string', enum: [...BRAZIL_UF_CODES], description: 'Optional domestic origin UF for DIFAL.' },
    regime: { type: 'string', enum: ['remessa_conforme', 'formal_import', 'compare'], default: 'compare' },
    usdBrlRate: { type: 'number', minimum: 1, maximum: 20, description: 'Optional USD/BRL FX override.' },
    channel: { type: 'string', enum: ['tiktok_shop_br', 'mercadolivre', 'shopee_br', 'amazon_br'] },
    retailPriceBrl: { type: 'number', minimum: 0.01 },
    targetMarginPct: { type: 'number', minimum: 0, exclusiveMaximum: 95 },
  },
};

const MCP_TOOLS = [
  {
    name: 'calculate_brazil_landed_cost',
    description: 'Deterministic 2026 Brazil landed-cost calculator (Remessa Conforme vs. formal import, 27-UF ICMS/DIFAL, and 4 marketplace fee cliffs). Costs 1 credit.',
    inputSchema: LANDED_COST_INPUT_SCHEMA,
  },
  {
    name: 'get_brazil_trade_intel',
    description: 'Full Brazil trade intelligence including landed cost plus optional live BCB PTAX FX, CEP-to-UF routing, MDIC Comex Stat NCM trend, and ANVISA cosmetics barrier check. Costs 1-5 credits depending on included connectors.',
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

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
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
  const webhookSecret = config.creemWebhookSecret ?? '';
  const trustProxy = config.trustProxy ?? false;
  const demoRateMax = config.demoRateLimitMax ?? DEMO_RATE_LIMIT_MAX;
  const demoDefaultUsdBrl = config.demoDefaultUsdBrlRate ?? DEFAULT_USD_BRL_FALLBACK;
  const checkDemoLimit = createSlidingWindowRateLimiter(demoRateMax, DEMO_RATE_LIMIT_WINDOW_MS);
  const startedAtMs = Date.now();
  const landingHtml = renderLandingHtml();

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

    // Check API key before hitting any upstream connectors.
    const inspection = store.inspectApiKey(rawKey);
    if (!inspection.ok) {
      if (inspection.reason === 'revoked') {
        sendJson(res, 403, { error: 'api_key_revoked', message: 'API key has been revoked' });
        return { keyPrefix: inspection.keyPrefix, note: 'revoked' };
      }
      sendJson(res, 401, { error: 'invalid_api_key', message: 'API key not recognized' });
      return { note: 'invalid_key' };
    }
    if (inspection.creditsRemaining < 1) {
      sendJson(res, 402, { error: 'insufficient_credits', message: 'API key has insufficient credits', creditsRemaining: 0 });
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

    const sanitized = sanitizeDeterministicInput(parsedBody, demoDefaultUsdBrl);
    const validated = parseLandedCostRequest(sanitized);
    if (!validated.ok) {
      sendJson(res, 400, validated.error.toJSON());
      return;
    }

    const evaluation = await evaluateBrazilTrade(sanitized, { http: config.http, now });
    sendJson(res, 200, {
      ...evaluation,
      demo: true,
      forcedFlags: {
        includeComexTrend: false,
        includeAnvisaCheck: false,
      },
      comexTrend: null,
      anvisaBarrier: null,
    });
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

    const id = (typeof payload['id'] === 'string' || typeof payload['id'] === 'number' || payload['id'] === null)
      ? payload['id']
      : null;
    const method = payload['method'];

    if (method === 'initialize') {
      sendJson(res, 200, {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: {
            name: 'brazil-trade-intel',
            version: '0.1.0',
          },
        },
      });
      return { note: 'mcp_initialize' };
    }

    if (method === 'notifications/initialized') {
      setSecurityHeaders(res);
      res.writeHead(204);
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
      if (!rawKey) {
        jsonRpcError(res, 401, id, -32001, 'Unauthorized: missing API key');
        return { note: 'mcp_missing_key' };
      }

      const params = isPlainObject(payload['params']) ? payload['params'] : null;
      const toolName = typeof params?.['name'] === 'string' ? params['name'] : '';
      const rawArgs = params?.['arguments'];

      if (toolName !== 'calculate_brazil_landed_cost' && toolName !== 'get_brazil_trade_intel') {
        jsonRpcError(res, 400, id, -32602, `Unknown tool: ${toolName || '(empty)'}`);
        return {};
      }

      if (!isPlainObject(rawArgs)) {
        jsonRpcError(res, 400, id, -32602, 'Tool arguments must be a JSON object');
        return {};
      }

      const effectiveInput = toolName === 'calculate_brazil_landed_cost'
        ? sanitizeDeterministicInput(rawArgs, demoDefaultUsdBrl)
        : rawArgs;

      // Validate arguments BEFORE debiting credits.
      const validated = parseLandedCostRequest(effectiveInput);
      if (!validated.ok) {
        jsonRpcError(res, 400, id, -32602, validated.error.message, validated.error.toJSON());
        return { note: 'mcp_validation_error' };
      }

      const inspection = store.inspectApiKey(rawKey);
      if (!inspection.ok) {
        if (inspection.reason === 'revoked') {
          jsonRpcError(res, 403, id, -32003, 'API key has been revoked');
          return { keyPrefix: inspection.keyPrefix, note: 'mcp_revoked' };
        }
        jsonRpcError(res, 401, id, -32001, 'Invalid API key');
        return { note: 'mcp_invalid_key' };
      }
      if (inspection.creditsRemaining < 1) {
        jsonRpcError(res, 402, id, -32002, 'Insufficient credits');
        return { keyPrefix: inspection.keyPrefix, note: 'mcp_insufficient_credits' };
      }

      const evaluation = await evaluateBrazilTrade(effectiveInput, { http: config.http, now });
      const debit = store.consumeCredits(rawKey, evaluation.billableEvents, `mcp:${toolName}:${randomUUID()}`);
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

    jsonRpcError(res, 404, id, -32601, `Method not found: ${method}`);
    return {};
  }

  async function handleCheckout(req: IncomingMessage, res: ServerResponse): Promise<void> {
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

    const defaultSuccessUrl = `${resolvePublicBaseUrl(req, config.publicBaseUrl)}/?checkout=success`;
    const successUrl = typeof payload['successUrl'] === 'string' && payload['successUrl'].trim().length > 0
      ? payload['successUrl'].trim()
      : defaultSuccessUrl;
    if (!isValidHttpUrl(successUrl)) {
      sendJson(res, 400, { error: 'invalid_success_url', message: 'successUrl must be a valid http/https URL' });
      return;
    }

    const productId = getProductIdForPlan(plan.code, env);
    if (!productId) {
      sendJson(res, 503, { error: 'product_not_configured', message: `Missing Creem product ID (${plan.envVar})` });
      return;
    }

    try {
      const session = await createCreemCheckout(
        { planCode: plan.code, productId, email, successUrl },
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

    // Dispatch minted key out-of-band; NEVER return plaintext apiKey in webhook HTTP response.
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
    }

    sendJson(res, 200, {
      ok: true,
      idempotent: result.idempotent,
      eventType: result.eventType,
      keyPrefix: result.keyPrefix,
      creditsRemaining: result.creditsRemaining,
    });
    return { keyPrefix: result.keyPrefix, note: deliveryNote ?? result.action };
  }

  const server = createServer((req, res) => {
    const startMs = Date.now();
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    const method = (req.method ?? 'GET').toUpperCase();

    void (async () => {
      let meta: { keyPrefix?: string | null; note?: string } = {};
      try {
        if (method === 'GET' && path === '/') {
          sendText(res, 200, 'text/html; charset=utf-8', landingHtml, { 'cache-control': 'public, max-age=300' });
        } else if (method === 'GET' && path === '/llms.txt') {
          const base = resolvePublicBaseUrl(req, config.publicBaseUrl);
          sendText(res, 200, 'text/plain; charset=utf-8', renderLlmsTxt(base), { 'cache-control': 'public, max-age=300' });
        } else if (method === 'GET' && path === '/openapi.json') {
          const base = resolvePublicBaseUrl(req, config.publicBaseUrl);
          sendJson(res, 200, renderOpenApiSpec(base), { 'cache-control': 'public, max-age=300' });
        } else if (method === 'GET' && path === '/v1/healthz') {
          try {
            const billing = store.getStats();
            sendJson(res, 200, {
              ok: true,
              dbOk: true,
              service: 'brazil-trade-intel',
              version: '0.1.0',
              uptimeSeconds: Math.round((Date.now() - startedAtMs) / 1000),
              billing,
            });
          } catch {
            sendJson(res, 503, {
              ok: false,
              dbOk: false,
              service: 'brazil-trade-intel',
              version: '0.1.0',
              uptimeSeconds: Math.round((Date.now() - startedAtMs) / 1000),
              error: 'database_unavailable',
            });
          }
        } else if (method === 'POST' && path === '/v1/demo/landed-cost') {
          await handleDemo(req, res);
        } else if (method === 'POST' && path === '/v1/landed-cost') {
          meta = await handleLandedCost(req, res);
        } else if (method === 'POST' && path === '/mcp') {
          meta = await handleMcp(req, res);
        } else if (method === 'POST' && path === '/v1/checkout') {
          await handleCheckout(req, res);
        } else if (method === 'POST' && path === '/webhooks/creem') {
          meta = await handleCreemWebhook(req, res);
        } else {
          sendJson(res, 404, { error: 'not_found', message: `No route for ${method} ${path}` });
        }
      } catch (err) {
        if (err instanceof ValidationError) {
          if (!res.headersSent) sendJson(res, 400, err.toJSON());
        } else if (!res.headersSent) {
          sendJson(res, 500, { error: 'internal_error', message: 'Internal server error' });
          meta = { note: err instanceof Error ? err.name : 'error' };
        }
      } finally {
        log({
          method,
          path,
          status: res.statusCode,
          durationMs: Date.now() - startMs,
          keyPrefix: meta.keyPrefix ?? null,
          note: meta.note,
        });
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
