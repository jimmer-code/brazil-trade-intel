import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  REMESSA_CONFORME_ICMS_PCT,
  STATE_INTERNAL_ICMS_PCT,
  calculateFormalImport,
  calculateMarketplaceMargin,
  calculateRemessaConforme,
  computeDifalPct,
  evaluateLandedCost,
  getInterstateIcmsPct,
  getStateFreightReference,
  parseLandedCostRequest,
} from '../src/tax-engine.ts';
import { BRAZIL_UF_CODES, ValidationError } from '../src/types.ts';

describe('27-UF ICMS / DIFAL tables', () => {
  it('covers all 27 Brazilian UFs with valid rates and PA 19% RTS rate for 2026', () => {
    assert.equal(BRAZIL_UF_CODES.length, 27);
    assert.equal(Object.keys(STATE_INTERNAL_ICMS_PCT).length, 27);
    assert.equal(Object.keys(REMESSA_CONFORME_ICMS_PCT).length, 27);

    for (const uf of BRAZIL_UF_CODES) {
      const internal = STATE_INTERNAL_ICMS_PCT[uf];
      const rts = REMESSA_CONFORME_ICMS_PCT[uf];
      const ref = getStateFreightReference(uf);
      assert.ok(internal >= 17 && internal <= 23, `Unexpected internal ICMS for ${uf}: ${internal}`);
      assert.ok(rts >= 17 && rts <= 20, `Unexpected RTS ICMS for ${uf}: ${rts}`);
      assert.ok(ref.relativeFreightMultiplier >= 1);
      assert.ok(ref.typicalTransitDaysMin <= ref.typicalTransitDaysMax);
    }

    assert.equal(REMESSA_CONFORME_ICMS_PCT.PA, 19);
    assert.equal(REMESSA_CONFORME_ICMS_PCT.SP, 17);
    assert.equal(REMESSA_CONFORME_ICMS_PCT.AC, 20);
    assert.equal(REMESSA_CONFORME_ICMS_PCT.AP, 17);
    assert.equal(STATE_INTERNAL_ICMS_PCT.MA, 23);
    assert.equal(STATE_INTERNAL_ICMS_PCT.PI, 22.5);
    assert.equal(STATE_INTERNAL_ICMS_PCT.RJ, 22);
    assert.equal(STATE_INTERNAL_ICMS_PCT.SE, 20);
  });

  it('computes interstate ICMS and DIFAL per Resolucao do Senado 22/1989 and 13/2012', () => {
    assert.equal(getInterstateIcmsPct('SP', 'SP', 'domestic'), null);
    assert.equal(computeDifalPct('SP', 'SP', 'domestic'), 0);

    // Domestic SP -> Sul/Sudeste (except ES) = 12%; SP -> ES/Norte/Nordeste/CO = 7%
    assert.equal(getInterstateIcmsPct('SP', 'RJ', 'domestic'), 12);
    assert.equal(computeDifalPct('SP', 'RJ', 'domestic'), 10); // 22 (20% + 2% FECP) - 12
    assert.equal(getInterstateIcmsPct('SP', 'BA', 'domestic'), 7);
    assert.equal(computeDifalPct('SP', 'BA', 'domestic'), 13.5); // 20.5 - 7
    assert.equal(getInterstateIcmsPct('SP', 'ES', 'domestic'), 7);
    assert.equal(computeDifalPct('SP', 'ES', 'domestic'), 10); // 17 - 7

    // Non-Sul/Sudeste (or ES) origin -> 12%
    assert.equal(getInterstateIcmsPct('ES', 'SP', 'domestic'), 12);
    assert.equal(getInterstateIcmsPct('BA', 'SP', 'domestic'), 12);
    assert.equal(computeDifalPct('BA', 'SP', 'domestic'), 6); // 18 - 12

    // Imported interstate goods carry flat 4%
    assert.equal(getInterstateIcmsPct('SP', 'RJ', 'imported'), 4);
    assert.equal(computeDifalPct('SP', 'RJ', 'imported'), 18); // 22 (20% + 2% FECP) - 4
    assert.equal(getInterstateIcmsPct('SC', 'MA', 'imported'), 4);
    assert.equal(computeDifalPct('SC', 'MA', 'imported'), 19); // 23 - 4
  });
});

describe('Remessa Conforme (RTS) calculation (Lei 15.502/2026)', () => {
  it('calculates RTS <= $50 with 0% II and ICMS por dentro (SP 17% and PA 19%)', () => {
    const sp = calculateRemessaConforme({
      customsValueUsd: 40,
      destinationUf: 'SP',
      usdBrlRate: 5.5,
    });
    assert.equal(sp.eligible, true);
    assert.equal(sp.tier, 'up_to_50_usd');
    assert.equal(sp.iiRatePct, 0);
    assert.equal(sp.iiDeductionUsd, 0);
    assert.equal(sp.iiUsd, 0);
    assert.equal(sp.icmsRatePct, 17);
    assert.equal(sp.icmsUsd, 8.19);
    assert.equal(sp.totalTaxesUsd, 8.19);
    assert.equal(sp.landedCostUsd, 48.19);

    const pa = calculateRemessaConforme({
      customsValueUsd: 40,
      destinationUf: 'PA',
      usdBrlRate: 5.5,
    });
    assert.equal(pa.eligible, true);
    assert.equal(pa.tier, 'up_to_50_usd');
    assert.equal(pa.iiRatePct, 0);
    assert.equal(pa.iiDeductionUsd, 0);
    assert.equal(pa.iiUsd, 0);
    assert.equal(pa.icmsRatePct, 19);
    // 40 / (1 - 0.19) = 49.3827... -> 49.38
    assert.equal(pa.icmsBaseUsd, 49.38);
    assert.equal(pa.icmsUsd, 9.38);
    assert.equal(pa.totalTaxesUsd, 9.38);
    assert.equal(pa.landedCostUsd, 49.38);
    assert.equal(pa.landedCostBrl, 271.6);
  });

  it('calculates RTS > $50 and <= $3,000 with 60% II minus $30 deduction', () => {
    const res = calculateRemessaConforme({
      customsValueUsd: 100,
      destinationUf: 'SP',
      usdBrlRate: 5.0,
    });

    assert.equal(res.eligible, true);
    assert.equal(res.tier, 'above_50_up_to_3000_usd');
    assert.equal(res.iiRatePct, 60);
    assert.equal(res.iiDeductionUsd, 30);
    assert.equal(res.iiUsd, 30);
    assert.equal(res.icmsRatePct, 17);
    // (100 + 30) / 0.83 = 156.6265... -> 156.63
    assert.equal(res.icmsBaseUsd, 156.63);
    assert.equal(res.icmsUsd, 26.63);
    assert.equal(res.totalTaxesUsd, 56.63);
    assert.equal(res.landedCostUsd, 156.63);
    assert.equal(res.landedCostBrl, 783.13);
  });

  it('marks RTS > $3,000 as ineligible and recommends formal_import', () => {
    const res = calculateRemessaConforme({
      customsValueUsd: 3000.01,
      destinationUf: 'SP',
      usdBrlRate: 5.5,
    });

    assert.equal(res.eligible, false);
    assert.equal(res.tier, 'exceeds_3000_usd');
    assert.equal(res.recommendedRegime, 'formal_import');
    assert.ok(res.reason?.includes('3000'));
    assert.equal(res.totalTaxesUsd, 0);
  });
});

describe('Formal import cascading tax calculation', () => {
  it('computes II, IPI on (CIF+II), PIS, COFINS, prorated Siscomex, ICMS por dentro, and DIFAL', () => {
    const res = calculateFormalImport({
      customsValueUsd: 100,
      destinationUf: 'RJ',
      originUf: 'SP',
      usdBrlRate: 5.5,
      options: {
        iiRatePct: 18,
        ipiRatePct: 10,
        pisRatePct: 2.1,
        cofinsRatePct: 9.65,
        siscomexFeeUsd: 35,
        unitsPerShipment: 10,
        goodsOrigin: 'imported',
      },
    });

    // ii=18, ipiBase=118, ipi=11.8, pis=2.1, cofins=9.65, siscomex=3.5
    // baseBeforeIcms = 100 + 18 + 11.8 + 2.1 + 9.65 + 3.5 = 145.05
    // icmsBase (RJ internal 20% + 2% FECP = 22%) = 145.05 / 0.78 = 185.9615...
    // icms = 40.9115...
    assert.equal(res.iiUsd, 18);
    assert.equal(res.ipiBaseUsd, 118);
    assert.equal(res.ipiUsd, 11.8);
    assert.equal(res.pisUsd, 2.1);
    assert.equal(res.cofinsUsd, 9.65);
    assert.equal(res.siscomexFeeAllocatedUsd, 3.5);
    assert.equal(res.icmsRatePct, 22);
    assert.equal(res.fecpPct, 2);
    assert.equal(res.icmsBaseUsd, 185.96);
    assert.equal(res.icmsUsd, 40.91);
    assert.equal(res.landedCostUsd, 185.96);
    assert.equal(res.interstateIcmsPct, 4);
    assert.equal(res.difalPct, 18);
  });

  it('compares RTS and formal import and picks the cheaper eligible regime', () => {
    const parsedLow = parseLandedCostRequest({
      fobUsd: 25,
      freightUsd: 5,
      destinationUf: 'SP',
      regime: 'compare',
      formalImport: { unitsPerShipment: 1 },
    });
    assert.equal(parsedLow.ok, true);
    if (!parsedLow.ok) return;
    const lowEval = evaluateLandedCost(parsedLow.value, 5.5);
    assert.equal(lowEval.recommendedRegime, 'remessa_conforme');
    assert.ok((lowEval.savingsUsd ?? 0) > 0);

    const parsedHigh = parseLandedCostRequest({
      fobUsd: 4000,
      destinationUf: 'SP',
      regime: 'compare',
    });
    assert.equal(parsedHigh.ok, true);
    if (!parsedHigh.ok) return;
    const highEval = evaluateLandedCost(parsedHigh.value, 5.5);
    assert.equal(highEval.recommendedRegime, 'formal_import');
    assert.equal(highEval.remessaConforme?.eligible, false);
    assert.equal(highEval.marketplaces.length, 4);
  });
});

describe('Marketplace net margins & price-cliff detector', () => {
  it('flags Mercado Livre R$79 mandatory free-shipping cliff', () => {
    const near = calculateMarketplaceMargin({
      channel: 'mercadolivre',
      landedCostBrl: 35,
      usdBrlRate: 5.5,
      options: {
        retailPriceBrl: 75,
        tiktokShippingProgram: true,
        mercadoLivrePlan: 'classico',
        mercadoLivreFulfillment: 'flex',
        amazonPlan: 'professional',
      },
    });
    assert.equal(near.fixedFeeBrl, 6.75);
    assert.equal(near.cliffWarnings[0]?.cliffKey, 'ml_free_shipping_79');
    assert.equal(near.cliffWarnings[0]?.status, 'approaching');
    assert.equal(near.cliffWarnings[0]?.recommendedBelowBrl, 78.9);

    const crossed = calculateMarketplaceMargin({
      channel: 'mercadolivre',
      landedCostBrl: 35,
      usdBrlRate: 5.5,
      options: {
        retailPriceBrl: 85,
        tiktokShippingProgram: true,
        mercadoLivrePlan: 'premium',
        mercadoLivreFulfillment: 'full',
        amazonPlan: 'professional',
      },
    });
    assert.equal(crossed.commissionPct, 17);
    assert.equal(crossed.fixedFeeBrl, 0);
    assert.equal(crossed.cliffWarnings[0]?.status, 'crossed');
    assert.equal(crossed.cliffWarnings[0]?.recommendedBelowBrl, 78.9);
  });

  it('applies Shopee R$80 / R$100 / R$200 fee-jump cliffs accurately', () => {
    const baseOpts = {
      tiktokShippingProgram: true,
      mercadoLivrePlan: 'classico' as const,
      mercadoLivreFulfillment: 'full' as const,
      amazonPlan: 'professional' as const,
    };

    const t1 = calculateMarketplaceMargin({
      channel: 'shopee_br',
      landedCostBrl: 30,
      usdBrlRate: 5.5,
      options: { ...baseOpts, retailPriceBrl: 79.9 },
    });
    assert.equal(t1.tierKey, 'shopee_lt_80');
    assert.equal(t1.commissionPct, 20);
    assert.equal(t1.fixedFeeBrl, 4.5);
    assert.equal(t1.cliffWarnings.some(w => w.cliffKey === 'shopee_fee_jump_80' && w.status === 'approaching'), true);

    const t2 = calculateMarketplaceMargin({
      channel: 'shopee_br',
      landedCostBrl: 30,
      usdBrlRate: 5.5,
      options: { ...baseOpts, retailPriceBrl: 82 },
    });
    assert.equal(t2.tierKey, 'shopee_80_to_99_99');
    assert.equal(t2.commissionPct, 14);
    assert.equal(t2.fixedFeeBrl, 16);
    assert.equal(t2.cliffWarnings.some(w => w.cliffKey === 'shopee_fee_jump_80' && w.status === 'crossed'), true);

    const t3 = calculateMarketplaceMargin({
      channel: 'shopee_br',
      landedCostBrl: 40,
      usdBrlRate: 5.5,
      options: { ...baseOpts, retailPriceBrl: 120 },
    });
    assert.equal(t3.tierKey, 'shopee_100_to_199_99');
    assert.equal(t3.fixedFeeBrl, 20);
    assert.equal(t3.cliffWarnings[0]?.cliffKey, 'shopee_fee_jump_100');

    const t4 = calculateMarketplaceMargin({
      channel: 'shopee_br',
      landedCostBrl: 60,
      usdBrlRate: 5.5,
      options: { ...baseOpts, retailPriceBrl: 220 },
    });
    assert.equal(t4.tierKey, 'shopee_gte_200');
    assert.equal(t4.fixedFeeBrl, 26);
    assert.equal(t4.cliffWarnings[0]?.cliffKey, 'shopee_fee_jump_200');
  });

  it('caps TikTok Shop 6% Shipping Fee Program at R$50 and supports targetMarginPct solving', () => {
    const low = calculateMarketplaceMargin({
      channel: 'tiktok_shop_br',
      landedCostBrl: 20,
      usdBrlRate: 5.0,
      options: {
        retailPriceBrl: 45,
        tiktokShippingProgram: true,
        mercadoLivrePlan: 'classico',
        mercadoLivreFulfillment: 'full',
        amazonPlan: 'professional',
      },
    });
    assert.equal(low.tierKey, 'tiktok_lt_50');
    assert.equal(low.commissionPct, 10);
    assert.equal(low.fixedFeeBrl, 4);
    assert.equal(low.shippingProgramFeeBrl, 2.7); // 6% of 45

    const high = calculateMarketplaceMargin({
      channel: 'tiktok_shop_br',
      landedCostBrl: 400,
      usdBrlRate: 5.0,
      options: {
        retailPriceBrl: 1000,
        tiktokShippingProgram: true,
        mercadoLivrePlan: 'classico',
        mercadoLivreFulfillment: 'full',
        amazonPlan: 'professional',
      },
    });
    assert.equal(high.tierKey, 'tiktok_gte_50');
    assert.equal(high.commissionPct, 6);
    assert.equal(high.fixedFeeBrl, 6);
    assert.equal(high.shippingProgramFeeBrl, 50); // capped

    const solved = calculateMarketplaceMargin({
      channel: 'tiktok_shop_br',
      landedCostBrl: 50,
      usdBrlRate: 5.0,
      options: {
        targetMarginPct: 20,
        tiktokShippingProgram: true,
        mercadoLivrePlan: 'classico',
        mercadoLivreFulfillment: 'full',
        amazonPlan: 'professional',
      },
    });
    assert.equal(solved.retailPriceSource, 'target_margin');
    assert.ok(solved.retailPriceBrl !== null);
    assert.ok((solved.netMarginPct ?? 0) >= 20, `Expected margin >= 20%, got ${solved.netMarginPct}`);
  });

  it('calculates Amazon BR individual fixed fee and R$79 fulfillment cliff', () => {
    const res = calculateMarketplaceMargin({
      channel: 'amazon_br',
      landedCostBrl: 35,
      usdBrlRate: 5.5,
      options: {
        retailPriceBrl: 80,
        tiktokShippingProgram: true,
        mercadoLivrePlan: 'classico',
        mercadoLivreFulfillment: 'full',
        amazonPlan: 'individual',
      },
    });
    assert.equal(res.tierKey, 'amazon_individual');
    assert.equal(res.commissionPct, 14);
    assert.equal(res.fixedFeeBrl, 2);
    assert.equal(res.cliffWarnings[0]?.cliffKey, 'amazon_fulfillment_cliff_79');
    assert.equal(res.cliffWarnings[0]?.status, 'crossed');
  });
});

describe('Boundary validation', () => {
  it('returns structured ValidationError issues for invalid inputs', () => {
    const bad = parseLandedCostRequest({
      fobUsd: -10,
      freightUsd: 'oops',
      destinationUf: 'ZZ',
      cep: '1234',
      regime: 'invalid_regime',
      ncmChapter: '33',
      productKeyword: 'a',
      formalImport: { iiRatePct: 150, unitsPerShipment: 1.5 },
      marketplace: { channel: 'ebay', targetMarginPct: 99 },
    });

    assert.equal(bad.ok, false);
    if (bad.ok) return;
    assert.ok(bad.error instanceof ValidationError);
    assert.equal(bad.error.code, 'VALIDATION_ERROR');
    const fields = new Set(bad.error.issues.map(i => i.field));
    assert.ok(fields.has('fobUsd'));
    assert.ok(fields.has('freightUsd'));
    assert.ok(fields.has('destinationUf'));
    assert.ok(fields.has('cep'));
    assert.ok(fields.has('regime'));
    assert.ok(fields.has('ncmChapter'));
    assert.ok(fields.has('productKeyword'));
    assert.ok(fields.has('formalImport.iiRatePct') || fields.has('iiRatePct'));
    assert.ok(fields.has('channel'));
    assert.ok(fields.has('targetMarginPct'));
  });

  it('normalizes valid CEPs and UF casing', () => {
    const ok = parseLandedCostRequest({
      fobUsd: 45,
      cep: '01310-100',
      destinationUf: 'pa',
      ncmChapter: '3304',
      productKeyword: 'serum',
    });
    assert.equal(ok.ok, true);
    if (!ok.ok) return;
    assert.equal(ok.value.cep, '01310100');
    assert.equal(ok.value.destinationUf, 'PA');
    assert.equal(ok.value.destinationUfExplicit, true);
    assert.equal(ok.value.regime, 'compare');
  });

  it('supports domestic_brl mode for Brazilian local sellers with Simples Nacional tax and marketplace cliffs', () => {
    const bad = parseLandedCostRequest({ regime: 'domestic_brl' });
    assert.equal(bad.ok, false);
    if (!bad.ok) {
      assert.ok(bad.error.issues.some(i => i.field === 'unitCostBrl'));
    }

    const parsed = parseLandedCostRequest({
      regime: 'domestic_brl',
      unitCostBrl: 80,
      localFreightBrl: 5,
      domesticTaxPct: 6,
      destinationUf: 'BA',
      channel: 'shopee_br',
      retailPriceBrl: 199,
    });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const evalRes = evaluateLandedCost(parsed.value, 5.68);
    assert.equal(evalRes.recommendedRegime, 'domestic_brl');
    assert.equal(evalRes.remessaConforme, null);
    assert.equal(evalRes.formalImport, null);
    assert.equal(evalRes.activeLandedCostBrl, 85);
    assert.equal(evalRes.domesticBrl?.domesticTaxPct, 6);
    assert.equal(evalRes.domesticBrl?.difalFromOriginPct, 13.5); // BA 20.5% - 7% domestic interstate from SP

    const mp = evalRes.marketplaces[0]!;
    // Shopee R$199: 14% commission (27.86) + R$20 fixed + 6% Simples (11.94) + R$85 cost => net R$54.20
    assert.equal(mp.domesticTaxPct, 6);
    assert.equal(mp.domesticTaxBrl, 11.94);
    assert.equal(mp.netProfitBrl, 54.2);
    assert.ok(mp.cliffWarnings.some(w => w.cliffKey === 'shopee_fee_jump_100' && w.status === 'crossed'));
    // Break-even must cover cost (85) + fixed fee (20) over (1 - 0.14 - 0.06) = 0.80 => R$131.25
    assert.equal(mp.breakEvenRetailPriceBrl, 131.25);
  });
});
