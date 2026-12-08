import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import {
  buildHallucinationComparison,
  testClaimAgainstRequest,
  type VerifierSandboxResult,
} from '../engine/hallucinationCompare';
import type { BriefAnalysis } from '../engine/types';

interface HallucinationProofTabProps {
  analysis: BriefAnalysis;
}

export function HallucinationProofTab({ analysis }: HallucinationProofTabProps) {
  const comparison = useMemo(() => buildHallucinationComparison(analysis), [analysis]);

  const [sandboxClaim, setSandboxClaim] = useState('');
  const [sandboxResult, setSandboxResult] = useState<VerifierSandboxResult | null>(null);

  useEffect(() => {
    setSandboxClaim('');
    setSandboxResult(null);
  }, [analysis.id]);

  const firstConfirmedQuote =
    analysis.briefFields.find((f) => f.status === 'confirmed' && f.sourceQuote)?.sourceQuote ??
    analysis.originalRequest.split(/\s+/).slice(0, 2).join(' ');

  const quickPresets = [
    {
      label: 'Try fake scope',
      text: '5 custom pages with Stripe checkout',
    },
    {
      label: 'Try fake budget',
      text: '$3,000 budget and 2-week launch',
    },
    {
      label: `Try exact quote (“${firstConfirmedQuote.slice(0, 20)}”)`,
      text: firstConfirmedQuote,
    },
  ];

  const handleTestClaim = (overrideText?: string) => {
    const query = overrideText ?? sandboxClaim;
    if (overrideText !== undefined) {
      setSandboxClaim(overrideText);
    }
    if (!query.trim()) {
      setSandboxResult(null);
      return;
    }
    setSandboxResult(testClaimAgainstRequest(analysis.originalRequest, query));
  };

  return (
    <div className="space-y-4">
      {/* Live Verifier Sandbox */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-semibold text-[var(--ink-primary)]">Test any claim</h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Type any guess or exact phrase to verify whether the client actually wrote it.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--status-ok)] whitespace-nowrap">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            0% guessed
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleTestClaim();
          }}
          className="mt-3 flex flex-col gap-2 sm:flex-row"
        >
          <label htmlFor="verifier-sandbox-input" className="sr-only">
            Test a claim against the client message
          </label>
          <input
            id="verifier-sandbox-input"
            type="text"
            value={sandboxClaim}
            onChange={(e) => setSandboxClaim(e.target.value)}
            placeholder='Try a guess (e.g. "5 pages and $2,000") or exact quote…'
            className="min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!sandboxClaim.trim()}
            className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Check
          </button>
        </form>

        {/* Quick 1-click test buttons */}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-[var(--ink-muted)]">
          <span>Try quickly:</span>
          {quickPresets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => handleTestClaim(preset.text)}
              className="font-medium text-[var(--ink-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--ink-primary)] hover:decoration-[var(--accent)]"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Instant Sandbox Verdict */}
        {sandboxResult && (
          <div
            data-testid="verifier-sandbox-result"
            className={`mt-3.5 rounded-lg border px-3.5 py-3 text-xs ${
              sandboxResult.verified
                ? 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--ink-primary)]'
                : 'border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] text-[var(--ink-primary)]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {sandboxResult.verified ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-ok)]"
                  aria-hidden="true"
                />
              ) : (
                <ShieldAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-risk)]"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{sandboxResult.verdictTitle}</p>
                <p className="mt-1 leading-relaxed text-[var(--ink-secondary)]">
                  {sandboxResult.verdictDetail}
                </p>
                {sandboxResult.verified && sandboxResult.span && (
                  <p className="mt-1.5 font-mono text-[11px] text-[var(--status-ok)]">
                    Found in message: &ldquo;{sandboxResult.span.quote}&rdquo;
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Side-by-Side Comparison */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
          <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
            Normal AI vs. BriefReady
          </h3>
          <div className="flex items-center gap-2.5 font-mono text-[11px] tabular-nums">
            <span className="text-[var(--status-risk)]">
              {comparison.typicalAIFabricatedCount} guessed
            </span>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <span className="font-semibold text-[var(--status-ok)]">
              {comparison.briefReadyBlockedCount} blocked
            </span>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-hairline)]">
          {comparison.claims.map((row) => {
            const wasFabricated = row.briefReadyStatus === 'to_be_confirmed';

            return (
              <div key={row.id} className="grid grid-cols-1 gap-3 px-4 py-3.5">
                {/* Typical Single-Prompt AI */}
                <div>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {row.dimensionLabel}
                    </span>
                    <span aria-hidden="true" className="text-[var(--border-strong)]">
                      ·
                    </span>
                    {wasFabricated ? (
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--status-risk)]">
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                        Normal AI guesses this
                      </span>
                    ) : (
                      <span className="text-[var(--ink-muted)]">Said by client</span>
                    )}
                  </div>
                  <p
                    className={`mt-1 text-xs leading-relaxed ${
                      wasFabricated
                        ? 'text-[var(--status-risk)] line-through opacity-90'
                        : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    {row.typicalAIClaim}
                  </p>
                  {wasFabricated && (
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-muted)]">
                      Risk: {row.reworkRisk}
                    </p>
                  )}
                </div>

                {/* BriefReady Gatekeeper */}
                <div className="border-t border-[var(--border-hairline)] pt-2.5">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-medium text-[var(--ink-muted)]">BriefReady</span>
                    <span aria-hidden="true" className="text-[var(--border-strong)]">
                      ·
                    </span>
                    <span className="font-semibold text-[var(--status-ok)]">
                      {wasFabricated ? 'Blocked & kept safe' : 'Confirmed fact'}
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-xs leading-relaxed ${
                      wasFabricated
                        ? 'font-mono text-[var(--ink-secondary)]'
                        : 'font-medium text-[var(--ink-primary)]'
                    }`}
                  >
                    {row.briefReadyValue}
                  </p>
                  {!wasFabricated && row.verifiedSpan && (
                    <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                      Found in message: &ldquo;{row.verifiedSpan.quote}&rdquo;
                    </p>
                  )}
                  {wasFabricated && (
                    <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                      Not in client&apos;s message — turned into a question instead.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
