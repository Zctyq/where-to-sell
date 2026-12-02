import type { Costs, EvidencePrice } from "./types";

function roundMoney(value: number): number {
  return Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * 100) / 100;
}

function isAmount(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function calculateAdAllowance(costs: Costs): number | null {
  const { revenue, product, fulfillment, fees, returns, profit } = costs;
  const deductions = [product, fulfillment, fees, returns, profit];
  if (!/^[A-Z]{3}$/.test(costs.currency) || !isAmount(revenue) || !deductions.every(isAmount)) return null;
  return roundMoney(revenue - deductions.reduce((total, amount) => total + amount, 0));
}

export function calculateActualCac(spend: number | null, orders: number | null): number | null {
  if (!isAmount(spend) || !isAmount(orders) || !Number.isInteger(orders) || orders === 0) return null;
  return roundMoney(spend / orders);
}

export function calculateProfitGap(allowance: number | null, actual: number | null): number | null {
  if (allowance === null || !Number.isFinite(allowance) || !isAmount(actual)) return null;
  return roundMoney(allowance - actual);
}

export function assessEvidenceLandingPrice(price: EvidencePrice | undefined, currency: string) {
  if (price?.referenceOnly) return { value: null, issue: "reference" } as const;
  if (!price || !isAmount(price.amount)) return { value: null, issue: "price" } as const;
  const shipping = price.shipping === "included" ? 0 : price.shippingAmount;
  if (price.shipping === "unknown" || !isAmount(shipping)) return { value: null, issue: "shipping" } as const;
  const localPrice = price.amount + shipping;
  let converted = localPrice;
  if (price.currency.toUpperCase() !== currency.toUpperCase()) {
    const fx = price.fx;
    if (!fx || fx.toCurrency.toUpperCase() !== currency.toUpperCase() || !isAmount(fx.rate) || fx.rate === 0 || !fx.date.trim()) {
      return { value: null, issue: "rate" } as const;
    }
    converted *= fx.rate;
  }
  const value = roundMoney(converted);
  return Number.isFinite(value) ? { value, issue: null } as const : { value: null, issue: "price" } as const;
}

export function evidenceLandingPrice(price: EvidencePrice | undefined, currency: string): number | null {
  return assessEvidenceLandingPrice(price, currency).value;
}
