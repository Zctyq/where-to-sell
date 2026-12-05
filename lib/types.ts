export type SampleId = "fan" | "backpack";
export type DataMode = "demo" | "manual" | "live";
export type SourceMode = DataMode;
export type SearchSource = "zhihu-web" | "zhihu-community" | "tavily" | "public-snapshot" | "storefront";
export type Verdict = "trial" | "adjust" | "research";

export interface SellingPoint {
  id: string;
  text: string;
}

export interface Product {
  supplierText?: string;
  confirmedSpecs?: string[];
  sampleId?: SampleId;
  name: string;
  use: string;
  benefits: SellingPoint[];
  planned: string[];
  changes: string[];
  price: number | null;
  cost: number | null;
  currency: string;
  answers: Record<string, string>;
}

export interface Question {
  id: string;
  text: string;
  placeholder?: string;
}

export interface Candidate {
  country: string;
  name: string;
  currency: string;
  language: string;
  languageName: string;
  reason: string;
  researchFocus: string;
  queryTerms: string[];
}

export interface QuoteSource {
  title: string;
  url: string;
  quote: string;
  date: string;
  origin: "archive" | "search" | "lead" | "page";
}

export interface QuoteCheck {
  status: "conflict" | "supported" | "unresolved";
  reason: string;
  sources: QuoteSource[];
  notice?: string;
}

export interface EvidencePrice {
  sellerExcluded?: boolean;
  reviewPending?: boolean;
  checked?: { key: string; result: QuoteCheck };
  matchNote?: string;
  amount: number;
  currency: string;
  shipping: "included" | "excluded" | "unknown";
  shippingAmount?: number;
  shippingNote?: string;
  shippingUrl?: string;
  referenceOnly?: boolean;
  fx?: { rate: number; toCurrency: string; date: string; source?: "manual" };
}

export interface Evidence {
  id: string;
  country: string;
  product: string;
  title: string;
  quote: string;
  url: string;
  date: string;
  marketScope?: string;
  sourceNote?: string;
  mode: SourceMode;
  source?: SearchSource;
  kind: "price" | "demand" | "barrier";
  price?: EvidencePrice;
}

export interface Finding {
  text: string;
  evidenceIds: string[];
}

export interface Adaptation {
  id: string;
  category: string;
  observation: Finding;
  change: string;
  validation: string;
  feasible: boolean;
}

export interface Costs {
  currency: string;
  revenue: number | null;
  product: number | null;
  fulfillment: number | null;
  fees: number | null;
  returns: number | null;
  profit: number | null;
}

export interface Market {
  aiReview?: { observation: Finding; nextCheck: string; reconsider: string };
  candidate: Candidate;
  audience: string;
  demand: Finding;
  obstacle: Finding;
  rationale: Finding;
  reversal: string;
  missing: string[];
  adaptations: Adaptation[];
  costs: Costs;
  checkoutPrice: number | null;
}

export interface Proposal {
  supplierFacts?: { spec: string; quote: string }[];
  questions: Question[];
  candidates: Candidate[];
  mode: DataMode;
  productName?: string;
}

export interface Analysis extends Proposal {
  modelAvailable?: boolean;
  markets: Market[];
  evidence: Evidence[];
}

export interface AnalyzeRequest {
  product: Product;
  countries?: string[];
  phase?: "propose" | "research";
  proposal?: Proposal;
  forceManual?: boolean;
}

export interface Sample {
  id: SampleId;
  label: string;
  description: string;
  image: string;
  product: Product;
}
