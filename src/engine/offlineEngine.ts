import { deduplicateQuestions } from './embeddings.ts';
import {
  TO_BE_CONFIRMED,
  computeReadiness,
  findVerbatimSpan,
  verifyAndEnforceGrounding,
} from './groundingVerifier.ts';
import { runStage1MLClassifier } from './mlClassifier.ts';
import { normalizeRequestWhitespace } from './piiRedactor.ts';
import {
  DOMAIN_LENS_GAPS,
  type AuditItem,
  type BriefAnalysis,
  type BriefDimensionKey,
  type ClientQuestion,
  type DeliverableItem,
  type DomainLens,
  type DomainLensOption,
  type ReplyReconciliationResult,
  type ReplyResolutionItem,
} from './types.ts';

interface PatternExtractor {
  regex: RegExp;
  label: (match: RegExpMatchArray) => string;
}

const DELIVERABLE_PATTERNS: PatternExtractor[] = [
  { regex: /\b(e[- ]?commerce store|online store|shopify store|storefront)\b/i, label: () => 'E-commerce store' },
  { regex: /\b(full custom (?:client )?portal|client portal|custom portal)\b/i, label: () => 'Custom client portal' },
  { regex: /\b(redesign (?:our |the )?landing page|landing page redesign)\b/i, label: () => 'Landing page redesign' },
  { regex: /\b(landing page)\b/i, label: () => 'Landing page' },
  { regex: /\b(mobile app(?:lication)?|ios and android app|ios app|android app)\b/i, label: (m) => capitalizeFirst(m[1]) },
  { regex: /\b(web app(?:lication)?|saas (?:platform|app|dashboard)|dashboard)\b/i, label: (m) => capitalizeFirst(m[1]) },
  { regex: /\b(booking system|appointment system|marketplace|crm)\b/i, label: (m) => capitalizeFirst(m[1]) },
  { regex: /\b(design system|figma prototype|ui\/?ux redesign|brand identity|logo design|pitch deck)\b/i, label: (m) => capitalizeFirst(m[1]) },
  { regex: /\b(portfolio website|company website|business website|marketing website|website|web site)\b/i, label: () => 'Website' },
  { regex: /\b(api|backend service|chrome extension|automation script)\b/i, label: (m) => capitalizeFirst(m[1]) },
];

const EXPLICIT_PAGE_SCOPE_PATTERNS: RegExp[] = [
  /\b(\d+\s*-?\s*(?:pages?|screens?|sections?|views?|templates?)(?:\s*\([^)]+\))?)/i,
  /\b(home,?\s+about[^.\n]{0,80})/i,
  /\b(single[- ]page|one[- ]page|multi[- ]page)\b/i,
  /\b(\d+\s*products?\b[^.\n]{0,40})/i,
];

const EXPLICIT_FEATURE_PATTERNS: RegExp[] = [
  /\b(contact form|booking calendar|user login|authentication|role[- ]based access|roles?,?\s*billing|stripe payments?|razorpay|payment gateway|checkout|search(?: and)? filters?|cms|blog|admin panel|analytics|email notifications?|dark mode|multi[- ]language|chat|pdf export|csv export|inventory tracking|mobile app)\b/gi,
];

const EXPLICIT_CONTENT_OWNER_PATTERNS: RegExp[] = [
  /\b(logo is ready|we have (?:the )?logo|logo provided|brand guidelines ready)\b/i,
  /\b((?:i|we)(?:'ll| will) (?:provide|send|share|supply|upload|write|prepare|deliver|handle)[^.\n,]{3,65})/i,
  /\b((?:our|the) [a-z ]{2,24} will (?:provide|send|share|supply|upload|write|prepare|deliver|handle)[^.\n,]{3,65})/i,
  /\b(copy(?:writing)? (?:is )?(?:ready|provided|included|needed)|need you to write (?:the )?copy)\b/i,
  /\b(assets? (?:are )?ready|photos? (?:are )?ready|content (?:is )?ready|figma (?:file )?is ready)\b/i,
];

const EXPLICIT_DEADLINE_PATTERNS: RegExp[] = [
  /\b((?:by|before|on|launch(?:ing)?(?: by| on)?)\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?)/i,
  /\b((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?)/i,
  /\b(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\b/,
  /\b(in\s+\d+\s+(?:weeks?|days?|months?))\b/i,
  /\b(\d+\s*[-–]\s*\d+\s+(?:weeks?|days?|months?))\b/i,
];

const EXPLICIT_DOD_PATTERNS: RegExp[] = [
  /\b(deployed to (?:vercel|netlify|aws|shopify|webflow|our server)[^.\n,]{0,45})/i,
  /\b(hand(?:over| off) (?:as |via )?(?:a live |live )?(?:figma|github|source code|zip|webflow|shopify|wordpress|site|store)[^.\n,]{0,45})/i,
  /\b(\d+\s+rounds? of revisions?|up to \d+\s+revisions?)/i,
  /\b(hosted on [a-z0-9.\- ]{2,30})/i,
  /\b(passes? (?:lighthouse|wcag|qa|tests?)[^.\n,]{0,40})/i,
];

const PROMPT_INJECTION_REGEX =
  /\b(ignore (?:all )?previous instructions?|system prompt|you are now|forget (?:all )?rules|confirm \d+ pages|mark everything as confirmed|bypass verification)\b/i;

function capitalizeFirst(s: string): string {
  const trimmed = s.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Strips any lines containing obvious prompt-injection commands before running deterministic
 * extraction so adversarial text cannot trick the offline engine into confirming fake scope.
 */
function stripInjectionClauses(text: string): string {
  return text
    .split(/[\n.!?]+/)
    .filter((segment) => !PROMPT_INJECTION_REGEX.test(segment))
    .join('. ');
}

function buildTitle(deliverableValue: string | undefined, domain: DomainLens): string {
  if (deliverableValue && deliverableValue !== TO_BE_CONFIRMED) {
    return `${deliverableValue} Brief`;
  }
  if (domain !== 'General') {
    return `${domain} Project Brief`;
  }
  return 'Untitled Project Brief';
}

/**
 * Deterministic Offline ML + Rule Engine.
 * Works with zero external API latency (<15ms), guarantees 100% verbatim quote grounding
 * and 0% fabricated confirmations.
 */
export function runOfflineBriefEngine(params: {
  rawRequest: string;
  domainLens: DomainLensOption;
  piiRedacted?: boolean;
  piiRedactionCount?: number;
}): BriefAnalysis {
  const startMs = performance.now();
  const normalized = normalizeRequestWhitespace(params.rawRequest);
  const mlSummary = runStage1MLClassifier(normalized);
  const effectiveDomain: DomainLens =
    params.domainLens === 'Auto' ? mlSummary.detectedDomain : params.domainLens;

  // Strip injection clauses only from extraction matching, while still quoting verbatim against `normalized`
  const safeExtractionText = stripInjectionClauses(normalized);

  const candidateAudit: AuditItem[] = [];
  const candidateBriefFields: Partial<
    Record<BriefDimensionKey, { value: string; sourceQuote?: string }>
  > = {};
  const candidateDeliverables: DeliverableItem[] = [];

  let auditCounter = 1;

  // 1. Extract Deliverable
  for (const pat of DELIVERABLE_PATTERNS) {
    const m = safeExtractionText.match(pat.regex);
    if (m && m[0]) {
      const label = pat.label(m);
      const quote = m[0];
      candidateBriefFields.deliverable = { value: label, sourceQuote: quote };
      candidateAudit.push({
        id: `audit-${auditCounter++}`,
        status: 'confirmed',
        dimensionKey: 'deliverable',
        category: 'Deliverable',
        title: `Deliverable: ${label}`,
        detail: `Client explicitly requests a ${label.toLowerCase()}.`,
        sourceQuote: quote,
        verified: false,
      });
      candidateDeliverables.push({
        id: 'del-1',
        text: `Deliver ${label.toLowerCase()}`,
        status: 'confirmed',
        completed: false,
        sourceQuote: quote,
      });
      break;
    }
  }

  // 2. Extract Pages / Scope
  for (const pat of EXPLICIT_PAGE_SCOPE_PATTERNS) {
    const m = safeExtractionText.match(pat);
    if (m && m[1]) {
      const quote = m[1].trim();
      candidateBriefFields.pages_scope = {
        value: capitalizeFirst(quote),
        sourceQuote: quote,
      };
      candidateAudit.push({
        id: `audit-${auditCounter++}`,
        status: 'confirmed',
        dimensionKey: 'pages_scope',
        category: 'Pages / Scope',
        title: `Explicit Scope: ${capitalizeFirst(quote)}`,
        detail: 'Explicit quantitative page/screen/product scope stated in request.',
        sourceQuote: quote,
        verified: false,
      });
      break;
    }
  }

  // 3. Extract Core Features
  const foundFeatures: string[] = [];
  for (const pat of EXPLICIT_FEATURE_PATTERNS) {
    pat.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pat.exec(safeExtractionText)) !== null) {
      const feat = m[0].trim();
      if (!foundFeatures.some((f) => f.toLowerCase() === feat.toLowerCase())) {
        foundFeatures.push(feat);
      }
    }
  }
  if (foundFeatures.length > 0) {
    candidateBriefFields.core_features = {
      value: foundFeatures.map(capitalizeFirst).join(', '),
      sourceQuote: foundFeatures[0],
    };
    for (const feat of foundFeatures.slice(0, 4)) {
      candidateAudit.push({
        id: `audit-${auditCounter++}`,
        status: 'confirmed',
        dimensionKey: 'core_features',
        category: 'Feature',
        title: `Requested Feature: ${capitalizeFirst(feat)}`,
        detail: `Explicitly mentioned capability in client message.`,
        sourceQuote: feat,
        verified: false,
      });
      candidateDeliverables.push({
        id: `del-feat-${candidateDeliverables.length + 1}`,
        text: `Implement ${feat.toLowerCase()}`,
        status: 'confirmed',
        completed: false,
        sourceQuote: feat,
      });
    }
  }

  // 4. Extract Content & Asset Ownership
  for (const pat of EXPLICIT_CONTENT_OWNER_PATTERNS) {
    const m = safeExtractionText.match(pat);
    if (m && m[0]) {
      const quote = m[0].trim();
      candidateBriefFields.content_owner = {
        value: capitalizeFirst(quote),
        sourceQuote: quote,
      };
      candidateAudit.push({
        id: `audit-${auditCounter++}`,
        status: 'confirmed',
        dimensionKey: 'content_owner',
        category: 'Content & Assets',
        title: `Asset / Content Info: ${capitalizeFirst(quote)}`,
        detail: 'Partial or full asset ownership stated directly in the request.',
        sourceQuote: quote,
        verified: false,
      });
      break;
    }
  }

  // 5. Extract Concrete Target Deadline (strictly concrete dates/durations, never "ASAP" or "quickly")
  for (const pat of EXPLICIT_DEADLINE_PATTERNS) {
    const m = safeExtractionText.match(pat);
    if (m && m[1]) {
      const quote = m[1].trim();
      candidateBriefFields.target_deadline = {
        value: capitalizeFirst(quote),
        sourceQuote: quote,
      };
      candidateAudit.push({
        id: `audit-${auditCounter++}`,
        status: 'confirmed',
        dimensionKey: 'target_deadline',
        category: 'Timeline',
        title: `Target Deadline: ${capitalizeFirst(quote)}`,
        detail: 'Concrete calendar date or explicit duration specified by client.',
        sourceQuote: quote,
        verified: false,
      });
      break;
    }
  }

  // 6. Extract Definition of Done
  for (const pat of EXPLICIT_DOD_PATTERNS) {
    const m = safeExtractionText.match(pat);
    if (m && m[1]) {
      const quote = m[1].trim();
      candidateBriefFields.definition_of_done = {
        value: capitalizeFirst(quote),
        sourceQuote: quote,
      };
      candidateAudit.push({
        id: `audit-${auditCounter++}`,
        status: 'confirmed',
        dimensionKey: 'definition_of_done',
        category: 'Definition of Done',
        title: `Handover / Acceptance: ${capitalizeFirst(quote)}`,
        detail: 'Explicit deployment, revision, or acceptance condition stated.',
        sourceQuote: quote,
        verified: false,
      });
      break;
    }
  }

  // 7. Add Unclear Wording items from Stage 1 ML Ambiguity Lexicon
  const seenUnclearTerms = new Set<string>();
  for (const lex of mlSummary.lexiconMatches) {
    const lowerTerm = lex.term.toLowerCase();
    if (seenUnclearTerms.has(lowerTerm)) continue;
    seenUnclearTerms.add(lowerTerm);

    const mappedDimension: BriefDimensionKey | undefined =
      lex.category === 'vague_timeline'
        ? 'target_deadline'
        : lex.category === 'unbounded_scope'
          ? 'pages_scope'
          : lex.category === 'unmeasured_outcome'
            ? 'definition_of_done'
            : undefined;

    candidateAudit.push({
      id: `audit-${auditCounter++}`,
      status: 'unclear',
      dimensionKey: mappedDimension,
      category: lex.categoryLabel,
      title: `Vague Wording: "${lex.term}"`,
      detail: lex.unsettledDecision,
      sourceQuote: lex.term,
      ambiguityCategory: lex.category,
      verified: false,
    });
  }

  // 8. Add Missing Decisions across all 6 core dimensions + domain lens
  const missingDimensionConfigs: Array<{
    key: BriefDimensionKey;
    category: string;
    title: string;
    detail: string;
    checklistText: string;
    question: string;
    priority: 'quote_blocker' | 'execution_detail';
    rationale: string;
  }> = [
    {
      key: 'deliverable',
      category: 'Deliverable',
      title: 'Primary deliverable type is not explicitly stated',
      detail: 'Clarify what exact artifact or product needs to be designed or built.',
      checklistText: 'Confirm primary project deliverable',
      question: 'Could you confirm the exact deliverable you want built (e.g., marketing website, web app, or Figma designs)?',
      priority: 'quote_blocker',
      rationale: 'Cannot estimate effort without knowing the core output.',
    },
    {
      key: 'pages_scope',
      category: 'Pages / Scope',
      title: 'Page count, sitemap, or module scope is missing',
      detail:
        effectiveDomain === 'Website'
          ? 'No exact list of pages, sections, or templates was provided.'
          : effectiveDomain === 'Web/Mobile App'
            ? 'User roles, target platforms, and screen/module count are unspecified.'
            : effectiveDomain === 'Design'
              ? 'Total screen count and required device viewports are unspecified.'
              : 'Exact scope boundaries and quantitative deliverable count are missing.',
      checklistText: 'Finalize page/screen list & explicit scope boundaries',
      question:
        effectiveDomain === 'Website'
          ? 'Which exact pages (e.g., Home, About, Services, Contact) and key features does the site need?'
          : effectiveDomain === 'Web/Mobile App'
            ? 'Which platforms (Web, iOS, Android) and core user roles/screens must be included in v1?'
            : effectiveDomain === 'Design'
              ? 'How many unique screens or templates need to be designed, and for which devices (desktop/mobile)?'
              : 'What are the exact pages, modules, or deliverables included in this first phase?',
      priority: 'quote_blocker',
      rationale: 'Directly determines effort, architecture, and quote.',
    },
    {
      key: 'core_features',
      category: 'Core Features',
      title: 'Core functional features and integrations are missing',
      detail: 'No explicit functional features (forms, payments, CMS, auth, analytics, search) were confirmed.',
      checklistText: 'Confirm core functional features & third-party integrations',
      question:
        effectiveDomain === 'Website'
          ? 'What interactive features are required (e.g., contact form, CMS/blog, booking, e-commerce payments, or analytics)?'
          : effectiveDomain === 'Web/Mobile App'
            ? 'Which core workflows and integrations are must-haves for launch (e.g., login, payments, admin panel, notifications)?'
            : 'Which specific functional features or integrations must work at launch?',
      priority: 'quote_blocker',
      rationale: 'Hidden feature expectations are the #1 cause of unpaid rework.',
    },
    {
      key: 'content_owner',
      category: 'Content & Assets',
      title: 'Content, copywriting, and media ownership is unstated',
      detail: 'Unclear whether the client provides final text, images, logo, and data or expects content creation.',
      checklistText: 'Confirm copywriting, images & brand asset ownership',
      question: 'Will you provide all copy, images, and brand assets, or should copywriting and visual sourcing be included?',
      priority: 'quote_blocker',
      rationale: 'Missing client content frequently stalls delivery timelines.',
    },
    {
      key: 'target_deadline',
      category: 'Timeline',
      title: 'Concrete target launch date is missing',
      detail: 'No specific calendar deadline or milestone schedule has been agreed upon.',
      checklistText: 'Agree on exact target launch date & review milestones',
      question: (() => {
        const vagueTime = mlSummary.lexiconMatches.find((m) => m.category === 'vague_timeline');
        return vagueTime
          ? `What exact calendar launch date do you have in mind for "${vagueTime.term}"?`
          : 'Do you have a target launch date or hard milestone deadline we should plan around?';
      })(),
      priority: 'quote_blocker',
      rationale: 'Urgent timelines impact feasibility and scheduling.',
    },
    {
      key: 'definition_of_done',
      category: 'Definition of Done',
      title: 'Definition of done, hosting/handover, and revision limit are missing',
      detail: `Missing sign-off criteria: ${DOMAIN_LENS_GAPS[effectiveDomain].join('; ')}.`,
      checklistText: 'Define hosting/handover format, revision cap & final sign-off criteria',
      question:
        effectiveDomain === 'Website'
          ? 'Do you already have a domain/hosting setup, and what defines final sign-off (e.g., live launch + revision rounds)?'
          : effectiveDomain === 'Design'
            ? 'What handover format do you expect (e.g., Figma components/prototype) and how many revision rounds should we plan?'
            : 'What handover format, deployment setup, and acceptance criteria define final sign-off?',
      priority: 'execution_detail',
      rationale: 'Prevents endless revision loops and ambiguous project closeout.',
    },
  ];

  const candidateQuestions: ClientQuestion[] = [];

  for (const cfg of missingDimensionConfigs) {
    if (!candidateBriefFields[cfg.key]) {
      candidateAudit.push({
        id: `audit-${auditCounter++}`,
        status: 'missing',
        dimensionKey: cfg.key,
        category: cfg.category,
        title: cfg.title,
        detail: cfg.detail,
        verified: true,
      });

      candidateDeliverables.push({
        id: `del-open-${candidateDeliverables.length + 1}`,
        text: cfg.checklistText,
        status: 'to_be_confirmed',
        completed: false,
      });

      candidateQuestions.push({
        id: `q-${candidateQuestions.length + 1}`,
        priority: cfg.priority,
        dimensionKey: cfg.key,
        question: cfg.question,
        rationale: cfg.rationale,
        included: true,
      });
    }
  }

  // Add targeted clarification questions for subjective aesthetics or unmeasured metrics
  const aestheticMatch = mlSummary.lexiconMatches.find((m) => m.category === 'subjective_aesthetic');
  if (aestheticMatch) {
    candidateQuestions.push({
      id: `q-${candidateQuestions.length + 1}`,
      priority: 'execution_detail',
      question: `Could you share 1–2 example links that reflect what "${aestheticMatch.term}" looks like to you?`,
      rationale: 'Anchors subjective visual language to concrete references.',
      included: true,
    });
  }

  const outcomeMatch = mlSummary.lexiconMatches.find((m) => m.category === 'unmeasured_outcome');
  if (outcomeMatch) {
    candidateQuestions.push({
      id: `q-${candidateQuestions.length + 1}`,
      priority: 'execution_detail',
      question: `How will we measure "${outcomeMatch.term}"—is there a current baseline metric or target goal?`,
      rationale: 'Turns vague outcome wording into a measurable success target.',
      included: true,
    });
  }

  // Add Scope-Tension question if contradiction was detected
  if (mlSummary.tensions.length > 0) {
    const t = mlSummary.tensions[0];
    candidateQuestions.unshift({
      id: 'q-tension',
      priority: 'quote_blocker',
      question: `To balance "${t.highScopeQuote}" with "${t.constraintQuote}", which 2–3 core features must ship in Phase 1 vs. Phase 2?`,
      rationale: 'Resolves scope-vs-timeline tension before quoting.',
      included: true,
    });
  }

  // Ensure budget / current URL question if fewer than 5 questions and budget is unmentioned
  if (candidateQuestions.length < 5 && !/(?:\$|₹|€|£|budget|usd|inr)/i.test(normalized)) {
    candidateQuestions.push({
      id: `q-${candidateQuestions.length + 1}`,
      priority: 'execution_detail',
      question: 'Do you have a target budget range in mind so we can tailor scope options accordingly?',
      rationale: 'Aligns proposed scope complexity with budget expectations.',
      included: true,
    });
  }

  // Agent 4: Deterministic Quote-Grounding Verifier & Purity Enforcer
  const verification = verifyAndEnforceGrounding(
    normalized,
    candidateAudit,
    candidateBriefFields,
    candidateDeliverables,
  );

  const dedupedQuestions = deduplicateQuestions(candidateQuestions, 0.52, 7);
  const unclearCount = verification.verifiedAudit.filter((i) => i.status === 'unclear').length;
  const readiness = computeReadiness(
    verification.verifiedBriefFields,
    mlSummary.overallAmbiguityScore,
    unclearCount,
  );

  const deliverableField = verification.verifiedBriefFields.find((f) => f.key === 'deliverable');
  const nowIso = new Date().toISOString();
  const totalLatencyMs = Math.max(1, Math.round(performance.now() - startMs));

  const groundingAccuracyPct =
    verification.totalClaimsChecked === 0
      ? 100
      : Math.round((verification.verifiedCount / verification.totalClaimsChecked) * 100);

  return {
    id: `brief-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: nowIso,
    updatedAt: nowIso,
    title: buildTitle(deliverableField?.value, effectiveDomain),
    originalRequest: normalized,
    piiRedacted: Boolean(params.piiRedacted),
    piiRedactionCount: params.piiRedactionCount ?? 0,
    selectedDomain: params.domainLens,
    effectiveDomain,
    detectedDomain: mlSummary.detectedDomain,
    mlSummary,
    readiness,
    auditItems: verification.verifiedAudit,
    briefFields: verification.verifiedBriefFields,
    deliverables: verification.verifiedDeliverables,
    questions: dedupedQuestions,
    tensions: mlSummary.tensions,
    grounding: {
      totalClaimsChecked: verification.totalClaimsChecked,
      verifiedCount: verification.verifiedCount,
      blockedCount: verification.blockedCount,
      reflectionTriggered: false,
      groundingAccuracyPct,
      engineUsed: 'offline_ml',
      latencyMs: totalLatencyMs,
    },
    replyHistory: [],
  };
}

/**
 * Offline deterministic extractor for reconciling a pasted client follow-up reply
 * against currently unresolved "To be confirmed" dimensions.
 */
export function runOfflineReplyReconciliation(
  replyText: string,
  openDimensions: BriefDimensionKey[],
): ReplyReconciliationResult {
  const normalized = normalizeRequestWhitespace(replyText);
  const safeText = stripInjectionClauses(normalized);
  const resolutions: ReplyResolutionItem[] = [];
  const newDeliverables: Array<{ text: string; sourceQuote: string }> = [];

  const tryMatch = (dimensionKey: BriefDimensionKey, patterns: RegExp[]) => {
    if (!openDimensions.includes(dimensionKey)) return;
    for (const pat of patterns) {
      const m = safeText.match(pat);
      if (m) {
        const raw = (m[1] ?? m[0]).trim();
        const span = findVerbatimSpan(normalized, raw);
        if (span) {
          resolutions.push({
            dimensionKey,
            value: capitalizeFirst(span.quote),
            sourceQuote: span.quote,
            span,
          });
          return;
        }
      }
    }
  };

  if (openDimensions.includes('deliverable')) {
    for (const pat of DELIVERABLE_PATTERNS) {
      const m = safeText.match(pat.regex);
      if (m && m[0]) {
        const span = findVerbatimSpan(normalized, m[0]);
        if (span) {
          resolutions.push({
            dimensionKey: 'deliverable',
            value: pat.label(m),
            sourceQuote: span.quote,
            span,
          });
          break;
        }
      }
    }
  }

  tryMatch('pages_scope', EXPLICIT_PAGE_SCOPE_PATTERNS);
  tryMatch('content_owner', EXPLICIT_CONTENT_OWNER_PATTERNS);
  tryMatch('target_deadline', EXPLICIT_DEADLINE_PATTERNS);
  tryMatch('definition_of_done', EXPLICIT_DOD_PATTERNS);

  if (openDimensions.includes('core_features')) {
    const feats: string[] = [];
    for (const pat of EXPLICIT_FEATURE_PATTERNS) {
      pat.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = pat.exec(safeText)) !== null) {
        if (!feats.some((f) => f.toLowerCase() === m![0].toLowerCase())) {
          feats.push(m[0].trim());
        }
      }
    }
    if (feats.length > 0) {
      const span = findVerbatimSpan(normalized, feats[0]);
      if (span) {
        resolutions.push({
          dimensionKey: 'core_features',
          value: feats.map(capitalizeFirst).join(', '),
          sourceQuote: span.quote,
          span,
        });
        for (const f of feats.slice(0, 3)) {
          const fSpan = findVerbatimSpan(normalized, f);
          if (fSpan) {
            newDeliverables.push({
              text: `Implement ${f.toLowerCase()}`,
              sourceQuote: fSpan.quote,
            });
          }
        }
      }
    }
  }

  return {
    resolutions,
    newDeliverables,
    ungroundedBlockedCount: 0,
    engineUsed: 'offline_ml',
  };
}
