export type PlanCode = 'starter_credits' | 'pro_monthly' | 'scale_monthly';

export type PlanBillingType = 'one_time' | 'monthly';

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  priceUsd: number;
  priceUsdCents: number;
  billing: PlanBillingType;
  credits: number;
  creditsLabel: string;
  description: string;
  envVar: 'CREEM_PRODUCT_STARTER' | 'CREEM_PRODUCT_PRO' | 'CREEM_PRODUCT_SCALE';
  features: readonly string[];
}

export const PLANS: Readonly<Record<PlanCode, PlanDefinition>> = {
  starter_credits: {
    code: 'starter_credits',
    name: 'Starter Credits',
    priceUsd: 19,
    priceUsdCents: 1900,
    billing: 'one_time',
    credits: 5000,
    creditsLabel: '5,000 credits (never expires)',
    description: 'Pay-as-you-go pack for cross-border sellers testing SKUs and marketplace margins.',
    envVar: 'CREEM_PRODUCT_STARTER',
    features: [
      '5,000 API & MCP credits',
      'Credits never expire',
      '2026 Remessa Conforme & formal import engine',
      'All 27 Brazilian UFs + 4 marketplace fee cliffs',
    ],
  },
  pro_monthly: {
    code: 'pro_monthly',
    name: 'Pro Monthly',
    priceUsd: 49,
    priceUsdCents: 4900,
    billing: 'monthly',
    credits: 25000,
    creditsLabel: '25,000 credits / month',
    description: 'For merchandising teams, ERP plugins, and AI pricing agents running daily SKU evaluations.',
    envVar: 'CREEM_PRODUCT_PRO',
    features: [
      '25,000 API & MCP credits every month',
      'Live BCB PTAX FX & Frankfurter USD/CNY cross-rate',
      'CEP-to-UF routing (BrasilAPI v2 + ViaCEP fallback)',
      'MDIC Comex Stat NCM trend & ANVISA barrier checks',
    ],
  },
  scale_monthly: {
    code: 'scale_monthly',
    name: 'Scale Monthly',
    priceUsd: 149,
    priceUsdCents: 14900,
    billing: 'monthly',
    credits: 100000,
    creditsLabel: '100,000 credits / month',
    description: 'High-throughput billing tier for sourcing platforms, logistics SaaS, and automated agents.',
    envVar: 'CREEM_PRODUCT_SCALE',
    features: [
      '100,000 API & MCP credits every month',
      'Streamable JSON-RPC 2.0 MCP & REST endpoints',
      'Full 27-UF ICMS / DIFAL & formal import cascading tax',
      'Zero-PII audit-friendly usage ledger',
    ],
  },
};

export const PLAN_LIST: readonly PlanDefinition[] = [
  PLANS.starter_credits,
  PLANS.pro_monthly,
  PLANS.scale_monthly,
];

export function isPlanCode(value: unknown): value is PlanCode {
  return typeof value === 'string' && value in PLANS;
}

export function getPlanByCode(code: unknown): PlanDefinition | null {
  return isPlanCode(code) ? PLANS[code] : null;
}

export function getProductIdForPlan(
  planCode: PlanCode,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const plan = PLANS[planCode];
  const raw = env[plan.envVar]?.trim();
  return raw && raw.length > 0 ? raw : null;
}

export function getPlanByProductId(
  productId: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): PlanDefinition | null {
  if (!productId || productId.trim().length === 0) return null;
  const target = productId.trim();
  for (const plan of PLAN_LIST) {
    const configured = env[plan.envVar]?.trim();
    if (configured && configured === target) {
      return plan;
    }
  }
  return null;
}

export function resolvePlan(
  input: { planCode?: string | null; productId?: string | null },
  env: NodeJS.ProcessEnv = process.env,
): PlanDefinition | null {
  if (input.planCode) {
    const byCode = getPlanByCode(input.planCode);
    if (byCode) return byCode;
  }
  if (input.productId) {
    return getPlanByProductId(input.productId, env);
  }
  return null;
}
