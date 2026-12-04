"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import { countryOptions, modeLabel, numberValue } from "@/lib/format";
import type { Product, Proposal, Sample } from "@/lib/types";

interface Props {
  product: Product;
  image: string;
  samples: Sample[];
  proposal: Proposal | null;
  countries: string[];
  demoPreview: boolean;
  busy: string;
  error: { phase: "propose" | "research"; message: string } | null;
  onProduct: (product: Product, update: "profile" | "numbers" | "answer" | "planned") => void;
  onImage: (file: File | null) => void;
  onSample: (sample: Sample) => void;
  onPropose: (countries?: string[], forceManual?: boolean) => void;
  onResearch: (forceManual?: boolean) => void;
}

const changeOptions = ["配色与外观", "功能与尺寸", "包装与说明", "配件"];

function CountryFields({ countries, onChange }: { countries: string[]; onChange: (countries: string[]) => void }) {
  return <div className="country-fields">
    {[0, 1, 2].map((index) => <label key={index}>国家 {index + 1}
      <select value={countries[index] ?? ""} onChange={(event) => {
        const next = Array.from({ length: 3 }, (_, position) => countries[position] ?? "");
        next[index] = event.target.value;
        onChange(next);
      }}>
        <option value="">未选择</option>
        {countryOptions.map((item) => <option value={item.code} key={item.code}>{item.name}</option>)}
      </select>
    </label>)}
    <p>可自选 1–3 个国家。全部留空时，系统会推荐 3 个。</p>
  </div>;
}

export function Upload({ image, onImage }: Pick<Props, "image" | "onImage">) {
  const id = useId();
  const [hover, setHover] = useState(false);
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setHover(false);
    const file = event.dataTransfer.files[0];
    if (file) onImage(file);
  };
  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onImage(file);
    event.target.value = "";
  };
  return <div className="upload-group">
    <input id={id} className="visually-hidden file-input" type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" onChange={onPick} />
    <label htmlFor={id} className={`upload-area ${image ? "has-image" : ""} ${hover ? "is-dragging" : ""}`} onDrop={onDrop}
      onDragOver={(event) => { event.preventDefault(); setHover(true); }} onDragLeave={() => setHover(false)}>
      {image ? <><img src={image} alt="当前商品原图" /><span className="replace-image">更换商品图</span></> : <>
        <span aria-hidden className="upload-icon">＋</span><strong>点选或拖入商品图</strong><small>PNG、JPG、WebP、AVIF、GIF · 最大 10 MB</small>
      </>}
    </label>
    {image && <button className="text-button remove-image" type="button" onClick={() => onImage(null)}>移除图片</button>}
  </div>;
}

export default function ProductStep(props: Props) {
  const { product, image, samples, proposal, countries, busy, error, onProduct, onImage, onSample, onPropose, onResearch } = props;
  const [countriesOpen, setCountriesOpen] = useState(countries.length > 0);
  const [countryDraft, setCountryDraft] = useState<string[]>(countries);
  const [countryEdit, setCountryEdit] = useState<{ proposal: Proposal; countries: string[] } | null>(null);
  const countryEditorId = useId();
  const countryEditor = useRef<HTMLFieldSetElement>(null);
  const editor = countryEdit?.proposal === proposal ? countryEdit : null;
  const isEditing = Boolean(editor);
  const editedCountries = editor?.countries.filter(Boolean) ?? [];
  const editorHasDuplicate = new Set(editedCountries).size !== editedCountries.length;
  const requestedCountries = countryDraft.filter(Boolean);
  const hasDuplicate = new Set(requestedCountries).size !== requestedCountries.length;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onPropose(requestedCountries);
  };
  const updateCandidates = (forceManual = false) => {
    setCountryDraft(editedCountries);
    onPropose(editedCountries, forceManual);
  };
  useEffect(() => {
    if (isEditing) countryEditor.current?.focus({ preventScroll: true });
  }, [isEditing]);

  return <>
    <section className="work-panel">
      <div className="panel-heading"><div><h2 tabIndex={-1}>准备商品资料</h2><p>{props.demoPreview
        ? "当前使用演示报价和买家反馈。自选国家或切换到在线调研，可查找其他资料。"
        : product.sampleId ? "已载入样例，可直接找候选市场，也可以调整资料。" : "先填写商品名称。补充用途和卖点，比较会更具体。"}</p></div>
      </div>
      <div className="product-layout">
        <form className="product-form" onSubmit={submit}>
          <fieldset disabled={Boolean(busy)} className="form-fields">
            <div className="field-line">
              <label>商品名称 <span className="required">*</span><input id="product-name" required maxLength={100} placeholder="例如：宠物饮水器" value={product.name}
                onChange={(event) => onProduct({ ...product, name: event.target.value }, "profile")} /></label>
              <label>主要用途<input maxLength={300} placeholder="例如：在家为猫狗提供流动饮水" value={product.use}
                onChange={(event) => onProduct({ ...product, use: event.target.value }, "profile")} /></label>
            </div>
            <label>供应商商品说明 <span className="field-aside">选填</span>
              <textarea rows={3} maxLength={3500} value={product.supplierText ?? ""} placeholder="粘贴规格、材质和装箱清单，例如：2.5 L 不锈钢水箱，含 1 枚滤芯。"
                aria-describedby="supplier-text-help" onChange={(event) => onProduct({ ...product, supplierText: event.target.value }, "profile")} />
            </label>
            <p id="supplier-text-help" className="field-note supplier-text-help">在线调研时，AI 会尝试从原句提取规格。你确认后，这些规格会用于当地检索与比价。</p>
            <label>已确认卖点 <span className="field-aside">一行一条</span>
              <textarea placeholder={"例如：可拆洗水碗\n低水位提醒"} rows={3} maxLength={1000}
                value={product.benefits.map((benefit) => benefit.text).join("\n")}
                onChange={(event) => {
                  const existing = new Map(product.benefits.map((benefit) => [benefit.text, benefit.id]));
                  const benefits = event.target.value.split("\n").map((value) => ({ id: existing.get(value) ?? crypto.randomUUID(), text: value }));
                  onProduct({ ...product, benefits }, "profile");
                }} />
            </label>
            <details className="product-extra" onInvalid={(event) => { event.currentTarget.open = true; }}>
              <summary>补充价格、规格或自选国家</summary>
              <div className="product-extra-fields">
                <label>拟开发功能 <span className="field-aside">一行一项</span>
                  <textarea placeholder="例如：防水" rows={2} maxLength={500} value={product.planned.join("\n")}
                    onChange={(event) => onProduct({ ...product, planned: event.target.value.split("\n") }, "planned")} />
                </label>
                <div className="field-line money-line">
                  <label>预计售价<input type="number" min="0" step="any" inputMode="decimal" placeholder="可稍后填写" value={product.price ?? ""}
                    onChange={(event) => onProduct({ ...product, price: numberValue(event.target.value) }, "numbers")} /></label>
                  <label>货品成本<input type="number" min="0" step="any" inputMode="decimal" placeholder="可稍后填写" value={product.cost ?? ""}
                    onChange={(event) => onProduct({ ...product, cost: numberValue(event.target.value) }, "numbers")} /></label>
                  <label>商品币种<input maxLength={3} minLength={3} pattern="[A-Z]{3}" required list="currency-codes" value={product.currency} aria-label="商品币种"
                    onChange={(event) => onProduct({ ...product, currency: event.target.value.toUpperCase() }, "numbers")} /></label>
                </div>
                <div className="option-group"><span>可改动的部分</span><div className="chips">
                  {changeOptions.map((option) => <label className="chip" key={option}>
                    <input type="checkbox" checked={product.changes.includes(option)} onChange={(event) => onProduct({
                      ...product, changes: event.target.checked ? [...product.changes, option] : product.changes.filter((change) => change !== option),
                    }, "profile")} />{option}
                  </label>)}
                </div></div>
                <div className="country-control">
                  <button type="button" className="text-button" aria-expanded={countriesOpen} onClick={() => setCountriesOpen(!countriesOpen)}>自选国家 {countriesOpen ? "−" : "＋"}</button>
                  {countriesOpen && <CountryFields countries={countryDraft} onChange={setCountryDraft} />}
                </div>
              </div>
            </details>
            {hasDuplicate && <p className="notice notice-error" role="status">自选国家有重复，请展开补充资料并更换。</p>}
            <div className="form-actions">
              <button disabled={hasDuplicate} type="submit" className="button button-primary">{busy === "propose" ? "正在寻找候选市场…" : "找候选市场"}</button>
              {props.demoPreview && !requestedCountries.length && <button type="button" className="text-button" onClick={() => onPropose([], false)}>切换到在线调研</button>}
              {error?.phase === "propose" && !editor && <button type="button" className="button button-secondary" onClick={() => onPropose(requestedCountries, true)}>继续使用离线数据</button>}
            </div>
          </fieldset>
          {error?.phase === "propose" && !editor && <p className="notice notice-error" role="alert">{error.message}</p>}
        </form>
        <aside className="product-aside">
          <h3>商品图片</h3>
          <Upload image={image} onImage={onImage} />
          <div className="sample-box">
            <h3>可用样例</h3>
            <a className="sample-case-link" href="/cases/pet-water-fountain.html" target="_blank" rel="noreferrer">查看宠物饮水器真实案例</a>
            {samples.map((sample) => <button type="button" key={sample.id} disabled={Boolean(busy)}
              aria-pressed={product.sampleId === sample.id} className="sample-card" onClick={() => { setCountryDraft([]); setCountriesOpen(false); onSample(sample); }}>
              <img src={sample.image} alt="" /><span><strong>{sample.label}</strong><small>{sample.description}</small></span>
              <span className="sample-select" aria-hidden>{product.sampleId === sample.id ? "✓" : "＋"}</span>
            </button>)}
          </div>
        </aside>
      </div>
    </section>
    {proposal && <section className="work-panel proposal-panel" id="candidate-plan" aria-busy={busy === "research"}>
      <div className="panel-heading">
        <div><h2 tabIndex={-1}>确认要比较的市场</h2>
          <p>{isEditing ? "把不想比较的国家设为「未选择」，然后点「更新候选市场」。" : `默认比较下方全部 ${proposal.candidates.length} 个候选市场。只想比较其中几个，可点「更改比较国家」。`}</p>
        </div>
        {proposal.mode !== "manual" && <span className={`badge mode-${proposal.mode}`}>{modeLabel[proposal.mode]}</span>}
      </div>
      <div id={countryEditorId} hidden={!editor}>
        {editor && <fieldset ref={countryEditor} tabIndex={-1} className="form-fields proposal-country-editor" disabled={Boolean(busy)}>
          <legend className="visually-hidden">更改比较国家</legend>
          <CountryFields countries={editor.countries} onChange={(countries) => setCountryEdit({ proposal, countries })} />
          {editorHasDuplicate && <p className="notice notice-error" role="status">请选不同的国家。</p>}
        </fieldset>}
      </div>
      <div className="form-actions proposal-actions">
        {isEditing
          ? <button type="button" className="button button-primary" disabled={Boolean(busy) || editorHasDuplicate}
              onClick={() => updateCandidates()}>{busy === "propose" ? "正在更新候选市场…" : "更新候选市场"}</button>
          : <button type="button" className="button button-primary" disabled={Boolean(busy)}
              onClick={() => onResearch()}>{busy === "research" ? "正在比较市场…" : error?.phase === "research" ? "重试市场比较" : "查看市场比较"}</button>}
        <button type="button" className="button button-secondary" disabled={Boolean(busy)} aria-expanded={isEditing} aria-controls={countryEditorId}
          onClick={() => setCountryEdit(editor ? null : { proposal, countries: proposal.candidates.map(({ country }) => country) })}>
          {isEditing ? "取消更改" : "更改比较国家"}
        </button>
        {isEditing && error?.phase === "propose" && <button type="button" className="button button-secondary" disabled={Boolean(busy) || editorHasDuplicate}
          onClick={() => updateCandidates(true)}>继续使用离线数据</button>}
      </div>
      {error && (error.phase === "research" || editor) && <div className="notice notice-error" role="alert">
        <p>{error.message}</p>
        {error.phase === "research" && !editor && <button className="text-button" type="button" onClick={() => onResearch(true)}>继续使用离线数据</button>}
      </div>}
      <div className={`candidate-grid market-count-${proposal.candidates.length}`}>
        {proposal.candidates.map((candidate) => <article className="candidate-card" key={candidate.country}>
          <h3>{candidate.name} <span>{candidate.country}</span></h3>
          <p>{candidate.reason}</p><p className="candidate-focus"><strong>研究重点</strong> {candidate.researchFocus}</p>
          {candidate.queryTerms.length > 0 && <small lang={candidate.language}>{candidate.queryTerms.join(" · ")}</small>}
        </article>)}
      </div>
      {proposal.supplierFacts && <fieldset className="form-fields ai-specs" disabled={Boolean(busy)}>
        <legend>核对 AI 提取的规格</legend>
        <p className="field-note">勾选与你实际销售的商品一致的项目，再开始比较。</p>
        {proposal.supplierFacts.length ? proposal.supplierFacts.map(({ spec, quote }, index) =>
          <label key={index} className="ai-fact"><input type="checkbox" checked={product.confirmedSpecs?.includes(spec) ?? false}
            disabled={(product.confirmedSpecs?.length ?? 0) >= 12 && !product.confirmedSpecs?.includes(spec)}
            onChange={(event) => {
              const current = product.confirmedSpecs ?? [];
              onProduct({ ...product, confirmedSpecs: event.target.checked ? [...current, spec] : current.filter((value) => value !== spec) }, "answer");
            }} /><span><strong>{spec}</strong><small>原文「{quote}」</small></span></label>)
          : <p className="field-note">没有提取到能在原文定位的规格，可在下方填写。</p>}
      </fieldset>}
      <label className="ai-specs">用于检索和比价的已确认规格 <span className="field-aside">每行一项</span>
        <textarea rows={2} maxLength={1200} disabled={Boolean(busy)} placeholder="例如：单把装、带扶手"
          value={(product.confirmedSpecs ?? []).join("\n")} onChange={(event) => onProduct({ ...product,
            confirmedSpecs: event.target.value.split("\n").slice(0, 12).map((line) => line.slice(0, 180)) }, "answer")} />
      </label>
      {proposal.questions.length > 0 && <>
        <h3 className="subheading">确认商品细节</h3>
        <p className="field-note">知道就填，也可以直接继续。留空会记为「未知」。</p>
        <div className="questions">{proposal.questions.map((question) => <label key={question.id}>
          {question.text}<input value={product.answers[question.id] === "未知" ? "" : product.answers[question.id] ?? ""}
            placeholder={question.placeholder ?? "未知"} maxLength={180} disabled={Boolean(busy)}
            onChange={(event) => onProduct({ ...product, answers: { ...product.answers, [question.id]: event.target.value } }, "answer")} />
        </label>)}</div>
      </>}
    </section>}
  </>;
}
