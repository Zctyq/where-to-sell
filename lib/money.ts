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

export function evidenceLandingPrice(price: EvidencePrice | undefined, currency: string): number | null {
  if (!price || !isAmount(price.amount) || price.shipping === "unknown") return null;
  const shipping = price.shipping === "included" ? 0 : price.shippingAmount;
  if (!isAmount(shipping)) return null;
  const localPrice = price.amount + shipping;
  if (price.currency.toUpperCase() === currency.toUpperCase()) return roundMoney(localPrice);
  if (price.fx?.toCurrency.toUpperCase() !== currency.toUpperCase() || !isAmount(price.fx.rate) || price.fx.rate === 0 || !price.fx.date) return null;
  return roundMoney(localPrice * price.fx.rate);
}
