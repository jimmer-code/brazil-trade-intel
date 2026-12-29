import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import type { HttpClient } from './connectors/http.ts';
import { evaluateBrazilTrade } from './service.ts';
import { parseLandedCostRequest } from './tax-engine.ts';
import { BRAZIL_UF_CODES, ValidationError, type BrazilTradeEvaluation } from './types.ts';

export const PPE_EVENT_PRICES_USD = {
  'landed-cost-calculation': 0.004,
  'cep-routing': 0.001,
  'comex-trade-trend': 0.002,
  'anvisa-compliance-check': 0.002,
} as const;

export type PpeEventName = keyof typeof PPE_EVENT_PRICES_USD;

export interface PpeChargeItem {
  eventName: PpeEventName;
  count: number;
  unitPriceUsd: number;
  totalUsd: number;
}

export interface PpeChargeResult {
  eventName: PpeEventName;
  count: number;
  charged?: boolean;
}

export interface ItemizedPpeBilling {
  events: PpeChargeItem[];
  totalUsd: number;
}

export interface ApifyActorRuntime {
  init(): Promise<void>;
  getInput(): Promise<unknown>;
  charge(params: { eventName: PpeEventName; count?: number }): Promise<unknown>;
  pushData(item: unknown): Promise<void>;
  exit(exitCode?: number): Promise<void>;
}

export interface ApifyChargeRecord extends PpeChargeItem {
  source: 'batch' | 'standby_rest' | 'standby_mcp';
  timestamp: string;
}

export interface RunApifyActorOptions {
  mode?: 'auto' | 'batch' | 'standby';
  input?: unknown;
  simulate?: boolean;
  runtime?: ApifyActorRuntime;
  http?: HttpClient;
  now?: () => Date;
  port?: number;
  host?: string;
  env?: NodeJS.ProcessEnv;
}

export interface ApifyBatchItemError {
  ok: false;
  itemIndex: number;
  error: unknown;
}

export interface ApifyBatchRunResult {
  mode: 'batch';
  simulated: boolean;
  itemsProcessed: number;
  chargeLimitReached: boolean;
  errors: ApifyBatchItemError[];
  itemizedCharges: Record<PpeEventName, number>;
  totalChargedUsd: number;
  ledger: ApifyChargeRecord[];
  results: Array<BrazilTradeEvaluation & { ppeBilling: ItemizedPpeBilling }>;
}

export interface ApifyStandbyRunResult {
  mode: 'standby';
  simulated: boolean;
  host: string;
  port: number;
  server: Server;
  ledger: ApifyChargeRecord[];
  getTotals(): { itemizedCharges: Record<PpeEventName, number>; totalChargedUsd: number };
  close(): Promise<void>;
}

export type RunApifyActorResult = ApifyBatchRunResult | ApifyStandbyRunResult;

const JSON_MAX_BODY_BYTES = 64 * 1024;

function roundUsd(amount: number): number {
  return Math.round(amount * 1_000_000) / 1_000_000;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseRequestUrl(rawUrl: string | undefined, hostHeader?: string | undefined): URL | null {
  try {
    const candidate = rawUrl ?? '/';
    if (candidate.startsWith('//')) return null;
    const baseHost = typeof hostHeader === 'string' && /^[a-zA-Z0-9.:[\]-]+$/.test(hostHeader.trim())
      ? hostHeader.trim()
      : 'localhost';
    return new URL(candidate, `http://${baseHost}`);
  } catch {
    return null;
  }
}

/**
 * Resolves the Apify Standby listen port giving priority to ACTOR_WEB_SERVER_PORT.
 */
export function resolveStandbyPort(env: NodeJS.ProcessEnv, explicitPort?: number): number {
  if (explicitPort !== undefined) return explicitPort;
  const raw = env['ACTOR_WEB_SERVER_PORT'] || env['APIFY_ACTOR_STANDBY_PORT'] || env['PORT'];
  if (raw !== undefined && raw !== '') {
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535) {
      return parsed;
    }
  }
  return 4370;
}

/**
 * Applies optional Apify UI feature toggles (`includeComexTrend`, `includeAnvisaCheck`).
 * When explicitly `false`, removes the corresponding lookup key so it neither runs nor bills.
 */
export function prepareApifyItemInput(raw: unknown): Record<string, unknown> {
  if (!isPlainObject(raw)) {
    return {};
  }
  const copy: Record<string, unknown> = { ...raw };
  delete copy['items'];

  const includeComex = copy['includeComexTrend'];
  const includeAnvisa = copy['includeAnvisaCheck'];
  delete copy['includeComexTrend'];
  delete copy['includeAnvisaCheck'];

  if (includeComex === false) {
    delete copy['ncmChapter'];
  }
  if (includeAnvisa === false) {
    delete copy['productKeyword'];
  }
  return copy;
}

/**
 * Maps an executed `BrazilTradeEvaluation` to exact itemized PPE events.
 * Add-on events are billed ONLY when both requested and actually returned with status === 'ok'.
 */
export function computeItemizedPpeEvents(evaluation: BrazilTradeEvaluation): ItemizedPpeBilling {
  const events: PpeChargeItem[] = [
    {
      eventName: 'landed-cost-calculation',
      count: 1,
      unitPriceUsd: PPE_EVENT_PRICES_USD['landed-cost-calculation'],
      totalUsd: PPE_EVENT_PRICES_USD['landed-cost-calculation'],
    },
  ];

  if (evaluation.request.cep !== null && evaluation.routing !== null) {
    events.push({
      eventName: 'cep-routing',
      count: 1,
      unitPriceUsd: PPE_EVENT_PRICES_USD['cep-routing'],
      totalUsd: PPE_EVENT_PRICES_USD['cep-routing'],
    });
  }

  if (evaluation.request.ncmChapter !== null && evaluation.comexTrend?.status === 'ok') {
    events.push({
      eventName: 'comex-trade-trend',
      count: 1,
      unitPriceUsd: PPE_EVENT_PRICES_USD['comex-trade-trend'],
      totalUsd: PPE_EVENT_PRICES_USD['comex-trade-trend'],
    });
  }

  if (evaluation.request.productKeyword !== null && evaluation.anvisaBarrier?.status === 'ok') {
    events.push({
      eventName: 'anvisa-compliance-check',
      count: 1,
      unitPriceUsd: PPE_EVENT_PRICES_USD['anvisa-compliance-check'],
      totalUsd: PPE_EVENT_PRICES_USD['anvisa-compliance-check'],
    });
  }

  const totalUsd = roundUsd(events.reduce((sum, ev) => sum + ev.totalUsd, 0));
  return { events, totalUsd };
}

function emptyTotals(): Record<PpeEventName, number> {
  return {
    'landed-cost-calculation': 0,
    'cep-routing': 0,
    'comex-trade-trend': 0,
    'anvisa-compliance-check': 0,
  };
}

function createSimulatedRuntime(input: unknown): {
  runtime: ApifyActorRuntime;
  pushed: unknown[];
} {
  const pushed: unknown[] = [];
  const runtime: ApifyActorRuntime = {
    async init() {},
    async getInput() {
      return input;
    },
    async charge() {
      return { eventChargeLimitReached: false };
    },
    async pushData(item) {
      pushed.push(item);
    },
    async exit() {},
  };
  return { runtime, pushed };
}

async function loadApifyRuntimeOrThrow(): Promise<ApifyActorRuntime> {
  const modName = 'apify';
  let mod: {
    Actor?: {
      init(): Promise<void>;
      getInput(): Promise<unknown>;
      charge(params: { eventName: string; count?: number }): Promise<unknown>;
      pushData(item: unknown): Promise<void>;
      exit(exitCode?: number): Promise<void>;
    };
  };
  try {
    mod = (await import(modName)) as typeof mod;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Failed to load 'apify' SDK (${detail}). Set APIFY_SIMULATE=1 or pass simulate: true for local simulation.`,
    );
  }
  if (!mod.Actor) {
    throw new Error(
      "Loaded 'apify' module does not export Actor. Set APIFY_SIMULATE=1 or pass simulate: true for local simulation.",
    );
  }
  const Actor = mod.Actor;
  return {
    init: () => Actor.init(),
    getInput: () => Actor.getInput(),
    charge: params => Actor.charge(params),
    pushData: item => Actor.pushData(item),
    exit: exitCode => Actor.exit(exitCode),
  };
}

/**
 * Strips upstream enrichment triggers without injecting a fake usdBrlRate override.
 */
function stripUpstreamTriggers(raw: Record<string, unknown>): Record<string, unknown> {
  const copy = prepareApifyItemInput(raw);
  delete copy['ncmChapter'];
  delete copy['productKeyword'];
  delete copy['cep'];
  return copy;
}

const STANDBY_LANDED_COST_SCHEMA = {
  type: 'object',
  properties: {
    fobUsd: { type: 'number', minimum: 0.01 },
    freightUsd: { type: 'number', minimum: 0, default: 0 },
    insuranceUsd: { type: 'number', minimum: 0, default: 0 },
    unitCostBrl: { type: 'number', minimum: 0.01 },
    localFreightBrl: { type: 'number', minimum: 0, default: 0 },
    domesticTaxPct: { type: 'number', minimum: 0, maximum: 45, default: 6 },
    destinationUf: { type: 'string', enum: [...BRAZIL_UF_CODES] },
    originUf: { type: 'string', enum: [...BRAZIL_UF_CODES] },
    regime: { type: 'string', enum: ['remessa_conforme', 'formal_import', 'compare', 'domestic_brl'], default: 'compare' },
    usdBrlRate: { type: 'number', minimum: 1, maximum: 20 },
    channel: { type: 'string', enum: ['tiktok_shop_br', 'mercadolivre', 'shopee_br', 'amazon_br'] },
    retailPriceBrl: { type: 'number', minimum: 0.01 },
    targetMarginPct: { type: 'number', minimum: 0, exclusiveMaximum: 95 },
  },
};

const STANDBY_MCP_TOOLS = [
  {
    name: 'calculate_brazil_landed_cost',
    description: '2026 Brazil landed-cost calculator (Lei 15.502/2026 Remessa Conforme vs. formal import, 27-UF ICMS/DIFAL, and 4 marketplace fee cliffs). Uses cached live BCB PTAX FX unless usdBrlRate is supplied. PPE: $0.004/call.',
    inputSchema: STANDBY_LANDED_COST_SCHEMA,
  },
  {
    name: 'get_brazil_trade_intel',
    description: 'Full Brazil trade intel: landed cost ($0.004) plus optional CEP routing (+$0.001), MDIC Comex Stat NCM trend (+$0.002), and ANVISA barrier check (+$0.002). Add-ons charged only on success.',
    inputSchema: {
      ...STANDBY_LANDED_COST_SCHEMA,
      properties: {
        ...STANDBY_LANDED_COST_SCHEMA.properties,
        cep: { type: 'string', pattern: '^\\d{5}-?\\d{3}$' },
        ncmChapter: { type: 'string', pattern: '^\\d{4}$' },
        productKeyword: { type: 'string', minLength: 2, maxLength: 80 },
        includeComexTrend: { type: 'boolean', default: true },
        includeAnvisaCheck: { type: 'boolean', default: true },
      },
    },
  },
];

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let failed = false;
    req.on('data', (chunk: Buffer) => {
      if (failed) return;
      total += chunk.length;
      if (total > JSON_MAX_BODY_BYTES) {
        failed = true;
        req.resume();
        reject(new Error('payload_too_large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (failed) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks, total).toString('utf8')) as unknown);
      } catch {
        reject(new Error('invalid_json'));
      }
    });
    req.on('error', err => reject(err));
  });
}

function buildActualBilling(
  requested: ItemizedPpeBilling,
  chargedEvents: PpeChargeItem[],
): ItemizedPpeBilling {
  if (chargedEvents.length === requested.events.length && chargedEvents.every((ev, i) => ev.count === requested.events[i]?.count)) {
    return requested;
  }
  return {
    events: chargedEvents,
    totalUsd: roundUsd(chargedEvents.reduce((sum, ev) => sum + ev.totalUsd, 0)),
  };
}

async function chargeItemized(
  runtime: ApifyActorRuntime,
  billing: ItemizedPpeBilling,
  ledger: ApifyChargeRecord[],
  source: ApifyChargeRecord['source'],
  now: () => Date,
): Promise<{ limitReached: boolean; chargedEvents: PpeChargeItem[] }> {
  const ts = now().toISOString();
  const chargedEvents: PpeChargeItem[] = [];
  for (const ev of billing.events) {
    const chargeRes = (await runtime.charge({ eventName: ev.eventName, count: ev.count })) as
      | { chargedCount?: number; eventChargeLimitReached?: boolean }
      | null
      | undefined;
    const eventLimitReached = chargeRes?.eventChargeLimitReached === true;
    const chargedCount =
      typeof chargeRes?.chargedCount === 'number' && Number.isFinite(chargeRes.chargedCount)
        ? Math.max(0, chargeRes.chargedCount)
        : eventLimitReached
          ? 0
          : ev.count;
    if (chargedCount > 0) {
      const chargedItem: PpeChargeItem = {
        ...ev,
        count: chargedCount,
        totalUsd: roundUsd(ev.unitPriceUsd * chargedCount),
      };
      ledger.push({
        ...chargedItem,
        source,
        timestamp: ts,
      });
      chargedEvents.push(chargedItem);
    }
    if (eventLimitReached) {
      return { limitReached: true, chargedEvents };
    }
  }
  return { limitReached: false, chargedEvents };
}

function summarizeLedger(ledger: readonly ApifyChargeRecord[]): {
  itemizedCharges: Record<PpeEventName, number>;
  totalChargedUsd: number;
} {
  const itemizedCharges = emptyTotals();
  let total = 0;
  for (const entry of ledger) {
    itemizedCharges[entry.eventName] += entry.count;
    total += entry.totalUsd;
  }
  return {
    itemizedCharges,
    totalChargedUsd: roundUsd(total),
  };
}

function buildBillingHeaders(billing: ItemizedPpeBilling): Record<string, string> {
  return {
    'X-PPE-Events': billing.events.map(e => `${e.eventName}:${e.count}`).join(','),
    'X-PPE-Total-Usd': billing.totalUsd.toFixed(3),
  };
}

export async function runApifyActor(options: RunApifyActorOptions = {}): Promise<RunApifyActorResult> {
  const env = options.env ?? process.env;
  const now = options.now ?? (() => new Date());
  const forceSimulate = options.simulate ?? env['APIFY_SIMULATE'] === '1';

  let runtime: ApifyActorRuntime;
  let simulated = false;

  if (options.runtime) {
    runtime = options.runtime;
    simulated = forceSimulate;
  } else if (forceSimulate) {
    runtime = createSimulatedRuntime(options.input).runtime;
    simulated = true;
  } else {
    runtime = await loadApifyRuntimeOrThrow();
  }

  await runtime.init();

  const resolvedMode = options.mode && options.mode !== 'auto'
    ? options.mode
    : env['APIFY_META_ORIGIN'] === 'STANDBY'
      ? 'standby'
      : 'batch';

  const ledger: ApifyChargeRecord[] = [];

  if (resolvedMode === 'standby') {
    const host = options.host ?? (simulated ? '127.0.0.1' : '0.0.0.0');
    const port = resolveStandbyPort(env, options.port);

    const server = createServer((req, res) => {
      void (async () => {
        try {
          const method = (req.method ?? 'GET').toUpperCase();
          const url = parseRequestUrl(req.url, req.headers.host);
          if (!url) {
            sendJson(res, 400, { error: 'invalid_url', message: 'Malformed request URL' });
            return;
          }

          // Apify Standby readiness probe sends GET / with x-apify-container-server-readiness-probe.
          if (method === 'GET' && (url.pathname === '/' || url.pathname === '/v1/healthz')) {
            sendJson(res, 200, {
              ok: true,
              service: 'brazil-trade-intel',
              mode: 'standby',
              simulated,
              ppeEvents: PPE_EVENT_PRICES_USD,
            });
            return;
          }

          if (method === 'POST' && url.pathname === '/v1/landed-cost') {
            const raw = await readJsonBody(req);
            const prepared = prepareApifyItemInput(raw);
            const validated = parseLandedCostRequest(prepared);
            if (!validated.ok) {
              sendJson(res, 400, validated.error.toJSON());
              return;
            }
            const evaluation = await evaluateBrazilTrade(prepared, { http: options.http, now });
            const ppeBilling = computeItemizedPpeEvents(evaluation);
            const chargeOutcome = await chargeItemized(runtime, ppeBilling, ledger, 'standby_rest', now);
            if (chargeOutcome.chargedEvents.length === 0 && chargeOutcome.limitReached) {
              sendJson(res, 402, {
                error: 'charge_limit_reached',
                message: 'Apify pay-per-event charge limit reached.',
              });
              return;
            }
            const actualBilling = buildActualBilling(ppeBilling, chargeOutcome.chargedEvents);
            sendJson(res, 200, { ...evaluation, ppeBilling: actualBilling }, buildBillingHeaders(actualBilling));
            return;
          }

          if (method === 'POST' && url.pathname === '/mcp') {
            const payload = await readJsonBody(req);
            if (!isPlainObject(payload) || payload['jsonrpc'] !== '2.0' || typeof payload['method'] !== 'string') {
              sendJson(res, 400, {
                jsonrpc: '2.0',
                id: null,
                error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
              });
              return;
            }
            const id = (typeof payload['id'] === 'string' || typeof payload['id'] === 'number' || payload['id'] === null)
              ? payload['id']
              : null;
            const rpcMethod = payload['method'];

            if (rpcMethod === 'initialize') {
              sendJson(res, 200, {
                jsonrpc: '2.0',
                id,
                result: {
                  protocolVersion: '2025-03-26',
                  capabilities: { tools: {} },
                  serverInfo: { name: 'brazil-trade-intel-apify', version: '0.1.0' },
                },
              });
              return;
            }

            if (rpcMethod === 'notifications/initialized') {
              res.writeHead(204);
              res.end();
              return;
            }

            if (rpcMethod === 'ping') {
              sendJson(res, 200, { jsonrpc: '2.0', id, result: {} });
              return;
            }

            if (rpcMethod === 'tools/list') {
              sendJson(res, 200, {
                jsonrpc: '2.0',
                id,
                result: { tools: STANDBY_MCP_TOOLS },
              });
              return;
            }

            if (rpcMethod === 'tools/call') {
              const params = isPlainObject(payload['params']) ? payload['params'] : null;
              const toolName = typeof params?.['name'] === 'string' ? params['name'] : '';
              const rawArgs = params?.['arguments'];

              if (toolName !== 'calculate_brazil_landed_cost' && toolName !== 'get_brazil_trade_intel') {
                sendJson(res, 400, {
                  jsonrpc: '2.0',
                  id,
                  error: { code: -32602, message: `Unknown tool: ${toolName || '(empty)'}` },
                });
                return;
              }
              if (!isPlainObject(rawArgs)) {
                sendJson(res, 400, {
                  jsonrpc: '2.0',
                  id,
                  error: { code: -32602, message: 'Tool arguments must be a JSON object' },
                });
                return;
              }

              const effectiveInput = toolName === 'calculate_brazil_landed_cost'
                ? stripUpstreamTriggers(rawArgs)
                : prepareApifyItemInput(rawArgs);

              const validated = parseLandedCostRequest(effectiveInput);
              if (!validated.ok) {
                sendJson(res, 400, {
                  jsonrpc: '2.0',
                  id,
                  error: { code: -32602, message: validated.error.message, data: validated.error.toJSON() },
                });
                return;
              }

              const evaluation = await evaluateBrazilTrade(effectiveInput, { http: options.http, now });
              const ppeBilling = computeItemizedPpeEvents(evaluation);
              const chargeOutcome = await chargeItemized(runtime, ppeBilling, ledger, 'standby_mcp', now);
              if (chargeOutcome.chargedEvents.length === 0 && chargeOutcome.limitReached) {
                sendJson(res, 402, {
                  jsonrpc: '2.0',
                  id,
                  error: { code: -32002, message: 'Apify pay-per-event charge limit reached.' },
                });
                return;
              }

              const actualBilling = buildActualBilling(ppeBilling, chargeOutcome.chargedEvents);
              const output = { ...evaluation, ppeBilling: actualBilling };
              sendJson(
                res,
                200,
                {
                  jsonrpc: '2.0',
                  id,
                  result: {
                    content: [{ type: 'text', text: JSON.stringify(output) }],
                    structuredContent: output,
                    isError: false,
                  },
                },
                buildBillingHeaders(actualBilling),
              );
              return;
            }

            sendJson(res, 404, {
              jsonrpc: '2.0',
              id,
              error: { code: -32601, message: `Method not found: ${rpcMethod}` },
            });
            return;
          }

          sendJson(res, 404, { error: 'not_found', message: `No route for ${method} ${url.pathname}` });
        } catch (err) {
          if (res.headersSent) return;
          if (err instanceof ValidationError) {
            sendJson(res, 400, err.toJSON());
          } else if (err instanceof Error && err.message === 'payload_too_large') {
            sendJson(res, 413, { error: 'payload_too_large' });
          } else if (err instanceof Error && err.message === 'invalid_json') {
            sendJson(res, 400, { error: 'invalid_json' });
          } else {
            sendJson(res, 500, { error: 'internal_error' });
          }
        }
      })();
    });

    await new Promise<void>((resolveListen, rejectListen) => {
      server.once('error', rejectListen);
      server.listen(port, host, () => {
        server.off('error', rejectListen);
        resolveListen();
      });
    });

    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;

    return {
      mode: 'standby',
      simulated,
      host,
      port: actualPort,
      server,
      ledger,
      getTotals: () => summarizeLedger(ledger),
      async close() {
        await new Promise<void>((resolveClose, rejectClose) => {
          server.close(err => (err ? rejectClose(err) : resolveClose()));
        });
        await runtime.exit(0);
      },
    };
  }

  // Batch / single Actor run mode
  const rawInput = options.input !== undefined ? options.input : await runtime.getInput();
  const rootObj = isPlainObject(rawInput) ? rawInput : {};
  const batchItems: unknown[] = Array.isArray(rootObj['items']) && rootObj['items'].length > 0
    ? rootObj['items']
    : [rawInput];

  const results: Array<BrazilTradeEvaluation & { ppeBilling: ItemizedPpeBilling }> = [];
  const errors: ApifyBatchItemError[] = [];
  let chargeLimitReached = false;

  for (let itemIndex = 0; itemIndex < batchItems.length; itemIndex++) {
    const rawItem = batchItems[itemIndex];
    try {
      const prepared = prepareApifyItemInput(rawItem);
      const evaluation = await evaluateBrazilTrade(prepared, { http: options.http, now });
      const ppeBilling = computeItemizedPpeEvents(evaluation);
      const chargeOutcome = await chargeItemized(runtime, ppeBilling, ledger, 'batch', now);
      if (chargeOutcome.chargedEvents.length === 0 && chargeOutcome.limitReached) {
        chargeLimitReached = true;
        break;
      }
      const actualBilling = buildActualBilling(ppeBilling, chargeOutcome.chargedEvents);
      const record = { ...evaluation, ppeBilling: actualBilling };
      await runtime.pushData(record);
      results.push(record);
      if (chargeOutcome.limitReached) {
        chargeLimitReached = true;
        break;
      }
    } catch (err) {
      const errorPayload = err instanceof ValidationError
        ? err.toJSON()
        : { message: err instanceof Error ? err.message : String(err) };
      const errRecord: ApifyBatchItemError = { ok: false, itemIndex, error: errorPayload };
      errors.push(errRecord);
      await runtime.pushData(errRecord);
    }
  }

  await runtime.exit(0);
  const { itemizedCharges, totalChargedUsd } = summarizeLedger(ledger);

  return {
    mode: 'batch',
    simulated,
    itemsProcessed: results.length,
    chargeLimitReached,
    errors,
    itemizedCharges,
    totalChargedUsd,
    ledger,
    results,
  };
}

function isMainModule(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return metaUrl === pathToFileURL(entry).href;
}

if (isMainModule(import.meta.url)) {
  runApifyActor().then(res => {
    if (res.mode === 'standby') {
      console.log(`brazil-trade-intel Apify Standby MCP listening on http://${res.host}:${res.port} (simulated=${res.simulated})`);
      const shutdown = () => {
        void res.close().then(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    } else {
      console.log(JSON.stringify({
        mode: res.mode,
        simulated: res.simulated,
        itemsProcessed: res.itemsProcessed,
        chargeLimitReached: res.chargeLimitReached,
        errorCount: res.errors.length,
        itemizedCharges: res.itemizedCharges,
        totalChargedUsd: res.totalChargedUsd,
      }));
    }
  }).catch(err => {
    console.error('Apify Actor run failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
