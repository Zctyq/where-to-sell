import { hasSession } from "./auth";
import { loginPage } from "./login-page";

type Env = Record<string, string | undefined>;

export function redirectTo(path: "/" | "/login") {
  return new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "private, no-store" } });
}

export async function showLogin(request: Request, env: Env): Promise<Response> {
  if (await hasSession(request.headers.get("Cookie"), env)) return redirectTo("/");
  return loginPage(new URL(request.url).searchParams.get("error") === "invalid");
}

export async function protectedApi(
  request: Request,
  env: Env,
  handler: (request: Request, env: Env) => Promise<Response>,
): Promise<Response> {
  if (!await hasSession(request.headers.get("Cookie"), env)) {
    return Response.json({ error: "请先登录工作台。", retryable: false }, {
      status: 401,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  return handler(request, env);
}
