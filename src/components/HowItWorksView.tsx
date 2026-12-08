import { ArrowRight } from 'lucide-react';
import { CORE_BRIEF_DIMENSIONS } from '../engine/types';

interface HowItWorksViewProps {
  onStartNewReview: () => void;
  onOpenMeasuredResults: () => void;
}

export function HowItWorksView({
  onStartNewReview,
  onOpenMeasuredResults,
}: HowItWorksViewProps) {
  return (
    <article className="mx-auto w-full max-w-[880px] px-4 py-9 sm:px-6 md:py-12">
      <header className="border-b border-[var(--border-hairline)] pb-7">
        <h1 className="font-display text-3xl font-bold tracking-[-0.025em] text-[var(--ink-primary)] sm:text-4xl">
          How BriefReady works
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--ink-secondary)]">
          Normal chatbots guess page counts and deadlines the client never agreed to. BriefReady
          only confirms what the client actually wrote and keeps everything else{' '}
          <strong className="font-semibold text-[var(--ink-primary)]">To be confirmed</strong>.
        </p>
      </header>

      {/* Four Simple Steps */}
      <section className="mt-9">
        <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
          Four quick steps
        </h2>
        <div className="mt-4 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {[
            {
              step: '01',
              title: 'Spots vague words',
              body: 'Highlights unclear words like “modern”, “smooth”, or “quick asf”, catches unrealistic deadlines, and optionally hides emails and phone numbers right in your browser.',
            },
            {
              step: '02',
              title: 'Pulls out clear facts',
              body: 'Extracts only concrete details the client actually stated — like page counts, features, ready assets, or real dates — tied to their exact words.',
            },
            {
              step: '03',
              title: 'Writes short questions',
              body: 'Checks the 6 essentials you need before quoting and drafts a short, friendly WhatsApp or email message for whatever is still missing.',
            },
            {
              step: '04',
              title: 'Verifies every quote',
              body: 'Double-checks that every confirmed fact appears verbatim in the client’s message. Anything that cannot be proven stays marked To be confirmed.',
            },
          ].map((item) => (
            <div key={item.step} className="grid grid-cols-1 gap-2 p-5 sm:grid-cols-12 sm:gap-6">
              <div className="sm:col-span-4">
                <p className="font-mono text-xs text-[var(--ink-muted)]">Step {item.step}</p>
                <h3 className="mt-0.5 text-sm font-semibold text-[var(--ink-primary)]">
                  {item.title}
                </h3>
              </div>
              <p className="text-sm leading-relaxed text-[var(--ink-secondary)] sm:col-span-8">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Simple 100-Point Readiness Score */}
      <section className="mt-10 border-t border-[var(--border-hairline)] pt-9">
        <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
          How readiness is scored
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Every brief is scored out of 100 from three transparent parts:
        </p>

        <div className="mt-4 grid grid-cols-1 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-5">
            <p className="font-mono text-xs font-semibold text-[var(--accent)]">60 points</p>
            <h3 className="mt-1 text-sm font-semibold text-[var(--ink-primary)]">Clear details</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
              10 points for each of the 6 essentials stated by the client or added by you.
            </p>
          </div>
          <div className="p-5">
            <p className="font-mono text-xs font-semibold text-[var(--accent)]">25 points</p>
            <h3 className="mt-1 text-sm font-semibold text-[var(--ink-primary)]">Plain wording</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Full points for concrete requests; lowers when vague words or slang need clarifying.
            </p>
          </div>
          <div className="p-5">
            <p className="font-mono text-xs font-semibold text-[var(--accent)]">15 points</p>
            <h3 className="mt-1 text-sm font-semibold text-[var(--ink-primary)]">
              Realistic scope
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Full points when the work fits the timeline; drops to 0 if a big build is rushed.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
            The 6 essentials checked every time
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CORE_BRIEF_DIMENSIONS.map((dim, index) => (
              <div
                key={dim.key}
                className="text-xs leading-relaxed text-[var(--ink-secondary)]"
              >
                <span className="font-mono text-[var(--ink-muted)]">0{index + 1}</span>{' '}
                <strong className="font-semibold text-[var(--ink-primary)]">{dim.label}</strong> —{' '}
                {dim.description}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Privacy & Control */}
      <section className="mt-10 border-t border-[var(--border-hairline)] pt-9">
        <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
          Private &amp; under your control
        </h2>
        <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">
              Saved only in your browser:
            </strong>{' '}
            No sign-up or external database, and you can clear your saved reviews anytime.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">
              Fast AI + instant local mode:
            </strong>{' '}
            Uses fast AI analysis when available and falls back smoothly to instant local checks.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">You stay in charge:</strong>{' '}
            Edit any detail, question, or deliverable before you quote or share a sign-off sheet.
          </li>
        </ul>

        <div className="mt-7 flex flex-wrap items-center gap-5">
          <button
            type="button"
            onClick={onStartNewReview}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4.5 py-2.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            Check a client message
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpenMeasuredResults}
            className="text-xs font-semibold text-[var(--ink-primary)] underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--accent)]"
          >
            See all 20 tested examples
          </button>
        </div>
      </section>
    </article>
  );
}
