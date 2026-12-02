import { today } from "../format";
import { evidenceLandingPrice } from "../money";
import { productTopic } from "../product-topic";
import type { Analysis, Candidate, Evidence, Product } from "../types";
import { record } from "./schema";

interface Store {
  origin: string;
  topic: "pet-water" | "bicycle-mount";
  query: string;
  titleMatch: RegExp;
}

const stores: Record<string, Store[]> = {
  US: [
    { origin: "https://www.quadlockcase.com", topic: "bicycle-mount", query: "bike mount", titleMatch: /\bcycling\b[^|]*\bmounts?\b/i },
    { origin: "https://petlibro.com", topic: "pet-water", query: "cat water fountain", titleMatch: /\bfountain\b/i },
  ],
  DE: [
    { origin: "https://www.fahrrad.de", topic: "bicycle-mount", query: "Handyhalterung", titleMatch: /(?:handy|smartphone)[ -]?halter/i },
    { origin: "https://boc24.de", topic: "bicycle-mount", query: "Handyhalterung", titleMatch: /(?:handy|smartphone)[ -]?halter/i },
    { origin: "https://de.petlibro.com", topic: "pet-water", query: "Trinkbrunnen", titleMatch: /trinkbrunnen/i },
  ],
};

const supportingProduct = /(?:replacement|adapter|repair kit|filter only|ersatz|zubehör)/iu;
const supportingVariant = /^(?:\d+\s*(?:x|×)?\s*)?(?:filters?|pump|lid|tray|cover|adapter|ersatz|zubehör)\b/iu;

async function publicStoreJson(store: Store, path: string) {
  const response = await fetch(new URL(path, store.origin), {
    headers: { Accept: "application/json" }, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(4500),
  });
  const mediaType = response.headers.get("content-type")?.split(";", 1)[0].trim();
  if (!response.ok || !["application/json", "text/javascript", "application/javascript"].includes(mediaType ?? "")) throw new Error();
  return record(await response.json());
}

function storefrontProduct(value: unknown, store: Store) {
  const { title, handle, available } = record(value);
  return typeof title === "string" && store.titleMatch.test(title) && !supportingProduct.test(title)
    && typeof handle === "string" && /^[a-z0-9][a-z0-9-]{0,119}$/u.test(handle) && available === true ? handle : null;
}

async function storefrontOffer(store: Store, market: Candidate, handle: string) {
  const path = `/products/${handle}`;
  const product = await publicStoreJson(store, `${path}.js`);
  if (product.handle !== handle || typeof product.title !== "string" || !store.titleMatch.test(product.title)
    || supportingProduct.test(product.title) || !Array.isArray(product.variants)) return null;
  const offer = product.variants.map(record).find(({ available, price, id, title }) => available === true
    && typeof price === "number" && Number.isSafeInteger(price) && price > 0 && price <= 1e10
    && typeof id === "number" && Number.isSafeInteger(id) && id > 0 && typeof title === "string"
    && !supportingProduct.test(title) && !supportingVariant.test(title.trim()));
  if (!offer) return null;
  const title = product.title.trim().slice(0, 160);
  const variant = String(offer.title).trim().slice(0, 100);
  const productName = variant === "Default Title" ? title : `${title} · ${variant}`;
  const amount = Number(offer.price) / 100;
  const url = new URL(path, store.origin);
  url.searchParams.set("variant", String(offer.id));
  return {
    country: market.country, product: productName.slice(0, 240), title: productName.slice(0, 240), url: url.href,
    quote: `${productName} · 店铺公开接口当次显示在售，标价 ${market.currency} ${amount.toFixed(2)}。`,
    date: today(), mode: "live", kind: "price", source: "storefront",
    marketScope: `${market.name}店铺 · ${url.hostname} · ${market.currency} 由公开购物车接口核对`,
    price: {
      amount, currency: market.currency, shipping: "unknown",
      shippingNote: "店铺商品接口仅返回商品价。单件配送费待按当地邮编核验。",
    },
  } satisfies Omit<Evidence, "id">;
}

async function storefrontPrices(store: Store, market: Candidate) {
  const query = new URLSearchParams({
    q: store.query, "resources[type]": "product", "resources[limit]": "5", "resources[options][unavailable_products]": "hide",
  });
  const [cart, result] = await Promise.all([publicStoreJson(store, "/cart.js"), publicStoreJson(store, `/search/suggest.json?${query}`)]);
  if (cart.currency !== market.currency) throw new Error();
  const { products } = record(record(result.resources).results);
  if (!Array.isArray(products)) throw new Error();
  const handles = [...new Set(products.slice(0, 5).flatMap((item) => storefrontProduct(item, store) ?? []))].slice(0, 2);
  const offers = await Promise.allSettled(handles.map((handle) => storefrontOffer(store, market, handle)));
  return {
    failed: offers.some(({ status }) => status === "rejected"),
    evidence: offers.flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []),
  };
}

export async function withStorefrontPrices(analysis: Analysis, product: Product): Promise<Analysis> {
  const topic = productTopic(product);
  const supplemented = await Promise.all(analysis.markets.map(async (market) => {
    const { candidate } = market;
    const applicable = stores[candidate.country]?.filter((store) => store.topic === topic);
    const known = analysis.evidence.filter((item) => item.country === candidate.country && item.kind === "price");
    if (!applicable?.length || known.some(({ price }) => price?.currency === candidate.currency)) return { market, evidence: [] };
    const responses = await Promise.allSettled(applicable.map((store) => storefrontPrices(store, candidate)));
    const evidence = responses.flatMap((result) => result.status === "fulfilled" ? result.value.evidence : [])
      .map((entry, index) => ({ ...entry, id: `${candidate.country}-storefront-${index + 1}` }));
    const failed = responses.some((result) => result.status === "rejected" || result.value.failed);
    const missing = market.missing.filter((issue) => !evidence.length || !/^(缺当地在售商品的原始报价|缺当地零售报价及单件运费口径（同规格到手价建议至少 3 条）)$/.test(issue));
    if (failed) missing.push("部分当地店铺未返回可验证币种或在售信息");
    if (evidence.length) missing.push("部分原始报价缺单件标准配送费，待按当地邮编核验");
    if (evidence.length && !known.some(({ price }) => evidenceLandingPrice(price, market.costs.currency) !== null)
      && !missing.some((issue) => /含运价/.test(issue))) missing.push("缺同规格含运价样本（建议至少 3 条）");
    return { market: { ...market, missing }, evidence };
  }));
  const evidence = supplemented.flatMap((entry) => entry.evidence);
  return evidence.length || supplemented.some(({ market }, index) => market !== analysis.markets[index]) ? {
    ...analysis, mode: evidence.length ? "live" : analysis.mode, markets: supplemented.map(({ market }) => market),
    evidence: [...analysis.evidence, ...evidence],
  } : analysis;
}
