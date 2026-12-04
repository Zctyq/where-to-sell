import type { AnalyzeRequest } from "../types";
import { normalizeCountry } from "../demo";
import { ProviderError } from "./providers";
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
  supplierText: optional(text(3500, 0)), confirmedSpecs: optional(list(text(180), 12)),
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

export const supplierFact = object({ spec: text(180), quote: text(250) });
const proposal = object({ questions: list(question, 3), candidates: list(candidate, 3, 1), mode: dataMode, productName: optional(text(160)),
  supplierFacts: optional(list(supplierFact, 8)) });

const analyze = object({
  product, phase: optional(choice("propose", "research")), countries: optional(list(region, 3)),
  proposal: optional(proposal), forceManual: optional(flag),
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
  if (error instanceof InvalidShape) {
    return Response.json({ error: "提交的字段不完整或格式有误。请检查当前表单。", retryable: false }, { status: 400 });
  }
  if (error instanceof ProviderError) {
    return Response.json({ error: error.message, retryable: true }, { status: 502 });
  }
  return Response.json({ error: "服务未能完成请求。请重试，已填写的内容会保留。", retryable: true }, { status: 500 });
}
