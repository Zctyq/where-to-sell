import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const site = "https://workbench.example";
const credentials = {
  WORKBENCH_PASSWORD: randomBytes(18).toString("base64url"),
  WORKBENCH_SESSION_SECRET: randomBytes(48).toString("base64url"),
};
const workbench = '<!doctype html><main id="root">Protected workbench fixture</main>';
const sampleImages = new Map();
for (const name of ["sample-fan.webp", "sample-backpack.webp"]) {
  sampleImages.set(`/${name}`, await readFile(new URL(`../public/${name}`, import.meta.url)));
}

const assets = { "/": { mime: "text/html; charset=utf-8", base64: Buffer.from(workbench).toString("base64") } };
for (const [path, data] of sampleImages) assets[path] = { mime: "image/webp", base64: data.toString("base64") };

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../deploy/worker.ts", import.meta.url))],
  bundle: true, format: "esm", target: "es2022", write: false,
  define: { SITE_ASSETS: JSON.stringify(assets), SITE_ASSET_ALIASES: "{}" },
});
const { default: worker } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`);

function request(path, init = {}, env = credentials) {
  return worker.fetch(new Request(new URL(path, site), init), env);
}

function redirectPath(response) {
  const location = response.headers.get("Location");
  assert.ok(location, "expected a redirect Location header");
  const url = new URL(location, site);
  assert.equal(url.origin, site);
  return url.pathname + url.search;
}

function login(username = "welcome", password = credentials.WORKBENCH_PASSWORD) {
  return request("/api/session/login", {
    method: "POST", headers: { Origin: site }, body: new URLSearchParams({ username, password }),
  });
}

async function authenticatedSession() {
  const response = await login();
  assert.equal(response.status, 303);
  assert.equal(redirectPath(response), "/");
  const setCookie = response.headers.get("Set-Cookie");
  assert.ok(setCookie, "successful login should set a session cookie");
  assert.match(setCookie, /;\s*HttpOnly(?:;|$)/i);
  assert.match(setCookie, /;\s*Secure(?:;|$)/i);
  assert.match(setCookie, /;\s*SameSite=(Lax|Strict)(?:;|$)/i);
  const cookie = setCookie.split(";", 1)[0];
  const equals = cookie.indexOf("=");
  assert.ok(equals > 0 && equals < cookie.length - 1);
  return { cookie, name: cookie.slice(0, equals), value: cookie.slice(equals + 1) };
}

test("anonymous workbench and research APIs require login but the login form is public", async () => {
  const root = await request("/");
  assert.ok([303, 307].includes(root.status));
  assert.equal(redirectPath(root), "/login");
  for (const path of ["/api/analyze", "/api/market-decision", "/api/zhihu/search"]) {
    const response = await request(path, { method: "POST", body: "{}" });
    assert.equal(response.status, 401, path);
  }

  const page = await request("/login");
  assert.equal(page.status, 200);
  assert.match(page.headers.get("Content-Type"), /^text\/html\b/i);
  const html = await page.text();
  assert.match(html, /<form\b[^>]*\bmethod\s*=\s*["']?post\b/i);
  assert.match(html, /<form\b[^>]*\baction\s*=\s*["']?\/api\/session\/login(?=["'\s>])/i);
  assert.match(html, /<input\b[^>]*\bname\s*=\s*["']?username\b/i);
  assert.match(html, /<input\b[^>]*\bname\s*=\s*["']?password\b/i);
  assert.match(html, /<input\b[^>]*\btype\s*=\s*["']?password\b/i);
  assert.doesNotMatch(html, /Protected workbench fixture/);
});

test("configured login grants the workbench and rejects incorrect credentials", async () => {
  const { cookie } = await authenticatedSession();
  const root = await request("/", { headers: { Cookie: cookie } });
  assert.equal(root.status, 200);
  assert.equal(await root.text(), workbench);

  const analysis = await request("/api/analyze", {
    method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({
      phase: "propose",
      product: { name: "测试商品", use: "", benefits: [], planned: [], changes: [], price: null, cost: null, currency: "USD", answers: {} },
    }),
  });
  assert.equal(analysis.status, 200);
  assert.equal((await analysis.json()).mode, "manual");

  const retiredCreative = await request("/api/creative", { method: "POST", headers: { Cookie: cookie } });
  assert.equal(retiredCreative.status, 404);

  for (const rejected of [await login("welcome", `${credentials.WORKBENCH_PASSWORD}-wrong`), await login("wrong-test-user")]) {
    assert.equal(rejected.status, 303);
    assert.equal(redirectPath(rejected), "/login?error=invalid");
  }
});

test("form submissions recognize the local Next.js host and reject a different origin", async () => {
  const check = (origin) => worker.fetch(new Request("http://localhost:3000/api/session/login", {
    method: "POST",
    headers: { Host: "127.0.0.1:3000", Origin: origin },
    body: new URLSearchParams({ username: "welcome", password: credentials.WORKBENCH_PASSWORD }),
  }), credentials);
  assert.equal((await check("http://127.0.0.1:3000")).status, 303);
  assert.equal((await check("https://other.example")).status, 403);
});

test("second account owns its session and its browser draft, and both passwords work independently", async () => {
  const second = randomBytes(18).toString("base64url");
  const env = { ...credentials, WORKBENCH_PASSWORD_WELCOME1: second };
  const submit = (username, password) => request("/api/session/login", {
    method: "POST", headers: { Origin: site }, body: new URLSearchParams({ username, password }),
  }, env);
  const session = await submit("welcome1", second);
  assert.equal(redirectPath(session), "/");
  const Cookie = session.headers.get("Set-Cookie").split(";", 1)[0];
  assert.match(await (await request("/", { headers: { Cookie } }, env)).text(), /data-account="welcome1"/);
  assert.equal(redirectPath(await submit("welcome1", credentials.WORKBENCH_PASSWORD)), "/login?error=invalid");
  assert.equal(redirectPath(await submit("welcome", second)), "/login?error=invalid");
  assert.equal(redirectPath(await request("/", { headers: { Cookie } }, credentials)), "/login");
  const original = await authenticatedSession();
  assert.equal(await (await request("/", { headers: { Cookie: original.cookie } }, env)).text(), workbench);
});

test("forged cookies and rotated session secrets cannot authorize protected routes", async () => {
  const { cookie, name, value } = await authenticatedSession();
  const signatureStart = value.lastIndexOf(".") + 1;
  const changed = value[signatureStart] === "A" ? "B" : "A";
  const forged = `${name}=${value.slice(0, signatureStart)}${changed}${value.slice(signatureStart + 1)}`;
  const rotated = { ...credentials, WORKBENCH_SESSION_SECRET: randomBytes(48).toString("base64url") };
  for (const [presented, env] of [[forged, credentials], [cookie, rotated]]) {
    const root = await request("/", { headers: { Cookie: presented } }, env);
    assert.ok([303, 307].includes(root.status));
    assert.equal(redirectPath(root), "/login");
    const api = await request("/api/analyze", { method: "POST", body: "{}", headers: { Cookie: presented } }, env);
    assert.equal(api.status, 401);
  }
});

test("logout expires the session cookie and redirects to the public login page", async () => {
  const { cookie, name } = await authenticatedSession();
  const response = await request("/api/session/logout", { method: "POST", headers: { Origin: site, Cookie: cookie } });
  assert.equal(response.status, 303);
  assert.equal(redirectPath(response), "/login");
  const setCookie = response.headers.get("Set-Cookie");
  assert.ok(setCookie);
  assert.equal(setCookie.split(";", 1)[0], `${name}=`);
  const expires = setCookie.match(/;\s*Expires=([^;]+)/i)?.[1];
  assert.ok(/;\s*Max-Age=0(?:;|$)/i.test(setCookie) || (expires && Date.parse(expires) <= Date.now()));
});

test("the original sample images can be loaded without a session", async () => {
  for (const [path, image] of sampleImages) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("Content-Type"), "image/webp");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), image);
  }
});
