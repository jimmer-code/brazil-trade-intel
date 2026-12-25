import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createBillingStore, maskApiKey } from '../src/billing/store.ts';

function parseArgs(argv: readonly string[]): { dbPath: string; orderId: string } {
  let dbPath = '';
  let orderId = '';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--db' && argv[i + 1]) {
      dbPath = argv[++i]!;
    } else if (arg === '--order-id' && argv[i + 1]) {
      orderId = argv[++i]!;
    }
  }
  return { dbPath: dbPath.trim(), orderId: orderId.trim() };
}

function main(): void {
  const { dbPath, orderId } = parseArgs(process.argv.slice(2));
  if (!dbPath || !orderId) {
    console.error('Usage: node scripts/reissue-key.ts --db <path> --order-id <id>');
    process.exit(1);
  }

  const store = createBillingStore({ dbPath: resolve(dbPath) });
  try {
    const res = store.reissueKeyByOrderId(orderId);
    if (!res.ok) {
      console.error(`Reissue failed: ${res.reason} (orderId=${orderId})`);
      process.exit(1);
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          orderId,
          planCode: res.planCode,
          creditsRemaining: res.creditsRemaining,
          previousKeyMasked: maskApiKey(res.previousKeyPrefix),
          newKeyMasked: maskApiKey(res.keyPrefix),
          reissuedApiKey: res.apiKey,
          note: 'Deliver reissuedApiKey once over a secure channel; only its SHA-256 hash is stored in SQLite.',
        },
        null,
        2,
      ),
    );
  } finally {
    store.close();
  }
}

const isEntry = Boolean(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href);
if (isEntry) {
  main();
}
