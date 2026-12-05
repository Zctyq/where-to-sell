"use client";

import { useState } from "react";
import { amount, numberValue } from "@/lib/format";
import { allowanceAfterSpare, compareSpare, type SparePlan } from "@/lib/trial-review";
import type { Market } from "@/lib/types";
import ZhihuSearch from "./ZhihuSearch";

export default function SpareReview({ market, productName, petFountain, demo, value, onChange, onEvidence }: {
  market: Market; productName: string; petFountain: boolean; demo: boolean; value?: SparePlan;
  onChange: (patch: Partial<SparePlan>) => void; onEvidence: (id: string) => void;
}) {
  const [search, setSearch] = useState(false);
  const currency = market.costs.currency;
  const plan = value?.currency === currency ? value : { currency };
  const result = compareSpare(plan);
  const threshold = result?.threshold;
  const country = market.candidate.name;
  const part = plan.part || (petFountain ? "替换泵" : "替换配件");
  const fields = [["unit", "每件备件采购价"], ["packedShipping", "每箱增加的履约费"], ["serviceShipping", "每次单寄的运费与处理费"], ["incidence", "预计需要补寄的订单比例（%）"]] as const;
  const packedAllowance = result ? allowanceAfterSpare(market, result.packed) : null;
  const claimAllowance = result?.expected != null ? allowanceAfterSpare(market, result.expected) : null;
  return <section><h3>随箱附备件，还是售后单寄？</h3><p className="field-note">{country} · 统一以 {currency} 核算。假设一次补寄能解决一单售后。</p>
    <div className="decision-fields"><label>备件名称或型号<input value={plan.part ?? ""} placeholder={part} maxLength={100} onChange={(e) => onChange({ part: e.target.value })} /></label>
      <label>供应商报价或核对记录<input value={plan.supplierNote ?? ""} placeholder="例如型号、报价日期" maxLength={200} onChange={(e) => onChange({ supplierNote: e.target.value })} /></label></div>
    <label className="decision-check"><input type="checkbox" checked={Boolean(plan.compatible)} onChange={(e) => onChange({ compatible: e.target.checked })} />供应商已确认该备件适配本批商品</label>
    <div className="decision-fields">{fields.map(([key, label]) => <label key={key}>{label}<input aria-label={country + " " + label} type="number"
      min="0" max={key === "incidence" ? 100 : undefined} step="any" value={plan[key] ?? ""} onChange={(e) => onChange({ [key]: numberValue(e.target.value) })} /></label>)}</div>
    {plan.incidence != null && plan.incidence > 100 && <p role="alert">补寄比例应在 0% 到 100% 之间。</p>}
    {result ? <div aria-live="polite"><div className="decision-scenarios"><div className="decision-scenario"><span>每单随箱附一件</span><strong>{amount(result.packed, currency)}</strong>
      <small>{packedAllowance === null ? "增加的每单成本" : "扣除后每单获客余量 " + amount(packedAllowance, currency)}</small></div>
      <div className="decision-scenario"><span>售后单寄 · 每单平均</span><strong>{result.expected === null ? "待填补寄比例" : amount(result.expected, currency)}</strong>
      <small>发生一次补寄花 {amount(result.onClaim, currency)}{claimAllowance !== null && " · 每单获客余量 " + amount(claimAllowance, currency)}</small></div></div>
      <p className="decision-lead">{threshold == null ? (result.packed === 0 ? "两种方式的额外成本均为零。" : "单寄的额外成本为零，随箱附更贵。")
        : threshold > 100 ? "即使每单都补寄，单寄的成本也更低。" : "补寄比例达到 " + new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(threshold) + "% 时两种方式成本相同。"}
        {result.difference !== null && (result.difference === 0 ? " 按填入比例，两种方式的每单成本相同。" : " 按填入比例，" + (result.difference > 0 ? "售后单寄" : "随箱附备件") + "每单节省 " + amount(Math.abs(result.difference), currency) + "。")}</p>
      {!plan.compatible && <p className="field-note">以上为成本试算，采购前还需确认备件兼容性。</p>}</div> : <p className="field-note">填好采购价和两种配送费用，就能算出两种方案成本相同的补寄比例。没有额外费用可填 0。</p>}
    <details className="decision-method"><summary>核对备件与售后依据</summary>
      {petFountain && market.candidate.country === "DE" && <p>2026-12-05 留档中，德国站的 Catit 原装备泵零售价为 13.69 欧元，单寄运费另算。它可用于比较竞品售后条件。<a target="_blank" rel="noreferrer" href="https://www.zooplus.de/shop/katzen/fressnapf/katzentraenke/brunnen/1403968">零售原文</a> · <a target="_blank" rel="noreferrer" href="https://catit.co.uk/products/catit-pixi-fountain-replacement-pump">厂商兼容型号</a></p>}
      {market.obstacle.evidenceIds.map((id) => <button className="text-button" key={id} type="button" onClick={() => onEvidence(id)}>查看当地障碍原文 {id}</button>)}
      <p>每单获客余量按新增费用试算。若成本表已计入备件或补寄费用，请先核对重复项。请供应商确认兼容型号、单件报价和加装后的包裹重量，再向物流商核对运费。补寄比例可用自己的售后记录估算。</p>
      {!demo && <button type="button" className="text-button" onClick={() => setSearch(!search)}>{search ? "收起知乎检索" : "查知乎卖家的补寄经验"}</button>}
      {search && <ZhihuSearch candidate={market.candidate} initialQuery={productName + " " + country + " " + part + " 售后补寄 运费"} initialScope="community" regionId={"spare-search-" + market.candidate.country} />}
    </details>
  </section>;
}
