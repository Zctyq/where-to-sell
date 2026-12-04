type AuthEnvironment = Record<string, string | undefined>;

interface AuthConfig {
  password: string;
  secondPassword?: string;
  secret: Uint8Array<ArrayBuffer>;
}

const username = "welcome";
const cookieName = "workbench_session";
const sessionSeconds = 8 * 60 * 60;
const formLimit = 4096;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function configuration(env: AuthEnvironment): AuthConfig | null {
  const password = env.WORKBENCH_PASSWORD;
  const rawSecret = env.WORKBENCH_SESSION_SECRET;
  if (!password || !rawSecret || rawSecret === password) return null;
  const secret = encoder.encode(rawSecret);
  const secondPassword = env.WORKBENCH_PASSWORD_WELCOME1;
  return secret.length >= 32 ? { password, secret, secondPassword: secondPassword === rawSecret ? undefined : secondPassword } : null;
}

function signingKey(secret: AuthConfig["secret"]) {
  return crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string) {
  const decoded = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

function sessionPayload(token: string, password: string) {
  return encoder.encode(JSON.stringify(["workbench-session", token, password]));
}

function epochSeconds() {
  return Math.floor(Date.now() / 1000);
}

export async function sessionUser(cookieHeader: string | null, env: AuthEnvironment): Promise<"welcome" | "welcome1" | null> {
  const config = configuration(env);
  if (!config || !cookieHeader) return null;
  const cookies = cookieHeader.split(";").map((cookie) => cookie.trim()).filter((cookie) => cookie.startsWith(`${cookieName}=`));
  if (cookies.length !== 1) return null;

  const value = cookies[0].slice(cookieName.length + 1);
  const parts = /^((?:v1|v2\.(welcome1?))\.(\d{10,12})\.[\w-]{22})\.([\w-]{43})$/.exec(value);
  if (!parts) return null;
  const [, token, owner, expires, signature] = parts;
  const account = owner === "welcome1" ? "welcome1" : "welcome";
  const password = account === "welcome1" ? config.secondPassword : config.password;
  if (!password || Number(expires) <= epochSeconds()) return null;

  try {
    const bytes = fromBase64Url(signature);
    if (base64Url(bytes) !== signature) return null;
    const key = await signingKey(config.secret);
    return await crypto.subtle.verify("HMAC", key, bytes, sessionPayload(token, password)) ? account : null;
  } catch {
    return null;
  }
}

export async function hasSession(cookieHeader: string | null, env: AuthEnvironment) {
  return (await sessionUser(cookieHeader, env)) !== null;
}

function reply(status: number, message: string, headers?: HeadersInit) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "text/plain; charset=utf-8");
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(message, { status, headers: responseHeaders });
}

function redirect(path: string, cookie?: string) {
  const headers = new Headers({ Location: path, "Cache-Control": "no-store" });
  if (cookie) headers.set("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

function buildCookie(value: string, maxAge: number, request: Request) {
  const parts = [`${cookieName}=${value}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAge}`];
  if (new URL(request.url).protocol === "https:") parts.push("Secure");
  return parts.join("; ");
}

function csrfAllowed(request: Request) {
  const headers = request.headers;
  const site = headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const target = new URL(request.url);
  // Next.js may construct an internal URL using localhost instead of the browser's Host.
  const host = headers.get("Host");
  const matchesOrigin = (value: string) => value === target.origin || (host !== null && value === `${target.protocol}//${host}`);
  const origin = headers.get("Origin");
  if (origin !== null) return matchesOrigin(origin);
  const referer = headers.get("Referer");
  if (!referer) return true;
  try {
    return matchesOrigin(new URL(referer).origin);
  } catch {
    return false;
  }
}

function requirePost(request: Request) {
  if (request.method !== "POST") return reply(405, "只接受 POST 请求。", { Allow: "POST" });
  if (!csrfAllowed(request)) return reply(403, "拒绝跨来源提交。");
  return null;
}

async function readForm(request: Request): Promise<URLSearchParams | Response> {
  const contentType = request.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/x-www-form-urlencoded") return reply(415, "请使用登录表单提交。");
  if (Number(request.headers.get("Content-Length")) > formLimit) return reply(413, "登录表单超出长度限制。");
  const reader = request.body?.getReader();
  if (!reader) return new URLSearchParams();

  const buffer = new Uint8Array(formLimit);
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (size + chunk.value.byteLength > formLimit) {
        void reader.cancel().catch(() => {});
        return reply(413, "登录表单超出长度限制。");
      }
      buffer.set(chunk.value, size);
      size += chunk.value.byteLength;
    }
    return new URLSearchParams(decoder.decode(buffer.subarray(0, size)));
  } catch {
    return reply(400, "无法读取登录表单。");
  } finally {
    reader.releaseLock();
  }
}

export async function handleLogin(request: Request, env: AuthEnvironment): Promise<Response> {
  const invalidRequest = requirePost(request);
  if (invalidRequest) return invalidRequest;
  const config = configuration(env);
  if (!config) return reply(503, "登录服务暂不可用。");
  const form = await readForm(request);
  if (form instanceof Response) return form;
  const names = form.getAll("username");
  const passwords = form.getAll("password");
  const failed = () => redirect("/login?error=invalid");
  if (names.length !== 1 || passwords.length !== 1) return failed();

  try {
    const key = await signingKey(config.secret);
    const submitted = encoder.encode(JSON.stringify(["workbench-login", names[0], passwords[0]]));
    const account = names[0] === "welcome1" ? "welcome1" : username;
    const password = account === "welcome1" ? config.secondPassword : config.password;
    if (!password) return failed();
    const known = encoder.encode(JSON.stringify(["workbench-login", account, password]));
    const proof = await crypto.subtle.sign("HMAC", key, submitted);
    if (!await crypto.subtle.verify("HMAC", key, proof, known)) return failed();

    const nonce = base64Url(crypto.getRandomValues(new Uint8Array(16)));
    const token = `v2.${account}.${epochSeconds() + sessionSeconds}.${nonce}`;
    const signature = await crypto.subtle.sign("HMAC", key, sessionPayload(token, password));
    return redirect("/", buildCookie(`${token}.${base64Url(new Uint8Array(signature))}`, sessionSeconds, request));
  } catch {
    return reply(503, "登录服务暂不可用。");
  }
}

export async function handleLogout(request: Request): Promise<Response> {
  const invalidRequest = requirePost(request);
  if (invalidRequest) return invalidRequest;
  return redirect("/login", buildCookie("", 0, request));
}
