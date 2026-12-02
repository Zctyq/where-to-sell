import { type Contract, record } from "./schema";

type Service = "模型" | "检索";

export class ProviderError extends Error {
  constructor(service: Service, reason: string) {
    super(`${service}服务${reason}。请重试，已填写的内容会保留。`);
  }
}

export interface ProviderConfig {
  modelKey: string;
  model: string;
  modelBase: string;
  searchKey: string;
  searchBase: string;
}

export function providerConfig(env: Record<string, string | undefined> = process.env): ProviderConfig | null {
  const modelKey = env.OPENAI_API_KEY?.trim();
  const searchKey = env.TAVILY_API_KEY?.trim();
  if (!modelKey || !searchKey) return null;
  return {
    modelKey,
    model: env.OPENAI_MODEL?.trim() || "gpt-4.1-mini",
    modelBase: env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1",
    searchKey,
    searchBase: env.TAVILY_BASE_URL?.trim() || "https://api.tavily.com",
  };
}

async function post(service: Service, endpoint: string, key: string, body: object, timeout: number): Promise<unknown> {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
      redirect: "error",
      cache: "no-store",
    });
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

export async function modelJson<T>(
  config: ProviderConfig,
  name: string,
  instructions: string,
  input: unknown,
  contract: Contract<T>,
): Promise<T> {
  const result = await post("模型", `${config.modelBase.replace(/\/+$/, "")}/responses`, config.modelKey, {
    model: config.model,
    instructions,
    input: JSON.stringify(input),
    text: { format: { type: "json_schema", name, strict: true, schema: contract.json } },
    store: false,
    max_output_tokens: 4200,
  }, 24000);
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
}

export function publicUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function searchLocal(config: ProviderConfig, query: string): Promise<SearchHit[]> {
  const result = await post("检索", `${config.searchBase.replace(/\/+$/, "")}/search`, config.searchKey, {
    query,
    search_depth: "basic",
    chunks_per_source: 2,
    max_results: 7,
    include_answer: false,
    include_raw_content: false,
    auto_parameters: false,
  }, 14000);
  try {
    const { results } = record(result);
    if (!Array.isArray(results)) throw new Error();
    return results.slice(0, 7).map(record).flatMap(({ url, title, content }) => {
      if (typeof url !== "string" || url.length > 2000 || !publicUrl(url) || typeof title !== "string"
        || typeof content !== "string" || !title.trim() || !content.trim()) return [];
      return [{ url, title: title.trim().slice(0, 240), content: content.trim().slice(0, 1800) }];
    });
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
