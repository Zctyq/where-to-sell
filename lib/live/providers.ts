import { type Contract, record } from "./schema";

type Service = "模型" | "检索";

export class ProviderError extends Error {
  constructor(service: Service, reason: string) {
    super(`${service}服务${reason}。请重试，已填写的内容会保留。`);
  }
}

export interface SearchConfig {
  searchKey?: string;
  searchBase: string;
  zhihuKey?: string;
}

export interface ProviderConfig extends SearchConfig {
  provider: "ark" | "openai";
  modelKey: string;
  model: string;
  modelBase: string;
}

export function searchConfig(env: Record<string, string | undefined>): SearchConfig | null {
  const searchKey = env.TAVILY_API_KEY?.trim();
  const zhihuKey = env.ZHIHU_ACCESS_SECRET?.trim();
  if (!searchKey && !zhihuKey) return null;
  return { searchKey, searchBase: env.TAVILY_BASE_URL?.trim() || "https://api.tavily.com", zhihuKey };
}

export function providerConfig(env: Record<string, string | undefined> = process.env): ProviderConfig | null {
  const arkKey = env.ARK_API_KEY?.trim();
  if (arkKey) return {
    searchBase: "https://api.tavily.com", ...searchConfig(env),
    provider: "ark", modelKey: arkKey, model: env.ARK_MODEL?.trim() || "doubao-seed-2-1-lite-260915",
    modelBase: "https://ark.cn-beijing.volces.com/api/v3",
  };
  const modelKey = env.OPENAI_API_KEY?.trim();
  const research = searchConfig(env);
  if (!modelKey || !research) return null;
  return {
    ...research,
    provider: "openai",
    modelKey,
    model: env.OPENAI_MODEL?.trim() || "gpt-4.1-mini",
    modelBase: env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1",
  };
}

async function providerRequest(service: Service, send: () => Promise<Response>): Promise<unknown> {
  try {
    const response = await send();
    if (response.status === 401 || response.status === 403) throw new ProviderError(service, "鉴权失败，请检查服务端配置");
    if (response.status === 429 || response.status === 432) throw new ProviderError(service, "已达到速率或配额限制");
    if (!response.ok) throw new ProviderError(service, `返回 HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new ProviderError(service, timeout ? "请求超时" : "连接失败或返回了无法读取的响应");
  }
}

function post(service: Service, endpoint: string, key: string, body: object, timeout: number): Promise<unknown> {
  return providerRequest(service, () => fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
    redirect: "manual",
    cache: "no-store",
  }));
}

export async function modelJson<T>(
  config: ProviderConfig,
  name: string,
  instructions: string,
  input: unknown,
  contract: Contract<T>,
): Promise<T> {
  const result = await post("模型", `${config.modelBase.replace(/\/+$/, "")}/responses`, config.modelKey, {
    model: config.model,
    ...(config.provider === "ark" ? {
      thinking: { type: "disabled" },
      input: [{ role: "system", content: instructions }, { role: "user", content: JSON.stringify(input) }],
    } : { instructions, input: JSON.stringify(input) }),
    text: { format: { type: "json_schema", name, strict: true, schema: contract.json } },
    store: false,
    max_output_tokens: 4200,
  }, config.provider === "ark" ? 45000 : 24000);
  try {
    const response = record(result);
    if (response.status !== "completed" || !Array.isArray(response.output)) {
      throw new ProviderError("模型", "未生成完整结果");
    }
    const chunks: string[] = [];
    for (const item of response.output.map(record)) {
      if (item.type !== "message" || !Array.isArray(item.content)) continue;
      for (const content of item.content.map(record)) {
        if (content.type === "refusal") throw new ProviderError("模型", "无法处理这组输入");
        if (content.type === "output_text" && typeof content.text === "string") chunks.push(content.text);
      }
    }
    return contract.parse(JSON.parse(chunks.join("")));
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError("模型", "返回的字段未通过校验");
  }
}

export interface SearchHit {
  url: string;
  title: string;
  content: string;
  source?: "zhihu-web" | "zhihu-community" | "tavily";
}

export function publicUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

const searchResultLimit = 7;

function searchHit(url: unknown, title: unknown, content: unknown, source: NonNullable<SearchHit["source"]>): SearchHit[] {
  if (typeof url !== "string" || url.length > 2000 || !publicUrl(url) || typeof title !== "string"
    || typeof content !== "string" || !title.trim() || !content.trim()) return [];
  return [{ url, title: title.trim().slice(0, 240), content: content.trim().slice(0, 1800), source }];
}

const zhihuHighlight = /<\/?em\b[^>]*>/gi;

async function searchZhihu(key: string, query: string, source: "zhihu-web" | "zhihu-community"): Promise<SearchHit[]> {
  const endpoint = source === "zhihu-web" ? "global_search" : "zhihu_search";
  const url = new URL(`https://developer.zhihu.com/api/v1/content/${endpoint}`);
  url.searchParams.set("Query", query);
  url.searchParams.set("Count", String(searchResultLimit));
  const result = await providerRequest("检索", () => fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(14000),
    redirect: "manual",
    cache: "no-store",
  }));
  try {
    const { Code, Data } = record(result);
    if (Code === 20001) throw new ProviderError("检索", "的知乎鉴权失败，请检查服务端配置");
    if (Code === 30001) throw new ProviderError("检索", "已达到知乎速率或配额限制");
    if (Code === 10001) throw new ProviderError("检索", "收到知乎参数错误");
    if (typeof Code !== "number") throw new Error();
    if (Code !== 0) throw new ProviderError("检索", `的知乎接口返回业务错误 ${Code}`);
    const { Items } = record(Data);
    if (!Array.isArray(Items)) throw new Error();
    return Items.slice(0, searchResultLimit).map(record).flatMap(({ Url, Title, ContentText }) => searchHit(
      Url,
      typeof Title === "string" ? Title.replace(zhihuHighlight, "") : Title,
      typeof ContentText === "string" ? ContentText.replace(zhihuHighlight, "") : ContentText,
      source,
    ));
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError("检索", "的知乎响应字段未通过校验");
  }
}

export function searchZhihuCommunity(key: string, query: string): Promise<SearchHit[]> {
  return searchZhihu(key, query, "zhihu-community");
}

export function searchZhihuWeb(key: string, query: string): Promise<SearchHit[]> {
  return searchZhihu(key, query, "zhihu-web");
}

export async function searchLocal(config: SearchConfig, query: string): Promise<SearchHit[]> {
  if (config.zhihuKey) return searchZhihuWeb(config.zhihuKey, query);
  return searchTavily(config, query);
}

export async function searchTavily(config: SearchConfig, query: string): Promise<SearchHit[]> {
  if (!config.searchKey) throw new ProviderError("检索", "缺少服务端密钥");
  const result = await post("检索", `${config.searchBase.replace(/\/+$/, "")}/search`, config.searchKey, {
    query,
    search_depth: "basic",
    chunks_per_source: 2,
    max_results: searchResultLimit,
    include_answer: false,
    include_raw_content: false,
    auto_parameters: false,
  }, 14000);
  try {
    const { results } = record(result);
    if (!Array.isArray(results)) throw new Error();
    return results.slice(0, searchResultLimit).map(record)
      .flatMap(({ url, title, content }) => searchHit(url, title, content, "tavily"));
  } catch {
    throw new ProviderError("检索", "返回的字段未通过校验");
  }
}

export async function referenceRate(from: string, to: string) {
  try {
    const response = await fetch(`https://api.frankfurter.dev/v2/rate/${encodeURIComponent(from)}/${encodeURIComponent(to)}`, {
      signal: AbortSignal.timeout(3500), cache: "no-store",
    });
    if (!response.ok) return null;
    const { date, base, quote, rate } = record(await response.json());
    if (base !== from || quote !== to || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) return null;
    return { rate, toCurrency: to, date };
  } catch {
    return null;
  }
}
