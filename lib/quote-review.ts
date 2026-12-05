import { isZhihuCommunity } from "./format";
import { rankMarkets } from "./market";
import { evidenceLandingPrice } from "./money";
import type { Analysis, Evidence, Product, QuoteCheck } from "./types";

const retail = "https://www.zooplus.de/shop/katzen/fressnapf/katzentraenke/brunnen/1169352?activeVariant=1169352.0";

export function archivedCheck(url: string): QuoteCheck | null {
  let page: URL;
  try { page = new URL(url); } catch { return null; }
  if (page.protocol !== "https:" || page.hostname.replace(/^www\./, "") !== "zooplus.de" || !page.pathname.endsWith("/1169352")
      || page.searchParams.get("activeVariant") !== "1169352.0") return null;
  const date = "2026-12-05";
  return { status: "conflict", reason: "条码 022517437209 对应 Catit 43720。德国零售页与品牌规格的容量记录有分歧，品牌只确认饮水盘使用不锈钢。若你的商品要求 2.5 升或全钢机身，请先核对包装和容量口径。",
    sources: [
      { title: "zooplus 德国 · 整机", url: retail, quote: "Fassungsvermögen: 2,5 l", date, origin: "archive" },
      { title: "Catit 德国 · 43720 技术规格", url: "https://www.catit.com/de/produkte/trinkbrunnen/pixi-trinkbrunnen-mit-edelstahleinsatz/", quote: "Kapazität des Wasserreservoirs: 2 l", date, origin: "archive" },
      { title: "Hagen 西班牙 · 型号与条码", url: "https://hagen.es/collections/fuentes-para-gatos/products/fuente-pixi-de-acero-inoxidable", quote: "Ref. 43720 | EAN. 022517437209", date, origin: "archive" },
    ] };
}

export function applyQuoteCaveats(analysis: Analysis, product: Product): Analysis {
  const criteria = [...(product.confirmedSpecs ?? []), ...Object.values(product.answers ?? {})].join(" ");
  if (!/容量|水箱|\d\s*(?:[.,]\d+\s*)?(?:升|毫升|lit(?:er|re)|ml\b|l\b)|全钢|全.{0,3}不锈钢|机身.{0,8}不锈钢|不锈钢.{0,3}机身|stainless.steel.body/i.test(criteria)) return analysis;
  return { ...analysis, evidence: analysis.evidence.map((item) => {
    if (!item.price || item.price.reviewPending || !archivedCheck(item.url)) return item;
    return { ...item, price: { ...item.price, reviewPending: true, matchNote: (item.price.referenceOnly && item.price.matchNote ? item.price.matchNote + " " : "")
      + "独立来源对容量的记录有分歧，品牌仅确认饮水盘为不锈钢。请按已确认的商品规格核对。" } };
  }) };
}

export function quoteKey(e: Evidence) {
  const p = e.price;
  return JSON.stringify([e.country, e.product, e.title, e.url, e.quote, e.date, p?.amount, p?.currency, p?.shipping, p?.shippingAmount,
    p?.shippingNote, p?.shippingUrl, p?.matchNote, p?.referenceOnly, p?.reviewPending]);
}

type Ranking = ReturnType<typeof rankMarkets>;
function scenario(r: Ranking, country: string) {
  const m = r.assessments.find((a) => a.market.candidate.country === country)!;
  return { first: r.preferred?.market.candidate.name ?? "暂缓推荐", country: r.preferred?.market.candidate.country ?? null,
    low: m.priceLow, high: m.priceHigh, count: m.sampleCount, verdict: m.verdict };
}

export function reviewQuotes(analysis: Analysis) {
  const base = rankMarkets(analysis);
  const rows = analysis.evidence.flatMap((item) => {
    const assessment = base.assessments.find((a) => a.market.candidate.country === item.country);
    if (!assessment || item.kind !== "price" || !item.price || isZhihuCommunity(item)) return [];
    const market = assessment.market;
    const price = item.price;
    const eligible = evidenceLandingPrice({ ...price, sellerExcluded: false }, market.costs.currency) !== null;
    const current = scenario(base, item.country);
    const omitted = price.sellerExcluded ?? price.reviewPending ?? false;
    const other = eligible ? scenario(rankMarkets({ ...analysis, evidence: analysis.evidence.map((e) =>
      e === item ? { ...e, price: { ...price, sellerExcluded: !omitted } } : e) }), item.country) : current;
    const included = omitted ? other : current;
    const excluded = omitted ? current : other;
    const changedFirst = included.country !== excluded.country;
    const changedVerdict = included.verdict !== excluded.verdict;
    const movement = Math.abs((included.high ?? 0) - (excluded.high ?? 0)) / Math.max(1, included.high ?? 0, excluded.high ?? 0);
    const archive = archivedCheck(item.url);
    return [{ item, market, included, excluded, eligible, changedFirst, changedVerdict, movement, archive }];
  });
  return rows.sort((a, b) => Number(b.changedFirst) - Number(a.changedFirst) || Number(b.changedVerdict) - Number(a.changedVerdict)
    || Number(Boolean(b.archive)) - Number(Boolean(a.archive)) || Number(b.eligible) - Number(a.eligible) || b.movement - a.movement);
}
