import type { AuditItem, BriefAnalysis } from '../engine/types';

export interface ScopeKitRule {
  id: string;
  phrase: string;
  category: string;
  severity: 'critical' | 'warning';
  explanation: string;
  question: string;
  enabled: boolean;
  builtIn?: boolean;
}

export interface QuoteGuardrails {
  studioName: string;
  revisionRounds: string;
  paymentTerms: string;
  contentClause: string;
  validityWindow: string;
}

export interface ScopeKitConfig {
  rules: ScopeKitRule[];
  guardrails: QuoteGuardrails;
}

const SCOPE_KIT_STORAGE_KEY = 'briefready_scope_kit_v1';

export const DEFAULT_SCOPE_KIT: ScopeKitConfig = {
  rules: [
    {
      id: 'sk-asap',
      phrase: 'asap',
      category: 'Vague Timeline',
      severity: 'critical',
      explanation: 'Urgency slang with no calendar target date — causes rushed delivery disputes.',
      question: 'What exact calendar launch date do you need instead of "ASAP"?',
      enabled: true,
      builtIn: true,
    },
    {
      id: 'sk-viral',
      phrase: 'go viral',
      category: 'Unmeasurable Outcome',
      severity: 'critical',
      explanation: 'Promises an unpredictable marketing outcome outside deliverable scope.',
      question: 'What concrete deliverable or KPI should we measure instead of "going viral"?',
      enabled: true,
      builtIn: true,
    },
    {
      id: 'sk-like-apple',
      phrase: 'like apple',
      category: 'Unbounded Reference',
      severity: 'warning',
      explanation: 'Enterprise brand reference without specifying which layout or interaction detail to borrow.',
      question: 'Which specific section or layout feel from Apple are you hoping to match?',
      enabled: true,
      builtIn: true,
    },
    {
      id: 'sk-cheap',
      phrase: 'cheap',
      category: 'Budget Ambiguity',
      severity: 'warning',
      explanation: 'Signals price sensitivity without naming a concrete budget band or MVP trade-off.',
      question: 'What target budget range are you working with so we can scope the right MVP?',
      enabled: true,
      builtIn: true,
    },
    {
      id: 'sk-just-a-quick',
      phrase: 'just a quick',
      category: 'Scope Minimization',
      severity: 'warning',
      explanation: 'Often hides multi-day integration or edge-case work behind casual framing.',
      question: 'Could you list the exact screens or user actions included in this quick task?',
      enabled: true,
      builtIn: true,
    },
    {
      id: 'sk-exposure',
      phrase: 'for exposure',
      category: 'Compensation Risk',
      severity: 'critical',
      explanation: 'Implies unpaid or non-monetary compensation instead of a clear fee structure.',
      question: 'Can you confirm the paid project budget and payment milestones for this engagement?',
      enabled: true,
      builtIn: true,
    },
  ],
  guardrails: {
    studioName: 'Independent Studio',
    revisionRounds: 'Includes 2 rounds of consolidated revisions per milestone.',
    paymentTerms: '50% deposit to lock schedule, 50% upon sign-off prior to launch handover.',
    contentClause: 'Client provides final copy, logos, and imagery at least 3 business days before build.',
    validityWindow: 'Quote and availability remain valid for 14 calendar days.',
  },
};

export function loadScopeKit(): ScopeKitConfig {
  try {
    const raw = window.localStorage.getItem(SCOPE_KIT_STORAGE_KEY);
    if (!raw) return DEFAULT_SCOPE_KIT;
    const parsed = JSON.parse(raw) as Partial<ScopeKitConfig>;
    return {
      rules: Array.isArray(parsed.rules) && parsed.rules.length > 0 ? parsed.rules : DEFAULT_SCOPE_KIT.rules,
      guardrails: {
        ...DEFAULT_SCOPE_KIT.guardrails,
        ...(parsed.guardrails ?? {}),
      },
    };
  } catch {
    return DEFAULT_SCOPE_KIT;
  }
}

export function saveScopeKit(kit: ScopeKitConfig): void {
  try {
    window.localStorage.setItem(SCOPE_KIT_STORAGE_KEY, JSON.stringify(kit));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Applies enabled custom Scope Kit rules deterministically against an analysis
 * without duplicating terms already flagged by the core engine.
 */
export function applyScopeKitToAnalysis(
  analysis: BriefAnalysis,
  kit: ScopeKitConfig,
): BriefAnalysis {
  const enabledRules = kit.rules.filter((r) => r.enabled && r.phrase.trim().length >= 2);
  if (enabledRules.length === 0) return analysis;

  const text = analysis.originalRequest;
  const lower = text.toLowerCase();
  const existingQuotes = new Set(
    analysis.auditItems
      .map((i) => i.sourceQuote?.trim().toLowerCase())
      .filter((q): q is string => Boolean(q)),
  );

  const addedAuditItems: AuditItem[] = [];
  const addedQuestions = [...analysis.questions];

  for (const rule of enabledRules) {
    const needle = rule.phrase.trim().toLowerCase();
    const idx = lower.indexOf(needle);
    if (idx < 0) continue;

    const exactSlice = text.slice(idx, idx + needle.length);
    if (existingQuotes.has(exactSlice.toLowerCase())) continue;

    // Ensure word boundary for short single-word phrases like "asap"
    const beforeChar = idx > 0 ? lower[idx - 1] : ' ';
    const afterChar = idx + needle.length < lower.length ? lower[idx + needle.length] : ' ';
    const isWordChar = (c: string) => /[a-z0-9]/i.test(c);
    if (isWordChar(beforeChar) || isWordChar(afterChar)) continue;

    existingQuotes.add(exactSlice.toLowerCase());
    addedAuditItems.push({
      id: `audit-sk-${rule.id}-${idx}`,
      status: 'unclear',
      category: `${rule.category} (Guardrail)`,
      title: `Guardrail rule: “${exactSlice}”`,
      detail: rule.explanation,
      sourceQuote: exactSlice,
      span: {
        quote: exactSlice,
        start: idx,
        end: idx + needle.length,
      },
      verified: true,
    });

    const alreadyHasQ = addedQuestions.some(
      (q) => q.question.trim().toLowerCase() === rule.question.trim().toLowerCase(),
    );
    if (!alreadyHasQ) {
      addedQuestions.push({
        id: `q-sk-${rule.id}`,
        priority: rule.severity === 'critical' ? 'quote_blocker' : 'execution_detail',
        question: rule.question,
        rationale: `Triggered by your Studio Guardrail for “${exactSlice}”.`,
        included: true,
      });
    }
  }

  if (addedAuditItems.length === 0) return analysis;

  return {
    ...analysis,
    auditItems: [...addedAuditItems, ...analysis.auditItems],
    questions: addedQuestions,
  };
}

export function formatGuardrailsBlock(guardrails: QuoteGuardrails): string {
  return [
    `Standard Terms (${guardrails.studioName}):`,
    `- Revisions: ${guardrails.revisionRounds}`,
    `- Payment: ${guardrails.paymentTerms}`,
    `- Content & Assets: ${guardrails.contentClause}`,
    `- Validity: ${guardrails.validityWindow}`,
  ].join('\n');
}
