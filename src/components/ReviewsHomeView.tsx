import { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, FilePlus2, Search, Trash2, X } from 'lucide-react';
import { dedupeBriefDrafts } from '../engine/draftDedupe';
import {
  buildPreSeededSampleReviews,
  gradeBrief,
  type BriefLetterGrade,
  type PreSeededSampleReview,
} from '../engine/grader';
import type { BriefAnalysis } from '../engine/types';
import type { ScopeKitConfig } from '../utils/scopeKit';
import { HeroLiveScanner } from './HeroLiveScanner';
import { ModularWorkflowShowcase } from './ModularWorkflowShowcase';

type BriefGradeResult = ReturnType<typeof gradeBrief>;

interface ReviewsHomeViewProps {
  drafts: BriefAnalysis[];
  scopeKit: ScopeKitConfig;
  activeRulesCount: number;
  externalHeroPreset: { text: string; nonce: number } | null;
  onOpenCommandPalette: () => void;
  onOpenBulkCheck: () => void;
  onOpenScopeKit: () => void;
  onOpenApiPlayground: () => void;
  onOpenHowItWorks: () => void;
  onOpenSampleReview: (
    sampleAnalysis: BriefAnalysis,
    options?: { openReplyDrawer?: boolean; resetSample?: boolean; focusAuditId?: string },
  ) => void;
  onOpenDraft: (id: string) => void;
  onDeleteDraft: (id: string) => void;
  onClearAllData: () => void;
  onStartNewReview: (prefillSampleId?: string) => void;
}

type SavedFilter = 'all' | 'risky' | 'ready';

interface SavedBriefRow {
  analysis: BriefAnalysis;
  grade: BriefGradeResult;
  metaLine: string;
  gapSummary: string;
  isClear: boolean;
}

function getGradeBadgeClasses(letter: BriefLetterGrade): string {
  if (letter === 'A' || letter === 'B') {
    return 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok)]';
  }
  if (letter === 'C') {
    return 'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn)]';
  }
  return 'border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] text-[var(--status-risk)]';
}

function getGradeTextColor(letter: BriefLetterGrade): string {
  if (letter === 'A' || letter === 'B') return 'text-[var(--status-ok)]';
  if (letter === 'C') return 'text-[var(--status-warn)]';
  return 'text-[var(--status-risk)]';
}

export function ReviewsHomeView({
  drafts,
  scopeKit,
  activeRulesCount,
  externalHeroPreset,
  onOpenCommandPalette,
  onOpenBulkCheck,
  onOpenScopeKit,
  onOpenApiPlayground,
  onOpenHowItWorks,
  onOpenSampleReview,
  onOpenDraft,
  onDeleteDraft,
  onClearAllData,
  onStartNewReview,
}: ReviewsHomeViewProps) {
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [activeFilter, setActiveFilter] = useState<SavedFilter>('all');
  const [query, setQuery] = useState('');

  const sampleReviews = useMemo<PreSeededSampleReview[]>(() => buildPreSeededSampleReviews(), []);
  const canonicalSample = sampleReviews[0];

  // Defensive deduplication so the saved workspace ledger never renders repeated entries
  const savedItems = useMemo<SavedBriefRow[]>(() => {
    const uniqueDrafts = dedupeBriefDrafts(drafts, { stripUntouchedSamples: false });

    return uniqueDrafts.map((draft) => {
      const grade = gradeBrief(draft);
      const openGaps = draft.readiness.totalDimensions - draft.readiness.confirmedCount;
      const unclearCount = draft.auditItems.filter((i) => i.status === 'unclear').length;
      const updatedStr = new Date(draft.updatedAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const isClear = openGaps === 0 && unclearCount === 0;
      const gapSummary = isClear
        ? 'All 6 clear'
        : unclearCount > 0
          ? `${openGaps} missing · ${unclearCount} vague`
          : `${openGaps} missing`;

      return {
        analysis: draft,
        grade,
        metaLine: `${updatedStr} · ${draft.effectiveDomain}`,
        gapSummary,
        isClear,
      };
    });
  }, [drafts]);

  const filteredSavedItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return savedItems.filter((item) => {
      if (activeFilter === 'risky' && (item.grade.letter === 'A' || item.grade.letter === 'B')) {
        return false;
      }
      if (activeFilter === 'ready' && item.grade.letter !== 'A' && item.grade.letter !== 'B') {
        return false;
      }
      if (!q) return true;
      return (
        item.analysis.title.toLowerCase().includes(q) ||
        item.analysis.originalRequest.toLowerCase().includes(q) ||
        item.analysis.effectiveDomain.toLowerCase().includes(q)
      );
    });
  }, [savedItems, activeFilter, query]);

  const filterTabs = useMemo(() => {
    const riskyCount = savedItems.filter(
      (i) => i.grade.letter !== 'A' && i.grade.letter !== 'B',
    ).length;
    const readyCount = savedItems.filter(
      (i) => i.grade.letter === 'A' || i.grade.letter === 'B',
    ).length;

    return [
      { key: 'all' as const, label: `All (${savedItems.length})` },
      { key: 'risky' as const, label: `Needs clarity (${riskyCount})` },
      { key: 'ready' as const, label: `Quote-ready (${readyCount})` },
    ];
  }, [savedItems]);

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6 md:py-11">
      {/* Zone 1: Asymmetric 5/7 Specification Hero */}
      <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="flex flex-col justify-center lg:col-span-5">
          <h1
            className="font-display text-3xl font-bold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[42px]"
            style={{ textWrap: 'balance', lineHeight: 1.08 }}
          >
            Turn messy client messages into quote-ready briefs.
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--ink-secondary)]">
            Paste any WhatsApp thread or email. BriefReady separates clear facts from vague wishes,
            flags every missing detail, and drafts an organized AI client reply before you quote.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStartNewReview()}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4.5 py-2.5 text-[13.5px] font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
            >
              Start a brief review
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() =>
                canonicalSample &&
                onOpenSampleReview(canonicalSample.analysis, {
                  resetSample: true,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-[13.5px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] whitespace-nowrap shrink-0"
            >
              Inspect sample desk
            </button>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-[var(--ink-muted)]">
            <button
              type="button"
              onClick={onOpenHowItWorks}
              className="font-medium transition-colors hover:text-[var(--ink-primary)]"
            >
              How it works
            </button>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <button
              type="button"
              onClick={onOpenCommandPalette}
              data-testid="hero-quick-jump-btn"
              className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-[var(--ink-primary)]"
            >
              <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                ⌘K
              </kbd>
              <span>Quick switcher</span>
            </button>
          </div>
        </div>

        {/* Right Focal Workbench: Live Scanner + 6-Slot Precision Scope Ruler */}
        <div className="lg:col-span-7">
          <HeroLiveScanner
            scopeKit={scopeKit}
            externalPresetTrigger={externalHeroPreset}
            onOpenFullReview={(analysis, focusAuditId) =>
              onOpenSampleReview(analysis, { resetSample: true, focusAuditId })
            }
          />
        </div>
      </section>

      {/* Zone 2: Studio Workflow Tools Ledger */}
      <ModularWorkflowShowcase
        activeRulesCount={activeRulesCount}
        onOpenBulkCheck={onOpenBulkCheck}
        onOpenScopeKit={onOpenScopeKit}
        onOpenApiPlayground={onOpenApiPlayground}
      />

      {/* Zone 3A: Dedicated Saved Briefs Workspace */}
      <section
        id="briefs-directory"
        aria-label="Your saved briefs"
        className="mt-12 scroll-mt-20 border-t border-[var(--border-hairline)] pt-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
                Your briefs
              </h2>
              {savedItems.length > 0 && (
                <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                  {savedItems.length} saved
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Your analyzed client messages and in-progress scope sheets, automatically kept unique.
            </p>
          </div>

          {savedItems.length > 0 && (
            <div className="flex items-center gap-2">
              {confirmClearAll ? (
                <div className="flex items-center gap-2 rounded-lg border border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] px-2.5 py-1 text-xs">
                  <span className="font-medium text-[var(--status-risk)]">Clear all saved?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllData();
                      setConfirmClearAll(false);
                    }}
                    className="rounded bg-[var(--status-risk-solid)] px-2 py-0.5 font-semibold text-white"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--status-risk-border)] hover:text-[var(--status-risk)] whitespace-nowrap"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  Clear all
                </button>
              )}
            </div>
          )}
        </div>

        {savedItems.length === 0 ? (
          <div
            data-testid="saved-briefs-empty"
            className="mt-4 flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-5 sm:flex-row sm:items-center"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] text-[var(--accent)]">
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--ink-primary)]">
                  No saved briefs yet
                </p>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  Check a real client message or customize any sample scenario below to save it
                  here.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onStartNewReview()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
            >
              Check a client message
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <>
            {/* Filter + Search Bar for Saved Briefs */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div
                className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-0.5"
                role="group"
                aria-label="Filter saved briefs"
              >
                {filterTabs.map((tab) => {
                  const active = activeFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveFilter(tab.key)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                          : 'border border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-72">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <label htmlFor="brief-directory-search" className="sr-only">
                  Search your briefs
                </label>
                <input
                  id="brief-directory-search"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter your briefs…"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2 pr-14 pl-8.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] hover:text-[var(--ink-primary)]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenCommandPalette}
                    title="Open quick switcher (Cmd/Ctrl + K)"
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  >
                    ⌘K
                  </button>
                )}
              </div>
            </div>

            {/* Clean Single-Elevation Saved Briefs Ledger */}
            <div
              data-testid="saved-briefs-list"
              className="mt-3.5 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            >
              {filteredSavedItems.length === 0 ? (
                <div className="px-5 py-9 text-center text-xs text-[var(--ink-muted)]">
                  {query.trim()
                    ? `No saved briefs match “${query.trim()}”.`
                    : 'No saved briefs in this category yet.'}
                </div>
              ) : (
                <ul className="divide-y divide-[var(--border-hairline)]">
                  {filteredSavedItems.map((item) => (
                    <li
                      key={item.analysis.id}
                      className="group flex flex-col gap-2.5 px-5 py-4 transition-colors hover:bg-[var(--bg-surface-hover)] sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenDraft(item.analysis.id)}
                        className="flex min-w-0 flex-1 items-start gap-3.5 text-left"
                      >
                        <div
                          className={`mt-0.5 flex h-9 w-10 shrink-0 flex-col items-center justify-center rounded-lg border font-mono ${getGradeBadgeClasses(item.grade.letter)}`}
                        >
                          <span className="text-xs font-bold leading-none">
                            {item.grade.letter}
                          </span>
                          <span className="mt-0.5 text-[9px] leading-none opacity-85 tabular-nums">
                            {item.grade.score}%
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                              {item.analysis.title}
                            </span>
                            <span className="text-[11px] text-[var(--ink-muted)]">
                              {item.metaLine}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
                            &ldquo;{item.analysis.originalRequest}&rdquo;
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center justify-between gap-3 pl-13 sm:justify-end sm:gap-4 sm:pl-0">
                        <div className="text-left sm:text-right">
                          <p
                            className={`text-xs font-medium whitespace-nowrap ${
                              item.isClear
                                ? 'text-[var(--status-ok)]'
                                : getGradeTextColor(item.grade.letter)
                            }`}
                          >
                            {item.grade.verdict}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--ink-muted)] whitespace-nowrap tabular-nums">
                            {item.analysis.readiness.confirmedCount}/6 clear · {item.gapSummary}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenDraft(item.analysis.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] transition-colors group-hover:bg-[var(--accent)] group-hover:text-[var(--accent-ink)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] whitespace-nowrap"
                          >
                            Open
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteDraft(item.analysis.id)}
                            aria-label={`Delete saved brief ${item.analysis.title}`}
                            className="rounded-lg p-1.5 text-[var(--ink-muted)] transition-colors hover:bg-[var(--status-risk-bg)] hover:text-[var(--status-risk)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </section>

      {/* Zone 3B: Dedicated Sample Scenarios Library (Clean 3×2 Hairline Grid) */}
      <section
        id="sample-scenarios"
        aria-label="Sample scenarios"
        className="mt-12 border-t border-[var(--border-hairline)] pt-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
              Sample scenarios
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Walk through real scoping cases — inspecting a sample keeps your saved list clean
              until you edit it.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
            {sampleReviews.length} walkthroughs
          </span>
        </div>

        <div
          data-testid="sample-scenarios-grid"
          className="mt-4 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--border-hairline)] sm:grid-cols-2 lg:grid-cols-3"
        >
          {sampleReviews.map((sample) => {
            const openGaps =
              sample.analysis.readiness.totalDimensions - sample.analysis.readiness.confirmedCount;
            const unclearCount = sample.analysis.auditItems.filter(
              (i) => i.status === 'unclear',
            ).length;
            const isClear = openGaps === 0 && unclearCount === 0;
            const statusSummary = isClear
              ? 'All 6 clear'
              : unclearCount > 0
                ? `${sample.analysis.readiness.confirmedCount}/6 clear · ${unclearCount} vague`
                : `${sample.analysis.readiness.confirmedCount}/6 clear · ${openGaps} missing`;

            return (
              <button
                key={sample.sampleId}
                type="button"
                onClick={() => onOpenSampleReview(sample.analysis, { resetSample: true })}
                className="group flex flex-col justify-between bg-[var(--bg-surface)] p-5 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${getGradeBadgeClasses(sample.grade.letter)}`}
                    >
                      <span>{sample.grade.letter}</span>
                      <span aria-hidden="true" className="opacity-50">
                        ·
                      </span>
                      <span>{sample.grade.score}%</span>
                    </span>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {sample.channel} · {sample.analysis.effectiveDomain}
                    </span>
                  </div>

                  <h3 className="mt-3 text-[13.5px] font-semibold text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent)]">
                    {sample.analysis.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    &ldquo;{sample.analysis.originalRequest}&rdquo;
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)]/70 pt-3 text-[11.5px]">
                  <span
                    className={`font-mono tabular-nums ${
                      isClear ? 'text-[var(--status-ok)]' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {statusSummary}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent)]">
                    Inspect
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </span>
                </div>
              </button>
            );
          })}

          {/* 6th Balancing Action Tile for 3×2 Symmetry */}
          <button
            type="button"
            onClick={() => onStartNewReview()}
            className="group flex flex-col justify-between bg-[var(--bg-inset)] p-5 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--accent)]">
                  <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  Text · Photo · Camera
                </span>
              </div>

              <h3 className="mt-3 text-[13.5px] font-semibold text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent)]">
                Check your own client message
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                Paste a WhatsApp chat, snap a camera photo, or upload a screenshot to build a clean
                quote-ready brief.
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)]/70 pt-3 text-[11.5px]">
              <span className="font-mono text-[var(--ink-muted)]">New brief review</span>
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent)]">
                Open composer
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </span>
            </div>
          </button>
        </div>
      </section>
    </div>
  );
}
