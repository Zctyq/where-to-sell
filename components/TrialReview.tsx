"use client";

import { useState } from "react";
import { amount, numberValue, today } from "@/lib/format";
import { reviewRound, validPeriod, type TrialEntry, type TrialRound } from "@/lib/trial-review";
import type { Analysis } from "@/lib/types";

const roundId = (r: TrialRound) => r.start + "/" + r.end;
export default function TrialReview({ analysis, rounds, preferred, onRounds }: { analysis: Analysis; rounds: TrialRound[];
  preferred: string | null; onRounds: (update: (r: TrialRound[]) => TrialRound[]) => void }) {
  const [chosen, choose] = useState("");
  const [adding, setAdding] = useState(false);
  const day = today();
  const [start, setStart] = useState(day);
  const [end, setEnd] = useState(day);
  const [error, setError] = useState("");
  const round = rounds.find((r) => roundId(r) === chosen) ?? rounds.at(-1);
  const when = (r: TrialRound) => r.start + " 至 " + r.end;
  const change = (transform: (r: TrialRound) => TrialRound) => {
    if (round) onRounds((old) => old.map((r) => roundId(r) === roundId(round) ? transform(r) : r));
  };
  const record = (country: string, key: keyof Omit<TrialEntry, "currency">, value: number | null) =>
    change((r) => ({ ...r, entries: { ...r.entries, [country]: { ...r.entries[country], [key]: value } } }));
  const create = () => {
    if (!validPeriod(start, end, day)) { setError("请选择有效的起止日期，结束日期不能晚于今天。"); return; }
    const entry: TrialRound = { start, end, initialMarket: preferred, minimum: 5,
      entries: Object.fromEntries(analysis.markets.map((m) => [m.candidate.country, { currency: m.costs.currency }])) };
    onRounds((old) => old.some((r) => roundId(r) === roundId(entry)) ? old : [...old, entry]);
    choose(roundId(entry)); setAdding(false); setError("");
  };
  const result = round ? reviewRound(analysis, round) : null;
  return <section><h3>下一批货发哪里？</h3>
    {rounds.length > 0 && <div className="decision-actions"><label>试卖记录<select value={round ? roundId(round) : ""} onChange={(e) => { choose(e.target.value); setAdding(false); }}>
      {[...rounds].reverse().map((r) => <option key={roundId(r)} value={roundId(r)}>{when(r)}</option>)}</select></label>
      <button type="button" className="text-button" onClick={() => { setAdding(!adding); setError(""); }}>{adding ? "收起日期" : "添加另一轮试卖"}</button></div>}
    {(!round || adding) && <div className="decision-entry"><p>为本轮选择相同的起止日期，再按市场填写订单、退款和履约费用。</p>
      <div className="decision-fields"><label>开始日期<input type="date" max={day} value={start} onChange={(e) => setStart(e.target.value)} /></label>
      <label>结束日期<input type="date" max={day} min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></label></div>
      <button type="button" className="button button-primary" onClick={create}>记录这轮试卖</button>
      {error && <p role="alert">{error}</p>}</div>}
    {round && result && !adding && <><div className="trial-conclusion" aria-live="polite"><small>本轮记录时的首选 · {round.initialMarket ?? "暂缓推荐"}</small>
      <h4>{result.leaders.length > 1 ? "本轮补货条件并列 · " + result.leaders.join("、") : result.leaders.length
        ? "下一批优先小量补货 · " + result.leaders[0] : "下一批先观察"}</h4>
      <p>{result.mixed ? "不同币种按每单目标利润差额占实收的比例比较。" : "按同周期有效订单和每单与目标利润的差额比较。"} 达标市场可小量补货。</p></div>
      <label className="minimum-orders">每个市场至少多少有效单再比较<input type="number" min="1" step="1" value={round.minimum || ""}
        onChange={(e) => { const n = Number(e.target.value); if (Number.isSafeInteger(n) && n >= 0) change((r) => ({ ...r, minimum: n })); }} /></label>
      {round.minimum < 1 && <p className="field-note">请输入至少 1 单。默认 5 单是可调整的试卖门槛。</p>}
      <div className="trial-markets">{result.rows.map(({ market, label, unitProfit, gap, net, state }) => {
        const { country, name } = market.candidate;
        const entry = round.entries[country];
        if (!entry) return <div key={country}><h4>{name}</h4><p>{label}</p></div>;
        const fields = [["orders", "已发货订单数"], ["refunds", "全额退款单数"], ["fulfillmentTotal", "本轮实际履约总费用"], ["refundLoss", "实际退款净支出"]] as const;
        return <fieldset key={country} className="trial-market"><legend>{name} · {entry.currency}</legend>
          <div className="trial-fields">{fields.map(([key, title]) => <label key={key}>{title}
            <input type="number" step={key === "orders" || key === "refunds" ? "1" : "0.01"} min="0" aria-label={name + " " + title}
              value={entry[key] ?? ""} placeholder={key === "refundLoss" || key === "fulfillmentTotal" ? "可选" : undefined}
              onChange={(e) => record(country, key, numberValue(e.target.value))} /></label>)}</div>
          <p className={"trial-state " + (state === "ready" ? "positive" : "")}>{label}</p>
          {net !== null && <p>有效订单 {net} 单{unitProfit !== null && " · 每个有效订单利润 " + amount(unitProfit, entry.currency)}</p>}
          {gap !== null && <p>{gap === 0 ? "每个有效订单刚好达到目标利润" : "每个有效订单比目标利润" + (gap < 0 ? "少 " : "多 ") + amount(Math.abs(gap), entry.currency)}</p>}
          </fieldset>;
      })}</div>
      <details className="decision-method"><summary>退款和利润怎么算</summary><p>有效订单为已发货订单减全额退款单。已发货订单均计入货品和平台费用。履约总费用留空时，按已发货单数乘以市场中填写的单件履约费；填入实际总额后以该金额核算。每个有效订单按该市场当前填写的目标利润衡量。</p>
        <p>实际退款净支出包括退回买家的金额与额外退件费用，扣除可回收款，避免重复计费。没有全额退款且仍在退货期可留空，按预计退货损失预留；已结清且没有损失可填 0。</p></details></>}
  </section>;
}
