"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import ProductStep from "./ProductStep";
import brand from "@/lib/brand.json";
import MarketStep, { evidenceModeLabel, shippingSummary, type EvidenceSaveStatus } from "./MarketStep";
import { samples, demoAnalyze, demoPropose } from "@/lib/demo";
import { withReviewedSnapshot } from "@/lib/live/reviewed-snapshot";
import { applyQuoteCaveats, quoteKey } from "@/lib/quote-review";
import type { DecisionNotes } from "@/lib/trial-review";
import type { ReviewUpdate } from "./QuoteReview";
import { amount, externalUrl, isZhihuCommunity, searchSourceLabel } from "@/lib/format";
import { loadPlan, savePlan } from "@/lib/local-plan";
import type { Analysis, AnalyzeRequest, Costs, Evidence, Finding, Product, Proposal, Sample } from "@/lib/types";

type Step = 0 | 1;
type Detail = { type: "finding"; title: string; finding: Finding }
  | { type: "evidence"; id: string };

interface Plan {
  step: Step;
  started?: true;
  product: Product;
  image: string;
  proposal: Proposal | null;
  analysis: Analysis | null;
  countries: string[];
  forceManual: boolean;
  comparisonCountry?: string;
  actualAdCosts?: Record<string, number | null>;
  notes?: DecisionNotes;
}

type StoredPlan = Omit<Plan, "step"> & { step: Step | 2; country?: string };
type SavedPlan = StoredPlan & { previousPlan?: StoredPlan | null };

function restorePlan(saved: StoredPlan): Plan {
  // Earlier drafts stored the selected market and the old final step separately.
  const { country, ...plan } = saved;
  return {
    ...plan,
    analysis: plan.analysis ? applyQuoteCaveats(plan.analysis, plan.product) : null,
    step: plan.step === 2 ? 1 : plan.step,
    comparisonCountry: plan.step === 2 ? country || plan.comparisonCountry : plan.comparisonCountry || country,
  };
}

const emptyProduct: Product = { name: "", use: "", benefits: [], planned: [], changes: [], price: null, cost: null, currency: "USD", answers: {} };
const initialPlan: Plan = { step: 0, product: emptyProduct, image: "", proposal: null, analysis: null, countries: [], forceManual: false };
const steps = [
  { name: "准备商品", hint: "填写名称和卖点" },
  { name: "比较市场", hint: "看需求、报价和利润" },
] as const;
function readActiveStep(stepStorageKey: string): Step | undefined {
  try {
    const value = sessionStorage.getItem(stepStorageKey);
    if (value === "0") return 0;
    if (value === "1" || value === "2") return 1;
  } catch {
    // The saved plan still provides a step if tab storage is unavailable.
  }
}

function rememberActiveStep(step: Step, stepStorageKey: string) {
  try {
    sessionStorage.setItem(stepStorageKey, String(step));
  } catch {
    // Navigation still works when the browser restricts storage.
  }
}

function StepEmpty({ id, title, message, action, onAction }: {
  id: string; title: string; message: string; action: string; onAction: () => void;
}) {
  return <section className="work-panel step-empty" aria-labelledby={id}>
    <div className="panel-heading"><div><h2 id={id} tabIndex={-1}>{title}</h2><p>{message}</p></div></div>
    <button className="button button-primary" type="button" onClick={onAction}>{action}</button>
  </section>;
}

async function analyze<T>(request: AnalyzeRequest, signal: AbortSignal): Promise<T> {
  const response = await fetch("/api/analyze", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request), signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? "市场服务暂不可用，请重试。");
  return data as T;
}

function tidyProduct(product: Product): Product {
  const unique = new Map(product.benefits.filter((benefit) => benefit.text.trim()).map((benefit) => [benefit.text.trim(), benefit.id]));
  return {
    ...product, name: product.name.trim(), use: product.use.trim(),
    supplierText: product.supplierText?.trim(),
    confirmedSpecs: [...new Set((product.confirmedSpecs ?? []).map((value) => value.trim()).filter(Boolean))],
    benefits: [...unique].map(([text, id]) => ({ id, text })),
    planned: [...new Set(product.planned.map((value) => value.trim()).filter(Boolean))],
  };
}

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("图片读取失败"));
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.readAsDataURL(file);
  });
}

function DetailDialog({ onClose, onBack, canGoBack, children }: {
  onClose: () => void; onBack: () => void; canGoBack: boolean; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return <dialog ref={dialog} className="detail-dialog" aria-labelledby="detail-title" onCancel={onClose} onClick={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <div className="detail-inner">
      <div className="detail-top"><span>研究依据</span><button type="button" aria-label="关闭详情" onClick={onClose}>×</button></div>
      {children}
      <div className="form-actions">{canGoBack && <button type="button" className="button button-secondary" onClick={onBack}>返回上一条</button>}<button type="button" className="button button-primary" onClick={onClose}>完成查看</button></div>
    </div>
  </dialog>;
}

export default function Workbench({ account }: { account: string }) {
  const stepStorageKey = account === "welcome" ? "where-to-sell:workbench-step" : `where-to-sell:workbench-step:${account}`;
  const [plan, setPlan] = useState<Plan>(initialPlan);
  const [previousPlan, setPreviousPlan] = useState<Plan | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<{ phase: "propose" | "research"; message: string } | null>(null);
  const [uploadNotice, setUploadNotice] = useState("");
  const [storageNotice, setStorageNotice] = useState("");
  const [evidenceSave, setEvidenceSave] = useState<EvidenceSaveStatus | null>(null);
  const [details, setDetails] = useState<Detail[]>([]);
  const pending = useRef<AbortController | null>(null);
  const savingEvidence = useRef(false);
  const autosaveTimer = useRef<number | undefined>(undefined);
  const lastSavedDraft = useRef<{ plan: Plan; previousPlan: Plan | null } | null>(null);
  const uploadCount = useRef(0);
  const heading = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const focusNextStage = useRef(false);
  const navigationIntent = useRef(0);
  const marketsReady = Boolean(plan.analysis?.markets.length);
  const evidenceSaving = evidenceSave?.state === "saving";
  const inspectMarket = useCallback((comparisonCountry: string) => {
    setPlan((current) => current.comparisonCountry === comparisonCountry ? current : { ...current, comparisonCountry });
  }, []);

  useEffect(() => {
    let alive = true;
    const activeStep = readActiveStep(stepStorageKey);
    loadPlan<SavedPlan>(account).then((saved) => {
      if (!alive) return;
      if (!saved?.product) {
        if (activeStep) setPlan({ ...initialPlan, step: activeStep });
        return;
      }
      // Recover drafts written before the start screen was introduced.
      const { previousPlan: savedPreviousPlan, ...storedPlan } = saved;
      const currentPlan = restorePlan(storedPlan);
      const { product } = currentPlan;
      const hasDraft = Boolean(saved.image || saved.proposal || saved.analysis || product.sampleId
        || product.name || product.use || product.benefits.length || product.planned.length || product.changes.length
        || product.price !== null || product.cost !== null || product.currency !== emptyProduct.currency
        || Object.keys(product.answers).length);
      setPlan({ ...currentPlan, step: activeStep ?? currentPlan.step, started: currentPlan.started || (hasDraft ? true : undefined) });
      setPreviousPlan(savedPreviousPlan ? { ...restorePlan(savedPreviousPlan), started: true } : null);
    })
      .catch(() => {
        if (!alive) return;
        if (activeStep) setPlan({ ...initialPlan, step: activeStep });
        setStorageNotice("当前浏览器禁止保存方案。本次仍可使用工作台。");
      })
      .finally(() => { if (alive) setReady(true); });
    return () => { alive = false; pending.current?.abort(); };
  }, [account, stepStorageKey]);

  useEffect(() => {
    if (ready) rememberActiveStep(plan.step, stepStorageKey);
  }, [plan.step, ready, stepStorageKey]);

  useEffect(() => {
    if (!ready || !plan.started || evidenceSave?.state === "saving") return;
    if (lastSavedDraft.current?.plan === plan && lastSavedDraft.current.previousPlan === previousPlan) return;
    const timer = window.setTimeout(() => {
      if (savingEvidence.current) return;
      savePlan({ ...plan, previousPlan }, undefined, account).then(() => {
        lastSavedDraft.current = { plan, previousPlan };
        setStorageNotice("");
        if (evidenceSave?.state === "session") setEvidenceSave((current) =>
          current === evidenceSave ? { ...current, state: "saved" } : current);
      }).catch(() => setStorageNotice("方案暂时无法保存到此浏览器。"));
    }, 160);
    autosaveTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [plan, previousPlan, ready, evidenceSave, account]);

  const saveEvidence = async (country: string, update: (current: Plan) => Plan) => {
    if (savingEvidence.current) return false;
    const next = update(plan);
    if (next === plan) return false;
    savingEvidence.current = true;
    window.clearTimeout(autosaveTimer.current);
    setEvidenceSave({ country, state: "saving" });
    let state: EvidenceSaveStatus["state"] = "saved";
    try {
      await savePlan({ ...next, previousPlan }, { durability: "strict" }, account);
      lastSavedDraft.current = { plan: next, previousPlan };
      setStorageNotice("");
    } catch {
      state = "session";
    }
    // Apply to the latest draft so inputs and image reads completed during the write are retained.
    setPlan((current) => current === plan ? next : update(current));
    savingEvidence.current = false;
    setEvidenceSave({ country, state });
    return true;
  };

  function focusStage() {
    stage.current?.querySelector<HTMLElement>("h1, h2")?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ behavior: "instant", block: "start" });
  }

  useEffect(() => {
    if (!ready || !focusNextStage.current) return;
    focusNextStage.current = false;
    focusStage();
  }, [plan.step, plan.started, marketsReady, ready]);

  const goTo = (step: Step) => {
    if (!ready) return;
    navigationIntent.current++;
    rememberActiveStep(step, stepStorageKey);
    if (step === plan.step) {
      focusStage();
      return;
    }
    // Leaving an explicit re-run with existing results keeps the current plan available.
    if (plan.analysis && pending.current && plan.step === 0) {
      pending.current.abort();
      pending.current = null;
      setBusy("");
    }
    focusNextStage.current = true;
    setPlan((current) => ({ ...current, step }));
  };
  const begin = (phase: string) => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(phase);
    setError(null);
    return controller;
  };
  const end = (controller: AbortController) => {
    if (pending.current === controller) {
      pending.current = null;
      setBusy("");
    }
  };
  const changeImage = async (file: File | null) => {
    const id = ++uploadCount.current;
    setUploadNotice("");
    const replaceImage = (image: string) => setPlan((current) => current.image === image ? current : { ...current, image });
    if (!file) {
      replaceImage("");
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif"].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setUploadNotice("请选用受支持的图片格式，文件需小于或等于 10 MB。");
      return;
    }
    try {
      const image = await readImage(file);
      const preview = new Image();
      preview.src = image;
      await preview.decode();
      if (uploadCount.current === id) replaceImage(image);
    } catch {
      if (uploadCount.current === id) setUploadNotice("无法打开这张商品图片，请更换原图。");
    }
  };

  const changeProduct = (next: Product, update: "profile" | "numbers" | "answer" | "planned") => {
    setError(null);
    setPlan((current) => {
      if (update === "numbers") {
        const old = current.product;
        const analysis = current.analysis && { ...current.analysis, markets: current.analysis.markets.map((market) => {
          const { costs, checkoutPrice } = market;
          const newCurrency = next.currency.length === 3 && next.currency !== old.currency;
          if (newCurrency || (old.currency.length !== 3 && next.currency.length === 3)) return {
            ...market, checkoutPrice: next.price,
            costs: { currency: next.currency, revenue: next.price, product: next.cost, fulfillment: null, fees: null, returns: null, profit: null },
          };
          if (costs.currency !== next.currency) return market;
          return {
            ...market, checkoutPrice: checkoutPrice === old.price ? next.price : checkoutPrice,
            costs: { ...costs, revenue: costs.revenue === old.price ? next.price : costs.revenue, product: costs.product === old.cost ? next.cost : costs.product },
          };
        }) };
        const changedCurrency = next.currency.length === 3 && next.currency !== old.currency;
        return { ...current, product: next, analysis,
          actualAdCosts: changedCurrency ? {} : current.actualAdCosts };
      }
      const renamedSample = current.product.sampleId && next.name !== current.product.name;
      const fixture = renamedSample ? samples.find((sample) => sample.id === current.product.sampleId)?.product : undefined;
      const changedSpecs = next.name !== current.product.name || next.supplierText !== current.product.supplierText;
      const changed = fixture ? {
        ...next,
        supplierText: undefined, confirmedSpecs: [],
        sampleId: undefined,
        use: next.use === fixture.use ? "" : next.use,
        benefits: JSON.stringify(next.benefits) === JSON.stringify(fixture.benefits) ? [] : next.benefits,
        planned: JSON.stringify(next.planned) === JSON.stringify(fixture.planned) ? [] : next.planned,
        changes: JSON.stringify(next.changes) === JSON.stringify(fixture.changes) ? [] : next.changes,
        price: next.price === fixture.price ? null : next.price,
        cost: next.cost === fixture.cost ? null : next.cost,
        answers: {},
      } : update === "profile" ? { ...next, confirmedSpecs: changedSpecs ? [] : next.confirmedSpecs, answers: {} } : next;
      return { ...current, product: changed, notes: next.name !== current.product.name ? undefined : current.notes, ...(renamedSample ? { forceManual: false } : {}),
        ...(renamedSample && current.image.startsWith("/sample-") ? { image: "" } : {}),
        proposal: update === "profile" ? null : current.proposal, analysis: null, comparisonCountry: undefined, actualAdCosts: {} };
    });
  };

  const selectSample = (sample: Sample, preview = false) => {
    pending.current?.abort();
    uploadCount.current++;
    setUploadNotice("");
    setError(null);
    setEvidenceSave(null);
    setPlan({ ...initialPlan, started: true, product: sample.product, image: sample.image, forceManual: preview });
  };

  const newProduct = () => {
    if (savingEvidence.current) return;
    pending.current?.abort();
    uploadCount.current++;
    setUploadNotice("");
    setError(null);
    setEvidenceSave(null);
    setDetails([]);
    setPreviousPlan(plan);
    setPlan({ ...initialPlan, started: true, countries: plan.countries });
    requestAnimationFrame(() => document.getElementById("product-name")?.focus());
  };

  const restorePrevious = () => {
    if (savingEvidence.current) return;
    if (!previousPlan) return;
    pending.current?.abort();
    uploadCount.current++;
    setUploadNotice("");
    setError(null);
    setEvidenceSave(null);
    setDetails([]);
    setPreviousPlan(plan);
    focusNextStage.current = true;
    setPlan({ ...previousPlan, started: true });
  };

  const propose = async (countries: string[] = [], forceManual = Boolean(plan.product.sampleId) && plan.forceManual && !countries.length) => {
    const product = tidyProduct(plan.product);
    if (!product.name || !/^[A-Z]{3}$/.test(product.currency)) {
      setError({ phase: "propose", message: "请填写商品名称和三字母币种，例如 USD。" });
      return;
    }
    const controller = begin("propose");
    const intent = navigationIntent.current;
    try {
      const proposal = await analyze<Proposal>({ product, countries, phase: "propose", forceManual }, controller.signal);
      if (!controller.signal.aborted) {
        setPlan((current) => ({ ...current, proposal, countries, forceManual, product, analysis: null,
          comparisonCountry: undefined, actualAdCosts: {} }));
        requestAnimationFrame(() => {
          if (intent !== navigationIntent.current || controller.signal.aborted) return;
          const panel = document.getElementById("candidate-plan");
          panel?.querySelector("h2")?.focus({ preventScroll: true });
          panel?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
        });
      }
    } catch (err) {
      if (!controller.signal.aborted) setError({ phase: "propose", message: (err as Error).message });
    } finally {
      end(controller);
    }
  };

  const research = async (forceManual = plan.forceManual) => {
    if (!plan.proposal) return;
    const product = tidyProduct(plan.product);
    product.answers = Object.fromEntries(plan.proposal.questions.map((question) => [question.id, product.answers[question.id]?.trim() || "未知"]));
    const controller = begin("research");
    const intent = navigationIntent.current;
    try {
      const analysis = await analyze<Analysis>({ product, countries: plan.countries, proposal: plan.proposal, phase: "research", forceManual }, controller.signal);
      if (!controller.signal.aborted) {
        const marketEmpty = document.getElementById("market-empty-title")?.closest("section");
        const followResearch = intent === navigationIntent.current;
        focusNextStage.current ||= followResearch || Boolean(marketEmpty?.contains(document.activeElement));
        setEvidenceSave(null);
        setPlan((current) => ({ ...current, step: followResearch ? 1 : current.step, product, analysis, forceManual,
          comparisonCountry: undefined, actualAdCosts: {} }));
      }
    } catch (err) {
      if (!controller.signal.aborted) setError({ phase: "research", message: (err as Error).message });
    } finally {
      end(controller);
    }
  };

  const updateCosts = (country: string, patch: Partial<Costs>, checkoutPrice?: number | null) => {
    setPlan((current) => {
      if (!current.analysis) return current;
      const currencyChanged = patch.currency !== undefined;
      const markets = current.analysis.markets.map((market) => market.candidate.country !== country ? market : {
        ...market,
        costs: patch.currency ? {
          currency: patch.currency, revenue: null, product: null, fulfillment: null, fees: null, returns: null, profit: null,
        } : { ...market.costs, ...patch },
        checkoutPrice: currencyChanged ? null : checkoutPrice === undefined ? market.checkoutPrice : checkoutPrice,
      });
      const actualAdCosts = { ...current.actualAdCosts };
      if (currencyChanged) delete actualAdCosts[country];
      return { ...current, actualAdCosts, analysis: { ...current.analysis, markets } };
    });
  };

  const addEvidence = (evidence: Evidence) => saveEvidence(evidence.country, (current) => {
    if (!current.analysis) return current;
    const markets = current.analysis.markets.map((market) => {
      if (market.candidate.country !== evidence.country || evidence.kind === "price") return market;
      if (evidence.kind === "demand" && isZhihuCommunity(evidence)) return market;
      const field = evidence.kind === "demand" ? "demand" : "obstacle";
      const finding = market[field];
      const existing = current.analysis!.evidence.filter((item) => finding.evidenceIds.includes(item.id) && item.country === evidence.country);
      if (existing.length && (field === "obstacle" || existing.some((item) => item.kind === "demand" && !isZhihuCommunity(item)))) return market;
      return { ...market, [field]: {
        text: `用户填报 · ${evidence.quote}`,
        evidenceIds: [evidence.id],
      } };
    });
    return { ...current, analysis: { ...current.analysis, markets, evidence: [...current.analysis.evidence, evidence] } };
  });

  const updateQuotes = (country: string, quotes: Evidence[]) => saveEvidence(country, (current) => {
    if (!current.analysis) return current;
    const updates = new Map(quotes.map(({ id, price }) => [id, price]));
    const evidence = current.analysis.evidence.map((item) => {
      const price = updates.get(item.id);
      return price && item.country === country && item.kind === "price" ? { ...item, price } : item;
    });
    return { ...current, analysis: { ...current.analysis, evidence } };
  });

  const reviewQuote: ReviewUpdate = (original, patch) => saveEvidence(original.country, (current) => {
    const analysis = current.analysis;
    if (!analysis) return current;
    const row = analysis.evidence.find((e) => e.id === original.id && e.country === original.country);
    if (!row?.price || quoteKey(row) !== quoteKey(original)) return current;
    return { ...current, analysis: { ...analysis, evidence: analysis.evidence.map((e) => e === row ? { ...e, price: { ...row.price!, ...patch } } : e) } };
  });

  const openFountainCase = () => {
    if (savingEvidence.current || pending.current) return;
    if (plan.started && plan.product.name.trim()) setPreviousPlan(plan);
    setEvidenceSave(null);
    setDetails([]);
    const product: Product = { ...emptyProduct, name: "宠物饮水器", currency: "EUR", changes: ["包装与说明", "配件"] };
    const countries = ["DE", "US"];
    const proposal = demoPropose(product, countries);
    const analysis = withReviewedSnapshot(demoAnalyze(product, countries, proposal), product);
    focusNextStage.current = true;
    setPlan({ ...initialPlan, started: true, step: 1, forceManual: true, product, proposal, analysis, countries, comparisonCountry: "DE" });
  };

  const currentEvidence = plan.analysis?.evidence ?? [];
  const detail = details.at(-1);
  const showEvidence = (id: string) => setDetails((current) => [...current, { type: "evidence", id }]);
  const evidenceItems = (ids: string[]) => {
    const sources = ids.flatMap((id) => currentEvidence.find((item) => item.id === id) ?? []);
    if (!sources.length) return <p className="notice notice-info">待验证假设 · 暂无对应市场证据。</p>;
    return <div className="detail-sources">{sources.map((item) => <button type="button" key={item.id} className="source-row" onClick={() => showEvidence(item.id)}>
      <b>{item.id}</b><span>{item.title}</span><span className={`badge mode-${item.mode}`}>{evidenceModeLabel(item)}</span>
    </button>)}</div>;
  };

  return <>
    <a className="skip-link" href="#main-content">跳到工作台内容</a>
    <header className="site-header"><div className="site-header-inner">
      <div className="wordmark">
        <img className="brand-icon" src={brand.icon} width="37" height="37" alt="" />
        <img className="brand-wordmark" src={brand.wordmark} width="112" height="24" alt={brand.name} />
      </div>
      <span className="header-caption">出海试卖工作台</span>
      <form className="header-logout" method="post" action="/api/session/logout">
        <button className="header-exit" type="submit">退出登录</button>
      </form>
    </div></header>
    <main className="workbench" id="main-content" tabIndex={-1} aria-label="出海试卖工作台">
      <div ref={heading} className="step-anchor">
        {(plan.started || plan.step !== 0) && <h1 className="visually-hidden">出海试卖工作台</h1>}
        <nav className="step-tabs" aria-label="工作台步骤">
          {steps.map((step, index) => {
            const complete = plan.step > index && Boolean(plan.proposal || marketsReady);
            return <button type="button" key={step.name}
              className={`step-tab ${plan.step === index ? "is-current" : ""} ${complete ? "is-past" : ""}`}
              aria-current={plan.step === index ? "step" : undefined}
              disabled={!ready}
              onClick={() => goTo(index as Step)}>
              <span className="step-number" aria-hidden="true">{complete ? "✓" : String(index + 1).padStart(2, "0")}</span>
              <span><strong>{step.name}</strong><small>{step.hint}</small></span>
            </button>;
          })}
        </nav>
        {storageNotice && <p className="notice notice-info" role="status">{storageNotice}</p>}
        {uploadNotice && <p className="notice notice-error" role="alert">{uploadNotice}</p>}
        {plan.step !== 0 && busy && <p className="notice notice-info" role="status">
          {busy === "research" ? "正在查找市场报价和需求依据…" : "正在寻找候选市场…"}
        </p>}
        {plan.step !== 1 && evidenceSaving && <p className="notice notice-info" role="status">正在保存市场证据到此浏览器，保存后即可继续编辑。</p>}
        {plan.step !== 1 && evidenceSave?.state === "session" && <p className="notice notice-error" role="status">市场证据暂未保存到浏览器，刷新后可能丢失。</p>}
        {ready && previousPlan && <button type="button" className="button button-secondary previous-product" disabled={Boolean(busy) || evidenceSave?.state === "saving"} onClick={restorePrevious}>切换到「{previousPlan.product.name.trim() || "未命名商品"}」</button>}
        {!ready && <p className="opening-workbench" role="status">正在打开工作台…</p>}
        {ready && <div className="step-content" key={plan.step} ref={stage}>
          {plan.step === 0 && (plan.started ? <fieldset className="step-edit-fields" disabled={evidenceSaving}>
            <ProductStep product={plan.product} image={plan.image} samples={samples} proposal={plan.proposal} demoPreview={Boolean(plan.product.sampleId) && plan.forceManual}
              countries={plan.countries} busy={busy} error={error} onProduct={changeProduct} onSample={selectSample} onImage={changeImage} onPropose={propose} onResearch={research} />
          </fieldset> : <section className="start-screen" aria-labelledby="workbench-title">
            <div className="start-content">
              <h1 id="workbench-title" tabIndex={-1}>你的商品<br />适合在哪试卖？</h1>
              <p className="start-summary">比较当地需求、含运报价和每单利润，决定先去哪个市场试卖。</p>
              <div className="start-actions">
                <div className="start-action">
                  <button type="button" className="button button-primary" aria-describedby="sample-start-hint" onClick={() => {
                    focusNextStage.current = true;
                    selectSample(samples[0], true);
                  }}><span className="start-play" aria-hidden="true" />试用样例</button>
                  <p id="sample-start-hint">用便携风扇和演示数据走一遍流程</p>
                </div>
                <div className="start-action">
                  <button type="button" className="button button-secondary" aria-describedby="product-start-hint" onClick={() => {
                    focusNextStage.current = true;
                    setPlan((current) => ({ ...current, started: true }));
                  }}><span className="start-plus" aria-hidden="true">＋</span>输入自己的商品</button>
                  <p id="product-start-hint">先填名称，其他信息可稍后补</p>
                </div>
              </div>
              <button type="button" className="text-button case-entry" onClick={openFountainCase}>打开德国饮水器报价核查案例</button>
            </div>
            <figure className="start-visual">
              <img src={samples[0].image} width="1080" height="1080" alt="" fetchPriority="high" />
              <figcaption>样例商品<span>{samples[0].label}</span></figcaption>
            </figure>
          </section>)}
          {plan.step === 1 && (marketsReady && plan.analysis
            ? <MarketStep product={plan.product} notes={plan.notes ?? {}} onNotes={(update) => setPlan((current) => ({ ...current, notes: update(current.notes ?? {}) }))}
                onReview={reviewQuote} analysis={plan.analysis} productName={plan.product.name} onNewProduct={newProduct}
                comparisonCountry={plan.comparisonCountry} actualAdCosts={plan.actualAdCosts ?? {}}
                onInspect={inspectMarket}
                onActualAdCost={(country, actual) => setPlan((current) => ({ ...current, actualAdCosts: { ...current.actualAdCosts, [country]: actual } }))}
                onCosts={updateCosts} onAddEvidence={addEvidence} onUpdateQuotes={updateQuotes} evidenceSave={evidenceSave}
                onEvidence={showEvidence} onFinding={(title, finding) => setDetails([{ type: "finding", title, finding }])} onBack={() => goTo(0)} />
            : <StepEmpty id="market-empty-title" title="比较市场"
                message={busy === "research" ? "调研结果就绪后，这里会显示各市场的报价和需求依据。" : plan.proposal
                  ? "已有候选市场。回到准备商品，点击「查看市场比较」开始调研。"
                  : "先准备商品并开始调研，就能在这里比较当地报价和需求依据。"}
                action="返回准备商品" onAction={() => goTo(0)} />)}
        </div>}
        {ready && plan.started && !busy && !(plan.product.name === "宠物饮水器" && plan.analysis?.mode === "manual" && plan.comparisonCountry === "DE") &&
          <button type="button" disabled={evidenceSaving} className="text-button case-entry" onClick={openFountainCase}>打开德国饮水器报价核查案例</button>}
      </div>
    </main>
    <footer className="site-footer"><strong>{brand.name}</strong><span>商品方案保存在当前浏览器。</span></footer>
    {ready && <datalist id="currency-codes">{Intl.supportedValuesOf("currency").map((currency) => <option key={currency} value={currency} />)}</datalist>}
    {detail && <DetailDialog onClose={() => setDetails([])} canGoBack={details.length > 1} onBack={() => setDetails((current) => current.slice(0, -1))}>
      {detail.type === "finding" && <><h2 id="detail-title">{detail.title}</h2><p>{detail.finding.text}</p>{evidenceItems(detail.finding.evidenceIds)}</>}
      {detail.type === "evidence" && (() => {
        const item = currentEvidence.find((evidence) => evidence.id === detail.id);
        if (!item) return <h2 id="detail-title">证据已更新</h2>;
        const url = externalUrl(item.url);
        const shippingUrl = externalUrl(item.price?.shippingUrl ?? "");
        return <><h2 id="detail-title">{item.title}</h2><div className="evidence-row"><span className={`badge mode-${item.mode}`}>{evidenceModeLabel(item)}</span><span className="badge">{item.id}</span></div>
          <blockquote className="detail-quote">{item.quote}</blockquote>
          <dl className="detail-data">
            {item.source && <><dt>资料来源</dt><dd>{searchSourceLabel[item.source]}</dd></>}
            {isZhihuCommunity(item) && <><dt>资料类型</dt><dd>知乎社区经验 · 适用范围以原文为准</dd></>}
            <dt>适用市场</dt><dd>{plan.analysis?.candidates.find((entry) => entry.country === item.country)?.name ?? item.country}</dd>
            {item.marketScope && <><dt>市场依据</dt><dd>{item.marketScope}</dd></>}
            {item.sourceNote && <><dt>原文定位</dt><dd>{item.sourceNote}</dd></>}
            <dt>可比商品</dt><dd>{item.product}</dd><dt>采集日期</dt><dd><time dateTime={item.date}>{item.date}</time></dd>
            {item.price && <><dt>原始报价</dt><dd>{amount(item.price.amount, item.price.currency)}</dd><dt>运费口径</dt><dd>{shippingSummary(item.price)}</dd>
              {item.price.shippingNote && <><dt>配送说明</dt><dd>{item.price.shippingNote}</dd></>}
              {shippingUrl && <><dt>配送规则</dt><dd><a href={shippingUrl} target="_blank" rel="noreferrer">打开原文</a></dd></>}
              {item.price.fx && <><dt>汇率</dt><dd>1 {item.price.currency} = {item.price.fx.rate} {item.price.fx.toCurrency} · <time dateTime={item.price.fx.date}>{item.price.fx.date}</time>{item.price.fx.source === "manual" && " · 用户填报"}</dd></>}</>}
          </dl>
          {url && <p><a className="source-url" href={url} target="_blank" rel="noreferrer">打开来源网页</a></p>}
        </>;
      })()}
    </DetailDialog>}
  </>;
}
