import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { createAppServer, DEFAULT_INDEXNOW_KEY } from '../src/server.ts';
import { getSeoPagePaths } from '../src/web/seo-pages.ts';

async function startSeoTestServer(overrides: { adminToken?: string; publicBaseUrl?: string; now?: () => Date } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'bti-seo-test-'));
  const dbPath = join(dir, 'billing.sqlite');
  const app = createAppServer({
    dbPath,
    adminToken: overrides.adminToken ?? 'seo_admin_test_token',
    publicBaseUrl: overrides.publicBaseUrl ?? 'https://br.acity.me',
    now: overrides.now ?? (() => new Date('2026-06-15T12:00:00Z')),
  });

  await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    store: app.store,
    async cleanup() {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function extractJsonLdBlocks(html: string): unknown[] {
  const matches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  return matches.map(m => JSON.parse(m[1]!) as unknown);
}

describe('SEO calculator landing pages, sitemap, robots, and zero-PII PV stats', () => {
  it('serves all 36 SEO routes with canonical tags, valid JSON-LD, accessible markup, and CTAs', async () => {
    const paths = getSeoPagePaths();
    assert.equal(paths.length, 36);
    assert.equal(new Set(paths).size, 36);

    const ctx = await startSeoTestServer();
    try {
      for (const path of paths) {
        const res = await fetch(`${ctx.baseUrl}${path}`);
        assert.equal(res.status, 200, `Expected 200 for ${path}`);
        assert.match(res.headers.get('content-type') ?? '', /^text\/html; charset=utf-8/i);
        assert.equal(res.headers.get('cache-control'), 'public, max-age=600');
        assert.equal(res.headers.get('x-content-type-options'), 'nosniff');

        const html = await res.text();
        assert.ok(html.startsWith('<!doctype html>'), `${path} should start with doctype`);
        assert.ok(
          html.includes(`<link rel="canonical" href="https://br.acity.me${path}" />`),
          `${path} missing canonical tag`,
        );

        // No external CDN references and no unescaped script injection
        assert.ok(!html.includes('https://cdn.'), `${path} should not load external CDN`);
        assert.ok(!html.includes('<script>alert('), `${path} should not contain injected script`);

        // Structured data: SoftwareApplication + FAQPage
        const blocks = extractJsonLdBlocks(html) as Array<Record<string, unknown>>;
        assert.equal(blocks.length, 2, `${path} should contain exactly 2 JSON-LD blocks`);
        const types = new Set(blocks.map(b => b['@type']));
        assert.ok(types.has('SoftwareApplication'), `${path} missing SoftwareApplication JSON-LD`);
        assert.ok(types.has('FAQPage'), `${path} missing FAQPage JSON-LD`);

        // Accessible responsive comparison table + native non-exclusive FAQ accordion
        assert.ok(html.includes('role="region" aria-labelledby="tier-table-caption"'));
        assert.ok(html.includes('<caption id="tier-table-caption">'));
        assert.ok(html.includes('<th scope="row"'));
        assert.ok(html.includes('<details>'));
        assert.ok(!/<summary\b[^>]*>(?:(?!<\/summary>)[\s\S])*?<h[1-6][\s>]/i.test(html), `${path} must not nest headings inside <summary>`);

        // All 3 conversion CTAs present
        assert.ok(html.includes('href="/sheets"'));
        assert.ok(html.includes('https://affiliates.creem.io/join/brazil-trade-partners'));
        assert.ok(
          html.includes('href="/#pricing"') || html.includes('href="/pt#pricing"') || html.includes('href="/cn#rmb-pricing"'),
        );
      }

      // Scenario pages in hreflang groups emit alternate + x-default links
      const ptRts = await (await fetch(`${ctx.baseUrl}/pt/calculadora-remessa-conforme-2026`)).text();
      assert.ok(ptRts.includes('rel="alternate" hreflang="pt-BR"'));
      assert.ok(ptRts.includes('rel="alternate" hreflang="zh-CN"'));
      assert.ok(ptRts.includes('rel="alternate" hreflang="en"'));
      assert.ok(ptRts.includes('rel="alternate" hreflang="x-default"'));
    } finally {
      await ctx.cleanup();
    }
  });

  it('renders distinct state-specific ICMS and DIFAL figures for SP, PA, and MA', async () => {
    const ctx = await startSeoTestServer();
    try {
      const spHtml = await (await fetch(`${ctx.baseUrl}/pt/icms/sp`)).text();
      const paHtml = await (await fetch(`${ctx.baseUrl}/pt/icms/pa`)).text();
      const maHtml = await (await fetch(`${ctx.baseUrl}/pt/icms/ma`)).text();

      assert.ok(spHtml.includes('São Paulo (SP)'));
      assert.ok(spHtml.includes('18%'));
      assert.ok(spHtml.includes('17%'));
      assert.ok(spHtml.includes('intraestadual'));

      assert.ok(paHtml.includes('Pará (PA)'));
      assert.ok(paHtml.includes('19%'));
      assert.ok(paHtml.includes('15%')); // DIFAL 19% - 4%

      assert.ok(maHtml.includes('Maranhão (MA)'));
      assert.ok(maHtml.includes('23%'));
      assert.ok(maHtml.includes('17%')); // RTS MA is 17%
      assert.ok(maHtml.includes('19%')); // DIFAL 23% - 4%

      // Different state pages produce materially different landed-cost table values
      assert.notEqual(spHtml, paHtml);
      assert.notEqual(paHtml, maHtml);
    } finally {
      await ctx.cleanup();
    }
  });

  it('serves /robots.txt, /sitemap.xml, and returns 404 for unknown /pt/icms/xx', async () => {
    const ctx = await startSeoTestServer({
      publicBaseUrl: 'https://br.acity.me',
      now: () => new Date('2026-07-01T08:00:00Z'),
    });
    try {
      const robotsRes = await fetch(`${ctx.baseUrl}/robots.txt`);
      assert.equal(robotsRes.status, 200);
      assert.match(robotsRes.headers.get('content-type') ?? '', /^text\/plain; charset=utf-8/i);
      assert.equal(robotsRes.headers.get('cache-control'), 'public, max-age=3600');
      const robotsTxt = await robotsRes.text();
      assert.ok(robotsTxt.includes('Sitemap: https://br.acity.me/sitemap.xml'));

      const sitemapRes = await fetch(`${ctx.baseUrl}/sitemap.xml`);
      assert.equal(sitemapRes.status, 200);
      assert.match(sitemapRes.headers.get('content-type') ?? '', /^application\/xml; charset=utf-8/i);
      assert.equal(sitemapRes.headers.get('cache-control'), 'public, max-age=3600');
      const xml = await sitemapRes.text();
      assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
      assert.ok(xml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
      assert.ok(xml.endsWith('</urlset>\n'));

      const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]!);
      assert.equal(locs.length, 42); // /, /pt, /cn, /sheets, /store/wire2mcp, /store/epub + 36 SEO pages
      assert.equal(new Set(locs).size, 42, 'sitemap URLs must be unique');
      for (const basePath of ['/', '/pt', '/cn', '/sheets', '/store/wire2mcp', '/store/epub', ...getSeoPagePaths()]) {
        assert.ok(locs.includes(`https://br.acity.me${basePath}`), `sitemap missing ${basePath}`);
      }
      assert.ok(xml.includes('<lastmod>2026-07-01</lastmod>'));

      const badUfRes = await fetch(`${ctx.baseUrl}/pt/icms/xx`);
      assert.equal(badUfRes.status, 404);
    } finally {
      await ctx.cleanup();
    }
  });

  it('tracks zero-PII daily SEO page views and exposes seoTopPages via /v1/admin/stats', async () => {
    const ctx = await startSeoTestServer({ adminToken: 'seo_stats_secret' });
    try {
      await fetch(`${ctx.baseUrl}/pt/icms/sp`);
      await fetch(`${ctx.baseUrl}/pt/icms/sp`);
      await fetch(`${ctx.baseUrl}/pt/icms/sp`);
      await fetch(`${ctx.baseUrl}/cn/remessa-conforme-50-usd`);

      const statsRes = await fetch(`${ctx.baseUrl}/v1/admin/stats`, {
        headers: { authorization: 'Bearer seo_stats_secret' },
      });
      assert.equal(statsRes.status, 200);
      const stats = (await statsRes.json()) as { seoTopPages: Array<{ path: string; views: number }> };
      assert.deepEqual(stats.seoTopPages, [
        { path: '/pt/icms/sp', views: 3 },
        { path: '/cn/remessa-conforme-50-usd', views: 1 },
      ]);
    } finally {
      await ctx.cleanup();
    }
  });

  it('exposes SEO entry links in the footer of /, /pt, and /cn', async () => {
    const ctx = await startSeoTestServer();
    try {
      for (const landingPath of ['/', '/pt', '/cn']) {
        const html = await (await fetch(`${ctx.baseUrl}${landingPath}`)).text();
        assert.ok(html.includes('href="/pt/calculadora-remessa-conforme-2026"'), `${landingPath} missing PT RTS link`);
        assert.ok(html.includes('href="/cn/remessa-conforme-50-usd"'), `${landingPath} missing CN RTS link`);
        assert.ok(html.includes('href="/pt/icms/sp"'), `${landingPath} missing SP ICMS link`);
      }
    } finally {
      await ctx.cleanup();
    }
  });

  it('serves the IndexNow verification key file and ecosystem cross-links in /llms.txt', async () => {
    const ctx = await startSeoTestServer();
    try {
      const keyRes = await fetch(`${ctx.baseUrl}/${DEFAULT_INDEXNOW_KEY}.txt`);
      assert.equal(keyRes.status, 200);
      assert.match(keyRes.headers.get('content-type') ?? '', /^text\/plain; charset=utf-8/i);
      assert.equal(await keyRes.text(), DEFAULT_INDEXNOW_KEY);

      const llmsRes = await fetch(`${ctx.baseUrl}/llms.txt`);
      assert.equal(llmsRes.status, 200);
      const llmsTxt = await llmsRes.text();
      assert.ok(llmsTxt.includes('https://glama.ai/router/sellers/brazil-trade-intel'));
      assert.ok(llmsTxt.includes('io.github.jimmer-code/brazil-trade-intel'));
      assert.ok(llmsTxt.includes('https://apify.com/jimmer_intel/or-tools-optimizer'));
      assert.ok(llmsTxt.includes('https://apify.com/jimmer_intel/global-macro-brief-intel'));
      assert.ok(llmsTxt.includes('/.well-known/agent-card.json'));
      assert.ok(llmsTxt.includes('/.well-known/mcp.json'));
      assert.ok(llmsTxt.includes('/.well-known/pricing'));
    } finally {
      await ctx.cleanup();
    }
  });

  it('serves A2A agent card, MCP manifest, machine-readable pricing, /ai.txt, and HEAD without inflating PV', async () => {
    const ctx = await startSeoTestServer({ adminToken: 'discovery_admin_secret' });
    try {
      for (const path of ['/.well-known/agent-card.json', '/.well-known/agent.json']) {
        const res = await fetch(`${ctx.baseUrl}${path}`);
        assert.equal(res.status, 200, `${path} expected 200`);
        assert.match(res.headers.get('content-type') ?? '', /^application\/json/i);
        const card = (await res.json()) as {
          name: string;
          url: string;
          interfaces: { mcp: { url: string; registryId: string } };
          skills: Array<{ id: string }>;
        };
        assert.equal(card.name, 'Brazil Trade Intel');
        assert.equal(card.url, 'https://br.acity.me');
        assert.equal(card.interfaces.mcp.url, 'https://br.acity.me/mcp');
        assert.equal(card.interfaces.mcp.registryId, 'io.github.jimmer-code/brazil-trade-intel');
        assert.ok(card.skills.some(s => s.id === 'calculate_brazil_landed_cost'));
        assert.ok(card.skills.some(s => s.id === 'get_brazil_trade_intel'));
      }

      for (const path of ['/.well-known/mcp.json', '/.well-known/mcp']) {
        const res = await fetch(`${ctx.baseUrl}${path}`);
        assert.equal(res.status, 200, `${path} expected 200`);
        const manifest = (await res.json()) as { transport: string; endpoint: string; tools: Array<{ name: string }> };
        assert.equal(manifest.transport, 'streamable-http');
        assert.equal(manifest.endpoint, 'https://br.acity.me/mcp');
        assert.equal(manifest.tools.length, 2);
      }

      for (const path of ['/.well-known/pricing', '/.well-known/monetization']) {
        const res = await fetch(`${ctx.baseUrl}${path}`);
        assert.equal(res.status, 200, `${path} expected 200`);
        const pricing = (await res.json()) as {
          currency: string;
          plans: Array<{ code: string; priceUsd: number }>;
          payPerCall: { glamaRouter: { url: string }; apifyPayPerEvent: { url: string } };
        };
        assert.equal(pricing.currency, 'USD');
        assert.ok(pricing.plans.some(p => p.code === 'starter_credits' && p.priceUsd === 19));
        assert.equal(pricing.payPerCall.glamaRouter.url, 'https://glama.ai/router/sellers/brazil-trade-intel');
        assert.equal(pricing.payPerCall.apifyPayPerEvent.url, 'https://apify.com/jimmer_intel/brazil-trade-intel');
      }

      // /ai.txt alias matches /llms.txt
      const aiTxtRes = await fetch(`${ctx.baseUrl}/ai.txt`);
      assert.equal(aiTxtRes.status, 200);
      assert.ok((await aiTxtRes.text()).startsWith('# Brazil Trade Intel'));

      // Unsupported protocols remain honest 404s
      assert.equal((await fetch(`${ctx.baseUrl}/.well-known/x402`)).status, 404);
      assert.equal((await fetch(`${ctx.baseUrl}/.well-known/oauth-protected-resource`)).status, 404);

      // HEAD works on public pages, discovery JSON, and SEO pages without counting PV
      for (const headPath of ['/', '/cn', '/pt', '/llms.txt', '/.well-known/agent-card.json', '/pt/icms/sp']) {
        const res = await fetch(`${ctx.baseUrl}${headPath}`, { method: 'HEAD' });
        assert.equal(res.status, 200, `HEAD ${headPath} expected 200`);
        assert.ok(Number(res.headers.get('content-length')) > 0, `HEAD ${headPath} should include content-length`);
        assert.equal(await res.text(), '', `HEAD ${headPath} must have empty body`);
      }

      const headMcp = await fetch(`${ctx.baseUrl}/mcp`, { method: 'HEAD' });
      assert.equal(headMcp.status, 405);
      assert.equal(headMcp.headers.get('allow'), 'POST, OPTIONS');
      assert.equal(await headMcp.text(), '');

      // Verify HEAD /pt/icms/sp did not record an SEO page view
      const statsRes = await fetch(`${ctx.baseUrl}/v1/admin/stats`, {
        headers: { authorization: 'Bearer discovery_admin_secret' },
      });
      const stats = (await statsRes.json()) as { seoTopPages: Array<{ path: string; views: number }> };
      assert.deepEqual(stats.seoTopPages, []);
    } finally {
      await ctx.cleanup();
    }
  });
});
