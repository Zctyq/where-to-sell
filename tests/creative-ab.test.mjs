import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./bundle.mjs";

const { defaultHeadlineBenefitIds, mentionsPlannedBenefit } = await loadModule("lib/ad-benefits.ts");
const { demoAnalyze, getSample } = await loadModule("lib/demo.ts");
const { handleCreative } = await loadModule("lib/live/handlers.ts");

const env = { OPENAI_API_KEY: "test-model-key", ZHIHU_ACCESS_SECRET: "test-search-key" };

function creativeInput(sampleId, country) {
  const product = structuredClone(getSample(sampleId).product);
  const { markets, evidence } = demoAnalyze(product, [country]);
  const market = markets.find(({ candidate }) => candidate.country === country);
  return {
    product, market, evidence, mode: "demo", selectedBenefitIds: product.benefits.map(({ id }) => id),
    headlineBenefitIds: defaultHeadlineBenefitIds(product), language: market.candidate.language, channel: "Facebook / Instagram 动态",
  };
}

function generate(input, environment = {}) {
  return handleCreative(new Request("http://localhost/api/creative", { method: "POST", body: JSON.stringify(input) }), environment);
}

test("fan tests speed against airflow angle in separate English titles", async () => {
  const input = creativeInput("fan", "SG");
  const response = await generate(input);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result.variants.map(({ benefitId, headline }) => [benefitId, headline]), [
    ["fan-speeds", "Three speed settings"], ["fan-angle", "Adjustable airflow angle"],
  ]);
  assert.equal(result.body, "Features · USB-C charging");
  assert.equal(result.plan.audience, input.market.audience);
  for (const { benefitId, headline } of result.variants) {
    assert.equal(result.claims.find((claim) => claim.benefitId === benefitId)?.text, headline);
  }
  input.product.benefits.find(({ id }) => id === "fan-angle").text = "可调俯仰角度";
  const savedProduct = await generate(input);
  assert.equal(savedProduct.status, 200);
  assert.equal((await savedProduct.json()).variants[1].headline, "Adjustable airflow angle");
});

test("Japanese backpack copy omits planned waterproofing and rejects it even if selected", async () => {
  const input = creativeInput("backpack", "JP");
  input.product.benefits.push({ id: "bag-water", text: "撥水加工" });
  input.selectedBenefitIds.push("bag-water");
  const response = await generate(input);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result.variants.map(({ headline }) => headline), ["容量18L", "独立したノートPC収納部"]);
  assert.equal(result.body, "仕様 · 前面のファスナーポケット");
  assert.doesNotMatch(JSON.stringify(result), /撥水|防水|bag-water|water.{0,2}(?:proof|repellent)/i);

  input.headlineBenefitIds = ["bag-capacity", "bag-water"];
  assert.equal((await generate(input)).status, 400);
  input.headlineBenefitIds = ["bag-capacity", "bag-capacity"];
  assert.equal((await generate(input)).status, 400);
});

test("planned waterproofing filters equivalent local-language claims", () => {
  for (const claim of ["防雨", "Water-resistant", "wasserdicht", "撥水加工", "su geçirmez", "водоотталкивающий"]) {
    assert.equal(mentionsPlannedBenefit(claim, ["防水"]), true, claim);
  }
  assert.equal(mentionsPlannedBenefit("Fronttasche mit Reißverschluss", ["防水"]), false);
});

test("explicit tests request a localized benefit rather than silently substituting a generic title", async () => {
  const input = creativeInput("fan", "SG");
  input.product.benefits.find(({ id }) => id === "fan-speeds").text = "照明功能";
  const response = await generate(input);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /无法生成所选卖点的短标题/);
});

test("live generation reviews A and B against their respective claims and rejects swapped placement", async (context) => {
  const input = { ...creativeInput("fan", "SG"), mode: "live" };
  const draft = {
    variants: [
      { headline: "Three speed settings", headlineZh: "三档风速" },
      { headline: "Adjustable airflow angle", headlineZh: "可调送风角度" },
    ],
    body: "USB-C charging", bodyZh: "USB-C 充电", cta: "View details", ctaZh: "查看详情",
    claims: [
      { benefitId: "fan-speeds", quote: "Three speed settings", evidenceIds: [] },
      { benefitId: "fan-angle", quote: "Adjustable airflow angle", evidenceIds: [] },
      { benefitId: "fan-usbc", quote: "USB-C charging", evidenceIds: [] },
    ],
    plan: { audience: "模型另选的受众", reason: "固定同一受众", budget: 10, metrics: ["点击", "订单"] },
  };
  let reviewed = 0;
  context.mock.method(globalThis, "fetch", async (_url, options) => {
    const request = JSON.parse(options.body);
    const payload = JSON.parse(request.input);
    const review = request.text.format.name === "ad_claim_review";
    if (review) {
      reviewed += 1;
      assert.deepEqual(payload.headlineClaims, input.headlineBenefitIds.map((id) => input.product.benefits.find((item) => item.id === id).text));
      assert.deepEqual(payload.bodyClaims, ["USB-C 充电"]);
    } else {
      assert.deepEqual(payload.headlineBenefits.map(({ id }) => id), input.headlineBenefitIds);
    }
    return Response.json({ status: "completed", output: [{
      type: "message", content: [{ type: "output_text", text: JSON.stringify(review ? { supported: true } : draft) }],
    }] });
  });

  const response = await generate(input, env);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result.variants.map(({ benefitId }) => benefitId), input.headlineBenefitIds);
  assert.equal(result.plan.audience, input.market.audience);
  draft.variants.reverse();
  assert.equal((await generate(input, env)).status, 502);
  draft.variants.reverse();
  draft.body = "Three speed settings and USB-C charging";
  assert.equal((await generate(input, env)).status, 502);
  assert.equal(reviewed, 1);
});
