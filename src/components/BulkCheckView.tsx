import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Inbox,
  Sparkles,
  Upload,
} from 'lucide-react';
import { gradeBrief, type BriefLetterGrade } from '../engine/grader';
import { runOfflineBriefEngine } from '../engine/offlineEngine';
import type { BriefAnalysis, DomainLensOption } from '../engine/types';
import { applyScopeKitToAnalysis, type ScopeKitConfig } from '../utils/scopeKit';
import { copyToClipboard, downloadTextFile } from '../utils/storage';

interface BulkCheckViewProps {
  scopeKit: ScopeKitConfig;
  onOpenReview: (analysis: BriefAnalysis) => void;
}

interface BulkRow {
  id: string;
  title: string;
  analysis: BriefAnalysis;
  grade: ReturnType<typeof gradeBrief>;
  vagueCount: number;
  missingCount: number;
  clashCount: number;
}

type QueueFilter = 'all' | 'needs_questions' | 'ready';

const SAMPLE_INBOX_TEXT = `Build a modern website quickly for our new clinic.

Need a simple e-commerce store by next month, logo is ready, keep it clean and cheap.

Build a 5 pages company website with a contact form and blog. We will provide all copy and photos. Launch by June 15, 2026 and deployed to Vercel with 2 rounds of revisions.

Build a full custom client portal with roles, billing, admin panel, and mobile app — keep it simple, need it by Friday.

Hey can you make a landing page like Apple asap? Just a quick redesign so it can go viral before our pitch.

Need a 3-screen iOS booking prototype in Figma with user login and calendar sync. We will supply brand assets. Target handover July 20, 2026 with Figma dev-mode link and 1 revision round.`;

const CSV_TEMPLATE = `title,domain,text
"Clinic Website WhatsApp","Website","Build a modern website quickly for our new clinic."
"SaaS Landing Page","Website","Need a single-page landing page with contact form by August 1, 2026."
"Complete 5-Page Site","Website","Build a 5 pages company website with a contact form and blog. We will provide all copy and photos. Launch by June 15, 2026 and deployed to Vercel with 2 rounds of revisions."`;

function parseCsvRows(
  csvText: string,
): Array<{ title?: string; domain?: DomainLensOption; text: string }> {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const lines = cleaned
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitCsvLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const textIdx = headers.findIndex((h) => h === 'text' || h === 'message' || h === 'brief');
  const titleIdx = headers.findIndex((h) => h === 'title' || h === 'name' || h === 'client');
  const domainIdx = headers.findIndex((h) => h === 'domain' || h === 'type');
  const validDomains: DomainLensOption[] = ['Auto', 'General', 'Website', 'Web/Mobile App', 'Design'];

  if (textIdx === -1) {
    return lines
      .filter((l) => l.length >= 4)
      .map((l) => ({ text: l.replace(/^"|"$/g, '') }));
  }

  const parsed: Array<{ title?: string; domain?: DomainLensOption; text: string }> = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const text = cols[textIdx]?.trim();
    if (!text || text.length < 4) continue;
    const rawDomain = domainIdx >= 0 ? cols[domainIdx]?.trim() : undefined;
    const matchedDomain = validDomains.find((d) => d.toLowerCase() === rawDomain?.toLowerCase());
    parsed.push({
      title: titleIdx >= 0 && cols[titleIdx] ? cols[titleIdx] : undefined,
      domain: matchedDomain ?? 'Auto',
      text,
    });
  }
  return parsed;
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

export function BulkCheckView({ scopeKit, onOpenReview }: BulkCheckViewProps) {
  const [rawBatch, setRawBatch] = useState('');
  const [defaultDomain, setDefaultDomain] = useState<DomainLensOption>('Auto');
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [sortOrder, setSortOrder] = useState<'risk_first' | 'ready_first'>('risk_first');
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const runBatch = (
    items: Array<{ title?: string; domain?: DomainLensOption; text: string }>,
  ) => {
    const limited = items.slice(0, 50);
    const evaluated: BulkRow[] = limited.map((item, idx) => {
      const base = runOfflineBriefEngine({
        rawRequest: item.text,
        domainLens: item.domain ?? defaultDomain,
      });
      const enriched = applyScopeKitToAnalysis(
        {
          ...base,
          id: `triage-${Date.now()}-${idx}`,
          title: item.title?.trim() || base.title,
        },
        scopeKit,
      );
      const grade = gradeBrief(enriched);
      return {
        id: enriched.id,
        title: enriched.title,
        analysis: enriched,
        grade,
        vagueCount: enriched.auditItems.filter((a) => a.status === 'unclear').length,
        missingCount: enriched.auditItems.filter((a) => a.status === 'missing').length,
        clashCount: enriched.tensions.length,
      };
    });

    evaluated.sort((a, b) => a.grade.score - b.grade.score);
    setRows(evaluated);
    setQueueFilter('all');
  };

  const handleCheckPasted = () => {
    setUploadNotice(null);
    const chunks = rawBatch
      .replace(/\r\n/g, '\n')
      .split(/\n\s*\n+/)
      .map((c) => c.trim())
      .filter((c) => c.length >= 4);
    if (chunks.length === 0) return;
    runBatch(chunks.map((text) => ({ text, domain: defaultDomain })));
  };

  const handleUseSampleInbox = () => {
    setRawBatch(SAMPLE_INBOX_TEXT);
    setUploadNotice(null);
    const chunks = SAMPLE_INBOX_TEXT.split(/\n\s*\n+/)
      .map((c) => c.trim())
      .filter(Boolean);
    runBatch(chunks.map((text) => ({ text, domain: 'Auto' })));
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      const parsed = parseCsvRows(content);
      if (parsed.length === 0) {
        setUploadNotice('No valid rows found in that CSV. Include a "text" column.');
        return;
      }
      setRawBatch(parsed.map((p) => p.text).join('\n\n'));
      setUploadNotice(`Imported ${parsed.length} briefs from ${file.name}`);
      runBatch(parsed);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const stats = useMemo(() => {
    if (rows.length === 0) return null;
    const ready = rows.filter((r) => r.grade.letter === 'A' || r.grade.letter === 'B').length;
    const risky = rows.length - ready;
    const avg = Math.round(rows.reduce((sum, r) => sum + r.grade.score, 0) / rows.length);
    return { ready, risky, avg };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const base =
      queueFilter === 'ready'
        ? rows.filter((r) => r.grade.letter === 'A' || r.grade.letter === 'B')
        : queueFilter === 'needs_questions'
          ? rows.filter((r) => r.grade.letter !== 'A' && r.grade.letter !== 'B')
          : rows;
    return [...base].sort((a, b) =>
      sortOrder === 'risk_first'
        ? a.grade.score - b.grade.score
        : b.grade.score - a.grade.score,
    );
  }, [rows, queueFilter, sortOrder]);

  const handleExportCsv = () => {
    if (rows.length === 0) return;
    const escape = (s: string) => {
      const safe = /^[=+@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csvLines = [
      'grade,score_pct,verdict,domain,title,confirmed_of_6,vague_terms,missing_gaps,message',
      ...filteredRows.map((r) =>
        [
          r.grade.letter,
          r.grade.score,
          escape(r.grade.verdict),
          escape(r.analysis.effectiveDomain),
          escape(r.title),
          `${r.analysis.readiness.confirmedCount}/6`,
          r.vagueCount,
          r.missingCount,
          escape(r.analysis.originalRequest),
        ].join(','),
      ),
    ];
    downloadTextFile('briefready-inbox-triage.csv', csvLines.join('\n'), 'text/csv');
  };

  const handleCopyDigest = async () => {
    if (rows.length === 0) return;
    const lines = [
      `BriefReady Inbox Triage (${rows.length} inquiries)`,
      '',
      ...rows.map(
        (r) =>
          `[${r.grade.letter} · ${r.grade.score}%] ${r.title} — ${r.grade.verdict} (${r.analysis.readiness.confirmedCount}/6 clear, ${r.vagueCount} vague, ${r.missingCount} missing)`,
      ),
    ];
    const ok = await copyToClipboard(lines.join('\n'));
    if (ok) {
      setCopiedDigest(true);
      window.setTimeout(() => setCopiedDigest(false), 1800);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6 md:py-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)] sm:text-3xl">
            Inbox Triage
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Screen up to 50 client inquiries at once using your active Studio Guardrails.
          </p>
        </div>

        <button
          type="button"
          onClick={handleUseSampleInbox}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Load 6-lead sample inbox
        </button>
      </div>

      {/* Split-Desk Layout: Sticky Intake Left (4 cols) + Priority Ledger Right (8 cols) */}
      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <aside className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 lg:sticky lg:top-[72px] lg:col-span-4">
          <label
            htmlFor="bulk-messages-input"
            className="block text-xs font-semibold text-[var(--ink-primary)]"
          >
            Paste client messages
          </label>
          <p className="mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
            Separate each inquiry with a blank line, or upload a CSV.
          </p>

          <textarea
            id="bulk-messages-input"
            value={rawBatch}
            onChange={(e) => setRawBatch(e.target.value)}
            rows={9}
            placeholder={'First client WhatsApp message…\n\nSecond client email…\n\nThird inquiry…'}
            className="mt-3 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3.5 py-3 text-xs leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
          />

          <div className="mt-3">
            <label
              htmlFor="bulk-domain-select"
              className="block text-[11px] font-medium text-[var(--ink-secondary)]"
            >
              Default project type
            </label>
            <select
              id="bulk-domain-select"
              value={defaultDomain}
              onChange={(e) => setDefaultDomain(e.target.value as DomainLensOption)}
              className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="Auto">Auto-detect per brief</option>
              <option value="Website">Website</option>
              <option value="Web/Mobile App">Web/Mobile App</option>
              <option value="Design">Design</option>
              <option value="General">General</option>
            </select>
          </div>

          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              disabled={rawBatch.trim().length < 4}
              onClick={handleCheckPasted}
              data-testid="bulk-run-check-btn"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-45"
            >
              <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
              Triage inbox
            </button>
            {(rawBatch.trim().length > 0 || rows.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setRawBatch('');
                  setRows([]);
                  setUploadNotice(null);
                }}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-2.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)]"
              >
                Clear
              </button>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border-hairline)] pt-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile('briefready-template.csv', CSV_TEMPLATE, 'text/csv')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-inset)] hover:text-[var(--ink-primary)]"
            >
              <FileSpreadsheet className="h-3 w-3" aria-hidden="true" />
              CSV template
            </button>
          </div>

          {uploadNotice && (
            <p className="mt-3 text-xs font-medium text-[var(--status-ok)]">{uploadNotice}</p>
          )}
        </aside>

        {/* Right: Priority Queue Ledger */}
        <section
          aria-label="Priority triage queue"
          data-testid="bulk-results-table"
          className="min-w-0 lg:col-span-8"
        >
          {rows.length === 0 ? (
            <div className="flex min-h-[380px] flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-12 text-center">
              <Inbox className="h-7 w-7 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-bold text-[var(--ink-primary)]">
                Your triage queue is empty
              </h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--ink-secondary)]">
                Paste client inquiries on the left or upload a CSV to rank every lead by readiness
                and spot scope clashes in milliseconds.
              </p>
              <button
                type="button"
                onClick={handleUseSampleInbox}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Try 6-lead sample inbox
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Queue Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-0.5"
                    role="group"
                    aria-label="Filter queue"
                  >
                    {(
                      [
                        { key: 'all' as const, label: `All (${rows.length})` },
                        {
                          key: 'needs_questions' as const,
                          label: `Needs Qs (${stats?.risky ?? 0})`,
                        },
                        { key: 'ready' as const, label: `Quote-ready (${stats?.ready ?? 0})` },
                      ]
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setQueueFilter(f.key)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          queueFilter === f.key
                            ? 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                            : 'border border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  {stats && (
                    <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                      Avg {stats.avg}%
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSortOrder((prev) => (prev === 'risk_first' ? 'ready_first' : 'risk_first'))
                    }
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] whitespace-nowrap"
                  >
                    {sortOrder === 'risk_first' ? 'Sort: Riskiest first' : 'Sort: Ready first'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyDigest}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    {copiedDigest ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                        Copy digest
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                    CSV
                  </button>
                </div>
              </div>

              {/* Ranked Hairline Ledger */}
              <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                {filteredRows.length === 0 ? (
                  <p className="px-5 py-10 text-center text-xs text-[var(--ink-muted)]">
                    No briefs match this filter. Switch to &ldquo;All&rdquo; to see every triaged
                    inquiry.
                  </p>
                ) : (
                  filteredRows.map((row) => (
                  <article
                    key={row.id}
                    className="group flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[var(--bg-surface-hover)] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      <div
                        className={`flex h-10 w-11 shrink-0 flex-col items-center justify-center rounded-lg border font-mono ${getGradeBadgeClasses(row.grade.letter)}`}
                      >
                        <span className="text-xs font-bold leading-none">{row.grade.letter}</span>
                        <span className="mt-0.5 text-[9px] leading-none opacity-85 tabular-nums">
                          {row.grade.score}%
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <h3 className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                            {row.title}
                          </h3>
                          <span className="text-[11px] text-[var(--ink-muted)]">
                            {row.analysis.effectiveDomain}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
                          &ldquo;{row.analysis.originalRequest}&rdquo;
                        </p>

                        <div className="mt-2 flex items-center gap-3">
                          <div className="h-1.5 w-24 overflow-hidden rounded-[2px] bg-[var(--bg-inset)]">
                            <div
                              style={{ width: `${Math.max(8, row.grade.score)}%` }}
                              className={`h-full ${
                                row.grade.letter === 'A' || row.grade.letter === 'B'
                                  ? 'bg-[var(--status-ok)]'
                                  : row.grade.letter === 'C'
                                    ? 'bg-[var(--status-warn)]'
                                    : 'bg-[var(--status-risk)]'
                              }`}
                            />
                          </div>
                          <span className="font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums">
                            {row.analysis.readiness.confirmedCount}/6 clear · {row.vagueCount}{' '}
                            vague · {row.missingCount} missing
                            {row.clashCount > 0 ? ` · ${row.clashCount} clash` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenReview(row.analysis)}
                      className="inline-flex shrink-0 items-center justify-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
                    >
                      Open in Desk
                      <ArrowUpRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                    </button>
                  </article>
                  ))
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
