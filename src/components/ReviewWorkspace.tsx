import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CircleDashed,
  MessageSquarePlus,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { gradeBrief } from '../engine/grader';
import type {
  AuditItem,
  BriefAnalysis,
  BriefDimensionKey,
  DomainLensOption,
  SolveProgressEvent,
} from '../engine/types';
import { BriefChecklistTab } from './BriefChecklistTab';
import { ClientSignOffModal } from './ClientSignOffModal';
import { CompactFindingsRail } from './CompactFindingsRail';
import { HallucinationProofTab } from './HallucinationProofTab';
import { PinnedRequestPane } from './PinnedRequestPane';
import { QuestionsTab } from './QuestionsTab';

export type ReviewTab = 'audit' | 'questions' | 'proof';

interface ReviewWorkspaceProps {
  activeDraft: BriefAnalysis;
  activeAuditId: string | null;
  onSelectAuditId: (auditId: string | null) => void;
  focusedDimension: BriefDimensionKey | null;
  onFocusDimension: (key: BriefDimensionKey | null) => void;
  isAnalyzing: boolean;
  isReconcilingReply: boolean;
  replyNotice: string | null;
  onDismissReplyNotice: () => void;
  lastSolveEvent: SolveProgressEvent | null;
  onDismissSolveEvent: () => void;
  autoOpenReplyDrawerNonce: number;
  onBackToReviews: () => void;
  onUpdateTitle: (title: string) => void;
  onDomainLensChange: (lens: DomainLensOption) => void;
  onReanalyzeRequest: (
    updatedText: string,
    lens?: DomainLensOption,
    forceMode?: 'hybrid' | 'offline_ml',
  ) => void;
  onReconcileReply: (replyText: string, mode?: 'hybrid' | 'offline_ml') => Promise<boolean>;
  onUpdateBriefField: (
    key: BriefDimensionKey,
    value: string,
    options?: { questionAsked?: string },
  ) => void;
  onResolveVagueItem: (
    auditItemId: string,
    clarification: string,
    options?: { questionAsked?: string },
  ) => void;
  onResolveTension: (
    tensionId: string,
    resolution: string,
    options?: { questionAsked?: string },
  ) => void;
  onToggleQuestion: (id: string) => void;
  onSetAllQuestionsIncluded: (included: boolean) => void;
  onUpdateQuestionText: (id: string, text: string) => void;
  onAddQuestion: (text: string, priority: 'quote_blocker' | 'execution_detail') => void;
  onDeleteQuestion: (id: string) => void;
  onToggleDeliverable: (id: string) => void;
  onUpdateDeliverableText: (id: string, text: string) => void;
  onAddDeliverable: (text: string, status: 'confirmed' | 'to_be_confirmed') => void;
  onDeleteDeliverable: (id: string) => void;
}

const SHORT_DIM_NAMES: Record<BriefDimensionKey, string> = {
  deliverable: 'Project',
  pages_scope: 'Pages',
  core_features: 'Features',
  content_owner: 'Content',
  target_deadline: 'Deadline',
  definition_of_done: 'Handover',
};

export function ReviewWorkspace({
  activeDraft,
  activeAuditId,
  onSelectAuditId,
  focusedDimension,
  onFocusDimension,
  isAnalyzing,
  isReconcilingReply,
  replyNotice,
  onDismissReplyNotice,
  lastSolveEvent,
  onDismissSolveEvent,
  autoOpenReplyDrawerNonce,
  onBackToReviews,
  onUpdateTitle,
  onDomainLensChange,
  onReanalyzeRequest,
  onReconcileReply,
  onUpdateBriefField,
  onResolveVagueItem,
  onResolveTension,
  onToggleQuestion,
  onSetAllQuestionsIncluded,
  onUpdateQuestionText,
  onAddQuestion,
  onDeleteQuestion,
  onToggleDeliverable,
  onUpdateDeliverableText,
  onAddDeliverable,
  onDeleteDeliverable,
}: ReviewWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<ReviewTab>('audit');
  const [showReplyDrawer, setShowReplyDrawer] = useState(false);
  const [showHeaderSignOffModal, setShowHeaderSignOffModal] = useState(false);
  const [autoDraftReplyNonce, setAutoDraftReplyNonce] = useState(0);
  const [jumpRequest, setJumpRequest] = useState<{ auditId: string; nonce: number } | null>(() =>
    activeAuditId ? { auditId: activeAuditId, nonce: Date.now() } : null,
  );

  // Sync external auto-open reply drawer requests
  useEffect(() => {
    if (autoOpenReplyDrawerNonce > 0) {
      setShowReplyDrawer(true);
    }
  }, [autoOpenReplyDrawerNonce]);

  const grade = gradeBrief(activeDraft);
  const openCount =
    activeDraft.tensions.length +
    activeDraft.auditItems.filter((i) => i.status !== 'confirmed').length;
  const activeQuestionsCount = activeDraft.questions.filter((q) => q.included).length;

  const handleJumpToAuditItem = (auditId: string) => {
    setActiveTab('audit');
    onSelectAuditId(auditId);
    setJumpRequest({ auditId, nonce: Date.now() });
  };

  const handleSelectAuditItem = (item: AuditItem) => {
    onSelectAuditId(item.id);
    const el = document.getElementById(`request-span-${item.id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleOpenAiClientReply = () => {
    setActiveTab('questions');
    setAutoDraftReplyNonce((n) => n + 1);
    window.setTimeout(() => {
      document
        .querySelector('[data-testid="ai-client-reply-panel"]')
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleOpenReplySection = () => {
    setShowReplyDrawer(true);
    window.setTimeout(() => {
      document
        .getElementById('workspace-brief-checklist')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleJumpToDimension = (dimKey: BriefDimensionKey) => {
    const missingItem = activeDraft.auditItems.find(
      (i) => i.dimensionKey === dimKey && i.status === 'missing',
    );
    if (missingItem) {
      handleJumpToAuditItem(missingItem.id);
      return;
    }
    const anyItem = activeDraft.auditItems.find((i) => i.dimensionKey === dimKey);
    if (anyItem) {
      handleJumpToAuditItem(anyItem.id);
      return;
    }
    // Fallback if field has no audit item: jump straight to its editable row in BriefChecklistTab
    onFocusDimension(dimKey);
  };

  const gradeBadgeStyle =
    grade.letter === 'A' || grade.letter === 'B'
      ? 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
      : grade.letter === 'C'
        ? 'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
        : 'border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] text-[var(--status-risk)]';

  const verdictTone =
    grade.letter === 'A' || grade.letter === 'B'
      ? 'text-[var(--status-ok)]'
      : grade.letter === 'C'
        ? 'text-[var(--status-warn)]'
        : 'text-[var(--status-risk)]';

  return (
    <motion.div
      initial={{ opacity: 0, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto w-full max-w-[1280px] px-4 pt-5 pb-14 sm:px-6"
    >
      {/* Top Command Ribbon */}
      <div className="flex flex-col gap-3.5 border-b border-[var(--border-hairline)] pb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 no-print">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center sm:gap-3.5">
          {/* Tabular Grade & Readiness Readout */}
          <div
            data-testid="workspace-grade-readout"
            className={`flex h-11 min-w-[3.25rem] shrink-0 flex-col items-center justify-center rounded-lg border px-2 font-mono ${gradeBadgeStyle}`}
          >
            <span className="text-sm font-bold leading-none">{grade.letter}</span>
            <span className="mt-1 text-[10px] leading-none tabular-nums opacity-90">
              {grade.score}%
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-muted)]">
              <button
                type="button"
                onClick={onBackToReviews}
                className="inline-flex items-center gap-1 font-medium transition-colors hover:text-[var(--ink-primary)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Desk
              </button>
              <span aria-hidden="true">/</span>
              <span>{activeDraft.effectiveDomain}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${verdictTone}`}>{grade.verdict}</span>
            </div>

            <h1 className="mt-0.5 line-clamp-2 font-display text-lg font-bold tracking-[-0.02em] text-[var(--ink-primary)] sm:truncate sm:text-2xl">
              {activeDraft.title}
            </h1>
          </div>
        </div>

        {/* Right Primary Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={activeDraft.readiness.confirmedCount >= activeDraft.readiness.totalDimensions}
            onClick={handleOpenReplySection}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
            {activeDraft.readiness.confirmedCount >= activeDraft.readiness.totalDimensions
              ? 'All 6 clear'
              : 'Paste reply'}
          </button>

          {grade.score < 100 ? (
            <button
              type="button"
              data-testid="open-ai-reply-btn"
              onClick={handleOpenAiClientReply}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              AI Client Reply
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowHeaderSignOffModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--status-ok-solid)] px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              Sign-off sheet
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <AnimatePresence>
        {showHeaderSignOffModal && (
          <ClientSignOffModal
            key="header-client-signoff-modal"
            analysis={activeDraft}
            onClose={() => setShowHeaderSignOffModal(false)}
          />
        )}
      </AnimatePresence>

      {/* Signature Interactive 6-Slot Precision Scope Ruler */}
      <div
        aria-label="Six core scope essentials"
        data-testid="workspace-scope-ruler"
        className="mt-4 grid grid-cols-2 divide-x divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] sm:grid-cols-6 sm:divide-y-0 no-print"
      >
        {activeDraft.briefFields.map((field) => {
          const isConfirmed = field.status === 'confirmed';
          return (
            <button
              key={field.key}
              type="button"
              onClick={() => handleJumpToDimension(field.key)}
              className={`group flex flex-col justify-between px-3.5 py-2.5 text-left transition-colors ${
                isConfirmed
                  ? 'bg-[var(--status-ok-bg)] hover:bg-[var(--status-ok-bg)]'
                  : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <div
                className={`h-[3px] w-full rounded-[1px] ${
                  isConfirmed ? 'bg-[var(--status-ok)]' : 'bg-[var(--border-hairline)]'
                }`}
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                    {SHORT_DIM_NAMES[field.key]}
                  </p>
                  <p
                    className={`truncate font-mono text-[10px] uppercase tracking-wider ${
                      isConfirmed ? 'text-[var(--status-ok)]' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {isConfirmed ? 'Clear' : 'Missing'}
                  </p>
                </div>
                {isConfirmed ? (
                  <Check
                    className="h-3.5 w-3.5 shrink-0 text-[var(--status-ok)]"
                    aria-hidden="true"
                  />
                ) : (
                  <CircleDashed
                    className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] opacity-65 transition-opacity group-hover:opacity-100"
                    aria-hidden="true"
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Live Solve Delta Notification */}
      <AnimatePresence>
        {lastSolveEvent && lastSolveEvent.draftId === activeDraft.id && (
          <motion.div
            key={lastSolveEvent.id}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            data-testid="solve-progress-banner"
            className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-4 py-2.5 text-xs text-[var(--ink-primary)] no-print"
          >
            <div className="flex flex-wrap items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-ok)]" />
              <span className="font-semibold">{lastSolveEvent.label} saved:</span>
              <span className="max-w-md truncate text-[var(--ink-secondary)]">
                {lastSolveEvent.answer}
              </span>
              <span className="font-mono font-semibold text-[var(--status-ok)] tabular-nums">
                {lastSolveEvent.beforeLetter} ({lastSolveEvent.beforeScore}%) →{' '}
                {lastSolveEvent.afterLetter} ({lastSolveEvent.afterScore}%)
                {lastSolveEvent.afterScore > lastSolveEvent.beforeScore
                  ? ` (+${lastSolveEvent.afterScore - lastSolveEvent.beforeScore}%)`
                  : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={onDismissSolveEvent}
              aria-label="Dismiss progress update"
              className="rounded p-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ASYMMETRIC 60 / 40 ARCHITECTURAL SPLIT DESK */}
      <div className="mt-5 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* SPACIOUS ~60% LEFT COLUMN: Transcript + Live 2×3 Spec Sheet + Sign-Off */}
        <div data-testid="left-message-pane" className="min-w-0 space-y-6 lg:col-span-7">
          <PinnedRequestPane
            analysis={activeDraft}
            activeAuditId={activeAuditId}
            onSelectSpanFromRequest={handleJumpToAuditItem}
            onSelectDimension={handleJumpToDimension}
            isReanalyzing={isAnalyzing}
            onChangeDomainLens={onDomainLensChange}
            onReanalyzeRequest={onReanalyzeRequest}
          />

          <section id="workspace-brief-checklist" className="scroll-mt-20">
            <BriefChecklistTab
              analysis={activeDraft}
              focusedDimension={focusedDimension}
              onClearFocusedDimension={() => onFocusDimension(null)}
              showReplyDrawer={showReplyDrawer}
              onToggleReplyDrawer={setShowReplyDrawer}
              isReconcilingReply={isReconcilingReply}
              replyError={null}
              replyNotice={replyNotice}
              onDismissReplyNotice={onDismissReplyNotice}
              onReconcileReply={onReconcileReply}
              onUpdateBriefTitle={onUpdateTitle}
              onUpdateBriefField={(key, value) => onUpdateBriefField(key, value)}
              onToggleDeliverable={onToggleDeliverable}
              onUpdateDeliverableText={onUpdateDeliverableText}
              onAddDeliverable={onAddDeliverable}
              onDeleteDeliverable={onDeleteDeliverable}
            />
          </section>
        </div>

        {/* COMPACT STICKY ~40% RIGHT COLUMN: Action Workbench */}
        <aside
          data-testid="right-scroll-pane"
          aria-label="Action workbench"
          className="min-w-0 lg:sticky lg:top-[72px] lg:col-span-5 lg:max-h-[calc(100vh-88px)] lg:overflow-y-auto lg:pr-1 pane-scroll no-print"
        >
          {/* Crisp Underline Workbench Tab Bar */}
          <div
            role="tablist"
            aria-label="Workbench mode"
            className="mb-4 flex items-center gap-1 border-b border-[var(--border-hairline)]"
          >
            {(
              [
                { id: 'audit' as ReviewTab, label: 'To fix', count: openCount },
                { id: 'questions' as ReviewTab, label: 'AI Reply', count: activeQuestionsCount },
                { id: 'proof' as ReviewTab, label: 'Audit Proof' },
              ]
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative -mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    selected
                      ? 'border-[var(--accent)] text-[var(--ink-primary)]'
                      : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        selected ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {activeTab === 'audit' && (
            <CompactFindingsRail
              analysis={activeDraft}
              jumpRequest={jumpRequest}
              onSelectAuditItem={handleSelectAuditItem}
              onQuickConfirmDimension={(key, value, questionAsked) =>
                onUpdateBriefField(key, value, { questionAsked })
              }
              onResolveVagueItem={(auditItemId, clarification, questionAsked) =>
                onResolveVagueItem(auditItemId, clarification, { questionAsked })
              }
              onResolveTension={(tensionId, _dimKey, resolution, questionAsked) =>
                onResolveTension(tensionId, resolution, { questionAsked })
              }
            />
          )}

          {activeTab === 'questions' && (
            <QuestionsTab
              analysis={activeDraft}
              autoDraftNonce={autoDraftReplyNonce}
              onToggleQuestion={onToggleQuestion}
              onSetAllQuestionsIncluded={onSetAllQuestionsIncluded}
              onUpdateQuestionText={onUpdateQuestionText}
              onAddQuestion={onAddQuestion}
              onDeleteQuestion={onDeleteQuestion}
            />
          )}

          {activeTab === 'proof' && <HallucinationProofTab analysis={activeDraft} />}
        </aside>
      </div>
    </motion.div>
  );
}
