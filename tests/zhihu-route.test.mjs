import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./bundle.mjs";

const { handleZhihuSearch } = await loadModule("lib/live/zhihu-search.ts");
const form = { country: "SG", query: "pet water fountain", scope: "web" };
function search(body, env = {}) {
  return handleZhihuSearch(new Request("https://demo.example/api/zhihu/search", {
    method: "POST", body: JSON.stringify(body),
  }), env);
}

test("search needs only the server-side Zhihu secret and preserves citation URLs", async (t) => {
  const sourceUrl = "https://shop.example.sg/fountain?utm_source=zhihu";
  const fetch = t.mock.method(globalThis, "fetch", async (input, init) => {
    assert.equal(init.headers.Authorization, "Bearer test-only");
    const url = new URL(input);
    assert.equal(url.hostname, "developer.zhihu.com");
    assert.equal(url.pathname, "/api/v1/content/global_search");
    assert.equal(url.searchParams.get("Query"), "Singapore pet water fountain");
    return Response.json({ Code: 0, Data: { Items: [{
      Url: sourceUrl, Title: "Pet fountain", ContentText: "<em>Fountain</em> costs S$39.90.",
    }] } });
  });
  const response = await search(form, { ZHIHU_ACCESS_SECRET: "test-only" });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.match(payload.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(payload.results, [{
    title: "Pet fountain", content: "Fountain costs S$39.90.", url: sourceUrl, source: "zhihu-web",
  }]);
  assert.equal(fetch.mock.callCount(), 1);
});

test("invalid countries, scopes, empty queries and missing configuration cause no upstream call", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected fetch"); });
  for (const patch of [{ country: "XX" }, { scope: "other" }, { query: " " }]) {
    assert.equal((await search({ ...form, ...patch })).status, 400);
  }
  const response = await search(form);
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /尚未配置知乎/);
  assert.equal(fetch.mock.callCount(), 0);
});
