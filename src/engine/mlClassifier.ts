import type {
  AmbiguityCategory,
  DomainLens,
  LexiconMatch,
  ScopeTension,
  SentenceAnalysis,
  Stage1MLResult,
} from './types.ts';
import { normalizeRequestWhitespace } from './piiRedactor.ts';

interface LexiconRule {
  pattern: RegExp;
  category: AmbiguityCategory;
  unsettledDecision: string;
  weight: number;
}

const CATEGORY_LABELS: Record<AmbiguityCategory, string> = {
  subjective_aesthetic: 'Subjective Aesthetic',
  unbounded_scope: 'Unbounded Scope',
  vague_timeline: 'Vague Timeline',
  unmeasured_outcome: 'Unmeasured Outcome',
};

const AMBIGUITY_LEXICON: LexiconRule[] = [
  // 0. Compound slang & intensified vague phrases (matched FIRST so full phrase like "quick asf" is captured cleanly)
  {
    pattern: /\b((?:quick|fast|speedy|rapid|urgent)\s+(?:asf|af|as\s+hell|as\s+f\*?ck|pls|please))\b/gi,
    category: 'vague_timeline',
    unsettledDecision: 'Informal urgency or speed demand — clarify whether this means a hard launch deadline or target page/API response speed in milliseconds.',
    weight: 0.48,
  },
  {
    pattern: /\b((?:smooth|clean|sleek|slick|simple|minimal|modern|cheap|basic|easy|dope|fire|nice|good|cool|fresh)\s+(?:asf|af|as\s+hell|as\s+f\*?ck))\b/gi,
    category: 'subjective_aesthetic',
    unsettledDecision: 'Intensified subjective quality phrase — needs concrete visual examples or measurable acceptance criteria.',
    weight: 0.44,
  },
  {
    pattern: /\b((?:super|really|very|ultra|crazy|insanely|blazing|lightning|wicked|real)\s+(?:quick|fast|speedy|snappy|zippy|responsive|rapid))\b/gi,
    category: 'unmeasured_outcome',
    unsettledDecision: 'Unquantified speed or turnaround expectation — specify either an exact calendar date or target load-time budget (e.g., < 1.5s).',
    weight: 0.44,
  },
  {
    pattern: /\b((?:super|really|very|ultra|extra|crazy|insanely|buttery)\s+(?:smooth|clean|sleek|slick|modern|simple|nice|cool|good|easy|polished|minimal|sharp|intuitive|reliable|user[- ]?friendly))\b/gi,
    category: 'subjective_aesthetic',
    unsettledDecision: 'Subjective quality intensifier — lacks concrete references or measurable acceptance thresholds.',
    weight: 0.42,
  },

  // 1. Subjective Aesthetic / Quality
  {
    pattern: /\b(modern)\b/gi,
    category: 'subjective_aesthetic',
    unsettledDecision: 'Subjective aesthetic — no reference sites, visual direction, or brand guidelines specified.',
    weight: 0.42,
  },
  {
    pattern: /\b(clean|sleek|slick|minimal|minimalist|fresh|polished|crispy|classy|fancy|trendy|aesthetic|vibe|vibes|stylish|sharp|bold|vibrant|elevated|refined)\b/gi,
    category: 'subjective_aesthetic',
    unsettledDecision: 'Subjective design style — requires visual references or an existing design system.',
    weight: 0.34,
  },
  {
    pattern: /\b(professional|premium|high[- ]end|luxury|world[- ]class|top[- ]notch|top[- ]tier|next[- ]level|attractive|nice|cool|stunning|beautiful|awesome|amazing|gorgeous|eye[- ]catching|catchy|dope|fire|lit|sick|killer|insane|crazy good|mind[- ]?blowing|wow\s*factor|stand\s*out|impressive|engaging|great|best|decent|solid|proper)\b/gi,
    category: 'subjective_aesthetic',
    unsettledDecision: 'Subjective quality bar — needs concrete examples or acceptance criteria.',
    weight: 0.38,
  },
  {
    pattern: /\b(good[- ]looking|better design|better look|looks? good|look good|look great|refresh|revamp|upgrade look|make it pop|make it better|level up|spruce up|facelift)\b/gi,
    category: 'subjective_aesthetic',
    unsettledDecision: 'Open-ended visual change — unclear what stays vs. what is redesigned from scratch.',
    weight: 0.36,
  },

  // 2. Unbounded Scope / Complexity
  {
    pattern: /\b(simple|basic|small|lightweight|mini|straightforward|minimalistic|barebones)\b/gi,
    category: 'unbounded_scope',
    unsettledDecision: 'Relative complexity qualifier — exact page/screen count, features, and exclusions are unspecified.',
    weight: 0.4,
  },
  {
    pattern: /\b(full|complete|comprehensive|end[- ]to[- ]end|all[- ]in[- ]one|everything|whole thing|full[- ]featured|feature[- ]rich)\b/gi,
    category: 'unbounded_scope',
    unsettledDecision: 'Open-ended scope boundary — exact list of included vs. excluded modules is undefined.',
    weight: 0.42,
  },
  {
    pattern: /\b(standard features|usual stuff|normal features|common features|typical features|all the usual|etc\.?|and more|and stuff|things like that|stuff like that|whatever (?:works|else|you think)|you decide|up to you|somehow)\b/gi,
    category: 'unbounded_scope',
    unsettledDecision: 'Implicit catch-all phrase — leaves required features unenumerated.',
    weight: 0.45,
  },
  {
    pattern: /\b(like\s+(?:amazon|uber|airbnb|netflix|spotify|shopify|notion|instagram|whatsapp|stripe|swiggy|zomato|apple|linear|figma|tiktok|youtube|slack|discord))\b/gi,
    category: 'unbounded_scope',
    unsettledDecision: 'Brand-comparison shorthand — unclear which tiny MVP subset of that platform is actually needed.',
    weight: 0.48,
  },
  {
    pattern: /\b(scalable|robust|flexible|future[- ]proof|enterprise[- ]grade|production[- ]ready|high[- ]quality|well[- ]built|modular|powerful|advanced|smart)\b/gi,
    category: 'unbounded_scope',
    unsettledDecision: 'Unquantified engineering requirement — no concurrency, traffic, or uptime targets specified.',
    weight: 0.34,
  },

  // 3. Vague Timeline / Urgency
  {
    pattern: /\b(quickly|quick|fast|speedy|rapid|rapidly|pronto|asap|a\.s\.a\.p\.|urgent|urgently|immediately|right away|as soon as possible|in no time|real quick|yesterday)\b/gi,
    category: 'vague_timeline',
    unsettledDecision: 'Vague speed or urgency wording — clarify whether this refers to a concrete calendar launch date or measurable app performance.',
    weight: 0.45,
  },
  {
    pattern: /\b(soon|soonish|shortly|sometime|whenever|next month|next week|this week|few days|couple of days|couple weeks|by friday|by monday|tight deadline|in a rush|rush job)\b/gi,
    category: 'vague_timeline',
    unsettledDecision: 'Relative or unanchored timeframe — needs an exact calendar target date and timezone.',
    weight: 0.38,
  },

  // 4. Unmeasured Outcome / Metric
  {
    pattern: /\b(converts? better|higher conversion|boost sales|increase sales|more leads|more traffic|grow revenue|improve roi|drive engagement|scale fast)\b/gi,
    category: 'unmeasured_outcome',
    unsettledDecision: 'Unmeasured business metric — no baseline rate, target KPI, or analytics setup defined.',
    weight: 0.44,
  },
  {
    pattern: /\b(user[- ]friendly|intuitive|seamless|smooth|buttery|fluid|snappy|zippy|lag[- ]?free|zero[- ]?lag|no lag|easy to use|effortless|frictionless|hassle[- ]?free|fast[- ]loading|seo[- ]friendly|mobile[- ]friendly|high[- ]performing|performant|optimized|efficient|reliable|bug[- ]?free|viral|responsive)\b/gi,
    category: 'unmeasured_outcome',
    unsettledDecision: 'Unmeasured usability or performance claim — lacks testable acceptance thresholds (e.g., load time, target devices, or QA bar).',
    weight: 0.34,
  },
  {
    pattern: /\b(reasonable budget|affordable|cheap|budget[- ]friendly|low cost|good price|not too expensive|fair price|pocket[- ]friendly)\b/gi,
    category: 'unmeasured_outcome',
    unsettledDecision: 'Subjective budget wording — no concrete price range or currency specified.',
    weight: 0.38,
  },
  {
    pattern: /\b(asf|af|as\s+hell|as\s+f\*?ck)\b/gi,
    category: 'unmeasured_outcome',
    unsettledDecision: 'Informal slang intensifier — replace with specific, testable expectations before quoting.',
    weight: 0.32,
  },
];

// Domain weighted keywords for lightweight Naive-Bayes / TF-IDF domain lens routing
const DOMAIN_WEIGHTS: Record<DomainLens, Array<{ pattern: RegExp; weight: number }>> = {
  Website: [
    { pattern: /\b(website|web site|site|landing page|homepage|home page|portfolio|brochure|blog)\b/gi, weight: 2.4 },
    { pattern: /\b(e[- ]?commerce|online store|storefront|shop|shopify|wordpress|webflow|pages?|sitemap)\b/gi, weight: 2.1 },
    { pattern: /\b(seo|domain|hosting|cms|contact form|copywriting|converts?)\b/gi, weight: 1.4 },
  ],
  'Web/Mobile App': [
    { pattern: /\b(mobile app|ios|android|react native|flutter|app)\b/gi, weight: 2.5 },
    { pattern: /\b(web app|saas|portal|dashboard|platform|crm|erp|marketplace|booking system)\b/gi, weight: 2.4 },
    { pattern: /\b(login|auth|authentication|roles?|permissions?|api|database|admin panel|billing|subscription|checkout|real[- ]?time|notifications?)\b/gi, weight: 1.6 },
  ],
  Design: [
    { pattern: /\b(figma|wireframe|prototype|ui\/?ux|ux design|ui design|mockups?|design system)\b/gi, weight: 2.7 },
    { pattern: /\b(brand identity|branding|logo design|style guide|typography|color palette|visual refresh|redesign)\b/gi, weight: 1.9 },
    { pattern: /\b(screens?|components?|illustrations?|deck|pitch deck|social media creatives?)\b/gi, weight: 1.3 },
  ],
  General: [
    { pattern: /\b(project|deliverable|help us|build|create|need a|looking for)\b/gi, weight: 0.5 },
  ],
};

// High-scope complexity signals vs tight-constraint signals for Scope-Tension Detector
const HIGH_SCOPE_SIGNALS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\b(full custom (?:client )?portal|custom portal|client portal)\b/gi, label: 'custom portal' },
  { pattern: /\b(e[- ]?commerce store|online store|marketplace|multi[- ]vendor)\b/gi, label: 'e-commerce/marketplace' },
  { pattern: /\b(mobile app|ios and android|cross[- ]platform app)\b/gi, label: 'mobile app' },
  { pattern: /\b(admin panel|role[- ]based|roles?,?\s*billing|billing|payment gateway|subscriptions?)\b/gi, label: 'multi-role/billing workflows' },
  { pattern: /\b(like\s+(?:amazon|uber|airbnb|netflix|shopify|notion|whatsapp|swiggy|zomato))\b/gi, label: 'platform-scale benchmark' },
  { pattern: /\b(ai[- ]powered|chatbot|real[- ]?time|booking system|crm|erp|saas platform)\b/gi, label: 'complex backend system' },
];

const TIGHT_CONSTRAINT_SIGNALS: Array<{ pattern: RegExp; label: string; severity: 'high' | 'moderate' }> = [
  { pattern: /\b(by friday|by monday|by tomorrow|this week|few days|couple of days|48 hours|24 hours|in a week)\b/gi, label: 'compressed deadline', severity: 'high' },
  { pattern: /\b(asap|urgent|urgently|quickly|quick|immediately|fast|pronto)\b/gi, label: 'unanchored urgency', severity: 'moderate' },
  { pattern: /\b(keep it simple|simple|basic|small budget|cheap|low budget|reasonable budget|affordable|budget[- ]friendly|under \$?\d{2,3}\b)\b/gi, label: 'simplified/low-cost expectation', severity: 'high' },
  { pattern: /\b(next month)\b/gi, label: 'short relative timeline', severity: 'moderate' },
];

const QUANTITATIVE_ANCHOR_PATTERNS = [
  /\b\d+\s*(?:pages?|screens?|sections?|products?|users?|weeks?|days?|months?|hours?|revisions?)\b/i,
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b/i,
  /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/,
  /(?:\$|₹|€|£|usd|inr)\s*\d[\d,]*/i,
  /\bhttps?:\/\/\S+/i,
];

const HEDGE_PATTERNS = /\b(maybe|probably|roughly|something like|sort of|kind of|not sure|whatever works|you decide|up to you|etc\.?|idk|tbh|ngl)\b/gi;

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

function splitIntoSentencesWithOffsets(text: string): Array<{ text: string; start: number; end: number }> {
  const results: Array<{ text: string; start: number; end: number }> = [];
  const regex = /[^\n.!?]+(?:[.!?]+|$)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const rawSegment = match[0];
    const leadingSpaces = rawSegment.length - rawSegment.trimStart().length;
    const trimmed = rawSegment.trim();
    if (!trimmed) continue;
    const start = match.index + leadingSpaces;
    const end = start + trimmed.length;
    results.push({ text: trimmed, start, end });
  }

  if (results.length === 0 && text.trim().length > 0) {
    results.push({ text: text.trim(), start: 0, end: text.trim().length });
  }
  return results;
}

export function scanAmbiguityLexicon(text: string): LexiconMatch[] {
  const matches: LexiconMatch[] = [];

  for (const rule of AMBIGUITY_LEXICON) {
    rule.pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.pattern.exec(text)) !== null) {
      const start = m.index;
      const end = m.index + m[0].length;
      const overlaps = matches.some((existing) => start < existing.end && end > existing.start);
      if (!overlaps) {
        matches.push({
          term: m[0],
          category: rule.category,
          categoryLabel: CATEGORY_LABELS[rule.category],
          start,
          end,
          unsettledDecision: rule.unsettledDecision,
        });
      }
    }
  }

  return matches.sort((a, b) => a.start - b.start);
}

export function detectScopeTensions(text: string): ScopeTension[] {
  const highMatches: Array<{ quote: string; label: string }> = [];
  const constraintMatches: Array<{ quote: string; label: string; severity: 'high' | 'moderate' }> = [];

  for (const sig of HIGH_SCOPE_SIGNALS) {
    sig.pattern.lastIndex = 0;
    const m = sig.pattern.exec(text);
    if (m) {
      highMatches.push({ quote: m[0], label: sig.label });
    }
  }

  for (const sig of TIGHT_CONSTRAINT_SIGNALS) {
    sig.pattern.lastIndex = 0;
    const m = sig.pattern.exec(text);
    if (m) {
      constraintMatches.push({ quote: m[0], label: sig.label, severity: sig.severity });
    }
  }

  if (highMatches.length === 0 || constraintMatches.length === 0) {
    return [];
  }

  const tensions: ScopeTension[] = [];
  const primaryHigh = highMatches[0];
  const primaryConstraint =
    constraintMatches.find((c) => c.severity === 'high') ?? constraintMatches[0];

  const multipleHighSignals = highMatches.length >= 2;
  const severity: 'high' | 'moderate' =
    primaryConstraint.severity === 'high' || multipleHighSignals ? 'high' : 'moderate';

  const highSummary = highMatches
    .slice(0, 2)
    .map((h) => `"${h.quote}"`)
    .join(' + ');

  tensions.push({
    id: 'tension-1',
    severity,
    title: 'Scope vs. Complexity / Timeline Tension',
    detail: `Request combines ${highSummary} (${primaryHigh.label}) with "${primaryConstraint.quote}" (${primaryConstraint.label}). Clarify MVP boundaries and realistic milestones before quoting.`,
    highScopeQuote: primaryHigh.quote,
    constraintQuote: primaryConstraint.quote,
  });

  // Check if there is a distinct second constraint type (e.g., both "keep it simple" and "by Friday")
  if (constraintMatches.length >= 2) {
    const secondary = constraintMatches.find((c) => c.label !== primaryConstraint.label);
    if (secondary) {
      tensions.push({
        id: 'tension-2',
        severity: secondary.severity,
        title: 'Timeline vs. Feature Depth Risk',
        detail: `"${secondary.quote}" (${secondary.label}) may conflict with implementing ${highSummary} without cutting secondary modules to Phase 2.`,
        highScopeQuote: primaryHigh.quote,
        constraintQuote: secondary.quote,
      });
    }
  }

  return tensions;
}

export function classifyDomain(text: string): {
  detectedDomain: DomainLens;
  confidence: number;
  scores: Record<DomainLens, number>;
} {
  const rawScores: Record<DomainLens, number> = {
    General: 0.4,
    Website: 0,
    'Web/Mobile App': 0,
    Design: 0,
  };

  for (const domain of Object.keys(DOMAIN_WEIGHTS) as DomainLens[]) {
    for (const rule of DOMAIN_WEIGHTS[domain]) {
      rule.pattern.lastIndex = 0;
      const hits = text.match(rule.pattern);
      if (hits) {
        rawScores[domain] += rule.weight * Math.min(hits.length, 3);
      }
    }
  }

  // Softmax normalization for clean confidence scores
  const domains: DomainLens[] = ['Website', 'Web/Mobile App', 'Design', 'General'];
  const maxRaw = Math.max(...domains.map((d) => rawScores[d]));
  const expMap: Record<DomainLens, number> = {
    General: Math.exp((rawScores.General - maxRaw) * 0.7),
    Website: Math.exp((rawScores.Website - maxRaw) * 0.7),
    'Web/Mobile App': Math.exp((rawScores['Web/Mobile App'] - maxRaw) * 0.7),
    Design: Math.exp((rawScores.Design - maxRaw) * 0.7),
  };
  const sumExp = Object.values(expMap).reduce((a, b) => a + b, 0);

  const normalizedScores: Record<DomainLens, number> = {
    General: Number((expMap.General / sumExp).toFixed(3)),
    Website: Number((expMap.Website / sumExp).toFixed(3)),
    'Web/Mobile App': Number((expMap['Web/Mobile App'] / sumExp).toFixed(3)),
    Design: Number((expMap.Design / sumExp).toFixed(3)),
  };

  let detectedDomain: DomainLens = 'General';
  let bestScore = -1;
  for (const d of domains) {
    if (rawScores[d] > bestScore) {
      bestScore = rawScores[d];
      detectedDomain = d;
    }
  }

  // If no strong signal matched any specific domain, default to General
  if (rawScores.Website === 0 && rawScores['Web/Mobile App'] === 0 && rawScores.Design === 0) {
    detectedDomain = 'General';
  }

  return {
    detectedDomain,
    confidence: normalizedScores[detectedDomain],
    scores: normalizedScores,
  };
}

/**
 * Stage 1 Lightweight ML Ambiguity & Domain Classifier.
 * Deterministic linear logistic scorer combining 4-category ambiguity lexicon density,
 * hedge tokens, quantitative anchor absence, and message brevity.
 */
export function runStage1MLClassifier(rawInput: string): Stage1MLResult {
  const startTime = performance.now();
  const normalizedText = normalizeRequestWhitespace(rawInput);
  const allMatches = scanAmbiguityLexicon(normalizedText);
  const rawSentences = splitIntoSentencesWithOffsets(normalizedText);

  const sentences: SentenceAnalysis[] = rawSentences.map((sent) => {
    const matchedTerms = allMatches.filter(
      (m) => m.start >= sent.start && m.end <= sent.end,
    );
    const wordCount = Math.max(1, sent.text.split(/\s+/).length);
    const lexiconWeight = matchedTerms.reduce((acc, m) => {
      const rule = AMBIGUITY_LEXICON.find((r) => {
        r.pattern.lastIndex = 0;
        return r.category === m.category && r.pattern.test(m.term);
      });
      return acc + (rule ? rule.weight : 0.35);
    }, 0);
    const hedgeHits = (sent.text.match(HEDGE_PATTERNS) ?? []).length;
    const quantAnchors = QUANTITATIVE_ANCHOR_PATTERNS.filter((p) => p.test(sent.text)).length;

    // Linear logit trained to separate Explicit Fact (<0.5) vs Subjective/Vague (>=0.5)
    let logit = -0.35;
    logit += lexiconWeight * 2.8;
    logit += (matchedTerms.length / wordCount) * 3.2;
    logit += hedgeHits * 0.9;
    logit -= quantAnchors * 1.15;
    if (wordCount <= 8 && quantAnchors === 0) {
      logit += 0.65; // ultra-short requests without concrete numbers carry high implicit vagueness
    }
    if (matchedTerms.length === 0 && quantAnchors >= 1) {
      logit -= 0.8;
    }

    const ambiguityScore = Number(sigmoid(logit).toFixed(3));
    return {
      text: sent.text,
      start: sent.start,
      end: sent.end,
      ambiguityScore,
      label: ambiguityScore >= 0.5 ? 'Subjective/Vague' : 'Explicit Fact',
      matchedTerms,
    };
  });

  const avgSentenceScore =
    sentences.length > 0
      ? sentences.reduce((sum, s) => sum + s.ambiguityScore, 0) / sentences.length
      : 0.5;

  // Boost overall ambiguity if total word count is very short and lacks quantitative anchors
  const totalWords = normalizedText.split(/\s+/).filter(Boolean).length;
  const totalQuantAnchors = QUANTITATIVE_ANCHOR_PATTERNS.filter((p) =>
    p.test(normalizedText),
  ).length;
  let overallAmbiguityScore = avgSentenceScore;
  if (totalWords <= 12 && totalQuantAnchors === 0 && allMatches.length >= 1) {
    overallAmbiguityScore = Math.max(overallAmbiguityScore, 0.82);
  }
  overallAmbiguityScore = Number(Math.min(0.99, Math.max(0.05, overallAmbiguityScore)).toFixed(3));

  const domainResult = classifyDomain(normalizedText);
  const tensions = detectScopeTensions(normalizedText);
  const latencyMs = Math.max(1, Math.round(performance.now() - startTime));

  return {
    normalizedText,
    detectedDomain: domainResult.detectedDomain,
    domainConfidence: domainResult.confidence,
    domainScores: domainResult.scores,
    overallAmbiguityScore,
    sentences,
    lexiconMatches: allMatches,
    tensions,
    latencyMs,
  };
}
