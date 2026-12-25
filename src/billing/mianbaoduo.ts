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
