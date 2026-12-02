import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./bundle.mjs";

const { handleAnalyze } = await loadModule("lib/live/handlers.ts");
const env = { OPENAI_API_KEY: "test-model-key", ZHIHU_ACCESS_SECRET: "test-zhihu-key" };
const markets = [
  { country: "JP", name: "日本", language: "ja", currency: "JPY", price: "5,980円", amount: 5980, shipping: "送料込み" },
  { country: "SG", name: "新加坡", language: "en", currency: "SGD", price: "S$39.90", amount: 39.9, shipping: "delivery included" },
  { country: "TH", name: "泰国", language: "th", currency: "THB", price: "749 บาท", amount: 749, shipping: "รวมค่าส่ง" },
];
const marketByCountry = new Map(markets.map((market) => [market.country, market]));
const candidates = markets.map(({ country, name, language, currency }) => ({
  country, name, language, currency, languageName: language,
  reason: "验证当地同类商品需求与价格", researchFocus: "到手价和滤芯需求",
  queryTerms: [`${country} price`, `${country} feedback`],
}));
const product = {
  name: "宠物饮水器", use: "为猫提供饮水", benefits: [], planned: [], changes: [],
  price: 30, cost: 12, currency: "USD", answers: {},
};

function marketSources(market) {
  const { country, name, price, shipping } = market;
  const storefront = `https://retailer.example/${country}/product`;
  const retailQuote = `Price: ${price}, ${shipping}.`;
  return {
    retail: {
      Url: `${storefront}?id=101&utm_source=search#price`, Title: `${name} Pet fountain listing`, ContentText: retailQuote,
    },
    retailDuplicate: {
      Url: `${storefront}?id=101&fbclid=tracking#reviews`, Title: `${name} Pet fountain listing`, ContentText: retailQuote,
    },
    retailOther: {
      Url: `${storefront}?id=102&utm_source=search`, Title: `${name} Second pet fountain listing`, ContentText: retailQuote,
    },
    review: { Url: `https://review.example/${country}`, Title: `${name} Buyer review`, ContentText: "My cat uses this fountain every day." },
    seller: {
      Url: `https://www.zhihu.com/question/seller-${country}`, Title: `${name}饮水器售后经验`,
      ContentText: `我们在${name}销售宠物饮水器，买家询问滤芯的更换频率。`,
    },
    communityPrice: {
      Url: `https://zhuanlan.zhihu.com/p/price-${country}`, Title: `${name}饮水器价格经验`,
      ContentText: `${name}宠物饮水器：${price}，${shipping}。`,
    },
    wrongMarket: {
      Url: `https://www.zhihu.com/question/other-${country}`, Title: "英国饮水器经验",
      ContentText: "英国市场的饮水器买家希望更换水箱。",
    },
    fromGlobal: {
      Url: `https://www.zhihu.com/question/global-${country}`, Title: `${name}饮水器买家观察`,
      ContentText: `我们的${name}饮水器买家关注上盖拆洗。`,
    },
  };
}

function fixtureResponse(items) {
  return Response.json({ Code: 0, Data: { Items: items } });
}

function marketResearchResponse(request, independentDemand) {
  const market = marketByCountry.get(request.market.country);
  const originals = marketSources(market);
  const records = Object.entries(originals).flatMap(([name, original]) => {
    const source = request.sources.find(({ url }) => url === original.Url);
    if (!source) return [];
    assert.notEqual(name, "retailDuplicate");
    const isPrice = name === "retail" || name === "retailOther" || name === "communityPrice";
    const price = isPrice ? {
      amount: market.amount, currency: market.currency, priceText: market.price,
      shipping: "included", shippingText: market.shipping, shippingAmount: null,
    } : null;
    const community = ["seller", "communityPrice", "wrongMarket", "fromGlobal"].includes(name);
    assert.equal(source.community, community);
    return [{
      sourceId: source.id, product: name === "retailOther" ? "第二款宠物饮水器" : "宠物饮水器",
      quote: source.content, kind: isPrice ? "price" : "demand", price, marketScope: null,
    }];
  });
  const seller = request.sources.find(({ url }) => url === originals.seller.Url);
  const review = request.sources.find(({ url }) => url === originals.review.Url);
  const demandIds = independentDemand ? [seller.id, review.id] : [seller.id];
  const output = {
    records, audience: "有宠物的家庭",
    demand: { text: "卖家观察到买家关心滤芯", evidenceIds: demandIds },
    obstacle: { text: "待查配送", evidenceIds: [] },
    rationale: { text: "研究滤芯", evidenceIds: demandIds },
    reversal: "继续补充当地需求和价格", missing: [], adaptations: [],
  };
  assert.equal(new Set(request.sources.map(({ url }) => url)).size, request.sources.length);
  return Response.json({
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(output) }] }],
  });
}

function mockProviders(context, { communityUnavailable = false, webTimesOut = false, independentDemand = false } = {}) {
  const calls = [];
  context.mock.method(globalThis, "fetch", async (endpoint, options) => {
    const url = new URL(endpoint);
    if (url.hostname === "developer.zhihu.com") {
      const query = url.searchParams.get("Query");
      const channel = url.pathname.split("/").at(-1);
      calls.push(channel);
      assert.equal(options.headers.Authorization, `Bearer ${env.ZHIHU_ACCESS_SECRET}`);
      if (channel === "zhihu_search") {
        const market = markets.find(({ name }) => query.startsWith(`${name} `));
        assert.ok(market && query.includes(product.name) && query.includes("卖家经验"));
        if (communityUnavailable) return Response.json({}, { status: 503 });
        const { seller, communityPrice, wrongMarket } = marketSources(market);
        return fixtureResponse([seller, communityPrice, wrongMarket]);
      }
      assert.equal(channel, "global_search");
      if (webTimesOut) throw new DOMException("Timed out", "TimeoutError");
      const { retail, retailDuplicate, retailOther, review, seller, fromGlobal } = marketSources(marketByCountry.get(query.split(" ")[0]));
      return fixtureResponse([retail, retailDuplicate, retailOther, review, seller, fromGlobal]);
    }
    if (url.hostname === "api.frankfurter.dev") {
      return Response.json({ date: "2026-11-30", base: url.pathname.split("/").at(-2), quote: "USD", rate: 0.1 });
    }
    assert.equal(url.hostname, "api.openai.com");
    const posted = JSON.parse(options.body);
    assert.equal(posted.text.format.name, "market_research");
    return marketResearchResponse(JSON.parse(posted.input), independentDemand);
  });
  return calls;
}

async function research() {
  return handleAnalyze(new Request("http://localhost/api/analyze", {
    method: "POST",
    body: JSON.stringify({ phase: "research", product, proposal: { mode: "live", questions: [], candidates } }),
  }), env);
}

test("Zhihu market research retains source provenance and treats community reports as supplemental", async (context) => {
  const calls = mockProviders(context);
  const response = await research();
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  assert.equal(calls.filter((channel) => channel === "zhihu_search").length, 3);
  assert.equal(calls.filter((channel) => channel === "global_search").length, 6);

  for (const market of result.markets) {
    const items = result.evidence.filter(({ country }) => country === market.candidate.country);
    const prices = items.filter(({ kind }) => kind === "price");
    assert.equal(prices.length, 2);
    const { retail, retailOther } = marketSources(marketByCountry.get(market.candidate.country));
    assert.deepEqual(prices.map(({ url }) => url), [retail.Url, retailOther.Url]);
    assert.equal(prices[0].source, "zhihu-web");
    assert.match(prices[0].url, /retailer\.example/);
    assert.equal(prices[0].price.shipping, "included");
    assert.deepEqual(prices[0].price.fx, { date: "2026-11-30", rate: 0.1, toCurrency: "USD" });
    const fromGlobal = items.find(({ url }) => url.includes("global-"));
    assert.equal(fromGlobal.source, "zhihu-web");
    assert.ok(items.every(({ url }) => !url.includes("other-") && !url.includes("price-")));
    const seller = items.find(({ url }) => url.includes("seller-"));
    assert.equal(seller.source, "zhihu-community");
    assert.deepEqual(market.demand.evidenceIds, [seller.id]);
    assert.match(market.demand.text, /^知乎社区个案，待当地核对/);
    assert.ok(market.missing.includes("待补当地需求和买家反馈依据"));
  }
});

test("community outage preserves independent web research and marks sources incomplete", async (context) => {
  mockProviders(context, { communityUnavailable: true, independentDemand: true });
  const response = await research();
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));

  for (const market of result.markets) {
    const items = result.evidence.filter(({ country }) => country === market.candidate.country);
    assert.equal(items.filter(({ kind }) => kind === "price").length, 2);
    assert.equal(items.find(({ url }) => url.includes("seller-")).source, "zhihu-web");
    assert.equal(market.demand.text, "卖家观察到买家关心滤芯");
    assert.ok(!market.missing.includes("待补当地需求和买家反馈依据"));
    assert.ok(market.missing.some((item) => item.includes("社区检索服务不可用")));
  }
});

test("web search timeouts identify unavailable local evidence while keeping market results", async (context) => {
  mockProviders(context, { webTimesOut: true });
  const response = await research();
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.markets.length, 3);
  assert.ok(result.evidence.every(({ source }) => source === "zhihu-community"));
  for (const { missing } of result.markets) {
    assert.ok(missing.some((item) => /当地零售报价检索未完成.*请求超时/.test(item)));
    assert.ok(missing.some((item) => /当地需求与买家反馈检索未完成.*请求超时/.test(item)));
  }
});
