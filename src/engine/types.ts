import { z } from 'zod';

export type DomainLens = 'General' | 'Website' | 'Web/Mobile App' | 'Design';
export type DomainLensOption = 'Auto' | DomainLens;
export type AuditStatus = 'confirmed' | 'unclear' | 'missing';
export type AmbiguityCategory =
  | 'subjective_aesthetic'
  | 'unbounded_scope'
  | 'vague_timeline'
  | 'unmeasured_outcome';

export type BriefDimensionKey =
  | 'deliverable'
  | 'pages_scope'
  | 'core_features'
  | 'content_owner'
  | 'target_deadline'
  | 'definition_of_done';

export interface QuoteSpan {
  quote: string;
  start: number;
  end: number;
}

export interface LexiconMatch {
  term: string;
  category: AmbiguityCategory;
  categoryLabel: string;
  start: number;
  end: number;
  unsettledDecision: string;
}

export interface SentenceAnalysis {
  text: string;
  start: number;
  end: number;
  ambiguityScore: number;
  label: 'Subjective/Vague' | 'Explicit Fact';
  matchedTerms: LexiconMatch[];
}

export interface ScopeTension {
  id: string;
  severity: 'high' | 'moderate';
  title: string;
  detail: string;
  highScopeQuote: string;
  constraintQuote: string;
}

export interface Stage1MLResult {
  normalizedText: string;
  detectedDomain: DomainLens;
  domainConfidence: number;
  domainScores: Record<DomainLens, number>;
  overallAmbiguityScore: number;
  sentences: SentenceAnalysis[];
  lexiconMatches: LexiconMatch[];
  tensions: ScopeTension[];
  latencyMs: number;
}

export interface AuditItem {
  id: string;
  status: AuditStatus;
  dimensionKey?: BriefDimensionKey;
  category: string;
  title: string;
  detail: string;
  sourceQuote?: string;
  span?: QuoteSpan;
  ambiguityCategory?: AmbiguityCategory;
  verified: boolean;
  questionAsked?: string;
  resolvedAnswer?: string;
  resolvedVia?: 'original' | 'manual' | 'client_reply';
}

export interface BriefField {
  key: BriefDimensionKey;
  label: string;
  value: string;
  status: 'confirmed' | 'to_be_confirmed';
  sourceQuote?: string;
  span?: QuoteSpan;
  resolvedVia?: 'original' | 'manual' | 'client_reply';
}

export interface DeliverableItem {
  id: string;
  text: string;
  status: 'confirmed' | 'to_be_confirmed';
  completed: boolean;
  sourceQuote?: string;
}

export interface ClientQuestion {
  id: string;
  priority: 'quote_blocker' | 'execution_detail';
  question: string;
  dimensionKey?: BriefDimensionKey;
  rationale: string;
  included: boolean;
}

export interface ReadinessSummary {
  confirmedCount: number;
  totalDimensions: number;
  riskLevel: 'High Ambiguity Risk' | 'Moderate Ambiguity Risk' | 'Ready to Quote';
  ambiguityScore: number;
}

export interface GroundingReport {
  totalClaimsChecked: number;
  verifiedCount: number;
  blockedCount: number;
  reflectionTriggered: boolean;
  groundingAccuracyPct: number;
  engineUsed: 'hybrid_groq' | 'hybrid_gemini' | 'offline_ml';
  latencyMs: number;
}

export interface BriefAnalysis {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  originalRequest: string;
  piiRedacted: boolean;
  piiRedactionCount: number;
  selectedDomain: DomainLensOption;
  effectiveDomain: DomainLens;
  detectedDomain: DomainLens;
  mlSummary: Stage1MLResult;
  readiness: ReadinessSummary;
  auditItems: AuditItem[];
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  questions: ClientQuestion[];
  tensions: ScopeTension[];
  grounding: GroundingReport;
  replyHistory: Array<{
    id: string;
    timestamp: string;
    replyText: string;
    resolvedDimensions: BriefDimensionKey[];
  }>;
}

export interface SolveProgressEvent {
  id: string;
  draftId: string;
  label: string;
  answer: string;
  questionAsked?: string;
  beforeScore: number;
  afterScore: number;
  beforeLetter: 'A' | 'B' | 'C' | 'D' | 'F';
  afterLetter: 'A' | 'B' | 'C' | 'D' | 'F';
}

export interface ReplyResolutionItem {
  dimensionKey: BriefDimensionKey;
  value: string;
  sourceQuote: string;
  span: QuoteSpan;
}

export interface ReplyReconciliationResult {
  resolutions: ReplyResolutionItem[];
  newDeliverables: Array<{ text: string; sourceQuote: string }>;
  ungroundedBlockedCount: number;
  engineUsed: 'hybrid_groq' | 'hybrid_gemini' | 'offline_ml';
}

export const AnalyzeRequestSchema = z.object({
  rawRequest: z
    .string()
    .trim()
    .min(3, 'Please paste a client request with at least 3 characters.')
    .max(8000, 'Request exceeds the 8,000-character limit.'),
  domainLens: z.enum(['Auto', 'General', 'Website', 'Web/Mobile App', 'Design']).default('Auto'),
  mode: z.enum(['hybrid', 'offline_ml']).default('hybrid'),
  piiRedacted: z.boolean().default(false),
  piiRedactionCount: z.number().int().min(0).max(500).default(0),
});

export const ReconcileReplyRequestSchema = z.object({
  originalRequest: z.string().min(1).max(8000),
  replyText: z
    .string()
    .trim()
    .min(3, 'Please paste the client reply text first.')
    .max(4000, 'Client reply exceeds the 4,000-character limit.'),
  openDimensions: z
    .array(
      z.enum([
        'deliverable',
        'pages_scope',
        'core_features',
        'content_owner',
        'target_deadline',
        'definition_of_done',
      ]),
    )
    .min(1),
  mode: z.enum(['hybrid', 'offline_ml']).default('hybrid'),
});

export const CORE_BRIEF_DIMENSIONS: Array<{
  key: BriefDimensionKey;
  label: string;
  description: string;
}> = [
  {
    key: 'deliverable',
    label: 'Project Deliverable',
    description: 'Primary artifact or system explicitly requested by the client.',
  },
  {
    key: 'pages_scope',
    label: 'Pages / Scope',
    description: 'Explicit page count, screens, modules, or quantitative boundaries.',
  },
  {
    key: 'core_features',
    label: 'Core Features',
    description: 'Named functional capabilities, integrations, or workflows.',
  },
  {
    key: 'content_owner',
    label: 'Content & Asset Owner',
    description: 'Who supplies copy, logos, photography, brand assets, or catalog data.',
  },
  {
    key: 'target_deadline',
    label: 'Target Deadline',
    description: 'Specific calendar date, milestone schedule, or concrete duration.',
  },
  {
    key: 'definition_of_done',
    label: 'Definition of Done',
    description: 'Acceptance criteria, handover format, hosting/launch owner, or revision limits.',
  },
];

export const DOMAIN_LENS_GAPS: Record<DomainLens, string[]> = {
  General: [
    'Concrete deliverables and explicit boundaries',
    'Budget range and revision cap',
    'Final handover format and sign-off criteria',
  ],
  Website: [
    'Exact page count & sitemap',
    'Domain, hosting & CMS ownership',
    'Copywriting, images & brand asset ownership',
    'Responsive breakpoints & post-launch handover',
  ],
  'Web/Mobile App': [
    'Target platforms (Web, iOS, Android) & user roles',
    'Authentication, database & third-party APIs',
    'Admin dashboard & deployment environment',
    'QA testing scope & acceptance criteria',
  ],
  Design: [
    'Screen count & target device viewports',
    'Source file handover format (Figma, tokens, prototypes)',
    'Existing brand guidelines vs. net-new visual direction',
    'Number of design concepts & revision rounds',
  ],
};
