import { maskApiKey, type DeliveryStatus } from './store.ts';

export interface DeliveryConfig {
  resendApiKey?: string;
  resendFrom?: string;
  deliveryWebhookUrl?: string;
  deliveryWebhookSecret?: string;
}

export interface KeyDeliveryPayload {
  eventId: string;
  customerEmail: string;
  apiKey: string;
  keyPrefix: string;
  planCode: string;
  creditsGranted: number;
}

export interface DeliveryResult {
  status: DeliveryStatus;
  provider: string | null;
  note: string;
  lastError?: string;
}

const DEFAULT_RESEND_FROM = 'Brazil Trade Intel <keys@braziltradeintel.com>';
export const DELIVERY_TIMEOUT_MS = 8_000;

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Dispatches a newly minted API key out-of-band via custom webhook or Resend API.
 * Never includes the plaintext key in any returned message, error, or log string.
 */
export async function dispatchApiKeyDelivery(
  payload: KeyDeliveryPayload,
  config: DeliveryConfig,
  fetchImpl: typeof globalThis.fetch = globalThis.fetch,
): Promise<DeliveryResult> {
  const masked = maskApiKey(payload.keyPrefix);
  const webhookUrl = config.deliveryWebhookUrl?.trim();
  const resendKey = config.resendApiKey?.trim();

  if (webhookUrl) {
    try {
      const headers: Record<string, string> = {
        'content-type': 'application/json',
      };
      if (config.deliveryWebhookSecret?.trim()) {
        headers['authorization'] = `Bearer ${config.deliveryWebhookSecret.trim()}`;
      }
      const res = await fetchImpl(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          eventId: payload.eventId,
          customerEmail: payload.customerEmail,
          apiKey: payload.apiKey,
          keyPrefix: payload.keyPrefix,
          planCode: payload.planCode,
          creditsGranted: payload.creditsGranted,
        }),
        signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
      });
      if (!res.ok) {
        return {
          status: 'failed',
          provider: 'delivery_webhook',
          note: `webhook_delivery_failed:${masked}`,
          lastError: `HTTP ${res.status}`,
        };
      }
      return {
        status: 'delivered',
        provider: 'delivery_webhook',
        note: `delivered_via_webhook:${masked}`,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message.replaceAll(payload.apiKey, '[REDACTED]') : 'network_error';
      return {
        status: 'failed',
        provider: 'delivery_webhook',
        note: `webhook_delivery_error:${masked}`,
        lastError: reason,
      };
    }
  }

  if (resendKey) {
    try {
      const from = config.resendFrom?.trim() || DEFAULT_RESEND_FROM;
      const safeKey = escapeHtml(payload.apiKey);
      const safePlan = escapeHtml(payload.planCode);
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${resendKey}`,
        },
        body: JSON.stringify({
          from,
          to: [payload.customerEmail],
          subject: 'Your Brazil Trade Intel API Key',
          text: [
            'Thank you for subscribing to Brazil Trade Intel.',
            '',
            `Plan: ${payload.planCode}`,
            `Credits granted: ${payload.creditsGranted.toLocaleString('en-US')}`,
            `API Key: ${payload.apiKey}`,
            '',
            'Send this key in the x-api-key header or Authorization: Bearer header.',
            'Store it securely — we only store a SHA-256 hash and cannot recover the plaintext key.',
          ].join('\n'),
          html: `<p>Thank you for subscribing to <strong>Brazil Trade Intel</strong>.</p><p><strong>Plan:</strong> ${safePlan}<br><strong>Credits granted:</strong> ${payload.creditsGranted.toLocaleString('en-US')}</p><p><strong>API Key:</strong> <code>${safeKey}</code></p><p>Send this key in the <code>x-api-key</code> or <code>Authorization: Bearer</code> header. Store it securely — we only store a SHA-256 hash.</p>`,
        }),
        signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
      });
      if (!res.ok) {
        return {
          status: 'failed',
          provider: 'resend',
          note: `resend_delivery_failed:${masked}`,
          lastError: `HTTP ${res.status}`,
        };
      }
      return {
        status: 'delivered',
        provider: 'resend',
        note: `delivered_via_resend:${masked}`,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message.replaceAll(payload.apiKey, '[REDACTED]') : 'network_error';
      return {
        status: 'failed',
        provider: 'resend',
        note: `resend_delivery_error:${masked}`,
        lastError: reason,
      };
    }
  }

  return {
    status: 'dry_run',
    provider: 'none',
    note: 'dry_run_no_delivery_provider',
  };
}
