"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { amount, externalUrl } from "@/lib/format";
import { quoteKey, reviewQuotes } from "@/lib/quote-review";
import type { Analysis, Evidence, EvidencePrice, QuoteCheck } from "@/lib/types";

export type ReviewUpdate = (item: Evidence, patch: Pick<EvidencePrice, "sellerExcluded" | "checked">) => Promise<boolean>;
type Row = ReturnType<typeof reviewQuotes>[number];
const caption = { conflict: "资料有分歧", supported: "独立原文支持", unresolved: "仍待核实" };

function Scenario({ label, value, currency }: { label: string; value: Row["included"]; currency: string }) {
  const price = value.low === null || value.high === null ? "暂无可比含运价" : value.low === value.high
    ? amount(value.low, currency) : amount(value.low, currency) + " – " + amount(value.high, currency);
  return <div className="decision-scenario"><span>{label}</span><strong>{value.first}</strong><small>{price} · {value.count} 款可比商品</small></div>;
}

function AuditDetail({ row, specs, demo, saving, update, openEvidence }: { row: Row; specs: string[]; demo: boolean; saving: boolean; update: ReviewUpdate; openEvidence: (id: string) => void }) {
  const { item, market, eligible, included, excluded, archive } = row;
  const price = item.price!;
  const omitted = price.sellerExcluded ?? price.reviewPending ?? false;
  const signature = JSON.stringify([quoteKey(item), specs]);
  const check = price.checked?.key === signature ? price.checked.result : archive;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const verify = async () => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/quote-check", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ title: item.title.slice(0, 300), product: item.product.slice(0, 300), url: item.url, quote: item.quote.slice(0, 900),
          country: item.country, language: market.candidate.language, specs }) });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.sources)) throw new Error(data.error || "独立来源核查暂时不可用。");
      if (!controller.signal.aborted) await update(item, { checked: { key: signature, result: data as QuoteCheck } });
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "核查失败，请重试。");
    } finally {
      if (!controller.signal.aborted) { pending.current = null; setBusy(false); }
    }
  };
  return <div className="decision-detail">
    {eligible ? <><p className="decision-lead">{row.changedFirst ? "这条报价会改变首选市场。" : row.changedVerdict
      ? "这条报价会改变该市场的试卖资格。" : "单独排除这条报价，首选市场相同。"} 以下价格带均为{market.candidate.name}。</p>
      <div className="decision-scenarios"><Scenario label="纳入时的首选" value={included} currency={market.costs.currency} />
        <Scenario label="排除时的首选" value={excluded} currency={market.costs.currency} /></div></>
      : <p className="decision-lead">{price.matchNote || "这条报价目前只供参考，请核对规格、币种与单件运费。"} 当前首选为{included.first}。</p>}
    {price.reviewPending && <p className="field-note">{omitted ? "此报价当前按待核资料处理。" : "此报价已由卖家核对并纳入。"} {price.matchNote}</p>}
    <div className="decision-actions"><button className="text-button" type="button" onClick={() => openEvidence(item.id)}>查看原始报价</button>
      {eligible && <button className="button button-secondary" type="button" disabled={saving || busy} onClick={() => void update(item, { sellerExcluded: !omitted })}>
        {omitted ? price.sellerExcluded ? "恢复这条报价" : "核对后纳入报价" : "排除这条报价"}</button>}
      {!demo && externalUrl(item.url) && <button type="button" className="button button-secondary" disabled={busy || saving} onClick={verify}>
        {busy ? "正在检索并核对原文…" : "用 AI 查独立来源"}</button>}</div>
    {demo && <p className="field-note">演示报价可直接试算。在线商品可检索独立来源。</p>}
    {check && <div className="decision-verification"><h4>{caption[check.status]}</h4><p>{check.reason}</p>
      {check.notice && <p className="field-note">{check.notice}</p>}
      <div className="source-pair">{!check.sources.some((s) => s.url === item.url) && <div><button type="button" className="text-button" onClick={() => openEvidence(item.id)}>原始报价 · {item.title}</button>
        <blockquote>{item.quote}</blockquote><small>{item.date}</small></div>}{check.sources.map((s, i) => <div key={s.url + i}>
        <a href={externalUrl(s.url)} target="_blank" rel="noreferrer">{s.title}</a><blockquote>{s.quote}</blockquote>
        <small>{s.origin === "archive" ? "公开原文存档" : s.origin === "page" ? "本次直查原网页" : s.origin === "lead" ? "检索线索 · 型号待核" : "本次核对摘录"} · {s.date}</small></div>)}</div>
    </div>}
    {error && <p className="notice notice-error" role="alert">{error}</p>}
  </div>;
}

export default function QuoteReview({ analysis, specs, update, saving, openEvidence }: { analysis: Analysis; specs: string[];
  update: ReviewUpdate; saving: boolean; openEvidence: (id: string) => void }) {
  const rows = useMemo(() => reviewQuotes(analysis), [analysis]);
  const [selection, setSelection] = useState("");
  const selected = rows.find(({ item }) => item.id === selection) ?? rows[0];
  return <section><h3>哪条报价最值得核实？</h3>
    {!selected ? <p>先在当地市场添加一条带币种和单件配送口径的报价，即可比较它对首选的影响。</p> : <>
      <label className="decision-select">优先核查的报价<select value={selected.item.id} onChange={(e) => setSelection(e.target.value)}>
        {rows.map(({ item, market, changedFirst }) => <option value={item.id} key={item.id}>{market.candidate.name} · {item.title}{changedFirst ? " · 影响首选" : ""}</option>)}</select></label>
      <AuditDetail key={JSON.stringify([quoteKey(selected.item), specs])} row={selected} specs={specs} demo={analysis.mode === "demo" || selected.item.mode === "demo"}
        saving={saving} update={update} openEvidence={openEvidence} /></>}
  </section>;
}
