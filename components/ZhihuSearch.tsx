"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { externalUrl, isZhihuCommunity, searchSourceLabel } from "@/lib/format";
import type { Candidate, SearchSource } from "@/lib/types";

export interface ZhihuResult {
  title: string;
  url: string;
  content: string;
  source: Extract<SearchSource, "zhihu-web" | "zhihu-community">;
  date: string;
}

interface Props {
  candidate: Candidate;
  onSelect?: (result: ZhihuResult) => void;
  initialQuery?: string;
  initialScope?: Scope;
  regionId?: string;
}

type Scope = "web" | "community";

function readResults(data: unknown): ZhihuResult[] {
  if (typeof data !== "object" || !data || !("results" in data) || !("date" in data) ||
    !Array.isArray(data.results) || typeof data.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
    throw new Error("知乎检索返回的结果无法读取，请重试。");
  }
  const date = data.date;
  const seen = new Set<string>();
  return data.results.flatMap((row): ZhihuResult[] => {
    if (!row || typeof row.title !== "string" || typeof row.url !== "string" || typeof row.content !== "string" ||
      (row.source !== "zhihu-web" && row.source !== "zhihu-community")) return [];
    const url = externalUrl(row.url);
    if (!url || seen.has(url) || !row.title.trim() || !row.content.trim()) return [];
    seen.add(url);
    return [{ title: row.title.trim(), url, content: row.content.trim(), source: row.source, date }];
  });
}

export default function ZhihuSearch({ candidate, onSelect, initialQuery, initialScope = "web", regionId }: Props) {
  const [scope, setScope] = useState<Scope>(initialScope);
  const [query, setQuery] = useState((initialQuery ?? candidate.queryTerms[0] ?? "").slice(0, 240));
  const [state, setState] = useState<{ results?: ZhihuResult[]; error?: string }>({});
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setState({ error: "请输入检索词。" });
      return;
    }
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setState({});
    try {
      const response = await fetch("/api/zhihu/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country: candidate.country, query: trimmed, scope }),
        signal: request.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const fallback = response.status === 503
          ? "当前实例尚未配置知乎检索凭据。你仍可手填证据。"
          : "知乎检索暂不可用，请重试。";
        throw new Error(typeof data?.error === "string" ? data.error : fallback);
      }
      if (!request.signal.aborted) setState({ results: readResults(data) });
    } catch (failure) {
      if (request.signal.aborted) return;
      setState({ error: failure instanceof Error && failure.message !== "Failed to fetch"
        ? failure.message : "无法连接知乎检索服务，请重试。" });
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return <div className="zhihu-search" id={regionId ?? `zhihu-search-${candidate.country}`}>
    <form className="manual-form zhihu-search-form" onSubmit={search} aria-label={`${candidate.name} 知乎检索`}>
      <h4>知乎检索</h4>
      <label>检索范围
        <select value={scope} disabled={busy} onChange={(event) => { setScope(event.target.value as Scope); setState({}); }}>
          <option value="web">知乎全网搜索</option>
          <option value="community">知乎社区</option>
        </select>
      </label>
      <label>检索词
        <input value={query} required maxLength={240} disabled={busy} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {scope === "community" && <p className="field-note">社区帖子用于补充卖家经验。价格和当地需求请核对零售商或当地资料。</p>}
      <button type="submit" className="button button-secondary" disabled={busy}>{busy ? "正在检索…" : "查询知乎"}</button>
      {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
    </form>
    {state.results?.length === 0 && <p className="notice notice-info" role="status">这次没有可用结果，请尝试当地商品名或调整关键词。</p>}
    {state.results && state.results.length > 0 && <ul className="zhihu-results" aria-label="知乎检索结果">
      {state.results.map((result) => <li key={result.url} className="zhihu-result">
        <span className="badge">{isZhihuCommunity(result) ? "知乎社区 · 卖家经验" : searchSourceLabel[result.source]}</span>
        <a href={result.url} target="_blank" rel="noreferrer">{result.title}</a>
        <p>{result.content}</p>
        {onSelect && <button type="button" className="text-button" onClick={() => onSelect(result)}>用这条结果填表</button>}
      </li>)}
    </ul>}
  </div>;
}
