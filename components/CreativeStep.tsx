"use client";

import { useEffect, useRef, useState } from "react";
import { defaultHeadlineBenefitIds, isConfirmedAdBenefit } from "../lib/ad-benefits";
import {
  assessAdTrial, createTrialEntries, TRIAL_MIN_CLICKS, TRIAL_MIN_IMPROVEMENT_PERCENT, TRIAL_MIN_ORDERS,
  TRIAL_VARIANTS, type TrialEntries, type TrialEntry,
} from "../lib/ad-trial";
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
  headlineBenefitIds?: [string, string];
  inputRevision?: number;
  budgetPerArm?: string;
  trial?: TrialEntries;
  budget?: string;
  spend?: string;
  clicks?: string;
  orders?: string;
}

interface CreativeStepProps {
  product: Product;
  market: Market;
  evidence: Evidence[];
  image: string;
  mode: DataMode;
  allowance: number | null;
  settings: CreativeSettings;
  onSettingsChange: (update: (current: CreativeSettings) => CreativeSettings) => void;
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
const trialControls = "两版使用同一商品图、正文、行动按钮、受众、预算和版位，同期随机分流，只更换标题卖点。";
const attribution = "用相同的日期范围与归因窗口回填两版数据，按点击归因订单统计。";
const trialRule = `每版至少记录 ${TRIAL_MIN_CLICKS} 次点击和 ${TRIAL_MIN_ORDERS} 笔归因订单。每笔订单广告费至少低 ${TRIAL_MIN_IMPROVEMENT_PERCENT}% 的版本给出下一轮测试方向。`;
const trialFields: { key: keyof TrialEntry; label: string }[] = [
  { key: "spend", label: "花费" },
  { key: "clicks", label: "点击" },
  { key: "orders", label: "归因订单" },
];

function divideBudget(total: number) {
  return String(Math.floor(Math.round(total * 100) / 2) / 100);
}

export function createCreativeSettings(product: Product, market: Market): CreativeSettings {
  return {
    selectedBenefitIds: product.benefits.filter((benefit) => isConfirmedAdBenefit(product, benefit)).map(({ id }) => id),
    headlineBenefitIds: defaultHeadlineBenefitIds(product) ?? ["", ""],
    language: market.candidate.language,
    channel: channels[0],
    result: null,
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
  const confirmed = product.benefits.filter((benefit) => isConfirmedAdBenefit(product, benefit));
  const chosen: [string, string] = settings.headlineBenefitIds ?? defaultHeadlineBenefitIds(product) ?? ["", ""];
  const selectionReady = chosen[0] !== chosen[1] && chosen.every((id) => confirmed.some((benefit) => benefit.id === id));
  const focused = Boolean(result && result.variants[0].benefitId !== result.variants[1].benefitId
    && result.variants.every(({ benefitId }) => confirmed.some(({ id }) => id === benefitId)));
  const focusName = (index: number) => {
    const variant = result?.variants[index];
    return confirmed.find(({ id }) => id === variant?.benefitId)?.text ?? variant?.headlineZh ?? "";
  };
  const trial = settings.trial ?? createTrialEntries();
  const assessment = assessAdTrial(trial, allowance);
  const legacyBudget = numberValue(settings.budget ?? "");
  const budgetInput = settings.budgetPerArm ?? (legacyBudget === null ? "" : divideBudget(legacyBudget));
  const budget = numberValue(budgetInput);
  const budgetTotal = budget === null ? null : budget * 2;
  const money = (value: number | null, fallback = "待填写") => value === null ? fallback : amount(value, currency);
  const legacySpend = numberValue(settings.spend ?? "");
  const legacyOrders = numberValue(settings.orders ?? "");
  const legacyActual = calculateActualCac(legacySpend, Number.isInteger(legacyOrders) ? legacyOrders : null);
  const hasLegacyTotals = Boolean(settings.spend || settings.clicks || settings.orders);
  const recommendation = assessment.winner
    ? `下次优先突出「${focusName(assessment.winner === "A" ? 0 : 1)}」（${assessment.winner} 版）`
    : assessment.status === "close" ? "暂不改动主卖点" : "暂缺数据，先继续回填";
  const decisionNotes = assessment.winner
    ? [`${assessment.winner} 版每笔归因订单广告费低 ${assessment.improvement}%。可作为下一轮的测试方向。`]
    : assessment.reasons;
  const countryLanguage = { code: market.candidate.language, name: market.candidate.languageName };
  const hasLocalTemplate = supportsDemoLanguage(countryLanguage.code);
  const languageOptions = [countryLanguage, ...languages.filter(({ code }) => code !== countryLanguage.code)]
    .filter(({ code }) => mode === "live" || supportsDemoLanguage(code));
  const option = languageOptions.find(({ code }) => code === settings.language) ?? languageOptions[0];
  const language = option.code;
  const direction = /^(ar|fa|he|ps|ur|yi)(-|$)/i.test(language) ? "rtl" : "ltr";
  const channelImageNote = settings.channel === "Google Shopping" ? "商品 Feed 使用原始商品图。" : "";

  useEffect(() => () => {
    const request = activeRequest.current;
    activeRequest.current = null;
    request?.abort();
  }, []);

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
    onSettingsChange((current) => ({
      ...current, ...patch, inputRevision: (current.inputRevision ?? 0) + 1, result: null, trial: undefined,
    }));
  }

  function changeHeadline(index: 0 | 1, id: string) {
    const next: [string, string] = [...chosen];
    const other = index === 0 ? 1 : 0;
    if (id && next[other] === id) next[other] = next[index];
    next[index] = id;
    changeChoice({ headlineBenefitIds: next });
  }

  async function generate() {
    if (!selectionReady) return;
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    const isCurrent = () => activeRequest.current === request && !request.signal.aborted;
    const inputRevision = settings.inputRevision ?? 0;
    setBusy(true);
    setError("");
    setNotice("");
    const sharedBenefits = confirmed.filter(({ id }) => settings.selectedBenefitIds.includes(id));
    const payload: CreativeRequest = {
      product,
      market,
      mode,
      evidence: evidence.filter(({ country }) => country === market.candidate.country),
      selectedBenefitIds: [...new Set([...chosen, ...sharedBenefits.map(({ id }) => id)])],
      headlineBenefitIds: chosen,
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
      if (!isCurrent()) return;
      if (!response.ok) throw new Error(data.error || data.message || "广告生成失败，请重试。");
      onSettingsChange((current) => {
        if ((current.inputRevision ?? 0) !== inputRevision) return current;
        const prior = current.result;
        const sameTest = prior && prior.body === data.body && prior.cta === data.cta
          && prior.plan.audience === data.plan.audience && prior.plan.channel === data.plan.channel
          && prior.variants.every((variant, index) => variant.benefitId
            && variant.benefitId === data.variants[index].benefitId && variant.headline === data.variants[index].headline);
        return {
          ...current,
          language,
          result: data,
          headlineBenefitIds: chosen,
          budgetPerArm: current.budgetPerArm ?? (legacyBudget === null ? divideBudget(data.plan.budget) : budgetInput),
          trial: sameTest ? current.trial : undefined,
        };
      });
    } catch (failure) {
      if (!isCurrent()) return;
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
      `每版预算：${money(budget)}`,
      `两版总预算：${money(budgetTotal)}`,
      `衡量指标：${result.plan.metrics.join("、")}`,
      `每笔订单可承受广告费：${money(allowance, "待补每单成本与目标利润")}`, "",
      "## A/B 广告", "",
      ...(focused ? [
        `测试目的：比较「${focusName(0)}」和「${focusName(1)}」放进标题后，哪一个带来的每笔归因订单广告费更低。`,
        trialControls,
      ] : ["已有方案的两个版本只更换标题。重新生成可关联两个明确的测试卖点。"]),
      `商品图：${image ? "两版使用商品资料中的同一张原图。" : "待上传原图。"}`, "",
      ...result.variants.flatMap((variant, index) => [
        `### ${index === 0 ? "A" : "B"} 版`,
        ...(focused ? [`测试卖点：${focusName(index)}`] : []),
        `标题：${variant.headline}`,
        `中文：${variant.headlineZh}`, "",
      ]),
      `共同正文：${result.body}`,
      `中文：${result.bodyZh}`,
      `行动按钮：${result.cta}`,
      `中文：${result.ctaZh}`, "",
      "## 卖点依据", "",
      ...claims, "",
      "## 试投回填", "",
      attribution, "",
      ...(focused ? [
        trialRule, "",
        "| 版本 | 花费 | 点击 | 归因订单 | 每笔归因订单广告费 |",
        "| --- | --- | --- | --- | --- |",
        ...TRIAL_VARIANTS.map((label) => {
          const row = assessment.arms[label];
          return `| ${label} | ${money(row.spend)} | ${row.clicks ?? "待填写"} | ${row.orders ?? "待填写"} | ${money(row.costPerOrder, "暂无可计算结果")} |`;
        }),
        "",
        `**${recommendation}**`,
        ...decisionNotes.map((reason) => `- ${reason}`),
        ...TRIAL_VARIANTS.filter((label) => assessment.arms[label].exceedsAllowance).map((label) => `- ${label} 版超过每笔订单可承受广告费。`),
      ] : ["重新生成测试卖点后可分别记录 A、B 两版数据。"]),
      ...(hasLegacyTotals ? [
        "", "### 此前记录的合计数据", "",
        `花费：${money(legacySpend)}，点击：${numberValue(settings.clicks ?? "") ?? "待填写"}，归因订单：${legacyOrders ?? "待填写"}。`,
        `每笔归因订单广告费：${money(legacyActual, "暂无可计算结果")}。`,
      ] : []), "",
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
            <p>只更换标题卖点，比较哪一个带来的每笔归因订单广告费更低。</p>
          </div>
          {result && <span className="creative-tag">{modeLabels[result.mode]}</span>}
        </div>
        <div className="creative-studio">
          <aside className="creative-setup">
            <h3>选择标题测试卖点</h3>
            <div className="creative-fields">
              {TRIAL_VARIANTS.map((label, index) => (
                <label key={label}>
                  {label} 版测试卖点
                  <select value={chosen[index]} onChange={(event) => changeHeadline(index === 0 ? 0 : 1, event.target.value)}>
                    <option value="">请选择已确认卖点</option>
                    {confirmed.map(({ id, text }) => <option key={id} value={id}>{text}</option>)}
                  </select>
                </label>
              ))}
            </div>
            {!selectionReady && <p className="creative-meta">请在商品资料中确认至少两个不同的卖点，再为两版各选一个。</p>}
            {confirmed.some(({ id }) => !chosen.includes(id)) && <div className="creative-benefits">
              <h3>共同正文可用卖点</h3>
              {confirmed.filter(({ id }) => !chosen.includes(id)).map(({ id, text }) => (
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
            </div>}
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
            <button className="button button-primary creative-generate" type="button" onClick={generate} disabled={busy || !selectionReady}>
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
                      {focused && <span className="creative-tag">{focusName(index)}</span>}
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
                      <button className="button button-secondary" type="button" onClick={() => exportImage(index)} disabled={!canvasReady || busy} aria-label={`下载 ${index === 0 ? "A" : "B"} 版广告 PNG`}>下载 PNG</button>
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
                {result.claims.length === 0 && <p className="creative-meta">当前文案暂无可定位的卖点依据。</p>}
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
            <p>{attribution}</p>
          </div>
          {result && <button className="button button-secondary" type="button" onClick={exportPlan} disabled={busy}>导出试投方案</button>}
        </div>
        {result ? (
          <>
            <div className="creative-plan">
              <dl>
                <div><dt>共同渠道</dt><dd>{result.plan.channel}</dd></div>
                <div><dt>共同受众</dt><dd>{result.plan.audience}</dd></div>
                <div><dt>渠道选择理由</dt><dd>{result.plan.reason}</dd></div>
                <div><dt>衡量指标</dt><dd>{result.plan.metrics.join("、")}</dd></div>
              </dl>
              <label className="creative-budget">
                每版相同预算（{currency}）
                <input type="number" inputMode="decimal" min="0" step="0.01" value={budgetInput} disabled={busy}
                  onChange={(event) => {
                    const budgetPerArm = event.target.value;
                    onSettingsChange((current) => ({ ...current, budgetPerArm }));
                  }} />
                <span className="creative-meta">两版总预算 {money(budgetTotal)}</span>
              </label>
              {focused && <p className="creative-meta creative-trial-controls">{trialControls}</p>}
            </div>
            {focused ? (
              <div className="creative-tracking">
                <div className="creative-tracking-arms">
                  {TRIAL_VARIANTS.map((label, index) => {
                    const arm = assessment.arms[label];
                    return (
                      <fieldset key={label} className="creative-trial-arm" disabled={busy}>
                        <legend>{label} 版回填</legend>
                        <p className="creative-meta">{focusName(index)}</p>
                        <div className="creative-tracking-inputs">
                          {trialFields.map(({ key, label: field }) => {
                            const spend = key === "spend";
                            const fieldLabel = spend ? `${field}（${currency}）` : field;
                            return (
                              <label key={key}>
                                {fieldLabel}
                                <input type="number" inputMode={spend ? "decimal" : "numeric"} min="0" step={spend ? "0.01" : "1"}
                                  aria-label={`${label} 版${fieldLabel}`} value={trial[label][key]}
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    onSettingsChange((current) => {
                                      const entries = current.trial ?? createTrialEntries();
                                      return { ...current, trial: { ...entries, [label]: { ...entries[label], [key]: value } } };
                                    });
                                  }} />
                              </label>
                            );
                          })}
                        </div>
                        <p className="creative-meta">每笔归因订单广告费 <strong>{money(arm.costPerOrder, "暂无可计算结果")}</strong></p>
                        {arm.exceedsAllowance && <p className="creative-alert">超过每笔订单可承受广告费。</p>}
                      </fieldset>
                    );
                  })}
                </div>
                <div className="creative-cac" aria-live="polite">
                  <h3>{recommendation}</h3>
                  <div>
                    <span>每笔订单可承受广告费</span>
                    <strong>{money(allowance, "待补每单成本与目标利润")}</strong>
                  </div>
                  <p className="creative-meta">{trialRule}</p>
                  <ul>{decisionNotes.map((note) => <li key={note}>{note}</li>)}</ul>
                </div>
              </div>
            ) : <p className="creative-callout">用已确认卖点重新生成两版广告，即可分别回填并比较效果。</p>}
          </>
        ) : <p className="creative-callout">生成两版广告后即可填写预算和试投结果。</p>}
        {hasLegacyTotals && <div className="creative-cac creative-legacy">
          <h3>此前记录的合计数据</h3>
          <div><span>花费</span><strong>{money(legacySpend)}</strong></div>
          <div><span>点击</span><strong>{numberValue(settings.clicks ?? "") ?? "待填写"}</strong></div>
          <div><span>归因订单</span><strong>{legacyOrders ?? "待填写"}</strong></div>
          <div><span>每笔归因订单广告费</span><strong>{money(legacyActual, "暂无可计算结果")}</strong></div>
        </div>}
      </section>
    </div>
  );
}
