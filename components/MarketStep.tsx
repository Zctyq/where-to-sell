"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { amount, externalUrl, isZhihuCommunity, modeLabel, numberValue, today } from "@/lib/format";
import { calculateAdAllowance, evidenceLandingPrice } from "@/lib/money";
import type { Analysis, Costs, Evidence, EvidencePrice, Finding, Market } from "@/lib/types";
import ZhihuSearch, { type ZhihuResult } from "./ZhihuSearch";
import "./zhihu-search.css";

const costsFields = [
  ["revenue", "每单实收"],
  ["product", "货品成本"],
  ["fulfillment", "履约费用（含运费）"],
  ["fees", "平台及支付费"],
  ["returns", "预计退货损失"],
  ["profit", "目标利润"],
] as const;

export const verdictLabel = { trial: "可小额试卖", adjust: "先调整条件", research: "补证据后再判断" };

function marketPrices(market: Market, evidence: Evidence[]) {
  const prices = evidence.filter((item) => item.country === market.candidate.country && item.kind === "price" && item.price && !isZhihuCommunity(item));
  const comparable = prices.flatMap((item) => {
    const value = evidenceLandingPrice(item.price, market.costs.currency);
    return value === null ? [] : [{ item, value }];
  });
  const sampleCount = new Set(comparable.map(({ item }) => item.product.normalize("NFKC").trim().toLowerCase())).size;
  return { prices, comparable, sampleCount };
}

function hasMarketDemand(market: Market, evidence: Evidence[]) {
  return evidence.some((item) => item.kind === "demand" && item.country === market.candidate.country &&
    market.demand.evidenceIds.includes(item.id) && !isZhihuCommunity(item));
}

export function evaluateMarket(market: Market, evidence: Evidence[]) {
  const allowance = calculateAdAllowance(market.costs);
  const { comparable } = marketPrices(market, evidence);
  const checkout = market.checkoutPrice;
  if (allowance !== null && allowance <= 0) return "adjust";
  if (allowance === null || !hasMarketDemand(market, evidence) || !comparable.length || checkout === null) return "research";
  if (checkout > Math.max(...comparable.map(({ value }) => value))) return "adjust";
  return "trial";
}

export function chooseMarket(analysis: Analysis) {
  const { markets, evidence } = analysis;
  const best = markets.filter((market) => evaluateMarket(market, evidence) === "trial").sort((a, b) => {
    const samples = (market: Market) => marketPrices(market, evidence).sampleCount;
    const gap = (market: Market) => {
      const high = Math.max(...marketPrices(market, evidence).comparable.map(({ value }) => value));
      return high > 0 ? 1 - (market.checkoutPrice ?? high) / high : 0;
    };
    return samples(b) - samples(a) || gap(b) - gap(a);
  });
  return best[0];
}

function EvidenceButton({ id, onSelect }: { id: string; onSelect: (id: string) => void }) {
  return <button type="button" className="evidence-link" aria-label={`查看证据 ${id}`} onClick={() => onSelect(id)}>{id}</button>;
}

function CurrencyField({ country, currency, onChange }: { country: string; currency: string; onChange: (currency: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label>核算币种<input aria-label={`${country} 核算币种`} value={draft ?? currency} maxLength={3} pattern="[A-Z]{3}" list="currency-codes"
    onChange={(event) => setDraft(event.target.value.toUpperCase())} onBlur={() => {
      if (draft && /^[A-Z]{3}$/.test(draft) && draft !== currency) onChange(draft);
      setDraft(null);
    }} /></label>;
}

function FindingLine({ label, finding, onEvidence, onFinding }: {
  label: string; finding: Finding;
  onEvidence: (id: string) => void;
  onFinding: (title: string, finding: Finding) => void;
}) {
  return <div className="market-field">
    <div className="market-field-head"><h4>{label}</h4>{finding.evidenceIds.length === 0 && <span className="badge hypothesis">待验证假设</span>}</div>
    <button className="finding-button" type="button" onClick={() => onFinding(label, finding)}>{finding.text}</button>
    {finding.evidenceIds.length > 0 && <div className="evidence-row">{finding.evidenceIds.map((id) => <EvidenceButton key={id} id={id} onSelect={onEvidence} />)}</div>}
  </div>;
}

function ManualEvidenceForm({ country, marketName, currency, imported, onAdd, onClose }: {
  country: string; marketName: string; currency: string; imported?: ZhihuResult; onAdd: (item: Evidence) => void; onClose: () => void;
}) {
  const [kind, setKind] = useState<Evidence["kind"]>("demand");
  const [shipping, setShipping] = useState<EvidencePrice["shipping"]>(imported ? "unknown" : "included");
  const [priceCurrency, setPriceCurrency] = useState(currency);
  const [error, setError] = useState("");
  const productField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (imported) productField.current?.focus();
  }, [imported]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "").trim();
    const url = externalUrl(read("url"));
    const quote = read("quote");
    if (!url || !read("product") || !read("title") || !quote) return setError("请填写品类、来源、原文摘录和有效的网页链接。");
    if (imported && !form.has("reviewedMarket")) return setError(`请确认来源适用于${marketName}。`);
    if (kind === "price" && numberValue(read("price")) === null) return setError("请填写商品价格。");
    const rate = numberValue(read("rate"));
    if (rate !== null && (!read("fxDate") || rate <= 0)) return setError("请补齐大于 0 的汇率和换算日期。");
    const shippingAmount = numberValue(read("shippingAmount"));
    const source = imported?.url === url && imported.content.includes(quote) ? imported.source : undefined;
    onAdd({
      id: `U-${crypto.randomUUID().slice(0, 7)}`, country, product: read("product"), title: read("title"),
      quote, url, date: read("date"), mode: "manual", kind,
      ...(source ? { source } : {}),
      price: kind === "price" ? {
        amount: Number(read("price")), currency: priceCurrency, shipping,
        ...(shippingAmount !== null ? { shippingAmount } : {}),
        ...(rate !== null ? { fx: { rate, toCurrency: currency, date: read("fxDate") } } : {}),
      } : undefined,
    });
    onClose();
  };
  return <form className="manual-form" onSubmit={submit}>
    <h4>添加市场证据</h4>
    {imported && <p className="field-note">请核对原网页和适用市场。保存后的证据标记为用户填报。</p>}
    <div className="field-line">
      <label>证据类别<select value={kind} onChange={(event) => setKind(event.target.value as Evidence["kind"])}><option value="demand">需求</option><option value="price">价格</option><option value="barrier">进入障碍</option></select></label>
      <label>可比商品或品类<input name="product" required maxLength={100} ref={productField} /></label>
    </div>
    <label>来源名称<input name="title" required maxLength={170} defaultValue={imported?.title.slice(0, 170)} /></label>
    <label>原文摘录<textarea name="quote" required maxLength={900} rows={3} defaultValue={imported?.content.slice(0, 900)} /></label>
    <label>来源 URL<input name="url" required type="url" maxLength={2000} placeholder="https://…" defaultValue={imported?.url} /></label>
    <label>采集日期<input name="date" required type="date" defaultValue={imported?.date ?? today()} /></label>
    {kind === "price" && <>
      <div className="field-line">
        <label>商品报价<input name="price" type="number" min="0" step="any" required /></label>
        <label>报价币种<input list="currency-codes" value={priceCurrency} pattern="[A-Z]{3}" maxLength={3} required onChange={(event) => setPriceCurrency(event.target.value.toUpperCase())} /></label>
      </div>
      <label>运费口径<select value={shipping} onChange={(event) => setShipping(event.target.value as EvidencePrice["shipping"])}><option value="included">已含运费</option><option value="excluded">未含运费</option><option value="unknown">运费未知</option></select></label>
      {shipping === "excluded" && <label>单件运费（已确认可填 0）<input name="shippingAmount" type="number" min="0" step="any" /></label>}
      {priceCurrency !== currency && <div className="field-line">
        <label>1 {priceCurrency} 兑换 {currency}<input name="rate" type="number" min="0" step="any" /></label>
        <label>换算日期<input name="fxDate" type="date" /></label>
      </div>}
    </>}
    {imported && <label className="zhihu-review"><input type="checkbox" name="reviewedMarket" required />我已核验此来源适用于{marketName}</label>}
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    <div className="form-actions"><button className="button button-primary">保存证据</button><button className="button button-secondary" type="button" onClick={onClose}>取消</button></div>
  </form>;
}

interface Props {
  analysis: Analysis;
  onCosts: (country: string, patch: Partial<Costs>, checkoutPrice?: number | null) => void;
  onAddEvidence: (evidence: Evidence) => void;
  onEvidence: (id: string) => void;
  onFinding: (title: string, finding: Finding) => void;
  onChoose: (country: string) => void;
  onBack: () => void;
}

export default function MarketStep({ analysis, onCosts, onAddEvidence, onEvidence, onFinding, onChoose, onBack }: Props) {
  const [evidenceForm, setEvidenceForm] = useState<{ country: string; imported?: ZhihuResult } | null>(null);
  const [searchCountry, setSearchCountry] = useState("");
  const [importNumber, setImportNumber] = useState(0);
  const { markets, evidence } = analysis;
  const preferred = chooseMarket(analysis);
  return <>
    <section className="work-panel">
      <div className="panel-heading"><div><h2>比较试卖市场</h2><p>本次范围 · {markets.map((market) => market.candidate.name).join("、")}</p></div>
        <span className={`badge mode-${analysis.mode}`}>{modeLabel[analysis.mode]}</span></div>
      <div className="recommendation">
        <div className="recommendation-icon" aria-hidden>✳</div>
        {preferred ? <div><small>首选试卖市场</small><h3>{preferred.candidate.name}</h3>
          <p>当地需求有来源，预计到手价在样本上限内，每单可承受获客成本为 {amount(calculateAdAllowance(preferred.costs) ?? 0, preferred.costs.currency)}。</p>
          <p><strong>可能推翻判断</strong> {preferred.reversal}</p></div>
          : <div><h3>暂缓确认首选市场</h3><p>下方列出了每个国家需要补齐的证据或待调整的成本。仍可选择一个市场制作素材。</p></div>}
      </div>
      <div className={`market-grid market-count-${markets.length}`}>
        {markets.map((market) => {
          const { candidate, costs } = market;
          const { prices, comparable, sampleCount } = marketPrices(market, evidence);
          const supplemental = evidence.filter((item) => item.country === candidate.country && (isZhihuCommunity(item) ||
            (item.mode === "manual" && item.kind !== "price" && !market.demand.evidenceIds.includes(item.id) && !market.obstacle.evidenceIds.includes(item.id))));
          const values = comparable.map(({ value }) => value);
          const min = Math.min(...values);
          const max = Math.max(...values);
          const summary = comparable.length ? (min === max ? amount(min, costs.currency) : `${amount(min, costs.currency)}–${amount(max, costs.currency)}`) : "暂无可比含运价";
          const allowance = calculateAdAllowance(costs);
          const verdict = evaluateMarket(market, evidence);
          const missing = new Set(market.missing.filter((item) => {
            if (comparable.length && item.includes("含运")) return false;
            if (hasMarketDemand(market, evidence) && (item.includes("需求证据") || item.includes("需求来源"))) return false;
            if (market.obstacle.evidenceIds.length && item.includes("障碍依据")) return false;
            return true;
          }));
          if (sampleCount < 3) missing.add(`同口径可比商品 ${sampleCount}/3，继续补样本`);
          if (supplemental.some((item) => item.kind === "demand" && isZhihuCommunity(item)) && !hasMarketDemand(market, evidence)) {
            missing.add("补当地零售商、统计或用户评价等需求依据");
          }
          if (costs.currency.length !== 3) missing.add("补齐核算币种");
          if (market.checkoutPrice === null) missing.add("填写预计买家含运到手价");
          if (allowance === null) missing.add("补齐每单成本项目");
          return <article className="market-card" key={candidate.country}>
            <header className="market-card-header"><div><h3>{candidate.name}</h3><small>{candidate.country} · {candidate.languageName} · {candidate.currency}</small></div><span className={`badge verdict-${verdict}`}>{verdictLabel[verdict]}</span></header>
            <div className="market-field"><h4>目标人群</h4><p>{market.audience}</p></div>
            <FindingLine label="需求依据" finding={market.demand} onEvidence={onEvidence} onFinding={onFinding} />
            <FindingLine label="主要障碍" finding={market.obstacle} onEvidence={onEvidence} onFinding={onFinding} />
            {supplemental.length > 0 && <div className="market-field"><h4>补充证据</h4>
              {supplemental.some(isZhihuCommunity) && <p className="field-note">知乎社区提供经验线索。评估价格和需求时，继续核对当地来源。</p>}
              <div className="evidence-row">{supplemental.map((item) => <EvidenceButton key={item.id} id={item.id} onSelect={onEvidence} />)}</div>
            </div>}
            <div className="market-field">
              <h4>当地同类商品含运价</h4><strong className="price-value">{summary}</strong>
              <p className="field-note">可比样本 {sampleCount} 种 · 采集报价 {prices.length} 条</p>
              {market.checkoutPrice !== null && comparable.length > 0 && <p>预计到手价{market.checkoutPrice > max ? `高于样本上限 ${amount(market.checkoutPrice - max, costs.currency)}` : market.checkoutPrice < min ? "低于样本下限" : "落在可比价格带内"}。</p>}
              {prices.length > 0 && <div className="evidence-row">{prices.map((item) => <EvidenceButton key={item.id} id={item.id} onSelect={onEvidence} />)}</div>}
            </div>
            <div className={`allowance-box ${allowance !== null && allowance < 0 ? "allowance-negative" : ""}`}>
              <span>每单可承受获客成本</span><output data-testid={`allowance-${candidate.country}`}>{allowance === null ? "待补成本" : amount(allowance, costs.currency)}</output>
              {allowance !== null && allowance < 0 && <small>距目标利润还差 {amount(-allowance, costs.currency)}。先降低履约费或调整售价。</small>}
              {allowance === 0 && <small>当前没有获客预算余量。</small>}
            </div>
            <details className="costs-detail">
              <summary>售价、运费与成本</summary>
              <p className="field-note">实收初始采用预计售价，请按扣税后金额修正。其余费用采用同一税费口径，确认为 0 可直接填 0。切换币种后请按新币种重填金额。</p>
              <div className="field-line">
                <CurrencyField country={candidate.name} currency={costs.currency} onChange={(currency) => onCosts(candidate.country, { currency })} />
                <label>预计含运到手价<input aria-label={`${candidate.name} 预计含运到手价`} min="0" step="any" type="number" value={market.checkoutPrice ?? ""} onChange={(event) => onCosts(candidate.country, {}, numberValue(event.target.value))} /></label>
                {costsFields.map(([key, label]) => <label key={key}>{label}<input aria-label={`${candidate.name} ${label}`} type="number" min="0" step="any" value={costs[key] ?? ""}
                  onChange={(event) => onCosts(candidate.country, { [key]: numberValue(event.target.value) })} /></label>)}
              </div>
            </details>
            <FindingLine label="行动建议依据" finding={market.rationale} onEvidence={onEvidence} onFinding={onFinding} />
            {missing.size > 0 && <div className="market-field market-missing"><h4>待补数据</h4><ul>{[...missing].map((item) => <li key={item}>{item}</li>)}</ul></div>}
            <div className="market-actions">
              <button className="button button-primary" type="button" onClick={() => onChoose(candidate.country)}>选择{candidate.name}做广告</button>
              <button className="text-button" type="button" aria-expanded={searchCountry === candidate.country} aria-controls={`zhihu-search-${candidate.country}`} onClick={() => setSearchCountry(searchCountry === candidate.country ? "" : candidate.country)}>知乎检索</button>
              <button className="text-button" type="button" onClick={() => setEvidenceForm(evidenceForm?.country === candidate.country ? null : { country: candidate.country })}>添加手填证据</button>
            </div>
            {searchCountry === candidate.country && <ZhihuSearch candidate={candidate} onSelect={(imported) => {
              setEvidenceForm({ country: candidate.country, imported });
              setImportNumber((number) => number + 1);
            }} />}
            {evidenceForm?.country === candidate.country && <ManualEvidenceForm key={importNumber} country={candidate.country} marketName={candidate.name}
              imported={evidenceForm.imported} currency={costs.currency} onAdd={onAddEvidence} onClose={() => setEvidenceForm(null)} />}
          </article>;
        })}
      </div>
    </section>
    <button className="button button-secondary" type="button" onClick={onBack}>返回商品</button>
  </>;
}
