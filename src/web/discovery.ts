import { PLAN_LIST } from '../billing/plans.ts';

const SERVICE_VERSION = '0.1.0';

export function renderAgentCardJson(baseUrl = 'https://br.acity.me'): Record<string, unknown> {
  const origin = baseUrl.replace(/\/+$/, '');
  return {
    name: 'Brazil Trade Intel',
    description:
      'Zero-PII deterministic Brazil cross-border landed-cost calculator (2026 Lei 15.502 Remessa Conforme vs. formal import, 27-UF ICMS/DIFAL, 4 marketplace fee cliffs) and live official trade connectors (BCB PTAX FX, CEP routing, MDIC Comex Stat NCM trends, ANVISA cosmetics checks).',
    url: origin,
    version: SERVICE_VERSION,
    protocolVersion: '0.2.5',
    documentationUrl: `${origin}/llms.txt`,
    provider: {
      organization: 'Brazil Trade Intel',
      url: origin,
    },
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
    },
    defaultInputModes: ['application/json'],
    defaultOutputModes: ['application/json'],
    authentication: {
      schemes: ['apiKey', 'bearer'],
      description:
        'Public discovery (MCP initialize, tools/list, /v1/demo/landed-cost) requires no auth. Paid REST (/v1/landed-cost) and MCP tools/call accept x-api-key or Authorization: Bearer, or pay-per-call via Glama Router / Apify Store.',
    },
    interfaces: {
      mcp: {
        transport: 'streamable-http',
        url: `${origin}/mcp`,
        registryId: 'io.github.jimmer-code/brazil-trade-intel',
      },
      rest: {
        openApiUrl: `${origin}/openapi.json`,
        demoUrl: `${origin}/v1/demo/landed-cost`,
        paidUrl: `${origin}/v1/landed-cost`,
        sheetsUrl: `${origin}/v1/sheets/calc`,
      },
      marketplaces: {
        glamaRouter: 'https://glama.ai/router/sellers/brazil-trade-intel',
        apifyStore: 'https://apify.com/jimmer_intel/brazil-trade-intel',
      },
    },
    skills: [
      {
        id: 'calculate_brazil_landed_cost',
        name: 'Calculate Brazil Landed Cost (2026)',
        description:
          'Computes 2026 Lei 15.502 Remessa Conforme (<= USD 50 0% II; > USD 50 60% - $30) vs. formal import cascading taxes, 27-UF ICMS/DIFAL, and Shopee/Mercado Livre/TikTok Shop/Amazon Brazil fee cliffs.',
        tags: ['brazil', 'landed-cost', 'remessa-conforme', 'icms', 'ecommerce', 'tax'],
        examples: [
          'Calculate landed cost and Shopee BR margin for a $42 FOB SKU + $6 freight shipped to SP priced at R$329.',
          'Compare Remessa Conforme vs. formal import for a $120 FOB item going to PA (19% RTS ICMS).',
        ],
      },
      {
        id: 'get_brazil_trade_intel',
        name: 'Brazil Trade Intelligence & Official Connectors',
        description:
          'Combines landed-cost modeling with live BCB PTAX FX, CEP-to-UF routing, MDIC Comex Stat NCM monthly trade trends, and ANVISA open cosmetics barrier checks.',
        tags: ['brazil', 'trade', 'bcb-ptax', 'comex-stat', 'anvisa', 'cep', 'ncm'],
        examples: [
          'Resolve CEP 66010-000, fetch NCM 3304 China-to-Brazil Comex Stat trend, and check ANVISA cosmetics keywords.',
        ],
      },
    ],
    relatedAgents: [
      {
        name: 'OR-Tools Optimizer',
        url: 'https://apify.com/jimmer_intel/or-tools-optimizer',
        registryId: 'io.github.jimmer-code/or-tools-optimizer',
        description: 'Deterministic Google OR-Tools CP-SAT 3D carton packing, $50 PO parcel splitting, shift rostering & CVRPTW.',
      },
      {
        name: 'Global Macro Brief Intel',
        url: 'https://apify.com/jimmer_intel/global-macro-brief-intel',
        registryId: 'io.github.jimmer-code/world-intel-actor',
        description: '4x/day geopolitics, 28 IMF PortWatch maritime chokepoints, and live economic/earnings calendars.',
      },
    ],
  };
}

export function renderWellKnownMcpJson(baseUrl = 'https://br.acity.me'): Record<string, unknown> {
  const origin = baseUrl.replace(/\/+$/, '');
  return {
    schemaVersion: '2025-03-26',
    name: 'brazil-trade-intel',
    title: 'Brazil Trade Intel MCP Server',
    version: SERVICE_VERSION,
    registryId: 'io.github.jimmer-code/brazil-trade-intel',
    description:
      'Streamable HTTP JSON-RPC 2.0 MCP server for 2026 Brazil landed cost (Lei 15.502), 27-UF ICMS/DIFAL, marketplace cliffs, BCB PTAX FX, CEP routing, Comex Stat NCM trends, and ANVISA cosmetics checks.',
    transport: 'streamable-http',
    endpoint: `${origin}/mcp`,
    authentication: {
      discovery: 'none',
      toolsCall: ['x-api-key', 'Authorization: Bearer <bti_live_key>', 'Glama Router pay-per-call'],
    },
    tools: [
      {
        name: 'calculate_brazil_landed_cost',
        credits: 1,
        description: 'Deterministic 2026 Brazil landed-cost, 27-UF ICMS/DIFAL & marketplace margin engine.',
      },
      {
        name: 'get_brazil_trade_intel',
        credits: '1-4',
        description: 'Landed-cost calculation plus optional live BCB PTAX, CEP routing, MDIC Comex Stat, and ANVISA check.',
      },
    ],
    links: {
      homepage: origin,
      llmsTxt: `${origin}/llms.txt`,
      openApi: `${origin}/openapi.json`,
      agentCard: `${origin}/.well-known/agent-card.json`,
      pricing: `${origin}/.well-known/pricing`,
      glamaRouter: 'https://glama.ai/router/sellers/brazil-trade-intel',
      apifyStore: 'https://apify.com/jimmer_intel/brazil-trade-intel',
      repository: 'https://github.com/jimmer-code/brazil-trade-intel',
    },
  };
}

export function renderWellKnownPricingJson(baseUrl = 'https://br.acity.me'): Record<string, unknown> {
  const origin = baseUrl.replace(/\/+$/, '');
  return {
    service: 'Brazil Trade Intel',
    version: SERVICE_VERSION,
    currency: 'USD',
    checkoutUrl: `${origin}/#pricing`,
    freeTier: {
      webDemo: {
        endpoint: `${origin}/v1/demo/landed-cost`,
        rateLimit: '15 requests/minute/IP',
        costUsd: 0,
      },
      googleSheetsAndFeishu: {
        endpoint: `${origin}/v1/sheets/calc`,
        guideUrl: `${origin}/sheets`,
        monthlyLimit: 50,
        costUsd: 0,
      },
      mcpDiscovery: {
        endpoint: `${origin}/mcp`,
        methods: ['initialize', 'tools/list', 'ping'],
        costUsd: 0,
      },
    },
    plans: PLAN_LIST.map(p => ({
      code: p.code,
      name: p.name,
      billingType: p.billing,
      priceUsd: p.priceUsd,
      credits: p.credits,
      checkoutEndpoint: `${origin}/v1/checkout`,
    })),
    payPerCall: {
      glamaRouter: {
        url: 'https://glama.ai/router/sellers/brazil-trade-intel',
        tools: {
          calculate_brazil_landed_cost: 0.005,
          get_brazil_trade_intel: 0.01,
        },
      },
      apifyPayPerEvent: {
        url: 'https://apify.com/jimmer_intel/brazil-trade-intel',
        baseEventsUsd: {
          'landed-cost-calculation': 0.004,
          'cep-routing': 0.001,
          'comex-trade-trend': 0.002,
          'anvisa-compliance-check': 0.002,
        },
        note: 'Apify Store tier discounts apply automatically (Bronze -10%, Silver -20%, Gold -30%).',
      },
    },
    affiliateProgram: {
      url: 'https://affiliates.creem.io/join/brazil-trade-partners',
      commissionPct: 25,
      tier2CommissionPct: 5,
    },
    compliance: 'Public Brazil trade & tax reference API only; zero PII; not legal or tax advice.',
  };
}
