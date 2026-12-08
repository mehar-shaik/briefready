import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Copy,
  HelpCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  buildProblemSolutionModules,
  type ClashSolutionItem,
  type ProblemSolutionCard,
} from '../engine/problemSolutions';
import type { AuditItem, BriefAnalysis, BriefDimensionKey } from '../engine/types';
import { copyToClipboard } from '../utils/storage';

interface CompactFindingsRailProps {
  analysis: BriefAnalysis;
  jumpRequest: { auditId: string; nonce: number } | null;
  onSelectAuditItem: (item: AuditItem) => void;
  onQuickConfirmDimension: (
    key: BriefDimensionKey,
    value: string,
    questionAsked?: string,
  ) => void;
  onResolveVagueItem: (
    auditItemId: string,
    clarification: string,
    questionAsked?: string,
  ) => void;
  onResolveTension: (
    tensionId: string,
    dimensionKey: BriefDimensionKey | undefined,
    resolution: string,
    questionAsked?: string,
  ) => void;
}

type FlatFinding =
  | { kind: 'clash'; id: string; clash: ClashSolutionItem }
  | { kind: 'vague'; id: string; card: ProblemSolutionCard }
  | { kind: 'missing'; id: string; card: ProblemSolutionCard };

type QueueFilter = 'all' | 'clash' | 'vague' | 'missing' | 'confirmed';

function cleanCardTitle(card: ProblemSolutionCard): string {
  if (card.kind === 'vague') {
    return card.auditItem.sourceQuote
      ? `Clarify “${card.auditItem.sourceQuote}”`
      : card.auditItem.category || 'Unclear wording';
  }
  return card.auditItem.category || card.auditItem.title.replace(/\s+is missing$/i, '');
}

function cleanCardDetail(card: ProblemSolutionCard): string {
  const detail = card.auditItem.detail.trim();
  const cat = card.auditItem.category.trim();
  if (cat && detail.toLowerCase().startsWith(cat.toLowerCase())) {
    const rest = detail.slice(cat.length).replace(/^[\s—–:-]+/, '');
    if (rest.length > 0) return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return detail;
}

export function CompactFindingsRail({
  analysis,
  jumpRequest,
  onSelectAuditItem,
  onQuickConfirmDimension,
  onResolveVagueItem,
  onResolveTension,
}: CompactFindingsRailProps) {
  const modules = useMemo(() => buildProblemSolutionModules(analysis), [analysis]);

  const flatOpen = useMemo<FlatFinding[]>(() => {
    const list: FlatFinding[] = [];
    for (const c of modules.clashes) {
      list.push({ kind: 'clash', id: `clash-${c.id}`, clash: c });
    }
    for (const card of modules.vagueProblems) {
      list.push({ kind: 'vague', id: card.auditItem.id, card });
    }
    for (const card of modules.missingProblems) {
      list.push({ kind: 'missing', id: card.auditItem.id, card });
    }
    return list;
  }, [modules]);

  const [filter, setFilter] = useState<QueueFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(() => flatOpen[0]?.id ?? null);
  const [arrivedId, setArrivedId] = useState<string | null>(null);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    setFilter('all');
    setExpandedId(flatOpen[0]?.id ?? null);
    setArrivedId(null);
    setAnswerDrafts({});
    setCopiedId(null);
  }, [analysis.id]);

  const visibleOpen = useMemo(() => {
    if (filter === 'all') return flatOpen;
    if (filter === 'confirmed') return [];
    return flatOpen.filter((f) => f.kind === filter);
  }, [flatOpen, filter]);

  useEffect(() => {
    if (filter === 'confirmed') return;
    if (expandedId && !visibleOpen.some((f) => f.id === expandedId)) {
      setExpandedId(visibleOpen[0]?.id ?? null);
    } else if (!expandedId && visibleOpen.length > 0) {
      setExpandedId(visibleOpen[0].id);
    }
  }, [visibleOpen, expandedId, filter]);

  // Explicit smooth jump when user clicks a highlighted word in Client transcript or Precision Scope Ruler
  useEffect(() => {
    if (!jumpRequest) return;
    const { auditId } = jumpRequest;
    let raf1 = 0;
    let raf2 = 0;
    let scrollTimer = 0;
    let clearArrivalTimer = 0;

    const openMatch = flatOpen.find((f) => f.id === auditId);
    if (openMatch) {
      // Ensure the target item is visible under the current filter without unnecessary tab flips
      setFilter((curr) =>
        curr === 'all' || curr === openMatch.kind ? curr : 'all',
      );
      setExpandedId(auditId);
      setArrivedId(auditId);

      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          scrollTimer = window.setTimeout(() => {
            const el = document.getElementById(`workbench-item-${auditId}`);
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 90);
        });
      });

      clearArrivalTimer = window.setTimeout(() => {
        setArrivedId((curr) => (curr === auditId ? null : curr));
      }, 1100);

      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
        window.clearTimeout(scrollTimer);
        window.clearTimeout(clearArrivalTimer);
      };
    }

    const confirmedMatch = modules.confirmedItems.find((item) => item.id === auditId);
    if (confirmedMatch) {
      setFilter('confirmed');
      setArrivedId(auditId);

      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          scrollTimer = window.setTimeout(() => {
            const el = document.getElementById(`workbench-locked-${auditId}`);
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 60);
        });
      });

      clearArrivalTimer = window.setTimeout(() => {
        setArrivedId((curr) => (curr === auditId ? null : curr));
      }, 1100);

      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
        window.clearTimeout(scrollTimer);
        window.clearTimeout(clearArrivalTimer);
      };
    }
  }, [jumpRequest, flatOpen, modules.confirmedItems]);

  // Lightweight keyboard stepping: J/K move · C copy question
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || visibleOpen.length === 0) return;

      const key = e.key.toLowerCase();
      const idx = visibleOpen.findIndex((f) => f.id === expandedId);
      if (key === 'j') {
        e.preventDefault();
        setExpandedId(visibleOpen[(idx + 1) % visibleOpen.length].id);
      } else if (key === 'k') {
        e.preventDefault();
        setExpandedId(visibleOpen[(idx - 1 + visibleOpen.length) % visibleOpen.length].id);
      } else if (key === 'c' && idx >= 0) {
        if (window.getSelection()?.toString()) return;
        e.preventDefault();
        const current = visibleOpen[idx];
        const q =
          current.kind === 'clash'
            ? current.clash.solutionQuestion
            : current.card.solutionQuestion;
        void copyToClipboard(q).then((ok) => {
          if (ok) {
            setCopiedId(current.id);
            window.setTimeout(() => setCopiedId((c) => (c === current.id ? null : c)), 1600);
          }
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visibleOpen, expandedId]);

  const handleCopyQuestion = async (id: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1600);
    }
  };

  const commitLock = (entry: FlatFinding) => {
    const val = (answerDrafts[entry.id] ?? '').trim();
    if (!val) return;
    if (entry.kind === 'clash') {
      onResolveTension(
        entry.clash.tension.id,
        entry.clash.dimensionKey,
        val,
        entry.clash.solutionQuestion,
      );
    } else if (entry.kind === 'vague') {
      onResolveVagueItem(entry.card.auditItem.id, val, entry.card.solutionQuestion);
    } else if (entry.card.auditItem.dimensionKey) {
      onQuickConfirmDimension(entry.card.auditItem.dimensionKey, val, entry.card.solutionQuestion);
    }
    setAnswerDrafts((prev) => {
      const next = { ...prev };
      delete next[entry.id];
      return next;
    });
  };

  const filterButtons: Array<{ key: QueueFilter; label: string; count: number }> = [
    { key: 'all', label: 'To fix', count: flatOpen.length },
    ...(modules.clashes.length > 0
      ? [{ key: 'clash' as const, label: 'Clashes', count: modules.clashes.length }]
      : []),
    ...(modules.vagueProblems.length > 0
      ? [{ key: 'vague' as const, label: 'Vague', count: modules.vagueProblems.length }]
      : []),
    ...(modules.missingProblems.length > 0
      ? [{ key: 'missing' as const, label: 'Missing', count: modules.missingProblems.length }]
      : []),
    { key: 'confirmed', label: 'Clear', count: modules.confirmedItems.length },
  ];

  return (
    <div data-testid="compact-findings-rail" className="space-y-3">
      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-0.5"
          role="group"
          aria-label="Filter queue"
        >
          {filterButtons.map((btn) => {
            const active = filter === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => setFilter(btn.key)}
                className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'border border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {btn.label}{' '}
                <span className="font-mono text-[10.5px] opacity-75 tabular-nums">{btn.count}</span>
              </button>
            );
          })}
        </div>

        <span className="hidden font-mono text-[10px] text-[var(--ink-muted)] sm:inline">
          J/K step · C copy
        </span>
      </div>

      {/* Confirmed / Clear View */}
      {filter === 'confirmed' ? (
        <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {modules.confirmedItems.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
              No details saved yet. Answer an item under To fix to save it here.
            </p>
          ) : (
            modules.confirmedItems.map((item) => {
              const isArrived = arrivedId === item.id;
              return (
                <div
                  key={item.id}
                  id={`workbench-locked-${item.id}`}
                  className={`scroll-mt-24 flex items-start gap-2.5 px-4 py-3 text-xs transition-colors duration-200 ${
                    isArrived ? 'row-arrival-flash bg-[var(--accent-soft)]/30' : ''
                  }`}
                >
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-ok)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[var(--ink-primary)]">{item.category}</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
                      {item.resolvedAnswer ?? item.detail}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : visibleOpen.length === 0 ? (
        <div className="rounded-xl border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-5 py-8 text-center">
          <CheckCircle2
            className="mx-auto h-6 w-6 text-[var(--status-ok)]"
            aria-hidden="true"
          />
          <p className="mt-2 font-display text-sm font-bold text-[var(--ink-primary)]">
            Queue clear — brief ready to quote
          </p>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            Every scope detail is confirmed with zero guesswork. Export your sign-off sheet on the
            left.
          </p>
        </div>
      ) : (
        /* Single-Elevation Hairline Resolution Ledger */
        <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {visibleOpen.map((entry) => {
            const isExpanded = expandedId === entry.id;
            const title =
              entry.kind === 'clash' ? entry.clash.tension.title : cleanCardTitle(entry.card);
            const subtitle =
              entry.kind === 'clash'
                ? `${entry.clash.tension.highScopeQuote} vs. ${entry.clash.tension.constraintQuote}`
                : entry.card.auditItem.sourceQuote
                  ? `From message · ${entry.card.auditItem.category}`
                  : 'Not stated in client message';
            const explanation =
              entry.kind === 'clash' ? entry.clash.tension.detail : cleanCardDetail(entry.card);
            const question =
              entry.kind === 'clash' ? entry.clash.solutionQuestion : entry.card.solutionQuestion;
            const draftVal = answerDrafts[entry.id] ?? '';

            const kindMeta =
              entry.kind === 'clash'
                ? {
                    label: 'Scope clash',
                    icon: AlertTriangle,
                    tone: 'text-[var(--status-risk)]',
                  }
                : entry.kind === 'vague'
                  ? {
                      label: 'Vague phrase',
                      icon: HelpCircle,
                      tone: 'text-[var(--status-warn)]',
                    }
                  : {
                      label: 'Missing detail',
                      icon: CircleDashed,
                      tone: 'text-[var(--accent)]',
                    };
            const KindIcon = kindMeta.icon;

            const isArrived = arrivedId === entry.id;

            return (
              <article
                key={entry.id}
                id={`workbench-item-${entry.id}`}
                data-expanded={isExpanded ? 'true' : 'false'}
                className={`scroll-mt-24 transition-colors duration-200 ${
                  isArrived
                    ? 'row-arrival-flash'
                    : isExpanded
                      ? 'bg-[var(--bg-surface)]'
                      : 'hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setExpandedId((curr) => (curr === entry.id ? null : entry.id));
                    if (entry.kind !== 'clash' && entry.card.auditItem.span) {
                      onSelectAuditItem(entry.card.auditItem);
                    }
                  }}
                  aria-expanded={isExpanded}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-all duration-150 ease-out active:scale-[0.995] ${
                    isArrived
                      ? 'ring-1 ring-inset ring-[var(--accent)]/45'
                      : ''
                  }`}
                >
                  <KindIcon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${kindMeta.tone}`}
                    aria-hidden="true"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-[13px] font-semibold text-[var(--ink-primary)]">
                        {title}
                      </p>
                      <span className={`shrink-0 text-[10.5px] font-medium ${kindMeta.tone}`}>
                        {kindMeta.label}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] text-[var(--ink-muted)]">
                      {subtitle}
                    </p>
                  </div>

                  {isExpanded ? (
                    <ChevronDown
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] transition-transform duration-150"
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronRight
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] transition-transform duration-150"
                      aria-hidden="true"
                    />
                  )}
                </button>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-3 border-t border-[var(--border-hairline)] bg-[var(--bg-inset)] px-4 py-3.5">
                        <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                          {explanation}
                        </p>

                        {/* Path 1: Copy Ready-to-Send Question */}
                        <div className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-[10.5px] font-semibold text-[var(--accent)]">
                              Suggested question
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-primary)]">
                              &ldquo;{question}&rdquo;
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyQuestion(entry.id, question)}
                            aria-label={`Copy question for ${title}`}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
                          >
                            {copiedId === entry.id ? (
                              <>
                                <Check className="h-3 w-3 text-[var(--status-ok)]" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3 text-[var(--ink-muted)]" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>

                        {/* Path 2: Always-Ready Instant Lock Input */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            commitLock(entry);
                          }}
                          className="flex items-center gap-2"
                        >
                          <label htmlFor={`lock-input-${entry.id}`} className="sr-only">
                            Record confirmed answer for {title}
                          </label>
                          <input
                            id={`lock-input-${entry.id}`}
                            type="text"
                            value={draftVal}
                            onChange={(e) =>
                              setAnswerDrafts((prev) => ({
                                ...prev,
                                [entry.id]: e.target.value,
                              }))
                            }
                            placeholder="Already confirmed? Type answer to save…"
                            className="min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={!draftVal.trim()}
                            className="shrink-0 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40"
                          >
                            Save
                          </button>
                        </form>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
