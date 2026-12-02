import type { Product, SellingPoint } from "./types";

const waterproof = /防水|防滴|防泼水|防泼溅|防潑水|耐水|耐泼溅|拒水|撥水|はっ水|ウォータープルーフ|water(?:proof|resistan|repellen)|splash(?:proof|resistan)|rain(?:proof|resistan)|wasserdicht|wasserfest|wasserabweis|regenfest|étanche|déperlan|imperm[ée]a|apruebadeagua|resistentealagua|กันน้ำ|ทนน้ำ|kalisair|tahanair|chốngnước|방수|مقاومللماء/i;

export class AdBenefitError extends Error {}

export function normalizeAdClaim(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "");
}

export function mentionsPlannedBenefit(value: string, planned: string[]): boolean {
  const claim = normalizeAdClaim(value);
  return planned.some((feature) => {
    const term = normalizeAdClaim(feature);
    return Boolean(term && (claim.includes(term) || (waterproof.test(term) && waterproof.test(claim))));
  });
}

export function isConfirmedAdBenefit(product: Product, benefit: SellingPoint): boolean {
  const claim = normalizeAdClaim(benefit.text);
  return Boolean(claim && !mentionsPlannedBenefit(benefit.text, product.planned)
    && !product.planned.some((feature) => normalizeAdClaim(feature).includes(claim)));
}

export function defaultHeadlineBenefitIds(product: Product): [string, string] | null {
  const benefits = product.benefits.filter((benefit) => isConfirmedAdBenefit(product, benefit));
  const preferred = product.sampleId === "fan" ? ["fan-speeds", "fan-angle"] : [];
  const [first, ...rest] = [...preferred.flatMap((id) => benefits.find((item) => item.id === id) ?? []), ...benefits];
  if (!first) return null;
  const firstClaim = normalizeAdClaim(first.text);
  const second = rest.find(({ id, text }) => id !== first.id && normalizeAdClaim(text) !== firstClaim);
  return second ? [first.id, second.id] : null;
}
