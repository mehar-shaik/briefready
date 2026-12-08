import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  isUntouchedBuiltInSampleDraft,
  normalizeBriefRequestKey,
  upsertBriefDraft,
} from '../engine/draftDedupe';
import {
  applyBriefFieldUpdate,
  applyReplyReconciliation,
  applyTensionResolution,
  applyVagueItemResolution,
} from '../engine/draftMutations';
import { runOfflineBriefEngine, runOfflineReplyReconciliation } from '../engine/offlineEngine';
import { redactPii } from '../engine/piiRedactor';
import { BUILT_IN_SAMPLES } from '../engine/samples';
import type {
  BriefAnalysis,
  BriefDimensionKey,
  DomainLensOption,
  ReplyReconciliationResult,
  SolveProgressEvent,
} from '../engine/types';
import { postJsonWithRetry } from '../utils/apiClient';
import {
  applyScopeKitToAnalysis,
  loadScopeKit,
  saveScopeKit,
  type ScopeKitConfig,
} from '../utils/scopeKit';
import {
  applyThemeToDocument,
  clearWorkspaceStorage,
  loadTheme,
  loadWorkspace,
  saveTheme,
  saveWorkspace,
  type AppTheme,
} from '../utils/storage';
import type { AppPage } from '../components/AppHeader';

export function useBriefWorkspace() {
  const initialWorkspace = useMemo(() => loadWorkspace(), []);
  const [page, setPage] = useState<AppPage>('reviews');
  const [drafts, setDrafts] = useState<BriefAnalysis[]>(initialWorkspace.drafts);
  const [ephemeralDraft, setEphemeralDraft] = useState<BriefAnalysis | null>(null);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(initialWorkspace.activeDraftId);
  const [scopeKit, setScopeKit] = useState<ScopeKitConfig>(() => loadScopeKit());
  const [theme, setTheme] = useState<AppTheme>(() => loadTheme());
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  // New-brief intake form state
  const [inputText, setInputText] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [domainLens, setDomainLens] = useState<DomainLensOption>('Auto');
  const [redactPiiEnabled, setRedactPiiEnabled] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Scope Desk transient state
  const [activeAuditId, setActiveAuditId] = useState<string | null>(null);
  const [focusedDimension, setFocusedDimension] = useState<BriefDimensionKey | null>(null);
  const [isReconcilingReply, setIsReconcilingReply] = useState(false);
  const [replyNotice, setReplyNotice] = useState<string | null>(null);
  const [lastSolveEvent, setLastSolveEvent] = useState<SolveProgressEvent | null>(null);
  const [autoOpenReplyDrawerNonce, setAutoOpenReplyDrawerNonce] = useState<number>(0);
  const [heroPresetTrigger, setHeroPresetTrigger] = useState<{
    text: string;
    nonce: number;
  } | null>(null);

  const activeDraft = useMemo(
    () =>
      drafts.find((d) => d.id === activeDraftId) ??
      (ephemeralDraft && ephemeralDraft.id === activeDraftId ? ephemeralDraft : null),
    [drafts, activeDraftId, ephemeralDraft],
  );

  // Sync theme attribute, class, and color-scheme to <html> and persist
  useEffect(() => {
    applyThemeToDocument(theme);
    saveTheme(theme);
  }, [theme]);

  // Persist workspace drafts
  useEffect(() => {
    saveWorkspace({ drafts, activeDraftId });
  }, [drafts, activeDraftId]);

  // Persist Studio Guardrails
  useEffect(() => {
    saveScopeKit(scopeKit);
  }, [scopeKit]);

  // Global Cmd/Ctrl + K shortcut for Quick Switcher
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: AppTheme = prev === 'dark' ? 'bright' : 'dark';
      applyThemeToDocument(next);
      saveTheme(next);
      return next;
    });
  }, []);

  const navigate = useCallback((nextPage: AppPage) => {
    setPage(nextPage);
    setErrorMessage(null);
    setReplyNotice(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const updateActiveDraft = useCallback(
    (updater: (draft: BriefAnalysis) => BriefAnalysis) => {
      if (ephemeralDraft && ephemeralDraft.id === activeDraftId) {
        const mutated = updater(ephemeralDraft);
        setEphemeralDraft(null);
        setDrafts((prev) => upsertBriefDraft(prev, mutated));
        setActiveDraftId(mutated.id);
        return;
      }

      setDrafts((prev) =>
        prev.map((d) => (d.id === activeDraftId ? updater(d) : d)),
      );
    },
    [activeDraftId, ephemeralDraft],
  );

  const upsertAndOpenDraft = useCallback(
    (
      analysis: BriefAnalysis,
      options?: { focusAuditId?: string; openReplyDrawer?: boolean; ephemeral?: boolean },
    ) => {
      if (options?.ephemeral) {
        setEphemeralDraft(analysis);
      } else {
        setEphemeralDraft(null);
        setDrafts((prev) => upsertBriefDraft(prev, analysis));
      }
      setActiveDraftId(analysis.id);
      setActiveAuditId(options?.focusAuditId ?? null);
      setFocusedDimension(null);
      setReplyNotice(null);
      setErrorMessage(null);
      setLastSolveEvent(null);
      if (options?.openReplyDrawer) {
        setAutoOpenReplyDrawerNonce((n) => n + 1);
      }
      setPage('review');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [],
  );

  const handleAnalyze = useCallback(
    async (mode: 'hybrid' | 'offline_ml') => {
      const trimmed = inputText.trim();
      if (trimmed.length < 3) {
        setErrorMessage('Please paste a client message with at least 3 characters.');
        return;
      }

      setIsAnalyzing(true);
      setErrorMessage(null);
      setReplyNotice(null);

      let requestToAnalyze = trimmed;
      let piiCount = 0;
      if (redactPiiEnabled) {
        const redacted = redactPii(trimmed);
        requestToAnalyze = redacted.redactedText;
        piiCount = redacted.redactionCount;
      }

      try {
        let baseResult: BriefAnalysis;

        if (mode === 'offline_ml') {
          baseResult = runOfflineBriefEngine({
            rawRequest: requestToAnalyze,
            domainLens,
            piiRedacted: redactPiiEnabled && piiCount > 0,
            piiRedactionCount: piiCount,
          });
        } else {
          try {
            const { res, data, isJson } = await postJsonWithRetry<
              BriefAnalysis & { error?: string }
            >('/api/analyze', {
              rawRequest: requestToAnalyze,
              domainLens,
              mode: 'hybrid',
              piiRedacted: redactPiiEnabled && piiCount > 0,
              piiRedactionCount: piiCount,
            });

            if (res.ok && isJson && Array.isArray(data.briefFields)) {
              baseResult = data;
            } else {
              // Seamless fallback to local engine on any server hiccup
              baseResult = runOfflineBriefEngine({
                rawRequest: requestToAnalyze,
                domainLens,
                piiRedacted: redactPiiEnabled && piiCount > 0,
                piiRedactionCount: piiCount,
              });
            }
          } catch {
            // Network unreachable -> run local engine seamlessly so user is never blocked
            baseResult = runOfflineBriefEngine({
              rawRequest: requestToAnalyze,
              domainLens,
              piiRedacted: redactPiiEnabled && piiCount > 0,
              piiRedactionCount: piiCount,
            });
          }
        }

        const enriched = applyScopeKitToAnalysis(
          {
            ...baseResult,
            title: titleInput.trim() || baseResult.title,
          },
          scopeKit,
        );

        upsertAndOpenDraft(enriched);
        setInputText('');
        setTitleInput('');
      } catch {
        setErrorMessage('Something went wrong analyzing that message. Please try again.');
      } finally {
        setIsAnalyzing(false);
      }
    },
    [inputText, titleInput, domainLens, redactPiiEnabled, scopeKit, upsertAndOpenDraft],
  );

  const handleOpenDraft = useCallback(
    (id: string) => {
      const target = drafts.find((d) => d.id === id);
      if (target) {
        const synced = applyScopeKitToAnalysis(target, scopeKit);
        setDrafts((prev) => prev.map((d) => (d.id === id ? synced : d)));
      }
      setEphemeralDraft(null);
      setActiveDraftId(id);
      setActiveAuditId(null);
      setFocusedDimension(null);
      setReplyNotice(null);
      setErrorMessage(null);
      setLastSolveEvent(null);
      setPage('review');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [drafts, scopeKit],
  );

  const handleOpenSampleReview = useCallback(
    (
      sampleAnalysis: BriefAnalysis,
      options?: { openReplyDrawer?: boolean; resetSample?: boolean; focusAuditId?: string },
    ) => {
      const sampleKey = normalizeBriefRequestKey(sampleAnalysis.originalRequest);
      const existing = drafts.find(
        (d) =>
          d.id === sampleAnalysis.id ||
          normalizeBriefRequestKey(d.originalRequest) === sampleKey,
      );

      if (existing && !options?.resetSample) {
        const enrichedExisting = applyScopeKitToAnalysis(existing, scopeKit);
        upsertAndOpenDraft(enrichedExisting, options);
        return;
      }

      const freshSample: BriefAnalysis = applyScopeKitToAnalysis(
        {
          ...sampleAnalysis,
          updatedAt: new Date().toISOString(),
        },
        scopeKit,
      );

      const keepEphemeral = isUntouchedBuiltInSampleDraft(freshSample);
      upsertAndOpenDraft(freshSample, { ...options, ephemeral: keepEphemeral });
    },
    [drafts, scopeKit, upsertAndOpenDraft],
  );

  const handleStartNewReview = useCallback((prefillSampleId?: string) => {
    setErrorMessage(null);
    setReplyNotice(null);
    if (prefillSampleId) {
      const sample = BUILT_IN_SAMPLES.find((s) => s.id === prefillSampleId);
      if (sample) {
        setInputText(sample.text);
        setTitleInput(sample.label);
        setDomainLens(sample.domainHint);
      }
    }
    setPage('new');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleLoadTextIntoNewReview = useCallback((requestText: string) => {
    setErrorMessage(null);
    setReplyNotice(null);
    setInputText(requestText);
    setTitleInput('');
    setDomainLens('Auto');
    setPage('new');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleDeleteDraft = useCallback(
    (id: string) => {
      const next = drafts.filter((d) => d.id !== id);
      setDrafts(next);
      if (activeDraftId === id) {
        setActiveDraftId(next[0]?.id ?? null);
        if (page === 'review') {
          setPage('reviews');
        }
      }
    },
    [drafts, activeDraftId, page],
  );

  const handleClearAllData = useCallback(() => {
    clearWorkspaceStorage();
    setDrafts([]);
    setEphemeralDraft(null);
    setActiveDraftId(null);
    setActiveAuditId(null);
    setFocusedDimension(null);
    setReplyNotice(null);
    setErrorMessage(null);
    setLastSolveEvent(null);
    if (page === 'review') {
      setPage('reviews');
    }
  }, [page]);

  const handleTrySlangLive = useCallback(() => {
    setPage('reviews');
    setHeroPresetTrigger({
      text: 'make it smooth and quick asf',
      nonce: Date.now(),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleDomainLensChange = useCallback(
    (newLens: DomainLensOption) => {
      if (!activeDraft) return;
      const rescanned = runOfflineBriefEngine({
        rawRequest: activeDraft.originalRequest,
        domainLens: newLens,
        piiRedacted: activeDraft.piiRedacted,
        piiRedactionCount: activeDraft.piiRedactionCount,
      });
      const enriched = applyScopeKitToAnalysis(
        {
          ...rescanned,
          id: activeDraft.id,
          createdAt: activeDraft.createdAt,
          title: activeDraft.title,
        },
        scopeKit,
      );
      updateActiveDraft(() => enriched);
      setActiveAuditId(null);
      setFocusedDimension(null);
      setLastSolveEvent(null);
    },
    [activeDraft, scopeKit, updateActiveDraft],
  );

  const handleReanalyzeRequest = useCallback(
    async (
      nextRequestText: string,
      lens?: DomainLensOption,
      forceMode?: 'hybrid' | 'offline_ml',
    ) => {
      if (!activeDraft) return;
      const trimmed = nextRequestText.trim();
      if (trimmed.length < 3) return;
      const targetLens = lens ?? activeDraft.selectedDomain;
      const targetMode = forceMode ?? 'hybrid';

      setIsAnalyzing(true);
      setReplyNotice(null);

      try {
        let result: BriefAnalysis;
        if (targetMode === 'offline_ml') {
          result = runOfflineBriefEngine({
            rawRequest: trimmed,
            domainLens: targetLens,
            piiRedacted: activeDraft.piiRedacted,
            piiRedactionCount: activeDraft.piiRedactionCount,
          });
        } else {
          try {
            const { res, data, isJson } = await postJsonWithRetry<BriefAnalysis>('/api/analyze', {
              rawRequest: trimmed,
              domainLens: targetLens,
              mode: 'hybrid',
              piiRedacted: activeDraft.piiRedacted,
              piiRedactionCount: activeDraft.piiRedactionCount,
            });
            if (res.ok && isJson && Array.isArray(data.briefFields)) {
              result = data;
            } else {
              result = runOfflineBriefEngine({
                rawRequest: trimmed,
                domainLens: targetLens,
                piiRedacted: activeDraft.piiRedacted,
                piiRedactionCount: activeDraft.piiRedactionCount,
              });
            }
          } catch {
            result = runOfflineBriefEngine({
              rawRequest: trimmed,
              domainLens: targetLens,
              piiRedacted: activeDraft.piiRedacted,
              piiRedactionCount: activeDraft.piiRedactionCount,
            });
          }
        }

        const enriched = applyScopeKitToAnalysis(
          {
            ...result,
            id: activeDraft.id,
            createdAt: activeDraft.createdAt,
            title: activeDraft.title,
          },
          scopeKit,
        );

        updateActiveDraft(() => enriched);
        setActiveAuditId(null);
        setFocusedDimension(null);
        setLastSolveEvent(null);
        setReplyNotice('Brief re-scanned against your updated client message.');
      } finally {
        setIsAnalyzing(false);
      }
    },
    [activeDraft, scopeKit, updateActiveDraft],
  );

  const handleReconcileReply = useCallback(
    async (replyText: string, mode: 'hybrid' | 'offline_ml' = 'hybrid'): Promise<boolean> => {
      if (!activeDraft) return false;
      const trimmed = replyText.trim();
      if (trimmed.length < 3) return false;

      const openDimensions = activeDraft.briefFields
        .filter((f) => f.status === 'to_be_confirmed')
        .map((f) => f.key);

      if (openDimensions.length === 0) {
        setReplyNotice('All 6 essentials are already confirmed.');
        return false;
      }

      setIsReconcilingReply(true);
      setReplyNotice(null);

      try {
        let recon: ReplyReconciliationResult;
        if (mode === 'offline_ml') {
          recon = runOfflineReplyReconciliation(trimmed, openDimensions);
        } else {
          try {
            const { res, data, isJson } = await postJsonWithRetry<ReplyReconciliationResult>(
              '/api/reconcile-reply',
              {
                originalRequest: activeDraft.originalRequest,
                replyText: trimmed,
                openDimensions,
                mode: 'hybrid',
              },
            );
            if (res.ok && isJson && Array.isArray(data.resolutions)) {
              recon = data;
            } else {
              recon = runOfflineReplyReconciliation(trimmed, openDimensions);
            }
          } catch {
            recon = runOfflineReplyReconciliation(trimmed, openDimensions);
          }
        }

        if (recon.resolutions.length === 0) {
          setReplyNotice(
            'No concrete details for the missing items were matched in that reply. You can still enter answers inline below.',
          );
          return false;
        }

        const { updated, resolvedCount, solveEvent } = applyReplyReconciliation(
          activeDraft,
          trimmed,
          recon.resolutions,
          recon.newDeliverables,
        );

        updateActiveDraft(() => updated);
        if (solveEvent) setLastSolveEvent(solveEvent);

        const resolvedNames = recon.resolutions
          .map((r) => activeDraft.briefFields.find((f) => f.key === r.dimensionKey)?.label ?? r.dimensionKey)
          .join(', ');
        setReplyNotice(
          `Saved ${resolvedCount} ${resolvedCount === 1 ? 'detail' : 'details'} from client reply: ${resolvedNames}.`,
        );
        return true;
      } finally {
        setIsReconcilingReply(false);
      }
    },
    [activeDraft, updateActiveDraft],
  );

  const handleUpdateBriefField = useCallback(
    (key: BriefDimensionKey, value: string, options?: { questionAsked?: string }) => {
      if (!activeDraft) return;
      const { updated, solveEvent } = applyBriefFieldUpdate(activeDraft, key, value, options);
      updateActiveDraft(() => updated);
      if (solveEvent) setLastSolveEvent(solveEvent);
    },
    [activeDraft, updateActiveDraft],
  );

  const handleResolveVagueItem = useCallback(
    (auditItemId: string, resolutionText: string, options?: { questionAsked?: string }) => {
      if (!activeDraft) return;
      const { updated, solveEvent } = applyVagueItemResolution(
        activeDraft,
        auditItemId,
        resolutionText,
        options,
      );
      updateActiveDraft(() => updated);
      if (solveEvent) setLastSolveEvent(solveEvent);
    },
    [activeDraft, updateActiveDraft],
  );

  const handleResolveTension = useCallback(
    (tensionId: string, resolutionText: string, options?: { questionAsked?: string }) => {
      if (!activeDraft) return;
      const { updated, solveEvent } = applyTensionResolution(
        activeDraft,
        tensionId,
        resolutionText,
        options,
      );
      updateActiveDraft(() => updated);
      if (solveEvent) setLastSolveEvent(solveEvent);
    },
    [activeDraft, updateActiveDraft],
  );

  const handleUpdateTitle = useCallback(
    (title: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      updateActiveDraft((draft) => ({
        ...draft,
        title: trimmed,
        updatedAt: new Date().toISOString(),
      }));
    },
    [updateActiveDraft],
  );

  const handleToggleQuestion = useCallback(
    (id: string) => {
      updateActiveDraft((draft) => ({
        ...draft,
        updatedAt: new Date().toISOString(),
        questions: draft.questions.map((q) => (q.id === id ? { ...q, included: !q.included } : q)),
      }));
    },
    [updateActiveDraft],
  );

  const handleSetAllQuestionsIncluded = useCallback(
    (included: boolean) => {
      updateActiveDraft((draft) => ({
        ...draft,
        updatedAt: new Date().toISOString(),
        questions: draft.questions.map((q) => ({ ...q, included })),
      }));
    },
    [updateActiveDraft],
  );

  const handleUpdateQuestionText = useCallback(
    (id: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      updateActiveDraft((draft) => ({
        ...draft,
        updatedAt: new Date().toISOString(),
        questions: draft.questions.map((q) => (q.id === id ? { ...q, question: trimmed } : q)),
      }));
    },
    [updateActiveDraft],
  );

  const handleAddQuestion = useCallback(
    (text: string, priority: 'quote_blocker' | 'execution_detail') => {
      const trimmed = text.trim();
      if (!trimmed) return;
      updateActiveDraft((draft) => ({
        ...draft,
        updatedAt: new Date().toISOString(),
        questions: [
          ...draft.questions,
          {
            id: `q-custom-${Date.now()}`,
            priority,
            question: trimmed,
            rationale: 'Added manually during scope review.',
            included: true,
          },
        ],
      }));
    },
    [updateActiveDraft],
  );

  const handleDeleteQuestion = useCallback(
    (id: string) => {
      updateActiveDraft((draft) => ({
        ...draft,
        updatedAt: new Date().toISOString(),
        questions: draft.questions.filter((q) => q.id !== id),
      }));
    },
    [updateActiveDraft],
  );

  const handleToggleDeliverable = useCallback(
    (id: string) => {
      updateActiveDraft((draft) => ({
        ...draft,
        updatedAt: new Date().toISOString(),
        deliverables: draft.deliverables.map((d) =>
          d.id === id ? { ...d, completed: !d.completed } : d,
        ),
      }));
    },
    [updateActiveDraft],
  );

  const handleUpdateDeliverableText = useCallback(
    (id: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      updateActiveDraft((draft) => ({
        ...draft,
        updatedAt: new Date().toISOString(),
        deliverables: draft.deliverables.map((d) => (d.id === id ? { ...d, text: trimmed } : d)),
      }));
    },
    [updateActiveDraft],
  );

  const handleAddDeliverable = useCallback(
    (text: string, status: 'confirmed' | 'to_be_confirmed' = 'to_be_confirmed') => {
      const trimmed = text.trim();
      if (!trimmed) return;
      updateActiveDraft((draft) => ({
        ...draft,
        updatedAt: new Date().toISOString(),
        deliverables: [
          ...draft.deliverables,
          {
            id: `del-custom-${Date.now()}`,
            text: trimmed,
            status,
            completed: false,
          },
        ],
      }));
    },
    [updateActiveDraft],
  );

  const handleDeleteDeliverable = useCallback(
    (id: string) => {
      updateActiveDraft((draft) => ({
        ...draft,
        updatedAt: new Date().toISOString(),
        deliverables: draft.deliverables.filter((d) => d.id !== id),
      }));
    },
    [updateActiveDraft],
  );

  return {
    // Navigation & global UI state
    page,
    navigate,
    theme,
    toggleTheme,
    commandPaletteOpen,
    setCommandPaletteOpen,
    scopeKit,
    setScopeKit,
    heroPresetTrigger,
    handleTrySlangLive,

    // Drafts
    drafts,
    activeDraft,
    handleOpenDraft,
    handleOpenSampleReview,
    handleStartNewReview,
    handleLoadTextIntoNewReview,
    handleDeleteDraft,
    handleClearAllData,

    // New brief intake state
    inputText,
    setInputText,
    titleInput,
    setTitleInput,
    domainLens,
    setDomainLens,
    redactPiiEnabled,
    setRedactPiiEnabled,
    isAnalyzing,
    errorMessage,
    setErrorMessage,
    handleAnalyze,

    // Scope Desk state & handlers
    activeAuditId,
    setActiveAuditId,
    focusedDimension,
    setFocusedDimension,
    isReconcilingReply,
    replyNotice,
    setReplyNotice,
    lastSolveEvent,
    setLastSolveEvent,
    autoOpenReplyDrawerNonce,
    handleDomainLensChange,
    handleReanalyzeRequest,
    handleReconcileReply,
    handleUpdateBriefField,
    handleResolveVagueItem,
    handleResolveTension,
    handleUpdateTitle,
    handleToggleQuestion,
    handleSetAllQuestionsIncluded,
    handleUpdateQuestionText,
    handleAddQuestion,
    handleDeleteQuestion,
    handleToggleDeliverable,
    handleUpdateDeliverableText,
    handleAddDeliverable,
    handleDeleteDeliverable,
  };
}
