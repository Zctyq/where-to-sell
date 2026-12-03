import { handleAnalyze, handleCreative } from "../lib/live/handlers";
import { handleZhihuSearch } from "../lib/live/zhihu-search";
import { handleLogin, handleLogout, hasSession } from "../lib/auth";
import { protectedApi, redirectTo, showLogin } from "../lib/access-routes";

const routes = new Map([
  ["/api/analyze", handleAnalyze],
  ["/api/creative", handleCreative],
  ["/api/zhihu/search", handleZhihuSearch],
]);

type Asset = { mime: string; base64: string };
declare const SITE_ASSETS: Record<string, Asset>;
declare const SITE_ASSET_ALIASES: Record<string, string>;

export default {
  async fetch(request: Request, env: Record<string, string | undefined>) {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/api/session/login") return handleLogin(request, env);
    if (pathname === "/api/session/logout") return handleLogout(request);
    if (pathname === "/login") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
      }
      const response = await showLogin(request, env);
      return request.method === "HEAD" ? new Response(null, response) : response;
    }
    const handler = routes.get(pathname);
    if (handler) {
      if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      return protectedApi(request, env, handler);
    }
    const isAlias = Object.hasOwn(SITE_ASSET_ALIASES, pathname);
    const assetPath = isAlias ? SITE_ASSET_ALIASES[pathname] : pathname;
    const asset = Object.hasOwn(SITE_ASSETS, assetPath) ? SITE_ASSETS[assetPath] : null;
    if (!asset || (request.method !== "GET" && request.method !== "HEAD")) return new Response("Not found", { status: 404 });
    if (pathname === "/" && !await hasSession(request.headers.get("Cookie"), env)) return redirectTo("/login");
    const body = request.method === "HEAD" ? null : Uint8Array.from(atob(asset.base64), (character) => character.charCodeAt(0));
    const cacheControl = isAlias ? "no-cache" : "public, max-age=300";
    return new Response(body, { headers: {
      "Content-Type": asset.mime,
      "Cache-Control": pathname === "/" ? "private, no-store" : cacheControl,
      "X-Content-Type-Options": "nosniff",
    } });
  },
};
