import type { BriefAnalysis, ClientQuestion } from './types';

export type ClientReplyTone = 'whatsapp' | 'email';

export function formatClientQuestionsMessage(
  analysis: BriefAnalysis,
  tone: ClientReplyTone,
): string {
  const included = analysis.questions.filter((q) => q.included && q.question.trim().length > 0);
  const blockers = included.filter((q) => q.priority === 'quote_blocker');
  const details = included.filter((q) => q.priority === 'execution_detail');

  const deliverableField = analysis.briefFields.find((f) => f.key === 'deliverable');
  const projectLabel =
    deliverableField && deliverableField.status === 'confirmed'
      ? deliverableField.value.toLowerCase()
      : 'project';

  if (included.length === 0) {
    return tone === 'whatsapp'
      ? `Hi! Thanks for sharing the details for the ${projectLabel}. Everything looks clear so far—I'll put together the brief and timeline shortly.`
      : `Subject: Next steps for your ${projectLabel}\n\nHi,\n\nThank you for sharing your requirements for the ${projectLabel}. Everything is clear so far, and I will follow up shortly with a proposed scope and timeline.\n\nBest regards,`;
  }

  if (tone === 'whatsapp') {
    const lines: string[] = [];
    lines.push(
      `Hi! Thanks for reaching out about the ${projectLabel}. Before I share an accurate quote and timeline, could you help confirm a few quick points?`,
    );
    lines.push('');

    let num = 1;
    if (blockers.length > 0) {
      lines.push('*Must-confirm before quoting:*');
      for (const q of blockers) {
        lines.push(`${num++}. ${q.question}`);
      }
      lines.push('');
    }
    if (details.length > 0) {
      lines.push('*Helpful details before we start:*');
      for (const q of details) {
        lines.push(`${num++}. ${q.question}`);
      }
      lines.push('');
    }
    lines.push('Once you reply to these, I can lock in the exact scope, timeline, and estimate!');
    return lines.join('\n').trim();
  }

  // Formal Email
  const lines: string[] = [];
  lines.push(`Subject: Quick clarification questions — ${analysis.title}`);
  lines.push('');
  lines.push('Hi,');
  lines.push('');
  lines.push(
    `Thank you for sharing your request for the ${projectLabel}. To make sure we align on exact deliverables and avoid any guesswork in the estimate, could you please clarify the items below?`,
  );
  lines.push('');

  let num = 1;
  if (blockers.length > 0) {
    lines.push('Priority 1 — Needed before quoting:');
    for (const q of blockers) {
      lines.push(`  ${num++}. ${q.question}`);
    }
    lines.push('');
  }
  if (details.length > 0) {
    lines.push('Priority 2 — Needed before execution begins:');
    for (const q of details) {
      lines.push(`  ${num++}. ${q.question}`);
    }
    lines.push('');
  }

  lines.push(
    'As soon as we have these details confirmed, I will send over a finalized project brief, deliverables checklist, and clear timeline.',
  );
  lines.push('');
  lines.push('Best regards,');
  return lines.join('\n').trim();
}

function getClarifiedTerms(analysis: BriefAnalysis) {
  return analysis.auditItems
    .filter(
      (i) =>
        i.status === 'confirmed' &&
        (i.title.startsWith('Clarified ') ||
          (!i.dimensionKey && (Boolean(i.resolvedAnswer) || i.resolvedVia === 'manual'))),
    )
    .map((item) => ({
      label: item.sourceQuote ? `"${item.sourceQuote}"` : item.title,
      answer:
        item.resolvedAnswer ||
        item.detail.replace(/^Agreed concrete definition:\s*/i, '').trim() ||
        item.detail,
    }));
}

export function formatBriefPlainText(analysis: BriefAnalysis): string {
  const lines: string[] = [];
  lines.push(`${analysis.title.toUpperCase()}`);
  lines.push(
    `Project Type: ${analysis.effectiveDomain} | Readiness: ${analysis.readiness.confirmedCount}/${analysis.readiness.totalDimensions} Essentials Confirmed (${analysis.readiness.riskLevel})`,
  );
  lines.push('');

  lines.push('ORIGINAL CLIENT REQUEST');
  lines.push(`"${analysis.originalRequest}"`);
  lines.push('');

  lines.push('PROJECT BRIEF (CONFIRMED FACTS ONLY)');
  for (const field of analysis.briefFields) {
    const tag = field.status === 'confirmed' ? 'Confirmed' : 'To be confirmed';
    const quotePart = field.sourceQuote ? ` [Quote: "${field.sourceQuote}"]` : '';
    lines.push(`- ${field.label}: ${field.value} (${tag})${quotePart}`);
  }
  lines.push('');

  const clarified = getClarifiedTerms(analysis);
  if (clarified.length > 0) {
    lines.push('CLARIFIED TERMS');
    for (const c of clarified) {
      lines.push(`- ${c.label}: ${c.answer} (Clarified)`);
    }
    lines.push('');
  }

  lines.push('DELIVERABLES CHECKLIST');
  for (const d of analysis.deliverables) {
    const box = d.completed ? '[x]' : '[ ]';
    const tag = d.status === 'confirmed' ? 'Confirmed' : 'To be confirmed';
    lines.push(`${box} ${d.text} (${tag})`);
  }
  lines.push('');

  if (analysis.tensions.length > 0) {
    lines.push('SCOPE-TENSION WARNINGS');
    for (const t of analysis.tensions) {
      lines.push(`- ${t.title}: ${t.detail}`);
    }
    lines.push('');
  }

  const unclear = analysis.auditItems.filter((i) => i.status === 'unclear');
  if (unclear.length > 0) {
    lines.push('UNCLEAR WORDING TO CLARIFY');
    for (const item of unclear) {
      lines.push(`- ${item.title}: ${item.detail}`);
    }
    lines.push('');
  }

  const missing = analysis.auditItems.filter((i) => i.status === 'missing');
  if (missing.length > 0) {
    lines.push('MISSING DECISIONS');
    for (const item of missing) {
      lines.push(`- ${item.category}: ${item.title}`);
    }
    lines.push('');
  }

  const includedQs = analysis.questions.filter((q) => q.included);
  if (includedQs.length > 0) {
    lines.push('PRIORITIZED CLIENT QUESTIONS');
    includedQs.forEach((q: ClientQuestion, i: number) => {
      const pLabel = q.priority === 'quote_blocker' ? 'P1 Quote Blocker' : 'P2 Execution Detail';
      lines.push(`${i + 1}. [${pLabel}] ${q.question}`);
    });
  }

  return lines.join('\n').trim();
}

export function formatBriefMarkdown(analysis: BriefAnalysis): string {
  const lines: string[] = [];
  lines.push(`# ${analysis.title}`);
  lines.push('');
  lines.push(
    `**Project Type:** ${analysis.effectiveDomain} · **Readiness:** ${analysis.readiness.confirmedCount}/${analysis.readiness.totalDimensions} Essentials Confirmed · **Status:** ${analysis.readiness.riskLevel}`,
  );
  lines.push('');

  lines.push('## Original Client Request');
  lines.push(`> ${analysis.originalRequest.replace(/\n/g, '\n> ')}`);
  lines.push('');

  lines.push('## Project Brief (Zero-Assumption)');
  lines.push('');
  lines.push('| Dimension | Status | Value | Verbatim Evidence |');
  lines.push('| :--- | :--- | :--- | :--- |');
  for (const field of analysis.briefFields) {
    const statusLabel = field.status === 'confirmed' ? 'Confirmed' : '**To be confirmed**';
    const quoteCell = field.sourceQuote ? `\`"${field.sourceQuote.replace(/\|/g, '\\|')}"\`` : '—';
    lines.push(`| ${field.label} | ${statusLabel} | ${field.value.replace(/\|/g, '\\|')} | ${quoteCell} |`);
  }
  lines.push('');

  const clarified = getClarifiedTerms(analysis);
  if (clarified.length > 0) {
    lines.push('## Clarified Terms');
    for (const c of clarified) {
      lines.push(`- **${c.label}:** ${c.answer}`);
    }
    lines.push('');
  }

  lines.push('## Deliverables Checklist');
  for (const d of analysis.deliverables) {
    const box = d.completed ? 'x' : ' ';
    const tag = d.status === 'confirmed' ? 'Confirmed' : 'To be confirmed';
    lines.push(`- [${box}] ${d.text} *(${tag})*`);
  }
  lines.push('');

  if (analysis.tensions.length > 0) {
    lines.push('## Scope-Tension Warnings');
    for (const t of analysis.tensions) {
      lines.push(`- **${t.title}:** ${t.detail}`);
    }
    lines.push('');
  }

  const unclear = analysis.auditItems.filter((i) => i.status === 'unclear');
  if (unclear.length > 0) {
    lines.push('## Unclear Wording');
    for (const u of unclear) {
      lines.push(`- **${u.category}** (${u.sourceQuote ? `"${u.sourceQuote}"` : u.title}): ${u.detail}`);
    }
    lines.push('');
  }

  const includedQs = analysis.questions.filter((q) => q.included);
  if (includedQs.length > 0) {
    lines.push('## Prioritized Clarification Questions');
    const p1 = includedQs.filter((q) => q.priority === 'quote_blocker');
    const p2 = includedQs.filter((q) => q.priority === 'execution_detail');
    if (p1.length > 0) {
      lines.push('### Priority 1: Quote Blockers');
      p1.forEach((q, idx) => lines.push(`${idx + 1}. ${q.question}`));
      lines.push('');
    }
    if (p2.length > 0) {
      lines.push('### Priority 2: Execution Details');
      p2.forEach((q, idx) => lines.push(`${idx + 1}. ${q.question}`));
    }
  }

  return lines.join('\n').trim();
}
