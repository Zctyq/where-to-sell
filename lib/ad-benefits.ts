import type { Product, SellingPoint } from "./types";

const waterproofTerms = [
  "防水", "防雨", "防滴", "防泼水", "防泼溅", "防潑水", "耐水", "耐泼溅", "拒水", "撥水", "はっ水", "ウォータープルーフ",
  "a prueba de agua", "resistente al agua", "กันน้ำ", "ทนน้ำ", "kalis air", "tahan air", "chống nước", "방수", "مقاوم للماء",
  "su geçirmez", "suya dayanıklı", "waterdicht", "waterafstotend", "водонепроницаем", "водоотталкивающ",
].map(normalizeAdClaim);
const waterproofStems = /water(?:proof|resistan|repellen)|splash(?:proof|resistan)|rain(?:proof|resistan)|wasserdicht|wasserfest|wasserabweis|regenfest|étanch|déperlan|imperm[ée]a/;

export class AdBenefitError extends Error {}

export function normalizeAdClaim(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "");
}

function mentionsWaterproofing(value: string): boolean {
  return waterproofStems.test(value) || waterproofTerms.some((term) => value.includes(term));
}

export function mentionsPlannedBenefit(value: string, planned: string[]): boolean {
  const claim = normalizeAdClaim(value);
  return planned.some((feature) => {
    const term = normalizeAdClaim(feature);
    return Boolean(term && (claim.includes(term) || (mentionsWaterproofing(term) && mentionsWaterproofing(claim))));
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
