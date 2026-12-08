import { BUILT_IN_SAMPLES } from './samples';
import type { BriefAnalysis } from './types';

/**
 * Canonical normalized lookup key for a brief's raw client message.
 * Collapses case and repeated whitespace so identical messages never create duplicate drafts.
 */
export function normalizeBriefRequestKey(rawRequest: string): string {
  return rawRequest.trim().replace(/\s+/g, ' ').toLowerCase();
}

const BUILT_IN_SAMPLE_KEYS = new Set([
  ...BUILT_IN_SAMPLES.map((sample) => normalizeBriefRequestKey(sample.text)),
  normalizeBriefRequestKey('Build a modern website quickly'),
]);

/**
 * Returns true if the given request text matches one of the built-in sample scenarios.
 */
export function isBuiltInSampleRequest(rawRequest: string): boolean {
  return BUILT_IN_SAMPLE_KEYS.has(normalizeBriefRequestKey(rawRequest));
}

/**
 * Returns true if a draft represents a built-in sample that the user has NOT edited,
 * reconciled, or customized (so it belongs cleanly in Sample Scenarios rather than cluttering Your Briefs).
 */
export function isUntouchedBuiltInSampleDraft(draft: BriefAnalysis): boolean {
  if (!isBuiltInSampleRequest(draft.originalRequest)) return false;

  if ((draft.replyHistory?.length ?? 0) > 0) return false;
  if (
    draft.briefFields.some(
      (f) => f.resolvedVia === 'manual' || f.resolvedVia === 'client_reply',
    )
  ) {
    return false;
  }
  if (
    draft.auditItems.some(
      (item) =>
        Boolean(item.resolvedAnswer?.trim()) ||
        item.resolvedVia === 'manual' ||
        item.resolvedVia === 'client_reply',
    )
  ) {
    return false;
  }
  if (draft.questions.some((q) => q.id.startsWith('q-custom-'))) return false;
  if (draft.deliverables.some((d) => d.id.startsWith('del-custom-') || d.completed)) {
    return false;
  }

  return true;
}

function scoreDraftProgress(draft: BriefAnalysis): number {
  const confirmed = draft.readiness?.confirmedCount ?? 0;
  const replies = draft.replyHistory?.length ?? 0;
  const manualFields = draft.briefFields.filter(
    (f) => f.resolvedVia === 'manual' || f.resolvedVia === 'client_reply',
  ).length;
  const resolvedAuditItems = draft.auditItems.filter(
    (i) =>
      Boolean(i.resolvedAnswer?.trim()) ||
      i.resolvedVia === 'manual' ||
      i.resolvedVia === 'client_reply',
  ).length;
  const customItems =
    draft.questions.filter((q) => q.id.startsWith('q-custom-')).length +
    draft.deliverables.filter((d) => d.id.startsWith('del-custom-') || d.completed).length;

  return (
    manualFields * 25 +
    replies * 20 +
    resolvedAuditItems * 12 +
    customItems * 6 +
    confirmed * 5
  );
}

function parseTimestamp(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Deduplicates saved drafts by normalized originalRequest (retaining the version with
 * the most user progress, or newest updatedAt on ties). Optionally strips untouched
 * built-in sample copies so they stay cleanly in the Sample Scenarios library.
 */
export function dedupeBriefDrafts(
  drafts: BriefAnalysis[],
  options?: { stripUntouchedSamples?: boolean },
): BriefAnalysis[] {
  const stripUntouchedSamples = options?.stripUntouchedSamples ?? true;
  const bestByKey = new Map<string, BriefAnalysis>();
  const keyOrder: string[] = [];

  for (const draft of drafts) {
    if (!draft || typeof draft.id !== 'string' || typeof draft.originalRequest !== 'string') {
      continue;
    }

    const key = normalizeBriefRequestKey(draft.originalRequest) || draft.id;
    const existing = bestByKey.get(key);

    if (!existing) {
      bestByKey.set(key, draft);
      keyOrder.push(key);
      continue;
    }

    const existingScore = scoreDraftProgress(existing);
    const incomingScore = scoreDraftProgress(draft);
    const existingTime = parseTimestamp(existing.updatedAt || existing.createdAt);
    const incomingTime = parseTimestamp(draft.updatedAt || draft.createdAt);

    if (
      incomingScore > existingScore ||
      (incomingScore === existingScore && incomingTime > existingTime)
    ) {
      bestByKey.set(key, draft);
    }
  }

  const deduped: BriefAnalysis[] = [];
  for (const key of keyOrder) {
    const item = bestByKey.get(key);
    if (!item) continue;
    if (stripUntouchedSamples && isUntouchedBuiltInSampleDraft(item)) {
      continue;
    }
    deduped.push(item);
  }

  return deduped.sort(
    (a, b) =>
      parseTimestamp(b.updatedAt || b.createdAt) - parseTimestamp(a.updatedAt || a.createdAt),
  );
}

/**
 * Inserts or updates a draft at the top of the list while replacing any existing draft
 * with the same id OR identical normalized client message (preventing duplicates).
 */
export function upsertBriefDraft(
  drafts: BriefAnalysis[],
  incoming: BriefAnalysis,
): BriefAnalysis[] {
  const incomingKey = normalizeBriefRequestKey(incoming.originalRequest);
  const filtered = drafts.filter((d) => {
    if (d.id === incoming.id) return false;
    if (incomingKey && normalizeBriefRequestKey(d.originalRequest) === incomingKey) {
      return false;
    }
    return true;
  });

  return [incoming, ...filtered];
}
