import { resolve } from 'node:path';
import { createAppServer } from './server.ts';

function readPort(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535 ? parsed : fallback;
}

const host = process.env['HOST']?.trim() || '127.0.0.1';
const port = readPort(process.env['PORT'], 4361);
const dbPath = resolve(process.env['BILLING_DB_PATH']?.trim() || './data/billing.sqlite');

const app = createAppServer({
  dbPath,
  creem: {
    apiKey: process.env['CREEM_API_KEY'],
    env: process.env['CREEM_ENV'],
  },
  creemWebhookSecret: process.env['CREEM_WEBHOOK_SECRET'],
  mianbaoduoWebhookSecret: process.env['MIANBAODUO_WEBHOOK_SECRET'],
  mianbaoduo: {
    devKey: process.env['MIANBAODUO_DEV_KEY'],
    urlKeyStarter: process.env['MIANBAODUO_URLKEY_STARTER'],
    urlKeyPro: process.env['MIANBAODUO_URLKEY_PRO'],
  },
  glamaClaimToken: process.env['GLAMA_CLAIM_TOKEN'],
  glamaKey: process.env['GLAMA_KEY'],
  indexNowKey: process.env['INDEXNOW_KEY'],
  delivery: {
    resendApiKey: process.env['RESEND_API_KEY'],
    resendFrom: process.env['RESEND_FROM'],
    deliveryWebhookUrl: process.env['DELIVERY_WEBHOOK_URL'],
    deliveryWebhookSecret: process.env['DELIVERY_WEBHOOK_SECRET'],
  },
  allowDryRunDelivery: process.env['ALLOW_DRY_RUN_DELIVERY'] === '1',
  adminToken: process.env['ADMIN_TOKEN'],
  publicBaseUrl: process.env['PUBLIC_BASE_URL'],
  trustProxy: process.env['TRUST_PROXY'] === 'true',
  logger: entry => {
    const parts = [
      new Date().toISOString(),
      entry.method,
      entry.path,
      String(entry.status),
      `${entry.durationMs}ms`,
    ];
    if (entry.keyPrefix) parts.push(`key=${entry.keyPrefix}...`);
    if (entry.note) parts.push(`note=${entry.note}`);
    console.log(parts.join(' '));
  },
});

app.server.listen(port, host, () => {
  const addr = app.server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  console.log(`brazil-trade-intel listening on http://${host}:${actualPort} (db=${dbPath})`);
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down cleanly...`);
  try {
    await app.close();
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err instanceof Error ? err.message : 'unknown');
    process.exit(1);
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
