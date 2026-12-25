import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import {
  CREEM_LIVE_BASE_URL,
  CREEM_TEST_BASE_URL,
  createCreemCheckout,
  parseCreemWebhookEvent,
  resolveCreemBaseUrl,
  verifyCreemSignature,
} from '../src/billing/creem.ts';
import { dispatchApiKeyDelivery } from '../src/billing/delivery.ts';
import { PLANS, PLAN_LIST, getPlanByProductId, resolvePlan } from '../src/billing/plans.ts';
import { BillingError, createBillingStore, hashApiKey } from '../src/billing/store.ts';

function withTempDb(fn: (dbPath: string) => void | Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'bti-billing-test-'));
  const dbPath = join(dir, 'billing.sqlite');
  return Promise.resolve()
    .then(() => fn(dbPath))
    .finally(() => {
      rmSync(dir, { recursive: true, force: true });
    });
}

describe('plans catalog', () => {
  it('defines exact Starter/Pro/Scale USD plans and resolves by env product ID', () => {
    assert.equal(PLAN_LIST.length, 3);
    assert.equal(PLANS.starter_credits.priceUsd, 19);
    assert.equal(PLANS.starter_credits.billing, 'one_time');
    assert.equal(PLANS.starter_credits.credits, 5000);
    assert.equal(PLANS.pro_monthly.priceUsd, 49);
    assert.equal(PLANS.pro_monthly.billing, 'monthly');
    assert.equal(PLANS.pro_monthly.credits, 25000);
    assert.equal(PLANS.scale_monthly.priceUsd, 149);
    assert.equal(PLANS.scale_monthly.billing, 'monthly');
    assert.equal(PLANS.scale_monthly.credits, 100000);

    const env = {
      CREEM_PRODUCT_STARTER: 'prod_starter_1',
      CREEM_PRODUCT_PRO: 'prod_pro_1',
      CREEM_PRODUCT_SCALE: 'prod_scale_1',
    };
    assert.equal(getPlanByProductId('prod_pro_1', env)?.code, 'pro_monthly');
    assert.equal(resolvePlan({ productId: 'prod_scale_1' }, env)?.code, 'scale_monthly');
    assert.equal(resolvePlan({ planCode: 'starter_credits' }, env)?.code, 'starter_credits');
    assert.equal(getPlanByProductId('prod_unknown', env), null);
  });
});

describe('SQLite WAL billing store', () => {
  it('enforces WAL mode, hashes keys with SHA-256, never stores plaintext, and deduplicates events', async () => {
    await withTempDb(dbPath => {
      const env = { CREEM_PRODUCT_STARTER: 'prod_starter' };
      const store = createBillingStore({ dbPath, env });
      try {
        const res = store.processBillingEvent({
          eventId: 'evt_checkout_1',
          eventType: 'checkout.completed',
          customerEmail: 'Buyer@Example.com',
          planCode: 'starter_credits',
          productId: 'prod_starter',
          orderId: 'ord_100',
          amountCents: 1900,
          currency: 'USD',
        });

        assert.equal(res.ok, true);
        assert.equal(res.idempotent, false);
        assert.equal(res.action, 'minted');
        assert.equal(res.creditsRemaining, 5000);
        assert.match(res.apiKey ?? '', /^bti_live_[0-9a-f]{32}$/);
        const rawKey = res.apiKey!;

        // Replaying the exact same event_id must NOT mutate credits or mint another key.
        const replay = store.processBillingEvent({
          eventId: 'evt_checkout_1',
          eventType: 'checkout.completed',
          customerEmail: 'Buyer@Example.com',
          planCode: 'starter_credits',
          orderId: 'ord_100',
        });
        assert.equal(replay.idempotent, true);
        assert.equal(replay.action, 'duplicate');
        assert.equal(replay.apiKey, undefined);
        assert.equal(replay.creditsRemaining, 5000);

        // Verify SQLite uses WAL and stores ZERO plaintext API keys in any table.
        const rawDb = new DatabaseSync(dbPath, { readOnly: true });
        try {
          const modeRow = rawDb.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
          assert.equal(modeRow.journal_mode.toLowerCase(), 'wal');

          const keyRow = rawDb.prepare('SELECT key_hash, key_prefix, customer_email, credits_remaining FROM api_keys').get() as Record<string, unknown>;
          assert.equal(keyRow['key_hash'], hashApiKey(rawKey));
          assert.equal(keyRow['key_prefix'], rawKey.slice(0, 17));
          assert.equal(keyRow['customer_email'], 'buyer@example.com');
          assert.equal(keyRow['credits_remaining'], 5000);

          const outboxRow = rawDb.prepare('SELECT event_id, key_prefix, status FROM delivery_outbox').get() as Record<string, unknown>;
          assert.equal(outboxRow['event_id'], 'evt_checkout_1');
          assert.equal(outboxRow['status'], 'pending');
          assert.ok(!JSON.stringify(outboxRow).includes(rawKey));
        } finally {
          rawDb.close();
        }

        // Stats expose ZERO PII / emails / keys.
        const stats = store.getStats();
        assert.equal(stats.activeKeys, 1);
        assert.equal(stats.revokedKeys, 0);
        assert.equal(stats.totalWebhookEvents, 1);
        assert.equal(stats.totalCreditsGranted, 5000);
        assert.equal(stats.totalCreditsConsumed, 0);
        assert.ok(stats.dbSizeBytes > 0);
        const statsText = JSON.stringify(stats).toLowerCase();
        assert.ok(!statsText.includes('buyer@example.com'));
        assert.ok(!statsText.includes(rawKey));
      } finally {
        store.close();
      }
    });
  });

  it('grants subscription credits ONLY on subscription.paid across all event arrival orders', async () => {
    const orders: Array<Array<'checkout' | 'active' | 'paid'>> = [
      ['checkout', 'active', 'paid'],
      ['active', 'paid', 'checkout'],
      ['paid', 'active', 'checkout'],
    ];

    for (const seq of orders) {
      await withTempDb(dbPath => {
        const store = createBillingStore({ dbPath });
        try {
          let mintedCount = 0;
          let mintedKey: string | undefined;
          let mintedPrefix: string | null = null;

          for (const step of seq) {
            if (step === 'checkout') {
              const r = store.processBillingEvent({
                eventId: 'evt_sub_co',
                eventType: 'checkout.completed',
                customerEmail: 'team@acme.io',
                planCode: 'pro_monthly',
                orderId: 'ord_sub_1',
                subscriptionId: 'sub_abc',
                orderAmountCents: 4900,
              });
              assert.equal(r.action, 'ignored_subscription_checkout');
              assert.equal(r.creditsGranted, 0);
              assert.equal(r.apiKey, undefined);
            } else if (step === 'active') {
              const r = store.processBillingEvent({
                eventId: 'evt_sub_active',
                eventType: 'subscription.active',
                customerEmail: 'team@acme.io',
                planCode: 'pro_monthly',
                subscriptionId: 'sub_abc',
              });
              assert.equal(r.action, 'synced');
              assert.equal(r.creditsGranted, 0);
              assert.equal(r.apiKey, undefined);
            } else {
              const r = store.processBillingEvent({
                eventId: 'evt_sub_paid_1',
                eventType: 'subscription.paid',
                customerEmail: 'team@acme.io',
                planCode: 'pro_monthly',
                subscriptionId: 'sub_abc',
                orderAmountCents: 4900,
              });
              assert.equal(r.action, 'minted');
              assert.equal(r.creditsRemaining, 25000);
              assert.ok(r.apiKey);
              mintedCount++;
              mintedKey = r.apiKey;
              mintedPrefix = r.keyPrefix;
            }
          }

          assert.equal(mintedCount, 1);
          assert.ok(mintedKey);
          const inspected = store.inspectApiKey(mintedKey);
          assert.equal(inspected.ok, true);
          if (inspected.ok) assert.equal(inspected.creditsRemaining, 25000);

          const renewal = store.processBillingEvent({
            eventId: 'evt_sub_paid_2',
            eventType: 'subscription.paid',
            planCode: 'pro_monthly',
            subscriptionId: 'sub_abc',
            orderAmountCents: 4900,
          });
          assert.equal(renewal.action, 'topped_up');
          assert.equal(renewal.keyPrefix, mintedPrefix);
          assert.equal(renewal.creditsRemaining, 50000);
          assert.equal(renewal.apiKey, undefined);

          const stats = store.getStats();
          assert.equal(stats.activeKeys, 1);
          assert.equal(stats.totalCreditsGranted, 50000);
        } finally {
          store.close();
        }
      });
    }
  });

  it('handles out-of-order refund tombstone, partial refund, dispute.created, and pendingDeliveries counts', async () => {
    await withTempDb(dbPath => {
      const store = createBillingStore({ dbPath });
      try {
        // 1. Out-of-order refund BEFORE checkout.completed -> tombstone prevents usable key
        const earlyRefund = store.processBillingEvent({
          eventId: 'evt_early_refund',
          eventType: 'refund.created',
          orderId: 'ord_tomb',
        });
        assert.equal(earlyRefund.action, 'revoked');

        const lateCheckout = store.processBillingEvent({
          eventId: 'evt_late_checkout',
          eventType: 'checkout.completed',
          customerEmail: 'late@example.com',
          planCode: 'starter_credits',
          orderId: 'ord_tomb',
          orderAmountCents: 1900,
        });
        assert.equal(lateCheckout.action, 'revoked');
        assert.equal(lateCheckout.creditsRemaining, 0);
        assert.equal(lateCheckout.apiKey, undefined);

        // 2. Partial refund deducts proportionally and keeps key active
        const mintedPartial = store.processBillingEvent({
          eventId: 'evt_partial_co',
          eventType: 'checkout.completed',
          customerEmail: 'partial@example.com',
          planCode: 'starter_credits',
          orderId: 'ord_partial',
          orderAmountCents: 1900,
        });
        const partialKey = mintedPartial.apiKey!;
        const partialRefund = store.processBillingEvent({
          eventId: 'evt_partial_ref',
          eventType: 'refund.created',
          orderId: 'ord_partial',
          orderAmountCents: 1900,
          refundAmountCents: 950, // 50%
        });
        assert.equal(partialRefund.action, 'partially_refunded');
        assert.equal(partialRefund.creditsRemaining, 2500);
        const afterPartial = store.inspectApiKey(partialKey);
        assert.equal(afterPartial.ok, true);
        if (afterPartial.ok) assert.equal(afterPartial.creditsRemaining, 2500);

        // 3. dispute.created revokes key immediately
        const dispute = store.processBillingEvent({
          eventId: 'evt_dispute_1',
          eventType: 'dispute.created',
          orderId: 'ord_partial',
        });
        assert.equal(dispute.action, 'revoked');
        assert.equal(store.inspectApiKey(partialKey).ok, false);

        // 4. pendingDeliveries counts pending, failed, and dry_run
        store.updateDeliveryStatus('evt_partial_co', { status: 'failed', provider: 'resend', lastError: 'HTTP 500' });
        const stats = store.getStats();
        assert.equal(stats.pendingDeliveries, 1);

        // 5. Operator reissue rotates key hash for active orders
        const mintedReissue = store.processBillingEvent({
          eventId: 'evt_reissue_co',
          eventType: 'checkout.completed',
          customerEmail: 'reissue@example.com',
          planCode: 'starter_credits',
          orderId: 'ord_reissue',
          orderAmountCents: 1900,
        });
        const oldKey = mintedReissue.apiKey!;
        const reissued = store.reissueKeyByOrderId('ord_reissue');
        assert.equal(reissued.ok, true);
        if (reissued.ok) {
          assert.notEqual(reissued.apiKey, oldKey);
          assert.equal(store.inspectApiKey(oldKey).ok, false);
          assert.equal(store.inspectApiKey(reissued.apiKey).ok, true);
        }
      } finally {
        store.close();
      }
    });
  });

  it('atomically consumes credits and revokes on refund.created / subscription.canceled', async () => {
    await withTempDb(dbPath => {
      const store = createBillingStore({ dbPath });
      try {
        const minted = store.processBillingEvent({
          eventId: 'evt_1',
          eventType: 'checkout.completed',
          customerEmail: 'ops@example.com',
          planCode: 'starter_credits',
          orderId: 'ord_ref_1',
        });
        const key = minted.apiKey!;

        assert.deepEqual(store.consumeCredits('bti_live_00000000000000000000000000000000', 1), {
          ok: false,
          reason: 'invalid_key',
        });

        const ok1 = store.consumeCredits(key, 3, 'req_1');
        assert.equal(ok1.ok, true);
        if (ok1.ok) assert.equal(ok1.creditsRemaining, 4997);

        const tooMany = store.consumeCredits(key, 99999, 'req_2');
        assert.equal(tooMany.ok, false);
        if (!tooMany.ok) assert.equal(tooMany.reason, 'insufficient_credits');

        const refund = store.processBillingEvent({
          eventId: 'evt_refund_1',
          eventType: 'refund.created',
          orderId: 'ord_ref_1',
        });
        assert.equal(refund.action, 'revoked');
        assert.equal(refund.creditsRemaining, 0);

        const afterRevoke = store.consumeCredits(key, 1, 'req_3');
        assert.equal(afterRevoke.ok, false);
        if (!afterRevoke.ok) assert.equal(afterRevoke.reason, 'revoked');

        const stats = store.getStats();
        assert.equal(stats.activeKeys, 0);
        assert.equal(stats.revokedKeys, 1);
        assert.equal(stats.totalCreditsConsumed, 3);
      } finally {
        store.close();
      }
    });
  });

  it('rejects checkout.completed for unknown plan and rolls back cleanly', async () => {
    await withTempDb(dbPath => {
      const store = createBillingStore({ dbPath });
      try {
        assert.throws(
          () =>
            store.processBillingEvent({
              eventId: 'evt_bad_plan',
              eventType: 'checkout.completed',
              customerEmail: 'x@example.com',
              planCode: 'nonexistent',
            }),
          (err: unknown) => err instanceof BillingError && err.code === 'unknown_plan',
        );
        assert.equal(store.getStats().totalWebhookEvents, 0);
      } finally {
        store.close();
      }
    });
  });
});

describe('Creem adapter', () => {
  it('auto-selects test vs live base URLs', () => {
    assert.equal(resolveCreemBaseUrl({ apiKey: 'creem_test_abc' }), CREEM_TEST_BASE_URL);
    assert.equal(resolveCreemBaseUrl({ apiKey: 'creem_live_abc', env: 'test' }), CREEM_TEST_BASE_URL);
    assert.equal(resolveCreemBaseUrl({ apiKey: 'creem_live_abc' }), CREEM_LIVE_BASE_URL);
  });

  it('verifies HMAC-SHA256 strictly with lowercase hex and rejects invalid inputs', () => {
    const secret = 'whsec_test_secret_123';
    const rawBody = Buffer.from('{"id":"evt_1","eventType":"checkout.completed"}', 'utf8');
    const validSig = createHmac('sha256', secret).update(rawBody).digest('hex');

    assert.equal(verifyCreemSignature(rawBody, validSig, secret), true);
    assert.equal(verifyCreemSignature(rawBody, validSig.toUpperCase(), secret), false);
    assert.equal(verifyCreemSignature(rawBody, 'bad-hex', secret), false);
    assert.equal(verifyCreemSignature(rawBody, undefined, secret), false);
    assert.equal(verifyCreemSignature(rawBody, validSig, ''), false);
    assert.equal(
      verifyCreemSignature(Buffer.from('tampered', 'utf8'), validSig, secret),
      false,
    );
  });

  it('parses both Creem eventType and type shapes cleanly', () => {
    const parsedA = parseCreemWebhookEvent({
      id: 'evt_a',
      eventType: 'checkout.completed',
      object: {
        customer: { email: 'alice@example.com' },
        order: { id: 'ord_1', amount: 1900, currency: 'usd' },
        product: { id: 'prod_starter' },
        metadata: { plan_code: 'starter_credits' },
      },
    });
    assert.equal(parsedA.eventId, 'evt_a');
    assert.equal(parsedA.eventType, 'checkout.completed');
    assert.equal(parsedA.customerEmail, 'alice@example.com');
    assert.equal(parsedA.orderId, 'ord_1');
    assert.equal(parsedA.productId, 'prod_starter');
    assert.equal(parsedA.planCode, 'starter_credits');
    assert.equal(parsedA.amountCents, 1900);
    assert.equal(parsedA.currency, 'USD');

    const parsedB = parseCreemWebhookEvent({
      id: 'evt_b',
      type: 'refund.created',
      object: {
        id: 'ref_99',
        order_id: 'ord_1',
        refund_amount: 1900,
      },
    });
    assert.equal(parsedB.eventType, 'refund.created');
    assert.equal(parsedB.orderId, 'ord_1');
    assert.equal(parsedB.amountCents, 1900);
    assert.equal(parsedB.refundAmountCents, 1900);
  });

  it('creates checkout session against test API when key starts with creem_test_', async () => {
    let seenUrl = '';
    let seenKey = '';
    let seenBody: Record<string, unknown> = {};
    const mockFetch: typeof globalThis.fetch = async (url, init) => {
      seenUrl = String(url);
      const headers = new Headers(init?.headers);
      seenKey = headers.get('x-api-key') ?? '';
      seenBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({ id: 'ch_test_1', checkout_url: 'https://checkout.creem.io/test/ch_test_1' }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };

    const result = await createCreemCheckout(
      {
        planCode: 'pro_monthly',
        productId: 'prod_pro',
        email: 'dev@acme.com',
        successUrl: 'https://example.com/ok',
      },
      { apiKey: 'creem_test_secret' },
      mockFetch,
    );

    assert.equal(seenUrl, `${CREEM_TEST_BASE_URL}/checkouts`);
    assert.equal(seenKey, 'creem_test_secret');
    assert.equal(seenBody['product_id'], 'prod_pro');
    assert.deepEqual(seenBody['customer'], { email: 'dev@acme.com' });
    assert.deepEqual(seenBody['metadata'], { plan_code: 'pro_monthly' });
    assert.equal(result.mode, 'test');
    assert.equal(result.checkoutId, 'ch_test_1');
  });
});

describe('delivery dispatcher', () => {
  it('returns dry_run when no provider is configured and never leaks plaintext keys', async () => {
    const res = await dispatchApiKeyDelivery(
      {
        eventId: 'evt_1',
        customerEmail: 'buyer@example.com',
        apiKey: 'bti_live_0123456789abcdef0123456789abcdef',
        keyPrefix: 'bti_live_01234567',
        planCode: 'starter_credits',
        creditsGranted: 5000,
      },
      {},
    );
    assert.equal(res.status, 'dry_run');
    assert.equal(res.note, 'dry_run_no_delivery_provider');
  });

  it('dispatches via delivery webhook without leaking plaintext key in returned note', async () => {
    const secretKey = 'bti_live_abcdef0123456789abcdef0123456789';
    let deliveredPayload: Record<string, unknown> = {};
    const mockFetch: typeof globalThis.fetch = async (_url, init) => {
      deliveredPayload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response('ok', { status: 200 });
    };

    const res = await dispatchApiKeyDelivery(
      {
        eventId: 'evt_2',
        customerEmail: 'buyer@example.com',
        apiKey: secretKey,
        keyPrefix: secretKey.slice(0, 17),
        planCode: 'starter_credits',
        creditsGranted: 5000,
      },
      { deliveryWebhookUrl: 'https://hooks.example.com/deliver' },
      mockFetch,
    );
    assert.equal(res.status, 'delivered');
    assert.equal(deliveredPayload['apiKey'], secretKey);
    assert.ok(!res.note.includes(secretKey));
  });
});
