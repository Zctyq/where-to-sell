import { demoAnalyze, demoCreative, demoPropose } from "../demo";
import { supportsDemoLanguage } from "../demo-creative";
import { liveAnalyze, livePropose } from "./analysis";
import { liveCreative } from "./creative";
import { ProviderError, providerConfig, searchConfig } from "./providers";
import { analyzeInput, creativeInput, errorResponse } from "./requests";
import { withReviewedSnapshot } from "./reviewed-snapshot";
import { withStorefrontPrices } from "./storefront";

type ServiceEnvironment = Record<string, string | undefined>;

export async function handleAnalyze(request: Request, env: ServiceEnvironment = process.env): Promise<Response> {
  try {
    const { product, phase, proposal, countries, forceManual } = await analyzeInput(request);
    const config = forceManual ? null : providerConfig(env);
    const research = forceManual ? null : searchConfig(env);
    const priorCountries = countries?.length ? countries : proposal?.candidates.map(({ country }) => country);
    const propose = async () => {
      if (config) {
        try {
          return await livePropose(config, product, priorCountries);
        } catch (error) {
          if (!(error instanceof ProviderError)) throw error;
        }
      }
      return demoPropose(product, priorCountries);
    };
    if (phase === "propose") return Response.json(await propose());
    const confirmed = proposal && (!proposal.productName || proposal.productName === product.name) && !forceManual
      ? proposal : await propose();
    const result = research ? await liveAnalyze(research, product, confirmed, countries, config) : demoAnalyze(product, priorCountries, confirmed);
    if (!forceManual && !research && result.mode === "manual") {
      for (const market of result.markets) {
        market.missing.push("全网和社区检索未运行（服务端缺知乎开放平台或 Tavily 检索凭证）");
        market.rationale.text = "先补齐当地买家反馈、零售报价、单件运费和每单成本，再评估试卖。";
      }
    }
    if (forceManual) return Response.json(result);
    return Response.json(await withStorefrontPrices(withReviewedSnapshot(result, product), product));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function handleCreative(request: Request, env: ServiceEnvironment = process.env): Promise<Response> {
  try {
    const input = await creativeInput(request);
    const config = providerConfig(env);
    if (config && input.mode === "live") return Response.json(await liveCreative(config, input));
    if (!supportsDemoLanguage(input.language)) {
      return Response.json({ error: "离线模板暂不支持该语言，请选择其他广告语言。", retryable: false }, { status: 400 });
    }
    return Response.json(demoCreative(input));
  } catch (error) {
    return errorResponse(error);
  }
}
