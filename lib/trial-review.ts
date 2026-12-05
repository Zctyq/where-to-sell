import type { Analysis, Market } from "./types";
import { calculateAdAllowance } from "./money";

export interface TrialEntry {
  currency: string;
  spend?: number | null;
  orders?: number | null;
  refunds?: number | null;
  refundLoss?: number | null;
}

export interface TrialRound {
  start: string;
  end: string;
  initialMarket: string | null;
  minimum: number;
  entries: Record<string, TrialEntry>;
}

export interface SparePlan {
  currency: string;
  part?: string;
  compatible?: boolean;
  supplierNote?: string;
  unit?: number | null;
  packedShipping?: number | null;
  serviceShipping?: number | null;
  incidence?: number | null;
}

export interface DecisionNotes {
  rounds?: TrialRound[];
  spares?: Record<string, SparePlan>;
}

const nonnegative = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const count = (v: unknown): v is number => nonnegative(v) && Number.isSafeInteger(v);
const cents = (n: number) => Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;

function dateValid(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function validPeriod(start: string, end: string, today: string) {
  return dateValid(start) && dateValid(end) && start <= end && end <= today;
}

export function trialResult(market: Market, entry: TrialEntry | undefined, minimum: number) {
  const { currency, revenue, product, fulfillment, fees, profit } = market.costs;
  const blank = { net: null as number | null, cpa: null as number | null, gap: null as number | null, share: null as number | null };
  if (!entry) return { ...blank, state: "untracked", label: "本轮未记录这个市场" };
  if (entry.currency !== currency) return { ...blank, state: "currency", label: "本轮以 " + entry.currency + " 记录，请核对核算币种" };
  const { orders, refunds, spend } = entry;
  if (!nonnegative(spend) || !count(orders) || !count(refunds)) return { ...blank, state: "incomplete", label: "填入花费、订单数和全额退款单数" };
  if (refunds > orders) return { ...blank, state: "invalid", label: "全额退款单数不能超过已发货订单数" };
  const net = orders - refunds;
  if (!net) return { ...blank, net, state: "no-orders", label: spend > 0 ? "已有花费，尚无有效订单，先检查转化和退款" : "尚无有效订单" };
  const cpa = cents(spend / net);
  const reserve = market.costs.returns;
  const loss = entry.refundLoss ?? (refunds === 0 && nonnegative(reserve) ? net * reserve : null);
  if (!nonnegative(loss)) return { ...blank, net, cpa, state: "incomplete", label: refunds > 0 ? "补充实际退款净支出" : "补充预计退货损失或实际退款净支出" };
  if (!nonnegative(revenue) || !nonnegative(product) || !nonnegative(fulfillment) || !nonnegative(fees) || !nonnegative(profit)) {
    return { ...blank, net, cpa, state: "incomplete", label: "补齐本市场的实收、成本和目标利润" };
  }
  // All shipped orders incur variable costs. Actual refund losses replace the forecast return reserve.
  if (revenue === 0) return { ...blank, net, cpa, state: "incomplete", label: "请先核对本市场的每单实收" };
  const total = orders * (revenue - product - fulfillment - fees) - loss - spend - net * profit;
  const gap = cents(total / net);
  const share = revenue > 0 ? gap / revenue : null;
  const enough = count(minimum) && minimum >= 1 && net >= minimum;
  if (!enough) return { net, cpa, gap, share, state: "observe", label: "继续观察，尚未达到本轮有效单数" };
  if (gap < 0) return { net, cpa, gap, share, state: "adjust", label: "先调整预算或成本" };
  return { net, cpa, gap, share, state: "ready", label: "达到本轮补货条件" };
}

export function reviewRound(analysis: Analysis, round: TrialRound) {
  const rows = analysis.markets.map((market) => ({ market, ...trialResult(market, round.entries[market.candidate.country], round.minimum) }));
  const candidates = rows.filter((r) => r.state === "ready");
  const mixed = new Set(candidates.map((r) => r.market.costs.currency)).size > 1;
  const metric = (row: typeof rows[number]) => mixed ? row.share : row.gap;
  const ranked = candidates.filter((r) => metric(r) !== null).sort((a, b) => metric(b)! - metric(a)!);
  const best = ranked[0];
  const tied = best ? ranked.filter((r) => Math.abs(metric(r)! - metric(best)!) < 1e-9) : [];
  return { rows, mixed, leaders: tied.map((r) => r.market.candidate.name) };
}

export function compareSpare(plan: SparePlan) {
  const { unit, packedShipping, serviceShipping, incidence } = plan;
  if (!nonnegative(unit) || !nonnegative(packedShipping) || !nonnegative(serviceShipping)) return null;
  const packed = unit + packedShipping;
  const onClaim = unit + serviceShipping;
  const frequency = nonnegative(incidence) && incidence <= 100 ? incidence / 100 : null;
  const expected = frequency === null ? null : frequency * onClaim;
  return { packed: cents(packed), onClaim: cents(onClaim), threshold: onClaim > 0 ? packed / onClaim * 100 : null,
    expected: expected === null ? null : cents(expected), difference: expected === null ? null : cents(packed - expected) };
}

// A quote is expressed per original order. Applying either option is a scenario and never overwrites the seller's costs.
export function allowanceAfterSpare(market: Market, extra: number) {
  const current = calculateAdAllowance(market.costs);
  return current === null ? null : cents(current - extra);
}
