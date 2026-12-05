import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./bundle.mjs";

const { handleAnalyze } = await loadModule("lib/live/handlers.ts");
const { assessMarket } = await loadModule("lib/market.ts");
const { handleDecision } = await loadModule("lib/live/decision.ts");
const { compareMarkets, decisionContext } = await loadModule("lib/market.ts");
const { demoAnalyze, getSample } = await loadModule("lib/demo.ts");
const env = { ARK_API_KEY: "fixture", ARK_MODEL: "test-ark", ZHIHU_ACCESS_SECRET: "search-fixture" };
const chair = { name: "折叠露营椅", use: "露营", benefits: [], planned: [], changes: [], price: 30, cost: 10,
  currency: "EUR", answers: {}, supplierText: "单把装，带扶手。供应商联络代码 PRIVATE." };
const local = [
  { Url: "https://store.example.de/p/chair", Title: "Campingstuhl einzeln", ContentText: "Campingstuhl mit Armlehnen, 32 EUR. Kostenloser Versand." },
  { Url: "https://store.example.de/p/pair", Title: "Campingstuhl Zweierpack", ContentText: "Set aus zwei Campingstühlen, 75 EUR. Kostenloser Versand." },
];
const empty = { text: "当地证据待补充", evidenceIds: [] };
function ask(body) {
  return handleAnalyze(new Request("https://workbench.example/api/analyze", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ countries: ["DE"], ...body }) }), env);
}

test("an explanation uses the current program results and rejects a citation outside this comparison", async (t) => {
  const sample = demoAnalyze(getSample("fan").product);
  sample.evidence.forEach((item) => { item.mode = "manual"; });
  const current = () => decisionContext(sample, compareMarkets(sample));
  const original = current();
  assert.equal(original.preferred, "SG");
  assert.equal(original.markets[0].differenceToTarget, 6);
  sample.markets[0].costs.fulfillment += 4;
  const updated = current();
  assert.equal(updated.preferred, "MY");
  assert.equal(updated.markets[0].differenceToTarget, 2);
  let cite = updated.markets.find((m) => m.country === "MY").records[0].id;
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const request = JSON.parse(options.body);
    assert.equal(request.text.format.name, "compare_decision");
    const shown = JSON.parse(request.input[1].content);
    assert.equal(shown.程序首选国家, "MY");
    assert.equal(shown.市场[0].每单相对目标利润的差额, 2);
    assert.equal(shown.市场[0].预计每单利润, 6);
    assert.equal(shown.市场[0].每单目标利润, 4);
    assert.doesNotMatch(JSON.stringify(shown), /获客|广告费/);
    assert.equal(shown.市场[0].买家预计含运到手价, updated.markets[0].checkout);
    return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text",
      text: JSON.stringify({ reason: "复核广告投放", check: "增加获客花费", citedIds: [cite] }) }] }] });
  });
  const run = () => handleDecision(new Request("https://workbench.example/api/market-decision", { method: "POST", body: JSON.stringify(updated) }), env);
  const first = await run();
  assert.equal(first.status, 200);
  const explanation = await first.json();
  assert.doesNotMatch(explanation.reason + explanation.check, /投放|广告|获客/);
  assert.match(explanation.reason, /马来西亚/);
  cite = "absent-record";
  assert.equal((await run()).status, 502);
});

test("confirmed supplier details reach the actual overseas search, quote grouping and referenced explanation", async (t) => {
  const queries = [];
  let invalidCitation = false;
  t.mock.method(globalThis, "fetch", async (target, options) => {
    const url = new URL(target);
    if (url.hostname === "developer.zhihu.com") {
      if (url.pathname.endsWith("/zhihu_search")) return Response.json({ Code: 0, Data: { Items: [] } });
      queries.push(url.searchParams.get("Query"));
      return Response.json({ Code: 0, Data: { Items: local } });
    }
    assert.equal(url.href, "https://ark.cn-beijing.volces.com/api/v3/responses");
    assert.equal(options.headers.Authorization, "Bearer fixture");
    const req = JSON.parse(options.body);
    const input = JSON.parse(req.input[1].content);
    assert.equal(req.model, "test-ark");
    const name = req.text.format.name;
    let value;
    if (name === "market_proposal") {
      value = { questions: [{ text: "是几把装？", placeholder: "单把装" }],
        supplierFacts: [{ spec: "带扶手", quote: "带扶手" }, { spec: "真皮", quote: "进口真皮" }],
        candidates: [{ country: "DE", currency: "EUR", language: "de", reason: "核查当地售价", researchFocus: "规格及配送",
          queryTerms: ["Campingstuhl Preis", "Campingstuhl Erfahrungen"] }] };
    } else if (name === "confirmed_market_queries") {
      assert.doesNotMatch(JSON.stringify(input), /PRIVATE|进口真皮/);
      const single = input.specs.includes("带扶手") && input.answers.some((q) => q.answer === "单把");
      value = { markets: [{ country: "DE", queries: single ? ["Campingstuhl einzeln mit Armlehnen Preis", "Campingstuhl einzeln Erfahrungen"]
        : ["Campingstuhl Preis", "Campingstuhl Erfahrungen"] }] };
    } else if (name === "market_research") {
      assert.doesNotMatch(JSON.stringify(input), /PRIVATE/);
      const records = input.sources.map((s) => ({ sourceId: s.id, product: s.title, quote: s.content, kind: "price", marketScope: null,
        price: { amount: s.title.includes("einzeln") ? 32 : 75, currency: "EUR", priceText: s.title.includes("einzeln") ? "32 EUR" : "75 EUR",
          shipping: "included", shippingText: "Kostenloser Versand.", shippingAmount: null } }));
      value = { records, audience: "露营者", demand: empty, obstacle: empty, rationale: empty, reversal: "复核套装数量", missing: [], adaptations: [] };
    } else {
      assert.equal(name, "evidence_decision");
      const prices = input.records.map((r) => ({ id: r.id, relation: r.title.includes("einzeln") ? "comparable" : "variant",
        reason: r.title.includes("einzeln") ? "单把带扶手" : "双把装" }));
      value = { prices, observation: "当地有单把和双把两种报价。", evidenceIds: [invalidCitation ? "US-1" : prices[0].id], nextCheck: "确认单把装运费", reconsider: "若只有双把装则继续查价" };
    }
    return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }] });
  });
  const proposal = await (await ask({ phase: "propose", product: chair })).json();
  assert.deepEqual(proposal.supplierFacts, [{ spec: "带扶手", quote: "带扶手" }]);
  const product = { ...chair, confirmedSpecs: ["带扶手"], answers: { "q-1": "单把" } };
  const research = () => ask({ phase: "research", product, proposal }).then((r) => r.json());
  const analysis = await research();
  assert.ok(queries.some((q) => q.includes("einzeln mit Armlehnen")));
  const market = analysis.markets[0];
  assert.ok(market.aiReview.observation.evidenceIds.includes(analysis.evidence[0].id));
  assert.equal(analysis.evidence[1].price.referenceOnly, true);
  assert.equal(assessMarket(market, analysis.evidence).sampleCount, 1);
  queries.length = 0;
  product.confirmedSpecs = [];
  product.answers = {};
  invalidCitation = true;
  const changed = await research();
  assert.ok(queries.every((q) => !q.includes("Armlehnen")));
  assert.equal(changed.markets[0].aiReview, undefined);
});

test("missing costs lead to an editable field and the model receives the reason each quoted offer was excluded", async (t) => {
  const sample = demoAnalyze(getSample("fan").product, ["SG"]);
  sample.evidence.forEach((e) => { e.mode = "manual"; });
  sample.markets[0].costs.fulfillment = null;
  const quote = sample.evidence.find((e) => e.price);
  quote.price.referenceOnly = true;
  quote.price.matchNote = "不同装数";
  const context = decisionContext(sample, compareMarkets(sample));
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const sent = JSON.parse(JSON.parse(options.body).input[1].content);
    const details = sent.市场[0].原文.find((e) => e.id === quote.id).priceDetails;
    assert.equal(details.matching, "不同装数");
    assert.equal(details.shipping, "included");
    return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text",
      text: JSON.stringify({ reason: "用同规格报价判断。", check: "假设一个手填的预算上限", citedIds: [quote.id] }) }] }] });
  });
  const response = await handleDecision(new Request("https://workbench.example/api/market-decision", { method: "POST", body: JSON.stringify(context) }), env);
  assert.equal(response.status, 200);
  assert.match((await response.json()).check, /调整售价、运费与成本.*系统会算出/);
});

test("restoring market advice removes old campaign instructions while keeping original seller evidence", async () => {
  const { marketGuidance } = await loadModule("lib/market-guidance.ts");
  const draft = demoAnalyze(getSample("fan").product, ["SG"]);
  const market = draft.markets[0];
  market.reversal = "查看每单广告费上限";
  market.aiReview = { observation: market.demand, nextCheck: "加大投放预算", reconsider: "复核售价" };
  market.obstacle = { text: "用户填报 · 来源披露了广告费", evidenceIds: ["SG-B1"] };
  market.adaptations[0].validation = "记录获客成本";
  const current = marketGuidance(draft);
  assert.equal(current.markets[0].aiReview, undefined);
  assert.match(current.markets[0].reversal, /履约费/);
  assert.equal(current.markets[0].adaptations.some(a => a.id === market.adaptations[0].id), false);
  assert.deepEqual(current.markets[0].obstacle, market.obstacle);
  assert.deepEqual(current.evidence, draft.evidence);
});
