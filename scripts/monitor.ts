import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { fetchBcbFxSnapshot } from '../src/connectors/bcb.ts';
import { createHttpClient } from '../src/connectors/http.ts';
import { createAppServer } from '../src/server.ts';

export interface MonitorCheckResult {
  name: string;
  ok: boolean;
  latencyMs: number;
  detail: string;
}

export interface NtfyAlertPayload {
  serverUrl: string;
  topic: string;
  title: string;
  priority: 'default' | 'high' | 'urgent';
  tags: string[];
  message: string;
}

export interface MonitorOptions {
  baseUrl?: string;
  dbPath?: string;
  selfTest?: boolean;
  dryRun?: boolean;
  simulateAlert?: boolean;
  allowDryRunDelivery?: boolean;
  checkFx?: boolean;
  latencyThresholdMs?: number;
  ntfyServerUrl?: string;
  ntfyTopic?: string;
  fetchImpl?: typeof globalThis.fetch;
}

export interface MonitorSummary {
  ok: boolean;
  simulatedAlert: boolean;
  dryRun: boolean;
  checkedAt: string;
  baseUrl: string;
  latencyThresholdMs: number;
  checks: MonitorCheckResult[];
  alertPayload: NtfyAlertPayload | null;
  alertSent: boolean;
}

const DEFAULT_LATENCY_THRESHOLD_MS = 3000;
const DEFAULT_NTFY_SERVER_URL = 'https://ntfy.sh';
const DEFAULT_NTFY_TOPIC = 'brazil-trade-intel-alerts';

/**
 * Builds a concise zero-PII, zero-secret ntfy payload describing failing checks.
 */
export function buildNtfyPayload(
  summary: {
    baseUrl: string;
    checkedAt: string;
    simulatedAlert: boolean;
    checks: MonitorCheckResult[];
  },
  config: { serverUrl?: string; topic?: string } = {},
): NtfyAlertPayload {
  const failing = summary.checks.filter(c => !c.ok);
  const serverUrl = (config.serverUrl?.trim() || DEFAULT_NTFY_SERVER_URL).replace(/\/+$/, '');
  const topic = config.topic?.trim() || DEFAULT_NTFY_TOPIC;
  const host = (() => {
    try {
      return new URL(summary.baseUrl).host;
    } catch {
      return 'unknown-host';
    }
  })();

  const lines = failing.map(c => `- ${c.name}: ${c.detail} (${c.latencyMs}ms)`);
  const prefix = summary.simulatedAlert ? '[SIMULATED] ' : '';

  return {
    serverUrl,
    topic,
    title: `${prefix}brazil-trade-intel alert (${failing.length} failed)`,
    priority: summary.simulatedAlert ? 'default' : 'high',
    tags: summary.simulatedAlert ? ['test_tube', 'warning'] : ['rotating_light', 'warning'],
    message: [
      `Target: ${host}`,
      `Checked: ${summary.checkedAt}`,
      'Failing checks:',
      ...lines,
    ].join('\n'),
  };
}

export async function runMonitor(options: MonitorOptions = {}): Promise<MonitorSummary> {
  const checkedAt = new Date().toISOString();
  const dryRun = options.dryRun ?? false;
  const simulateAlert = options.simulateAlert ?? false;
  const latencyThresholdMs = options.latencyThresholdMs ?? DEFAULT_LATENCY_THRESHOLD_MS;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  let tempDir: string | null = null;
  let selfServer: ReturnType<typeof createAppServer> | null = null;
  let baseUrl = options.baseUrl?.trim().replace(/\/+$/, '') ?? '';
  let effectiveDbPath = options.dbPath?.trim() || undefined;

  try {
    if (options.selfTest && !baseUrl) {
      tempDir = mkdtempSync(join(tmpdir(), 'bti-monitor-selftest-'));
      effectiveDbPath = join(tempDir, 'billing.sqlite');
      selfServer = createAppServer({ dbPath: effectiveDbPath });
      await new Promise<void>(resolveListen => selfServer!.server.listen(0, '127.0.0.1', resolveListen));
      const addr = selfServer.server.address();
      if (!addr || typeof addr !== 'object') {
        throw new Error('Failed to bind ephemeral self-test server');
      }
      baseUrl = `http://127.0.0.1:${addr.port}`;
    }

    if (!baseUrl) {
      throw new Error('Provide --base-url <url> or --self-test');
    }

    const checks: MonitorCheckResult[] = [];

    // 1. /v1/healthz HTTP 200, status === 'ok', dbOk === true, latency < threshold
    {
      const t0 = Date.now();
      try {
        const res = await fetchFn(`${baseUrl}/v1/healthz`, { signal: AbortSignal.timeout(latencyThresholdMs + 2000) });
        const latencyMs = Date.now() - t0;
        const body = (await res.json()) as { status?: string; dbOk?: boolean };
        const ok = res.status === 200 && body.status === 'ok' && body.dbOk === true && latencyMs < latencyThresholdMs;
        checks.push({
          name: 'healthz',
          ok,
          latencyMs,
          detail: ok
            ? 'HTTP 200 status=ok dbOk=true'
            : `status=${res.status} healthStatus=${String(body.status)} dbOk=${String(body.dbOk)} latency=${latencyMs}ms`,
        });
      } catch (err) {
        checks.push({
          name: 'healthz',
          ok: false,
          latencyMs: Date.now() - t0,
          detail: err instanceof Error ? err.message : 'request_failed',
        });
      }
    }

    // 2. /v1/demo/landed-cost math sanity (PA 19% ICMS + Shopee R$80 cliff)
    {
      const t0 = Date.now();
      try {
        const res = await fetchFn(`${baseUrl}/v1/demo/landed-cost`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            fobUsd: 25,
            freightUsd: 5,
            destinationUf: 'PA',
            regime: 'compare',
            channel: 'shopee_br',
            retailPriceBrl: 85,
          }),
          signal: AbortSignal.timeout(latencyThresholdMs + 2000),
        });
        const latencyMs = Date.now() - t0;
        const body = (await res.json()) as {
          landedCost?: {
            recommendedRegime?: string;
            remessaConforme?: { icmsRatePct?: number; landedCostUsd?: number } | null;
            marketplaces?: Array<{ cliffWarnings?: Array<{ cliffKey?: string }> }>;
          };
        };
        const icms = body.landedCost?.remessaConforme?.icmsRatePct;
        const landedUsd = body.landedCost?.remessaConforme?.landedCostUsd ?? 0;
        const hasCliff = body.landedCost?.marketplaces?.[0]?.cliffWarnings?.some(
          w => w.cliffKey === 'shopee_fee_jump_80',
        ) ?? false;
        const ok =
          res.status === 200 &&
          body.landedCost?.recommendedRegime === 'remessa_conforme' &&
          icms === 19 &&
          landedUsd > 30 &&
          hasCliff &&
          latencyMs < latencyThresholdMs;
        checks.push({
          name: 'demo_landed_cost_math',
          ok,
          latencyMs,
          detail: ok
            ? `PA ICMS=19% landed=$${landedUsd.toFixed(2)} cliff=shopee_fee_jump_80`
            : `status=${res.status} icms=${String(icms)} landed=${landedUsd} hasCliff=${String(hasCliff)}`,
        });
      } catch (err) {
        checks.push({
          name: 'demo_landed_cost_math',
          ok: false,
          latencyMs: Date.now() - t0,
          detail: err instanceof Error ? err.message : 'request_failed',
        });
      }
    }

    // 3. Optional SQLite DB file readability & delivery_outbox pending check
    if (effectiveDbPath) {
      const t0 = Date.now();
      try {
        const size = statSync(effectiveDbPath).size;
        checks.push({
          name: 'sqlite_db_file',
          ok: size > 0,
          latencyMs: Date.now() - t0,
          detail: size > 0 ? `readable (${size} bytes)` : 'empty_file',
        });
      } catch (err) {
        checks.push({
          name: 'sqlite_db_file',
          ok: false,
          latencyMs: Date.now() - t0,
          detail: err instanceof Error ? err.message : 'stat_failed',
        });
      }

      const tOutbox = Date.now();
      let roDb: DatabaseSync | null = null;
      try {
        roDb = new DatabaseSync(effectiveDbPath, { readOnly: true });
        const row = roDb
          .prepare(
            `SELECT
              COALESCE(SUM(CASE WHEN status IN ('pending', 'failed', 'dry_run') THEN 1 ELSE 0 END), 0) AS total_unsent,
              COALESCE(SUM(CASE WHEN status IN ('pending', 'failed') THEN 1 ELSE 0 END), 0) AS pending_or_failed,
              COALESCE(SUM(CASE WHEN status = 'dry_run' THEN 1 ELSE 0 END), 0) AS dry_run_count
            FROM delivery_outbox`,
          )
          .get() as { total_unsent: number; pending_or_failed: number; dry_run_count: number } | undefined;
        const totalUnsent = Number(row?.total_unsent ?? 0);
        const pendingOrFailed = Number(row?.pending_or_failed ?? 0);
        const dryRunCount = Number(row?.dry_run_count ?? 0);
        const flaggedCount = options.allowDryRunDelivery ? pendingOrFailed : totalUnsent;
        checks.push({
          name: 'pending_deliveries',
          ok: flaggedCount === 0,
          latencyMs: Date.now() - tOutbox,
          detail:
            flaggedCount === 0
              ? `ok (pending_or_failed=${pendingOrFailed}, dry_run=${dryRunCount})`
              : `unsent=${flaggedCount} (pending_or_failed=${pendingOrFailed}, dry_run=${dryRunCount})`,
        });
      } catch (err) {
        checks.push({
          name: 'pending_deliveries',
          ok: false,
          latencyMs: Date.now() - tOutbox,
          detail: err instanceof Error ? err.message : 'outbox_query_failed',
        });
      } finally {
        try {
          roDb?.close();
        } catch {
          // Ignore close failure.
        }
      }
    }

    // 4. Optional live BCB FX check
    if (options.checkFx) {
      const t0 = Date.now();
      try {
        const fx = await fetchBcbFxSnapshot(createHttpClient());
        const latencyMs = Date.now() - t0;
        const ok = fx.usdBrlRate > 1 && fx.usdBrlSource !== 'static_fallback' && latencyMs < latencyThresholdMs + 12_000;
        checks.push({
          name: 'live_bcb_fx',
          ok,
          latencyMs,
          detail: `source=${fx.usdBrlSource} usdBrl=${fx.usdBrlRate} date=${fx.usdBrlDate}`,
        });
      } catch (err) {
        checks.push({
          name: 'live_bcb_fx',
          ok: false,
          latencyMs: Date.now() - t0,
          detail: err instanceof Error ? err.message : 'fx_failed',
        });
      }
    }

    // 5. Optional synthetic failure for alert-pipeline verification
    if (simulateAlert) {
      checks.push({
        name: 'simulated_failure',
        ok: false,
        latencyMs: 0,
        detail: 'synthetic_alert_test',
      });
    }

    const ok = checks.every(c => c.ok);
    let alertPayload: NtfyAlertPayload | null = null;
    let alertSent = false;

    if (!ok) {
      alertPayload = buildNtfyPayload(
        { baseUrl, checkedAt, simulatedAlert: simulateAlert, checks },
        {
          serverUrl: options.ntfyServerUrl ?? process.env['NTFY_SERVER_URL'],
          topic: options.ntfyTopic ?? process.env['NTFY_TOPIC'],
        },
      );

      if (!dryRun && !simulateAlert) {
        const target = `${alertPayload.serverUrl}/${encodeURIComponent(alertPayload.topic)}`;
        const res = await fetchFn(target, {
          method: 'POST',
          headers: {
            Title: alertPayload.title,
            Priority: alertPayload.priority,
            Tags: alertPayload.tags.join(','),
            'content-type': 'text/plain; charset=utf-8',
          },
          body: alertPayload.message,
          signal: AbortSignal.timeout(10_000),
        });
        alertSent = res.ok;
      }
    }

    return {
      ok,
      simulatedAlert: simulateAlert,
      dryRun,
      checkedAt,
      baseUrl,
      latencyThresholdMs,
      checks,
      alertPayload,
      alertSent,
    };
  } finally {
    if (selfServer) {
      await selfServer.close();
    }
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  }
}

function parseArgs(argv: readonly string[]): MonitorOptions {
  const opts: MonitorOptions = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base-url' && argv[i + 1]) {
      opts.baseUrl = argv[++i];
    } else if (arg === '--db-path' && argv[i + 1]) {
      opts.dbPath = argv[++i];
    } else if (arg === '--latency-threshold-ms' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n > 0) opts.latencyThresholdMs = n;
    } else if (arg === '--ntfy-topic' && argv[i + 1]) {
      opts.ntfyTopic = argv[++i];
    } else if (arg === '--ntfy-server-url' && argv[i + 1]) {
      opts.ntfyServerUrl = argv[++i];
    } else if (arg === '--self-test') {
      opts.selfTest = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--simulate-alert') {
      opts.simulateAlert = true;
    } else if (arg === '--allow-dry-run') {
      opts.allowDryRunDelivery = true;
    } else if (arg === '--check-fx') {
      opts.checkFx = true;
    }
  }
  return opts;
}

function isMainModule(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return metaUrl === pathToFileURL(entry).href;
}

if (isMainModule(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  runMonitor(opts).then(summary => {
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.ok && !(summary.dryRun && summary.simulatedAlert)) {
      process.exitCode = 1;
    }
  }).catch(err => {
    console.error('Monitor failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
