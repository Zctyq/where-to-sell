"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { amount, externalUrl, isZhihuCommunity, modeLabel, numberValue, searchSourceLabel, today } from "@/lib/format";
import { compareMarkets, decisionContext } from "@/lib/market";
import { assessEvidenceLandingPrice, calculateProfitGap } from "@/lib/money";
import type { Analysis, Costs, Evidence, EvidencePrice, Finding, Market } from "@/lib/types";
import DecisionTools, { type DecisionProps } from "./DecisionTools";
import ZhihuSearch, { type ZhihuResult } from "./ZhihuSearch";
import { QuoteExchangeEntry, QuoteExchangeFields, readQuoteExchange } from "./QuoteExchange";
import "./zhihu-search.css";
import "./market-interaction.css";

const costsFields = [
  ["revenue", "每单实收"],
  ["product", "货品成本"],
  ["fulfillment", "履约费用（含运费）"],
  ["fees", "平台及支付费"],
  ["returns", "预计退货损失"],
  ["profit", "目标利润"],
] as const;

const verdictLabel = { trial: "可小额试卖", adjust: "先调整条件", research: "补证据后再判断" };
const nextActionByIssue = {
  "nonpositive-allowance": "检查每单实收和履约成本，调整后重新核对是否还有获客预算。",
  "missing-costs": "在「调整售价、运费与成本」中补齐每单费用和目标利润，再核算可承受的获客成本。",
  "missing-demand": "找一条当地买家描述使用场景的原文，核对是否适用于这件商品，并把链接保存到需求证据。",
  "missing-checkout": "填写买家的预计含运到手价，与本地同类商品比较。",
  "missing-comparable": "补齐同规格商品的价格、运费和必要的带日期汇率，让报价参与比较。",
  "above-comparable-range": "预计到手价已高于当地可比报价。先核对规格和配送口径，再评估售价或履约方式。",
};
const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });

function DecisionExplanation({ context, onEvidence }: { context: ReturnType<typeof decisionContext>; onEvidence: (id: string) => void }) {
  const [result, setResult] = useState<{ reason: string; check: string; citedIds: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const explain = async () => {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/market-decision", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(context), signal: request.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "当前解读暂不可用，请重试。");
      if (!request.signal.aborted) setResult(data);
    } catch (error) {
      if (!request.signal.aborted) setMessage(error instanceof Error ? error.message : "当前解读暂不可用，请重试。");
    } finally {
      if (!request.signal.aborted) { pending.current = null; setBusy(false); }
    }
  };
  return <section className="ai-decision" aria-label="AI 试卖决策解读">
    {result ? <div className="ai-market-review"><h3>AI 解读当前比较</h3><p>{result.reason}</p>
      <p><strong>下次决策前核查</strong> {result.check}</p>
      <div className="evidence-row">{result.citedIds.map((id) => <EvidenceButton key={id} id={id} onSelect={onEvidence} />)}</div></div>
      : <button type="button" className="button button-secondary" onClick={explain} disabled={busy}>
        {busy ? "正在核对原文与当前核算…" : "用 AI 解读当前比较"}</button>}
    {message && <p className="notice notice-error" role="alert">{message}</p>}
  </section>;
}

function Recommendation({ comparison, quoteUpdate }: { comparison: ReturnType<typeof compareMarkets>; quoteUpdate: string }) {
  const { preferred, alternative, basis, costChange, evidenceReplacement } = comparison;
  const name = preferred?.market.candidate.name;
  let reason = "";
  if (preferred) {
    const limit = amount(preferred.allowance, preferred.market.costs.currency);
    if (!alternative) {
      reason = `本次只有${name}符合小额试投条件，每单可留 ${limit} 做广告。`;
    } else {
      const alternativeName = alternative.market.candidate.name;
      const tiedBudget = comparison.useShare ? "可用于广告的实收占比相同" : "每单广告费上限相同";
      if (basis === "ad-allowance") {
        reason = `${name}每单可留 ${limit} 做广告，高于${alternativeName}的 ${amount(alternative.allowance, alternative.market.costs.currency)}。`;
      } else if (basis === "allowance-share") {
        reason = `候选市场的核算币种有差异，按可用于广告的实收占比比较。${name}为 ${percent.format(preferred.allowanceShare)}，${alternativeName}为 ${percent.format(alternative.allowanceShare)}。`;
      } else if (basis === "price-headroom") {
        reason = `与${alternativeName}的${tiedBudget}。${name}的到手价比当地样本上限低 ${percent.format(preferred.priceHeadroom)}，${alternativeName}低 ${percent.format(alternative.priceHeadroom)}。`;
      } else {
        reason = `与${alternativeName}的${tiedBudget}，价格余量也相同，按候选顺序先试${name}。`;
      }
    }
  }

  return <section className="recommendation" aria-label="市场推荐">
    <div className="recommendation-icon" aria-hidden>✳</div>
    <div className="recommendation-content">
      {preferred ? <>
        <small>试卖前首选市场</small><h3>{name}</h3>
        <p>{reason} 报价数量用于判断证据覆盖。</p>
        <details className="recommendation-changes">
          <summary>什么情况会改选</summary>
          <div>
            {costChange && <p>其他条件相同时，{name}每单履约费用再增加 {amount(costChange.additionalFulfillment, preferred.market.costs.currency)}，{costChange.replacement ? `首选改为${costChange.replacement.market.candidate.name}` : "暂缓推荐试卖"}。</p>}
            {preferred.checkout !== null && <p>如果可比报价的最高含运价降到 {amount(preferred.checkout, preferred.market.costs.currency)} 以下，或当地需求依据失效，{evidenceReplacement ? `首选改为${evidenceReplacement.market.candidate.name}` : "暂缓推荐试卖"}。</p>}
            <p>{preferred.market.reversal}</p>
          </div>
        </details>
      </> : <><h3>暂缓确认首选市场</h3><p>补齐当地证据或更新成本及售价后，页面会重新比较候选市场。</p></>}
      <div aria-live="polite" aria-atomic="true">{quoteUpdate && <p className="quote-update">{quoteUpdate}</p>}</div>
    </div>
  </section>;
}

const displayNumber = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });

function AdBudget({ market, allowance, actual, onActual }: {
  market: Market; allowance: number | null; actual: number | null; onActual: (actual: number | null) => void;
}) {
  const { candidate, costs: { currency } } = market;
  const gap = calculateProfitGap(allowance, actual);
  return <section className="market-economics" aria-label={`${candidate.name}试投经济性`}>
    <h4>试投经济性</h4>
    <p className="field-note">核算币种 {currency}，用于核算每单成本、目标利润和广告费。</p>
    <div className={`allowance-box ${allowance !== null && allowance <= 0 ? "allowance-negative" : ""}`}>
      <span>每单广告费上限</span>
      <output data-testid={`allowance-${candidate.country}`}>{allowance === null ? "待补成本" : amount(Math.max(0, allowance), currency)}</output>
      {allowance !== null && allowance < 0 && <small>广告费为 0 时，每单离目标利润还差 {amount(-allowance, currency)}。</small>}
      {allowance === 0 && <small>广告费为 0 时，每单刚好达到目标利润。</small>}
    </div>
    <label className="actual-ad-cost">实际每单广告费 <span>({currency})</span>
      <input aria-label={`${candidate.name} 实际每单广告费`} type="number" min="0" step="any" placeholder="可选填" value={actual ?? ""}
        onChange={(event) => onActual(numberValue(event.target.value))} />
    </label>
    <div className="profit-gap" aria-live="polite" aria-atomic="true">
      {gap !== null && <p className={gap < 0 ? "profit-shortfall" : undefined}>
        {gap === 0 ? "每单刚好达到目标利润" : `每单比目标利润${gap < 0 ? "少" : "多"} ${displayNumber.format(Math.abs(gap))} ${currency}`}
      </p>}
      {actual !== null && gap === null && <p className="field-note">补齐成本后可查看与目标利润的差额。</p>}
    </div>
  </section>;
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

export function shippingSummary(price: EvidencePrice) {
  if (price.shipping === "included") return "已含运费";
  if (price.shipping === "unknown") return "运费口径未知";
  return price.shippingAmount === undefined
    ? "未含运费，金额待核对" : `未含运费，单列 ${amount(price.shippingAmount, price.currency)}`;
}

export function evidenceModeLabel(item: Evidence) {
  return item.source === "public-snapshot" ? searchSourceLabel[item.source] : modeLabel[item.mode];
}

function EvidenceList({ items, marketName, onEvidence, renderQuote }: {
  items: Evidence[]; marketName: string; onEvidence: (id: string) => void;
  renderQuote?: (item: Evidence & { price: EvidencePrice }) => ReactNode;
}) {
  if (items.length === 0) return null;
  return <ul className="market-sources">{items.map((item) => {
    const url = externalUrl(item.url);
    const shippingUrl = externalUrl(item.price?.shippingUrl ?? "");
    return <li key={item.id}>
      <div className="market-source-head">
        {url ? <a href={url} target="_blank" rel="noreferrer">{item.title}</a> : <strong>{item.title}</strong>}
        <span className={`badge mode-${item.mode}`}>{evidenceModeLabel(item)}</span>
      </div>
      {item.price && <p><strong>{amount(item.price.amount, item.price.currency)}</strong> · {shippingSummary(item.price)}</p>}
      {(item.price?.shippingNote || shippingUrl) && <p className="field-note">{item.price?.shippingNote}{shippingUrl && <> <a href={shippingUrl} target="_blank" rel="noreferrer">配送规则</a></>}</p>}
      {item.sourceNote && <p className="field-note">{item.sourceNote}</p>}
      <div className="market-source-meta">
        <span>{marketName} · <time dateTime={item.date}>{item.date}</time></span>
        <button className="text-button" type="button" aria-label={`查看摘录 ${item.title}`} onClick={() => onEvidence(item.id)}>查看摘录</button>
      </div>
      {item.price && renderQuote?.({ ...item, price: item.price })}
    </li>;
  })}</ul>;
}

function ManualEvidenceForm({ country, marketName, currency, imported, existing, saving, onSave, onClose }: {
  country: string; marketName: string; currency: string; imported?: ZhihuResult; existing?: Evidence & { price: EvidencePrice };
  saving: boolean; onSave: (item: Evidence) => Promise<boolean>; onClose: () => void;
}) {
  const previousPrice = existing?.price;
  const [kind, setKind] = useState<Evidence["kind"]>(existing ? "price" : "demand");
  const [shipping, setShipping] = useState<EvidencePrice["shipping"]>(previousPrice?.shipping ?? "unknown");
  const [priceCurrency, setPriceCurrency] = useState(previousPrice?.currency ?? currency);
  const [error, setError] = useState("");
  const productField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (imported) productField.current?.focus();
  }, [imported]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "").trim();
    const url = existing?.url ?? externalUrl(read("url"));
    const quote = existing?.quote ?? read("quote");
    if (!existing && (!url || !read("product") || !read("title") || !quote)) return setError("请填写品类、来源、原文摘录和有效的网页链接。");
    if (imported && !form.has("reviewedMarket")) return setError(`请确认来源适用于${marketName}。`);
    const quotedAmount = numberValue(read("price"));
    if (kind === "price" && quotedAmount === null) return setError("请填写商品价格。");
    const fx = kind === "price" && priceCurrency !== currency ? readQuoteExchange(form, currency) : undefined;
    if (fx === "invalid") return setError("请填写大于 0 的汇率和汇率日期，或把两项留空。");
    const shippingAmount = numberValue(read("shippingAmount"));
    const shippingNote = read("shippingNote");
    const source = imported?.url === url && imported.content.includes(quote) ? imported.source : undefined;
    if (kind === "price" && isZhihuCommunity({ url, source })) return setError("请从当地零售商或品牌的原网页录入报价。");
    const previousFx = previousPrice?.currency === priceCurrency ? previousPrice.fx : undefined;
    let savedFx = fx;
    if (previousFx && (fx
      ? previousFx.toCurrency === fx.toCurrency && previousFx.rate === fx.rate && previousFx.date === fx.date
      : previousFx.toCurrency !== currency)) {
      savedFx = previousFx;
    }
    const price: EvidencePrice | undefined = kind === "price" && quotedAmount !== null ? {
      ...(previousPrice?.sellerExcluded !== undefined ? { sellerExcluded: previousPrice.sellerExcluded } : {}),
      ...(previousPrice?.reviewPending ? { reviewPending: true } : {}),
      ...(previousPrice?.referenceOnly ? { referenceOnly: true } : {}),
      ...(previousPrice?.matchNote ? { matchNote: previousPrice.matchNote } : {}),
      ...(previousPrice?.checked ? { checked: previousPrice.checked } : {}),
      amount: quotedAmount, currency: priceCurrency, shipping,
      ...(shipping === "excluded" && shippingAmount !== null ? { shippingAmount } : {}),
      ...(shippingNote ? { shippingNote } : {}),
      ...(previousPrice?.shippingUrl ? { shippingUrl: previousPrice.shippingUrl } : {}),
      ...(savedFx ? { fx: savedFx } : {}),
    } : undefined;
    setError("");
    const applied = await onSave(existing ? { ...existing, price } : {
      id: `U-${crypto.randomUUID().slice(0, 7)}`, country, product: read("product"), title: read("title"),
      quote, url, date: read("date"), mode: "manual", kind,
      ...(source ? { source } : {}), price,
    });
    if (applied) onClose();
  };
  return <form onSubmit={submit} aria-busy={saving}><fieldset className="manual-form evidence-form-fields" disabled={saving}>
    <h4>{existing ? "修改已保存的报价" : "添加市场证据"}</h4>
    {imported && <p className="field-note">请核对原网页和适用市场。保存后的证据标记为用户填报。</p>}
    {!existing && <>
      <div className="field-line">
        <label>证据类别<select value={kind} onChange={(event) => setKind(event.target.value as Evidence["kind"])}><option value="demand">需求</option><option value="price">价格</option><option value="barrier">进入障碍</option></select></label>
        <label>可比商品或品类<input name="product" required maxLength={100} ref={productField} /></label>
      </div>
      <label>来源名称<input name="title" required maxLength={170} defaultValue={imported?.title.slice(0, 170)} /></label>
      <label>原文摘录<textarea name="quote" required maxLength={900} rows={3} defaultValue={imported?.content.slice(0, 900)} /></label>
      <label>来源 URL<input name="url" required type="url" maxLength={2000} placeholder="https://…" defaultValue={imported?.url} /></label>
      <label>采集日期<input name="date" required type="date" defaultValue={imported?.date ?? today()} /></label>
    </>}
    {kind === "price" && <>
      <div className="field-line">
        <label>商品报价<input name="price" type="number" inputMode="decimal" min="0" step="any" required defaultValue={previousPrice?.amount} /></label>
        <label>报价币种<input list="currency-codes" value={priceCurrency} pattern="[A-Z]{3}" maxLength={3} required onChange={(event) => setPriceCurrency(event.target.value.toUpperCase())} /></label>
      </div>
      <label>运费口径<select value={shipping} onChange={(event) => setShipping(event.target.value as EvidencePrice["shipping"])}><option value="included">已含运费</option><option value="excluded">未含运费</option><option value="unknown">运费未知</option></select></label>
      <label>配送范围或包邮门槛<input name="shippingNote" maxLength={300} placeholder="可填写原页面上的配送条件" defaultValue={previousPrice?.shippingNote} /></label>
      {shipping === "excluded" && <label>单件运费（已确认可填 0）<input name="shippingAmount" type="number" inputMode="decimal" min="0" step="any" defaultValue={previousPrice?.shippingAmount} /></label>}
      {priceCurrency !== currency && <QuoteExchangeFields key={priceCurrency} fromCurrency={priceCurrency} toCurrency={currency}
        existing={previousPrice?.currency === priceCurrency && previousPrice.fx?.toCurrency === currency ? previousPrice.fx : undefined} />}
    </>}
    {imported && <label className="zhihu-review"><input type="checkbox" name="reviewedMarket" required />我已核验此来源适用于{marketName}</label>}
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    <div className="form-actions"><button className="button button-primary">{saving ? "正在保存…" : existing ? "保存报价并重算" : "保存证据"}</button><button className="button button-secondary" type="button" onClick={onClose}>取消</button></div>
  </fieldset></form>;
}

export interface EvidenceSaveStatus {
  country: string;
  state: "saving" | "saved" | "session";
}

const evidenceSaveMessage = {
  saving: "正在保存到此浏览器…",
  saved: "已保存到此浏览器，市场比较已更新。",
  session: "已更新本次比较。浏览器保存失败，刷新后可能丢失。",
};

interface Props extends DecisionProps {
  analysis: Analysis;
  comparisonCountry?: string;
  productName: string;
  onNewProduct: () => void;
  onInspect: (country: string) => void;
  actualAdCosts: Record<string, number | null>;
  onActualAdCost: (country: string, actual: number | null) => void;
  onCosts: (country: string, patch: Partial<Costs>, checkoutPrice?: number | null) => void;
  onAddEvidence: (evidence: Evidence) => Promise<boolean>;
  onUpdateQuotes: (country: string, quotes: Evidence[]) => Promise<boolean>;
  evidenceSave: EvidenceSaveStatus | null;
  onEvidence: (id: string) => void;
  onFinding: (title: string, finding: Finding) => void;
  onBack: () => void;
}

type MarketResultProps = Pick<Props, "onCosts" | "onAddEvidence" | "onUpdateQuotes" | "evidenceSave" | "onEvidence" | "onFinding"> & {
  assessment: ReturnType<typeof compareMarkets>["assessments"][number];
  evidence: Evidence[];
  selected: boolean;
  actual: number | null;
  onActual: (actual: number | null) => void;
};

function MarketResult({ assessment, evidence, selected, actual, onActual, onCosts, onAddEvidence, onUpdateQuotes, evidenceSave, onEvidence, onFinding }: MarketResultProps) {
  const [evidenceForm, setEvidenceForm] = useState<{ imported?: ZhihuResult } | null>(null);
  const [editingQuote, setEditingQuote] = useState<string | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [importNumber, setImportNumber] = useState(0);
  const priceHeading = useRef<HTMLHeadingElement>(null);
  const { market, prices, sampleCount, hasDemand, priceLow, priceHigh, allowance, verdict } = assessment;
  const { candidate, costs } = market;
  const saving = evidenceSave?.state === "saving";
  const saveState = evidenceSave?.country === candidate.country ? evidenceSave.state : null;
  const localEvidence = evidence.filter((item) => item.country === candidate.country);
  const demandSources = localEvidence.filter((item) => item.kind === "demand" && !isZhihuCommunity(item));
  const communitySources = localEvidence.filter(isZhihuCommunity);
  const localBarrierSources = localEvidence.filter((item) => item.kind === "barrier" && !isZhihuCommunity(item));
  const summary = priceLow === null || priceHigh === null ? "暂无可比含运价"
    : priceLow === priceHigh ? amount(priceLow, costs.currency) : `${amount(priceLow, costs.currency)}–${amount(priceHigh, costs.currency)}`;
  const missing = new Set(market.missing.filter((item) => {
    if (hasDemand && /^(缺当地需求原文|缺当地需求证据|待补当地需求和买家反馈依据)$/.test(item)) return false;
    if (prices.length && /^(缺当地在售商品的原始报价|缺当地零售报价及单件运费口径（同规格到手价建议至少 3 条）)$/.test(item)) return false;
    if (market.obstacle.evidenceIds.length && /^(缺购买、履约或使用障碍原文|待补购买、履约或当地使用障碍的来源)$/.test(item)) return false;
    return !/^(同口径含运价仅 \d+ 个商品，待补至至少 3 个|缺同规格含运价样本（建议至少 3 条）|部分报价缺可核对的 [A-Z]{3} 汇率|缺用于比较的汇率及日期)$/.test(item);
  }));
  if (!hasDemand && ![...missing].some((item) => /需求|买家反馈/.test(item))) missing.add("当地买家反馈或品类需求来源");
  if (!prices.length && ![...missing].some((item) => /报价/.test(item))) missing.add("当地零售商或品牌明示币种的商品报价");
  if (sampleCount < 3) missing.add(`同口径含运价有 ${sampleCount} 个可比商品，建议补至 3 个`);
  const missingRates = new Map<string, Array<Evidence & { price: EvidencePrice }>>();
  let missingShipping = 0;
  let invalidPrice = 0;
  for (const item of prices) {
    if (!item.price) continue;
    const { issue } = assessEvidenceLandingPrice(item.price, costs.currency);
    if (issue === "shipping") missingShipping++;
    if (issue === "price") invalidPrice++;
    if (issue === "rate") {
      const from = item.price.currency.toUpperCase();
      const quotes = missingRates.get(from) ?? [];
      quotes.push({ ...item, price: item.price });
      missingRates.set(from, quotes);
    }
  }
  if (missingShipping && ![...missing].some((item) => item.startsWith("部分原始报价缺单件标准配送费"))) missing.add("按当地邮编核对配送费用或包邮门槛");
  if (costs.currency.length !== 3) missing.add("补齐核算币种");
  if (market.checkoutPrice === null) missing.add("填写预计买家含运到手价");
  const incompleteCosts = costsFields.filter(([field]) => costs[field] === null).map(([, label]) => label);
  if (incompleteCosts.length) missing.add(`待填写${incompleteCosts.join("、")}`);
  const saveQuotes = async (quotes: Evidence[]) => {
    const applied = await onUpdateQuotes(candidate.country, quotes);
    if (applied) {
      setEditingQuote(null);
      priceHeading.current?.focus();
    }
    return applied;
  };

  return <article className="market-result-panel" hidden={!selected} aria-label={candidate.name}>
    <header className="market-card-header">
      <div>
        <h3 id={`market-heading-${candidate.country}`}>{candidate.name}</h3>
        <small>{candidate.languageName} · {candidate.currency}</small>
      </div>
      <span className={`badge verdict-${verdict}`}>{verdictLabel[verdict]}</span>
    </header>
    <div className="market-insights">
      <section className="market-insight" aria-labelledby={`market-prices-${candidate.country}`}>
        <div className="market-field-head"><h4 id={`market-prices-${candidate.country}`} ref={priceHeading} tabIndex={-1}>{candidate.name}同类含运报价</h4>
          {sampleCount > 0 && sampleCount < 3 && <span className="badge hypothesis">价格样本较少</span>}</div>
        <div className="market-quote-overview" role="status" aria-atomic="true">
          <strong className="market-insight-price" data-empty={!sampleCount || undefined}>{summary}</strong>
          <p className="field-note">可比商品 {sampleCount} 种 · 采集报价 {prices.length} 条</p>
          {saveState && <p className="evidence-save-status" data-testid="evidence-save-status"
            data-state={saveState}>{evidenceSaveMessage[saveState]}</p>}
        </div>
        {[...missingRates].map(([currency, quotes]) => <QuoteExchangeEntry key={`${currency}-${costs.currency}`}
          fromCurrency={currency} toCurrency={costs.currency} quotes={quotes} saving={saving} onSave={saveQuotes} />)}
        {missingShipping > 0 && <p className="quote-exclusion">{missingShipping} 条报价的运费待核对，暂未计入比较。</p>}
        {invalidPrice > 0 && <p className="quote-exclusion">{invalidPrice} 条报价金额待核对，暂未计入比较。</p>}
        {prices.length === 0 && <p className="field-note">补充一条当地商品的含运报价后可比较。</p>}
        {market.checkoutPrice !== null && priceLow !== null && priceHigh !== null && <p>预计到手价{market.checkoutPrice > priceHigh ? `高于样本上限 ${amount(market.checkoutPrice - priceHigh, costs.currency)}` : market.checkoutPrice < priceLow ? "低于样本下限" : "落在可比价格带内"}。</p>}
        {prices.length > 0 && <details className="market-insight-sources">
          <summary>查看 {prices.length} 条报价来源</summary>
          <EvidenceList items={prices} marketName={candidate.name} onEvidence={onEvidence} renderQuote={(item) => {
            const { price } = item;
            const priced = assessEvidenceLandingPrice(price, costs.currency);
            const editing = editingQuote === item.id;
            const editable = item.mode === "manual" && item.source !== "public-snapshot";
            return <>
              {price.sellerExcluded && <p className="field-note">已由卖家排除，原始报价仍可查看。</p>}
              {price.matchNote && <p className="field-note">{price.matchNote}</p>}
              {priced.value !== null && price.currency.toUpperCase() !== costs.currency.toUpperCase() && price.fx &&
                <p className="field-note">含运价折合 <strong>{amount(priced.value, costs.currency)}</strong> · 汇率日期 <time dateTime={price.fx.date}>{price.fx.date}</time>{price.fx.source === "manual" && " · 汇率为用户填报"}</p>}
              {editable && <button className="text-button quote-edit-button" type="button" aria-expanded={editing} disabled={saving}
                aria-controls={editing ? `quote-editor-${item.id}` : undefined} aria-label={`编辑报价 ${item.title}`}
                onClick={() => setEditingQuote(editing ? null : item.id)}>编辑报价</button>}
              {editing && <div id={`quote-editor-${item.id}`}><ManualEvidenceForm key={`${item.id}-${costs.currency}`} country={candidate.country}
                marketName={candidate.name} currency={costs.currency} existing={item} saving={saving} onSave={(saved) => saveQuotes([saved])}
                onClose={() => setEditingQuote(null)} /></div>}
            </>;
          }} />
        </details>}
      </section>
      <section className="market-insight" aria-label={`${candidate.name}当地需求依据`}>
        <FindingLine label={`${candidate.name}当地需求依据`} finding={market.demand} onEvidence={onEvidence} onFinding={onFinding} />
        {demandSources.length > 0 && <details className="market-insight-sources">
          <summary>查看 {demandSources.length} 条需求来源</summary>
          <EvidenceList items={demandSources} marketName={candidate.name} onEvidence={onEvidence} />
        </details>}
      </section>
    </div>
    {market.aiReview && <section className="ai-market-review" aria-label="AI 市场解读">
      <FindingLine label="哪条证据影响试卖决定" finding={market.aiReview.observation} onEvidence={onEvidence} onFinding={onFinding} />
      <p><strong>下一步核查</strong> {market.aiReview.nextCheck}</p>
      <p><strong>什么情况要重新判断</strong> {market.aiReview.reconsider}</p>
      <p className="field-note">{allowance === null ? "补全费用后可核算每单获客预算。" : allowance < 0
        ? `按当前费用，即使获客支出为零，每单仍比目标利润少 ${amount(-allowance, costs.currency)}。`
        : `要达到目标利润，每单获客成本上限为 ${amount(allowance, costs.currency)}。`}</p>
    </section>}
    <div className="market-next">
      <AdBudget market={market} allowance={allowance} actual={actual} onActual={onActual} />
      <section className="market-next-action">
        <h4>{candidate.name}的下一步</h4>
        <p>{nextActionByIssue[assessment.issues[0]] ?? "试卖前按收货邮编确认单件配送费。用首批订单的实际获客成本，复核每单能否达到目标利润。"}</p>
      </section>
    </div>
    <div className="market-result-details">
      <div className="market-result-context">
        <div className="market-field"><h4>目标人群</h4><p>{market.audience}</p></div>
        <FindingLine label="主要障碍" finding={market.obstacle} onEvidence={onEvidence} onFinding={onFinding} />
        <EvidenceList items={localBarrierSources} marketName={candidate.name} onEvidence={onEvidence} />
        {communitySources.length > 0 && <div className="market-field"><h4>知乎社区线索</h4>
          <p className="field-note">用于补充卖家经验，结论还需核对当地报价和买家反馈。</p>
          <EvidenceList items={communitySources} marketName={candidate.name} onEvidence={onEvidence} />
        </div>}
        <FindingLine label="试卖建议依据" finding={market.rationale} onEvidence={onEvidence} onFinding={onFinding} />
        {market.adaptations.length > 0 && <div className="market-field"><h4>商品适配建议</h4>
          <ul className="market-sources">{market.adaptations.map(({ id, category, change, observation, validation, feasible }) => <li key={id}>
            <div className="market-source-head"><strong>{category}</strong>{!feasible && <span className="badge">后续选项</span>}</div>
            <p>{change}</p><p className="field-note">{validation}</p>
            <button className="text-button" type="button" onClick={() => onFinding(`${category}的当地观察`, observation)}>{observation.evidenceIds.length ? "查看建议依据" : "待验证的观察"}</button>
          </li>)}</ul>
        </div>}
      </div>
      <div className="market-result-tools">
        {candidate.queryTerms.length > 0 && <details className="costs-detail"><summary>查看本市场的检索词</summary>
          <ul lang={candidate.language}>{candidate.queryTerms.map((query) => <li key={query}>{query}</li>)}</ul>
        </details>}
        <details className="costs-detail">
          <summary>调整售价、运费与成本</summary>
          <p className="field-note">实收初始采用预计售价，请按扣税后金额修正。其余费用采用同一税费口径，确认为 0 可直接填 0。切换币种后请按新币种重填金额。</p>
          <div className="field-line">
            <CurrencyField country={candidate.name} currency={costs.currency} onChange={(currency) => onCosts(candidate.country, { currency })} />
            <label>预计含运到手价<input aria-label={`${candidate.name} 预计含运到手价`} min="0" step="any" type="number" value={market.checkoutPrice ?? ""} onChange={(event) => onCosts(candidate.country, {}, numberValue(event.target.value))} /></label>
            {costsFields.map(([key, label]) => <label key={key}>{label}<input aria-label={`${candidate.name} ${label}`} type="number" min="0" step="any" value={costs[key] ?? ""}
              onChange={(event) => onCosts(candidate.country, { [key]: numberValue(event.target.value) })} /></label>)}
          </div>
        </details>
        {missing.size > 0 && <div className="market-field market-missing"><h4>待补数据</h4><ul>{[...missing].map((item) => <li key={item}>{item}</li>)}</ul></div>}
        <div className="market-actions">
          <button className="text-button" type="button" aria-expanded={showSearch} aria-controls={`zhihu-search-${candidate.country}`} onClick={() => setShowSearch(!showSearch)}>在知乎找线索</button>
          <button className="text-button" type="button" aria-expanded={Boolean(evidenceForm)} disabled={saving} onClick={() => setEvidenceForm(evidenceForm ? null : {})}>手动补充证据</button>
        </div>
        {showSearch && <ZhihuSearch candidate={candidate} onSelect={(imported) => {
          setEvidenceForm({ imported });
          setImportNumber((number) => number + 1);
        }} />}
        {evidenceForm && <ManualEvidenceForm key={importNumber} country={candidate.country} marketName={candidate.name}
          imported={evidenceForm.imported} currency={costs.currency} saving={saving} onSave={async (item) => {
            const applied = await onAddEvidence(item);
            if (applied) priceHeading.current?.focus();
            return applied;
          }} onClose={() => setEvidenceForm(null)} />}
      </div>
    </div>
  </article>;
}

export default function MarketStep({ product, notes, onNotes, onReview, analysis, productName, onNewProduct, onInspect, comparisonCountry, actualAdCosts, onActualAdCost, onCosts, onAddEvidence, onUpdateQuotes, evidenceSave, onEvidence, onFinding, onBack }: Props) {
  const { markets, evidence } = analysis;
  const comparison = compareMarkets(analysis);
  const context = analysis.modelAvailable ? decisionContext(analysis, comparison, actualAdCosts) : null;
  const analysisModeLabel = analysis.mode === "manual" && evidence.some(({ source }) => source === "public-snapshot")
    ? searchSourceLabel["public-snapshot"] : modeLabel[analysis.mode];
  const preferred = comparison.preferred?.market;
  const [quoteUpdate, setQuoteUpdate] = useState("");
  const costsRevision = useRef(0);
  const updateCosts: Props["onCosts"] = (country, patch, checkoutPrice) => {
    costsRevision.current++;
    setQuoteUpdate("");
    onCosts(country, patch, checkoutPrice);
  };
  const updateQuotes: Props["onUpdateQuotes"] = async (country, quotes) => {
    const applied = await onUpdateQuotes(country, quotes);
    if (applied) setQuoteUpdate("");
    return applied;
  };

  const addEvidence = async (item: Evidence) => {
    const revision = costsRevision.current;
    if (!await onAddEvidence(item)) return false;
    if (costsRevision.current !== revision) return true;
    if (item.kind !== "price") {
      setQuoteUpdate("");
      return true;
    }
    const next = compareMarkets({ ...analysis, evidence: [...evidence, item] });
    const prevMarket = comparison.assessments.find(({ market }) => market.candidate.country === item.country);
    const nextMarket = next.assessments.find(({ market }) => market.candidate.country === item.country);
    if (!prevMarket || !nextMarket) return true;
    const { name } = nextMarket.market.candidate;
    const coverage = nextMarket.sampleCount > prevMarket.sampleCount
      ? `${name}的可比价格样本增至 ${nextMarket.sampleCount} 个。`
      : `${name}已新增一条报价，可比商品数量仍为 ${nextMarket.sampleCount} 个。`;
    const before = comparison.preferred?.market.candidate;
    const after = next.preferred?.market.candidate;
    let outcome = after ? `${before ? "首选改为" : "现在可先试"}${after.name}。` : "本次暂缓推荐试卖。";
    if (after?.country === before?.country) {
      outcome = after ? `首选仍为${after.name}。` : "本次仍需先补齐试投条件。";
      if (after && next.basis === "ad-allowance") outcome = `首选仍为${after.name}，每单可留给广告的钱更多。`;
    }
    setQuoteUpdate(coverage + outcome);
    return true;
  };

  const activeMarket = markets.find(({ candidate }) => candidate.country === comparisonCountry) ?? preferred ?? markets[0];
  const activeCountry = activeMarket?.candidate.country;
  useEffect(() => {
    if (activeCountry && activeCountry !== comparisonCountry) onInspect(activeCountry);
  }, [activeCountry, comparisonCountry, onInspect]);
  const recommendation = <Recommendation comparison={comparison} quoteUpdate={quoteUpdate} />;
  return <>
    <section className="work-panel market-comparison">
      <div className="panel-heading">
        <div><h2 tabIndex={-1}>比较试卖市场</h2><p>{productName} · 切换市场，对照当地报价和需求依据。</p></div>
        <span className={`badge mode-${analysis.mode}`}>{analysisModeLabel}</span>
      </div>
      {activeMarket ? <>
        <fieldset className="market-picker" disabled={evidenceSave?.state === "saving"}>
          <legend className="visually-hidden">选择要比较的市场</legend>
          <div className="market-options">
            {markets.map(({ candidate }) => <label className="market-option" key={candidate.country}>
              <input className="visually-hidden" type="radio" name="comparison-market" value={candidate.country}
                checked={activeMarket.candidate.country === candidate.country}
                onChange={() => {
                  onInspect(candidate.country);
                  setQuoteUpdate("");
                }} />
              <span className="market-option-body">
                <span className="market-option-copy">
                  <strong>{candidate.name}</strong>
                  {preferred?.candidate.country === candidate.country && <small>建议先试</small>}
                </span>
                <span className="market-option-marker" aria-hidden="true">✓</span>
              </span>
            </label>)}
          </div>
        </fieldset>
        <p className="visually-hidden" role="status">正在查看{activeMarket.candidate.name}的报价与需求依据。</p>
        {recommendation}
        <DecisionTools product={product} notes={notes} onNotes={onNotes} onReview={onReview} analysis={analysis} market={activeMarket}
          preferred={preferred?.candidate.name ?? null} saving={evidenceSave?.state === "saving"} onEvidence={onEvidence} />
        {context?.markets.some((market) => market.records.length > 0) &&
          <DecisionExplanation key={JSON.stringify(context)} context={context} onEvidence={onEvidence} />}
        {comparison.assessments.map((assessment) => <MarketResult key={assessment.market.candidate.country} assessment={assessment} evidence={evidence}
          selected={activeMarket === assessment.market} actual={actualAdCosts[assessment.market.candidate.country] ?? null}
          onActual={(value) => onActualAdCost(assessment.market.candidate.country, value)}
          onCosts={updateCosts} onAddEvidence={addEvidence} onUpdateQuotes={updateQuotes} evidenceSave={evidenceSave}
          onEvidence={onEvidence} onFinding={onFinding} />)}
      </> : <>{recommendation}<p className="notice notice-info">还没有可比较的市场。请返回商品资料，重新选择候选市场。</p></>}
    </section>
    <div className="form-actions">
      <button className="button button-secondary" type="button" disabled={evidenceSave?.state === "saving"} onClick={onBack}>返回商品资料</button>
      <button className="button button-secondary" type="button" disabled={evidenceSave?.state === "saving"} onClick={onNewProduct}>换一个商品</button>
    </div>
  </>;
}
