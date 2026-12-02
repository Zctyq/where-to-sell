import type { AnalyzeRequest, CreativeRequest } from "../types";
import { AdBenefitError, isConfirmedAdBenefit, normalizeAdClaim } from "../ad-benefits";
import { normalizeCountry } from "../demo";
import { ProviderError, publicUrl } from "./providers";
import { choice, type Contract, flag, InvalidShape, list, maybe, money, object, optional, record, text } from "./schema";

export const dataMode = choice("live", "demo", "manual");

const region = text(80);
const moneyCode: Contract<string> = {
  json: { type: "string" },
  parse(value) {
    const code = text(3).parse(value).toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) throw new InvalidShape();
    return code;
  },
};

const answers: Contract<Record<string, string>> = {
  json: { type: "object" },
  parse(value) {
    const entries = Object.entries(record(value));
    if (entries.length > 12) throw new InvalidShape();
    return Object.fromEntries(entries.map(([key, answer]) => [text(80).parse(key), text(1000, 0).parse(answer)]));
  },
};

const product = object({
  sampleId: optional(choice("fan", "backpack")),
  name: text(160), use: text(1000, 0),
  benefits: list(object({ id: text(100), text: text(300) }), 28),
  planned: list(text(300), 28), changes: list(text(300), 28),
  price: maybe(money), cost: maybe(money), currency: moneyCode, answers,
});

export const question = object({ id: text(80), text: text(240), placeholder: optional(text(180)) });

export const candidate = object({
  country: region, name: text(100), currency: moneyCode,
  language: text(50), languageName: text(80),
  reason: text(500), researchFocus: text(500), queryTerms: list(text(360), 4),
});

const proposal = object({ questions: list(question, 3), candidates: list(candidate, 3, 1), mode: dataMode, productName: optional(text(160)) });

const finding = object({ text: text(850), evidenceIds: list(text(100), 20) });
const adaptation = object({
  id: text(100), category: text(120), observation: finding, change: text(650), validation: text(650), feasible: flag,
});

const market = object({
  candidate, audience: text(600), demand: finding, obstacle: finding, rationale: finding,
  reversal: text(650), missing: list(text(300), 20), adaptations: list(adaptation, 12),
  costs: object({
    currency: moneyCode, revenue: maybe(money), product: maybe(money), fulfillment: maybe(money),
    fees: maybe(money), returns: maybe(money), profit: maybe(money),
  }),
  checkoutPrice: maybe(money),
});

const validUrl: Contract<string> = {
  json: { type: "string" },
  parse(value) {
    const url = text(2000, 0).parse(value);
    if (url && !publicUrl(url)) throw new InvalidShape();
    return url;
  },
};

const evidence = object({
  id: text(100), country: region, product: text(240), title: text(300), quote: text(3200, 0), url: validUrl,
  date: text(40, 0), mode: dataMode, kind: choice("price", "demand", "barrier"),
  marketScope: optional(text(400)),
  sourceNote: optional(text(350)),
  source: optional(choice("zhihu-web", "zhihu-community", "tavily", "public-snapshot", "storefront")),
  price: optional(object({
    amount: money, currency: moneyCode, shipping: choice("included", "excluded", "unknown"),
    shippingAmount: optional(money), shippingNote: optional(text(350)), shippingUrl: optional(validUrl),
    referenceOnly: optional(flag),
    fx: optional(object({ rate: money, toCurrency: moneyCode, date: text(40), source: optional(choice("manual")) })),
  })),
});

const analyze = object({
  product, phase: optional(choice("propose", "research")), countries: optional(list(region, 3)),
  proposal: optional(proposal), forceManual: optional(flag),
});

const creative = object({
  product, market, mode: dataMode, evidence: list(evidence, 80), selectedBenefitIds: list(text(100), 28),
  headlineBenefitIds: optional(list(text(100), 2, 2)), language: text(50), channel: text(120),
});

function distinct(values: string[]) {
  return new Set(values.map((value) => value.toLowerCase())).size === values.length;
}

export async function analyzeInput(request: Request): Promise<AnalyzeRequest> {
  const input = analyze.parse(await jsonBody(request));
  const countries = input.countries?.map((value) => {
    const country = normalizeCountry(value);
    if (!country) throw new InvalidShape();
    return country;
  });
  if (!distinct(input.product.benefits.map(({ id }) => id)) || !distinct(countries ?? [])
    || !distinct(input.proposal?.candidates.map(({ country }) => country) ?? [])) throw new InvalidShape();
  return { ...input, countries };
}

export async function creativeInput(request: Request): Promise<CreativeRequest> {
  const input = creative.parse(await jsonBody(request));
  const evidence = input.evidence.filter(({ country }) => country === input.market.candidate.country);
  const ids = new Set(input.selectedBenefitIds);
  const benefits = input.product.benefits.filter(({ id }) => ids.has(id));
  if (benefits.length !== ids.size || !distinct(benefits.map(({ id }) => id))
    || !distinct(evidence.map(({ id }) => id))) throw new InvalidShape();
  let headlineBenefitIds: CreativeRequest["headlineBenefitIds"];
  if (input.headlineBenefitIds) {
    const [aId, bId] = input.headlineBenefitIds;
    const a = benefits.find(({ id }) => id === aId);
    const b = benefits.find(({ id }) => id === bId);
    if (!a || !b || !isConfirmedAdBenefit(input.product, a) || !isConfirmedAdBenefit(input.product, b)
      || normalizeAdClaim(a.text) === normalizeAdClaim(b.text)) {
      throw new AdBenefitError("请为 A、B 标题分别选择不同的已确认卖点。");
    }
    headlineBenefitIds = [aId, bId];
  }
  return { ...input, headlineBenefitIds, product: { ...input.product, benefits }, evidence };
}

export async function jsonBody(request: Request): Promise<unknown> {
  const limit = 384_000;
  if (Number(request.headers.get("Content-Length")) > limit) throw new InvalidShape();
  const body = await request.text();
  if (body.length > limit) throw new InvalidShape();
  try {
    return JSON.parse(body);
  } catch {
    throw new InvalidShape();
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof AdBenefitError) {
    return Response.json({ error: error.message, retryable: false }, { status: 400 });
  }
  if (error instanceof InvalidShape) {
    return Response.json({ error: "提交的字段不完整或格式有误。请检查当前表单。", retryable: false }, { status: 400 });
  }
  if (error instanceof ProviderError) {
    return Response.json({ error: error.message, retryable: true }, { status: 502 });
  }
  return Response.json({ error: "服务未能完成请求。请重试，已填写的内容会保留。", retryable: true }, { status: 500 });
}
