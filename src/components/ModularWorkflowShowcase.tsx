import { ArrowUpRight } from 'lucide-react';

interface ModularWorkflowShowcaseProps {
  activeRulesCount: number;
  onOpenBulkCheck: () => void;
  onOpenScopeKit: () => void;
  onOpenApiPlayground: () => void;
}

/**
 * Hairline-divided 3-column Studio Tool Ledger strip (no duplicate icon cards, no decorative scroll bar).
 */
export function ModularWorkflowShowcase({
  activeRulesCount,
  onOpenBulkCheck,
  onOpenScopeKit,
  onOpenApiPlayground,
}: ModularWorkflowShowcaseProps) {
  const modules = [
    {
      num: '01',
      title: 'Inbox Triage',
      stat: 'Up to 50 briefs / CSV',
      summary:
        'Paste a week of WhatsApp or email leads at once to rank who is ready to quote and who needs questions first.',
      cta: 'Open Triage',
      onAction: onOpenBulkCheck,
    },
    {
      num: '02',
      title: 'Studio Guardrails',
      stat: `${activeRulesCount} active rules`,
      summary:
        'Flag custom risk phrases (“asap”, “like Apple”, “unlimited revisions”) and keep copy-ready proposal terms.',
      cta: 'Edit Guardrails',
      onAction: onOpenScopeKit,
    },
    {
      num: '03',
      title: 'Connect API',
      stat: '4 live REST endpoints',
      summary:
        'Wire BriefReady into Zapier, Slack, or intake forms and verify live JSON payloads directly in the workbench.',
      cta: 'Open Connect',
      onAction: onOpenApiPlayground,
    },
  ];

  return (
    <section
      id="workflow-modules"
      aria-label="Studio workflow tools"
      className="mt-10 scroll-mt-20"
    >
      <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] md:grid-cols-3 md:divide-x md:divide-y-0">
        {modules.map((mod) => (
          <button
            key={mod.num}
            type="button"
            onClick={mod.onAction}
            className="group flex flex-col justify-between p-5 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-medium text-[var(--ink-muted)] tabular-nums">
                  {mod.num} · {mod.stat}
                </span>
                <ArrowUpRight
                  className="h-4 w-4 text-[var(--ink-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent)]"
                  aria-hidden="true"
                />
              </div>

              <h2 className="mt-3 font-display text-[15px] font-bold tracking-[-0.015em] text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                {mod.title}
              </h2>

              <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--ink-secondary)]">
                {mod.summary}
              </p>
            </div>

            <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)]">
              {mod.cta}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
