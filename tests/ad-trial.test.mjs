import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./bundle.mjs";

const { assessAdTrial, createTrialEntries } = await loadModule("lib/ad-trial.ts");

test("trial entries stay separate and blank is distinguishable from measured zero", () => {
  const entries = createTrialEntries();
  entries.A = { spend: "30", clicks: "29", orders: "0" };
  const result = assessAdTrial(entries, 8);
  assert.equal(result.status, "insufficient");
  assert.equal(result.winner, null);
  assert.equal(result.arms.A.orders, 0);
  assert.equal(result.arms.A.costPerOrder, null);
  assert.equal(result.arms.B.orders, null);
  assert.deepEqual(result.reasons, [
    "A 版还差 1 次点击", "A 版还差 5 笔归因订单", "B 版待填写花费、点击、归因订单",
  ]);
});

test("invalid counts and zero paid spend cannot decide a result", () => {
  const result = assessAdTrial({
    A: { spend: "40", clicks: "90.5", orders: "5" },
    B: { spend: "0", clicks: "90", orders: "5" },
  }, 12);
  assert.equal(result.status, "insufficient");
  assert.equal(result.arms.A.clicks, null);
  assert.equal(result.arms.B.costPerOrder, null);
  assert.match(result.reasons[0], /点击须填写有效的非负整数/);
  assert.match(result.reasons[1], /核对付费口径/);
});

test("a qualifying arm is chosen by cost per attributed order, not click volume, with profitability shown separately", () => {
  const entries = {
    A: { spend: "50", clicks: "90", orders: "5" },
    B: { spend: "40", clicks: "30", orders: "5" },
  };
  const result = assessAdTrial(entries, 8);
  assert.equal(result.status, "recommended");
  assert.equal(result.winner, "B");
  assert.equal(result.improvement, 20);
  assert.equal(result.arms.A.costPerOrder, 10);
  assert.equal(result.arms.B.costPerOrder, 8);
  assert.equal(result.arms.A.exceedsAllowance, true);
  assert.equal(result.arms.B.exceedsAllowance, false);
});

test("nearby or equal order costs leave no winner even with qualifying volumes", () => {
  const arm = { spend: "50", clicks: "50", orders: "5" };
  const close = assessAdTrial({ A: arm, B: { ...arm, spend: "42" } }, null);
  assert.equal(close.status, "close");
  assert.equal(close.winner, null);
  assert.match(close.reasons[0], /未达到 20%/);
  const tie = assessAdTrial({ A: arm, B: arm }, null);
  assert.equal(tie.status, "close");
  assert.equal(tie.winner, null);
  assert.match(tie.reasons[0], /相同/);
});

test("decision uses unrounded costs and rejects fractional cents", () => {
  const arm = { spend: "0.02", clicks: "30", orders: "5" };
  const result = assessAdTrial({ A: arm, B: { ...arm, spend: "0.01" } }, null);
  assert.equal(result.winner, "B");
  assert.equal(result.improvement, 50);

  const invalid = assessAdTrial({ A: arm, B: { ...arm, spend: "0.001" } }, null);
  assert.equal(invalid.winner, null);
  assert.match(invalid.reasons[0], /两位小数/);
});
