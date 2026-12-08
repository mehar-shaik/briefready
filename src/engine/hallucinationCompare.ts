import { gradeBrief } from './grader';
type BriefGradeReport = ReturnType<typeof gradeBrief>;
import { findVerbatimSpan, TO_BE_CONFIRMED } from './groundingVerifier';
import { runStage1MLClassifier } from './mlClassifier';
import { runOfflineBriefEngine } from './offlineEngine';
import type {
  BriefAnalysis,
  BriefDimensionKey,
  DomainLens,
  DomainLensOption,
  QuoteSpan,
} from './types';

export interface FabricatedAIClaim {
  id: string;
  dimensionKey: BriefDimensionKey;
  dimensionLabel: string;
  typicalAIClaim: string;
  reworkRisk: string;
  briefReadyValue: string;
  briefReadyStatus: 'confirmed' | 'to_be_confirmed';
  verbatimVerified: boolean;
  verifiedSpan: QuoteSpan | null;
}

export interface HallucinationComparisonReport {
  typicalAIFabricatedCount: number;
  briefReadyBlockedCount: number;
  briefReadyConfirmedCount: number;
  claims: FabricatedAIClaim[];
}

export interface VerifierSandboxResult {
  claimText: string;
  verified: boolean;
  span: QuoteSpan | null;
  matchedExactTokens: string[];
  unmatchedTokens: string[];
  verdictTitle: string;
  verdictDetail: string;
}

export interface LiveXRayPreview {
  ready: boolean;
  grade: BriefGradeReport;
  detectedDomain: DomainLens;
  confirmedCount: number;
  totalDimensions: number;
  vagueTerms: string[];
  tensionCount: number;
  topTensionTitle: string | null;
  latencyMs: number;
}

const DOMAIN_AI_FABRICATIONS: Record<
  DomainLens,
  Record<BriefDimensionKey, { claim: string; risk: string }>
> = {
  Website: {
    deliverable: {
      claim: 'Full responsive marketing website with CMS and SEO setup',
      risk: 'Assumes CMS + SEO work the client never asked or paid for.',
    },
    pages_scope: {
      claim: '5 custom pages (Home, About, Services, Portfolio, Contact)',
      risk: 'Client may actually expect 12+ pages — instant scope dispute.',
    },
    core_features: {
      claim: 'Contact form, newsletter signup, blog, and Google Analytics',
      risk: 'Unrequested features inflate build hours or break fixed quotes.',
    },
    content_owner: {
      claim: 'Agency will draft website copy and source stock photography',
      risk: 'Copywriting alone can double project time if unbilled.',
    },
    target_deadline: {
      claim: '2-week turnaround with launch next Friday',
      risk: 'Invented deadline creates false urgency and missed milestones.',
    },
    definition_of_done: {
      claim: 'Deployed to client hosting with 3 rounds of revisions & training',
      risk: 'Unlimited or assumed revision rounds drain solo freelancer margins.',
    },
  },
  'Web/Mobile App': {
    deliverable: {
      claim: 'Cross-platform web and mobile application with admin portal',
      risk: 'Doubles engineering scope across iOS, Android, and web.',
    },
    pages_scope: {
      claim: '12 core screens including onboarding, dashboard, and settings',
      risk: 'Screen count directly drives design and frontend cost.',
    },
    core_features: {
      claim: 'OAuth login, Stripe billing, role permissions, and push alerts',
      risk: 'Auth + billing integrations add weeks of backend work.',
    },
    content_owner: {
      claim: 'Builder supplies UI copy, icons, and seed production data',
      risk: 'Blocks QA when real client data and legal copy arrive late.',
    },
    target_deadline: {
      claim: 'MVP delivery in 14 business days',
      risk: 'Unrealistic timeline forces architectural shortcuts and bugs.',
    },
    definition_of_done: {
      claim: 'App Store + Play Store submission, CI/CD, and 30-day warranty',
      risk: 'Store review delays and open-ended support cause unpaid overtime.',
    },
  },
  Design: {
    deliverable: {
      claim: 'Complete brand identity, Figma design system, and clickable prototype',
      risk: 'Bundles brand strategy with UI design without approval.',
    },
    pages_scope: {
      claim: '10 desktop and 10 mobile responsive screens in Figma',
      risk: 'Mobile + desktop variants double design production effort.',
    },
    core_features: {
      claim: 'Interactive micro-animations, component library, and dark mode',
      risk: 'Dark mode and design tokens are major unquoted extras.',
    },
    content_owner: {
      claim: 'Designer writes headline copy and creates custom illustrations',
      risk: 'Custom illustration and copywriting belong in separate line items.',
    },
    target_deadline: {
      claim: 'First design concepts delivered within 5 days',
      risk: 'Rushes discovery before visual references are agreed.',
    },
    definition_of_done: {
      claim: 'Developer-ready Figma handoff plus unlimited polish tweaks',
      risk: 'No revision cap leads to endless subjective styling loops.',
    },
  },
  General: {
    deliverable: {
      claim: 'End-to-end turnkey project package with strategy and execution',
      risk: 'Broad phrasing invites continuous add-on requests.',
    },
    pages_scope: {
      claim: 'Standard multi-section deliverable covering all primary workflows',
      risk: 'No quantitative boundary means no way to flag out-of-scope work.',
    },
    core_features: {
      claim: 'Full integrations, reporting dashboard, and automated alerts',
      risk: 'Fabricates complex technical deliverables not in the message.',
    },
    content_owner: {
      claim: 'Team handles all content creation, assets, and data migration',
      risk: 'Hidden content work frequently stalls delivery by weeks.',
    },
    target_deadline: {
      claim: 'Completion within 2 weeks of kickoff',
      risk: 'Commits to a date before dependencies are known.',
    },
    definition_of_done: {
      claim: 'Final delivery, revisions, and ongoing post-launch support',
      risk: 'Leaves handover and support boundaries completely open.',
    },
  },
};

/**
 * Compares what a typical single-prompt AI chatbot silently invents for the
 * active brief's missing dimensions against BriefReady's deterministic quote gatekeeper.
 */
export function buildHallucinationComparison(
  analysis: BriefAnalysis,
): HallucinationComparisonReport {
  const domainTemplates = DOMAIN_AI_FABRICATIONS[analysis.effectiveDomain] ?? DOMAIN_AI_FABRICATIONS.General;

  const claims: FabricatedAIClaim[] = analysis.briefFields.map((field) => {
    const isConfirmed = field.status === 'confirmed';

    if (isConfirmed) {
      const span = field.sourceQuote
        ? findVerbatimSpan(analysis.originalRequest, field.sourceQuote)
        : field.span ?? null;

      return {
        id: `cmp-${field.key}`,
        dimensionKey: field.key,
        dimensionLabel: field.label,
        typicalAIClaim: field.value,
        reworkRisk: 'Explicitly stated by the client — safe to include.',
        briefReadyValue: field.value,
        briefReadyStatus: 'confirmed',
        verbatimVerified: Boolean(span) || field.resolvedVia === 'client_reply' || field.resolvedVia === 'manual',
        verifiedSpan: span,
      };
    }

    const template = domainTemplates[field.key];
    // Run the REAL deterministic substring verifier on the typical AI's invented claim
    const checkSpan = findVerbatimSpan(analysis.originalRequest, template.claim);

    return {
      id: `cmp-${field.key}`,
      dimensionKey: field.key,
      dimensionLabel: field.label,
      typicalAIClaim: template.claim,
      reworkRisk: template.risk,
      briefReadyValue: TO_BE_CONFIRMED,
      briefReadyStatus: 'to_be_confirmed',
      verbatimVerified: Boolean(checkSpan),
      verifiedSpan: checkSpan,
    };
  });

  const fabricated = claims.filter((c) => c.briefReadyStatus === 'to_be_confirmed');
  const blocked = fabricated.filter((c) => !c.verbatimVerified);
  const confirmed = claims.filter((c) => c.briefReadyStatus === 'confirmed');

  return {
    typicalAIFabricatedCount: fabricated.length,
    briefReadyBlockedCount: blocked.length,
    briefReadyConfirmedCount: confirmed.length,
    claims,
  };
}

/**
 * Live interactive Verifier Sandbox: lets judges or users test ANY claim or quote
 * directly against the original client message using BriefReady's real verbatim
 * substring verifier.
 */
export function testClaimAgainstRequest(
  originalRequest: string,
  rawClaim: string,
): VerifierSandboxResult {
  const claimText = rawClaim.trim();
  if (!claimText) {
    return {
      claimText: '',
      verified: false,
      span: null,
      matchedExactTokens: [],
      unmatchedTokens: [],
      verdictTitle: 'Enter a phrase or claim to test',
      verdictDetail: 'Type any quote or assumption to see whether BriefReady accepts or blocks it.',
    };
  }

  const exactSpan = findVerbatimSpan(originalRequest, claimText);
  if (exactSpan) {
    return {
      claimText,
      verified: true,
      span: exactSpan,
      matchedExactTokens: [exactSpan.quote],
      unmatchedTokens: [],
      verdictTitle: 'Verified verbatim in client message',
      verdictDetail: `Exact match "${exactSpan.quote}" found at characters ${exactSpan.start}–${exactSpan.end}. BriefReady allows this to be marked Confirmed.`,
    };
  }

  // Analyze meaningful words so the user sees WHICH words were invented
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'will', 'client', 'wants', 'needs', 'about', 'into', 'are', 'was',
  ]);
  const tokens = Array.from(
    new Set(
      claimText
        .split(/[\s,.;:!?()[\]"'“”]+/)
        .map((t) => t.trim())
        .filter((t) => (t.length >= 2 || /^\d+$/.test(t)) && !stopWords.has(t.toLowerCase())),
    ),
  );

  const matchedExactTokens: string[] = [];
  const unmatchedTokens: string[] = [];
  const lowerOriginal = originalRequest.toLowerCase();

  for (const token of tokens) {
    if (lowerOriginal.includes(token.toLowerCase())) {
      matchedExactTokens.push(token);
    } else {
      unmatchedTokens.push(token);
    }
  }

  const missingPreview =
    unmatchedTokens.length > 0
      ? `Unverified terms not in message: ${unmatchedTokens
          .slice(0, 5)
          .map((t) => `"${t}"`)
          .join(', ')}.`
      : 'The exact phrase order does not appear verbatim in the client message.';

  return {
    claimText,
    verified: false,
    span: null,
    matchedExactTokens,
    unmatchedTokens,
    verdictTitle: 'Blocked by Quote Gatekeeper — Not in client message',
    verdictDetail: `${missingPreview} BriefReady mathematically blocks this from Confirmed and locks the field to "To be confirmed".`,
  };
}

/**
 * Real-time sub-10ms X-Ray preview as the user types or pastes in the New Review intake box.
 */
export function computeLiveXRayPreview(
  rawText: string,
  domainLens: DomainLensOption,
): LiveXRayPreview | null {
  const trimmed = rawText.trim();
  if (trimmed.length < 8) return null;

  const t0 = performance.now();
  const stage1 = runStage1MLClassifier(trimmed);
  const analysis = runOfflineBriefEngine({
    rawRequest: trimmed,
    domainLens,
    piiRedacted: false,
    piiRedactionCount: 0,
  });
  const grade = gradeBrief(analysis);
  const latencyMs = Math.max(1, Math.round(performance.now() - t0));

  const vagueTerms = Array.from(new Set(stage1.lexiconMatches.map((m) => m.term))).slice(0, 5);

  return {
    ready: true,
    grade,
    detectedDomain: stage1.detectedDomain,
    confirmedCount: analysis.readiness.confirmedCount,
    totalDimensions: analysis.readiness.totalDimensions,
    vagueTerms,
    tensionCount: stage1.tensions.length,
    topTensionTitle: stage1.tensions[0]?.title ?? null,
    latencyMs,
  };
}
