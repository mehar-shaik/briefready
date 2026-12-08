import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  FilePlus2,
  Inbox,
  Moon,
  PieChart,
  ScanSearch,
  Search,
  ShieldAlert,
  Sun,
  Webhook,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { normalizeBriefRequestKey } from '../engine/draftDedupe';
import { buildPreSeededSampleReviews, gradeBrief } from '../engine/grader';
import type { BriefAnalysis } from '../engine/types';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import type { AppTheme } from '../utils/storage';

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  drafts: BriefAnalysis[];
  theme: AppTheme;
  onToggleTheme: () => void;
  onStartNewReview: () => void;
  onOpenDraft: (id: string) => void;
  onOpenSample: (analysis: BriefAnalysis) => void;
  onTrySlangLive: () => void;
  onNavigate: (
    page: 'reviews' | 'bulk' | 'kit' | 'insights' | 'results' | 'api' | 'how',
  ) => void;
}

interface PaletteEntry {
  id: string;
  group: 'Actions' | 'Studio tools' | 'Saved briefs' | 'Sample briefs';
  title: string;
  subtitle: string;
  gradeTag?: string;
  icon:
    | 'new'
    | 'slang'
    | 'theme'
    | 'bulk'
    | 'kit'
    | 'insights'
    | 'results'
    | 'api'
    | 'how'
    | 'brief';
  run: () => void;
}

export function CommandPaletteModal({
  open,
  onClose,
  drafts,
  theme,
  onToggleTheme,
  onStartNewReview,
  onOpenDraft,
  onOpenSample,
  onTrySlangLive,
  onNavigate,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useBodyScrollLock(open);

  const samples = useMemo(() => buildPreSeededSampleReviews(), []);

  const entries = useMemo<PaletteEntry[]>(() => {
    const actions: PaletteEntry[] = [
      {
        id: 'action-new',
        group: 'Actions',
        title: 'Start a new brief review',
        subtitle: 'Paste a WhatsApp chat, email, or rough request',
        icon: 'new',
        run: () => {
          onClose();
          onStartNewReview();
        },
      },
      {
        id: 'action-slang',
        group: 'Actions',
        title: 'Test a vague slang message live',
        subtitle: 'Run a quick scan in the Desk Live Scanner',
        icon: 'slang',
        run: () => {
          onClose();
          onTrySlangLive();
        },
      },
      {
        id: 'action-theme',
        group: 'Actions',
        title: theme === 'dark' ? 'Switch to Bright mode' : 'Switch to Dark mode',
        subtitle:
          theme === 'dark'
            ? 'Crisp bright paper workspace with cobalt accents'
            : 'Deep charcoal studio workspace for low-light review',
        icon: 'theme',
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
    ];

    const tools: PaletteEntry[] = [
      {
        id: 'tool-bulk',
        group: 'Studio tools',
        title: 'Inbox Triage (up to 50 briefs)',
        subtitle: 'Screen a batch of client inquiries or import CSV',
        icon: 'bulk',
        run: () => {
          onClose();
          onNavigate('bulk');
        },
      },
      {
        id: 'tool-kit',
        group: 'Studio tools',
        title: 'Studio Guardrails & proposal clauses',
        subtitle: 'Edit red-flag phrase rules and copy-ready quote terms',
        icon: 'kit',
        run: () => {
          onClose();
          onNavigate('kit');
        },
      },
      {
        id: 'tool-insights',
        group: 'Studio tools',
        title: 'Scope Patterns & analytics',
        subtitle: 'Most-missed essentials, recurring vague phrases, and risk leads',
        icon: 'insights',
        run: () => {
          onClose();
          onNavigate('insights');
        },
      },
      {
        id: 'tool-results',
        group: 'Studio tools',
        title: '20-Case Grounding Benchmark',
        subtitle: 'Inspect verbatim verification across 20 test briefs',
        icon: 'results',
        run: () => {
          onClose();
          onNavigate('results');
        },
      },
      {
        id: 'tool-api',
        group: 'Studio tools',
        title: 'Connect API Workbench',
        subtitle: 'Test /api/analyze, /api/reconcile-reply, and /api/health live',
        icon: 'api',
        run: () => {
          onClose();
          onNavigate('api');
        },
      },
      {
        id: 'tool-how',
        group: 'Studio tools',
        title: 'How BriefReady works',
        subtitle: 'Four-step guide to locking scope before quoting',
        icon: 'how',
        run: () => {
          onClose();
          onNavigate('how');
        },
      },
    ];

    const savedIds = new Set(drafts.map((d) => d.id));
    const savedTexts = new Set(drafts.map((d) => normalizeBriefRequestKey(d.originalRequest)));
    const savedEntries: PaletteEntry[] = drafts.map((draft) => {
      const g = gradeBrief(draft);
      return {
        id: `saved-${draft.id}`,
        group: 'Saved briefs',
        title: draft.title,
        subtitle: `${draft.effectiveDomain} · "${draft.originalRequest}"`,
        gradeTag: `${g.letter} · ${g.score}%`,
        icon: 'brief',
        run: () => {
          onClose();
          onOpenDraft(draft.id);
        },
      };
    });

    const sampleEntries: PaletteEntry[] = samples
      .filter(
        (s) =>
          !savedIds.has(s.analysis.id) &&
          !savedTexts.has(normalizeBriefRequestKey(s.analysis.originalRequest)),
      )
      .map((sample) => ({
        id: `sample-${sample.sampleId}`,
        group: 'Sample briefs',
        title: sample.analysis.title,
        subtitle: `${sample.channel} · ${sample.analysis.effectiveDomain}`,
        gradeTag: `${sample.grade.letter} · ${sample.grade.score}%`,
        icon: 'brief',
        run: () => {
          onClose();
          onOpenSample(sample.analysis);
        },
      }));

    return [...actions, ...tools, ...savedEntries, ...sampleEntries];
  }, [
    drafts,
    samples,
    theme,
    onClose,
    onStartNewReview,
    onTrySlangLive,
    onToggleTheme,
    onNavigate,
    onOpenDraft,
    onOpenSample,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(q) ||
        entry.subtitle.toLowerCase().includes(q) ||
        entry.group.toLowerCase().includes(q),
    );
  }, [entries, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector(`[data-palette-idx="${activeIndex}"]`);
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].run();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, filtered, activeIndex, onClose]);

  const renderIcon = (icon: PaletteEntry['icon']) => {
    switch (icon) {
      case 'new':
        return <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />;
      case 'slang':
        return <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />;
      case 'theme':
        return theme === 'dark' ? (
          <Sun className="h-3.5 w-3.5 text-[var(--status-warn)]" aria-hidden="true" />
        ) : (
          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
        );
      case 'bulk':
        return <Inbox className="h-3.5 w-3.5" aria-hidden="true" />;
      case 'kit':
        return <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />;
      case 'insights':
        return <PieChart className="h-3.5 w-3.5" aria-hidden="true" />;
      case 'api':
        return <Webhook className="h-3.5 w-3.5" aria-hidden="true" />;
      case 'results':
        return <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />;
      case 'how':
        return <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />;
      default:
        return <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />;
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quick command palette"
          data-testid="command-palette-modal"
          className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh] no-print"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50"
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-[560px] overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-xl"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to Inbox Triage, Guardrails, Patterns, Connect, or any brief…"
                aria-label="Search commands and briefs"
                className="w-full bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close quick switcher"
                className="rounded-md p-1 text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-inset)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div ref={listRef} className="max-h-[360px] overflow-y-auto p-2 pane-scroll">
              {filtered.length === 0 ? (
                <p className="px-3 py-8 text-center text-xs text-[var(--ink-muted)]">
                  No commands or briefs match &ldquo;{query}&rdquo;.
                </p>
              ) : (
                <ul className="space-y-0.5">
                  {filtered.map((entry, idx) => {
                    const showGroupHeader = idx === 0 || filtered[idx - 1].group !== entry.group;
                    const isSelected = idx === activeIndex;
                    return (
                      <li key={entry.id}>
                        {showGroupHeader && (
                          <div className="px-3 pt-2.5 pb-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                            {entry.group}
                          </div>
                        )}
                        <button
                          type="button"
                          data-palette-idx={idx}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={entry.run}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                            isSelected
                              ? 'bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                              : 'text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-inset)] text-[var(--accent)]">
                              {renderIcon(entry.icon)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-medium">{entry.title}</p>
                              <p className="truncate text-[11.5px] text-[var(--ink-muted)]">
                                {entry.subtitle}
                              </p>
                            </div>
                          </div>

                          {entry.gradeTag && (
                            <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--ink-secondary)] tabular-nums">
                              {entry.gradeTag}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--bg-inset)] px-4 py-2 text-[11px] text-[var(--ink-muted)]">
              <span>Use ↑ ↓ to move · Enter to open</span>
              <span>Esc to close</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
