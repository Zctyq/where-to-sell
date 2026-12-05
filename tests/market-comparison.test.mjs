import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./bundle.mjs";

const { assessMarket, compareMarkets } = await loadModule("lib/market.ts");
const { assessEvidenceLandingPrice, calculateUnitProfit, calculateProfitGap } = await loadModule("lib/money.ts");

function market(country, fulfillment, currency = "USD", revenue = 30) {
  return {
    candidate: { country, currency },
    costs: { currency, revenue, product: 15, fulfillment, fees: 2, returns: 0, profit: 4 },
    checkoutPrice: revenue,
    demand: { evidenceIds: [`${country}-D`] },
  };
}

function quote(country, product, amount, options = {}) {
  return {
    id: `${country}-${product}`, country, product, url: "https://example.com/quote", kind: "price", mode: "manual",
    price: { amount, shipping: "included", currency: "USD", ...options },
  };
}

function plan(markets, quotes) {
  const candidates = markets.map(({ candidate }) => candidate);
  const demand = candidates.map(({ country }) => ({ id: `${country}-D`, country, url: "https://example.com/demand", kind: "demand" }));
  return { markets, candidates, evidence: [...demand, ...quotes] };
}

test("changing fulfillment changes unit profit and the gap without any other input", () => {
  const { costs } = market("US", 3);
  assert.equal(calculateUnitProfit(costs), 10);
  const profit = calculateUnitProfit({ ...costs, fulfillment: 6 });
  assert.equal(profit, 7);
  assert.equal(calculateProfitGap(profit, 4), 3);
  assert.equal(calculateProfitGap(profit, 7), 0);
  assert.equal(calculateProfitGap(profit, 8), -1);
  assert.equal(calculateProfitGap(profit, null), null);
  assert.equal(calculateUnitProfit({ ...costs, profit: null }), 10);
  assert.equal(calculateUnitProfit({ ...costs, returns: null }), null);
  assert.equal(calculateUnitProfit({ ...costs, fulfillment: 15 }), -2);
  assert.equal(calculateProfitGap(-2, 4), -6);
});

test("a market exactly on target qualifies until its shipping cost rises one cent", () => {
  const candidate = market("US", 9);
  const analysis = plan([candidate], [quote("US", "A", 30)]);
  const equal = compareMarkets(analysis);
  assert.equal(equal.preferred.unitProfit, 4);
  assert.equal(equal.costChange.additionalFulfillment, 0.01);
  candidate.costs.fulfillment += 0.01;
  assert.deepEqual(compareMarkets(analysis).assessments[0].issues, ["below-target"]);
  assert.equal(compareMarkets(analysis).preferred, null);
  Object.assign(candidate.costs, { revenue: 0, product: 0, fulfillment: 0, fees: 0, returns: 0, profit: 0 });
  assert.equal(compareMarkets(analysis).assessments[0].verdict, "adjust");
});

test("the thinner market's fourth ordinary quote increases evidence coverage without changing the choice", () => {
  const analysis = plan([market("US", 3), market("CA", 6)], [
    quote("US", "A", 27), quote("US", "B", 30), quote("US", "C", 36),
    quote("CA", "D", 26), quote("CA", "E", 31), quote("CA", "F", 35),
  ]);
  const before = compareMarkets(analysis);
  analysis.evidence.push(quote("CA", "G", 32));
  const after = compareMarkets(analysis);

  assert.equal(before.alternative.sampleCount, 3);
  assert.equal(after.alternative.sampleCount, 4);
  assert.equal(after.alternative.priceHigh, 35);
  assert.equal(after.alternative.profitGap, 3);
  assert.equal(before.preferred.market.candidate.country, "US");
  assert.equal(after.preferred.market.candidate.country, "US");
  assert.equal(after.preferred.profitGap, 6);
  assert.equal(after.basis, "profit-gap");
  assert.equal(after.costChange.additionalFulfillment, 3.01);
  assert.equal(after.costChange.replacement.market.candidate.country, "CA");

  analysis.markets[0].costs.fulfillment = 6;
  assert.equal(compareMarkets(analysis).basis, "price-headroom");
  analysis.markets[0].costs.fulfillment = 6.01;
  assert.equal(compareMarkets(analysis).preferred.market.candidate.country, "CA");
});

test("correcting the preferred market's price evidence can make it ineligible", () => {
  const analysis = plan([market("US", 3), market("CA", 6)], [
    quote("US", "A", 29), quote("US", "B", 30), quote("US", "C", 37), quote("CA", "D", 34),
  ]);
  assert.equal(compareMarkets(analysis).evidenceReplacement.market.candidate.country, "CA");
  analysis.evidence = analysis.evidence.filter(({ id }) => id !== "US-C");
  assert.equal(compareMarkets(analysis).preferred.market.candidate.country, "US");
  analysis.evidence = analysis.evidence.filter(({ id }) => id !== "US-B");
  const result = compareMarkets(analysis);

  assert.equal(result.preferred.market.candidate.country, "CA");
  assert.equal(result.assessments[0].verdict, "adjust");
  assert.ok(result.assessments[0].issues.includes("above-comparable-range"));
});

test("duplicate and unknown-shipping offers stay viewable without inflating the price ceiling", () => {
  const candidate = market("US", 3);
  const analysis = plan([candidate], [
    quote("US", "Case A", 28), quote("US", " case  Ａ ", 100),
    quote("US", "Case B", 75, { shipping: "unknown" }),
  ]);
  const assessment = assessMarket(candidate, analysis.evidence);
  assert.equal(assessment.prices.length, 3);
  assert.equal(assessment.sampleCount, 1);
  assert.equal(assessment.priceHigh, 28);
  assert.equal(assessment.verdict, "adjust");
});

test("the same foreign quote enters and leaves comparison with its exchange rate and shipping terms", () => {
  const candidate = market("DE", 3);
  const item = quote("DE", "Dated quote", 20, { currency: "EUR", shipping: "excluded", shippingAmount: 5 });
  const analysis = plan([candidate], [item]);
  const assess = () => assessMarket(candidate, analysis.evidence);
  assert.deepEqual(assessEvidenceLandingPrice(item.price, "USD"), { value: null, issue: "rate" });
  assert.equal(assess().sampleCount, 0);

  item.price.fx = { rate: 1.1, toCurrency: "USD", date: "2026-12-03", source: "manual" };
  assert.equal(assess().sampleCount, 1);
  assert.equal(assess().priceHigh, 27.5);
  assert.equal(assessEvidenceLandingPrice(item.price, "CAD").issue, "rate");
  const savedFx = item.price.fx;
  delete item.price.fx;
  assert.equal(assess().sampleCount, 0);
  assert.equal(assess().prices[0].id, item.id);

  item.price.fx = savedFx;
  item.price.shipping = "unknown";
  assert.deepEqual(assessEvidenceLandingPrice(item.price, "USD"), { value: null, issue: "shipping" });
  assert.equal(assess().sampleCount, 0);
  assert.equal(assess().prices[0].price.amount, 20);
});

test("mixed currencies use profit gap as a share of revenue and use stable candidate order for exact ties", () => {
  const mixed = plan([market("US", 3), market("CA", 14, "CAD", 40)], [
    quote("US", "A", 35), quote("CA", "B", 45, { currency: "CAD" }),
  ]);
  const ranked = compareMarkets(mixed);
  assert.equal(ranked.basis, "profit-gap-share");
  assert.equal(ranked.preferred.market.candidate.country, "US");
  assert.equal(ranked.preferred.gapShare, 0.2);
  assert.equal(ranked.alternative.gapShare, 0.125);
  assert.equal(ranked.costChange.additionalFulfillment, 2.26);

  const tied = plan([market("US", 3), market("CA", 3)], [quote("US", "A", 35), quote("CA", "B", 35)]);
  tied.markets.reverse();
  const same = compareMarkets(tied);
  assert.equal(same.basis, "candidate-order");
  assert.equal(same.preferred.market.candidate.country, "US");
  assert.equal(same.costChange.additionalFulfillment, 0.01);
});
