import type {
  AuditItem,
  BriefAnalysis,
  BriefDimensionKey,
  ClientQuestion,
  ScopeTension,
} from './types.ts';

export interface ClashSolutionItem {
  id: string;
  tension: ScopeTension;
  solutionTip: string;
  solutionQuestion: string;
  dimensionKey: BriefDimensionKey;
}

export interface ProblemSolutionCard {
  id: string;
  auditItem: AuditItem;
  kind: 'vague' | 'missing';
  solutionLabel: string;
  solutionTip: string;
  solutionQuestion: string;
  canInlineSolve: boolean;
}

export interface ProblemSolutionModules {
  clashes: ClashSolutionItem[];
  vagueProblems: ProblemSolutionCard[];
  missingProblems: ProblemSolutionCard[];
  confirmedItems: AuditItem[];
  totalOpenProblems: number;
}

const DEFAULT_DIMENSION_SOLUTIONS: Record<
  BriefDimensionKey,
  { tip: string; question: string }
> = {
  deliverable: {
    tip: 'Confirm the exact finished product before quoting.',
    question: 'What exact deliverable do you expect at handover (e.g., website, web app, or Figma designs)?',
  },
  pages_scope: {
    tip: 'Lock an exact page or screen count so extra pages can be billed separately.',
    question: 'How many exact pages or screens do you need included in this first version?',
  },
  core_features: {
    tip: 'List only named features to prevent hidden integrations later.',
    question: 'Which core features are must-haves for launch (e.g., contact form, payments, login, blog)?',
  },
  content_owner: {
    tip: 'Agree upfront who writes copy and provides images so the build does not stall.',
    question: 'Will you provide the text, logo, and photos, or should content creation be quoted separately?',
  },
  target_deadline: {
    tip: 'Replace vague urgency with a real calendar date and milestone dates.',
    question: 'What specific target launch date are you aiming for, and is there a hard event deadline?',
  },
  definition_of_done: {
    tip: 'Define handover format, hosting owner, and revision cap before starting.',
    question: 'What counts as finished (e.g., live deployment on your domain, source files, and 2 revision rounds)?',
  },
};

function findMatchingQuestion(
  item: AuditItem,
  questions: ClientQuestion[],
  preferQuoteFirst = false,
): string | null {
  if (preferQuoteFirst && item.sourceQuote) {
    const quoteLower = item.sourceQuote.toLowerCase();
    const byQuote = questions.find((q) => q.question.toLowerCase().includes(quoteLower));
    if (byQuote) return byQuote.question;
    return null;
  }

  if (item.dimensionKey) {
    const byDim = questions.find((q) => q.dimensionKey === item.dimensionKey);
    if (byDim) return byDim.question;
  }

  if (item.sourceQuote) {
    const quoteLower = item.sourceQuote.toLowerCase();
    const byQuote = questions.find((q) => q.question.toLowerCase().includes(quoteLower));
    if (byQuote) return byQuote.question;
  }

  if (item.ambiguityCategory === 'subjective_aesthetic') {
    const styleQ = questions.find((q) => /example|style|reference|look|design/i.test(q.question));
    if (styleQ) return styleQ.question;
  }
  if (item.ambiguityCategory === 'vague_timeline') {
    const timeQ = questions.find((q) => /date|launch|deadline|timeline/i.test(q.question));
    if (timeQ) return timeQ.question;
  }

  return null;
}

function buildVagueSolution(
  item: AuditItem,
  questions: ClientQuestion[],
): { tip: string; question: string } {
  const matched = findMatchingQuestion(item, questions, true);
  const quote = item.sourceQuote ? `“${item.sourceQuote}”` : 'this phrase';

  switch (item.ambiguityCategory) {
    case 'subjective_aesthetic':
      return {
        tip: `Ask for 1–2 live reference links so ${quote} becomes concrete visual criteria.`,
        question:
          matched ??
          `Could you share 1–2 example websites or designs that show what ${quote} means to you?`,
      };
    case 'vague_timeline':
      return {
        tip: `Pin ${quote} to an exact calendar launch date or target speed benchmark before committing.`,
        question:
          matched ??
          `When you say ${quote}, do you have an exact target launch date or a specific speed benchmark in mind?`,
      };
    case 'unbounded_scope':
      return {
        tip: `Define exact limits around ${quote} (counts, roles, or features) to stop scope creep.`,
        question:
          matched ??
          `To make sure we quote ${quote} accurately, what exact pages and features should be included in version 1?`,
      };
    case 'unmeasured_outcome':
      return {
        tip: `Clarify the measurable goal behind ${quote} so success is clear at handover.`,
        question:
          matched ??
          `How will we measure ${quote} — is there a specific speed target, benchmark, or outcome you want to verify?`,
      };
    default:
      return {
        tip: `Clarify ${quote} in concrete, testable terms before estimating.`,
        question:
          matched ??
          `Could you clarify what ${quote} means in concrete terms so we can estimate accurately?`,
      };
  }
}

/**
 * Organizes a BriefAnalysis into clean, modularized Problem -> Solution sections
 * for the right-hand workspace pane.
 */
export function buildProblemSolutionModules(
  analysis: BriefAnalysis,
): ProblemSolutionModules {
  const clashes: ClashSolutionItem[] = analysis.tensions.map((tension) => {
    const timelineQ =
      analysis.questions.find((q) => q.dimensionKey === 'target_deadline')?.question ??
      `Given the requested features ("${tension.highScopeQuote}"), would you prefer a phased launch or a later target date than "${tension.constraintQuote}"?`;

    return {
      id: `clash-${tension.id}`,
      tension,
      solutionTip:
        'Split into a smaller Phase 1 MVP with only core features, or adjust the timeline/budget before quoting.',
      solutionQuestion: timelineQ,
      dimensionKey: 'target_deadline',
    };
  });

  const vagueProblems: ProblemSolutionCard[] = analysis.auditItems
    .filter((item) => item.status === 'unclear')
    .map((item) => {
      const sol = buildVagueSolution(item, analysis.questions);

      return {
        id: `prob-${item.id}`,
        auditItem: item,
        kind: 'vague',
        solutionLabel: 'How to clarify',
        solutionTip: sol.tip,
        solutionQuestion: sol.question,
        canInlineSolve: true,
      };
    });

  const missingProblems: ProblemSolutionCard[] = analysis.auditItems
    .filter((item) => item.status === 'missing')
    .map((item) => {
      const dimKey = item.dimensionKey ?? 'pages_scope';
      const fallback = DEFAULT_DIMENSION_SOLUTIONS[dimKey];
      const matched = findMatchingQuestion(item, analysis.questions);

      return {
        id: `prob-${item.id}`,
        auditItem: item,
        kind: 'missing',
        solutionLabel: 'How to fix before quoting',
        solutionTip: fallback.tip,
        solutionQuestion: matched ?? fallback.question,
        canInlineSolve: Boolean(item.dimensionKey),
      };
    });

  const confirmedItems = analysis.auditItems.filter((item) => item.status === 'confirmed');

  return {
    clashes,
    vagueProblems,
    missingProblems,
    confirmedItems,
    totalOpenProblems: clashes.length + vagueProblems.length + missingProblems.length,
  };
}
