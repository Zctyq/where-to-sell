"use client";

import { useState } from "react";
import type { Analysis, Market, Product } from "@/lib/types";
import { productTopic } from "@/lib/product-topic";
import type { DecisionNotes } from "@/lib/trial-review";
import QuoteReview, { type ReviewUpdate } from "./QuoteReview";
import TrialReview from "./TrialReview";
import SpareReview from "./SpareReview";
import "./decisions.css";

export interface DecisionProps {
  product: Product;
  notes: DecisionNotes;
  onNotes: (update: (notes: DecisionNotes) => DecisionNotes) => void;
  onReview: ReviewUpdate;
}

export default function DecisionTools({ product, notes, onNotes, onReview, analysis, market, preferred, saving, onEvidence }: DecisionProps & {
  analysis: Analysis; market: Market; preferred: string | null; saving: boolean; onEvidence: (id: string) => void;
}) {
  const [tab, setTab] = useState("quotes");
  const country = market.candidate.country;
  return <section className="decision-tools" aria-label="试卖决策工具">
    <div className="decision-tabs" role="group" aria-label="选择决策工具">{[["quotes", "核查关键报价"], ["trials", "试卖后补货"], ["spares", "备件方案算账"]].map(([id, name]) =>
      <button key={id} type="button" aria-pressed={tab === id} aria-controls="decision-content" onClick={() => setTab(id)}>{name}</button>)}</div>
    <div id="decision-content" className="decision-content">
      {tab === "quotes" && <QuoteReview analysis={analysis} specs={product.confirmedSpecs ?? []} update={onReview} saving={saving} openEvidence={onEvidence} />}
      {tab === "trials" && <TrialReview analysis={analysis} rounds={notes.rounds ?? []} preferred={preferred}
        onRounds={(update) => onNotes((n) => ({ ...n, rounds: update(n.rounds ?? []) }))} />}
      {tab === "spares" && <SpareReview key={country} market={market} productName={product.name} petFountain={productTopic(product) === "pet-water"} demo={analysis.mode === "demo"}
        value={notes.spares?.[country]} onEvidence={onEvidence} onChange={(patch) => onNotes((n) => {
          const old = n.spares?.[country];
          const prior = old?.currency === market.costs.currency ? old : { currency: market.costs.currency };
          return { ...n, spares: { ...n.spares, [country]: { ...prior, ...patch } } };
        })} />}
    </div>
  </section>;
}
