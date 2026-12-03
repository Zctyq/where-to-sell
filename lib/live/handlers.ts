import { demoAnalyze, demoPropose } from "../demo";
import { liveAnalyze, livePropose } from "./analysis";
import { ProviderError, providerConfig, searchConfig } from "./providers";
import { analyzeInput, errorResponse } from "./requests";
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
