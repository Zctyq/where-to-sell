import { countryOptions, today } from "../format";
import { searchZhihuCommunity, searchZhihuWeb } from "./providers";
import { errorResponse, jsonBody } from "./requests";
import { choice, InvalidShape, object, text } from "./schema";

const searchInput = object({
  country: text(2, 2),
  query: text(240),
  scope: choice("web", "community"),
});

export async function handleZhihuSearch(request: Request, env: Record<string, string | undefined> = process.env): Promise<Response> {
  try {
    const { country, query, scope } = searchInput.parse(await jsonBody(request));
    const market = countryOptions.find((item) => item.code === country.toUpperCase());
    if (!market) throw new InvalidShape();
    const secret = env.ZHIHU_ACCESS_SECRET?.trim();
    if (!secret) {
      return Response.json({
        error: "本站尚未配置知乎检索。你可以手填证据，或请站点管理员配置 ZHIHU_ACCESS_SECRET 后重试。",
        retryable: false,
      }, { status: 503 });
    }
    const search = scope === "community" ? searchZhihuCommunity : searchZhihuWeb;
    const countryName = scope === "community" ? market.name : new Intl.DisplayNames(["en"], { type: "region" }).of(market.code);
    const results = await search(secret, `${countryName} ${query}`);
    return Response.json({ results, date: today() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
