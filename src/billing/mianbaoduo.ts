import { createHmac, timingSafeEqual } from 'node:crypto';
import type { BillingEventInput } from './store.ts';
import type { PlanCode } from './plans.ts';

const HEX_SHA256_LOWER = /^[0-9a-f]{64}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type MianbaoduoSkuCode = 'cn_starter_5k' | 'cn_pro_25k';

export interface MianbaoduoProductMapping {
  sku: MianbaoduoSkuCode;
  planCode: PlanCode;
  eventType: 'checkout.completed' | 'subscription.paid';
  credits: number;
  priceCnyFen: number;
  labelZh: string;
}

export const MIANBAODUO_PRODUCTS: Readonly<Record<MianbaoduoSkuCode, MianbaoduoProductMapping>> = {
  cn_starter_5k: {
    sku: 'cn_starter_5k',
    planCode: 'starter_credits',
    eventType: 'checkout.completed',
    credits: 5000,
    priceCnyFen: 13900,
    labelZh: '5,000 次永久包 (¥139)',
  },
  cn_pro_25k: {
    sku: 'cn_pro_25k',
    planCode: 'pro_monthly',
    eventType: 'subscription.paid',
    credits: 25000,
    priceCnyFen: 34900,
    labelZh: '25,000 次月卡 (¥349)',
  },
};

export class MianbaoduoError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'MianbaoduoError';
    this.code = code;
    this.status = status;
  }
}

function safeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verifies a MianbaoduoPay webhook using constant-time comparison.
 * Accepts either:
 *   - HMAC-SHA256 hex digest of the raw request body (`x-mianbaoduo-signature` / `x-webhook-signature`)
 *   - Exact shared token (`x-mianbaoduo-token` / `Authorization: Bearer <secret>`)
 * Always fails closed when secret is unset or credentials are missing/invalid.
 */
export function verifyMianbaoduoAuth(params: {
  rawBody: Buffer;
  secret: string;
  signatureHeader?: string;
  tokenHeader?: string;
  authorizationHeader?: string;
}): boolean {
  const secret = params.secret.trim();
  if (!secret) return false;

  if (typeof params.signatureHeader === 'string' && params.signatureHeader.trim().length > 0) {
    const provided = params.signatureHeader.trim();
    if (!HEX_SHA256_LOWER.test(provided)) return false;
    const expected = createHmac('sha256', secret).update(params.rawBody).digest('hex');
    return safeEqualUtf8(provided, expected);
  }

  if (typeof params.tokenHeader === 'string' && params.tokenHeader.trim().length > 0) {
    return safeEqualUtf8(params.tokenHeader.trim(), secret);
  }

  if (typeof params.authorizationHeader === 'string') {
    const match = /^Bearer\s+(\S+)$/i.exec(params.authorizationHeader.trim());
    if (match?.[1]) {
      return safeEqualUtf8(match[1].trim(), secret);
    }
  }

  return false;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readPositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  return null;
}

export function resolveMianbaoduoProduct(rawSku: string | null): MianbaoduoProductMapping | null {
  if (!rawSku) return null;
  const normalized = rawSku.trim().toLowerCase();
  if (normalized in MIANBAODUO_PRODUCTS) {
    return MIANBAODUO_PRODUCTS[normalized as MianbaoduoSkuCode];
  }
  return null;
}

/**
 * Maps a verified MianbaoduoPay RMB order payload into the unified idempotent BillingEventInput
 * consumed by `store.processBillingEvent` (SQLite WAL ledger + key minting + delivery outbox).
 */
export function parseMianbaoduoWebhookEvent(payload: unknown): BillingEventInput {
  const root = asRecord(payload);
  if (!root) {
    throw new MianbaoduoError('invalid_webhook_payload', 'Webhook payload must be a JSON object', 400);
  }

  const data = asRecord(root['data']) ?? root;
  const orderId =
    readString(data['order_id']) ??
    readString(data['orderId']) ??
    readString(data['out_trade_no']) ??
    readString(root['order_id']) ??
    readString(data['id']);

  if (!orderId) {
    throw new MianbaoduoError('missing_order_id', 'Mianbaoduo webhook missing order_id', 400);
  }

  const rawSku =
    readString(data['product_code']) ??
    readString(data['sku']) ??
    readString(data['plan_code']) ??
    readString(data['planCode']) ??
    readString(data['product_id']) ??
    readString(root['product_code']) ??
    readString(root['sku']);

  const product = resolveMianbaoduoProduct(rawSku);
  if (!product) {
    throw new MianbaoduoError(
      'unknown_product',
      `Unsupported Mianbaoduo SKU: ${rawSku ?? '(empty)'}. Expected cn_starter_5k or cn_pro_25k.`,
      400,
    );
  }

  const customerEmail = (
    readString(data['email']) ??
    readString(data['customer_email']) ??
    readString(data['buyer_email']) ??
    readString(root['email']) ??
    ''
  ).toLowerCase();

  if (!customerEmail || !EMAIL_RE.test(customerEmail) || customerEmail.length > 254) {
    throw new MianbaoduoError('invalid_customer_email', 'Valid customer email is required for key delivery', 400);
  }

  const amountFen =
    readPositiveInt(data['amount_cents']) ??
    readPositiveInt(data['amount_fen']) ??
    readPositiveInt(data['amount']) ??
    product.priceCnyFen;

  const eventId = `mbd:${orderId}`;
  const prefixedOrderId = `mbd:${orderId}`;

  return {
    eventId,
    eventType: product.eventType,
    customerEmail,
    planCode: product.planCode,
    orderId: prefixedOrderId,
    subscriptionId: product.eventType === 'subscription.paid' ? `mbd_sub:${orderId}` : null,
    transactionId: `mbd_tx:${orderId}`,
    amountCents: amountFen,
    orderAmountCents: amountFen,
    transactionAmountPaidCents: amountFen,
    currency: 'CNY',
  };
}

export interface MianbaoduoConfig {
  devKey?: string;
  urlKeyStarter?: string;
  urlKeyPro?: string;
}

export interface MianbaoduoOrderDetail {
  orderid: string;
  state: string;
  urlkey: string;
  orderamount: number;
  payway?: string;
  ordertime?: number;
}

const MBD_ORDER_DETAIL_URL = 'https://x.mbd.pub/api/order-detail';
const MBD_TIMEOUT_MS = 8_000;

export function getUrlKeyForMianbaoduoSku(sku: MianbaoduoSkuCode, config: MianbaoduoConfig): string | null {
  const raw = sku === 'cn_starter_5k' ? config.urlKeyStarter : config.urlKeyPro;
  const trimmed = raw?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

export function resolveMianbaoduoSkuByUrlKey(urlKey: string | null, config: MianbaoduoConfig): MianbaoduoProductMapping | null {
  if (!urlKey) return null;
  const trimmed = urlKey.trim();
  if (!trimmed) return null;
  if (config.urlKeyStarter?.trim() && trimmed === config.urlKeyStarter.trim()) {
    return MIANBAODUO_PRODUCTS.cn_starter_5k;
  }
  if (config.urlKeyPro?.trim() && trimmed === config.urlKeyPro.trim()) {
    return MIANBAODUO_PRODUCTS.cn_pro_25k;
  }
  return null;
}

export function buildMianbaoduoCheckoutUrl(urlKey: string, outOrderId: string): string {
  return `https://mbd.pub/o/bread/${encodeURIComponent(urlKey.trim())}?out_order_id=${encodeURIComponent(outOrderId.trim())}`;
}

/**
 * Verifies a Mianbaoduo order server-to-server via `GET https://x.mbd.pub/api/order-detail`
 * using the creator's `x-token` Developer Key. Prevents spoofing of unsigned MBD callbacks.
 */
export async function fetchMianbaoduoOrderDetail(
  params: { orderId?: string | null; outOrderId?: string | null; devKey: string },
  fetchImpl: typeof globalThis.fetch = globalThis.fetch,
): Promise<MianbaoduoOrderDetail> {
  const devKey = params.devKey.trim();
  if (!devKey) {
    throw new MianbaoduoError('mianbaoduo_not_configured', 'MIANBAODUO_DEV_KEY is not configured', 503);
  }

  const orderId = params.orderId?.trim() || '';
  const outOrderId = params.outOrderId?.trim() || '';
  if (!orderId && !outOrderId) {
    throw new MianbaoduoError('missing_order_id', 'Provide orderId or outOrderId', 400);
  }

  const query = orderId
    ? `order_id=${encodeURIComponent(orderId)}`
    : `out_order_id=${encodeURIComponent(outOrderId)}`;

  const res = await fetchImpl(`${MBD_ORDER_DETAIL_URL}?${query}`, {
    method: 'GET',
    headers: {
      'x-token': devKey,
      'user-agent': 'BrazilTradeIntel/1.0',
    },
    signal: AbortSignal.timeout(MBD_TIMEOUT_MS),
  });

  if (res.status === 403) {
    throw new MianbaoduoError('mianbaoduo_auth_failed', 'Mianbaoduo developer key rejected', 502);
  }
  if (res.status === 400 || res.status === 404) {
    let errMsg = 'Order not found on Mianbaoduo';
    try {
      const errBody = (await res.json()) as Record<string, unknown>;
      if (typeof errBody['error_info'] === 'string' && errBody['error_info']) {
        errMsg = errBody['error_info'];
      }
    } catch {
      // Ignore non-JSON error body.
    }
    throw new MianbaoduoError('order_not_found', errMsg, 404);
  }
  if (!res.ok) {
    throw new MianbaoduoError('mianbaoduo_upstream_error', `Mianbaoduo API HTTP ${res.status}`, 502);
  }

  const body = (await res.json()) as Record<string, unknown>;
  const code = Number(body['code']);
  if (code === 403) {
    throw new MianbaoduoError('mianbaoduo_auth_failed', 'Mianbaoduo developer key rejected', 502);
  }
  if (code !== 200) {
    throw new MianbaoduoError(
      'order_not_found',
      typeof body['error_info'] === 'string' && body['error_info'] ? body['error_info'] : 'Order not found on Mianbaoduo',
      404,
    );
  }

  const result = asRecord(body['result']);
  if (!result) {
    throw new MianbaoduoError('order_not_found', 'Empty Mianbaoduo order result', 404);
  }

  const resolvedOrderId = readString(result['orderid']) ?? orderId;
  const state = readString(result['state']) ?? '';
  const urlkey = readString(result['urlkey']) ?? '';
  const amountYuan = Number(result['orderamount']);

  if (!resolvedOrderId || !state || !urlkey || !Number.isFinite(amountYuan)) {
    throw new MianbaoduoError('invalid_upstream_order', 'Malformed Mianbaoduo order detail payload', 502);
  }

  return {
    orderid: resolvedOrderId,
    state,
    urlkey,
    orderamount: amountYuan,
    payway: readString(result['payway']) ?? undefined,
    ordertime: typeof result['ordertime'] === 'number' ? result['ordertime'] : undefined,
  };
}

/**
 * Converts a server-verified Mianbaoduo order detail into the unified idempotent BillingEventInput.
 */
export function buildBillingEventFromVerifiedMianbaoduoOrder(
  detail: MianbaoduoOrderDetail,
  customerEmail: string,
  config: MianbaoduoConfig,
): BillingEventInput {
  if (detail.state.toLowerCase() !== 'success') {
    throw new MianbaoduoError('order_not_paid', `Mianbaoduo order is not paid (state=${detail.state})`, 400);
  }

  const product = resolveMianbaoduoSkuByUrlKey(detail.urlkey, config);
  if (!product) {
    throw new MianbaoduoError('unknown_product', `Unrecognized Mianbaoduo urlkey: ${detail.urlkey}`, 400);
  }

  const normalizedEmail = customerEmail.trim().toLowerCase();
  if (!normalizedEmail || !EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 254) {
    throw new MianbaoduoError('invalid_customer_email', 'Valid customer email is required for key delivery', 400);
  }

  const paidFen = Math.round(detail.orderamount * 100);
  const minAcceptedFen = Math.floor(product.priceCnyFen * 0.95);
  if (paidFen < minAcceptedFen) {
    throw new MianbaoduoError('amount_mismatch', `Paid amount (${paidFen} fen) is below product price`, 400);
  }

  return {
    eventId: `mbd:${detail.orderid}`,
    eventType: product.eventType,
    customerEmail: normalizedEmail,
    planCode: product.planCode,
    orderId: `mbd:${detail.orderid}`,
    subscriptionId: product.eventType === 'subscription.paid' ? `mbd_sub:${detail.orderid}` : null,
    transactionId: `mbd_tx:${detail.orderid}`,
    amountCents: paidFen,
    orderAmountCents: paidFen,
    transactionAmountPaidCents: paidFen,
    currency: 'CNY',
  };
}
