import productFixtures from "./fixtures/products.json";
import { countryOptions } from "./format";
import { productTopic } from "./product-topic";
import type { Adaptation, Analysis, Candidate, Costs, Evidence, Market, Product, Proposal, Question, Sample, SampleId } from "./types";

interface MarketFixture {
  country: string;
  reason: string;
  focus: string;
  term: string;
  audience: string;
  demandQuote: string;
  demand: string;
  obstacleQuote: string;
  obstacle: string;
  rationale: string;
  reversal: string;
  priceSamples: [name: string, amount: number, quote: string][];
  adaptations: [category: string, evidenceType: "demand" | "barrier", observation: string, change: string, validation: string][];
  delivery: [fulfillment: number, fees: number, returns: number, profit: number];
}

interface ProductFixture extends Sample {
  questions: Question[];
  markets: MarketFixture[];
}

const fixtures = productFixtures as ProductFixture[];
export const samples: Sample[] = fixtures.map(({ id, label, description, image, product }) => ({ id, label, description, image, product }));

export function getSample(id: SampleId): Sample {
  return samples.find((sample) => sample.id === id)!;
}

const locales: Record<string, [currency: string, language: string]> = {
  AE: ["AED", "ar"], AR: ["ARS", "es"], AT: ["EUR", "de"], AU: ["AUD", "en"], BD: ["BDT", "bn"], BE: ["EUR", "nl"], BG: ["BGN", "bg"],
  BR: ["BRL", "pt"], CA: ["CAD", "en"], CH: ["CHF", "de"], CL: ["CLP", "es"], CN: ["CNY", "zh"], CO: ["COP", "es"], CZ: ["CZK", "cs"],
  DE: ["EUR", "de"], DK: ["DKK", "da"], EC: ["USD", "es"], EG: ["EGP", "ar"], ES: ["EUR", "es"], FI: ["EUR", "fi"], FR: ["EUR", "fr"],
  GB: ["GBP", "en"], GR: ["EUR", "el"], HK: ["HKD", "zh"], HU: ["HUF", "hu"], ID: ["IDR", "id"], IE: ["EUR", "en"], IL: ["ILS", "he"],
  IN: ["INR", "en"], IQ: ["IQD", "ar"], IS: ["ISK", "is"], IT: ["EUR", "it"], JP: ["JPY", "ja"], KE: ["KES", "en"], KR: ["KRW", "ko"],
  KW: ["KWD", "ar"], LA: ["LAK", "lo"], MA: ["MAD", "ar"], MM: ["MMK", "my"], MO: ["MOP", "zh"], MX: ["MXN", "es"], MY: ["MYR", "ms"],
  NG: ["NGN", "en"], NL: ["EUR", "nl"], NO: ["NOK", "no"], NZ: ["NZD", "en"], OM: ["OMR", "ar"], PE: ["PEN", "es"], PH: ["PHP", "en"],
  PK: ["PKR", "ur"], PL: ["PLN", "pl"], PT: ["EUR", "pt"], QA: ["QAR", "ar"], RO: ["RON", "ro"], RU: ["RUB", "ru"], SA: ["SAR", "ar"],
  SE: ["SEK", "sv"], SG: ["SGD", "en"], TH: ["THB", "th"], TN: ["TND", "ar"], TR: ["TRY", "tr"], TW: ["TWD", "zh"], UA: ["UAH", "uk"],
  US: ["USD", "en"], UY: ["UYU", "es"], VE: ["VES", "es"], VN: ["VND", "vi"], ZA: ["ZAR", "en"],
};

const regionsEn = new Intl.DisplayNames(["en"], { type: "region" });
const languagesZh = new Intl.DisplayNames(["zh-CN"], { type: "language" });
const countryByName = new Map(countryOptions.flatMap(({ code, name }) => [
  [code.toLowerCase(), code], [name, code], [regionsEn.of(code)?.toLowerCase() ?? code, code],
]));
countryByName.set("uk", "GB");
countryByName.set("韩国", "KR");
countryByName.set("台湾", "TW");

export function normalizeCountry(value: string): string | undefined {
  return countryByName.get(value.trim().toLowerCase());
}

function fixtureFor(product: Product): ProductFixture | undefined {
  return fixtures.find(({ id, label }) => id === product.sampleId && (productTopic(product) === id || label === product.name.trim()));
}

const defaultQuestions: Question[] = [
  { id: "use", text: "谁最常使用这款商品？在哪种场景下？", placeholder: "例如 小户型使用者，在厨房台面上使用" },
  { id: "comparison", text: "和同类商品比较时，哪些规格最重要？", placeholder: "例如 尺寸、材料、容量或随附配件" },
  { id: "support", text: "发货、安装或售后有哪些已知条件？", placeholder: "例如 包装重量、替换件、保修范围" },
];

const petQuestions: Question[] = [
  { id: "pet-size", text: "主要给猫还是狗使用？水箱容量是多少？", placeholder: "例如 单猫家庭，2 L 容量" },
  { id: "pet-clean", text: "水箱和水泵怎样拆洗？滤芯多久换一次？", placeholder: "例如 水箱可拆洗，滤芯建议每四周更换" },
  { id: "pet-power", text: "供电方式、配件和实测运行噪声是什么？", placeholder: "例如 USB 供电，实测 0.5 米处约 30 dB" },
];

const petQueries: Record<string, string> = {
  en: "pet water fountain cat dog filter pump", ja: "猫 自動給水器 フィルター ポンプ",
  de: "Trinkbrunnen Katze Hund Filter Pumpe", th: "น้ำพุแมว แผ่นกรอง ปั๊ม",
  ms: "air pancut haiwan peliharaan penapis pam", fr: "fontaine à eau chat chien filtre pompe",
  es: "fuente de agua para mascotas filtro bomba", zh: "宠物饮水器 滤芯 水泵",
};

const bicycleMountQueries: Record<string, string> = {
  en: "bicycle phone mount", de: "Fahrrad Handyhalterung", fr: "support téléphone vélo",
  es: "soporte móvil bicicleta", ja: "自転車 スマホホルダー", zh: "自行车手机支架",
};

const searchTerms: Record<string, [prices: string, reviews: string]> = {
  en: ["price shipping", "owner reviews common issues"], de: ["Preis Versand", "Erfahrungen Probleme"], ja: ["価格 送料", "口コミ 気になる点"],
  th: ["ราคา ค่าส่ง", "รีวิว ปัญหา"], ms: ["harga penghantaran", "ulasan masalah"], fr: ["prix livraison", "avis problèmes"],
  es: ["precio envío", "opiniones problemas"], zh: ["价格 运费", "使用评价 问题"],
};

export function candidateFor(country: string, product: Product): Candidate {
  const code = normalizeCountry(country) ?? country.trim().toUpperCase();
  const name = countryOptions.find(({ code: value }) => value === code)?.name ?? country;
  const [currency, language] = locales[code] ?? [product.currency || "USD", "en"];
  const sampleMarket = fixtureFor(product)?.markets.find((market) => market.country === code);
  const topic = productTopic(product);
  const translations = topic === "pet-water" ? petQueries : topic === "bicycle-mount" ? bicycleMountQueries : undefined;
  const term = sampleMarket?.term ?? translations?.[language] ?? product.name;
  const [priceTerm, reviewTerm] = searchTerms[language] ?? searchTerms.en;
  const reason = sampleMarket?.reason ?? (topic === "pet-water"
    ? `在${name}调查同容量饮水器和耗材，验证滤芯供应和持续使用成本。`
    : `在${name}核对「${product.name}」对应的当地商品、使用场景和含运价。`);
  return {
    country: code, name, currency, language,
    languageName: languagesZh.of(language) ?? language,
    reason,
    researchFocus: sampleMarket?.focus ?? (topic === "pet-water"
      ? "适用宠物与水箱容量、噪声、拆洗、滤芯价格和更换频率"
      : "本地常用名称、可比规格、使用评价、运费和退货条件"),
    queryTerms: [`${term} ${priceTerm}`, `${term} ${reviewTerm}`],
  };
}

export function demoPropose(product: Product, countries?: string[]): Proposal {
  const fixture = fixtureFor(product);
  const topic = productTopic(product);
  const suggested = fixture?.markets.map(({ country }) => country)
    ?? (topic === "pet-water" ? ["US", "JP", "DE"] : ["SG", "US", "JP"]);
  const selected = (countries ?? []).flatMap((country) => normalizeCountry(country) ?? []);
  const allCountries = selected.length ? selected : suggested;
  const candidates = [...new Set(allCountries)].slice(0, 3).map((country) => candidateFor(country, product));
  const questions = fixture?.questions ?? (topic === "pet-water" ? petQuestions : defaultQuestions);
  return { mode: fixture ? "demo" : "manual", productName: product.name, candidates, questions };
}

export function defaultCosts(product: Product, candidate: Candidate): Costs {
  return {
    currency: product.currency || candidate.currency,
    revenue: product.price, product: product.cost,
    fulfillment: null, fees: null, returns: null, profit: null,
  };
}

const fixtureDate = "2026-12-02";
const demoUsdRate: Record<string, number> = { EUR: 1.15, JPY: 0.0067, MYR: 0.23, SGD: 0.75, THB: 0.031, USD: 1 };

function demoEvidence(candidate: Candidate, product: Product, fixture: MarketFixture): Evidence[] {
  const code = candidate.country;
  const source = { country: code, url: "", date: fixtureDate, mode: "demo" as const };
  const productName = product.name;
  const targetCurrency = product.currency || candidate.currency;
  const fx = candidate.currency !== targetCurrency && demoUsdRate[candidate.currency] && demoUsdRate[targetCurrency]
    ? { rate: demoUsdRate[candidate.currency] / demoUsdRate[targetCurrency], toCurrency: targetCurrency, date: fixtureDate }
    : undefined;
  return [
    { ...source, id: `${code}-D1`, kind: "demand", product: productName, title: "场景与需求 · 演示访谈", quote: fixture.demandQuote },
    { ...source, id: `${code}-B1`, kind: "barrier", product: productName, title: "购买障碍 · 演示访谈", quote: fixture.obstacleQuote },
    ...fixture.priceSamples.map(([title, amount, quote], index): Evidence => ({
      ...source, id: `${code}-P${index + 1}`, kind: "price", product: title, title: `${title} · 演示报价`, quote,
      price: { amount, currency: candidate.currency, shipping: "included", fx },
    })),
  ];
}

function canChange(category: string, changes: string[]): boolean {
  const text = changes.join(" ");
  if (category === "包装说明") return /包装|说明|信息|详情|文案/.test(text);
  if (category === "外观配色") return /配色|外观|颜色/.test(text);
  if (category === "功能尺寸") return /结构|功能|尺寸|材料/.test(text);
  return true;
}

function pendingAdaptations(product: Product, market: Market): Adaptation[] {
  return product.planned.filter((feature) => feature.trim()).slice(0, 4).map((feature, index) => ({
    id: `${market.candidate.country}-planned-${index + 1}`,
    category: "功能尺寸",
    observation: { text: `「${feature}」处于拟开发阶段，当地需求与适用指标待验证。`, evidenceIds: [] },
    change: `验证${feature}需求，再记录具体使用场景和可测试指标。`,
    validation: "访谈目标顾客，再用样品按已记录的场景做前后对照。",
    feasible: canChange("功能尺寸", product.changes),
  }));
}

function marketFor(product: Product, candidate: Candidate, fixture: MarketFixture | undefined): Market {
  const code = candidate.country;
  const costs = defaultCosts(product, candidate);
  if (!fixture) {
    const market: Market = {
      candidate,
      audience: product.use ? `寻找使用场景为「${product.use}」的人群` : "目标人群待验证",
      demand: { text: `待查：${candidate.researchFocus}。`, evidenceIds: [] },
      obstacle: { text: "待核对当地购买顾虑、供应限制和履约条件。", evidenceIds: [] },
      rationale: { text: "先手填可比报价、需求证据与每单成本，再评估试卖。", evidenceIds: [] },
      reversal: "找到可比样本、完整成本和具体需求后重新比较。",
      missing: ["缺当地需求证据", "缺同规格含运价样本（建议至少 3 条）", "缺履约与退货证据"],
      adaptations: [], costs, checkoutPrice: product.price,
    };
    market.adaptations = [{
      id: `${code}-manual`, category: "包装说明",
      observation: { text: "当地读者能否理解规格和使用限制待验证。", evidenceIds: [] },
      change: "制作当地语言说明，写入已核实的尺寸、配件和使用方法。",
      validation: "请 5 名潜在使用者阅读并复述关键规格。",
      feasible: canChange("包装说明", product.changes),
    }, ...pendingAdaptations(product, market)];
    return market;
  }
  if (costs.currency === "USD") {
    [costs.fulfillment, costs.fees, costs.returns, costs.profit] = fixture.delivery;
  }
  const market: Market = {
    candidate, audience: fixture.audience,
    demand: { text: fixture.demand, evidenceIds: [`${code}-D1`] },
    obstacle: { text: fixture.obstacle, evidenceIds: [`${code}-B1`] },
    rationale: { text: fixture.rationale, evidenceIds: [`${code}-D1`, `${code}-P1`, `${code}-P2`, `${code}-P3`] },
    reversal: fixture.reversal,
    missing: costs.currency !== candidate.currency && !demoUsdRate[costs.currency] ? ["缺用于比较的汇率及日期"] : [],
    adaptations: fixture.adaptations.map(([category, source, observation, change, validation], index) => ({
      id: `${code}-AD${index + 1}`, category, change, validation,
      observation: { text: observation, evidenceIds: [`${code}-${source === "demand" ? "D" : "B"}1`] },
      feasible: canChange(category, product.changes),
    })),
    costs, checkoutPrice: product.price,
  };
  const pending = pendingAdaptations(product, market).filter((adaptation) =>
    !market.adaptations.some(({ change }) => change.includes(adaptation.change.split("，")[0])));
  market.adaptations.push(...pending);
  return market;
}

export function demoAnalyze(product: Product, countries?: string[], proposal?: Proposal): Analysis {
  const fixture = fixtureFor(product);
  const proposed = proposal ?? demoPropose(product, countries);
  const evidence: Evidence[] = [];
  const markets = proposed.candidates.map((candidate) => {
    const marketFixture = fixture?.markets.find(({ country }) => country === candidate.country);
    if (marketFixture) evidence.push(...demoEvidence(candidate, product, marketFixture));
    return marketFor(product, candidate, marketFixture);
  });
  return { ...proposed, mode: fixture ? "demo" : "manual", markets, evidence };
}

export { demoCreative } from "./demo-creative";
