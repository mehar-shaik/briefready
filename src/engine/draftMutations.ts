import { gradeBrief } from './grader';
import { TO_BE_CONFIRMED } from './groundingVerifier';
import type {
  AuditItem,
  BriefAnalysis,
  BriefDimensionKey,
  ReplyResolutionItem,
  SolveProgressEvent,
} from './types';

/**
 * Pure, deterministic state transition helpers for BriefAnalysis drafts.
 * Extracted from UI orchestration so every brief mutation is unit-testable
 * and keeps readiness, ambiguity scores, audit items, and questions in sync.
 */

export function recomputeReadiness(
  draft: BriefAnalysis,
  overrideAmbiguityScore?: number,
): BriefAnalysis['readiness'] {
  const confirmedCount = draft.briefFields.filter((f) => f.status === 'confirmed').length;
  const remainingUnclear = draft.auditItems.filter((a) => a.status === 'unclear').length;

  let ambiguityScore = overrideAmbiguityScore ?? draft.mlSummary.overallAmbiguityScore;
  if (overrideAmbiguityScore === undefined) {
    if (remainingUnclear === 0) {
      ambiguityScore = Math.min(ambiguityScore, 0.2);
    }
  }

  const riskLevel: BriefAnalysis['readiness']['riskLevel'] =
    confirmedCount >= 5 && draft.tensions.length === 0 && remainingUnclear === 0
      ? 'Ready to Quote'
      : confirmedCount >= 3 && draft.tensions.length === 0
        ? 'Moderate Ambiguity Risk'
        : 'High Ambiguity Risk';

  return {
    ...draft.readiness,
    confirmedCount,
    ambiguityScore,
    riskLevel,
  };
}

export function buildSolveProgressEvent(
  beforeDraft: BriefAnalysis,
  afterDraft: BriefAnalysis,
  label: string,
  answer: string,
  questionAsked?: string,
): SolveProgressEvent {
  const beforeGrade = gradeBrief(beforeDraft);
  const afterGrade = gradeBrief(afterDraft);
  return {
    id: `solve-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    draftId: afterDraft.id,
    label,
    answer,
    questionAsked,
    beforeScore: beforeGrade.score,
    afterScore: afterGrade.score,
    beforeLetter: beforeGrade.letter,
    afterLetter: afterGrade.letter,
  };
}

export function applyBriefFieldUpdate(
  draft: BriefAnalysis,
  key: BriefDimensionKey,
  value: string,
  options?: { questionAsked?: string },
): { updated: BriefAnalysis; solveEvent: SolveProgressEvent | null } {
  const trimmed = value.trim();
  const isConfirmed =
    trimmed.length > 0 && trimmed.toLowerCase() !== TO_BE_CONFIRMED.toLowerCase();
  const targetField = draft.briefFields.find((f) => f.key === key);
  const fieldLabel = targetField?.label ?? key;

  const updatedFields = draft.briefFields.map((f) =>
    f.key === key
      ? {
          ...f,
          value: isConfirmed ? trimmed : TO_BE_CONFIRMED,
          status: isConfirmed ? ('confirmed' as const) : ('to_be_confirmed' as const),
          resolvedVia: isConfirmed ? ('manual' as const) : undefined,
        }
      : f,
  );

  let updatedAudit = draft.auditItems.filter(
    (a) => !(a.dimensionKey === key && (a.status === 'missing' || a.status === 'confirmed')),
  );

  if (isConfirmed) {
    updatedAudit = [
      {
        id: `audit-confirmed-${key}`,
        status: 'confirmed',
        dimensionKey: key,
        category: fieldLabel,
        title: fieldLabel,
        detail: trimmed,
        sourceQuote: targetField?.sourceQuote,
        span: targetField?.span,
        questionAsked: options?.questionAsked,
        resolvedAnswer: trimmed,
        resolvedVia: 'manual',
        verified: true,
      },
      ...updatedAudit,
    ];
  } else {
    updatedAudit = [
      ...updatedAudit,
      {
        id: `audit-missing-${key}`,
        status: 'missing',
        dimensionKey: key,
        category: fieldLabel,
        title: `Missing: ${fieldLabel}`,
        detail: 'Not explicitly confirmed yet — locked to To be confirmed until clarified.',
        verified: true,
      },
    ];
  }

  const updatedQuestions = isConfirmed
    ? draft.questions.map((q) => (q.dimensionKey === key ? { ...q, included: false } : q))
    : draft.questions.map((q) => (q.dimensionKey === key ? { ...q, included: true } : q));

  const nextDraftBase: BriefAnalysis = {
    ...draft,
    updatedAt: new Date().toISOString(),
    briefFields: updatedFields,
    auditItems: updatedAudit,
    questions: updatedQuestions,
  };

  const nextDraft: BriefAnalysis = {
    ...nextDraftBase,
    readiness: recomputeReadiness(nextDraftBase),
  };

  const solveEvent = isConfirmed
    ? buildSolveProgressEvent(draft, nextDraft, fieldLabel, trimmed, options?.questionAsked)
    : null;

  return { updated: nextDraft, solveEvent };
}

export function applyVagueItemResolution(
  draft: BriefAnalysis,
  auditItemId: string,
  resolutionText: string,
  options?: { questionAsked?: string },
): { updated: BriefAnalysis; solveEvent: SolveProgressEvent | null } {
  const trimmed = resolutionText.trim();
  const target = draft.auditItems.find((a) => a.id === auditItemId);
  if (!trimmed || !target) return { updated: draft, solveEvent: null };

  const prevUnclearCount = draft.auditItems.filter((a) => a.status === 'unclear').length;
  const quoteLabel = target.sourceQuote ? `“${target.sourceQuote}”` : target.title;

  const updatedAudit: AuditItem[] = draft.auditItems.map((item) => {
    if (item.id !== auditItemId) return item;
    return {
      ...item,
      status: 'confirmed',
      title: `Clarified ${quoteLabel}`,
      detail: `Agreed concrete definition: ${trimmed}`,
      questionAsked: options?.questionAsked ?? item.questionAsked,
      resolvedAnswer: trimmed,
      resolvedVia: 'manual',
      verified: true,
    };
  });

  const remainingUnclearCount = updatedAudit.filter((a) => a.status === 'unclear').length;

  let updatedFields = draft.briefFields;
  let updatedDeliverables = draft.deliverables;
  let linkedDimKey = target.dimensionKey;

  if (!linkedDimKey && target.ambiguityCategory === 'vague_timeline') {
    linkedDimKey = 'target_deadline';
  }

  if (linkedDimKey) {
    const dimField = draft.briefFields.find((f) => f.key === linkedDimKey);
    if (dimField && dimField.status === 'to_be_confirmed') {
      updatedFields = draft.briefFields.map((f) =>
        f.key === linkedDimKey
          ? {
              ...f,
              value: trimmed,
              status: 'confirmed',
              resolvedVia: 'manual',
            }
          : f,
      );
      updatedDeliverables = draft.deliverables.map((d) =>
        d.text.toLowerCase().includes(dimField.label.toLowerCase())
          ? { ...d, status: 'confirmed' }
          : d,
      );
    }
  }

  const finalAudit = linkedDimKey
    ? updatedAudit.filter((a) => !(a.status === 'missing' && a.dimensionKey === linkedDimKey))
    : updatedAudit;

  const quoteNeedle = target.sourceQuote?.toLowerCase();
  const updatedQuestions = draft.questions.map((q) => {
    const matchesQuote = quoteNeedle && q.question.toLowerCase().includes(quoteNeedle);
    const matchesDim = linkedDimKey && q.dimensionKey === linkedDimKey;
    return matchesQuote || matchesDim ? { ...q, included: false } : q;
  });

  const nextAmbiguity =
    remainingUnclearCount === 0
      ? 0.2
      : prevUnclearCount > 0
        ? Math.max(
            0.22,
            Number(
              (
                draft.mlSummary.overallAmbiguityScore *
                (remainingUnclearCount / prevUnclearCount)
              ).toFixed(2),
            ),
          )
        : draft.mlSummary.overallAmbiguityScore;

  const nextDraftBase: BriefAnalysis = {
    ...draft,
    updatedAt: new Date().toISOString(),
    mlSummary: {
      ...draft.mlSummary,
      overallAmbiguityScore: nextAmbiguity,
    },
    briefFields: updatedFields,
    deliverables: updatedDeliverables,
    auditItems: finalAudit,
    questions: updatedQuestions,
  };

  const nextDraft: BriefAnalysis = {
    ...nextDraftBase,
    readiness: recomputeReadiness(nextDraftBase, nextAmbiguity),
  };

  const solveEvent = buildSolveProgressEvent(
    draft,
    nextDraft,
    `Clarified ${quoteLabel}`,
    trimmed,
    options?.questionAsked,
  );

  return { updated: nextDraft, solveEvent };
}

export function applyTensionResolution(
  draft: BriefAnalysis,
  tensionId: string,
  resolutionText: string,
  options?: { questionAsked?: string },
): { updated: BriefAnalysis; solveEvent: SolveProgressEvent | null } {
  const trimmed = resolutionText.trim();
  const target = draft.tensions.find((t) => t.id === tensionId);
  if (!trimmed || !target) return { updated: draft, solveEvent: null };

  const remainingTensions = draft.tensions.filter((t) => t.id !== tensionId);

  const resolvedAuditItem: AuditItem = {
    id: `audit-tension-resolved-${Date.now()}`,
    status: 'confirmed',
    category: 'Resolved Scope Clash',
    title: `Agreed trade-off: ${target.title}`,
    detail: trimmed,
    questionAsked: options?.questionAsked,
    resolvedAnswer: trimmed,
    resolvedVia: 'manual',
    verified: true,
  };

  const nextDraftBase: BriefAnalysis = {
    ...draft,
    updatedAt: new Date().toISOString(),
    tensions: remainingTensions,
    auditItems: [resolvedAuditItem, ...draft.auditItems],
    questions: draft.questions.map((q) =>
      q.question.toLowerCase().includes('mvp') || q.question.toLowerCase().includes('deadline')
        ? { ...q, included: false }
        : q,
    ),
  };

  const nextDraft: BriefAnalysis = {
    ...nextDraftBase,
    readiness: recomputeReadiness(nextDraftBase),
  };

  const solveEvent = buildSolveProgressEvent(
    draft,
    nextDraft,
    'Scope clash resolved',
    trimmed,
    options?.questionAsked,
  );

  return { updated: nextDraft, solveEvent };
}

export function applyReplyReconciliation(
  draft: BriefAnalysis,
  replyText: string,
  resolutions: ReplyResolutionItem[],
  newDeliverables: Array<{ text: string; sourceQuote: string }> = [],
): { updated: BriefAnalysis; resolvedCount: number; solveEvent: SolveProgressEvent | null } {
  if (resolutions.length === 0) {
    return { updated: draft, resolvedCount: 0, solveEvent: null };
  }

  const resolvedMap = new Map<BriefDimensionKey, ReplyResolutionItem>();
  for (const r of resolutions) {
    resolvedMap.set(r.dimensionKey, r);
  }

  const updatedFields = draft.briefFields.map((field) => {
    const match = resolvedMap.get(field.key);
    if (!match) return field;
    return {
      ...field,
      value: match.value,
      status: 'confirmed' as const,
      sourceQuote: match.sourceQuote,
      span: match.span,
      resolvedVia: 'client_reply' as const,
    };
  });

  const resolvedKeys = new Set<BriefDimensionKey>(resolvedMap.keys());
  const remainingAudit = draft.auditItems.filter(
    (item) => !(item.status === 'missing' && item.dimensionKey && resolvedKeys.has(item.dimensionKey)),
  );

  const newConfirmedAudit: AuditItem[] = resolutions.map((r) => {
    const fieldLabel = draft.briefFields.find((f) => f.key === r.dimensionKey)?.label ?? r.dimensionKey;
    return {
      id: `audit-reply-${r.dimensionKey}-${Date.now()}`,
      status: 'confirmed',
      dimensionKey: r.dimensionKey,
      category: fieldLabel,
      title: `Resolved via client reply: ${fieldLabel}`,
      detail: r.value,
      sourceQuote: r.sourceQuote,
      span: r.span,
      resolvedAnswer: r.value,
      resolvedVia: 'client_reply',
      verified: true,
    };
  });

  const updatedAudit = [...newConfirmedAudit, ...remainingAudit];
  const updatedQuestions = draft.questions.map((q) =>
    q.dimensionKey && resolvedKeys.has(q.dimensionKey) ? { ...q, included: false } : q,
  );

  const existingDeliverableTexts = new Set(draft.deliverables.map((d) => d.text.toLowerCase()));
  const appendedDeliverables = newDeliverables
    .filter((d) => !existingDeliverableTexts.has(d.text.toLowerCase()))
    .map((d, idx) => ({
      id: `del-reply-${Date.now()}-${idx}`,
      text: d.text,
      status: 'confirmed' as const,
      completed: false,
      sourceQuote: d.sourceQuote,
    }));

  const nextDraftBase: BriefAnalysis = {
    ...draft,
    updatedAt: new Date().toISOString(),
    briefFields: updatedFields,
    auditItems: updatedAudit,
    questions: updatedQuestions,
    deliverables: [...draft.deliverables, ...appendedDeliverables],
    replyHistory: [
      {
        id: `reply-${Date.now()}`,
        timestamp: new Date().toISOString(),
        replyText,
        resolvedDimensions: Array.from(resolvedKeys),
      },
      ...draft.replyHistory,
    ],
  };

  const nextDraft: BriefAnalysis = {
    ...nextDraftBase,
    readiness: recomputeReadiness(nextDraftBase),
  };

  const labels = resolutions
    .map((r) => draft.briefFields.find((f) => f.key === r.dimensionKey)?.label ?? r.dimensionKey)
    .join(', ');

  const solveEvent = buildSolveProgressEvent(
    draft,
    nextDraft,
    `Client reply locked ${resolutions.length} ${resolutions.length === 1 ? 'detail' : 'details'}`,
    labels,
  );

  return { updated: nextDraft, resolvedCount: resolutions.length, solveEvent };
}
