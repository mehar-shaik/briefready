import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Plus,
  RotateCcw,
  ScanSearch,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { runOfflineBriefEngine } from '../engine/offlineEngine';
import {
  applyScopeKitToAnalysis,
  DEFAULT_SCOPE_KIT,
  formatGuardrailsBlock,
  type QuoteGuardrails,
  type ScopeKitConfig,
  type ScopeKitRule,
} from '../utils/scopeKit';
import { copyToClipboard } from '../utils/storage';

interface ScopeKitViewProps {
  scopeKit: ScopeKitConfig;
  onUpdateScopeKit: (next: ScopeKitConfig) => void;
}

export function ScopeKitView({ scopeKit, onUpdateScopeKit }: ScopeKitViewProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newPhrase, setNewPhrase] = useState('');
  const [newCategory, setNewCategory] = useState('Custom Red Flag');
  const [newSeverity, setNewSeverity] = useState<'critical' | 'warning'>('warning');
  const [newExplanation, setNewExplanation] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [testText, setTestText] = useState(
    'Hey can you make a site like Apple asap? Just a quick build so it can go viral.',
  );
  const [copiedTerms, setCopiedTerms] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);

  const enabledCount = scopeKit.rules.filter((r) => r.enabled).length;

  const liveTestHits = useMemo(() => {
    if (testText.trim().length < 3) return [];
    const base = runOfflineBriefEngine({ rawRequest: testText, domainLens: 'Auto' });
    const enriched = applyScopeKitToAnalysis(base, scopeKit);
    return enriched.auditItems.filter((a) => a.status === 'unclear');
  }, [testText, scopeKit]);

  const handleToggleRule = (id: string) => {
    onUpdateScopeKit({
      ...scopeKit,
      rules: scopeKit.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
    });
  };

  const handleDeleteRule = (id: string) => {
    onUpdateScopeKit({
      ...scopeKit,
      rules: scopeKit.rules.filter((r) => r.id !== id),
    });
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const phrase = newPhrase.trim();
    const question = newQuestion.trim();
    if (phrase.length < 2 || question.length < 6) return;

    const alreadyExists = scopeKit.rules.some(
      (r) => r.phrase.trim().toLowerCase() === phrase.toLowerCase(),
    );
    if (alreadyExists) {
      setRuleError(`A rule for “${phrase}” already exists in your watchlist.`);
      return;
    }

    const rule: ScopeKitRule = {
      id: `sk-custom-${Date.now()}`,
      phrase,
      category: newCategory.trim() || 'Custom Red Flag',
      severity: newSeverity,
      explanation:
        newExplanation.trim() ||
        `Flagged by your Studio Guardrails because “${phrase}” requires explicit scope terms before quoting.`,
      question,
      enabled: true,
    };

    onUpdateScopeKit({
      ...scopeKit,
      rules: [rule, ...scopeKit.rules],
    });
    setNewPhrase('');
    setNewExplanation('');
    setNewQuestion('');
    setRuleError(null);
    setShowAddForm(false);
  };

  const handleUpdateGuardrail = (field: keyof QuoteGuardrails, value: string) => {
    onUpdateScopeKit({
      ...scopeKit,
      guardrails: {
        ...scopeKit.guardrails,
        [field]: value,
      },
    });
  };

  const handleCopyGuardrails = async () => {
    const ok = await copyToClipboard(formatGuardrailsBlock(scopeKit.guardrails));
    if (ok) {
      setCopiedTerms(true);
      window.setTimeout(() => setCopiedTerms(false), 1800);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6 md:py-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)] sm:text-3xl">
            Studio Guardrails
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {enabledCount} active watchlist rules and your standard proposal clauses — checked
            automatically in Desk reviews and Inbox Triage.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onUpdateScopeKit(DEFAULT_SCOPE_KIT)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset defaults
        </button>
      </div>

      {/* Top Interactive Phrase Radar Bar */}
      <section
        aria-label="Live phrase radar"
        className="mt-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScanSearch className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold text-[var(--ink-primary)]">
              Live Phrase Radar
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
            {liveTestHits.length} {liveTestHits.length === 1 ? 'trigger' : 'triggers'} matched
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <label htmlFor="sk-test-input" className="sr-only">
              Test sentence against active guardrails
            </label>
            <input
              id="sk-test-input"
              type="text"
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              placeholder="Type any client sentence to see which guardrail triggers fire…"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3.5 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:col-span-5">
            {liveTestHits.length === 0 ? (
              <span className="text-xs font-medium text-[var(--status-ok)]">
                Clean phrasing — no red flags triggered.
              </span>
            ) : (
              <>
                {liveTestHits.slice(0, 4).map((hit) => (
                  <span
                    key={hit.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)]"
                  >
                    <span className="font-mono font-semibold text-[var(--status-warn)]">
                      &ldquo;{hit.sourceQuote ?? hit.title}&rdquo;
                    </span>
                    <span className="text-[var(--ink-muted)]">· {hit.category}</span>
                  </span>
                ))}
                {liveTestHits.length > 4 && (
                  <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                    +{liveTestHits.length - 4} more
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* Main 2-Column Playbook Grid */}
      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Watchlist Rules */}
        <section className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-5 py-3.5">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
                Red-flag phrase watchlist
              </h2>
              <p className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                {enabledCount} of {scopeKit.rules.length} active
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {showAddForm ? 'Close' : 'Add rule'}
            </button>
          </div>

          {showAddForm && (
            <form
              onSubmit={handleAddRule}
              className="space-y-3 border-b border-[var(--border-hairline)] bg-[var(--bg-inset)] p-5"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="sk-phrase"
                    className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Phrase to flag
                  </label>
                  <input
                    id="sk-phrase"
                    type="text"
                    value={newPhrase}
                    onChange={(e) => {
                      setNewPhrase(e.target.value);
                      if (ruleError) setRuleError(null);
                    }}
                    placeholder="e.g. unlimited revisions"
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sk-cat"
                    className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Category
                  </label>
                  <input
                    id="sk-cat"
                    type="text"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sk-sev"
                    className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Priority
                  </label>
                  <select
                    id="sk-sev"
                    value={newSeverity}
                    onChange={(e) => setNewSeverity(e.target.value as 'critical' | 'warning')}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    <option value="warning">Clarify</option>
                    <option value="critical">Quote blocker</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="sk-question"
                    className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Question to ask client
                  </label>
                  <input
                    id="sk-question"
                    type="text"
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    placeholder="e.g. Are we aligned on 2 revision rounds per milestone?"
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sk-explain"
                    className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    Why it matters (optional)
                  </label>
                  <input
                    id="sk-explain"
                    type="text"
                    value={newExplanation}
                    onChange={(e) => setNewExplanation(e.target.value)}
                    placeholder="Short team note"
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              {ruleError && (
                <p role="alert" className="text-xs font-medium text-[var(--status-risk)]">
                  {ruleError}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={newPhrase.trim().length < 2 || newQuestion.trim().length < 6}
                  className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-45"
                >
                  Save rule
                </button>
              </div>
            </form>
          )}

          <ul className="divide-y divide-[var(--border-hairline)]">
            {scopeKit.rules.map((rule) => (
              <li
                key={rule.id}
                className={`flex items-start justify-between gap-4 px-5 py-4 transition-opacity ${
                  rule.enabled ? '' : 'opacity-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--ink-primary)]">
                      &ldquo;{rule.phrase}&rdquo;
                    </span>
                    <span className="text-[11px] text-[var(--ink-muted)]">
                      {rule.category} ·{' '}
                      <span
                        className={
                          rule.severity === 'critical'
                            ? 'font-medium text-[var(--status-risk)]'
                            : 'font-medium text-[var(--status-warn)]'
                        }
                      >
                        {rule.severity === 'critical' ? 'Blocker' : 'Clarify'}
                      </span>
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {rule.explanation}
                  </p>
                  <p className="mt-1.5 text-[11.5px] font-medium text-[var(--accent)]">
                    Ask: &ldquo;{rule.question}&rdquo;
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={rule.enabled}
                    aria-label={`Toggle rule for ${rule.phrase}`}
                    onClick={() => handleToggleRule(rule.id)}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                      rule.enabled ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[var(--accent-ink)] transition-transform ${
                        rule.enabled ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>

                  {!rule.builtIn && (
                    <button
                      type="button"
                      onClick={() => handleDeleteRule(rule.id)}
                      aria-label={`Delete custom rule ${rule.phrase}`}
                      className="rounded-md p-1 text-[var(--ink-muted)] hover:bg-[var(--status-risk-bg)] hover:text-[var(--status-risk)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Right: Proposal Clause Builder */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
                Proposal Clause Builder
              </h2>
            </div>

            <button
              type="button"
              onClick={handleCopyGuardrails}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              {copiedTerms ? (
                <>
                  <Check className="h-3 w-3" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy clauses
                </>
              )}
            </button>
          </div>

          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Edit your studio&apos;s standard terms once and paste them into any quote or sign-off
            email.
          </p>

          <div className="mt-4 space-y-3">
            {(
              [
                { key: 'studioName', label: 'Studio / freelancer name' },
                { key: 'revisionRounds', label: 'Revision policy' },
                { key: 'paymentTerms', label: 'Payment milestones' },
                { key: 'contentClause', label: 'Content & assets responsibility' },
                { key: 'validityWindow', label: 'Quote validity window' },
              ] as Array<{ key: keyof QuoteGuardrails; label: string }>
            ).map((field) => (
              <div key={field.key}>
                <label
                  htmlFor={`guardrail-${field.key}`}
                  className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                >
                  {field.label}
                </label>
                <input
                  id={`guardrail-${field.key}`}
                  type="text"
                  value={scopeKit.guardrails[field.key]}
                  onChange={(e) => handleUpdateGuardrail(field.key, e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
                />
              </div>
            ))}
          </div>

          {/* Live formatted clause preview */}
          <div className="mt-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-3.5">
            <p className="text-[10.5px] font-semibold text-[var(--ink-muted)]">
              Ready-to-paste preview
            </p>
            <pre className="mt-1.5 font-sans text-[11.5px] leading-relaxed text-[var(--ink-primary)] whitespace-pre-wrap">
              {formatGuardrailsBlock(scopeKit.guardrails)}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}
