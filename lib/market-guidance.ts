import type { Analysis, Candidate, Finding, Proposal } from "./types";

// Apply to generated advice and older drafts. Seller input and source excerpts are kept verbatim.
export function isCampaignAdvice(value: string) {
  return /获客|试投|投流|买量|投放(?:预算|渠道|素材|策略)|广告(?!牌|屏|机|板|灯|布)|\b(?:CPA|CAC|ROAS|ad(?:s|vertising)? (?:spend|budget|campaign|cost)|customer acquisition)\b/iu.test(value);
}

function candidateGuidance(candidate: Candidate): Candidate {
  return { ...candidate,
    reason: isCampaignAdvice(candidate.reason) ? "核对当地是否有同类报价和具体购买需求。" : candidate.reason,
    researchFocus: isCampaignAdvice(candidate.researchFocus) ? "同规格含运报价与当地买家反馈" : candidate.researchFocus,
    queryTerms: candidate.queryTerms.filter((term) => !isCampaignAdvice(term)),
  };
}

export function productGuidance(proposal: Proposal): Proposal {
  return { ...proposal, candidates: proposal.candidates.map(candidateGuidance),
    questions: proposal.questions.filter((q) => !isCampaignAdvice(q.text) && !isCampaignAdvice(q.placeholder ?? "")),
  };
}

function findingGuidance(finding: Finding, fallback: string): Finding {
  if (finding.text.startsWith("用户填报 · ") || !isCampaignAdvice(finding.text)) return finding;
  return { text: fallback, evidenceIds: [] };
}

export function marketGuidance(analysis: Analysis): Analysis {
  return { ...analysis, ...productGuidance(analysis), markets: analysis.markets.map((market) => {
    const review = market.aiReview;
    return { ...market, candidate: candidateGuidance(market.candidate),
      audience: isCampaignAdvice(market.audience) ? "目标人群待验证" : market.audience,
      demand: findingGuidance(market.demand, "待核对当地买家的使用需求。"),
      obstacle: findingGuidance(market.obstacle, "待核对配送或使用障碍。"),
      rationale: findingGuidance(market.rationale, "请结合当地报价、买家反馈和每单利润判断。"),
      reversal: isCampaignAdvice(market.reversal) ? "如果当地含运报价或实际履约费发生变化，重新比较每单利润。" : market.reversal,
      missing: market.missing.filter((item) => !isCampaignAdvice(item)),
      adaptations: market.adaptations.filter((a) => ![a.category, a.change, a.validation, a.observation.text].some(isCampaignAdvice)),
      aiReview: review && [review.observation.text, review.nextCheck, review.reconsider].some(isCampaignAdvice) ? undefined : review,
    };
  }) };
}
