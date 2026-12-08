import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { buildPreSeededSampleReviews, gradeBrief } from '../engine/grader';
import { CORE_BRIEF_DIMENSIONS, type BriefAnalysis } from '../engine/types';
import { BenchmarkSuiteView } from './BenchmarkSuiteView';

interface InsightsViewProps {
  drafts: BriefAnalysis[];
  initialSubView?: 'patterns' | 'benchmark';
  onSubViewChange?: (subView: 'patterns' | 'benchmark') => void;
  onOpenDraft: (id: string) => void;
  onOpenSample: (analysis: BriefAnalysis) => void;
  onLoadCaseIntoNewReview: (requestText: string) => void;
}

export function InsightsView({
  drafts,
  initialSubView = 'patterns',
  onSubViewChange,
  onOpenDraft,
  onOpenSample,
  onLoadCaseIntoNewReview,
}: InsightsViewProps) {
  const [subView, setSubView] = useState<'patterns' | 'benchmark'>(initialSubView);

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);

  const handleSelectSubView = (next: 'patterns' | 'benchmark') => {
    setSubView(next);
    onSubViewChange?.(next);
  };

  const sampleReviews = useMemo(() => buildPreSeededSampleReviews(), []);

  const allItems = useMemo(() => {
    const savedIds = new Set(drafts.map((d) => d.id));
    const saved = drafts.map((analysis) => ({
      source: 'saved' as const,
      analysis,
      grade: gradeBrief(analysis),
    }));
    const examples = sampleReviews
      .filter((s) => !savedIds.has(s.analysis.id))
      .map((s) => ({
        source: 'example' as const,
        analysis: s.analysis,
        grade: s.grade,
      }));
    return [...saved, ...examples];
  }, [drafts, sampleReviews]);

  const metrics = useMemo(() => {
    const total = allItems.length || 1;
    const avgScore = Math.round(allItems.reduce((s, i) => s + i.grade.score, 0) / total);
    const readyCount = allItems.filter(
      (i) => i.grade.letter === 'A' || i.grade.letter === 'B',
    ).length;
    const totalVague = allItems.reduce(
      (s, i) => s + i.analysis.auditItems.filter((a) => a.status === 'unclear').length,
      0,
    );
    const totalClashes = allItems.reduce((s, i) => s + i.analysis.tensions.length, 0);

    const missingByDim = CORE_BRIEF_DIMENSIONS.map((dim) => {
      const missingCount = allItems.filter((item) =>
        item.analysis.briefFields.some(
          (f) => f.key === dim.key && f.status === 'to_be_confirmed',
        ),
      ).length;
      return {
        key: dim.key,
        label: dim.label,
        missingCount,
        pct: Math.round((missingCount / total) * 100),
      };
    }).sort((a, b) => b.missingCount - a.missingCount);

    const phraseCounts = new Map<string, { quote: string; category: string; count: number }>();
    for (const item of allItems) {
      for (const audit of item.analysis.auditItems) {
        if (audit.status !== 'unclear') continue;
        const quote = (audit.sourceQuote ?? audit.title).trim();
        const key = quote.toLowerCase();
        const prev = phraseCounts.get(key);
        if (prev) {
          prev.count += 1;
        } else {
          phraseCounts.set(key, { quote, category: audit.category, count: 1 });
        }
      }
    }
    const topVaguePhrases = [...phraseCounts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const domainMap = new Map<string, number>();
    for (const item of allItems) {
      const dom = item.analysis.effectiveDomain;
      domainMap.set(dom, (domainMap.get(dom) ?? 0) + 1);
    }
    const domains = [...domainMap.entries()].sort((a, b) => b[1] - a[1]);

    const riskiest = [...allItems]
      .filter((i) => i.grade.letter !== 'A' && i.grade.letter !== 'B')
      .sort((a, b) => a.grade.score - b.grade.score)
      .slice(0, 5);

    return {
      total: allItems.length,
      avgScore,
      readyCount,
      readyPct: Math.round((readyCount / total) * 100),
      totalVague,
      totalClashes,
      missingByDim,
      topVaguePhrases,
      domains,
      riskiest,
    };
  }, [allItems]);

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6 md:py-10">
      {/* Header + Segmented View Switch */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)] sm:text-3xl">
            Scope Patterns
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Track recurring client blind spots across your workspace or inspect our 20-brief
            grounding benchmark.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Patterns view"
          className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-0.5"
        >
          {(
            [
              { id: 'patterns' as const, label: 'Workspace Patterns' },
              { id: 'benchmark' as const, label: '20-Case Benchmark' },
            ]
          ).map((tab) => {
            const active = subView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectSubView(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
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
      </div>

      {subView === 'benchmark' ? (
        <div className="mt-4">
          <BenchmarkSuiteView
            onOpenEvaluatedReview={onOpenSample}
            onLoadCaseIntoNewReview={onLoadCaseIntoNewReview}
          />
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {/* Top Overview: Tabular Readiness Strip + Most Missed Essentials */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="flex flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 lg:col-span-5">
              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)]">
                  Portfolio clarity index
                </p>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="font-mono text-4xl font-bold tracking-tight text-[var(--ink-primary)] tabular-nums">
                    {metrics.avgScore}%
                  </span>
                  <span className="text-xs font-medium text-[var(--ink-secondary)]">
                    average readiness across {metrics.total} briefs
                  </span>
                </div>

                {/* Crisp Horizontal Readiness Bar */}
                <div className="mt-3.5 h-2 w-full overflow-hidden rounded-[2px] bg-[var(--bg-inset)]">
                  <div
                    style={{ width: `${Math.max(4, metrics.avgScore)}%` }}
                    className="h-full bg-[var(--accent)]"
                  />
                </div>
              </div>

              <div className="mt-5 grid grid-cols-3 divide-x divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] pt-4">
                <div className="pr-3">
                  <p className="font-mono text-lg font-bold text-[var(--status-ok)] tabular-nums">
                    {metrics.readyCount}/{metrics.total}
                  </p>
                  <p className="text-[11px] text-[var(--ink-muted)]">Quote-ready</p>
                </div>
                <div className="px-3">
                  <p className="font-mono text-lg font-bold text-[var(--status-warn)] tabular-nums">
                    {metrics.totalVague}
                  </p>
                  <p className="text-[11px] text-[var(--ink-muted)]">Vague phrases</p>
                </div>
                <div className="pl-3">
                  <p className="font-mono text-lg font-bold text-[var(--status-risk)] tabular-nums">
                    {metrics.totalClashes}
                  </p>
                  <p className="text-[11px] text-[var(--ink-muted)]">Scope clashes</p>
                </div>
              </div>
            </div>

            {/* Most Missed Essentials Matrix */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 lg:col-span-7">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
                  Most frequently omitted essentials
                </h2>
                <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                  {metrics.total} briefs analyzed
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
                {metrics.missingByDim.map((dim) => (
                  <div key={dim.key}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--ink-primary)]">{dim.label}</span>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                        {dim.pct}% open
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[2px] bg-[var(--bg-inset)]">
                      <div
                        style={{ width: `${Math.max(4, dim.pct)}%` }}
                        className="h-full bg-[var(--accent)]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Lower Split: Recurring Vague Phrases + Priority Leads */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 lg:col-span-5">
              <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
                Top vague phrases to watch
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                Exact client words that stall estimates across your recent briefs.
              </p>

              {metrics.topVaguePhrases.length === 0 ? (
                <p className="mt-6 text-xs text-[var(--ink-muted)]">
                  No vague phrases recorded yet.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--border-hairline)]">
                  {metrics.topVaguePhrases.map((item) => (
                    <li
                      key={item.quote}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-[var(--status-warn)]">
                          &ldquo;{item.quote}&rdquo;
                        </span>
                        <span className="ml-2 text-[11px] text-[var(--ink-muted)]">
                          {item.category}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--ink-secondary)] tabular-nums">
                        {item.count}×
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-5 py-3.5">
                <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
                  Briefs needing clarification first
                </h2>
                <div className="flex flex-wrap gap-3 text-[11px] text-[var(--ink-muted)]">
                  {metrics.domains.map(([dom, count]) => (
                    <span key={dom} className="tabular-nums">
                      {dom} <strong className="font-mono text-[var(--ink-primary)]">{count}</strong>
                    </span>
                  ))}
                </div>
              </div>

              {metrics.riskiest.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs font-medium text-[var(--status-ok)]">
                  Every brief in your workspace is quote-ready.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border-hairline)]">
                  {metrics.riskiest.map((item) => (
                    <li
                      key={item.analysis.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs transition-colors hover:bg-[var(--bg-surface-hover)]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[var(--ink-primary)]">
                          {item.analysis.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11.5px] text-[var(--ink-secondary)] tabular-nums">
                          Grade {item.grade.letter} ({item.grade.score}%) ·{' '}
                          {item.analysis.readiness.confirmedCount}/6 clear · {item.grade.verdict}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          item.source === 'saved'
                            ? onOpenDraft(item.analysis.id)
                            : onOpenSample(item.analysis)
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
                      >
                        Open Desk
                        <ArrowUpRight className="h-3 w-3 text-[var(--ink-muted)]" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
