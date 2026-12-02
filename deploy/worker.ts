import { handleAnalyze, handleCreative } from "../lib/live/handlers";

type Asset = { mime: string; base64: string };
declare const SITE_ASSETS: Record<string, Asset>;

export default {
  async fetch(request: Request, env: Record<string, string | undefined>) {
    const pathname = new URL(request.url).pathname;
    const handler = pathname === "/api/analyze" ? handleAnalyze : pathname === "/api/creative" ? handleCreative : null;
    if (handler) {
      if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      return handler(request, env);
    }
    const asset = Object.hasOwn(SITE_ASSETS, pathname) ? SITE_ASSETS[pathname] : null;
    if (!asset || (request.method !== "GET" && request.method !== "HEAD")) return new Response("Not found", { status: 404 });
    const body = request.method === "HEAD" ? null : Uint8Array.from(atob(asset.base64), (character) => character.charCodeAt(0));
    return new Response(body, { headers: {
      "Content-Type": asset.mime,
      "Cache-Control": pathname === "/" ? "no-cache" : "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    } });
  },
};
