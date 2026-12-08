import {
  CORE_BRIEF_DIMENSIONS,
  type AuditItem,
  type BriefDimensionKey,
  type BriefField,
  type DeliverableItem,
  type QuoteSpan,
  type ReadinessSummary,
} from './types.ts';

export const TO_BE_CONFIRMED = 'To be confirmed';

/**
 * Programmatically locates a verbatim quote inside the original request.
 * Never fabricates or approximates a span: if not found verbatim, returns null.
 */
export function findVerbatimSpan(originalText: string, rawQuote: string | undefined): QuoteSpan | null {
  if (!rawQuote) return null;
  // Strip surrounding quotation marks that LLMs occasionally wrap around quotes
  const cleaned = rawQuote.trim().replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, '').trim();
  if (cleaned.length < 2) return null;

  // 1. Exact case-sensitive match
  const exactIdx = originalText.indexOf(cleaned);
  if (exactIdx !== -1) {
    return {
      quote: originalText.slice(exactIdx, exactIdx + cleaned.length),
      start: exactIdx,
      end: exactIdx + cleaned.length,
    };
  }

  // 2. Exact case-insensitive match (preserves original casing slice from source)
  const lowerOriginal = originalText.toLowerCase();
  const lowerCleaned = cleaned.toLowerCase();
  const ciIdx = lowerOriginal.indexOf(lowerCleaned);
  if (ciIdx !== -1) {
    return {
      quote: originalText.slice(ciIdx, ciIdx + cleaned.length),
      start: ciIdx,
      end: ciIdx + cleaned.length,
    };
  }

  // 3. Whitespace-tolerant regex match (only allows differing spaces/newlines between exact tokens)
  const escapedTokens = cleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escapedTokens.length >= 2) {
    const pattern = new RegExp(escapedTokens.join('\\s+'), 'i');
    const match = pattern.exec(originalText);
    if (match && match.index !== undefined) {
      return {
        quote: originalText.slice(match.index, match.index + match[0].length),
        start: match.index,
        end: match.index + match[0].length,
      };
    }
  }

  return null;
}

export interface GroundingVerificationOutput {
  verifiedAudit: AuditItem[];
  ungroundedAuditItems: AuditItem[];
  verifiedBriefFields: BriefField[];
  ungroundedBriefKeys: BriefDimensionKey[];
  verifiedDeliverables: DeliverableItem[];
  totalClaimsChecked: number;
  verifiedCount: number;
  blockedCount: number;
}

/**
 * Agent 4: Deterministic Quote-Grounding Verifier & Brief Purity Enforcer.
 * Mathematically blocks any Confirmed or Unclear claim that lacks a verbatim substring
 * in the original text, and hardcodes any unverified brief slot to "To be confirmed".
 */
export function verifyAndEnforceGrounding(
  originalText: string,
  candidateAudit: AuditItem[],
  candidateBriefFields: Partial<Record<BriefDimensionKey, { value: string; sourceQuote?: string }>>,
  candidateDeliverables: DeliverableItem[],
): GroundingVerificationOutput {
  const verifiedAudit: AuditItem[] = [];
  const ungroundedAuditItems: AuditItem[] = [];

  let totalClaimsChecked = 0;
  let verifiedCount = 0;
  let blockedCount = 0;

  for (const item of candidateAudit) {
    if (item.status === 'missing') {
      verifiedAudit.push({
        ...item,
        sourceQuote: undefined,
        span: undefined,
        verified: true,
      });
      continue;
    }

    totalClaimsChecked += 1;
    const span = findVerbatimSpan(originalText, item.sourceQuote);

    if (span) {
      verifiedCount += 1;
      verifiedAudit.push({
        ...item,
        sourceQuote: span.quote,
        span,
        verified: true,
      });
    } else {
      blockedCount += 1;
      ungroundedAuditItems.push({ ...item, verified: false });
    }
  }

  // Enforce Brief Purity across all 6 core dimensions
  const ungroundedBriefKeys: BriefDimensionKey[] = [];
  const verifiedBriefFields: BriefField[] = CORE_BRIEF_DIMENSIONS.map((dim) => {
    const candidate = candidateBriefFields[dim.key];
    if (
      candidate &&
      candidate.value &&
      candidate.value.trim().toLowerCase() !== TO_BE_CONFIRMED.toLowerCase()
    ) {
      totalClaimsChecked += 1;
      const span = findVerbatimSpan(originalText, candidate.sourceQuote);
      if (span) {
        verifiedCount += 1;
        return {
          key: dim.key,
          label: dim.label,
          value: candidate.value.trim(),
          status: 'confirmed',
          sourceQuote: span.quote,
          span,
          resolvedVia: 'original',
        };
      }
      blockedCount += 1;
      ungroundedBriefKeys.push(dim.key);
    }

    return {
      key: dim.key,
      label: dim.label,
      value: TO_BE_CONFIRMED,
      status: 'to_be_confirmed',
    };
  });

  // Enforce grounding on Confirmed deliverables; downgrade ungrounded ones to To be confirmed
  const verifiedDeliverables: DeliverableItem[] = candidateDeliverables.map((del, idx) => {
    if (del.status === 'confirmed') {
      const span = findVerbatimSpan(originalText, del.sourceQuote);
      if (span) {
        return {
          ...del,
          id: del.id || `del-${idx + 1}`,
          sourceQuote: span.quote,
          status: 'confirmed',
        };
      }
      return {
        ...del,
        id: del.id || `del-${idx + 1}`,
        sourceQuote: undefined,
        status: 'to_be_confirmed',
      };
    }
    return {
      ...del,
      id: del.id || `del-${idx + 1}`,
      sourceQuote: undefined,
      status: 'to_be_confirmed',
    };
  });

  return {
    verifiedAudit,
    ungroundedAuditItems,
    verifiedBriefFields,
    ungroundedBriefKeys,
    verifiedDeliverables,
    totalClaimsChecked,
    verifiedCount,
    blockedCount,
  };
}

export function computeReadiness(
  briefFields: BriefField[],
  ambiguityScore: number,
  unclearCount: number,
): ReadinessSummary {
  const totalDimensions = CORE_BRIEF_DIMENSIONS.length;
  const confirmedCount = briefFields.filter((f) => f.status === 'confirmed').length;

  let riskLevel: ReadinessSummary['riskLevel'];
  if (confirmedCount >= totalDimensions) {
    riskLevel = 'Ready to Quote';
  } else if (confirmedCount <= 2 || (ambiguityScore >= 0.72 && confirmedCount <= 3)) {
    riskLevel = 'High Ambiguity Risk';
  } else if (confirmedCount <= 4 || unclearCount >= 2) {
    riskLevel = 'Moderate Ambiguity Risk';
  } else {
    riskLevel = 'Ready to Quote';
  }

  return {
    confirmedCount,
    totalDimensions,
    riskLevel,
    ambiguityScore,
  };
}
