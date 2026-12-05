import { isZhihuCommunity } from "./format";
import { calculateUnitProfit, calculateProfitGap, evidenceLandingPrice } from "./money";
import type { Analysis, Evidence, Market, Verdict } from "./types";

type MarketIssue = "below-target" | "zero-revenue" | "missing-costs" | "missing-demand" | "missing-checkout" |
  "missing-comparable" | "above-comparable-range";

export function assessMarket(market: Market, evidence: Evidence[]) {
  const localEvidence = evidence.filter((item) => item.country === market.candidate.country && !isZhihuCommunity(item));
  const prices = localEvidence.filter((item) => item.kind === "price" && item.price);
  const byProduct = new Map<string, { item: Evidence; value: number }>();
  for (const item of prices) {
    const product = item.product.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
    const value = evidenceLandingPrice(item.price, market.costs.currency);
    if (!product || value === null || !Number.isFinite(value)) continue;
    const existing = byProduct.get(product);
    if (!existing || value < existing.value) byProduct.set(product, { item, value });
  }
  const comparable = [...byProduct.values()];
  const values = comparable.map(({ value }) => value);
  const priceLow = values.length ? Math.min(...values) : null;
  const priceHigh = values.length ? Math.max(...values) : null;
  const hasDemand = localEvidence.some((item) => item.kind === "demand" && market.demand.evidenceIds.includes(item.id));

  const { costs, checkoutPrice: checkout } = market;
  const unitProfit = calculateUnitProfit(costs);
  const profitGap = calculateProfitGap(unitProfit, costs.profit);
  const gapShare = profitGap !== null && costs.revenue ? profitGap / costs.revenue : null;
  const priceHeadroom = checkout !== null && priceHigh !== null ? (priceHigh > 0 ? (priceHigh - checkout) / priceHigh : 0) : null;
  const issues: MarketIssue[] = [];
  if (costs.revenue === 0) issues.push("zero-revenue");
  if (profitGap !== null && profitGap < 0) issues.push("below-target");
  if (profitGap === null) issues.push("missing-costs");
  if (!hasDemand) issues.push("missing-demand");
  if (checkout === null) issues.push("missing-checkout");
  if (priceHigh === null) issues.push("missing-comparable");
  if (checkout !== null && priceHigh !== null && checkout > priceHigh) issues.push("above-comparable-range");

  let verdict: Verdict = "trial";
  if (issues.includes("below-target") || issues.includes("zero-revenue")) verdict = "adjust";
  else if (profitGap === null || !hasDemand || checkout === null || priceHigh === null) verdict = "research";
  else if (checkout > priceHigh) verdict = "adjust";

  return {
    market, prices, comparable, sampleCount: comparable.length, priceLow, priceHigh, hasDemand,
    checkout, unitProfit, profitGap, gapShare, priceHeadroom, verdict, issues,
  };
}

type MarketAssessment = ReturnType<typeof assessMarket>;
type TrialMarket = MarketAssessment & { unitProfit: number; profitGap: number; gapShare: number; priceHeadroom: number };
type RankingBasis = "single" | "profit-gap" | "profit-gap-share" | "price-headroom" | "candidate-order" | "none";

function isTrial(assessment: MarketAssessment): assessment is TrialMarket {
  return assessment.verdict === "trial" && assessment.unitProfit !== null && assessment.profitGap !== null &&
    assessment.gapShare !== null && assessment.priceHeadroom !== null;
}

function relativeDifference(a: number, b: number): number {
  const difference = a - b;
  return Math.abs(difference) > Number.EPSILON ? difference : 0;
}

function rankTrials(trials: TrialMarket[], candidateOrder: Map<string, number>) {
  const useShare = new Set(trials.map(({ market }) => market.costs.currency)).size > 1;
  const economics = (a: TrialMarket, b: TrialMarket) => useShare
    ? relativeDifference(a.gapShare, b.gapShare)
    : a.profitGap - b.profitGap;
  const price = (a: TrialMarket, b: TrialMarket) => relativeDifference(a.priceHeadroom, b.priceHeadroom);
  const position = ({ market }: TrialMarket) => candidateOrder.get(market.candidate.country) ?? candidateOrder.size;
  const [preferred = null, alternative = null] = [...trials].sort((a, b) =>
    economics(b, a) || price(b, a) || position(a) - position(b));
  const basis: RankingBasis = !preferred ? "none" : !alternative ? "single"
    : economics(preferred, alternative) ? (useShare ? "profit-gap-share" : "profit-gap")
    : price(preferred, alternative) ? "price-headroom" : "candidate-order";
  return { preferred, alternative, basis, useShare };
}

function findCostChange(preferred: TrialMarket, trials: TrialMarket[], candidateOrder: Map<string, number>) {
  const { costs, candidate } = preferred.market;
  const { fulfillment, revenue } = costs;
  if (fulfillment === null || !revenue) return null;

  const firstAfterIncrease = (cents: number) => {
    const unitProfit = calculateUnitProfit({ ...costs, fulfillment: fulfillment + cents / 100 });
    const profitGap = calculateProfitGap(unitProfit, costs.profit);
    const updated = unitProfit !== null && profitGap !== null && profitGap >= 0
      ? trials.map((trial) => trial === preferred ? { ...preferred, unitProfit, profitGap, gapShare: profitGap / revenue } : trial)
      : trials.filter((trial) => trial !== preferred);
    return rankTrials(updated, candidateOrder).preferred;
  };

  // Search in the same cent increments used for displayed profit figures. A tie can still favor the current choice.
  let high = Math.round(preferred.profitGap * 100) + 1;
  if (!Number.isSafeInteger(high)) return null;
  let low = 1;
  while (low < high) {
    const midpoint = low + Math.floor((high - low) / 2);
    if (firstAfterIncrease(midpoint)?.market.candidate.country === candidate.country) low = midpoint + 1;
    else high = midpoint;
  }
  const replacement = firstAfterIncrease(low);
  if (replacement?.market.candidate.country === candidate.country) return null;
  return {
    additionalFulfillment: low / 100,
    outcome: replacement ? "alternative" as const : "no-preference" as const,
    replacement,
  };
}

export function rankMarkets(analysis: Analysis) {
  const assessments = analysis.markets.map((market) => assessMarket(market, analysis.evidence));
  const trials = assessments.filter(isTrial);
  const candidateOrder = new Map(analysis.candidates.map(({ country }, index) => [country, index]));
  const ranking = rankTrials(trials, candidateOrder);
  return { assessments, ...ranking };
}

export function compareMarkets(analysis: Analysis) {
  const ranking = rankMarkets(analysis);
  const { assessments } = ranking;
  const trials = assessments.filter(isTrial);
  const candidateOrder = new Map(analysis.candidates.map(({ country }, index) => [country, index]));
  const costChange = ranking.preferred ? findCostChange(ranking.preferred, trials, candidateOrder) : null;
  const evidenceReplacement = ranking.preferred ? rankTrials(trials.filter((trial) => trial !== ranking.preferred), candidateOrder).preferred : null;
  return { ...ranking, costChange, evidenceReplacement };
}

// Send the displayed calculations to the model, including edits made since research.
export function decisionContext(analysis: Analysis, comparison: ReturnType<typeof compareMarkets>) {
  return {
    product: analysis.productName ?? "", preferred: comparison.preferred?.market.candidate.country ?? null,
    rankingBasis: comparison.basis,
    shippingChange: comparison.costChange?.additionalFulfillment ?? null,
    markets: comparison.assessments.map((result) => {
      const { market } = result;
      const country = market.candidate.country;
      const relevant = new Set([...(market.aiReview?.observation.evidenceIds ?? []), ...market.demand.evidenceIds,
        ...market.obstacle.evidenceIds, ...result.comparable.map(({ item }) => item.id)]);
      const local = analysis.evidence.filter((e) => e.country === country && e.mode !== "demo");
      const records = [...local.filter((e) => relevant.has(e.id)), ...local.filter((e) => !relevant.has(e.id))].slice(0, 8);
      return { country, name: market.candidate.name, currency: market.costs.currency, verdict: result.verdict,
        sampleCount: result.sampleCount, checkout: result.checkout, priceLow: result.priceLow, priceHigh: result.priceHigh,
        estimatedProfit: result.unitProfit, targetProfit: market.costs.profit,
        differenceToTarget: result.profitGap, missing: result.issues,
        records: records.map((e) => ({ id: e.id, kind: e.kind, product: e.product.slice(0, 250), quote: e.quote.slice(0, 700),
          source: e.source ?? e.mode, date: e.date, referenceOnly: Boolean(e.price?.referenceOnly || (e.price?.sellerExcluded ?? e.price?.reviewPending)),
          priceDetails: e.price ? { amount: e.price.amount, currency: e.price.currency, shipping: e.price.shipping,
            shippingNote: (e.price.shippingNote ?? "").slice(0, 600), matching: e.price.sellerExcluded ? "卖家已排除此条报价，仅供参考。" : (e.price.matchNote ?? "").slice(0, 300) } : null })),
      };
    }),
  };
}
