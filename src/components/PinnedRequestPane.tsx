import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  ClipboardCheck,
  Copy,
  Edit3,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { buildLiveRequestSummary } from '../engine/liveBriefSummary';
import type {
  AuditItem,
  BriefAnalysis,
  BriefDimensionKey,
  DomainLensOption,
} from '../engine/types';
import { copyToClipboard } from '../utils/storage';

interface PinnedRequestPaneProps {
  analysis: BriefAnalysis;
  activeAuditId: string | null;
  onSelectSpanFromRequest: (auditId: string) => void;
  onSelectDimension?: (dimensionKey: BriefDimensionKey) => void;
  onChangeDomainLens: (lens: DomainLensOption) => void;
  onReanalyzeRequest: (
    updatedText: string,
    lens: DomainLensOption,
    forceMode?: 'hybrid' | 'offline_ml',
  ) => void;
  isReanalyzing: boolean;
}

interface TextSegment {
  text: string;
  start: number;
  end: number;
  linkedItem?: AuditItem;
}

const DOMAIN_LENSES: DomainLensOption[] = ['Auto', 'General', 'Website', 'Web/Mobile App', 'Design'];

function buildHighlightedSegments(text: string, items: AuditItem[]): TextSegment[] {
  const spannedItems = items
    .filter(
      (i): i is AuditItem & { span: { quote: string; start: number; end: number } } =>
        Boolean(i.span) && (i.status === 'confirmed' || i.status === 'unclear'),
    )
    .sort((a, b) => {
      if (a.span.start !== b.span.start) return a.span.start - b.span.start;
      if (a.status !== b.status) return a.status === 'unclear' ? -1 : 1;
      return b.span.end - b.span.start - (a.span.end - a.span.start);
    });

  const nonOverlapping: Array<AuditItem & { span: { quote: string; start: number; end: number } }> =
    [];
  let cursor = 0;
  for (const item of spannedItems) {
    if (
      item.span.start >= cursor &&
      item.span.end <= text.length &&
      item.span.end > item.span.start
    ) {
      nonOverlapping.push(item);
      cursor = item.span.end;
    }
  }

  const segments: TextSegment[] = [];
  let pos = 0;
  for (const item of nonOverlapping) {
    if (item.span.start > pos) {
      segments.push({
        text: text.slice(pos, item.span.start),
        start: pos,
        end: item.span.start,
      });
    }
    segments.push({
      text: text.slice(item.span.start, item.span.end),
      start: item.span.start,
      end: item.span.end,
      linkedItem: item,
    });
    pos = item.span.end;
  }

  if (pos < text.length) {
    segments.push({
      text: text.slice(pos),
      start: pos,
      end: text.length,
    });
  }

  return segments;
}

export function PinnedRequestPane({
  analysis,
  activeAuditId,
  onSelectSpanFromRequest,
  onSelectDimension,
  onChangeDomainLens,
  onReanalyzeRequest,
  isReanalyzing,
}: PinnedRequestPaneProps) {
  const [isEditingOriginal, setIsEditingOriginal] = useState(false);
  const [draftRequestText, setDraftRequestText] = useState(analysis.originalRequest);
  const [showQuoteDetails, setShowQuoteDetails] = useState(false);
  const [copiedUpdatedBrief, setCopiedUpdatedBrief] = useState(false);
  const [showAssembledBrief, setShowAssembledBrief] = useState(false);

  useEffect(() => {
    setIsEditingOriginal(false);
    setDraftRequestText(analysis.originalRequest);
    setShowQuoteDetails(false);
    setCopiedUpdatedBrief(false);
    setShowAssembledBrief(false);
  }, [analysis.id, analysis.originalRequest]);

  const segments = useMemo(
    () => buildHighlightedSegments(analysis.originalRequest, analysis.auditItems),
    [analysis.originalRequest, analysis.auditItems],
  );
  const liveSummary = useMemo(() => buildLiveRequestSummary(analysis), [analysis]);

  useEffect(() => {
    if (liveSummary.userSolvedCount > 0) {
      setShowAssembledBrief(true);
    }
  }, [liveSummary.userSolvedCount]);

  const handleCopyUpdatedBrief = async () => {
    const ok = await copyToClipboard(liveSummary.assembledRequestText);
    if (ok) {
      setCopiedUpdatedBrief(true);
      window.setTimeout(() => setCopiedUpdatedBrief(false), 1800);
    }
  };

  const confirmedCount = analysis.auditItems.filter((i) => i.status === 'confirmed').length;
  const unclearCount = analysis.auditItems.filter((i) => i.status === 'unclear').length;
  const vaguenessPct = Math.round(analysis.mlSummary.overallAmbiguityScore * 100);
  const isOfflineOnly = analysis.grounding.engineUsed === 'offline_ml';

  return (
    <div aria-label="Client transcript and live specification sheet" className="space-y-4">
      <section className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        {/* Transcript Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-hairline)] px-5 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-[15px] font-bold tracking-[-0.01em] text-[var(--ink-primary)]">
              Client transcript
            </h2>
            <span className="hidden font-mono text-[11px] text-[var(--ink-muted)] tabular-nums sm:inline">
              {confirmedCount} verified · {unclearCount} vague
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="domain-lens-select" className="sr-only">
              Project type
            </label>
            <select
              id="domain-lens-select"
              aria-label="Project type"
              value={analysis.selectedDomain}
              disabled={isReanalyzing}
              onChange={(e) => onChangeDomainLens(e.target.value as DomainLensOption)}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
            >
              {DOMAIN_LENSES.map((lens) => (
                <option key={lens} value={lens}>
                  {lens === 'Auto' ? `Auto (${analysis.detectedDomain})` : lens}
                </option>
              ))}
            </select>

            {!isEditingOriginal && isOfflineOnly && (
              <button
                type="button"
                disabled={isReanalyzing}
                onClick={() =>
                  onReanalyzeRequest(analysis.originalRequest, analysis.selectedDomain, 'hybrid')
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent-soft)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--accent-soft-ink)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {isReanalyzing ? 'Checking…' : 'AI verify'}
              </button>
            )}

            {!isEditingOriginal ? (
              <button
                type="button"
                onClick={() => {
                  setDraftRequestText(analysis.originalRequest);
                  setIsEditingOriginal(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)] whitespace-nowrap shrink-0"
              >
                <Edit3 className="h-3 w-3" aria-hidden="true" />
                Edit
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingOriginal(false)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                Cancel
              </button>
            )}
          </div>
        </div>

        {/* Reading Canvas */}
        <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-inset)] px-5 py-6 sm:px-7">
          {isEditingOriginal ? (
            <div className="space-y-3">
              <label htmlFor="edit-original-request" className="sr-only">
                Edit client message
              </label>
              <textarea
                id="edit-original-request"
                value={draftRequestText}
                onChange={(e) => setDraftRequestText(e.target.value)}
                maxLength={8000}
                rows={5}
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3 text-sm leading-relaxed text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingOriginal(false)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isReanalyzing || draftRequestText.trim().length < 3}
                  onClick={() => {
                    setIsEditingOriginal(false);
                    onReanalyzeRequest(draftRequestText, analysis.selectedDomain, 'hybrid');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  {isReanalyzing ? 'Checking…' : 'Re-scan brief'}
                </button>
              </div>
            </div>
          ) : (
            <div
              data-testid="pinned-request-body"
              className="text-[16.5px] leading-[1.75] text-[var(--ink-primary)] whitespace-pre-wrap break-words sm:text-[17.5px]"
            >
              {segments.map((seg, idx) => {
                if (!seg.linkedItem) {
                  return <span key={`${seg.start}-${idx}`}>{seg.text}</span>;
                }
                const item = seg.linkedItem;
                const isSelected = activeAuditId === item.id;
                const isConfirmed = item.status === 'confirmed';

                return (
                  <button
                    key={`${item.id}-${seg.start}`}
                    id={`request-span-${item.id}`}
                    type="button"
                    onClick={() => onSelectSpanFromRequest(item.id)}
                    title={
                      isConfirmed
                        ? `Jump to clear detail for “${seg.text}”`
                        : `Jump to clarify “${seg.text}”`
                    }
                    aria-label={`${isConfirmed ? 'Verified' : 'Vague'} quote: ${seg.text}. Jump to section in workbench.`}
                    className={`inline cursor-pointer px-1.5 py-0.5 text-left font-medium transition-all duration-150 ease-out active:scale-[0.97] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                      isConfirmed
                        ? 'border-b-2 border-[var(--status-ok)] bg-[var(--status-ok-bg)] text-[var(--ink-primary)] hover:brightness-95 dark:hover:brightness-110'
                        : 'border-b-2 border-[var(--status-warn)] bg-[var(--status-warn-bg)] text-[var(--ink-primary)] hover:brightness-95 dark:hover:brightness-110'
                    } ${
                      isSelected
                        ? 'border-b-[3px] border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-soft-ink)] highlight-flash'
                        : ''
                    }`}
                  >
                    {seg.text}
                  </button>
                );
              })}
            </div>
          )}

          {analysis.piiRedacted && analysis.piiRedactionCount > 0 && (
            <p className="mt-4 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--status-ok)]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-mono tabular-nums">{analysis.piiRedactionCount}</span> contact{' '}
              {analysis.piiRedactionCount === 1 ? 'detail' : 'details'} masked
            </p>
          )}
        </div>

        {/* Hairline 2×3 Live Scope Sheet */}
        <div className="px-5 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-2 pb-2.5">
            <p className="text-xs font-semibold text-[var(--ink-primary)]">Live scope sheet</p>
            <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
              {analysis.readiness.confirmedCount}/{analysis.readiness.totalDimensions} clear
            </span>
          </div>

          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--border-hairline)] sm:grid-cols-2">
            {analysis.briefFields.map((field) => {
              const confirmed = field.status === 'confirmed';
              return (
                <button
                  key={field.key}
                  type="button"
                  onClick={() => onSelectDimension?.(field.key)}
                  className="group flex items-start justify-between gap-3 bg-[var(--bg-surface)] px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-[var(--ink-muted)] group-hover:text-[var(--ink-secondary)]">
                      {field.label}
                    </p>
                    <p
                      className={`mt-0.5 text-xs leading-snug ${
                        confirmed
                          ? 'font-medium text-[var(--ink-primary)]'
                          : 'italic text-[var(--ink-muted)]'
                      }`}
                    >
                      {field.value}
                    </p>
                  </div>
                  {confirmed ? (
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-ok)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <CircleDashed
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] opacity-65 transition-opacity group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {analysis.replyHistory.length > 0 && (
            <div className="mt-4 border-t border-[var(--border-hairline)] pt-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--ink-primary)]">Latest client reply</span>
                <span className="font-mono text-[11px] font-semibold text-[var(--status-ok)] tabular-nums">
                  +{analysis.replyHistory[0].resolvedDimensions.length} saved
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                &ldquo;{analysis.replyHistory[0].replyText}&rdquo;
              </p>
            </div>
          )}
        </div>

        {/* Quiet Grounding & Assembled Brief Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-inset)] px-5 py-2.5 sm:px-6">
          <button
            type="button"
            onClick={() => setShowQuoteDetails((prev) => !prev)}
            aria-expanded={showQuoteDetails}
            className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--status-ok)]"
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              {analysis.grounding.groundingAccuracyPct}%
            </span>{' '}
            verbatim verified
            {showQuoteDetails ? (
              <ChevronDown className="h-3 w-3 text-[var(--ink-muted)]" />
            ) : (
              <ChevronRight className="h-3 w-3 text-[var(--ink-muted)]" />
            )}
          </button>

          <div className="flex items-center gap-2.5 text-[11.5px]">
            <button
              type="button"
              onClick={() => setShowAssembledBrief((v) => !v)}
              className="font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              {showAssembledBrief
                ? 'Hide readout'
                : `Assembled brief (${liveSummary.readinessPct}%)`}
            </button>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <button
              type="button"
              onClick={handleCopyUpdatedBrief}
              className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)]"
            >
              {copiedUpdatedBrief ? (
                <>
                  <ClipboardCheck className="h-3 w-3" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy brief
                </>
              )}
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {showQuoteDetails && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.14 }}
              className="overflow-hidden border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-3.5 sm:px-6"
            >
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <p className="text-[11px] text-[var(--ink-muted)]">Ambiguity index</p>
                  <p className="mt-0.5 font-mono font-semibold text-[var(--ink-primary)] tabular-nums">
                    {vaguenessPct}%
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--ink-muted)]">Spans verified</p>
                  <p className="mt-0.5 font-mono font-semibold text-[var(--ink-primary)] tabular-nums">
                    {analysis.grounding.verifiedCount}/{analysis.grounding.totalClaimsChecked}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--ink-muted)]">Assumptions blocked</p>
                  <p className="mt-0.5 font-mono font-semibold text-[var(--ink-primary)] tabular-nums">
                    {analysis.grounding.blockedCount}
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {showAssembledBrief && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.14 }}
              data-testid="live-updated-brief"
              className="overflow-hidden border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-4 sm:px-6"
            >
              <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                Updated brief readout · {liveSummary.readinessPct}% ready
              </p>
              <pre
                data-testid="live-assembled-request"
                className="mt-2 max-h-52 overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-3.5 font-sans text-xs leading-relaxed text-[var(--ink-primary)] whitespace-pre-wrap break-words pane-scroll"
              >
                {liveSummary.assembledRequestText}
              </pre>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </div>
  );
}
