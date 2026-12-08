import { z } from 'zod';
import { gradeBrief } from './grader.ts';
import { buildProblemSolutionModules } from './problemSolutions.ts';
import type { BriefAnalysis } from './types.ts';

export type AutomatedReplyTone = 'email' | 'whatsapp' | 'concise';

export interface ReplyConfirmedItem {
  label: string;
  value: string;
}

export interface ReplyMissingItem {
  label: string;
  question: string;
}

export interface ReplyVagueItem {
  phrase: string;
  reason: string;
  question: string;
}

export interface ReplyClashItem {
  title: string;
  detail: string;
  question: string;
}

export const DraftClientReplyRequestSchema = z.object({
  title: z.string().trim().min(1).max(200),
  domain: z.string().trim().min(1).max(80),
  originalRequest: z.string().trim().min(3).max(8000),
  readinessScore: z.number().min(0).max(100),
  tone: z.enum(['email', 'whatsapp', 'concise']).default('email'),
  confirmedItems: z
    .array(
      z.object({
        label: z.string().max(120),
        value: z.string().max(400),
      }),
    )
    .max(12)
    .default([]),
  missingItems: z
    .array(
      z.object({
        label: z.string().max(120),
        question: z.string().max(400),
      }),
    )
    .max(12)
    .default([]),
  vagueItems: z
    .array(
      z.object({
        phrase: z.string().max(160),
        reason: z.string().max(320),
        question: z.string().max(400),
      }),
    )
    .max(16)
    .default([]),
  clashes: z
    .array(
      z.object({
        title: z.string().max(160),
        detail: z.string().max(320),
        question: z.string().max(400),
      }),
    )
    .max(8)
    .default([]),
  extraQuestions: z.array(z.string().max(350)).max(8).default([]),
});

export type DraftClientReplyRequest = z.infer<typeof DraftClientReplyRequestSchema>;

export interface AutomatedReplyResult {
  subject?: string;
  message: string;
  missingCount: number;
  vagueCount: number;
  clashCount: number;
  engineUsed: 'groq' | 'deterministic';
  modelUsed?: string;
}

/**
 * Extracts a compact, zero-assumption context payload from a BriefAnalysis
 * listing every confirmed fact, missing essential, unresolved vague phrase,
 * scope clash, and any custom included question.
 */
export function buildReplyContextPayload(
  analysis: BriefAnalysis,
  tone: AutomatedReplyTone,
): DraftClientReplyRequest {
  const grade = gradeBrief(analysis);
  const modules = buildProblemSolutionModules(analysis);

  const confirmedItems: ReplyConfirmedItem[] = analysis.briefFields
    .filter((f) => f.status === 'confirmed')
    .map((f) => ({ label: f.label, value: f.value }));

  const missingItems: ReplyMissingItem[] = modules.missingProblems.map((m) => ({
    label: m.auditItem.category,
    question: m.solutionQuestion,
  }));

  const vagueItems: ReplyVagueItem[] = modules.vagueProblems.map((v) => ({
    phrase: v.auditItem.sourceQuote || v.auditItem.title,
    reason: v.auditItem.detail,
    question: v.solutionQuestion,
  }));

  const clashes: ReplyClashItem[] = modules.clashes.map((c) => ({
    title: c.tension.title,
    detail: c.tension.detail,
    question: c.solutionQuestion,
  }));

  // Include any user-added custom questions that are checked
  const coveredLower = new Set(
    [
      ...missingItems.map((m) => m.question),
      ...vagueItems.map((v) => v.question),
      ...clashes.map((c) => c.question),
    ].map((s) => s.toLowerCase()),
  );
  const extraQuestions = analysis.questions
    .filter(
      (q) =>
        q.included &&
        q.id.startsWith('q-custom-') &&
        q.question.trim().length > 0 &&
        !coveredLower.has(q.question.trim().toLowerCase()),
    )
    .map((q) => q.question.trim());

  return {
    title: analysis.title,
    domain: analysis.effectiveDomain,
    originalRequest: analysis.originalRequest,
    readinessScore: grade.score,
    tone,
    confirmedItems,
    missingItems,
    vagueItems,
    clashes,
    extraQuestions,
  };
}

/**
 * Pure deterministic reply organizer that covers EVERY missing essential,
 * unresolved vague word/phrase, and scope/timeline clash cleanly and politely.
 * Used both as instant initial preview and as guaranteed offline fallback.
 */
export function buildStructuredClientReplyFromPayload(
  payload: DraftClientReplyRequest,
): AutomatedReplyResult {
  const missingCount = payload.missingItems.length;
  const vagueCount = payload.vagueItems.length;
  const clashCount = payload.clashes.length;
  const totalOpen = missingCount + vagueCount + clashCount + payload.extraQuestions.length;

  const projectDeliverable =
    payload.confirmedItems.find((c) => c.label.toLowerCase().includes('deliverable'))?.value ||
    payload.domain.toLowerCase();

  if (totalOpen === 0 && payload.readinessScore >= 100) {
    const subject =
      payload.tone === 'email' ? `Ready to proceed — ${payload.title}` : undefined;
    const message =
      payload.tone === 'whatsapp'
        ? `Hi! Thanks for sharing all the details for the ${projectDeliverable}. Everything is clear — I'll send over the final brief, timeline, and quote shortly.`
        : payload.tone === 'concise'
          ? `Thanks for the clear details on the ${projectDeliverable}. All 6 scope essentials are confirmed — sending over the quote and schedule shortly.`
          : `Hi,\n\nThank you for sharing the complete details for the ${projectDeliverable}. Every core scope item is clear, and I will follow up shortly with the finalized brief, timeline, and quote.\n\nBest regards,`;

    return {
      subject,
      message,
      missingCount: 0,
      vagueCount: 0,
      clashCount: 0,
      engineUsed: 'deterministic',
    };
  }

  const confirmedSummary =
    payload.confirmedItems.length > 0
      ? payload.confirmedItems.map((c) => `${c.label}: ${c.value}`).join(' · ')
      : null;

  if (payload.tone === 'whatsapp') {
    const lines: string[] = [];
    lines.push(
      `Hi! Thanks for reaching out about the ${projectDeliverable}. To put together an accurate quote and timeline without guesswork, could you confirm a few quick points?`,
    );

    if (confirmedSummary) {
      lines.push('');
      lines.push(`*Noted so far:* ${confirmedSummary}`);
    }

    let num = 1;
    if (payload.missingItems.length > 0) {
      lines.push('');
      lines.push('*Missing details needed before quoting:*');
      for (const m of payload.missingItems) {
        lines.push(`${num++}. *${m.label}:* ${m.question}`);
      }
    }

    if (payload.vagueItems.length > 0) {
      lines.push('');
      lines.push('*Quick clarifications on wording:*');
      for (const v of payload.vagueItems) {
        lines.push(`${num++}. "${v.phrase}" — ${v.question}`);
      }
    }

    if (payload.clashes.length > 0) {
      lines.push('');
      lines.push('*Scope & timeline check:*');
      for (const c of payload.clashes) {
        lines.push(`${num++}. *${c.title}:* ${c.question}`);
      }
    }

    if (payload.extraQuestions.length > 0) {
      lines.push('');
      lines.push('*Additional checks:*');
      for (const q of payload.extraQuestions) {
        lines.push(`${num++}. ${q}`);
      }
    }

    lines.push('');
    lines.push(
      'Feel free to reply by number — once these are confirmed, I can send the exact scope, timeline, and estimate!',
    );

    return {
      message: lines.join('\n').trim(),
      missingCount,
      vagueCount,
      clashCount,
      engineUsed: 'deterministic',
    };
  }

  if (payload.tone === 'concise') {
    const lines: string[] = [];
    lines.push(
      `Hi — quick checklist needed before I finalize the quote for the ${projectDeliverable}:`,
    );

    let num = 1;
    if (payload.missingItems.length > 0) {
      lines.push('');
      lines.push('Missing details:');
      for (const m of payload.missingItems) {
        lines.push(`${num++}. [${m.label}] ${m.question}`);
      }
    }
    if (payload.vagueItems.length > 0) {
      lines.push('');
      lines.push('Terms to clarify:');
      for (const v of payload.vagueItems) {
        lines.push(`${num++}. "${v.phrase}" — ${v.question}`);
      }
    }
    if (payload.clashes.length > 0) {
      lines.push('');
      lines.push('Timeline / scope check:');
      for (const c of payload.clashes) {
        lines.push(`${num++}. ${c.question}`);
      }
    }
    for (const q of payload.extraQuestions) {
      lines.push(`${num++}. ${q}`);
    }

    lines.push('');
    lines.push('Reply inline by number and I will send the finalized estimate right away.');

    return {
      message: lines.join('\n').trim(),
      missingCount,
      vagueCount,
      clashCount,
      engineUsed: 'deterministic',
    };
  }

  // Formal Email (Default)
  const subject = `Quick details needed before quoting — ${payload.title}`;
  const lines: string[] = [];
  lines.push('Hi,');
  lines.push('');
  lines.push(
    `Thank you for sharing the details for the ${projectDeliverable}. So I can prepare an accurate scope, timeline, and quote with zero assumptions, could you please confirm the items below?`,
  );

  if (confirmedSummary) {
    lines.push('');
    lines.push(`Confirmed so far: ${confirmedSummary}`);
  }

  let sectionNum = 1;
  let qNum = 1;

  if (payload.missingItems.length > 0) {
    lines.push('');
    lines.push(`${sectionNum++}. Missing details needed before quoting`);
    for (const m of payload.missingItems) {
      lines.push(`   ${qNum++}. ${m.label}: ${m.question}`);
    }
  }

  if (payload.vagueItems.length > 0) {
    lines.push('');
    lines.push(`${sectionNum++}. Quick clarifications on wording`);
    for (const v of payload.vagueItems) {
      lines.push(`   ${qNum++}. "${v.phrase}" — ${v.question}`);
    }
  }

  if (payload.clashes.length > 0) {
    lines.push('');
    lines.push(`${sectionNum++}. Scope & timeline alignment`);
    for (const c of payload.clashes) {
      lines.push(`   ${qNum++}. ${c.title}: ${c.question}`);
    }
  }

  if (payload.extraQuestions.length > 0) {
    lines.push('');
    lines.push(`${sectionNum++}. Additional questions`);
    for (const q of payload.extraQuestions) {
      lines.push(`   ${qNum++}. ${q}`);
    }
  }

  lines.push('');
  lines.push(
    'You can simply reply inline by number. As soon as these points are confirmed, I will send over the finalized brief, deliverables list, and estimate.',
  );
  lines.push('');
  lines.push('Best regards,');

  return {
    subject,
    message: lines.join('\n').trim(),
    missingCount,
    vagueCount,
    clashCount,
    engineUsed: 'deterministic',
  };
}

export function buildStructuredClientReply(
  analysis: BriefAnalysis,
  tone: AutomatedReplyTone,
): AutomatedReplyResult {
  const payload = buildReplyContextPayload(analysis, tone);
  return buildStructuredClientReplyFromPayload(payload);
}
