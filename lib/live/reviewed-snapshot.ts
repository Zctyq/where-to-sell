import { isZhihuCommunity } from "../format";
import { evidenceLandingPrice } from "../money";
import type { Adaptation, Analysis, Evidence, EvidencePrice, Product } from "../types";

const collection = { mode: "manual", source: "public-snapshot", date: "2026-12-03" } as const;
const chewy = "https://www.chewy.com";
const zooplus = "https://www.zooplus.de";
const germanFountains = `${zooplus}/shop/katzen/fressnapf/katzentraenke/brunnen`;
const catitUs = `${chewy}/catit-pixi-cat-drinking-fountain/dp/727622`;
const catitDe = `${germanFountains}/1169352?activeVariant=1169352.0`;
const catitDeReviews = `${zooplus}/feedback/shop/katzen/fressnapf/katzentraenke/brunnen/1169352`;
const petlibroFountain = "https://petlibro.com/products/petlibro-automatic-pet-water-fountain-3l-stainless-steel";
const petlibroReviews = "https://home.woot.com/review/B0932WNZL2?filter=4&itemid=TP114537A&offerid=534ffd4a-31ec-40dd-a05e-25554a91ff5a";
const usShipping: Omit<EvidencePrice, "amount"> = {
  currency: "USD", shipping: "excluded", shippingAmount: 6.95,
  shippingNote: "美国本土相连 48 州，非会员普通单。税前商品小计低于 USD 49，标准配送加 USD 6.95。",
  shippingUrl: `${chewy}/customer-care/shipping-and-tracking/shipping-information`,
};
const deShipping: Omit<EvidencePrice, "amount"> = {
  currency: "EUR", shipping: "included",
  shippingNote: "商品价含德国增值税，单件已达到 EUR 39 的标准 DHL 包邮门槛。快递及特殊地址另核。",
  shippingUrl: `${zooplus}/info/about/shippingcosts`,
};

function price(country: string, id: string, product: string, quote: string, url: string, value: EvidencePrice): Evidence {
  return {
    ...collection, country, id: `${country}-snapshot-${id}`, product, title: product, quote, url, kind: "price", price: value,
    marketScope: country === "US" ? "Chewy 美国本土相连 48 州配送" : "zooplus 德国站配送",
  };
}

const sources: Evidence[] = [
  {
    ...price("US", "P1", "Catit Pixi 不锈钢饮水器", "$33.00 (-58%) Chewy Price", catitUs, { ...usShipping, amount: 33 }),
    sourceNote: "若 Chewy 无法加载，可打开同栏的 PETLIBRO 美国官网竞品报价。",
  },
  price("US", "P2", "Casfuy PWS‑154 饮水器（108 oz）", "$31.49 Chewy Price", `${chewy}/casfuy-stainless-steel-cat-water/dp/1631014`, { ...usShipping, amount: 31.49 }),
  price("US", "P3", "Petlibro 不锈钢饮水器（101 oz）", "$29.99 Chewy Price", `${chewy}/petlibro-stainless-steel-dog-cat/dp/1391270`, { ...usShipping, amount: 29.99 }),
  {
    ...price("US", "P4", "Petlibro 不锈钢饮水器（101 oz）", "Fountain & 4 Filters · $39.99", petlibroFountain, {
      amount: 39.99, currency: "USD", shipping: "excluded", shippingAmount: 9.99,
      shippingNote: "美国本土相连 48 州普通单。商品小计 USD 35–98.99 的标准配送费为 USD 9.99，税费按结算地址另计。",
      shippingUrl: "https://petlibro.com/policies/shipping-policy",
      referenceOnly: true,
    }),
    title: "PETLIBRO 美国官网 · 3 L 不锈钢饮水器（含 4 枚滤芯）",
    marketScope: "PETLIBRO 美国官网 · 美国本土相连 48 州配送",
    sourceNote: "此套装含 4 枚滤芯，与 Chewy 的 101 oz 饮水器配置有别。保留官网原价供核对，未计入可比价格带。",
  },
  price("DE", "P1", "Catit Pixi 饮水器（2.5 L）", "39,99 €", catitDe, { ...deShipping, amount: 39.99 }),
  price("DE", "P2", "PetSafe Edelstahl Küstenrauschen 饮水器（1.8 L）", "57,49 €", `${germanFountains}/998780`, { ...deShipping, amount: 57.49 }),
  {
    ...collection, id: "US-snapshot-D1", country: "US", product: "Catit Pixi 不锈钢饮水器",
    title: "Chewy 美国已验证买家 · 从水碗换到饮水器",
    quote: "My cats switched from a bowl of water to the fountain pretty quickly.",
    url: `${catitUs}#:~:text=Great%20water%20fountain%20%2D%20read%20this%20review%20before%20buying`,
    kind: "demand", marketScope: "美国 Chewy 已验证购买评价（2026-04-19）",
    sourceNote: "若 Chewy 无法加载，可打开同栏的 Woot 美国买家评价。",
  },
  {
    ...collection, id: "US-snapshot-D2", country: "US", product: "PETLIBRO 同类宠物饮水器",
    title: "Woot 美国已验证买家 · 双猫使用场景",
    quote: "The size is perfect for two cats",
    url: `${petlibroReviews}#:~:text=Great%20product%2C%20cats%20love%20it`,
    kind: "demand", marketScope: "Woot 公开的 Amazon 评论 · 标注在美国发布、已验证购买（2026-09-18）",
    sourceNote: "若停在页首，在评论列表找「Great product, cats love it」或作者 Realdealfinder。该评价用作同品类需求参考。",
  },
  {
    ...collection, id: "US-snapshot-B1", country: "US", product: "Catit Pixi 不锈钢饮水器",
    title: "Chewy 美国已验证买家 · 滤芯更换频率",
    quote: "Change the filter once a month.",
    url: `${catitUs}#:~:text=Change%20the%20filter%20once%20a%20month`,
    kind: "barrier", marketScope: "美国 Chewy 已验证购买评价（2026-04-19）",
  },
  {
    ...collection, id: "DE-snapshot-D1", country: "DE", product: "Catit Pixi 饮水器（2.5 L）",
    title: "zooplus 德国买家 · 宠物接受、组装方便",
    quote: "Der Trinkbrunnen wird gut angenommen, leichter Aufbau",
    url: `${catitDeReviews}#:~:text=Der%20Trinkbrunnen%20wird%20gut%20angenommen%2C%20leichter%20Aufbau`,
    kind: "demand", marketScope: "zooplus 德国区买家评价（2026-06-26）",
    sourceNote: "若停在页首，看「Top‑Bewertungen aus deiner Region」，找 26.06.26 的「Sehr leise」。从商品页进入时先点击星级评分。",
  },
  {
    ...collection, id: "DE-snapshot-B1", country: "DE", product: "Catit Pixi 饮水器（2.5 L）",
    title: "zooplus 德国买家 · 水泵一个月后故障",
    quote: "Leider ist die Pumpe trotz regelmäßiger Reinigung bereits einen Monat nach Kauf kaputt gegangen.",
    url: `${catitDeReviews}#:~:text=Pumpe%20nach%20einem%20Monat%20kaputt`,
    kind: "barrier", marketScope: "zooplus 德国区买家评价（2026-10-24）",
    sourceNote: "若停在页首，看「Top‑Bewertungen aus deiner Region」，找 24.10.26 的「Pumpe nach einem Monat kaputt」。从商品页进入时先点击星级评分。",
  },
];

const adaptations: Record<string, Omit<Adaptation, "feasible">> = {
  US: {
    id: "US-snapshot-adaptation", category: "包装与说明",
    observation: { text: "美国买家提到每月更换这款饮水器的滤芯。", evidenceIds: ["US-snapshot-B1"] },
    change: "随包装提供英文拆洗图卡，注明兼容滤芯型号。",
    validation: "让试用者按图完成首次清洁，记录需要协助的步骤。",
  },
  DE: {
    id: "DE-snapshot-adaptation", category: "配件",
    observation: { text: "德国买家反馈定期清洁后水泵仍在一个月内损坏。", evidenceIds: ["DE-snapshot-B1"] },
    change: "小批试卖前准备兼容替换泵，并在德文包装内页标明配件号。",
    validation: "先验证水泵耐久与拆装，算清换泵成本后再定试卖量。",
  },
};

export function withReviewedSnapshot(analysis: Analysis, product: Product): Analysis {
  const name = product.name.normalize("NFKC").trim().toLowerCase();
  if (!/^(?:宠物饮水器|寵物飲水器|pet water fountain)$/u.test(name)) return analysis;
  const evidence = [...analysis.evidence];
  const markets = analysis.markets.map((market) => {
    const country = market.candidate.country;
    const known = analysis.evidence.filter((item) => item.country === country && !isZhihuCommunity(item));
    const stored = sources.filter((item) => item.country === country && !known.some(({ kind }) => kind === item.kind));
    if (!stored.length) return market;
    evidence.push(...stored);
    const demandIds = stored.filter(({ kind }) => kind === "demand").map(({ id }) => id);
    const barrier = stored.find(({ kind }) => kind === "barrier");
    const quotedPrice = stored.some(({ kind }) => kind === "price");
    const comparable = new Set([...known, ...stored].filter(({ price }) => evidenceLandingPrice(price, market.costs.currency) !== null)
      .map(({ product }) => product.normalize("NFKC").trim().toLowerCase())).size;
    const missing = market.missing.filter((issue) => {
      if (demandIds.length && /^(缺当地需求原文|缺当地需求证据|待补当地需求和买家反馈依据)$/.test(issue)) return false;
      if (barrier && /^(缺购买、履约或使用障碍原文|待补购买、履约或当地使用障碍的来源)$/.test(issue)) return false;
      if (quotedPrice && /^(缺当地在售商品的原始报价|缺当地零售报价及单件运费口径（同规格到手价建议至少 3 条）)$/.test(issue)) return false;
      return !/^(同口径含运价仅 \d+ 个商品，待补至至少 3 个|缺同规格含运价样本（建议至少 3 条）)$/.test(issue);
    });
    if (comparable < 3) missing.push(`同口径含运价仅 ${comparable} 个商品，待补至至少 3 个`);
    const adaptation = adaptations[country];
    const newAdaptation = adaptation && adaptation.observation.evidenceIds.every((id) => stored.some((item) => item.id === id));
    return {
      ...market,
      demand: demandIds.length ? { text: "当地买家原文记录了宠物对饮水器的接受情况。用实际样品核对适用场景。", evidenceIds: demandIds } : market.demand,
      obstacle: barrier ? { text: country === "US" ? "核对滤芯兼容型号、替换频率和补货。" : "留意水泵耐久、拆洗和换件成本。", evidenceIds: [barrier.id] } : market.obstacle,
      rationale: newAdaptation ? { text: adaptation.validation, evidenceIds: adaptation.observation.evidenceIds } : market.rationale,
      missing: [...missing, "当前库存、售价与当地邮编运费待按结算页复核"],
      adaptations: newAdaptation ? [...market.adaptations, {
        ...adaptation, feasible: product.changes.some((change) => change.includes(country === "US" ? "包装" : "配件")),
      }] : market.adaptations,
    };
  });
  return { ...analysis, markets, evidence };
}
