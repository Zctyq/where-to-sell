import { demoAnalyze, demoCreative, demoPropose } from "../demo";
import { supportsDemoLanguage } from "../demo-creative";
import { liveAnalyze, livePropose } from "./analysis";
import { liveCreative } from "./creative";
import { providerConfig } from "./providers";
import { analyzeInput, creativeInput, errorResponse } from "./requests";

type ServiceEnvironment = Record<string, string | undefined>;

export async function handleAnalyze(request: Request, env: ServiceEnvironment = process.env): Promise<Response> {
  try {
    const { product, phase, proposal, countries, forceManual } = await analyzeInput(request);
    const config = forceManual ? null : providerConfig(env);
    if (config && (phase === "propose" || !proposal || proposal.mode === "live")) {
      if (phase === "propose") return Response.json(await livePropose(config, product, countries));
      const confirmed = proposal ?? await livePropose(config, product, countries);
      return Response.json(await liveAnalyze(config, product, confirmed, countries));
    }
    const priorCountries = proposal?.candidates.map(({ country }) => country) ?? countries;
    const proposed = proposal && !forceManual && proposal.mode !== "live" && phase !== "propose"
      ? proposal
      : demoPropose(product, priorCountries);
    if (phase === "propose") return Response.json(proposed);
    return Response.json(demoAnalyze(product, priorCountries, proposed));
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
