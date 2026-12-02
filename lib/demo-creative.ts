import { AdBenefitError, isConfirmedAdBenefit, normalizeAdClaim } from "./ad-benefits";
import { calculateAdAllowance } from "./money";
import { productTopic } from "./product-topic";
import type { CreativeRequest, CreativeResult, Evidence, SellingPoint } from "./types";

interface Template {
  headlines: [string, string];
  intro: string;
  features: string;
  cta: string;
}

const templates: Record<string, Template> = {
  en: { headlines: ["Meet your next everyday pick", "Find a fit for your routine"], intro: "Take a closer look and see if it fits your routine.", features: "Features", cta: "View details" },
  ja: { headlines: ["毎日に合うものを見つけよう", "いつもの暮らしに、新しい選択肢"], intro: "詳しく見て、いつもの暮らしに合うか確かめてみませんか。", features: "仕様", cta: "詳しく見る" },
  de: { headlines: ["Entdecke etwas für deinen Alltag", "Was passt zu deiner Routine?"], intro: "Schau genauer hin und entscheide, ob es zu deinem Alltag passt.", features: "Ausstattung", cta: "Details ansehen" },
  th: { headlines: ["พบตัวเลือกใหม่สำหรับทุกวัน", "เลือกสิ่งที่เข้ากับกิจวัตรของคุณ"], intro: "ดูรายละเอียดเพิ่มเติมว่าเหมาะกับการใช้งานของคุณหรือไม่", features: "คุณสมบัติ", cta: "ดูรายละเอียด" },
  ms: { headlines: ["Temui pilihan baharu untuk setiap hari", "Cari yang sesuai dengan rutin anda"], intro: "Lihat dengan lebih dekat untuk mengetahui sama ada ia sesuai dengan rutin anda.", features: "Ciri-ciri", cta: "Lihat butiran" },
  fr: { headlines: ["Une nouvelle idée pour le quotidien", "Trouvez ce qui vous convient"], intro: "Découvrez les détails et voyez si ce produit vous convient.", features: "Caractéristiques", cta: "Voir les détails" },
  es: { headlines: ["Una nueva opción para cada día", "Encuentra lo que encaja en tu rutina"], intro: "Descubre más y comprueba si encaja en tu día a día.", features: "Características", cta: "Ver detalles" },
  pt: { headlines: ["Uma nova opção para o dia a dia", "Encontre o que combina com a sua rotina"], intro: "Veja os detalhes e descubra se combina com a sua rotina.", features: "Características", cta: "Ver detalhes" },
  id: { headlines: ["Temukan pilihan baru untuk sehari-hari", "Pilih yang cocok dengan rutinitas Anda"], intro: "Lihat lebih dekat dan temukan apakah produk ini cocok untuk Anda.", features: "Fitur", cta: "Lihat detail" },
  vi: { headlines: ["Khám phá lựa chọn mới cho mỗi ngày", "Tìm thứ phù hợp với thói quen của bạn"], intro: "Xem kỹ hơn để biết sản phẩm có phù hợp với bạn không.", features: "Tính năng", cta: "Xem chi tiết" },
  zh: { headlines: ["为日常多一个选择", "看看它适不适合你的日常"], intro: "看看详细信息，找到适合自己使用方式的商品。", features: "产品特点", cta: "查看详情" },
  ko: { headlines: ["일상을 위한 새로운 선택", "내 일상에 맞는 제품 찾기"], intro: "자세히 살펴보고 내 일상에 잘 맞는지 확인해 보세요.", features: "제품 특징", cta: "자세히 보기" },
  ar: { headlines: ["اكتشف خيارًا جديدًا لكل يوم", "اعثر على ما يلائم روتينك"], intro: "تعرّف على التفاصيل واكتشف ما إذا كان يناسب احتياجاتك اليومية.", features: "المزايا", cta: "عرض التفاصيل" },
  it: { headlines: ["Una nuova scelta per ogni giorno", "Trova ciò che si adatta alle tue abitudini"], intro: "Scopri i dettagli e valuta se fa per te.", features: "Caratteristiche", cta: "Guarda i dettagli" },
  nl: { headlines: ["Ontdek iets nieuws voor elke dag", "Vind wat bij jouw routine past"], intro: "Bekijk de details en ontdek of het bij je past.", features: "Kenmerken", cta: "Bekijk details" },
  ru: { headlines: ["Новый выбор на каждый день", "Найдите то, что подходит вам"], intro: "Узнайте больше и решите, подходит ли вам этот товар.", features: "Характеристики", cta: "Подробнее" },
  tr: { headlines: ["Her gün için yeni bir seçenek", "Günlük hayatınıza uygun olanı bulun"], intro: "Ayrıntılara bakın ve ihtiyaçlarınıza uygun olup olmadığını keşfedin.", features: "Özellikler", cta: "Ayrıntılara bak" },
};

type HeadlinePair = [[text: string, translation: string], [text: string, translation: string]];

const sceneHeadlines: Record<string, Record<string, HeadlinePair>> = {
  fan: {
    en: [["A breeze for your desk", "给办公桌添一点微风"], ["Make room for a desk breeze", "留个桌面位置给微风"]],
    th: [["เพิ่มลมเย็นให้โต๊ะทำงาน", "给办公桌添一点微风"], ["ให้มุมโต๊ะมีลมพัดเบา ๆ", "让桌边有一点轻风"]],
    ms: [["Bayu untuk meja kerja anda", "给办公桌添一点微风"], ["Sediakan ruang untuk hembusan angin di meja", "留个桌面位置给微风"]],
  },
  backpack: {
    en: [["Pack for the daily commute", "为每天的通勤收拾行装"], ["Give your workday a place to start", "为工作日准备一个出发点"]],
    ja: [["毎日の通勤に、このリュック", "每天通勤，就带上这个背包"], ["仕事に向かう朝の荷支度", "为上班的早晨收拾行装"]],
    de: [["Gepackt für deinen Arbeitsweg", "打包出发，踏上上班路"], ["Ein Rucksack für jeden Pendeltag", "每天通勤用的背包"]],
  },
  "pet-water": {
    en: [["Refresh your pet’s water corner", "给宠物布置喝水角"], ["A new spot for your pet’s daily drinks", "给宠物的日常饮水留个新位置"]],
    ja: [["ペットの水飲みスペースを整えよう", "给宠物整理一个喝水的位置"], ["いつもの水飲み場に新しい選択肢", "为平时的饮水处添个新选择"]],
    de: [["Ein neuer Trinkplatz für dein Haustier", "给宠物一个新的喝水位置"], ["Richte deinem Haustier eine Trinkstation ein", "给宠物布置一个饮水角"]],
  },
};

interface Translation {
  words: Record<string, string>;
  marketPattern: RegExp;
}

const translations: Record<string, Translation> = {
  "usb-c充电": {
    words: { en: "USB-C charging", ja: "USB-C充電", de: "Aufladen per USB-C", th: "ชาร์จผ่าน USB-C", ms: "Pengecasan USB-C", fr: "Recharge USB-C", es: "Carga USB-C", pt: "Carregamento USB-C", id: "Pengisian daya USB-C", vi: "Sạc qua USB-C", ko: "USB-C 충전", ar: "شحن USB-C", it: "Ricarica USB-C", nl: "Opladen via USB-C", ru: "зарядка через USB-C", tr: "USB-C ile şarj" },
    marketPattern: /USB-C|charging input|input voltage|pengisian/i,
  },
  "三档风速": {
    words: { en: "three speed settings", ja: "3段階の風量調節", de: "drei Geschwindigkeitsstufen", th: "ปรับแรงลมได้ 3 ระดับ", ms: "tiga tetapan kelajuan", fr: "trois vitesses", es: "tres velocidades", pt: "três velocidades", id: "tiga tingkat kecepatan", vi: "ba mức tốc độ", ko: "3단계 풍속 조절", ar: "ثلاث سرعات للهواء", it: "Tre livelli di velocità", nl: "Drie snelheidsstanden", ru: "три режима скорости", tr: "Üç hız kademesi" },
    marketPattern: /three.speed|สามระดับ|แต่ละระดับ|tiga kelajuan|三档/i,
  },
  "可调送风角度": {
    words: { en: "adjustable airflow angle", ja: "送風角度を調節可能", de: "verstellbarer Neigungswinkel", th: "ปรับมุมลมได้", ms: "sudut aliran udara boleh laras", fr: "inclinaison réglable", es: "inclinación ajustable", pt: "inclinação ajustável", id: "sudut aliran udara dapat diatur", vi: "có thể chỉnh góc thổi", ko: "바람 방향 각도 조절", ar: "زاوية تدفق هواء قابلة للتعديل", it: "Inclinazione regolabile", nl: "Verstelbare blaasrichting", ru: "регулируемый угол обдува", tr: "Ayarlanabilir üfleme açısı" },
    marketPattern: /(?:tilt.adjustable|adjustable tilt)|ปรับมุม|可调(?:送风)?角/i,
  },
  "18l容量": {
    words: { en: "18 L capacity", ja: "容量18L", de: "18 Liter Volumen", th: "ความจุ 18 ลิตร", ms: "kapasiti 18 L", fr: "volume de 18 L", es: "capacidad de 18 L", pt: "capacidade de 18 L", id: "kapasitas 18 L", vi: "dung tích 18 L", ko: "18L 용량", ar: "سعة 18 لترًا", it: "Capacità di 18 L", nl: "Inhoud van 18 liter", ru: "объём 18 л", tr: "18 L kapasite" },
    marketPattern: /18[\s-]*(?:l\b|liter|リットル)/i,
  },
  "独立笔记本电脑隔层": {
    words: { en: "dedicated laptop compartment", ja: "独立したノートPC収納部", de: "separates Laptopfach", th: "ช่องใส่แล็ปท็อปแยก", ms: "ruang khusus untuk komputer riba", fr: "compartiment séparé pour ordinateur", es: "compartimento separado para portátil", pt: "compartimento separado para notebook", id: "kompartemen laptop terpisah", vi: "ngăn riêng đựng laptop", ko: "별도 노트북 수납 공간", ar: "حجرة منفصلة للحاسوب المحمول", it: "Scomparto dedicato al portatile", nl: "Apart laptopvak", ru: "отдельное отделение для ноутбука", tr: "Ayrı dizüstü bilgisayar bölmesi" },
    marketPattern: /laptop|PC|笔电|电脑|パソコン|ノート/i,
  },
  "前置拉链口袋": {
    words: { en: "front zip pocket", ja: "前面のファスナーポケット", de: "Fronttasche mit Reißverschluss", th: "กระเป๋าซิปด้านหน้า", ms: "poket zip hadapan", fr: "poche avant zippée", es: "bolsillo delantero con cremallera", pt: "bolso frontal com zíper", id: "saku depan beritsleting", vi: "túi khóa kéo phía trước", ko: "앞면 지퍼 주머니", ar: "جيب أمامي بسحّاب", it: "Tasca anteriore con cerniera", nl: "Voorvak met ritssluiting", ru: "передний карман на молнии", tr: "Fermuarlı ön cep" },
    marketPattern: /keys|organizer|小物|kleinteile|小物整理/i,
  },
  "可拆洗水箱": {
    words: { en: "removable, washable water tank", ja: "取り外して洗えるタンク", de: "herausnehmbarer, abwaschbarer Wassertank", th: "ถังน้ำถอดล้างได้", ms: "tangki air boleh tanggal dan dicuci", fr: "réservoir amovible et lavable", es: "depósito desmontable y lavable", pt: "reservatório removível e lavável", id: "tangki air dapat dilepas dan dicuci", vi: "bình nước tháo rời để vệ sinh" },
    marketPattern: /wash|clean|洗|reinig|lavad/i,
  },
  "可更换滤芯": {
    words: { en: "replaceable filter", ja: "交換式フィルター", de: "austauschbarer Filter", th: "ไส้กรองแบบเปลี่ยนได้", ms: "penapis boleh ganti", fr: "filtre remplaçable", es: "filtro reemplazable", pt: "filtro substituível", id: "filter dapat diganti", vi: "bộ lọc có thể thay thế" },
    marketPattern: /filter|filtre|filtro|滤芯|フィルター/i,
  },
};

const scripts: Record<string, RegExp> = {
  en: /^[\p{Script=Latin}\d\s.,+()&°:/%'"–—-]+$/u,
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}]/u,
  th: /\p{Script=Thai}/u,
  ko: /\p{Script=Hangul}/u,
  ar: /\p{Script=Arabic}/u,
  ru: /\p{Script=Cyrillic}/u,
};

function translationFor(text: string): Translation | undefined {
  const normalized = text.toLowerCase().normalize("NFKC").replace(/[\p{Z}\s]/gu, "");
  const key = normalized === "可调俯仰角度" ? "可调送风角度" : normalized;
  return Object.hasOwn(translations, key) ? translations[key] : undefined;
}

function localize(benefit: SellingPoint, language: string): string | undefined {
  const text = benefit.text.trim();
  if (language === "zh") return text;
  const known = translationFor(text)?.words[language];
  if (known) return known;
  if (scripts[language]?.test(text)) return text;
  return undefined;
}

function marketSources(benefit: SellingPoint, localized: string, evidence: Evidence[], country: string): string[] {
  const pattern = translationFor(benefit.text)?.marketPattern;
  return evidence.filter((item) => {
    if (item.country !== country) return false;
    const raw = `${item.title} ${item.quote}`;
    const material = normalizeAdClaim(raw);
    return pattern?.test(raw) || material.includes(normalizeAdClaim(benefit.text)) || material.includes(normalizeAdClaim(localized));
  }).map(({ id }) => id).slice(0, 3);
}

export function demoCreative(request: CreativeRequest): CreativeResult {
  const { product, market, selectedBenefitIds, headlineBenefitIds, evidence, channel } = request;
  const requestedLanguage = request.language.toLowerCase().split(/[-_]/)[0];
  const language = Object.hasOwn(templates, requestedLanguage) ? requestedLanguage : "en";
  const template = templates[language];
  const sceneCopy = sceneHeadlines[productTopic(product)]?.[language];
  const headlines = sceneCopy ?? [[template.headlines[0], "为日常多一个选择"], [template.headlines[1], "看看它适不适合你的日常"]];
  const selected = new Set(selectedBenefitIds);
  const points = product.benefits.flatMap((benefit) => {
    if (!selected.has(benefit.id) || !isConfirmedAdBenefit(product, benefit)) return [];
    const text = localize(benefit, language);
    if (!text) return [];
    return [{ text, benefit, evidenceIds: marketSources(benefit, text, evidence, market.candidate.country) }];
  });
  let variants: CreativeResult["variants"] = [
    { headline: headlines[0][0], headlineZh: headlines[0][1] },
    { headline: headlines[1][0], headlineZh: headlines[1][1] },
  ];
  if (headlineBenefitIds) {
    const [a, b] = headlineBenefitIds.map((id) => points.find(({ benefit }) => benefit.id === id));
    if (!a || !b || a.text.length > 95 || b.text.length > 95) {
      throw new AdBenefitError("离线模板无法生成所选卖点的短标题。请改用简短的当地语言卖点、其他卖点或其他语言。");
    }
    if (normalizeAdClaim(a.text) === normalizeAdClaim(b.text)) {
      throw new AdBenefitError("两个卖点的本地语言标题相同，请改选不同卖点。");
    }
    const headlineFor = ({ text, benefit }: typeof a) => ({
      headline: text.charAt(0).toLocaleUpperCase(language) + text.slice(1),
      headlineZh: benefit.text,
      benefitId: benefit.id,
    });
    variants = [headlineFor(a), headlineFor(b)];
  }
  const bodyPoints = points.filter(({ benefit }) => !headlineBenefitIds?.includes(benefit.id));
  const allowance = calculateAdAllowance(market.costs);
  return {
    mode: request.mode === "live" ? "manual" : request.mode,
    variants,
    body: bodyPoints.length ? `${template.features} · ${bodyPoints.map(({ text }) => text).join(" · ")}` : template.intro,
    bodyZh: bodyPoints.length ? `产品特点 · ${bodyPoints.map(({ benefit }) => benefit.text).join(" · ")}` : "看看详细信息，找到适合自己使用方式的商品。",
    cta: template.cta,
    ctaZh: "查看详情",
    claims: points.map(({ text, benefit, evidenceIds }) => ({
      text: variants.find(({ benefitId }) => benefitId === benefit.id)?.headline ?? text, benefitId: benefit.id, evidenceIds,
    })),
    plan: {
      audience: market.audience,
      channel,
      reason: channel === "Google Shopping"
        ? "以当地品类关键词触达正在找同类商品的人，商品名、主图和含运价使用同一口径。"
        : "用同一产品图展示使用场景，锁定相同受众、预算和版位，两组只换标题。",
      budget: Math.max(0, Math.round((allowance ?? 0) * 8)),
      currency: market.costs.currency,
      metrics: ["花费", "点击数", "归因订单数", "每笔归因订单广告费"],
    },
  };
}

export function supportsDemoLanguage(language: string): boolean {
  return Object.hasOwn(templates, language.toLowerCase().split(/[-_]/)[0]);
}
