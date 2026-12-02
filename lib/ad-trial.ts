import { numberValue } from "./format";

export const TRIAL_VARIANTS = ["A", "B"] as const;
export type TrialVariant = (typeof TRIAL_VARIANTS)[number];

export interface TrialEntry {
  spend: string;
  clicks: string;
  orders: string;
}

export type TrialEntries = Record<TrialVariant, TrialEntry>;

export interface TrialArm {
  spend: number | null;
  clicks: number | null;
  orders: number | null;
  costPerOrder: number | null;
  exceedsAllowance: boolean;
  issues: string[];
}

export interface TrialAssessment {
  arms: Record<TrialVariant, TrialArm>;
  status: "insufficient" | "close" | "recommended";
  winner: TrialVariant | null;
  improvement: number | null;
  reasons: string[];
}

export const TRIAL_MIN_CLICKS = 30;
export const TRIAL_MIN_ORDERS = 5;
export const TRIAL_MIN_IMPROVEMENT_PERCENT = 20;

export function createTrialEntries(): TrialEntries {
  return {
    A: { spend: "", clicks: "", orders: "" },
    B: { spend: "", clicks: "", orders: "" },
  };
}

function assessArm(entry: TrialEntry, allowance: number | null): TrialArm {
  const issues: string[] = [];
  const missing: string[] = [];

  function read(field: keyof TrialEntry, label: string): number | null {
    if (!entry[field].trim()) {
      missing.push(label);
      return null;
    }
    const value = numberValue(entry[field]);
    const isSpend = field === "spend";
    const cents = value === null ? 0 : Math.round(value * 100);
    const valid = value !== null && (isSpend
      ? Number.isSafeInteger(cents) && value === cents / 100
      : Number.isSafeInteger(value));
    if (!valid) {
      issues.push(isSpend ? "花费须填写非负金额，最多保留两位小数" : `${label}须填写有效的非负整数`);
      return null;
    }
    return value;
  }

  const spend = read("spend", "花费");
  const clicks = read("clicks", "点击");
  const orders = read("orders", "归因订单");
  if (missing.length) issues.push(`待填写${missing.join("、")}`);
  if (spend === 0) {
    issues.push((clicks ?? 0) > 0 || (orders ?? 0) > 0
      ? "请核对付费口径：花费为 0，但已记录点击或订单"
      : "待记录实际付费花费");
  }
  if (clicks !== null && clicks < TRIAL_MIN_CLICKS) issues.push(`还差 ${TRIAL_MIN_CLICKS - clicks} 次点击`);
  if (orders !== null && orders < TRIAL_MIN_ORDERS) issues.push(`还差 ${TRIAL_MIN_ORDERS - orders} 笔归因订单`);

  const costPerOrder = spend !== null && spend > 0 && orders !== null && orders > 0 ? spend / orders : null;
  return {
    spend,
    clicks,
    orders,
    costPerOrder,
    exceedsAllowance: costPerOrder !== null && allowance !== null && costPerOrder > allowance,
    issues,
  };
}

export function assessAdTrial(entries: TrialEntries, allowance: number | null): TrialAssessment {
  const arms = { A: assessArm(entries.A, allowance), B: assessArm(entries.B, allowance) };
  const reasons = TRIAL_VARIANTS.flatMap((variant) => arms[variant].issues.map((issue) => `${variant} 版${issue}`));
  const a = arms.A.costPerOrder;
  const b = arms.B.costPerOrder;
  if (reasons.length || a === null || b === null) {
    return { arms, status: "insufficient", winner: null, improvement: null, reasons };
  }

  const lower = Math.min(a, b);
  const higher = Math.max(a, b);
  const difference = higher > 0 ? ((higher - lower) / higher) * 100 : 0;
  const improvement = Math.round(difference * 10) / 10;
  if (difference + Number.EPSILON * 100 < TRIAL_MIN_IMPROVEMENT_PERCENT) {
    return {
      arms, status: "close", winner: null, improvement,
      reasons: [a === b ? "两版每笔归因订单广告费相同。" : `两版每笔归因订单广告费差距未达到 ${TRIAL_MIN_IMPROVEMENT_PERCENT}%。`],
    };
  }

  return { arms, status: "recommended", winner: a < b ? "A" : "B", improvement, reasons: [] };
}
