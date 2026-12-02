import type { DataMode, SearchSource } from "./types";

export const searchSourceLabel: Record<SearchSource, string> = {
  "zhihu-web": "知乎全网搜索",
  "zhihu-community": "知乎社区搜索",
  tavily: "Tavily 全网搜索",
  "public-snapshot": "公开原文存档",
  storefront: "当地店铺实时商品接口",
};

export function isZhihuCommunity(item: { source?: string; url: string }): boolean {
  if (item.source === "zhihu-community") return true;
  try {
    const hostname = new URL(item.url).hostname.toLowerCase().replace(/\.$/, "");
    return hostname === "zhihu.com" || hostname.endsWith(".zhihu.com");
  } catch {
    return false;
  }
}

export const modeLabel: Record<DataMode, string> = {
  demo: "演示数据",
  manual: "用户填报",
  live: "实时检索",
};

const isoRegions = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW";
const names = new Intl.DisplayNames(["zh-CN"], { type: "region" });
export const countryOptions = isoRegions.split(" ").map((code) => ({
  code,
  name: names.of(code) ?? code,
})).sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));

export function numberValue(value: string) {
  const parsed = Number(value);
  return value.trim() === "" || !Number.isFinite(parsed) || parsed < 0 ? null : parsed;
}

export function amount(value: number, currency: string) {
  return `${currency} ${new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value)}`;
}

export function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
}

export function externalUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}
