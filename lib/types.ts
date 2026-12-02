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

export interface EvidencePrice {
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
  questions: Question[];
  candidates: Candidate[];
  mode: DataMode;
  productName?: string;
}

export interface Analysis extends Proposal {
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

export interface CreativeRequest {
  product: Product;
  market: Market;
  mode: DataMode;
  evidence: Evidence[];
  selectedBenefitIds: string[];
  headlineBenefitIds?: [string, string];
  language: string;
  channel: string;
}

export interface CreativeVariant {
  headline: string;
  headlineZh: string;
  benefitId?: string;
}

export interface ClaimReference {
  benefitId: string;
  text: string;
  evidenceIds: string[];
}

export interface CreativeResult {
  mode: DataMode;
  variants: [CreativeVariant, CreativeVariant];
  body: string;
  bodyZh: string;
  cta: string;
  ctaZh: string;
  claims: ClaimReference[];
  plan: {
    audience: string;
    channel: string;
    reason: string;
    budget: number;
    currency: string;
    metrics: string[];
  };
}

export interface Sample {
  id: SampleId;
  label: string;
  description: string;
  image: string;
  product: Product;
}
