import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { loadModule } from "./bundle.mjs";

const { default: worker } = await loadModule("deploy/worker.ts");
const { evidenceLandingPrice } = await loadModule("lib/money.ts");
const origin = "https://workbench.example";
const countries = ["US", "DE"];
const credentials = {
  WORKBENCH_PASSWORD: randomBytes(18).toString("base64url"),
  WORKBENCH_SESSION_SECRET: randomBytes(32).toString("base64url"),
};
const env = {
  ...credentials,
  OPENAI_API_KEY: "simulated-model-key",
  ZHIHU_ACCESS_SECRET: "simulated-zhihu-key",
  TAVILY_API_KEY: "simulated-tavily-key",
};
const fountain = {
  name: "宠物饮水器", use: "猫咪每天饮水", benefits: [], planned: [], changes: ["配件", "包装与说明"],
  price: 32, cost: 11, currency: "USD", answers: {},
};
const bikeMount = { ...fountain, name: "自行车手机支架", use: "骑行时固定手机", price: 24, cost: 8 };

const markets = {
  US: { country: "US", currency: "USD", language: "en-US", name: "美国", terms: { fountain: "cat water fountain", mount: "bike phone mount" } },
  DE: { country: "DE", currency: "EUR", language: "de-DE", name: "德国", terms: { fountain: "Katzen Trinkbrunnen", mount: "Fahrrad Handyhalterung" } },
};

function hit(url, title, content) {
  return { url, title, content };
}

const records = {
  fountain: {
    US: {
      price: hit("https://retailer.example.com/us/product/fountain?sku=11#buy", "US cat fountain with mesh filter",
        "Cat fountain $34.99. Shipping included for delivery within the United States."),
      threshold: hit("https://retailer.example.com/us/product/fountain?sku=12", "US alternative cat fountain",
        "Cat fountain $29.99. Free shipping on orders over $59.00 in the United States."),
      demand: hit("https://reviews.example.com/us/fountain-replacement-filters", "United States fountain buyer review",
        "My cat uses the fountain every day. I ordered spare filters after the first filter clogged."),
      community: hit("https://www.zhihu.com/question/fountain-us-fixture", "美国宠物饮水器卖家经验",
        "我们在美国卖宠物饮水器，买家常问盒内是否有备用滤芯。"),
    },
    DE: {
      price: hit("https://retailer.example.de/katzen/product/trinkbrunnen?sku=25", "Katzen-Trinkbrunnen für Deutschland",
        "Katzen-Trinkbrunnen 39,99 €. Kostenloser Versand innerhalb Deutschlands."),
      demand: hit("https://reviews.example.de/katzen/trinkbrunnen-reinigung", "Katzen-Trinkbrunnen Kundenbewertung Deutschland",
        "Den Brunnen nutzen wir täglich. Zum Reinigen muss ich den Pumpendeckel abnehmen."),
      community: hit("https://www.zhihu.com/question/fountain-de-fixture", "德国宠物饮水器卖家经验",
        "我们的德国宠物饮水器买家咨询如何拆下泵盖。"),
    },
  },
  mount: {
    US: {
      price: hit("https://retailer.example.com/us/product/phone-mount?sku=31", "United States bike phone mount",
        "Bike phone mount $22.50. Shipping included for delivery within the United States."),
      demand: hit("https://reviews.example.com/us/phone-mount-fit", "United States bike phone mount buyer review",
        "On my bike the mount needs a spacer to grip the narrower handlebar."),
    },
    DE: {},
  },
};

function priceDraft(hitName, country, topic) {
  if (hitName === "threshold") {
    return { amount: 29.99, currency: "USD", priceText: "$29.99", shipping: "included",
      shippingText: "Free shipping on orders over $59.00 in the United States.", shippingAmount: null };
  }
  if (country === "DE") {
    return { amount: 39.99, currency: "EUR", priceText: "39,99 €", shipping: "included",
      shippingText: "Kostenloser Versand innerhalb Deutschlands.", shippingAmount: null };
  }
  const amount = topic === "fountain" ? 34.99 : 22.5;
  return { amount, currency: "USD", priceText: `$${amount.toFixed(2)}`, shipping: "included",
    shippingText: "Shipping included for delivery within the United States.", shippingAmount: null };
}

function structured(payload) {
  return Response.json({ status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(payload) }] }] });
}

function fixtureAnalysis(input, topic) {
  const { country } = input.market;
  const lookup = records[topic][country];
  const extracted = input.sources.flatMap((source) => {
    const matched = Object.entries(lookup).find(([, item]) => item.url === source.url);
    if (!matched) return [];
    const [name, item] = matched;
    const price = name === "price" || name === "threshold" ? priceDraft(name, country, topic) : null;
    return [{ sourceId: source.id, product: item.title, quote: item.content, kind: price ? "price" : "demand",
      price, marketScope: null }];
  });
  const id = input.sources.find(({ url }) => url === lookup.demand?.url)?.id;
  const demand = { text: "当地买家反馈改变适配方案", evidenceIds: id ? [id] : [] };
  const change = topic === "mount" ? "增加一片用于细把横的垫片"
    : country === "DE" ? "增加德语泵盖拆洗图示" : "试卖盒装先加入一枚备用滤芯";
  return { records: extracted, audience: "当地同类商品买家", demand, obstacle: demand, rationale: demand,
    reversal: "实测实际配送成本或复核使用反馈", missing: [],
    adaptations: id ? [{
      category: country === "DE" ? "包装与说明" : "配件",
      observation: demand, change, validation: "两组小样对照观察实际退换货与咨询",
    }] : [] };
}

function queryFor(text, expectedTopic) {
  const country = /\b(?:DE|Deutschland|Germany)\b|德国|trinkbrunnen|handyhalterung/i.test(text) ? "DE"
    : /\b(?:US|USA|United States|American)\b|美国|cat water fountain|bike phone mount/i.test(text) ? "US" : null;
  const topic = /fountain|brunnen|饮水器/i.test(text) ? "fountain"
    : /(?:bike|bicycle) phone|fahrrad|手机支架|handlebar/i.test(text) ? "mount" : null;
  assert.equal(topic, expectedTopic, `search query must belong to the current product: ${text}`);
  assert.ok(country, `search query must indicate a market: ${text}`);
  return country;
}

function mockProviders(t) {
  const calls = [];
  let topic = "fountain";
  t.mock.method(globalThis, "fetch", async (endpoint, options) => {
    const url = new URL(endpoint);
    if (url.hostname === "developer.zhihu.com") {
      const query = url.searchParams.get("Query");
      const country = queryFor(query, topic);
      const community = url.pathname.endsWith("/zhihu_search");
      calls.push({ provider: community ? "community" : "zhihu", country, topic });
      const local = records[topic][country];
      if (!community && country === "DE") return Response.json({}, { status: 503 });
      const hits = community ? [local.community].filter(Boolean)
        : Object.entries(local).filter(([name]) => name !== "community").map(([, item]) => item);
      return Response.json({ Code: 0, Data: { Items: hits.map(({ url, title, content }) => ({
        Url: url, Title: title, ContentText: content,
      })) } });
    }
    if (url.hostname === "api.tavily.com") {
      const { query } = JSON.parse(options.body);
      const country = queryFor(query, topic);
      calls.push({ provider: "tavily", country, topic });
      return Response.json({ results: Object.entries(records[topic][country]).filter(([name]) => name !== "community")
        .map(([, item]) => item) });
    }
    if (url.hostname === "api.frankfurter.dev") {
      return Response.json({ base: "EUR", quote: "USD", rate: 1.09, date: "2026-11-30" });
    }
    if (["www.quadlockcase.com", "www.fahrrad.de", "boc24.de", "petlibro.com", "de.petlibro.com"].includes(url.hostname)) {
      return Response.json({}, { status: 503 });
    }
    assert.equal(url.hostname, "api.openai.com");
    const posted = JSON.parse(options.body);
    const input = JSON.parse(posted.input);
    assert.equal(input.product.name, topic === "fountain" ? fountain.name : bikeMount.name);
    if (posted.text.format.name === "market_proposal") {
      const candidates = Object.values(markets).map(({ country, currency, language, terms }) => ({
        country, currency, language, reason: "待核当地零售价和需求", researchFocus: "验证到手价和实际使用反馈",
        queryTerms: [`${country} ${terms[topic]} local retail shipping`, `${country} ${terms[topic]} buyer reviews`],
      }));
      if (posted.text.format.schema.properties.candidates.minItems === 3) candidates.push({
        country: "CA", currency: "CAD", language: "en-CA", reason: "同样待核", researchFocus: "试卖前需核实",
        queryTerms: ["CA third market price", "CA third market reviews"],
      });
      return structured({ questions: [], candidates });
    }
    assert.equal(posted.text.format.name, "market_research");
    return structured(fixtureAnalysis(input, topic));
  });
  return { calls, swap: () => { topic = "mount"; } };
}

async function signedIn(env) {
  const response = await worker.fetch(new Request(`${origin}/api/session/login`, {
    method: "POST", headers: { Origin: origin },
    body: new URLSearchParams({ username: "welcome", password: env.WORKBENCH_PASSWORD }),
  }), env);
  assert.equal(response.status, 303);
  return response.headers.get("Set-Cookie").split(";")[0];
}

async function analyze(env, cookie, body) {
  const response = await worker.fetch(new Request(`${origin}/api/analyze`, {
    method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ countries, ...body }),
  }), env);
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  return result;
}

async function sellerFlow(env, cookie, product) {
  const proposal = await analyze(env, cookie, { product, phase: "propose" });
  assert.deepEqual(proposal.candidates.map(({ country }) => country), countries);
  const result = await analyze(env, cookie, { product, phase: "research", proposal });
  assert.deepEqual(result.markets.map(({ candidate }) => candidate.country), countries);
  return result;
}

test("seller acceptance simulation: two markets, attributable adaptations, fresh results and explicit missing evidence after a swap", async (t) => {
  const { calls, swap } = mockProviders(t);
  const cookie = await signedIn(env);
  const first = await sellerFlow(env, cookie, fountain);
  assert.equal(first.mode, "live");
  assert.ok(calls.some(({ provider, country }) => provider === "community" && country === "US"));
  assert.ok(calls.some(({ provider, country }) => provider === "tavily" && country === "DE"));

  for (const [index, country] of countries.entries()) {
    const local = records.fountain[country];
    const market = first.markets[index];
    const price = first.evidence.find(({ url }) => url === local.price.url);
    const demand = first.evidence.find(({ url }) => url === local.demand.url);
    assert.ok(price && demand, `expected a direct retail quote and buyer feedback for ${country}`);
    for (const evidence of [price, demand]) {
      assert.equal(evidence.country, country);
      assert.ok(evidence.marketScope);
      assert.match(evidence.date, /^\d{4}-\d{2}-\d{2}$/);
    }
    assert.equal(price.quote, local.price.content);
    assert.equal(price.price.currency, markets[country].currency);
    assert.equal(price.price.shipping, "included");
    assert.equal(demand.quote, local.demand.content);
    assert.ok(market.demand.evidenceIds.includes(demand.id));
    const adaptation = market.adaptations.find(({ observation }) => observation.evidenceIds.includes(demand.id));
    assert.ok(adaptation?.feasible);
    assert.match(adaptation.change, country === "US" ? /备用滤芯/ : /德语泵盖拆洗图示/);
  }
  const threshold = first.evidence.find(({ url }) => url === records.fountain.US.threshold.url);
  assert.ok(threshold, "conditional shipping quote remains available to open");
  assert.notEqual(threshold.price.shipping, "included", "a single item cannot qualify for the advertised shipping threshold");
  assert.equal(threshold.price.shippingAmount, undefined);

  swap();
  const second = await sellerFlow(env, cookie, bikeMount);
  assert.ok(second.evidence.some(({ url, country }) => url === records.mount.US.demand.url && country === "US"));
  assert.ok(second.evidence.some(({ url, country }) => url === records.mount.US.price.url && country === "US"));
  assert.ok(calls.some(({ topic, provider, country }) => topic === "mount" && provider === "zhihu" && country === "US"));
  assert.ok(calls.some(({ topic, provider, country }) => topic === "mount" && provider === "tavily" && country === "DE"));
  assert.ok(second.evidence.every(({ url }) => !first.evidence.some((old) => old.url === url)));
  assert.ok(second.markets.every(({ adaptations }) => adaptations.every(({ change }) => !/滤芯|泵盖/.test(change))));
  assert.equal(second.evidence.filter(({ country }) => country === "DE").length, 0);
  assert.ok(second.markets[1].missing.some((item) => /需求|买家反馈/.test(item)));
  assert.ok(second.markets[1].missing.some((item) => /报价|到手价|含运价/.test(item)));
});

test("seller research runs on the existing Zhihu key when no model or overseas-provider key is configured", async (t) => {
  const { calls, swap } = mockProviders(t);
  swap();
  const zhihuOnly = { ...credentials, ZHIHU_ACCESS_SECRET: env.ZHIHU_ACCESS_SECRET };
  const cookie = await signedIn(zhihuOnly);
  const analysis = await sellerFlow(zhihuOnly, cookie, bikeMount);
  assert.equal(analysis.mode, "live");
  assert.ok(calls.some(({ provider, country }) => provider === "zhihu" && country === "US"),
    JSON.stringify({ calls, markets: analysis.markets.map(({ candidate, missing }) => ({ candidate, missing })) }));
  const price = analysis.evidence.find(({ url }) => url === records.mount.US.price.url);
  const demand = analysis.evidence.find(({ url }) => url === records.mount.US.demand.url);
  assert.ok(price);
  assert.ok(demand);
  assert.equal(price.price.currency, "USD");
  assert.equal(price.price.shipping, "included");
  assert.match(price.price.shippingNote, /^Shipping included for delivery within the United States/);
  assert.ok(analysis.markets[0].demand.evidenceIds.includes(demand.id));
  assert.ok(analysis.markets[1].missing.some((item) => item.includes("HTTP 503")));
});

test("all overseas queries return a retryable 502 and retry preserves input and a recovered market's origins", async (t) => {
  const tavilyOnly = { ...credentials, TAVILY_API_KEY: env.TAVILY_API_KEY };
  const cookie = await signedIn(tavilyOnly);
  const product = {
    ...bikeMount, use: "车把固定手机，验证铺装道路颠簸", price: 31, cost: 13,
    answers: { use: "自行车通勤", comparison: "车把口径", support: "包装附内六角扳手" },
  };
  const proposal = await analyze(tavilyOnly, cookie, { product, phase: "propose" });
  const request = JSON.stringify({ countries, product, phase: "research", proposal });
  const germanPrice = hit("https://retailer.example.de/shop/fahrrad-handyhalterung", "Fahrrad Handyhalterung Deutschland",
    "Fahrrad Handyhalterung 19,99 €. Kostenloser Versand innerhalb Deutschlands.");
  let status = "failed";
  const queries = [];
  t.mock.method(globalThis, "fetch", (endpoint, options) => {
    const url = new URL(endpoint);
    if (url.hostname !== "api.tavily.com") return Response.json({}, { status: 503 });
    const { query } = JSON.parse(options.body);
    queries.push(query);
    const german = query.includes("Deutschland");
    if (status === "failed" || (status === "partial" && german)) throw new DOMException("The operation timed out", "TimeoutError");
    const results = status === "empty" ? [] : german ? [germanPrice] : [records.mount.US.price, records.mount.US.demand];
    return Response.json({ results });
  });
  function submit() {
    return worker.fetch(new Request(`${origin}/api/analyze`, {
      method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: request,
    }), tavilyOnly);
  }
  const failed = await submit();
  assert.equal(failed.status, 502);
  const error = await failed.json();
  assert.equal(error.retryable, true);
  assert.match(error.error, /请求超时.*已填写的内容会保留/);
  assert.equal(queries.length, 4);

  status = "partial";
  const retried = await submit();
  assert.equal(retried.status, 200);
  const snapshot = await retried.json();
  assert.deepEqual(queries.slice(4), queries.slice(0, 4));
  assert.deepEqual(snapshot.markets.map(({ candidate }) => candidate.country), countries);
  assert.equal(snapshot.markets[0].costs.revenue, 31);
  assert.equal(snapshot.markets[0].costs.product, 13);
  assert.ok(snapshot.evidence.some((item) => item.url === records.mount.US.price.url && item.source === "tavily"));
  assert.ok(snapshot.evidence.some((item) => item.url === records.mount.US.demand.url && item.source === "tavily"));
  assert.ok(snapshot.markets[1].missing.some((item) => item.includes("请求超时")));
  assert.ok(snapshot.markets[1].missing.some((item) => item.includes("当地需求")));
  assert.ok(snapshot.evidence.every(({ country }) => country === "US"));

  status = "recovered";
  const recovered = await submit();
  assert.equal(recovered.status, 200);
  const recoveredResult = await recovered.json();
  assert.ok(recoveredResult.evidence.some((item) => item.url === germanPrice.url && item.source === "tavily"));
  assert.ok(recoveredResult.markets.every(({ missing }) => missing.every((item) => !item.includes("请求超时"))));

  status = "empty";
  const empty = await submit();
  assert.equal(empty.status, 200);
  const emptyResult = await empty.json();
  assert.equal(emptyResult.evidence.length, 0);
  assert.ok(emptyResult.markets.every(({ missing }) => missing.includes("缺当地需求原文")));
});

test("without search credentials a product swap checks new storefront offers without carrying forward the case", async (t) => {
  const merchants = {
    "www.quadlockcase.com": { search: "bike mount", currency: "USD", handle: "bike-mount", title: "Cycling - Handlebar/Stem Mount", id: 42, price: 2999 },
    "www.fahrrad.de": { search: "Handyhalterung", currency: "EUR", handle: "bike-holder", title: "ACID Handyhalterung", id: 53, price: 1799 },
    "boc24.de": { search: "Handyhalterung", currency: "CHF", handle: "wrong-currency", title: "ACID Handyhalterung", id: 61, price: 1999 },
  };
  const upstream = t.mock.method(globalThis, "fetch", (endpoint) => {
    const url = new URL(endpoint);
    const merchant = merchants[url.hostname];
    assert.ok(merchant, `unexpected upstream domain ${url.hostname}`);
    if (url.pathname === "/cart.js") {
      return new Response(JSON.stringify({ currency: merchant.currency }), { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
    }
    if (url.pathname === "/search/suggest.json") {
      assert.equal(url.searchParams.get("q"), merchant.search);
      return Response.json({ resources: { results: { products: [
        { title: merchant.title, handle: merchant.handle, available: true },
        { title: merchant.title, handle: "sold-out", available: false },
      ] } } });
    }
    assert.equal(url.pathname, `/products/${merchant.handle}.js`);
    return Response.json({ title: merchant.title, handle: merchant.handle, variants: [
      { id: 99, price: 120, title: "Replacement adapter", available: true },
      { id: merchant.id, price: merchant.price, title: "Default Title", available: true },
    ] });
  });
  const cookie = await signedIn(credentials);
  const proposal = await analyze(credentials, cookie, { product: fountain, phase: "propose" });
  const first = await analyze(credentials, cookie, { product: fountain, phase: "research", proposal });
  assert.deepEqual(first.markets.map(({ candidate }) => candidate.country), countries);
  assert.equal(first.evidence.filter(({ kind, country }) => kind === "price" && country === "US").length, 4);
  assert.equal(first.evidence.filter(({ kind, country }) => kind === "price" && country === "DE").length, 2);
  for (const [index, country] of countries.entries()) {
    const marketplaces = country === "US" ? ["www.chewy.com", "petlibro.com", "home.woot.com"] : ["www.zooplus.de"];
    const evidence = first.evidence.filter((item) => item.country === country);
    assert.ok(evidence.some(({ kind }) => kind === "demand"));
    for (const item of evidence) {
      assert.equal(item.source, "public-snapshot");
      assert.equal(item.date, "2026-12-03");
      assert.ok(marketplaces.includes(new URL(item.url).hostname));
      assert.ok(item.marketScope);
      if (item.price) {
        assert.equal(item.price.currency, markets[country].currency);
        assert.equal(new URL(item.price.shippingUrl).hostname, new URL(item.url).hostname);
      }
    }
    const adaptation = first.markets[index].adaptations.find(({ observation }) => observation.evidenceIds
      .some((id) => evidence.some((item) => item.kind === "barrier" && item.id === id)));
    assert.ok(adaptation?.feasible);
    assert.match(adaptation.change, country === "US" ? /兼容滤芯/ : /替换泵/);
  }
  const backupPrice = first.evidence.find(({ id }) => id === "US-snapshot-P4");
  assert.equal(backupPrice.price.amount, 39.99);
  assert.equal(backupPrice.price.shippingAmount, 9.99);
  assert.equal(evidenceLandingPrice(backupPrice.price, "USD"), null);
  const usBackupReview = first.evidence.find(({ id }) => id === "US-snapshot-D2");
  assert.match(usBackupReview.url, /^https:\/\/home\.woot\.com\/review\//);
  assert.ok(first.markets[0].demand.evidenceIds.includes(usBackupReview.id));
  for (const [id, day] of [["DE-snapshot-D1", "26.06.26"], ["DE-snapshot-B1", "24.10.26"]]) {
    const source = first.evidence.find((item) => item.id === id);
    assert.match(source.url, /^https:\/\/www\.zooplus\.de\/feedback\//);
    assert.ok(source.sourceNote.includes(day));
  }
  assert.equal(upstream.mock.callCount(), 0);

  const second = await analyze(credentials, cookie, { product: bikeMount, phase: "research", proposal });
  assert.deepEqual(second.markets.map(({ candidate }) => candidate.country), countries);
  assert.match(second.markets[0].candidate.queryTerms[0], /bicycle phone mount/);
  assert.deepEqual(second.evidence.map(({ country, source, price, url }) => ({ country, source, shipping: price.shipping, amount: price.amount, url })), [
    { country: "US", source: "storefront", shipping: "unknown", amount: 29.99, url: "https://www.quadlockcase.com/products/bike-mount?variant=42" },
    { country: "DE", source: "storefront", shipping: "unknown", amount: 17.99, url: "https://www.fahrrad.de/products/bike-holder?variant=53" },
  ]);
  assert.ok(second.markets.every(({ missing }) => missing.some((item) => item.includes("检索凭证"))));
  assert.ok(second.markets.every(({ missing }) => missing.some((item) => /单件.*配送费/.test(item))));
  assert.ok(second.markets[1].missing.some((item) => item.includes("可验证币种")));
});
