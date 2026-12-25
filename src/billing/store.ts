import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolvePlan, type PlanCode, type PlanDefinition } from './plans.ts';

export type ApiKeyStatus = 'active' | 'revoked';
export type DeliveryStatus = 'pending' | 'delivered' | 'dry_run' | 'failed';

export class BillingError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'BillingError';
    this.code = code;
  }
}

export const PENDING_DELIVERY_STALE_MS = 30_000;

export interface BillingEventInput {
  eventId: string;
  eventType: string;
  customerEmail?: string | null;
  planCode?: string | null;
  productId?: string | null;
  orderId?: string | null;
  subscriptionId?: string | null;
  transactionId?: string | null;
  refundId?: string | null;
  amountCents?: number | null;
  orderAmountCents?: number | null;
  transactionAmountPaidCents?: number | null;
  refundAmountCents?: number | null;
  currency?: string | null;
}

export interface ProcessBillingEventResult {
  ok: true;
  idempotent: boolean;
  eventId: string;
  eventType: string;
  action:
    | 'minted'
    | 'topped_up'
    | 'revoked'
    | 'partially_refunded'
    | 'refunded_cycle'
    | 'ignored'
    | 'ignored_subscription_checkout'
    | 'synced'
    | 'redelivery_rotated'
    | 'delivery_in_progress'
    | 'duplicate';
  planCode: PlanCode | null;
  keyPrefix: string | null;
  creditsRemaining: number | null;
  creditsGranted: number | null;
  /** Returned ONLY once on key creation or failed/stale-pending delivery rotation. Never stored in SQLite. */
  apiKey?: string;
  customerEmail?: string | null;
}

export type ConsumeCreditsResult =
  | { ok: true; creditsRemaining: number; keyPrefix: string; planCode: PlanCode }
  | { ok: false; reason: 'invalid_key' }
  | { ok: false; reason: 'revoked'; keyPrefix: string }
  | { ok: false; reason: 'insufficient_credits'; creditsRemaining: number; keyPrefix: string };

export type InspectApiKeyResult =
  | { ok: true; status: 'active'; creditsRemaining: number; keyPrefix: string; planCode: PlanCode }
  | { ok: false; reason: 'invalid_key' }
  | { ok: false; reason: 'revoked'; keyPrefix: string };

export type ReissueKeyResult =
  | {
      ok: true;
      apiKey: string;
      keyPrefix: string;
      previousKeyPrefix: string;
      planCode: PlanCode;
      creditsRemaining: number;
    }
  | { ok: false; reason: 'not_found' | 'revoked' };

export interface SeoPageStat {
  path: string;
  views: number;
}

export interface BillingStats {
  activeKeys: number;
  revokedKeys: number;
  totalWebhookEvents: number;
  totalCreditsGranted: number;
  totalCreditsConsumed: number;
  pendingDeliveries: number;
  dbSizeBytes: number;
  seoTopPages: SeoPageStat[];
}

export interface SheetsQuotaResult {
  allowed: boolean;
  callsUsed: number;
  limit: number;
  monthKey: string;
}

export interface BillingStoreOptions {
  dbPath: string;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
}

interface ExistingWebhookRow {
  event_id: string;
  event_type: string;
  plan_code: string | null;
  creem_order_id: string | null;
  creem_subscription_id: string | null;
  outcome: string;
  key_prefix: string | null;
}

interface OutboxRow {
  event_id: string;
  api_key_id: number | null;
  key_prefix: string | null;
  status: DeliveryStatus;
  created_at: string;
}

interface ProcessedTxRow {
  transaction_id: string;
  event_id: string;
  key_hash: string;
  created_at: string;
}

interface ApiKeyRow {
  id: number;
  key_hash: string;
  key_prefix: string;
  customer_email: string;
  plan_code: string;
  credits_remaining: number;
  credits_granted: number;
  amount_cents: number | null;
  status: ApiKeyStatus;
  creem_order_id: string | null;
  creem_subscription_id: string | null;
}

export function hashApiKey(rawKey: string): string {
  return createHash('sha256').update(rawKey, 'utf8').digest('hex');
}

export function deriveKeyPrefix(rawKey: string): string {
  return rawKey.slice(0, 17);
}

export function maskApiKey(rawKeyOrPrefix: string): string {
  const prefix = rawKeyOrPrefix.length > 17 ? rawKeyOrPrefix.slice(0, 17) : rawKeyOrPrefix;
  return `${prefix}...`;
}

export function mintApiKey(): { rawKey: string; keyHash: string; keyPrefix: string } {
  const rawKey = `bti_live_${randomBytes(16).toString('hex')}`;
  return {
    rawKey,
    keyHash: hashApiKey(rawKey),
    keyPrefix: deriveKeyPrefix(rawKey),
  };
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  plan_code TEXT,
  creem_order_id TEXT,
  creem_subscription_id TEXT,
  amount_cents INTEGER,
  currency TEXT,
  outcome TEXT NOT NULL,
  key_prefix TEXT,
  received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  credits_remaining INTEGER NOT NULL CHECK (credits_remaining >= 0),
  credits_granted INTEGER NOT NULL CHECK (credits_granted >= 0),
  amount_cents INTEGER,
  status TEXT NOT NULL CHECK (status IN ('active', 'revoked')),
  creem_order_id TEXT,
  creem_subscription_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_api_keys_order_id ON api_keys(creem_order_id) WHERE creem_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_api_keys_subscription_id ON api_keys(creem_subscription_id) WHERE creem_subscription_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS revoked_orders (
  ref_key TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  event_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS processed_transactions (
  transaction_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credit_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  api_key_id INTEGER NOT NULL REFERENCES api_keys(id) ON DELETE RESTRICT,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  reason TEXT NOT NULL,
  ref_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_credit_ledger_key_id ON credit_ledger(api_key_id);

CREATE TABLE IF NOT EXISTS delivery_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL UNIQUE REFERENCES webhook_events(event_id) ON DELETE RESTRICT,
  api_key_id INTEGER REFERENCES api_keys(id) ON DELETE RESTRICT,
  key_prefix TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'delivered', 'dry_run', 'failed')),
  provider TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  delivered_at TEXT
);

CREATE TABLE IF NOT EXISTS processed_refunds (
  refund_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  order_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sheets_free_quota (
  email_hash TEXT NOT NULL,
  month_key TEXT NOT NULL,
  calls_used INTEGER NOT NULL CHECK (calls_used >= 0),
  PRIMARY KEY (email_hash, month_key)
);

CREATE TABLE IF NOT EXISTS pending_cn_orders (
  out_order_id TEXT PRIMARY KEY,
  customer_email TEXT NOT NULL,
  sku TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seo_daily_views (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, path)
);
`;

export interface PendingCnOrder {
  outOrderId: string;
  customerEmail: string;
  sku: string;
  createdAt: string;
}

export interface BillingStore {
  wouldMintOrRedeliver(event: BillingEventInput): boolean;
  processBillingEvent(event: BillingEventInput): ProcessBillingEventResult;
  updateDeliveryStatus(
    eventId: string,
    update: { status: DeliveryStatus; provider: string | null; lastError?: string | null },
  ): void;
  inspectApiKey(rawKey: string | undefined | null): InspectApiKeyResult;
  consumeCredits(rawKey: string | undefined | null, amount: number, refId?: string): ConsumeCreditsResult;
  consumeSheetsFreeQuota(email: string, monthlyLimit?: number): SheetsQuotaResult;
  createPendingCnOrder(customerEmail: string, sku: string): PendingCnOrder;
  getPendingCnOrder(outOrderId: string): PendingCnOrder | null;
  reissueKeyByOrderId(orderId: string): ReissueKeyResult;
  recordSeoPageView(path: string, day: string): void;
  ping(): boolean;
  getStats(): BillingStats;
  close(): void;
}

export function createBillingStore(options: BillingStoreOptions): BillingStore {
  const { dbPath } = options;
  const env = options.env ?? process.env;
  const now = options.now ?? (() => new Date());

  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA_SQL);

  // Safe migration guard for older databases created before amount_cents existed on api_keys.
  const cols = db.prepare('PRAGMA table_info(api_keys)').all() as Array<{ name: string }>;
  if (!cols.some(c => c.name === 'amount_cents')) {
    db.exec('ALTER TABLE api_keys ADD COLUMN amount_cents INTEGER;');
  }

  const selectEventStmt = db.prepare(
    'SELECT event_id, event_type, plan_code, creem_order_id, creem_subscription_id, outcome, key_prefix FROM webhook_events WHERE event_id = ?',
  );
  const insertEventStmt = db.prepare(`
    INSERT INTO webhook_events (
      event_id, event_type, plan_code, creem_order_id, creem_subscription_id,
      amount_cents, currency, outcome, key_prefix, received_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateEventKeyPrefixStmt = db.prepare(
    'UPDATE webhook_events SET key_prefix = ? WHERE event_id = ?',
  );
  const insertKeyStmt = db.prepare(`
    INSERT INTO api_keys (
      key_hash, key_prefix, customer_email, plan_code, credits_remaining,
      credits_granted, amount_cents, status, creem_order_id, creem_subscription_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)
  `);
  const insertRevokedKeyStmt = db.prepare(`
    INSERT INTO api_keys (
      key_hash, key_prefix, customer_email, plan_code, credits_remaining,
      credits_granted, amount_cents, status, creem_order_id, creem_subscription_id, created_at, updated_at, revoked_at
    ) VALUES (?, ?, ?, ?, 0, 0, ?, 'revoked', ?, ?, ?, ?, ?)
  `);
  const selectKeyByHashStmt = db.prepare('SELECT * FROM api_keys WHERE key_hash = ?');
  const selectKeyByIdStmt = db.prepare('SELECT * FROM api_keys WHERE id = ?');
  const selectActiveKeyBySubStmt = db.prepare(
    "SELECT * FROM api_keys WHERE creem_subscription_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1",
  );
  const selectLatestKeyByOrderStmt = db.prepare(
    'SELECT * FROM api_keys WHERE creem_order_id = ? ORDER BY id DESC LIMIT 1',
  );
  const topUpKeyStmt = db.prepare(`
    UPDATE api_keys
    SET credits_remaining = ?, credits_granted = ?, plan_code = ?, amount_cents = COALESCE(?, amount_cents), updated_at = ?
    WHERE id = ?
  `);
  const linkOrderOnKeyStmt = db.prepare(`
    UPDATE api_keys
    SET creem_order_id = COALESCE(creem_order_id, ?), amount_cents = COALESCE(amount_cents, ?), updated_at = ?
    WHERE id = ?
  `);
  const rotateKeyStmt = db.prepare(`
    UPDATE api_keys
    SET key_hash = ?, key_prefix = ?, updated_at = ?
    WHERE id = ?
  `);
  const decrementKeyStmt = db.prepare(`
    UPDATE api_keys
    SET credits_remaining = ?, updated_at = ?
    WHERE id = ?
  `);
  const revokeKeyStmt = db.prepare(`
    UPDATE api_keys
    SET status = 'revoked', credits_remaining = 0, updated_at = ?, revoked_at = ?
    WHERE id = ?
  `);
  const insertTombstoneStmt = db.prepare(`
    INSERT OR IGNORE INTO revoked_orders (ref_key, reason, event_id, created_at)
    VALUES (?, ?, ?, ?)
  `);
  const selectTombstoneStmt = db.prepare('SELECT ref_key, reason FROM revoked_orders WHERE ref_key = ?');
  const selectProcessedTxStmt = db.prepare(
    'SELECT transaction_id, event_id, key_hash, created_at FROM processed_transactions WHERE transaction_id = ?',
  );
  const insertProcessedTxStmt = db.prepare(`
    INSERT OR IGNORE INTO processed_transactions (transaction_id, event_id, key_hash, created_at)
    VALUES (?, ?, ?, ?)
  `);
  const updateProcessedTxHashStmt = db.prepare(
    'UPDATE processed_transactions SET key_hash = ? WHERE key_hash = ?',
  );
  const insertLedgerStmt = db.prepare(`
    INSERT INTO credit_ledger (api_key_id, delta, balance_after, reason, ref_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const selectOutboxStmt = db.prepare(
    'SELECT event_id, api_key_id, key_prefix, status, created_at FROM delivery_outbox WHERE event_id = ?',
  );
  const selectOutboxByApiKeyIdStmt = db.prepare(
    'SELECT event_id, api_key_id, key_prefix, status, created_at FROM delivery_outbox WHERE api_key_id = ? ORDER BY id DESC LIMIT 1',
  );
  const insertOutboxStmt = db.prepare(`
    INSERT INTO delivery_outbox (event_id, api_key_id, key_prefix, status, provider, attempts, last_error, created_at)
    VALUES (?, ?, ?, 'pending', NULL, 0, NULL, ?)
  `);
  const resetOutboxForRetryStmt = db.prepare(`
    UPDATE delivery_outbox
    SET key_prefix = ?, status = 'pending', created_at = ?
    WHERE event_id = ?
  `);
  const updateOutboxStmt = db.prepare(`
    UPDATE delivery_outbox
    SET status = ?, provider = ?, attempts = attempts + 1, last_error = ?, delivered_at = ?
    WHERE event_id = ?
  `);
  const resolveOutboxForApiKeyStmt = db.prepare(`
    UPDATE delivery_outbox
    SET status = 'delivered', provider = ?, last_error = ?, delivered_at = ?
    WHERE api_key_id = ? AND status IN ('pending', 'failed')
  `);
  const selectProcessedRefundStmt = db.prepare(
    'SELECT refund_id, event_id, order_id, created_at FROM processed_refunds WHERE refund_id = ?',
  );
  const insertProcessedRefundStmt = db.prepare(`
    INSERT OR IGNORE INTO processed_refunds (refund_id, event_id, order_id, created_at)
    VALUES (?, ?, ?, ?)
  `);
  const selectSheetsQuotaStmt = db.prepare(
    'SELECT calls_used FROM sheets_free_quota WHERE email_hash = ? AND month_key = ?',
  );
  const upsertSheetsQuotaStmt = db.prepare(`
    INSERT INTO sheets_free_quota (email_hash, month_key, calls_used)
    VALUES (?, ?, 1)
    ON CONFLICT (email_hash, month_key) DO UPDATE SET calls_used = calls_used + 1
  `);

  function runInImmediateTx<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failure when SQLite already rolled back.
      }
      throw err;
    }
  }

  function findLinkedSubIdsForOrder(orderId: string): string[] {
    const rows = db
      .prepare('SELECT DISTINCT creem_subscription_id FROM webhook_events WHERE creem_order_id = ? AND creem_subscription_id IS NOT NULL')
      .all(orderId) as Array<{ creem_subscription_id: string }>;
    return rows.map(r => r.creem_subscription_id);
  }

  function findLinkedOrderIdsForSub(subId: string): Array<{ orderId: string; amountCents: number | null }> {
    const rows = db
      .prepare('SELECT creem_order_id, amount_cents FROM webhook_events WHERE creem_subscription_id = ? AND creem_order_id IS NOT NULL ORDER BY received_at DESC')
      .all(subId) as Array<{ creem_order_id: string; amount_cents: number | null }>;
    return rows.map(r => ({ orderId: r.creem_order_id, amountCents: r.amount_cents }));
  }

  function isStalePendingOutbox(outbox: OutboxRow, nowMs: number): boolean {
    if (outbox.status !== 'pending') return false;
    const createdMs = Date.parse(outbox.created_at);
    if (!Number.isFinite(createdMs)) return true;
    return nowMs - createdMs >= PENDING_DELIVERY_STALE_MS;
  }

  function isRetryableOutbox(outbox: OutboxRow, nowMs: number): boolean {
    return outbox.status === 'failed' || isStalePendingOutbox(outbox, nowMs);
  }

  function rotateForRedelivery(
    outbox: OutboxRow,
    eventType: string,
    keyRow: ApiKeyRow,
    ts: string,
  ): ProcessBillingEventResult {
    const rotated = mintApiKey();
    rotateKeyStmt.run(rotated.keyHash, rotated.keyPrefix, ts, keyRow.id);
    updateProcessedTxHashStmt.run(rotated.keyHash, keyRow.key_hash);
    updateEventKeyPrefixStmt.run(rotated.keyPrefix, outbox.event_id);
    resetOutboxForRetryStmt.run(rotated.keyPrefix, ts, outbox.event_id);
    insertLedgerStmt.run(keyRow.id, 0, keyRow.credits_remaining, 'redelivery_key_rotation', outbox.event_id, ts);
    return {
      ok: true,
      idempotent: false,
      eventId: outbox.event_id,
      eventType,
      action: 'redelivery_rotated',
      planCode: keyRow.plan_code as PlanCode,
      keyPrefix: rotated.keyPrefix,
      creditsRemaining: Number(keyRow.credits_remaining),
      creditsGranted: Number(keyRow.credits_granted),
      apiKey: rotated.rawKey,
      customerEmail: keyRow.customer_email,
    };
  }

  function hasTombstone(
    orderId: string | null,
    subId: string | null,
    transactionId: string | null = null,
  ): boolean {
    if (orderId && selectTombstoneStmt.get(`order:${orderId}`)) return true;
    if (subId && selectTombstoneStmt.get(`sub:${subId}`)) return true;
    if (transactionId && selectTombstoneStmt.get(`tx:${transactionId}`)) return true;
    if (subId) {
      for (const linked of findLinkedOrderIdsForSub(subId)) {
        if (selectTombstoneStmt.get(`order:${linked.orderId}`)) return true;
      }
    }
    if (orderId) {
      for (const linkedSub of findLinkedSubIdsForOrder(orderId)) {
        if (selectTombstoneStmt.get(`sub:${linkedSub}`)) return true;
      }
    }
    return false;
  }

  function writeTombstones(
    orderId: string | null,
    subId: string | null,
    reason: string,
    eventId: string,
    ts: string,
    transactionId: string | null = null,
  ): void {
    if (orderId) insertTombstoneStmt.run(`order:${orderId}`, reason, eventId, ts);
    if (subId) insertTombstoneStmt.run(`sub:${subId}`, reason, eventId, ts);
    if (transactionId) insertTombstoneStmt.run(`tx:${transactionId}`, reason, eventId, ts);
  }

  function requirePlan(event: BillingEventInput): PlanDefinition {
    const plan = resolvePlan(
      { planCode: event.planCode ?? null, productId: event.productId ?? null },
      env,
    );
    if (!plan) {
      throw new BillingError(
        'unknown_plan',
        `Unable to resolve billing plan for event ${event.eventId} (planCode=${event.planCode ?? 'none'}, productId=${event.productId ?? 'none'})`,
      );
    }
    return plan;
  }

  function mintKeyForEvent(event: BillingEventInput, plan: PlanDefinition, ts: string): ProcessBillingEventResult {
    const email = (event.customerEmail ?? '').trim().toLowerCase();
    if (!email) {
      throw new BillingError('missing_customer_email', `Customer email is required for ${event.eventType}`);
    }

    const orderId = event.orderId?.trim() || null;
    const subId = event.subscriptionId?.trim() || null;
    const transactionId = event.transactionId?.trim() || null;
    let resolvedOrderId = orderId;
    let resolvedAmountCents = event.transactionAmountPaidCents ?? event.orderAmountCents ?? event.amountCents ?? plan.priceUsdCents;

    if (!resolvedOrderId && subId) {
      const linked = findLinkedOrderIdsForSub(subId);
      if (linked[0]) {
        resolvedOrderId = linked[0].orderId;
        if ((event.transactionAmountPaidCents ?? event.orderAmountCents ?? event.amountCents) === null && linked[0].amountCents !== null) {
          resolvedAmountCents = linked[0].amountCents;
        }
      }
    }

    // If an out-of-order refund or dispute arrived before checkout/paid, record immediately as revoked with 0 credits.
    if (hasTombstone(resolvedOrderId, subId, transactionId)) {
      const minted = mintApiKey();
      insertRevokedKeyStmt.run(
        minted.keyHash,
        minted.keyPrefix,
        email,
        plan.code,
        resolvedAmountCents,
        resolvedOrderId,
        subId,
        ts,
        ts,
        ts,
      );
      insertEventStmt.run(
        event.eventId,
        event.eventType,
        plan.code,
        resolvedOrderId,
        subId,
        resolvedAmountCents,
        event.currency ?? null,
        'revoked',
        minted.keyPrefix,
        ts,
      );
      if (transactionId) {
        insertProcessedTxStmt.run(transactionId, event.eventId, minted.keyHash, ts);
      }
      return {
        ok: true,
        idempotent: false,
        eventId: event.eventId,
        eventType: event.eventType,
        action: 'revoked',
        planCode: plan.code,
        keyPrefix: minted.keyPrefix,
        creditsRemaining: 0,
        creditsGranted: 0,
      };
    }

    const minted = mintApiKey();
    const keyResult = insertKeyStmt.run(
      minted.keyHash,
      minted.keyPrefix,
      email,
      plan.code,
      plan.credits,
      plan.credits,
      resolvedAmountCents,
      resolvedOrderId,
      subId,
      ts,
      ts,
    );
    const keyId = Number(keyResult.lastInsertRowid);

    insertEventStmt.run(
      event.eventId,
      event.eventType,
      plan.code,
      resolvedOrderId,
      subId,
      resolvedAmountCents,
      event.currency ?? null,
      'minted',
      minted.keyPrefix,
      ts,
    );

    if (transactionId) {
      insertProcessedTxStmt.run(transactionId, event.eventId, minted.keyHash, ts);
    }

    insertLedgerStmt.run(keyId, plan.credits, plan.credits, event.eventType, event.eventId, ts);
    insertOutboxStmt.run(event.eventId, keyId, minted.keyPrefix, ts);

    return {
      ok: true,
      idempotent: false,
      eventId: event.eventId,
      eventType: event.eventType,
      action: 'minted',
      planCode: plan.code,
      keyPrefix: minted.keyPrefix,
      creditsRemaining: plan.credits,
      creditsGranted: plan.credits,
      apiKey: minted.rawKey,
      customerEmail: email,
    };
  }

  function findKeysByRefs(orderId: string | null, subscriptionId: string | null): ApiKeyRow[] {
    const subIds = new Set<string>();
    const orderIds = new Set<string>();
    if (orderId) {
      orderIds.add(orderId);
      for (const linkedSub of findLinkedSubIdsForOrder(orderId)) subIds.add(linkedSub);
    }
    if (subscriptionId) {
      subIds.add(subscriptionId);
      for (const linkedOrder of findLinkedOrderIdsForSub(subscriptionId)) orderIds.add(linkedOrder.orderId);
    }

    const seenIds = new Set<number>();
    const results: ApiKeyRow[] = [];

    for (const oid of orderIds) {
      const rows = db.prepare('SELECT * FROM api_keys WHERE creem_order_id = ?').all(oid) as unknown as ApiKeyRow[];
      for (const r of rows) {
        if (!seenIds.has(r.id)) {
          seenIds.add(r.id);
          results.push(r);
        }
      }
    }
    for (const sid of subIds) {
      const rows = db.prepare('SELECT * FROM api_keys WHERE creem_subscription_id = ?').all(sid) as unknown as ApiKeyRow[];
      for (const r of rows) {
        if (!seenIds.has(r.id)) {
          seenIds.add(r.id);
          results.push(r);
        }
      }
    }

    return results;
  }

  function wouldMintOrRedeliver(event: BillingEventInput): boolean {
    const eventId = event.eventId?.trim();
    const eventType = event.eventType?.trim();
    if (!eventId || !eventType) return false;
    const nowMs = now().getTime();

    const existing = selectEventStmt.get(eventId) as ExistingWebhookRow | undefined;
    if (existing) {
      const outbox = selectOutboxStmt.get(eventId) as OutboxRow | undefined;
      if (outbox && isRetryableOutbox(outbox, nowMs) && outbox.api_key_id !== null) {
        const keyRow = selectKeyByIdStmt.get(outbox.api_key_id) as ApiKeyRow | undefined;
        return Boolean(keyRow && keyRow.status === 'active');
      }
      return false;
    }

    if (eventType === 'checkout.completed') {
      const plan = resolvePlan({ planCode: event.planCode ?? null, productId: event.productId ?? null }, env);
      if (!plan || plan.billing !== 'one_time') return false;
      const orderId = event.orderId?.trim() || null;
      if (orderId) {
        const existingOrderKey = selectLatestKeyByOrderStmt.get(orderId) as ApiKeyRow | undefined;
        if (existingOrderKey) {
          const outbox = selectOutboxByApiKeyIdStmt.get(existingOrderKey.id) as OutboxRow | undefined;
          return Boolean(outbox && isRetryableOutbox(outbox, nowMs) && existingOrderKey.status === 'active');
        }
      }
      return !hasTombstone(orderId, event.subscriptionId?.trim() || null, event.transactionId?.trim() || null);
    }

    if (eventType === 'subscription.paid') {
      const plan = resolvePlan({ planCode: event.planCode ?? null, productId: event.productId ?? null }, env);
      if (!plan) return false;
      const transactionId = event.transactionId?.trim() || null;
      if (transactionId) {
        const existingTx = selectProcessedTxStmt.get(transactionId) as ProcessedTxRow | undefined;
        if (existingTx) {
          const outbox = selectOutboxStmt.get(existingTx.event_id) as OutboxRow | undefined;
          if (outbox && isRetryableOutbox(outbox, nowMs) && outbox.api_key_id !== null) {
            const keyRow = selectKeyByIdStmt.get(outbox.api_key_id) as ApiKeyRow | undefined;
            return Boolean(keyRow && keyRow.status === 'active');
          }
          return false;
        }
      }
      const subId = event.subscriptionId?.trim() || null;
      const existingKey = subId ? (selectActiveKeyBySubStmt.get(subId) as ApiKeyRow | undefined) : undefined;
      if (existingKey) return false;
      return !hasTombstone(event.orderId?.trim() || null, subId, transactionId);
    }

    return false;
  }

  function handleDuplicateOutbox(
    eventId: string,
    eventType: string,
    existingPlanCode: string | null,
    existingKeyPrefix: string | null,
    outbox: OutboxRow | undefined,
    ts: string,
    nowMs: number,
  ): ProcessBillingEventResult {
    if (outbox && outbox.api_key_id !== null) {
      const keyRow = selectKeyByIdStmt.get(outbox.api_key_id) as ApiKeyRow | undefined;
      if (keyRow && keyRow.status === 'active') {
        if (isRetryableOutbox(outbox, nowMs)) {
          return rotateForRedelivery(outbox, eventType, keyRow, ts);
        }
        if (outbox.status === 'pending') {
          return {
            ok: true,
            idempotent: false,
            eventId,
            eventType,
            action: 'delivery_in_progress',
            planCode: keyRow.plan_code as PlanCode,
            keyPrefix: keyRow.key_prefix,
            creditsRemaining: Number(keyRow.credits_remaining),
            creditsGranted: Number(keyRow.credits_granted),
          };
        }
      }
    }

    let creditsRemaining: number | null = null;
    if (existingKeyPrefix) {
      const keyRow = db
        .prepare('SELECT credits_remaining FROM api_keys WHERE key_prefix = ? ORDER BY id DESC LIMIT 1')
        .get(existingKeyPrefix) as { credits_remaining: number } | undefined;
      creditsRemaining = keyRow ? Number(keyRow.credits_remaining) : null;
    }
    return {
      ok: true,
      idempotent: true,
      eventId,
      eventType,
      action: 'duplicate',
      planCode: (existingPlanCode as PlanCode | null) ?? null,
      keyPrefix: existingKeyPrefix ?? null,
      creditsRemaining,
      creditsGranted: null,
    };
  }

  function processBillingEvent(event: BillingEventInput): ProcessBillingEventResult {
    const eventId = event.eventId?.trim();
    if (!eventId) {
      throw new BillingError('missing_event_id', 'eventId is required');
    }
    const eventType = event.eventType?.trim();
    if (!eventType) {
      throw new BillingError('missing_event_type', 'eventType is required');
    }

    return runInImmediateTx(() => {
      const nowDate = now();
      const nowMs = nowDate.getTime();
      const ts = nowDate.toISOString();
      const existing = selectEventStmt.get(eventId) as ExistingWebhookRow | undefined;
      if (existing) {
        const outbox = selectOutboxStmt.get(eventId) as OutboxRow | undefined;
        return handleDuplicateOutbox(
          eventId,
          existing.event_type,
          existing.plan_code,
          existing.key_prefix,
          outbox,
          ts,
          nowMs,
        );
      }

      if (eventType === 'checkout.completed') {
        const plan = requirePlan(event);
        if (plan.billing === 'one_time') {
          const orderId = event.orderId?.trim() || null;
          if (orderId) {
            const existingOrderKey = selectLatestKeyByOrderStmt.get(orderId) as ApiKeyRow | undefined;
            if (existingOrderKey) {
              const outbox = selectOutboxByApiKeyIdStmt.get(existingOrderKey.id) as OutboxRow | undefined;
              const outcome = handleDuplicateOutbox(
                eventId,
                eventType,
                existingOrderKey.plan_code,
                existingOrderKey.key_prefix,
                outbox,
                ts,
                nowMs,
              );
              if (outcome.action !== 'delivery_in_progress') {
                insertEventStmt.run(
                  eventId,
                  eventType,
                  existingOrderKey.plan_code,
                  orderId,
                  existingOrderKey.creem_subscription_id,
                  event.transactionAmountPaidCents ?? event.orderAmountCents ?? event.amountCents ?? null,
                  event.currency ?? null,
                  outcome.action === 'redelivery_rotated' ? 'redelivery_rotated' : 'duplicate',
                  outcome.keyPrefix,
                  ts,
                );
              }
              return outcome;
            }
          }
          return mintKeyForEvent(event, plan, ts);
        }

        // Subscription plans NEVER grant credits on checkout.completed; record linkage only.
        const orderId = event.orderId?.trim() || null;
        const subId = event.subscriptionId?.trim() || null;
        const amountCents = event.transactionAmountPaidCents ?? event.orderAmountCents ?? event.amountCents ?? plan.priceUsdCents;
        let creditsRemaining: number | null = null;
        let linkedPrefix: string | null = null;

        if (subId) {
          const existingSubKey = selectActiveKeyBySubStmt.get(subId) as ApiKeyRow | undefined;
          if (existingSubKey) {
            linkedPrefix = existingSubKey.key_prefix;
            creditsRemaining = Number(existingSubKey.credits_remaining);
            if (orderId) {
              linkOrderOnKeyStmt.run(orderId, amountCents, ts, existingSubKey.id);
              // If an out-of-order refund/dispute hit this orderId before linkage arrived, revoke now.
              if (hasTombstone(orderId, subId)) {
                const delta = -existingSubKey.credits_remaining;
                revokeKeyStmt.run(ts, ts, existingSubKey.id);
                resolveOutboxForApiKeyStmt.run('revoked', 'superseded_by_tombstone_revoke', ts, existingSubKey.id);
                insertLedgerStmt.run(existingSubKey.id, delta, 0, 'tombstone_revoke', eventId, ts);
                writeTombstones(orderId, subId, 'tombstone_revoke', eventId, ts);
                creditsRemaining = 0;
              }
            }
          }
        }

        insertEventStmt.run(
          eventId,
          eventType,
          plan.code,
          orderId,
          subId,
          amountCents,
          event.currency ?? null,
          'ignored_subscription_checkout',
          linkedPrefix,
          ts,
        );

        return {
          ok: true,
          idempotent: false,
          eventId,
          eventType,
          action: 'ignored_subscription_checkout',
          planCode: plan.code,
          keyPrefix: linkedPrefix,
          creditsRemaining,
          creditsGranted: 0,
        };
      }

      if (eventType === 'subscription.active') {
        const plan = resolvePlan({ planCode: event.planCode ?? null, productId: event.productId ?? null }, env);
        const orderId = event.orderId?.trim() || null;
        const subId = event.subscriptionId?.trim() || null;
        const existingKey = subId
          ? (selectActiveKeyBySubStmt.get(subId) as ApiKeyRow | undefined)
          : undefined;

        insertEventStmt.run(
          eventId,
          eventType,
          plan?.code ?? (event.planCode ?? null),
          orderId,
          subId,
          event.orderAmountCents ?? event.amountCents ?? null,
          event.currency ?? null,
          'synced',
          existingKey?.key_prefix ?? null,
          ts,
        );

        return {
          ok: true,
          idempotent: false,
          eventId,
          eventType,
          action: 'synced',
          planCode: plan?.code ?? null,
          keyPrefix: existingKey?.key_prefix ?? null,
          creditsRemaining: existingKey ? Number(existingKey.credits_remaining) : null,
          creditsGranted: 0,
        };
      }

      if (eventType === 'subscription.paid') {
        const plan = requirePlan(event);
        const orderId = event.orderId?.trim() || null;
        const subId = event.subscriptionId?.trim() || null;
        const transactionId = event.transactionId?.trim() || null;

        if (transactionId) {
          const existingTx = selectProcessedTxStmt.get(transactionId) as ProcessedTxRow | undefined;
          if (existingTx) {
            const outbox = selectOutboxStmt.get(existingTx.event_id) as OutboxRow | undefined;
            const keyByHash = selectKeyByHashStmt.get(existingTx.key_hash) as ApiKeyRow | undefined;
            const existingEvent = selectEventStmt.get(existingTx.event_id) as ExistingWebhookRow | undefined;
            const outcome = handleDuplicateOutbox(
              eventId,
              eventType,
              keyByHash?.plan_code ?? existingEvent?.plan_code ?? plan.code,
              keyByHash?.key_prefix ?? existingEvent?.key_prefix ?? null,
              outbox,
              ts,
              nowMs,
            );
            if (outcome.action !== 'delivery_in_progress') {
              insertEventStmt.run(
                eventId,
                eventType,
                outcome.planCode,
                orderId,
                subId,
                event.transactionAmountPaidCents ?? event.orderAmountCents ?? event.amountCents ?? null,
                event.currency ?? null,
                outcome.action === 'redelivery_rotated' ? 'redelivery_rotated' : 'duplicate',
                outcome.keyPrefix,
                ts,
              );
            }
            return outcome;
          }
        }

        const existingKey = subId
          ? (selectActiveKeyBySubStmt.get(subId) as ApiKeyRow | undefined)
          : undefined;

        if (existingKey) {
          const newRemaining = existingKey.credits_remaining + plan.credits;
          const newGranted = existingKey.credits_granted + plan.credits;
          const amountCents = event.transactionAmountPaidCents ?? event.orderAmountCents ?? event.amountCents ?? plan.priceUsdCents;
          topUpKeyStmt.run(newRemaining, newGranted, plan.code, amountCents, ts, existingKey.id);
          insertEventStmt.run(
            eventId,
            eventType,
            plan.code,
            orderId,
            subId,
            amountCents,
            event.currency ?? null,
            'topped_up',
            existingKey.key_prefix,
            ts,
          );
          if (transactionId) {
            insertProcessedTxStmt.run(transactionId, eventId, existingKey.key_hash, ts);
          }
          insertLedgerStmt.run(existingKey.id, plan.credits, newRemaining, eventType, eventId, ts);

          return {
            ok: true,
            idempotent: false,
            eventId,
            eventType,
            action: 'topped_up',
            planCode: plan.code,
            keyPrefix: existingKey.key_prefix,
            creditsRemaining: newRemaining,
            creditsGranted: plan.credits,
          };
        }

        return mintKeyForEvent(event, plan, ts);
      }

      if (eventType === 'dispute.created' || eventType === 'subscription.canceled') {
        const orderId = event.orderId?.trim() || null;
        const subId = event.subscriptionId?.trim() || null;
        writeTombstones(orderId, subId, eventType, eventId, ts);
        const targets = findKeysByRefs(orderId, subId);

        let revokedPrefix: string | null = null;
        let revokedPlan: PlanCode | null = null;
        let revokedCount = 0;

        for (const row of targets) {
          revokedPrefix = revokedPrefix ?? row.key_prefix;
          revokedPlan = revokedPlan ?? (row.plan_code as PlanCode);
          if (row.creem_order_id) insertTombstoneStmt.run(`order:${row.creem_order_id}`, eventType, eventId, ts);
          if (row.creem_subscription_id) insertTombstoneStmt.run(`sub:${row.creem_subscription_id}`, eventType, eventId, ts);
          if (row.status === 'active') {
            const delta = -row.credits_remaining;
            revokeKeyStmt.run(ts, ts, row.id);
            resolveOutboxForApiKeyStmt.run('revoked', `superseded_by_${eventType}`, ts, row.id);
            insertLedgerStmt.run(row.id, delta, 0, eventType, eventId, ts);
            revokedCount++;
          }
        }

        insertEventStmt.run(
          eventId,
          eventType,
          revokedPlan,
          orderId,
          subId,
          event.amountCents ?? null,
          event.currency ?? null,
          revokedCount > 0 ? 'revoked' : 'ignored',
          revokedPrefix,
          ts,
        );

        return {
          ok: true,
          idempotent: false,
          eventId,
          eventType,
          action: revokedCount > 0 ? 'revoked' : 'ignored',
          planCode: revokedPlan,
          keyPrefix: revokedPrefix,
          creditsRemaining: revokedPrefix ? 0 : null,
          creditsGranted: null,
        };
      }

      if (eventType === 'refund.created') {
        const orderId = event.orderId?.trim() || null;
        const subId = event.subscriptionId?.trim() || null;
        const transactionId = event.transactionId?.trim() || null;
        const refundId = event.refundId?.trim() || null;

        // Deduplicate manual refund resends by refund_id even when event_id changes.
        if (refundId) {
          const seenRefund = selectProcessedRefundStmt.get(refundId) as { refund_id: string; order_id: string | null } | undefined;
          if (seenRefund) {
            insertEventStmt.run(
              eventId,
              eventType,
              null,
              orderId ?? seenRefund.order_id,
              subId,
              event.refundAmountCents ?? event.amountCents ?? null,
              event.currency ?? null,
              'duplicate',
              null,
              ts,
            );
            return {
              ok: true,
              idempotent: true,
              eventId,
              eventType,
              action: 'duplicate',
              planCode: null,
              keyPrefix: null,
              creditsRemaining: null,
              creditsGranted: null,
            };
          }
        }

        const targets = findKeysByRefs(orderId, subId);
        const refundAmountCents = event.refundAmountCents ?? event.amountCents ?? null;

        if (targets.length === 0) {
          // Out-of-order refund arriving before checkout.completed / subscription.paid:
          // persist order/tx tombstone only — NEVER write a sub:<id> tombstone on refund.created.
          writeTombstones(orderId, null, 'refund.created', eventId, ts, transactionId);
          if (refundId) {
            insertProcessedRefundStmt.run(refundId, eventId, orderId, ts);
          }
          insertEventStmt.run(
            eventId,
            eventType,
            null,
            orderId,
            subId,
            refundAmountCents,
            event.currency ?? null,
            'revoked',
            null,
            ts,
          );
          return {
            ok: true,
            idempotent: false,
            eventId,
            eventType,
            action: 'revoked',
            planCode: null,
            keyPrefix: null,
            creditsRemaining: 0,
            creditsGranted: null,
          };
        }

        let action: ProcessBillingEventResult['action'] = 'ignored';
        let affectedPrefix: string | null = null;
        let affectedPlan: PlanCode | null = null;
        let remainingAfter: number | null = null;

        for (const row of targets) {
          affectedPrefix = affectedPrefix ?? row.key_prefix;
          affectedPlan = affectedPlan ?? (row.plan_code as PlanCode);
          if (row.status !== 'active') {
            remainingAfter = 0;
            continue;
          }

          const plan = resolvePlan({ planCode: row.plan_code }, env);
          const isSubscription = plan ? plan.billing === 'monthly' : row.creem_subscription_id !== null;
          const baseCredits = plan ? plan.credits : row.credits_granted;
          const paidAmountCents =
            event.transactionAmountPaidCents ??
            event.orderAmountCents ??
            row.amount_cents ??
            null;
          const isPartial =
            refundAmountCents !== null &&
            refundAmountCents > 0 &&
            paidAmountCents !== null &&
            paidAmountCents > 0 &&
            refundAmountCents < paidAmountCents;

          if (isSubscription) {
            // Subscription refund: deduct at most one billing cycle (or proportional ratio),
            // clamp >= 0, keep key active, and NEVER write a sub:<id> tombstone.
            const deduct = isPartial
              ? Math.ceil(baseCredits * (refundAmountCents / paidAmountCents))
              : baseCredits;
            const nextBalance = Math.max(0, row.credits_remaining - deduct);
            const actualDelta = -(row.credits_remaining - nextBalance);
            decrementKeyStmt.run(nextBalance, ts, row.id);
            insertLedgerStmt.run(
              row.id,
              actualDelta,
              nextBalance,
              isPartial ? 'refund.partial' : 'refund.cycle_deducted',
              eventId,
              ts,
            );
            action = isPartial ? 'partially_refunded' : 'refunded_cycle';
            remainingAfter = nextBalance;
          } else if (isPartial) {
            const deduct = Math.ceil(baseCredits * (refundAmountCents / paidAmountCents));
            const nextBalance = Math.max(0, row.credits_remaining - deduct);
            const actualDelta = -(row.credits_remaining - nextBalance);
            if (nextBalance > 0) {
              decrementKeyStmt.run(nextBalance, ts, row.id);
              insertLedgerStmt.run(row.id, actualDelta, nextBalance, 'refund.partial', eventId, ts);
              action = 'partially_refunded';
              remainingAfter = nextBalance;
            } else {
              revokeKeyStmt.run(ts, ts, row.id);
              resolveOutboxForApiKeyStmt.run('revoked', 'superseded_by_full_refund', ts, row.id);
              insertLedgerStmt.run(row.id, actualDelta, 0, 'refund.created', eventId, ts);
              writeTombstones(row.creem_order_id ?? orderId, null, 'refund.created', eventId, ts, transactionId);
              action = 'revoked';
              remainingAfter = 0;
            }
          } else {
            const delta = -row.credits_remaining;
            revokeKeyStmt.run(ts, ts, row.id);
            resolveOutboxForApiKeyStmt.run('revoked', 'superseded_by_full_refund', ts, row.id);
            insertLedgerStmt.run(row.id, delta, 0, 'refund.created', eventId, ts);
            writeTombstones(row.creem_order_id ?? orderId, null, 'refund.created', eventId, ts, transactionId);
            action = 'revoked';
            remainingAfter = 0;
          }
        }

        if (refundId) {
          insertProcessedRefundStmt.run(refundId, eventId, orderId, ts);
        }

        insertEventStmt.run(
          eventId,
          eventType,
          affectedPlan,
          orderId,
          subId,
          refundAmountCents,
          event.currency ?? null,
          action,
          affectedPrefix,
          ts,
        );

        return {
          ok: true,
          idempotent: false,
          eventId,
          eventType,
          action,
          planCode: affectedPlan,
          keyPrefix: affectedPrefix,
          creditsRemaining: remainingAfter,
          creditsGranted: null,
        };
      }

      insertEventStmt.run(
        eventId,
        eventType,
        event.planCode ?? null,
        event.orderId ?? null,
        event.subscriptionId ?? null,
        event.amountCents ?? null,
        event.currency ?? null,
        'ignored',
        null,
        ts,
      );
      return {
        ok: true,
        idempotent: false,
        eventId,
        eventType,
        action: 'ignored',
        planCode: null,
        keyPrefix: null,
        creditsRemaining: null,
        creditsGranted: null,
      };
    });
  }

  function updateDeliveryStatus(
    eventId: string,
    update: { status: DeliveryStatus; provider: string | null; lastError?: string | null },
  ): void {
    const deliveredAt = update.status === 'delivered' ? now().toISOString() : null;
    updateOutboxStmt.run(
      update.status,
      update.provider,
      update.lastError ?? null,
      deliveredAt,
      eventId,
    );
  }

  function inspectApiKey(rawKey: string | undefined | null): InspectApiKeyResult {
    if (!rawKey || typeof rawKey !== 'string' || rawKey.trim().length === 0) {
      return { ok: false, reason: 'invalid_key' };
    }
    const keyHash = hashApiKey(rawKey.trim());
    const row = selectKeyByHashStmt.get(keyHash) as ApiKeyRow | undefined;
    if (!row) return { ok: false, reason: 'invalid_key' };
    if (row.status !== 'active') return { ok: false, reason: 'revoked', keyPrefix: row.key_prefix };
    return {
      ok: true,
      status: 'active',
      creditsRemaining: Number(row.credits_remaining),
      keyPrefix: row.key_prefix,
      planCode: row.plan_code as PlanCode,
    };
  }

  function consumeCredits(
    rawKey: string | undefined | null,
    amount: number,
    refId?: string,
  ): ConsumeCreditsResult {
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new BillingError('invalid_amount', `Credit debit amount must be a positive integer, got ${amount}`);
    }
    if (!rawKey || typeof rawKey !== 'string' || rawKey.trim().length === 0) {
      return { ok: false, reason: 'invalid_key' };
    }
    const keyHash = hashApiKey(rawKey.trim());

    return runInImmediateTx(() => {
      const row = selectKeyByHashStmt.get(keyHash) as ApiKeyRow | undefined;
      if (!row) {
        return { ok: false, reason: 'invalid_key' };
      }
      if (row.status !== 'active') {
        return { ok: false, reason: 'revoked', keyPrefix: row.key_prefix };
      }
      if (row.credits_remaining < amount) {
        return {
          ok: false,
          reason: 'insufficient_credits',
          creditsRemaining: Number(row.credits_remaining),
          keyPrefix: row.key_prefix,
        };
      }

      const nextBalance = row.credits_remaining - amount;
      const ts = now().toISOString();
      decrementKeyStmt.run(nextBalance, ts, row.id);
      insertLedgerStmt.run(row.id, -amount, nextBalance, 'api_usage', refId ?? null, ts);

      return {
        ok: true,
        creditsRemaining: nextBalance,
        keyPrefix: row.key_prefix,
        planCode: row.plan_code as PlanCode,
      };
    });
  }

  function consumeSheetsFreeQuota(email: string, monthlyLimit = 50): SheetsQuotaResult {
    const normalized = email.trim().toLowerCase();
    const emailHash = createHash('sha256').update(normalized, 'utf8').digest('hex');
    const monthKey = now().toISOString().slice(0, 7); // YYYY-MM (UTC)

    return runInImmediateTx(() => {
      const existing = selectSheetsQuotaStmt.get(emailHash, monthKey) as { calls_used: number } | undefined;
      const current = existing ? Number(existing.calls_used) : 0;
      if (current >= monthlyLimit) {
        return { allowed: false, callsUsed: current, limit: monthlyLimit, monthKey };
      }
      upsertSheetsQuotaStmt.run(emailHash, monthKey);
      return { allowed: true, callsUsed: current + 1, limit: monthlyLimit, monthKey };
    });
  }

  function reissueKeyByOrderId(orderId: string): ReissueKeyResult {
    const trimmed = orderId.trim();
    if (!trimmed) return { ok: false, reason: 'not_found' };

    return runInImmediateTx(() => {
      let row = selectLatestKeyByOrderStmt.get(trimmed) as ApiKeyRow | undefined;
      if (!row) {
        const linkedSubs = findLinkedSubIdsForOrder(trimmed);
        for (const sid of linkedSubs) {
          const candidate = db
            .prepare('SELECT * FROM api_keys WHERE creem_subscription_id = ? ORDER BY id DESC LIMIT 1')
            .get(sid) as ApiKeyRow | undefined;
          if (candidate) {
            row = candidate;
            break;
          }
        }
      }

      if (!row) return { ok: false, reason: 'not_found' };
      if (row.status !== 'active') return { ok: false, reason: 'revoked' };

      const ts = now().toISOString();
      const rotated = mintApiKey();
      rotateKeyStmt.run(rotated.keyHash, rotated.keyPrefix, ts, row.id);
      updateProcessedTxHashStmt.run(rotated.keyHash, row.key_hash);
      resolveOutboxForApiKeyStmt.run('operator_reissue', 'superseded_by_operator_reissue', ts, row.id);
      insertLedgerStmt.run(row.id, 0, row.credits_remaining, 'operator_reissue', `order:${trimmed}`, ts);

      return {
        ok: true,
        apiKey: rotated.rawKey,
        keyPrefix: rotated.keyPrefix,
        previousKeyPrefix: row.key_prefix,
        planCode: row.plan_code as PlanCode,
        creditsRemaining: Number(row.credits_remaining),
      };
    });
  }

  const upsertSeoViewStmt = db.prepare(`
    INSERT INTO seo_daily_views (day, path, views)
    VALUES (?, ?, 1)
    ON CONFLICT (day, path) DO UPDATE SET views = views + 1
  `);
  const selectSeoTopPagesStmt = db.prepare(`
    SELECT path, SUM(views) AS views
    FROM seo_daily_views
    GROUP BY path
    ORDER BY views DESC, path ASC
    LIMIT 20
  `);

  function recordSeoPageView(path: string, day: string): void {
    upsertSeoViewStmt.run(day, path);
  }

  function ping(): boolean {
    const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    return row?.ok === 1;
  }

  function getStats(): BillingStats {
    const activeRow = db.prepare("SELECT COUNT(*) AS count FROM api_keys WHERE status = 'active'").get() as { count: number };
    const revokedRow = db.prepare("SELECT COUNT(*) AS count FROM api_keys WHERE status = 'revoked'").get() as { count: number };
    const eventRow = db.prepare('SELECT COUNT(*) AS count FROM webhook_events').get() as { count: number };
    const grantedRow = db.prepare('SELECT COALESCE(SUM(delta), 0) AS total FROM credit_ledger WHERE delta > 0').get() as { total: number };
    const consumedRow = db.prepare("SELECT COALESCE(SUM(-delta), 0) AS total FROM credit_ledger WHERE reason = 'api_usage'").get() as { total: number };
    const pendingRow = db
      .prepare("SELECT COUNT(*) AS count FROM delivery_outbox WHERE status IN ('pending', 'failed', 'dry_run')")
      .get() as { count: number };

    let dbSizeBytes = 0;
    if (dbPath !== ':memory:') {
      try {
        dbSizeBytes = statSync(dbPath).size;
      } catch {
        dbSizeBytes = 0;
      }
    }

    const seoRows = selectSeoTopPagesStmt.all() as Array<{ path: string; views: number }>;
    const seoTopPages: SeoPageStat[] = seoRows.map(row => ({
      path: row.path,
      views: Number(row.views),
    }));

    return {
      activeKeys: Number(activeRow.count),
      revokedKeys: Number(revokedRow.count),
      totalWebhookEvents: Number(eventRow.count),
      totalCreditsGranted: Number(grantedRow.total),
      totalCreditsConsumed: Number(consumedRow.total),
      pendingDeliveries: Number(pendingRow.count),
      dbSizeBytes,
      seoTopPages,
    };
  }

  function createPendingCnOrder(customerEmail: string, sku: string): PendingCnOrder {
    const outOrderId = `bticn_${randomBytes(12).toString('hex')}`;
    const normalizedEmail = customerEmail.trim().toLowerCase();
    const ts = now().toISOString();
    db.prepare(
      'INSERT INTO pending_cn_orders (out_order_id, customer_email, sku, created_at) VALUES (?, ?, ?, ?)',
    ).run(outOrderId, normalizedEmail, sku.trim(), ts);
    return { outOrderId, customerEmail: normalizedEmail, sku: sku.trim(), createdAt: ts };
  }

  function getPendingCnOrder(outOrderId: string): PendingCnOrder | null {
    const trimmed = outOrderId.trim();
    if (!trimmed) return null;
    const row = db
      .prepare('SELECT out_order_id, customer_email, sku, created_at FROM pending_cn_orders WHERE out_order_id = ?')
      .get(trimmed) as { out_order_id: string; customer_email: string; sku: string; created_at: string } | undefined;
    if (!row) return null;
    return {
      outOrderId: row.out_order_id,
      customerEmail: row.customer_email,
      sku: row.sku,
      createdAt: row.created_at,
    };
  }

  return {
    wouldMintOrRedeliver,
    processBillingEvent,
    updateDeliveryStatus,
    inspectApiKey,
    consumeCredits,
    consumeSheetsFreeQuota,
    createPendingCnOrder,
    getPendingCnOrder,
    reissueKeyByOrderId,
    recordSeoPageView,
    ping,
    getStats,
    close() {
      db.close();
    },
  };
}
