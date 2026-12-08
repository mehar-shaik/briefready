import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ShieldCheck,
} from 'lucide-react';
import { runOfflineBriefEngine } from '../engine/offlineEngine';
import { gradeBrief } from '../engine/grader';
import type { BriefAnalysis } from '../engine/types';
import { applyScopeKitToAnalysis, type ScopeKitConfig } from '../utils/scopeKit';
import { copyToClipboard } from '../utils/storage';

interface HeroLiveScannerProps {
  scopeKit: ScopeKitConfig;
  onOpenFullReview: (analysis: BriefAnalysis, focusAuditId?: string) => void;
  externalPresetTrigger?: { text: string; nonce: number } | null;
}

interface HeroPreset {
  id: string;
  label: string;
  text: string;
  title: string;
}

const HERO_PRESETS: HeroPreset[] = [
  {
    id: 'vague',
    label: 'Vague brief',
    title: 'Client Message: Specialty coffee store launch',
    text: "Hey! We're launching our specialty coffee brand soon and need a modern, sleek e-commerce website with a super clean vibe like Apple. It should feel smooth, fast, and user-friendly, with all the standard features like product pages, checkout, reviews, and maybe subscriptions etc. Let's keep it simple and affordable since we want to launch ASAP — we'll sort out the exact pages, text, and photos later.",
  },
  {
    id: 'clash',
    label: 'Rushed deadline',
    title: 'Unrealistic Request: Custom portal by Friday',
    text: 'Build a full custom client portal with roles, billing, admin panel, and mobile app — keep it simple, need it by Friday.',
  },
  {
    id: 'clear',
    label: 'Clear brief',
    title: 'Good Example: Complete 5-page website brief',
    text: 'Build a 5 pages company website with a contact form and blog. We will provide all copy and photos. Launch by June 15, 2026 and deployed to Vercel with 2 rounds of revisions.',
  },
];

const RULER_LABELS: Record<string, string> = {
  deliverable: 'Project',
  pages_scope: 'Pages',
  core_features: 'Features',
  content_owner: 'Content',
  target_deadline: 'Deadline',
  definition_of_done: 'Handover',
};

interface SpanChunk {
  text: string;
  kind: 'plain' | 'confirmed' | 'vague';
  auditId?: string;
}

function buildInlineChunks(analysis: BriefAnalysis): SpanChunk[] {
  const text = analysis.originalRequest;
  const spanned = analysis.auditItems
    .filter(
      (i): i is typeof i & { span: { quote: string; start: number; end: number } } =>
        Boolean(i.span) && (i.status === 'confirmed' || i.status === 'unclear'),
    )
    .sort((a, b) => {
      if (a.span.start !== b.span.start) return a.span.start - b.span.start;
      return a.status === 'unclear' ? -1 : 1;
    });

  const chunks: SpanChunk[] = [];
  let cursor = 0;

  for (const item of spanned) {
    if (
      item.span.start < cursor ||
      item.span.end > text.length ||
      item.span.end <= item.span.start
    ) {
      continue;
    }
    if (item.span.start > cursor) {
      chunks.push({ text: text.slice(cursor, item.span.start), kind: 'plain' });
    }
    chunks.push({
      text: text.slice(item.span.start, item.span.end),
      kind: item.status === 'confirmed' ? 'confirmed' : 'vague',
      auditId: item.id,
    });
    cursor = item.span.end;
  }

  if (cursor < text.length) {
    chunks.push({ text: text.slice(cursor), kind: 'plain' });
  }

  return chunks.length > 0 ? chunks : [{ text, kind: 'plain' }];
}

export function HeroLiveScanner({
  scopeKit,
  onOpenFullReview,
  externalPresetTrigger,
}: HeroLiveScannerProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>('vague');
  const [inputText, setInputText] = useState<string>(HERO_PRESETS[0].text);
  const [copiedQuestions, setCopiedQuestions] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!externalPresetTrigger) return;
    setSelectedPresetId('custom');
    setInputText(externalPresetTrigger.text);
    window.setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true });
    }, 200);
  }, [externalPresetTrigger]);

  const liveAnalysis = useMemo(() => {
    const safeText = inputText.trim().length >= 3 ? inputText.trim() : HERO_PRESETS[0].text;
    const matchedPreset = HERO_PRESETS.find((p) => p.text.trim() === safeText);
    const result = runOfflineBriefEngine({ rawRequest: safeText, domainLens: 'Auto' });
    return applyScopeKitToAnalysis(
      {
        ...result,
        title: matchedPreset ? matchedPreset.title : result.title,
      },
      scopeKit,
    );
  }, [inputText, scopeKit]);

  const grade = useMemo(() => gradeBrief(liveAnalysis), [liveAnalysis]);
  const chunks = useMemo(() => buildInlineChunks(liveAnalysis), [liveAnalysis]);

  const vagueItems = liveAnalysis.auditItems.filter((i) => i.status === 'unclear');
  const missingItems = liveAnalysis.auditItems.filter((i) => i.status === 'missing');
  const openQuestions = liveAnalysis.questions.filter((q) => q.included);
  const confirmedCount = liveAnalysis.readiness.confirmedCount;

  const gradeToneClass =
    grade.letter === 'A' || grade.letter === 'B'
      ? 'text-[var(--status-ok)]'
      : grade.letter === 'C'
        ? 'text-[var(--status-warn)]'
        : 'text-[var(--status-risk)]';

  const gradeBadgeStyle =
    grade.letter === 'A' || grade.letter === 'B'
      ? 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
      : grade.letter === 'C'
        ? 'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
        : 'border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] text-[var(--status-risk)]';

  const handleSelectPreset = (preset: HeroPreset) => {
    setSelectedPresetId(preset.id);
    setInputText(preset.text);
  };

  const handleCopyQuestions = async () => {
    if (openQuestions.length === 0) return;
    const draftMessage = [
      'Hi! Before I send over an accurate quote, could you confirm these quick details?',
      '',
      ...openQuestions.map((q, idx) => `${idx + 1}. ${q.question}`),
    ].join('\n');
    const ok = await copyToClipboard(draftMessage);
    if (ok) {
      setCopiedQuestions(true);
      window.setTimeout(() => setCopiedQuestions(false), 1800);
    }
  };

  return (
    <div
      data-testid="hero-live-scanner"
      className="flex h-full flex-col justify-between overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
    >
      {/* Header Bar + Preset Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-hairline)] px-5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="font-display text-xs font-bold tracking-[-0.01em] text-[var(--ink-primary)]">
            Live Scanner
          </span>
          <span aria-hidden="true" className="text-[var(--border-strong)]">
            ·
          </span>
          <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
            {liveAnalysis.effectiveDomain}
          </span>
        </div>

        <div
          className="inline-flex items-center overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-0.5"
          role="group"
          aria-label="Try live hero examples"
        >
          {HERO_PRESETS.map((preset) => {
            const active = selectedPresetId === preset.id && inputText.trim() === preset.text;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'border border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Verbatim Transcript Readout */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-inset)] px-5 py-4">
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-1.5 w-3 rounded-[2px] bg-[var(--status-ok)]"
                aria-hidden="true"
              />
              Verified fact
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-1.5 w-3 rounded-[2px] bg-[var(--status-warn)]"
                aria-hidden="true"
              />
              Vague phrase
            </span>
          </div>
          <span className="font-mono text-[10.5px] tabular-nums">
            {vagueItems.length} vague · {missingItems.length} missing
          </span>
        </div>

        <p className="min-h-[4.25rem] text-[14.5px] leading-relaxed text-[var(--ink-primary)]">
          {chunks.map((chunk, idx) => {
            if (chunk.kind === 'confirmed') {
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onOpenFullReview(liveAnalysis, chunk.auditId)}
                  title={`Open Desk at clear fact “${chunk.text}”`}
                  className="inline cursor-pointer border-b-2 border-[var(--status-ok)] bg-[var(--status-ok-bg)] px-1 py-0.5 font-medium text-[var(--ink-primary)] transition-all duration-150 ease-out hover:brightness-95 active:scale-[0.97] dark:hover:brightness-110"
                >
                  {chunk.text}
                </button>
              );
            }
            if (chunk.kind === 'vague') {
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onOpenFullReview(liveAnalysis, chunk.auditId)}
                  title={`Open Desk to clarify “${chunk.text}”`}
                  className="inline cursor-pointer border-b-2 border-[var(--status-warn)] bg-[var(--status-warn-bg)] px-1 py-0.5 font-medium text-[var(--ink-primary)] transition-all duration-150 ease-out hover:brightness-95 active:scale-[0.97] dark:hover:brightness-110"
                >
                  {chunk.text}
                </button>
              );
            }
            return <span key={idx}>{chunk.text}</span>;
          })}
        </p>

        <div className="mt-3">
          <label htmlFor="hero-live-input" className="sr-only">
            Edit or paste any client message to test live
          </label>
          <textarea
            ref={inputRef}
            id="hero-live-input"
            rows={2}
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              setSelectedPresetId('custom');
            }}
            placeholder="Type or paste any client message to scan live…"
            className="w-full resize-none rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors focus:border-[var(--accent)] focus:outline-none pane-scroll"
          />
        </div>
      </div>

      {/* Signature 6-Slot Precision Scope Ruler */}
      <div className="border-b border-[var(--border-hairline)] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${gradeBadgeStyle}`}
            >
              <span>{grade.letter}</span>
              <span aria-hidden="true" className="opacity-50">
                ·
              </span>
              <span>{grade.score}%</span>
            </span>
            <span className={`text-xs font-semibold ${gradeToneClass}`}>{grade.verdict}</span>
          </div>

          <span className="font-mono text-xs font-medium text-[var(--ink-secondary)] tabular-nums">
            {confirmedCount}/6 clear
          </span>
        </div>

        <div className="mt-3 grid grid-cols-3 divide-x divide-[var(--border-hairline)] overflow-hidden rounded-lg border border-[var(--border-hairline)] sm:grid-cols-6">
          {liveAnalysis.briefFields.map((field) => {
            const confirmed = field.status === 'confirmed';
            const matchedAudit = liveAnalysis.auditItems.find((a) => a.dimensionKey === field.key);
            return (
              <button
                key={field.key}
                type="button"
                onClick={() => onOpenFullReview(liveAnalysis, matchedAudit?.id)}
                title={`Open Desk at ${field.label}`}
                className={`px-2 py-2 text-left transition-colors hover:bg-[var(--bg-surface-hover)] ${
                  confirmed ? 'bg-[var(--status-ok-bg)]' : 'bg-[var(--bg-surface)]'
                }`}
              >
                <div
                  className={`h-[3px] w-full rounded-[1px] ${
                    confirmed ? 'bg-[var(--status-ok)]' : 'bg-[var(--border-hairline)]'
                  }`}
                />
                <p
                  className={`mt-1.5 truncate text-[10.5px] font-medium ${
                    confirmed ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {RULER_LABELS[field.key] ?? field.label}
                </p>
                <p
                  className={`font-mono text-[9.5px] uppercase tracking-wider ${
                    confirmed ? 'text-[var(--status-ok)]' : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {confirmed ? 'Clear' : 'Missing'}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Footer Status & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3">
        <div className="min-w-0 flex-1 text-xs">
          {liveAnalysis.tensions.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-warn)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{liveAnalysis.tensions[0].title}</span>
            </span>
          ) : missingItems.length === 0 && vagueItems.length === 0 ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-ok)]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              All 6 details clear
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)]">
              <ShieldCheck
                className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                aria-hidden="true"
              />
              {missingItems.length} missing details marked &ldquo;To be confirmed&rdquo;
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {openQuestions.length > 0 && (
            <button
              type="button"
              onClick={handleCopyQuestions}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
            >
              {copiedQuestions ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                  Copy {openQuestions.length} Qs
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenFullReview(liveAnalysis)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
          >
            Open Desk
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
