import { gradeBrief } from './grader';
import { TO_BE_CONFIRMED } from './groundingVerifier';
import type { BriefAnalysis, BriefDimensionKey } from './types';

export interface SolvedBriefEntry {
  id: string;
  kind: 'clarified_vague' | 'confirmed_detail' | 'original_fact';
  label: string;
  originalQuote?: string;
  questionAsked?: string;
  answer: string;
  dimensionKey?: BriefDimensionKey;
  resolvedVia: 'original' | 'manual' | 'client_reply';
}

export interface LiveRequestSummary {
  readinessPct: number;
  letterGrade: string;
  solvedEntries: SolvedBriefEntry[];
  userSolvedCount: number;
  confirmedEssentialsCount: number;
  totalEssentialsCount: number;
  openProblemsCount: number;
  assembledRequestText: string;
}

/**
 * Builds a clean, live view of everything confirmed & solved so far, plus
 * a ready-to-share updated brief summary combining the original message
 * with every answered clarification question.
 */
export function buildLiveRequestSummary(analysis: BriefAnalysis): LiveRequestSummary {
  const grade = gradeBrief(analysis);
  const solvedEntries: SolvedBriefEntry[] = [];
  const coveredDimensionKeys = new Set<BriefDimensionKey>();

  // 1. Confirmed core brief dimensions (prioritizing ones explicitly solved via questions / replies)
  for (const field of analysis.briefFields) {
    if (field.status !== 'confirmed' || !field.value || field.value === TO_BE_CONFIRMED) {
      continue;
    }
    coveredDimensionKeys.add(field.key);
    const matchingAudit = analysis.auditItems.find(
      (a) => a.status === 'confirmed' && a.dimensionKey === field.key,
    );
    const via = field.resolvedVia ?? matchingAudit?.resolvedVia ?? 'original';
    solvedEntries.push({
      id: `field-${field.key}`,
      kind: via === 'original' ? 'original_fact' : 'confirmed_detail',
      label: field.label,
      originalQuote: field.sourceQuote ?? matchingAudit?.sourceQuote,
      questionAsked: matchingAudit?.questionAsked,
      answer: field.value,
      dimensionKey: field.key,
      resolvedVia: via,
    });
  }

  // 2. Clarified vague words (audit items that were ambiguous quotes and now resolved)
  for (const item of analysis.auditItems) {
    if (item.status !== 'confirmed') continue;
    if (item.dimensionKey && coveredDimensionKeys.has(item.dimensionKey)) continue;

    const isClarifiedVague =
      item.resolvedVia === 'manual' ||
      Boolean(item.resolvedAnswer) ||
      item.title.startsWith('Clarified ');

    if (!isClarifiedVague) continue;

    const cleanAnswer =
      item.resolvedAnswer?.trim() ||
      item.detail.replace(/^Agreed concrete definition:\s*/i, '').trim() ||
      item.title;

    solvedEntries.push({
      id: `vague-${item.id}`,
      kind: 'clarified_vague',
      label: item.sourceQuote ? `Clarified “${item.sourceQuote}”` : item.category,
      originalQuote: item.sourceQuote,
      questionAsked: item.questionAsked,
      answer: cleanAnswer,
      resolvedVia: item.resolvedVia ?? 'manual',
    });
  }

  // Sort user-solved items first so newly answered details stay immediately visible at the top
  solvedEntries.sort((a, b) => {
    const rank = (e: SolvedBriefEntry) =>
      e.kind === 'confirmed_detail' ? 0 : e.kind === 'clarified_vague' ? 1 : 2;
    return rank(a) - rank(b);
  });

  const userSolvedCount = solvedEntries.filter((e) => e.resolvedVia !== 'original').length;
  const confirmedEssentialsCount = analysis.briefFields.filter(
    (f) => f.status === 'confirmed',
  ).length;
  const totalEssentialsCount = analysis.briefFields.length;
  const openProblemsCount =
    analysis.tensions.length + analysis.auditItems.filter((i) => i.status !== 'confirmed').length;

  // Build clean, compact "How your request reads now" summary
  const lines: string[] = [];
  lines.push(`Brief (${grade.score}% ready · Grade ${grade.letter})`);
  lines.push(`Original: "${analysis.originalRequest}"`);

  const confirmedFields = analysis.briefFields.filter((f) => f.status === 'confirmed');
  if (confirmedFields.length > 0) {
    lines.push('Confirmed:');
    for (const f of confirmedFields) {
      lines.push(`• ${f.label}: ${f.value}`);
    }
  }

  const clarifiedVague = solvedEntries.filter((e) => e.kind === 'clarified_vague');
  if (clarifiedVague.length > 0) {
    lines.push('Clarified:');
    for (const c of clarifiedVague) {
      const term = c.originalQuote ? `"${c.originalQuote}"` : c.label;
      lines.push(`• ${term} → ${c.answer}`);
    }
  }

  const pendingFields = analysis.briefFields.filter((f) => f.status !== 'confirmed');
  if (pendingFields.length > 0) {
    lines.push(`Still open: ${pendingFields.map((f) => f.label).join(', ')}`);
  }

  return {
    readinessPct: grade.score,
    letterGrade: grade.letter,
    solvedEntries,
    userSolvedCount,
    confirmedEssentialsCount,
    totalEssentialsCount,
    openProblemsCount,
    assembledRequestText: lines.join('\n'),
  };
}
