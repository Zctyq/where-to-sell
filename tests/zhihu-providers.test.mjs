import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./bundle.mjs";

const { providerConfig, searchLocal, searchZhihuCommunity, searchZhihuWeb } = await loadModule("lib/live/providers.ts");

const query = "便携风扇 海外物流+价格&评价";
const zhihuKey = "test-zhihu-key";
const tavilyKey = "test-tavily-key";
const articleUrl = "https://www.zhihu.com/question/5/answer/7?utm_medium=openapi_platform&utm_source=test";

function zhihuResults() {
  return Response.json({ Code: 0, Data: { Items: [
    { Url: articleUrl, Title: "<em>便携</em>风扇", ContentText: '比较<em class="highlight">运费</em>与评价' },
    { Url: "javascript:void(0)", Title: "无效链接", ContentText: "应过滤掉" },
    { Url: "https://example.com/empty", Title: "缺少摘要", ContentText: " " },
  ] } });
}

test("live mode requires a model key and accepts either search provider", () => {
  assert.equal(providerConfig({ ZHIHU_ACCESS_SECRET: zhihuKey }), null);
  assert.equal(providerConfig({ OPENAI_API_KEY: "test-model-key" }), null);
  assert.equal(providerConfig({ OPENAI_API_KEY: "test-model-key", ZHIHU_ACCESS_SECRET: ` ${zhihuKey} ` }).zhihuKey, zhihuKey);
  assert.equal(providerConfig({ OPENAI_API_KEY: "test-model-key", TAVILY_API_KEY: tavilyKey }).searchKey, tavilyKey);
});

test("Zhihu searches send the expected HTTP requests and preserve attributed links", async (context) => {
  const fetch = context.mock.method(globalThis, "fetch", async () => zhihuResults());
  const startedAt = Math.floor(Date.now() / 1000);
  const web = await searchZhihuWeb(zhihuKey, query);
  const community = await searchZhihuCommunity(zhihuKey, query);
  const finishedAt = Math.floor(Date.now() / 1000);

  assert.deepEqual(web, [{ url: articleUrl, title: "便携风扇", content: "比较运费与评价", source: "zhihu-web" }]);
  assert.deepEqual(community, [{ ...web[0], source: "zhihu-community" }]);
  assert.equal(fetch.mock.callCount(), 2);

  const paths = ["/api/v1/content/global_search", "/api/v1/content/zhihu_search"];
  for (const [index, { arguments: [input, init] }] of fetch.mock.calls.entries()) {
    const request = new URL(input);
    const headers = new Headers(init.headers);
    assert.equal(request.origin, "https://developer.zhihu.com");
    assert.equal(request.pathname, paths[index]);
    assert.equal(request.searchParams.get("Query"), query);
    assert.equal(request.searchParams.get("Count"), "7");
    assert(!request.href.includes(zhihuKey));
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "manual");
    assert.equal(headers.get("Authorization"), `Bearer ${zhihuKey}`);
    assert.equal(headers.get("Content-Type"), "application/json");
    const timestamp = Number(headers.get("X-Request-Timestamp"));
    assert(Number.isInteger(timestamp) && timestamp >= startedAt && timestamp <= finishedAt);
  }
});

test("local search selects Zhihu over Tavily and supports Tavily-only configuration", async (context) => {
  const fetch = context.mock.method(globalThis, "fetch", async (url) => {
    if (new URL(url).hostname === "developer.zhihu.com") return zhihuResults();
    return Response.json({ results: [{ url: "https://example.com/fan", title: "Desk fan", content: "USD 35, including shipping" }] });
  });
  const tavily = { OPENAI_API_KEY: "test-model-key", TAVILY_API_KEY: tavilyKey };
  const zhihuFront = providerConfig({ ...tavily, ZHIHU_ACCESS_SECRET: zhihuKey });
  assert.equal((await searchLocal(zhihuFront, query))[0].source, "zhihu-web");
  assert.equal((await searchLocal(providerConfig(tavily), query))[0].source, "tavily");
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url] }) => new URL(url).hostname), ["developer.zhihu.com", "api.tavily.com"]);
  const [, tavilyRequest] = fetch.mock.calls[1].arguments;
  assert.equal(tavilyRequest.method, "POST");
  assert.equal(tavilyRequest.redirect, "manual");
  assert.equal(new Headers(tavilyRequest.headers).get("Authorization"), `Bearer ${tavilyKey}`);
  assert.equal(JSON.parse(tavilyRequest.body).query, query);
});

test("authenticated search requests reject redirects without following or parsing them", async (context) => {
  const zhihuPayload = await zhihuResults().json();
  const tavilyPayload = { results: [{ url: "https://example.com/fan", title: "Desk fan", content: "USD 35, including shipping" }] };
  const fetch = context.mock.method(globalThis, "fetch", async (url) => {
    const payload = new URL(url).hostname === "developer.zhihu.com" ? zhihuPayload : tavilyPayload;
    return Response.json(payload, { status: 307, headers: { Location: "https://redirect.example/search" } });
  });
  const tavily = providerConfig({ OPENAI_API_KEY: "test-model-key", TAVILY_API_KEY: tavilyKey });

  await assert.rejects(searchZhihuWeb(zhihuKey, query), /返回 HTTP 307/);
  await assert.rejects(searchLocal(tavily, query), /返回 HTTP 307/);

  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url, init] }) => [
    new URL(url).hostname, init.redirect, new Headers(init.headers).get("Authorization"),
  ]), [
    ["developer.zhihu.com", "manual", `Bearer ${zhihuKey}`],
    ["api.tavily.com", "manual", `Bearer ${tavilyKey}`],
  ]);
});

test("a successful empty Zhihu search returns an empty list", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ Code: 0, Data: { Items: [] } }));
  assert.deepEqual(await searchZhihuWeb(zhihuKey, query), []);
});

const failureCases = [
  ["HTTP rate limit", () => Response.json({}, { status: 429 }), /配额限制/],
  ["authentication failure", () => Response.json({ Code: 20001, Message: zhihuKey }), /鉴权失败/],
  ["business quota failure", () => Response.json({ Code: 30001, Message: zhihuKey }), /配额限制/],
  ["malformed response", () => Response.json({ Code: 0, Data: { Items: null } }), /字段未通过校验/],
];

for (const [name, response, expected] of failureCases) {
  test(`Zhihu ${name} is reported without disclosing credentials`, async (context) => {
    context.mock.method(globalThis, "fetch", async () => response());
    await assert.rejects(searchZhihuWeb(zhihuKey, query), (error) => {
      assert.match(error.message, expected);
      assert(!error.message.includes(zhihuKey));
      return true;
    });
  });
}
