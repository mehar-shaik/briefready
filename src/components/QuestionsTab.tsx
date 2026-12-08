import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit3,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  buildReplyContextPayload,
  buildStructuredClientReply,
  type AutomatedReplyResult,
  type AutomatedReplyTone,
} from '../engine/clientReplyDraft';
import { gradeBrief } from '../engine/grader';
import type { BriefAnalysis, ClientQuestion } from '../engine/types';
import { postJsonWithRetry } from '../utils/apiClient';
import { copyToClipboard } from '../utils/storage';

interface QuestionsTabProps {
  analysis: BriefAnalysis;
  autoDraftNonce?: number;
  onToggleQuestion: (id: string) => void;
  onSetAllQuestionsIncluded: (included: boolean) => void;
  onUpdateQuestionText: (id: string, text: string) => void;
  onAddQuestion: (text: string, priority: 'quote_blocker' | 'execution_detail') => void;
  onDeleteQuestion: (id: string) => void;
}

const TONE_OPTIONS: Array<{ id: AutomatedReplyTone; label: string }> = [
  { id: 'email', label: 'Email' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'concise', label: 'Short' },
];

export function QuestionsTab({
  analysis,
  autoDraftNonce = 0,
  onToggleQuestion,
  onSetAllQuestionsIncluded,
  onUpdateQuestionText,
  onAddQuestion,
  onDeleteQuestion,
}: QuestionsTabProps) {
  const [tone, setTone] = useState<AutomatedReplyTone>('email');
  const [copied, setCopied] = useState(false);
  const [isDraftingAi, setIsDraftingAi] = useState(false);
  const [aiStatusNote, setAiStatusNote] = useState<string | null>(null);
  const [customDraft, setCustomDraft] = useState<{
    subject: string;
    message: string;
    source: 'ai' | 'edited';
  } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [newQuestionText, setNewQuestionText] = useState('');
  const [newPriority, setNewPriority] = useState<'quote_blocker' | 'execution_detail'>(
    'quote_blocker',
  );

  const draftReqSeqRef = useRef(0);
  const lastHandledAutoNonceRef = useRef(0);

  const grade = useMemo(() => gradeBrief(analysis), [analysis]);
  const structuredReply = useMemo(
    () => buildStructuredClientReply(analysis, tone),
    [analysis, tone],
  );

  const isFullyReady =
    grade.score >= 100 &&
    structuredReply.missingCount === 0 &&
    structuredReply.vagueCount === 0 &&
    structuredReply.clashCount === 0;

  // Fingerprint of the analysis scope state so saving new answers refreshes the draft cleanly
  const scopeFingerprint = useMemo(
    () =>
      [
        analysis.id,
        grade.score,
        structuredReply.missingCount,
        structuredReply.vagueCount,
        structuredReply.clashCount,
        analysis.questions.filter((q) => q.included).length,
        tone,
      ].join('|'),
    [
      analysis.id,
      grade.score,
      structuredReply.missingCount,
      structuredReply.vagueCount,
      structuredReply.clashCount,
      analysis.questions,
      tone,
    ],
  );

  // Reset AI override when the brief, scope counts, or tone changes
  useEffect(() => {
    setCustomDraft(null);
    setAiStatusNote(null);
  }, [scopeFingerprint]);

  const activeSubject = customDraft?.subject ?? structuredReply.subject ?? '';
  const activeMessage = customDraft?.message ?? structuredReply.message;

  const generateWithAi = useCallback(
    async (targetTone: AutomatedReplyTone = tone) => {
      if (isFullyReady) return;
      const reqSeq = ++draftReqSeqRef.current;
      setIsDraftingAi(true);
      setAiStatusNote(null);

      try {
        const payload = buildReplyContextPayload(analysis, targetTone);
        const { res, data, isJson } = await postJsonWithRetry<
          AutomatedReplyResult & { error?: string }
        >('/api/draft-client-reply', payload, { maxAttempts: 2, timeoutMs: 25_000 });

        if (draftReqSeqRef.current !== reqSeq) return;

        if (res.ok && isJson && typeof data.message === 'string' && data.message.trim().length > 0) {
          setCustomDraft({
            subject: data.subject ?? structuredReply.subject ?? '',
            message: data.message.trim(),
            source: 'ai',
          });
          setAiStatusNote(
            data.engineUsed === 'groq'
              ? 'Drafted by AI — covers every missing & vague point'
              : 'Organized reply ready — edit any line before sending',
          );
        } else {
          setAiStatusNote('Organized reply ready — edit any line before sending');
        }
      } catch {
        if (draftReqSeqRef.current !== reqSeq) return;
        setAiStatusNote('Organized reply ready — edit any line before sending');
      } finally {
        if (draftReqSeqRef.current === reqSeq) {
          setIsDraftingAi(false);
        }
      }
    },
    [analysis, isFullyReady, structuredReply.subject, tone],
  );

  // Auto-trigger Groq AI reply generation when opened via the top "AI Client Reply" button
  useEffect(() => {
    if (autoDraftNonce > 0 && autoDraftNonce !== lastHandledAutoNonceRef.current && !isFullyReady) {
      lastHandledAutoNonceRef.current = autoDraftNonce;
      void generateWithAi(tone);
    }
  }, [autoDraftNonce, generateWithAi, isFullyReady, tone]);

  const handleCopyMessage = async () => {
    const fullText =
      tone === 'email' && activeSubject.trim()
        ? `Subject: ${activeSubject.trim()}\n\n${activeMessage}`
        : activeMessage;
    const ok = await copyToClipboard(fullText);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const blockers = analysis.questions.filter((q) => q.priority === 'quote_blocker');
  const details = analysis.questions.filter((q) => q.priority === 'execution_detail');
  const includedCount = analysis.questions.filter((q) => q.included).length;

  const coverageParts: string[] = [];
  if (structuredReply.missingCount > 0) {
    coverageParts.push(`${structuredReply.missingCount} missing`);
  }
  if (structuredReply.vagueCount > 0) {
    coverageParts.push(`${structuredReply.vagueCount} vague`);
  }
  if (structuredReply.clashCount > 0) {
    coverageParts.push(
      `${structuredReply.clashCount} ${structuredReply.clashCount === 1 ? 'clash' : 'clashes'}`,
    );
  }

  const renderQuestionList = (list: ClientQuestion[], emptyText: string) => {
    if (list.length === 0) {
      return <p className="px-4 py-4 text-xs text-[var(--ink-muted)]">{emptyText}</p>;
    }

    return (
      <ul className="divide-y divide-[var(--border-hairline)]">
        {list.map((q) => {
          const isEditing = editingId === q.id;
          return (
            <li
              key={q.id}
              className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-surface-hover)]"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <input
                  type="checkbox"
                  checked={q.included}
                  onChange={() => onToggleQuestion(q.id)}
                  aria-label={`Include question: ${q.question}`}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                />
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editDraft.trim()) {
                            onUpdateQuestionText(q.id, editDraft.trim());
                            setEditingId(null);
                          }
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        aria-label="Edit client question"
                        className="w-full rounded-lg border border-[var(--accent)] bg-[var(--bg-inset)] px-2.5 py-1 text-xs text-[var(--ink-primary)] focus:outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (editDraft.trim()) onUpdateQuestionText(q.id, editDraft.trim());
                          setEditingId(null);
                        }}
                        className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <>
                      <p
                        className={`text-[13px] leading-relaxed ${
                          q.included
                            ? 'font-medium text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] line-through'
                        }`}
                      >
                        {q.question}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
                        Why ask: {q.rationale}
                      </p>
                    </>
                  )}
                </div>
              </div>

              {!isEditing && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(q.id);
                      setEditDraft(q.question);
                    }}
                    aria-label={`Edit question: ${q.question}`}
                    className="rounded-md p-1.5 text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-inset)] hover:text-[var(--ink-primary)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteQuestion(q.id)}
                    aria-label={`Delete question: ${q.question}`}
                    className="rounded-md p-1.5 text-[var(--ink-muted)] transition-colors hover:bg-[var(--status-risk-bg)] hover:text-[var(--status-risk)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div className="space-y-4">
      {/* AI Automated Client Reply Composer */}
      <div
        data-testid="ai-client-reply-panel"
        className="overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)]"
      >
        <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[var(--border-hairline)] px-4 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <h3 className="text-xs font-bold text-[var(--ink-primary)]">
                AI Automated Client Reply
              </h3>
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                  isFullyReady
                    ? 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                    : 'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
                }`}
              >
                {grade.score}% ready
              </span>
            </div>
            <p className="mt-1 text-[11.5px] text-[var(--ink-muted)]">
              {isFullyReady ? (
                <span className="inline-flex items-center gap-1 font-medium text-[var(--status-ok)]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  100% clear — ready-to-proceed confirmation reply
                </span>
              ) : (
                <>
                  Covers{' '}
                  <span className="font-mono font-medium text-[var(--ink-secondary)] tabular-nums">
                    {coverageParts.join(' · ') || 'remaining clarifications'}
                  </span>{' '}
                  in one organized message
                </>
              )}
            </p>
          </div>

          <div
            className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-0.5"
            role="group"
            aria-label="Select reply format"
          >
            {TONE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTone(opt.id)}
                className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tone === opt.id
                    ? 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'border border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3 p-4">
          {tone === 'email' && (
            <div>
              <label
                htmlFor="ai-reply-subject"
                className="block text-[11px] font-semibold text-[var(--ink-muted)]"
              >
                Subject
              </label>
              <input
                id="ai-reply-subject"
                type="text"
                value={activeSubject}
                onChange={(e) =>
                  setCustomDraft({
                    subject: e.target.value,
                    message: activeMessage,
                    source: 'edited',
                  })
                }
                className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="ai-client-reply-textarea" className="sr-only">
              Automated client reply draft
            </label>
            <textarea
              id="ai-client-reply-textarea"
              data-testid="ai-client-reply-textarea"
              value={activeMessage}
              onChange={(e) =>
                setCustomDraft({
                  subject: activeSubject,
                  message: e.target.value,
                  source: 'edited',
                })
              }
              rows={isFullyReady ? 5 : 11}
              className="w-full resize-y rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-3.5 font-sans text-xs leading-relaxed text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none pane-scroll"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {!isFullyReady && (
                <button
                  type="button"
                  disabled={isDraftingAi}
                  data-testid="generate-ai-reply-btn"
                  onClick={() => void generateWithAi(tone)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-55 whitespace-nowrap shrink-0"
                >
                  {isDraftingAi ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" aria-hidden="true" />
                      Drafting with AI…
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                      {customDraft?.source === 'ai' ? 'Regenerate with AI' : 'Draft with AI'}
                    </>
                  )}
                </button>
              )}

              {customDraft && !isDraftingAi && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomDraft(null);
                    setAiStatusNote(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-inset)] hover:text-[var(--ink-primary)] whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Reset
                </button>
              )}
            </div>

            <button
              type="button"
              data-testid="copy-ai-reply-btn"
              onClick={handleCopyMessage}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Copied reply
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy reply
                </>
              )}
            </button>
          </div>

          {aiStatusNote && (
            <p
              data-testid="ai-reply-status"
              className="text-[11px] font-medium text-[var(--status-ok)]"
            >
              {aiStatusNote}
            </p>
          )}
        </div>
      </div>

      {/* Ask Before Quoting */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
          <h3 className="text-xs font-semibold text-[var(--ink-primary)]">Ask before quoting</h3>
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
              {blockers.filter((q) => q.included).length} selected
            </span>
            {analysis.questions.length > 0 && (
              <button
                type="button"
                onClick={() => onSetAllQuestionsIncluded(includedCount < analysis.questions.length)}
                className="text-xs font-medium text-[var(--accent)] hover:text-[var(--accent-hover)]"
              >
                {includedCount < analysis.questions.length ? 'Select all' : 'Clear all'}
              </button>
            )}
          </div>
        </div>
        {renderQuestionList(
          blockers,
          'Nothing blocking your quote — you have enough to price this.',
        )}
      </div>

      {/* Ask Before Starting */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
          <h3 className="text-xs font-semibold text-[var(--ink-primary)]">Ask before starting</h3>
          <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
            {details.filter((q) => q.included).length} selected
          </span>
        </div>
        {renderQuestionList(details, 'No extra questions needed before starting.')}

        {/* Add Custom Question */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newQuestionText.trim()) return;
            onAddQuestion(newQuestionText.trim(), newPriority);
            setNewQuestionText('');
          }}
          className="flex flex-col gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-inset)] px-4 py-3 sm:flex-row sm:items-center"
        >
          <label htmlFor="custom-question-input" className="sr-only">
            Add your own question
          </label>
          <input
            id="custom-question-input"
            type="text"
            value={newQuestionText}
            onChange={(e) => setNewQuestionText(e.target.value)}
            placeholder="Add your own question for the client…"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
          <select
            aria-label="New question priority"
            value={newPriority}
            onChange={(e) =>
              setNewPriority(e.target.value as 'quote_blocker' | 'execution_detail')
            }
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="quote_blocker">Before quoting</option>
            <option value="execution_detail">Before starting</option>
          </select>
          <button
            type="submit"
            disabled={!newQuestionText.trim()}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </button>
        </form>
      </div>
    </div>
  );
}
