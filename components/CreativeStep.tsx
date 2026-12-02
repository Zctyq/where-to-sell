"use client";

import { useEffect, useRef, useState } from "react";
import { supportsDemoLanguage } from "../lib/demo-creative";
import { amount, modeLabel, numberValue, searchSourceLabel } from "../lib/format";
import { calculateActualCac } from "../lib/money";
import type { CreativeRequest, CreativeResult, DataMode, Evidence, Market, Product } from "../lib/types";
import { drawAds, loadAdImage, type AdCanvasCopy } from "./ad-canvas";

export interface CreativeSettings {
  selectedBenefitIds: string[];
  language: string;
  channel: string;
  result: CreativeResult | null;
  budget: string;
  spend: string;
  clicks: string;
  orders: string;
}

interface CreativeStepProps {
  product: Product;
  market: Market;
  evidence: Evidence[];
  image: string;
  mode: DataMode;
  allowance: number | null;
  settings: CreativeSettings;
  onSettingsChange: (settings: CreativeSettings) => void;
  onShowEvidence: (id: string) => void;
  onShowProduct: (id: string, evidenceIds: string[]) => void;
}

const languages = [
  { code: "en", name: "英语" },
  { code: "ja", name: "日语" },
  { code: "de", name: "德语" },
  { code: "fr", name: "法语" },
  { code: "es", name: "西班牙语" },
  { code: "pt", name: "葡萄牙语" },
  { code: "th", name: "泰语" },
  { code: "id", name: "印度尼西亚语" },
  { code: "vi", name: "越南语" },
  { code: "ms", name: "马来语" },
  { code: "ko", name: "韩语" },
  { code: "ar", name: "阿拉伯语" },
  { code: "zh", name: "中文" },
  { code: "it", name: "意大利语" },
  { code: "nl", name: "荷兰语" },
  { code: "ru", name: "俄语" },
  { code: "tr", name: "土耳其语" },
];

const channels = ["Facebook / Instagram 动态", "Instagram Reels", "TikTok", "Google Shopping"];
const modeLabels: Record<DataMode, string> = { ...modeLabel, manual: "手填方案" };

export function createCreativeSettings(product: Product, market: Market): CreativeSettings {
  return {
    selectedBenefitIds: product.benefits.map(({ id }) => id),
    language: market.candidate.language,
    channel: channels[0],
    result: null,
    budget: "",
    spend: "",
    clicks: "",
    orders: "",
  };
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const field = document.createElement("textarea");
  field.value = text;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  if (!copied) throw new Error("Clipboard is unavailable.");
}

export default function CreativeStep({
  product, market, evidence, image, mode, allowance, settings,
  onSettingsChange, onShowEvidence, onShowProduct,
}: CreativeStepProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rendered, setRendered] = useState<{ result: CreativeResult; image: string } | null>(null);
  const [imageError, setImageError] = useState("");
  const canvasA = useRef<HTMLCanvasElement>(null);
  const canvasB = useRef<HTMLCanvasElement>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const result = settings.result;
  const currency = market.costs.currency;
  const canvasReady = Boolean(result && rendered?.result === result && rendered.image === image);
  const spend = numberValue(settings.spend);
  const orders = numberValue(settings.orders);
  const budget = numberValue(settings.budget);
  const actual = calculateActualCac(spend, Number.isInteger(orders) ? orders : null);
  const orderTargetExceeded = actual !== null && allowance !== null && actual > allowance;
  const countryLanguage = { code: market.candidate.language, name: market.candidate.languageName };
  const hasLocalTemplate = supportsDemoLanguage(countryLanguage.code);
  const languageOptions = [countryLanguage, ...languages.filter(({ code }) => code !== countryLanguage.code)]
    .filter(({ code }) => mode === "live" || supportsDemoLanguage(code));
  const option = languageOptions.find(({ code }) => code === settings.language) ?? languageOptions[0];
  const language = option.code;
  const direction = /^(ar|fa|he|ps|ur|yi)(-|$)/i.test(language) ? "rtl" : "ltr";
  const channelImageNote = settings.channel === "Google Shopping" ? "商品 Feed 使用原始商品图。" : "";

  useEffect(() => () => activeRequest.current?.abort(), []);

  useEffect(() => {
    if (!result || !image) return;
    let current = true;
    const copy: AdCanvasCopy = {
      headlines: [result.variants[0].headline, result.variants[1].headline],
      body: result.body,
      button: result.cta,
      direction,
    };
    setImageError("");
    loadAdImage(image)
      .then((source) => {
        if (!current || !canvasA.current || !canvasB.current) return;
        drawAds([canvasA.current, canvasB.current], source, copy);
        setRendered({ result, image });
      })
      .catch((failure: Error) => {
        if (current) setImageError(failure.message);
      });

    return () => { current = false; };
  }, [direction, image, result]);

  function changeChoice(patch: Partial<CreativeSettings>) {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setBusy(false);
    setError("");
    setNotice("");
    onSettingsChange({ ...settings, ...patch, result: null });
  }

  async function generate() {
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    setBusy(true);
    setError("");
    setNotice("");
    const payload: CreativeRequest = {
      product,
      market,
      mode,
      evidence: evidence.filter(({ country }) => country === market.candidate.country),
      selectedBenefitIds: settings.selectedBenefitIds,
      language,
      channel: settings.channel,
    };

    try {
      const response = await fetch("/api/creative", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: request.signal,
      });
      const data: CreativeResult & { error?: string; message?: string } = await response.json();
      if (!response.ok) throw new Error(data.error || data.message || "广告生成失败，请重试。");
      if (activeRequest.current !== request) return;
      onSettingsChange({ ...settings, language, result: data, budget: settings.budget || String(data.plan.budget) });
    } catch (failure) {
      if (request.signal.aborted) return;
      setError(failure instanceof Error && failure.message !== "Failed to fetch" ? failure.message : "无法连接生成服务，请重试。");
    } finally {
      if (activeRequest.current === request) {
        activeRequest.current = null;
        setBusy(false);
      }
    }
  }

  function exportImage(index: number) {
    if (!canvasReady) return;
    const canvas = index === 0 ? canvasA.current : canvasB.current;
    canvas?.toBlob((blob) => {
      if (blob) download(blob, `${product.name}-${market.candidate.name}-${index === 0 ? "A" : "B"}.png`);
      else setNotice("PNG 导出失败，请重试。");
    }, "image/png");
  }

  async function copyVariant(index: number) {
    if (!result) return;
    try {
      await copyText([result.variants[index].headline, result.body, result.cta].join("\n"));
      setNotice(`已复制 ${index === 0 ? "A" : "B"} 版文案。`);
    } catch {
      setNotice("浏览器未开放剪贴板，请选中文案复制。");
    }
  }

  function exportPlan() {
    if (!result) return;
    const claims = result.claims.flatMap(({ benefitId, text, evidenceIds }) => {
      const benefit = product.benefits.find(({ id }) => id === benefitId);
      const sources = evidenceIds.map((id) => evidence.find((source) => source.id === id)).filter((source) => !!source);
      return [
        `- ${text}（商品资料：${benefit?.text ?? benefitId}）`,
        ...sources.map((source) => `  - ${source.id} ${source.title}（${[modeLabel[source.mode], source.source && searchSourceLabel[source.source], source.date].filter(Boolean).join("，")}）${source.url ? ` ${source.url}` : ""}`),
        ...(!sources.length ? ["  - 市场依据待补充"] : []),
      ];
    });
    const text = [
      `# ${product.name} · ${market.candidate.name}试投方案`, "",
      `数据模式：${modeLabels[result.mode]}`,
      `语言：${option.name}`,
      `渠道：${result.plan.channel}`,
      ...(channelImageNote ? [`图片：${channelImageNote}`] : []),
      `目标受众：${result.plan.audience}`,
      `渠道理由：${result.plan.reason}`,
      `预算：${budget === null || budget < 0 ? "待填写" : amount(budget, result.plan.currency)}`,
      `指标：${result.plan.metrics.join("、")}`, "",
      "## A/B 广告", "",
      "两个版本只更换标题。", "",
      ...result.variants.flatMap((variant, index) => [
        `### ${index === 0 ? "A" : "B"} 版`,
        `标题：${variant.headline}`,
        `中文：${variant.headlineZh}`, "",
      ]),
      `共同正文：${result.body}`,
      `中文：${result.bodyZh}`,
      `行动按钮：${result.cta}`,
      `中文：${result.ctaZh}`, "",
      "## 卖点依据", "",
      ...claims, "",
      "## 试投记录", "",
      `花费：${spend === null || spend < 0 ? "待填写" : amount(spend, currency)}`,
      `点击：${settings.clicks || "待填写"}`,
      `订单：${settings.orders || "待填写"}`,
      `实际每单获客成本：${actual === null ? "暂无可计算的获客成本" : amount(actual, currency)}`,
      `可承受广告费：${allowance === null ? "待补成本" : amount(allowance, currency)}`,
      ...(orderTargetExceeded ? ["按当前条件试投将低于目标利润。"] : []), "",
    ].join("\n");
    download(new Blob([text], { type: "text/markdown;charset=utf-8" }), `${product.name}-${market.candidate.name}-试投方案.md`);
  }

  return (
    <div className="creative-workbench">
      <section className="creative-section" aria-labelledby="adaptation-heading">
        <div className="creative-section-heading">
          <div>
            <h2 id="adaptation-heading">产品本土化建议</h2>
            <p>{market.candidate.name} · {market.audience}</p>
          </div>
          <span className="creative-tag">{modeLabels[mode]}</span>
        </div>
        <div className="creative-adaptations">
          {market.adaptations.map(({ id, category, observation, change, validation, feasible }) => (
            <article className="creative-adaptation" key={id}>
              <div className="creative-card-heading">
                <h3>{category}</h3>
                {!feasible && <span className="creative-tag">后续选项</span>}
              </div>
              <dl>
                <div>
                  <dt>当地观察</dt>
                  <dd>{observation.text}</dd>
                </div>
                <div>
                  <dt>建议改动</dt>
                  <dd>{change}</dd>
                </div>
                <div>
                  <dt>验证办法</dt>
                  <dd>{validation}</dd>
                </div>
              </dl>
              <div className="creative-sources">
                {observation.evidenceIds.map((sourceId) => (
                  <button key={sourceId} type="button" className="creative-source" onClick={() => onShowEvidence(sourceId)}>
                    证据 {sourceId}
                  </button>
                ))}
                {(observation.evidenceIds.length === 0 || (/配色|色彩|风格|审美/.test(category) && observation.evidenceIds.length < 3)) && <span className="creative-tag">待验证</span>}
              </div>
            </article>
          ))}
          {market.adaptations.length === 0 && <p className="creative-empty">补充当地商品或评价后，可进一步判断改款方向。</p>}
        </div>
      </section>

      <section className="creative-section" aria-labelledby="studio-heading">
        <div className="creative-section-heading">
          <div>
            <h2 id="studio-heading">当地语言广告</h2>
            <p>两版共用商品图、正文和行动按钮，只更换标题。</p>
          </div>
          {result && <span className="creative-tag">{modeLabels[result.mode]}</span>}
        </div>
        <div className="creative-studio">
          <aside className="creative-setup">
            <h3>选择上稿卖点</h3>
            <div className="creative-benefits">
              {product.benefits.map(({ id, text }) => (
                <label className="creative-benefit" key={id}>
                  <input
                    type="checkbox"
                    checked={settings.selectedBenefitIds.includes(id)}
                    onChange={(event) => changeChoice({
                      selectedBenefitIds: event.target.checked
                        ? [...settings.selectedBenefitIds, id]
                        : settings.selectedBenefitIds.filter((selected) => selected !== id),
                    })}
                  />
                  <span>{text}</span>
                </label>
              ))}
              {product.benefits.length === 0 && <p className="creative-meta">暂无已确认的卖点。</p>}
            </div>
            {product.planned.length > 0 && (
              <div className="creative-planned">
                <strong>拟开发功能</strong>
                <span>{product.planned.join("、")}</span>
              </div>
            )}
            <div className="creative-fields">
              <label>
                广告语言
                <select value={language} onChange={(event) => changeChoice({ language: event.target.value })}>
                  {languageOptions.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
                </select>
              </label>
              {mode !== "live" && !hasLocalTemplate && <p className="creative-meta">离线模板暂未覆盖{countryLanguage.name}。请选择受支持的广告语言。</p>}
              <label>
                广告渠道
                <select value={settings.channel} onChange={(event) => changeChoice({ channel: event.target.value })}>
                  {channels.map((channel) => <option key={channel}>{channel}</option>)}
                </select>
              </label>
              {channelImageNote && <p className="creative-meta">{channelImageNote}</p>}
            </div>
            {error && <p className="creative-alert" role="alert">{error}</p>}
            <button className="button button-primary creative-generate" type="button" onClick={generate} disabled={busy}>
              {busy ? "正在生成广告…" : error ? "重试生成广告" : result ? "重新生成 A/B 广告" : "生成 A/B 广告"}
            </button>
          </aside>

          {result ? (
            <div className="creative-results">
              {!image && <p className="creative-callout">文案已就绪。返回商品步骤补充商品图后即可导出广告 PNG。</p>}
              {imageError && <p className="creative-alert" role="alert">{imageError}</p>}
              {image && !imageError && !canvasReady && <p className="creative-meta" role="status">正在排版商品图…</p>}
              <div className="creative-variants">
                {result.variants.map((variant, index) => (
                  <article className="creative-variant" key={index}>
                    <div className="creative-card-heading creative-variant-heading">
                      <h3>{index === 0 ? "A" : "B"} 版</h3>
                    </div>
                    {image && <canvas
                      ref={index === 0 ? canvasA : canvasB}
                      className="creative-canvas"
                      hidden={!canvasReady}
                      role="img"
                      aria-label={`${index === 0 ? "A" : "B"} 版广告：${variant.headline}。${result.body}。${result.cta}`}
                    />}
                    <div className={canvasReady ? "creative-original" : "creative-original creative-text-preview"} lang={language} dir={direction}>
                      <p className="creative-headline">{variant.headline}</p>
                      <p>{result.body}</p>
                      <p className="creative-cta">{result.cta}</p>
                    </div>
                    <div className="creative-gloss">
                      <h4>中文释义</h4>
                      <p><strong>{variant.headlineZh}</strong></p>
                      <p>{result.bodyZh}</p>
                      <p>{result.ctaZh}</p>
                    </div>
                    <div className="creative-actions">
                      <button className="button button-secondary" type="button" onClick={() => copyVariant(index)} aria-label={`复制 ${index === 0 ? "A" : "B"} 版广告文案`}>复制文案</button>
                      <button className="button button-secondary" type="button" onClick={() => exportImage(index)} disabled={!canvasReady} aria-label={`下载 ${index === 0 ? "A" : "B"} 版广告 PNG`}>下载 PNG</button>
                    </div>
                  </article>
                ))}
              </div>
              <div className="creative-claims">
                <h3>广告卖点依据</h3>
                {result.claims.map(({ benefitId, text, evidenceIds }) => (
                  <div className="creative-claim" key={benefitId}>
                    <button type="button" className="creative-claim-link" onClick={() => onShowProduct(benefitId, evidenceIds)}>{text}</button>
                    <div className="creative-sources">
                      {evidenceIds.length ? evidenceIds.map((id) => (
                        <button type="button" className="creative-source" key={id} onClick={() => onShowEvidence(id)}>证据 {id}</button>
                      )) : <span className="creative-tag">市场依据待补充</span>}
                    </div>
                  </div>
                ))}
                {result.claims.length === 0 && <p className="creative-meta">当前文案使用商品名称与使用场景。</p>}
              </div>
            </div>
          ) : (
            <div className="creative-placeholder">
              <div className="creative-placeholder-visual">
                {image ? <img src={image} alt={product.name} /> : <span aria-hidden="true">A / B</span>}
              </div>
              <p>生成后在这里审阅两版广告和中文释义。</p>
              {!image && <p>补充商品图后可下载 PNG。</p>}
            </div>
          )}
        </div>
        {notice && <p className="creative-callout" role="status">{notice}</p>}
      </section>

      <section className="creative-section" aria-labelledby="trial-heading">
        <div className="creative-section-heading">
          <div>
            <h2 id="trial-heading">小额试投与回算</h2>
            <p>填入花费与订单，测算实际每单获客成本。</p>
          </div>
          {result && <button className="button button-secondary" type="button" onClick={exportPlan}>导出试投方案</button>}
        </div>
        {result && (
          <div className="creative-plan">
            <dl>
              <div><dt>建议渠道</dt><dd>{result.plan.channel}</dd></div>
              <div><dt>目标受众</dt><dd>{result.plan.audience}</dd></div>
              <div><dt>渠道选择理由</dt><dd>{result.plan.reason}</dd></div>
              <div><dt>衡量指标</dt><dd>{result.plan.metrics.join("、")}</dd></div>
            </dl>
            <label className="creative-budget">
              投放预算（{result.plan.currency}）
              <input type="number" inputMode="decimal" min="0" step="0.01" value={settings.budget} disabled={busy}
                onChange={(event) => onSettingsChange({ ...settings, budget: event.target.value })} />
            </label>
          </div>
        )}
        <div className="creative-tracking">
          <div className="creative-tracking-inputs">
            <label>
              花费（{currency}）
              <input type="number" inputMode="decimal" min="0" step="0.01" value={settings.spend} disabled={busy}
                onChange={(event) => onSettingsChange({ ...settings, spend: event.target.value })} />
            </label>
            <label>
              点击
              <input type="number" inputMode="numeric" min="0" step="1" value={settings.clicks} disabled={busy}
                onChange={(event) => onSettingsChange({ ...settings, clicks: event.target.value })} />
            </label>
            <label>
              订单
              <input type="number" inputMode="numeric" min="0" step="1" value={settings.orders} disabled={busy}
                onChange={(event) => onSettingsChange({ ...settings, orders: event.target.value })} />
            </label>
          </div>
          <div className="creative-cac" aria-live="polite">
            <div>
              <span>实际每单获客成本</span>
              <strong>{actual === null ? "暂无可计算的获客成本" : amount(actual, currency)}</strong>
            </div>
            <div>
              <span>可承受广告费</span>
              <strong>{allowance === null ? "待补成本" : amount(allowance, currency)}</strong>
            </div>
            {orderTargetExceeded && <p className="creative-alert">按当前条件试投将低于目标利润，每单差额 {amount(actual - allowance, currency)}。</p>}
          </div>
        </div>
      </section>
    </div>
  );
}
