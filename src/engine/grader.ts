import { runOfflineBriefEngine } from './offlineEngine.ts';
import { BUILT_IN_SAMPLES } from './samples.ts';
import type { BriefAnalysis } from './types.ts';

export type BriefLetterGrade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface GradingRubricBreakdown {
  coveragePoints: number;
  coverageMax: 60;
  clarityPoints: number;
  clarityMax: 25;
  alignmentPoints: number;
  alignmentMax: 15;
}

export interface BriefGrade {
  letter: BriefLetterGrade;
  score: number;
  verdict: string;
  guidance: string;
  breakdown: GradingRubricBreakdown;
}

/**
 * Deterministic, auditable 100-point Brief Readiness Rubric.
 * Every point is mathematically derived from verified brief dimensions,
 * ML ambiguity score + unclear phrasing count, and scope-tension warnings.
 * Never fabricates arbitrary vanity scores.
 */
export function gradeBrief(analysis: BriefAnalysis): BriefGrade {
  const confirmedCount = analysis.briefFields.filter((f) => f.status === 'confirmed').length;
  const totalDimensions = Math.max(1, analysis.briefFields.length);
  const unclearCount = analysis.auditItems.filter((i) => i.status === 'unclear').length;
  const hasHighTension = analysis.tensions.some((t) => t.severity === 'high');
  const hasModerateTension = analysis.tensions.some((t) => t.severity === 'moderate');

  // 1. Dimension Coverage (60 pts max — 10 pts per confirmed core dimension)
  const coveragePoints = Math.round((confirmedCount / totalDimensions) * 60);

  // 2. Clarity & Precision (25 pts max)
  // If all 6 dimensions are confirmed and no unclear items remain, award full clarity points.
  // Also credit resolved fields that came via manual edit or client reply when evaluating clarity.
  const resolvedAfterIntake = analysis.briefFields.filter(
    (f) => f.status === 'confirmed' && (f.resolvedVia === 'client_reply' || f.resolvedVia === 'manual'),
  ).length;
  let clarityPoints: number;
  if (confirmedCount >= totalDimensions && unclearCount === 0) {
    clarityPoints = 25;
  } else if (confirmedCount >= totalDimensions) {
    // All 6 core dimensions settled (e.g. after client reply) — minor residual ambiguity from original phrasing
    clarityPoints = Math.max(18, 25 - unclearCount * 2);
  } else {
    const baseClarity = Math.round((1 - analysis.mlSummary.overallAmbiguityScore) * 25);
    const unclearPenalty = unclearCount * 3;
    const resolutionRecovery = resolvedAfterIntake * 2;
    clarityPoints = Math.max(0, Math.min(25, baseClarity - unclearPenalty + resolutionRecovery));
  }

  // 3. Scope-Constraint Alignment (15 pts max)
  let alignmentPoints = 15;
  if (confirmedCount < totalDimensions) {
    if (hasHighTension) {
      alignmentPoints = 0;
    } else if (hasModerateTension) {
      alignmentPoints = 6;
    }
  } else if (hasHighTension) {
    // Even if fields were filled, note original tension softly unless scope was explicitly adjusted
    alignmentPoints = 10;
  }

  const score = Math.max(0, Math.min(100, coveragePoints + clarityPoints + alignmentPoints));

  // Letter grade requires BOTH numeric threshold AND hard zero-assumption dimension gates
  let letter: BriefLetterGrade;
  let verdict: string;
  let guidance: string;

  if (score >= 85 && confirmedCount >= 5 && !(hasHighTension && confirmedCount < totalDimensions)) {
    letter = 'A';
    verdict = 'Ready to quote';
    guidance = 'Core scope, deliverables, and sign-off criteria are clear enough to price accurately.';
  } else if (score >= 70 && confirmedCount >= 4 && !(hasHighTension && confirmedCount < totalDimensions)) {
    letter = 'B';
    verdict = 'Nearly ready';
    guidance = 'Most essentials are confirmed. Clarify remaining open items before final commitment.';
  } else if (score >= 50 && confirmedCount >= 3) {
    letter = 'C';
    verdict = 'Needs clarification';
    guidance = 'Key decisions remain open. Send quote-blocker questions before giving a fixed price.';
  } else if (score >= 30) {
    letter = 'D';
    verdict = 'High ambiguity risk';
    guidance = 'Major scope or timeline gaps detected. Quoting now risks unpaid rework and scope creep.';
  } else {
    letter = 'F';
    verdict = 'Do not quote yet';
    guidance = 'Severe ambiguity or unconfirmed scope. Send prioritized client questions before estimating.';
  }

  return {
    letter,
    score,
    verdict,
    guidance,
    breakdown: {
      coveragePoints,
      coverageMax: 60,
      clarityPoints,
      clarityMax: 25,
      alignmentPoints,
      alignmentMax: 15,
    },
  };
}

export interface PreSeededSampleReview {
  sampleId: string;
  channel: string;
  subtitle: string;
  difficulty: 'Very vague' | 'Missing details' | 'Unrealistic deadline' | 'Almost ready' | 'Ready to quote';
  analysis: BriefAnalysis;
  grade: BriefGrade;
}

/**
 * Generates deterministic, live-computed sample reviews so first-time visitors
 * immediately see graded, inspectable examples with zero API wait time.
 */
export function buildPreSeededSampleReviews(): PreSeededSampleReview[] {
  const configs: Array<{
    sampleId: string;
    title: string;
    subtitle: string;
    difficulty: PreSeededSampleReview['difficulty'];
  }> = [
    {
      sampleId: 'modern-website',
      title: 'Client Message: Specialty coffee store launch',
      subtitle: 'Packed with vague wishes ("modern", "like Apple", "ASAP") and missing scope details',
      difficulty: 'Very vague',
    },
    {
      sampleId: 'simple-ecommerce',
      title: 'Client Email: Simple e-commerce store',
      subtitle: 'Logo is ready, but product count, payments, and real date are missing',
      difficulty: 'Missing details',
    },
    {
      sampleId: 'scope-tension-portal',
      title: 'Unrealistic Request: Custom portal by Friday',
      subtitle: 'Huge custom scope clashes with "keep it simple" and "by Friday"',
      difficulty: 'Unrealistic deadline',
    },
    {
      sampleId: 'partial-landing',
      title: 'Partial Brief: Landing page by August 1',
      subtitle: 'Scope, form, and date are clear — only 2 details left to confirm',
      difficulty: 'Almost ready',
    },
    {
      sampleId: 'complete-website',
      title: 'Good Example: Complete 5-page website brief',
      subtitle: 'All 6 essential details stated clearly with exact client quotes',
      difficulty: 'Ready to quote',
    },
  ];

  return configs
    .map((cfg) => {
      const sample = BUILT_IN_SAMPLES.find((s) => s.id === cfg.sampleId);
      if (!sample) return null;
      const base = runOfflineBriefEngine({
        rawRequest: sample.text,
        domainLens: 'Auto',
      });
      const analysis: BriefAnalysis = {
        ...base,
        id: `sample-${cfg.sampleId}`,
        title: cfg.title,
      };
      return {
        sampleId: cfg.sampleId,
        channel: sample.channel,
        subtitle: cfg.subtitle,
        difficulty: cfg.difficulty,
        analysis,
        grade: gradeBrief(analysis),
      };
    })
    .filter((item): item is PreSeededSampleReview => item !== null);
}
