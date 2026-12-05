import { marketGuidance, productGuidance } from "../market-guidance";
import { demoAnalyze, demoPropose } from "../demo";
import { liveAnalyze, livePropose } from "./analysis";
import { ProviderError, providerConfig, searchConfig } from "./providers";
import { analyzeInput, errorResponse } from "./requests";
import { applyQuoteCaveats } from "../quote-review";
import { withReviewedSnapshot } from "./reviewed-snapshot";
import { withStorefrontPrices } from "./storefront";
import { explainMarkets, refineQueries } from "./market-ai";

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
          if (!(error instanceof ProviderError) || config.provider === "ark" || product.supplierText) throw error;
        }
      }
      return demoPropose(product, priorCountries);
    };
    if (phase === "propose") return Response.json(productGuidance(await propose()));
    const initial = proposal && (!proposal.productName || proposal.productName === product.name) && !forceManual
      ? proposal : await propose();
    const confirmed = config ? await refineQueries(config, product, productGuidance(initial)) : productGuidance(initial);
    // Only seller-confirmed fields from the supplier description enter research.
    const researchProduct = { ...product, supplierText: undefined };
    const offline = () => demoAnalyze(researchProduct, priorCountries, confirmed);
    const result = research ? await liveAnalyze(research, researchProduct, confirmed, countries, config).catch((error) => {
      if (!(error instanceof ProviderError)) throw error;
      const backup = withReviewedSnapshot(offline(), researchProduct);
      if (!backup.evidence.some((item) => item.source === "public-snapshot")) throw error;
      for (const market of backup.markets) market.missing.push("本次实时检索失败，以下留档请按采集日期复核。");
      return backup;
    }) : offline();
    if (!forceManual && !research && result.mode === "manual") {
      for (const market of result.markets) {
        market.missing.push("全网和社区检索未运行（服务端缺知乎开放平台或 Tavily 检索凭证）");
        market.rationale.text = "先补齐当地买家反馈、零售报价、单件运费和每单成本，再评估试卖。";
      }
    }
    if (forceManual) return Response.json(applyQuoteCaveats(marketGuidance(withReviewedSnapshot(result, researchProduct)), researchProduct));
    const enriched = await withStorefrontPrices(withReviewedSnapshot(result, researchProduct), researchProduct);
    const analyzed = config ? await explainMarkets(config, researchProduct, enriched) : enriched;
    return Response.json(applyQuoteCaveats(marketGuidance(analyzed), researchProduct));
  } catch (error) {
    return errorResponse(error);
  }
}
