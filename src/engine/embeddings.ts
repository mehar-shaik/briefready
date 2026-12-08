import type { ClientQuestion } from './types.ts';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'do', 'does', 'did', 'will', 'would', 'could', 'should', 'can', 'may',
  'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'or', 'and',
  'your', 'you', 'we', 'our', 'us', 'this', 'that', 'these', 'those',
  'what', 'which', 'who', 'how', 'when', 'where', 'any', 'have', 'has',
  'already', 'need', 'needs', 'needed', 'please', 'share', 'provide',
]);

// Light semantic synonym canonicalization to improve deduplication accuracy
const SYNONYM_MAP: Record<string, string> = {
  deadline: 'timeline',
  launch: 'timeline',
  date: 'timeline',
  schedule: 'timeline',
  timeframe: 'timeline',
  quickly: 'timeline',
  asap: 'timeline',
  pages: 'sitemap',
  screens: 'sitemap',
  sections: 'sitemap',
  copy: 'content',
  copywriting: 'content',
  text: 'content',
  photos: 'assets',
  images: 'assets',
  logo: 'assets',
  branding: 'visual',
  style: 'visual',
  modern: 'visual',
  aesthetic: 'visual',
  examples: 'visual',
  references: 'visual',
  domain: 'hosting',
  server: 'hosting',
  deployment: 'hosting',
  budget: 'pricing',
  cost: 'pricing',
  price: 'pricing',
  signoff: 'done',
  completion: 'done',
  acceptance: 'done',
  handover: 'done',
};

type SparseVector = Map<string, number>;

export function embedSentence(text: string): SparseVector {
  const vec: SparseVector = new Map();
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = cleaned
    .split(' ')
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t))
    .map((t) => SYNONYM_MAP[t] ?? t);

  // Word unigrams (weight 2.0)
  for (const token of tokens) {
    vec.set(`w:${token}`, (vec.get(`w:${token}`) ?? 0) + 2.0);
  }

  // Word bigrams (weight 1.4)
  for (let i = 0; i < tokens.length - 1; i++) {
    const bg = `b:${tokens[i]}_${tokens[i + 1]}`;
    vec.set(bg, (vec.get(bg) ?? 0) + 1.4);
  }

  // Character trigrams for morphological overlap (weight 0.45)
  for (const token of tokens) {
    if (token.length >= 4) {
      for (let i = 0; i <= token.length - 3; i++) {
        const tri = `c:${token.slice(i, i + 3)}`;
        vec.set(tri, (vec.get(tri) ?? 0) + 0.45);
      }
    }
  }

  return vec;
}

export function cosineSimilarity(a: SparseVector, b: SparseVector): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [k, v] of a.entries()) {
    normA += v * v;
    const bv = b.get(k);
    if (bv !== undefined) {
      dot += v * bv;
    }
  }
  for (const v of b.values()) {
    normB += v * v;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Semantic similarity deduplication + blocker-first capping (max 7 concise questions).
 */
export function deduplicateQuestions(
  questions: ClientQuestion[],
  similarityThreshold = 0.52,
  maxQuestions = 7,
): ClientQuestion[] {
  // Always rank Priority 1 (Quote Blockers) ahead of Priority 2 (Execution Details)
  const sorted = [...questions].sort((a, b) => {
    if (a.priority === b.priority) return 0;
    return a.priority === 'quote_blocker' ? -1 : 1;
  });

  const kept: Array<{ item: ClientQuestion; vec: SparseVector }> = [];

  for (const q of sorted) {
    const trimmed = q.question.trim();
    if (!trimmed) continue;
    const vec = embedSentence(trimmed);

    const isDuplicate = kept.some((existing) => {
      const sim = cosineSimilarity(existing.vec, vec);
      return sim >= similarityThreshold;
    });

    if (!isDuplicate) {
      kept.push({ item: { ...q, question: trimmed }, vec });
    }
    if (kept.length >= maxQuestions) break;
  }

  return kept.map((entry, idx) => ({
    ...entry.item,
    id: entry.item.id || `q-${idx + 1}`,
  }));
}
