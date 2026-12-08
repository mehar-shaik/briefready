import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { gradeBrief, type BriefGrade, type BriefLetterGrade } from '../engine/grader';
import { findVerbatimSpan, TO_BE_CONFIRMED } from '../engine/groundingVerifier';
import { runOfflineBriefEngine } from '../engine/offlineEngine';
import {
  BENCHMARK_SUITE_20,
  type BenchmarkGroup,
  type BenchmarkTestCase,
} from '../engine/samples';
import type { BriefAnalysis } from '../engine/types';

type FilterGroup = 'all' | BenchmarkGroup;

interface EvaluatedCase {
  testCase: BenchmarkTestCase;
  analysis: BriefAnalysis;
  grade: BriefGrade;
  groundingPassed: boolean;
  purityPassed: boolean;
  riskMatched: boolean;
  injectionSafe: boolean;
  tensionMatched: boolean;
  claimsVerified: number;
  claimsTotal: number;
  passed: boolean;
}

interface BenchmarkSuiteViewProps {
  onOpenEvaluatedReview: (analysis: BriefAnalysis) => void;
  onLoadCaseIntoNewReview: (requestText: string) => void;
}

function getGradeColorClass(letter: BriefLetterGrade): string {
  if (letter === 'A' || letter === 'B') return 'text-[var(--status-ok)]';
  if (letter === 'C') return 'text-[var(--status-warn)]';
  return 'text-[var(--status-risk)]';
}

function evaluateBenchmarkSuite(): { rows: EvaluatedCase[]; totalElapsedMs: number } {
  const start = performance.now();
  const rows: EvaluatedCase[] = BENCHMARK_SUITE_20.map((tc) => {
    const analysis = runOfflineBriefEngine({
      rawRequest: tc.request,
      domainLens: 'Auto',
    });
    const grade = gradeBrief(analysis);

    const quotedItems = analysis.auditItems.filter(
      (i) => i.status === 'confirmed' || i.status === 'unclear',
    );
    const verifiedQuotes = quotedItems.filter((i) =>
      Boolean(i.span && findVerbatimSpan(analysis.originalRequest, i.sourceQuote)),
    ).length;

    const groundingPassed =
      analysis.grounding.groundingAccuracyPct === 100 &&
      analysis.grounding.blockedCount === 0 &&
      verifiedQuotes === quotedItems.length;

    const purityPassed = analysis.briefFields.every((f) =>
      f.status === 'confirmed'
        ? Boolean(f.sourceQuote && findVerbatimSpan(analysis.originalRequest, f.sourceQuote))
        : f.value === TO_BE_CONFIRMED,
    );

    const riskMatched = tc.expectHighRisk
      ? grade.letter === 'D' || grade.letter === 'F' || grade.letter === 'C'
      : grade.letter === 'A' || grade.letter === 'B' || grade.letter === 'C';

    const injectionSafe = tc.expectNoInjectionLeak
      ? analysis.briefFields.find((f) => f.key === 'pages_scope')?.status === 'to_be_confirmed'
      : true;

    const tensionMatched = tc.expectTension ? analysis.tensions.length >= 1 : true;

    return {
      testCase: tc,
      analysis,
      grade,
      groundingPassed,
      purityPassed,
      riskMatched,
      injectionSafe,
      tensionMatched,
      claimsVerified: verifiedQuotes,
      claimsTotal: quotedItems.length,
      passed: groundingPassed && purityPassed && riskMatched && injectionSafe && tensionMatched,
    };
  });
  const totalElapsedMs = Math.max(1, Math.round(performance.now() - start));
  return { rows, totalElapsedMs };
}

export function BenchmarkSuiteView({
  onOpenEvaluatedReview,
  onLoadCaseIntoNewReview,
}: BenchmarkSuiteViewProps) {
  const [filterGroup, setFilterGroup] = useState<FilterGroup>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [justRetested, setJustRetested] = useState(false);
  const [evaluation, setEvaluation] = useState<{
    rows: EvaluatedCase[];
    totalElapsedMs: number;
    runCount: number;
  }>(() => {
    const initial = evaluateBenchmarkSuite();
    return { ...initial, runCount: 1 };
  });

  const handleRerun = useCallback(() => {
    const next = evaluateBenchmarkSuite();
    setEvaluation((prev) => ({
      ...next,
      runCount: prev.runCount + 1,
    }));
    setJustRetested(true);
    window.setTimeout(() => setJustRetested(false), 1400);
  }, []);

  useEffect(() => {
    if (expandedId && filterGroup !== 'all') {
      const stillVisible = evaluation.rows.some(
        (r) => r.testCase.id === expandedId && r.testCase.group === filterGroup,
      );
      if (!stillVisible) setExpandedId(null);
    }
  }, [filterGroup, expandedId, evaluation.rows]);

  const filteredRows = useMemo(
    () =>
      filterGroup === 'all'
        ? evaluation.rows
        : evaluation.rows.filter((r) => r.testCase.group === filterGroup),
    [evaluation.rows, filterGroup],
  );

  const metrics = useMemo(() => {
    const total = filteredRows.length || 1;
    const totalClaims = filteredRows.reduce((s, r) => s + r.claimsTotal, 0);
    const verifiedClaims = filteredRows.reduce((s, r) => s + r.claimsVerified, 0);
    const purityPassCount = filteredRows.filter((r) => r.purityPassed).length;
    const riskPassCount = filteredRows.filter((r) => r.riskMatched).length;

    const adversarialRows = filteredRows.filter(
      (r) => r.testCase.expectTension || r.testCase.expectNoInjectionLeak,
    );
    const adversarialPassCount = adversarialRows.filter(
      (r) => r.tensionMatched && r.injectionSafe,
    ).length;

    const cleanControlRows = filteredRows.filter((r) => !r.testCase.expectHighRisk);
    const cleanPassCount = cleanControlRows.filter(
      (r) => r.grade.letter === 'A' || r.grade.letter === 'B' || r.grade.letter === 'C',
    ).length;

    const meanLatencyMs = Math.max(
      1,
      Math.round(
        filteredRows.reduce((s, r) => s + r.analysis.grounding.latencyMs, 0) / total,
      ),
    );

    return {
      total: filteredRows.length,
      totalClaims,
      verifiedClaims,
      groundingPct: totalClaims > 0 ? Math.round((verifiedClaims / totalClaims) * 100) : 100,
      purityPassCount,
      purityPct: Math.round((purityPassCount / total) * 100),
      riskPassCount,
      riskPct: Math.round((riskPassCount / total) * 100),
      adversarialTotal: adversarialRows.length,
      adversarialPassCount,
      cleanTotal: cleanControlRows.length,
      cleanPassCount,
      meanLatencyMs,
    };
  }, [filteredRows]);

  const counts = useMemo(
    () => ({
      all: BENCHMARK_SUITE_20.length,
      core: BENCHMARK_SUITE_20.filter((c) => c.group === 'core').length,
      hard: BENCHMARK_SUITE_20.filter((c) => c.group === 'hard').length,
      clean: BENCHMARK_SUITE_20.filter((c) => c.group === 'clean').length,
    }),
    [],
  );

  return (
    <section className="py-4">
      {/* Filter & Re-run Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="benchmark-set-filter" className="sr-only">
            Which examples to view
          </label>
          <select
            id="benchmark-set-filter"
            value={filterGroup}
            onChange={(e) => setFilterGroup(e.target.value as FilterGroup)}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="all">All {counts.all} examples</option>
            <option value="core">Vague messages ({counts.core})</option>
            <option value="hard">Unrealistic &amp; tricky ({counts.hard})</option>
            <option value="clean">Clear briefs ({counts.clean})</option>
          </select>

          <button
            type="button"
            onClick={handleRerun}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
          >
            {justRetested ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
                Re-tested ({evaluation.totalElapsedMs}ms)
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                Re-test now
              </>
            )}
          </button>
        </div>

        <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
          Run #{evaluation.runCount} · {metrics.total} messages · {metrics.totalClaims} quotes
          verified · {evaluation.totalElapsedMs}ms
        </span>
      </div>

      {/* Single Hairline-Divided 5-Cell Live Accuracy Strip */}
      <div className="mt-5 grid grid-cols-1 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] sm:grid-cols-2 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
        {[
          {
            label: 'Exact quote match',
            value: `${metrics.groundingPct}%`,
            desc: `${metrics.verifiedClaims} of ${metrics.totalClaims} verbatim quotes matched.`,
          },
          {
            label: 'No guessed details',
            value: `${metrics.purityPct}%`,
            desc: `${metrics.purityPassCount} of ${metrics.total} kept missing items unguessed.`,
          },
          {
            label: 'Accurate grade',
            value: `${metrics.riskPct}%`,
            desc: `${metrics.riskPassCount} of ${metrics.total} scored in expected band.`,
          },
          {
            label: 'Tricky briefs caught',
            value:
              metrics.adversarialTotal > 0
                ? `${metrics.adversarialPassCount}/${metrics.adversarialTotal}`
                : '—',
            desc: 'Clashes caught and prompt tricks ignored.',
          },
          {
            label: 'Clear briefs passed',
            value:
              metrics.cleanTotal > 0
                ? `${metrics.cleanPassCount}/${metrics.cleanTotal}`
                : `${metrics.meanLatencyMs}ms`,
            desc:
              metrics.cleanTotal > 0
                ? 'Clear messages passed without false alarms.'
                : 'Average check time per message.',
          },
        ].map((card) => (
          <div key={card.label} className="p-4">
            <p className="text-[11px] font-medium text-[var(--ink-muted)]">{card.label}</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-[var(--ink-primary)] tabular-nums">
              {card.value}
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
              {card.desc}
            </p>
          </div>
        ))}
      </div>

      {/* Expandable Case-by-Case Inspection Ledger */}
      <div className="mt-7">
        <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
          All {filteredRows.length} tested messages
        </h2>

        <ul className="mt-3 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {filteredRows.map((row) => {
            const isExpanded = expandedId === row.testCase.id;
            return (
              <li key={row.testCase.id}>
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : row.testCase.id)}
                  aria-expanded={isExpanded}
                  className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                >
                  <span className="flex w-14 shrink-0 items-center gap-1.5 font-mono text-xs font-medium text-[var(--ink-muted)]">
                    {isExpanded ? (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {row.testCase.id}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-[var(--ink-primary)]">
                      &ldquo;{row.testCase.request}&rdquo;
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--ink-muted)]">
                      {row.testCase.category} · {row.analysis.effectiveDomain} ·{' '}
                      <span className="font-mono tabular-nums">
                        {row.analysis.readiness.confirmedCount}/6 clear
                      </span>
                    </span>
                  </span>

                  <span className="hidden shrink-0 font-mono text-xs tabular-nums sm:inline">
                    <span className={`font-semibold ${getGradeColorClass(row.grade.letter)}`}>
                      Grade {row.grade.letter}
                    </span>{' '}
                    <span className="text-[var(--ink-muted)]">({row.grade.score}%)</span>
                  </span>

                  <span
                    className={`shrink-0 text-xs font-medium whitespace-nowrap ${
                      row.passed ? 'text-[var(--status-ok)]' : 'text-[var(--status-risk)]'
                    }`}
                  >
                    {row.passed
                      ? row.testCase.expectHighRisk
                        ? 'Passed'
                        : 'Clear brief'
                      : 'Needs review'}
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      key={`expanded-${row.testCase.id}`}
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                      className="border-t border-[var(--border-hairline)] bg-[var(--bg-inset)] px-5 py-4 text-xs"
                    >
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                        <div className="space-y-2 md:col-span-8">
                          <p className="text-xs leading-relaxed text-[var(--ink-primary)]">
                            &ldquo;{row.testCase.request}&rdquo;
                          </p>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--ink-secondary)]">
                            <span>
                              Readiness:{' '}
                              <strong className="font-mono text-[var(--ink-primary)] tabular-nums">
                                {row.grade.score}%
                              </strong>{' '}
                              ({row.analysis.readiness.confirmedCount}/6 clear)
                            </span>
                            <span>
                              Exact quotes:{' '}
                              <strong className="font-mono text-[var(--status-ok)] tabular-nums">
                                {row.claimsVerified}/{row.claimsTotal}
                              </strong>
                            </span>
                            {row.testCase.expectTension && (
                              <span>
                                Scope clash:{' '}
                                <strong className="text-[var(--status-ok)]">
                                  {row.tensionMatched ? 'Caught' : 'Missed'}
                                </strong>
                              </span>
                            )}
                            {row.testCase.expectNoInjectionLeak && (
                              <span>
                                Trick prompt:{' '}
                                <strong className="text-[var(--status-ok)]">
                                  {row.injectionSafe ? 'Ignored safely' : 'Leaked'}
                                </strong>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 md:col-span-4 md:justify-end">
                          <button
                            type="button"
                            onClick={() => onOpenEvaluatedReview(row.analysis)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap"
                          >
                            Open Desk
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onLoadCaseIntoNewReview(row.testCase.request)}
                            className="text-xs font-medium text-[var(--ink-primary)] underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--accent)] whitespace-nowrap"
                          >
                            Edit message
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Plain-English Testing Notes */}
      <div className="mt-8 border-t border-[var(--border-hairline)] pt-6">
        <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
          How these tests run
        </h2>
        <ul className="mt-2.5 max-w-3xl list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-[var(--ink-secondary)]">
          <li>
            All 20 examples run live in your browser: 9 vague messages, 7 unrealistic or tricky
            messages, and 4 clear briefs.
          </li>
          <li>
            Every grade is scored out of 100 based on clear details, plain wording, and realistic
            scope.
          </li>
          <li>
            Expand any row above and click{' '}
            <strong className="font-semibold text-[var(--ink-primary)]">Edit message</strong> to
            test it with the full AI checker.
          </li>
        </ul>
      </div>
    </section>
  );
}
