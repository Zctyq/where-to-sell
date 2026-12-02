"use client";

import { useRef, useState, type FormEvent } from "react";
import { numberValue } from "@/lib/format";
import type { Evidence, EvidencePrice } from "@/lib/types";

type ExchangeRate = NonNullable<EvidencePrice["fx"]>;

export function readQuoteExchange(form: FormData, toCurrency: string): ExchangeRate | "invalid" | undefined {
  const value = String(form.get("rate") ?? "");
  const date = String(form.get("fxDate") ?? "");
  if (!value && !date) return undefined;
  const rate = numberValue(value);
  if (rate === null || rate === 0 || !date) return "invalid";
  return { rate, date, toCurrency, source: "manual" };
}

export function QuoteExchangeFields({ fromCurrency, toCurrency, existing, required = false }: {
  fromCurrency: string; toCurrency: string; existing?: ExchangeRate; required?: boolean;
}) {
  const rate = useRef<HTMLInputElement>(null);
  const date = useRef<HTMLInputElement>(null);
  const remove = () => {
    if (rate.current && date.current) {
      rate.current.value = "";
      date.current.value = "";
      rate.current.focus();
    }
  };
  return <>
    <div className="field-line quote-exchange-fields">
      <label>1 {fromCurrency} 兑换 {toCurrency}<input ref={rate} name="rate" type="number" inputMode="decimal" min="0" step="any"
        required={required} defaultValue={existing?.rate} /></label>
      <label>换算日期<input ref={date} name="fxDate" type="date" required={required} defaultValue={existing?.date} /></label>
    </div>
    {existing && <button className="text-button quote-remove-rate" type="button" onClick={remove}>移除汇率</button>}
  </>;
}

export function QuoteExchangeEntry({ fromCurrency, toCurrency, quotes, saving, onSave }: {
  fromCurrency: string; toCurrency: string; quotes: Array<Evidence & { price: EvidencePrice }>;
  saving: boolean; onSave: (quotes: Evidence[]) => Promise<boolean>;
}) {
  const [error, setError] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const fx = readQuoteExchange(new FormData(event.currentTarget), toCurrency);
    if (!fx || fx === "invalid") return setError(true);
    setError(false);
    void onSave(quotes.map((quote) => ({ ...quote, price: { ...quote.price, fx } })));
  };
  return <div className="quote-exchange-entry">
    <p>{quotes.length} 条报价已确认含运价，缺少 {fromCurrency} → {toCurrency} 的带日期汇率，暂未计入比较。</p>
    <details>
      <summary>补填 {fromCurrency} → {toCurrency} 汇率</summary>
      <form onSubmit={submit} aria-busy={saving}><fieldset className="manual-form quote-exchange-form evidence-form-fields" disabled={saving}>
        <QuoteExchangeFields fromCurrency={fromCurrency} toCurrency={toCurrency} required />
        {error && <p className="field-note" role="alert">请填写大于 0 的汇率和汇率日期。</p>}
        <button className="button button-primary" type="submit">{saving ? "正在保存…" : "保存汇率并重算"}</button>
      </fieldset></form>
    </details>
  </div>;
}
