import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  ImageUp,
  Loader2,
  RotateCcw,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { computeLiveXRayPreview } from '../engine/hallucinationCompare';
import { redactPii } from '../engine/piiRedactor';
import { BUILT_IN_SAMPLES } from '../engine/samples';
import { CORE_BRIEF_DIMENSIONS, type DomainLensOption } from '../engine/types';
import { postJsonWithRetry } from '../utils/apiClient';
import {
  isLikelyImageFile,
  prepareDataUrlForOcr,
  prepareImageFileForOcr,
  type PreparedOcrImage,
} from '../utils/imagePrepare';
import { CameraCaptureModal } from './CameraCaptureModal';

interface IntakePanelProps {
  briefTitle: string;
  onBriefTitleChange: (value: string) => void;
  rawText: string;
  onRawTextChange: (value: string) => void;
  domainLens: DomainLensOption;
  onDomainLensChange: (lens: DomainLensOption) => void;
  redactPiiEnabled: boolean;
  onToggleRedactPii: (enabled: boolean) => void;
  isAnalyzing: boolean;
  analysisStageLabel: string;
  errorMessage: string | null;
  canFallbackOffline: boolean;
  onAnalyze: (mode: 'hybrid' | 'offline_ml') => void;
}

const DOMAIN_OPTIONS: DomainLensOption[] = [
  'Auto',
  'Website',
  'Web/Mobile App',
  'Design',
  'General',
];
const MAX_CHARS = 8000;

interface PhotoOcrState {
  previewUrl: string;
  status: 'reading' | 'done' | 'error';
  message: string;
}

export function IntakePanel({
  briefTitle,
  onBriefTitleChange,
  rawText,
  onRawTextChange,
  domainLens,
  onDomainLensChange,
  redactPiiEnabled,
  onToggleRedactPii,
  isAnalyzing,
  analysisStageLabel,
  errorMessage,
  canFallbackOffline,
  onAnalyze,
}: IntakePanelProps) {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [photoOcr, setPhotoOcr] = useState<PhotoOcrState | null>(null);

  const piiPreview = useMemo(() => redactPii(rawText), [rawText]);
  const liveXRay = useMemo(
    () => computeLiveXRayPreview(rawText, domainLens),
    [rawText, domainLens],
  );

  const charCount = rawText.length;
  const wordCount = rawText.trim() ? rawText.trim().split(/\s+/).length : 0;
  const isTooLong = charCount > MAX_CHARS;
  const isEmpty = rawText.trim().length < 3;
  const isReadingImage = photoOcr?.status === 'reading';

  const lastPreparedRef = useRef<PreparedOcrImage | null>(null);
  const ocrRequestSeqRef = useRef(0);

  const extractTextFromPrepared = useCallback(
    async (prepared: PreparedOcrImage) => {
      const requestSeq = ++ocrRequestSeqRef.current;
      lastPreparedRef.current = prepared;
      setPhotoOcr({
        previewUrl: prepared.previewDataUrl,
        status: 'reading',
        message: 'Reading client message from screenshot…',
      });

      try {
        const { res, data: payload } = await postJsonWithRetry<{
          text?: string;
          error?: string;
        }>(
          '/api/extract-image-text',
          {
            imageDataUrl: prepared.previewDataUrl,
            ocrImageDataUrl: prepared.ocrDataUrl,
          },
          { maxAttempts: 2, timeoutMs: 45_000 },
        );

        if (ocrRequestSeqRef.current !== requestSeq) return;

        if (!res.ok) {
          setPhotoOcr({
            previewUrl: prepared.previewDataUrl,
            status: 'error',
            message:
              payload.error || 'Could not read text from this image. Try a clearer, closer shot.',
          });
          return;
        }

        const extracted = (payload.text ?? '').trim();
        if (!extracted) {
          setPhotoOcr({
            previewUrl: prepared.previewDataUrl,
            status: 'error',
            message:
              'No readable client message was spotted in that image. Try cropping closer to the text or retaking.',
          });
          return;
        }

        onRawTextChange(extracted);
        setPhotoOcr({
          previewUrl: prepared.previewDataUrl,
          status: 'done',
          message: 'Message text extracted — review or edit below before checking.',
        });
      } catch {
        if (ocrRequestSeqRef.current !== requestSeq) return;
        setPhotoOcr({
          previewUrl: prepared.previewDataUrl,
          status: 'error',
          message: 'Connection interrupted while reading the image. Click Retry to try again.',
        });
      }
    },
    [onRawTextChange],
  );

  const extractTextFromDataUrl = useCallback(
    async (imageDataUrl: string) => {
      try {
        const prepared = await prepareDataUrlForOcr(imageDataUrl);
        await extractTextFromPrepared(prepared);
      } catch {
        await extractTextFromPrepared({
          previewDataUrl: imageDataUrl,
          ocrDataUrl: imageDataUrl,
          wasDarkMode: false,
        });
      }
    },
    [extractTextFromPrepared],
  );

  const handleImageFile = useCallback(
    async (file: File | Blob) => {
      try {
        const prepared = await prepareImageFileForOcr(file);
        await extractTextFromPrepared(prepared);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not open that image. Please use a PNG, JPEG, or WebP screenshot.';
        setPhotoOcr({
          previewUrl: '',
          status: 'error',
          message: msg,
        });
      }
    },
    [extractTextFromPrepared],
  );

  // Global Ctrl+V / Cmd+V screenshot paste anywhere on the New Brief page
  useEffect(() => {
    const onWindowPaste = (e: ClipboardEvent) => {
      if (cameraOpen || isReadingImage || isAnalyzing) return;
      const items = Array.from(e.clipboardData?.items ?? []);
      const imageItem = items.find((item) => item.type.startsWith('image/'));
      if (!imageItem) return;
      const file = imageItem.getAsFile();
      if (!file) return;
      e.preventDefault();
      void handleImageFile(file);
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [cameraOpen, handleImageFile, isAnalyzing, isReadingImage]);

  return (
    <section className="mx-auto w-full max-w-[1160px] px-4 py-8 sm:px-6 md:py-10">
      {/* Page Heading */}
      <div className="border-b border-[var(--border-hairline)] pb-5">
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)] sm:text-3xl">
          Check a client message
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Paste a message, snap a photo with your camera, or upload a screenshot — we separate facts
          from vague wishes before you quote.
        </p>
      </div>

      {/* Balanced 2-Column Studio Grid */}
      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Column Stack: Composer Card + Separated Quick-Load Examples */}
        <div className="space-y-5 lg:col-span-8">
          <div
            onDragOver={(e) => {
              if (Array.from(e.dataTransfer.types).includes('Files')) {
                e.preventDefault();
                setIsDragOver(true);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsDragOver(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              const file = Array.from(e.dataTransfer.files).find((f) => isLikelyImageFile(f));
              if (file) {
                void handleImageFile(file);
              } else if (e.dataTransfer.files.length > 0) {
                setPhotoOcr({
                  previewUrl: '',
                  status: 'error',
                  message: 'Unsupported file dropped. Please drop a PNG, JPEG, or WebP screenshot.',
                });
              }
            }}
            className={`overflow-hidden rounded-xl border bg-[var(--bg-surface)] transition-colors ${
              isDragOver ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/40' : 'border-[var(--border-hairline)]'
            }`}
          >
            <div className="p-5 sm:p-6">
              {/* Step 1: Message Composer + Camera / Photo Controls */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <label
                      htmlFor="client-request-input"
                      className="text-xs font-semibold text-[var(--ink-primary)]"
                    >
                      Client message
                    </label>
                    {liveXRay && (
                      <span className="text-xs text-[var(--ink-muted)]">
                        ·{' '}
                        <strong className="font-medium text-[var(--ink-secondary)]">
                          {liveXRay.detectedDomain}
                        </strong>
                      </span>
                    )}
                  </div>

                  {/* Camera & Screenshot Capture Actions */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isReadingImage || isAnalyzing}
                      onClick={() => setCameraOpen(true)}
                      data-testid="open-camera-button"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-inset)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                    >
                      <Camera className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                      Take photo
                    </button>

                    <button
                      type="button"
                      disabled={isReadingImage || isAnalyzing}
                      onClick={() => uploadInputRef.current?.click()}
                      data-testid="upload-screenshot-button"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                    >
                      <ImageUp className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                      Upload screenshot
                    </button>

                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept="image/*"
                      data-testid="screenshot-file-input"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          void handleImageFile(file);
                        }
                      }}
                    />
                  </div>
                </div>

                {/* Captured Photo / OCR Status Bar */}
                <AnimatePresence>
                  {photoOcr && (
                    <motion.div
                      key="photo-ocr-strip"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                      data-testid="photo-ocr-strip"
                      className={`mt-3 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs ${
                        photoOcr.status === 'error'
                          ? 'border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] text-[var(--status-risk)]'
                          : photoOcr.status === 'done'
                            ? 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--ink-primary)]'
                            : 'border-[var(--border-strong)] bg-[var(--bg-inset)] text-[var(--ink-primary)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {photoOcr.previewUrl && (
                          <img
                            src={photoOcr.previewUrl}
                            alt="Scanned client message thumbnail"
                            className="h-10 w-10 shrink-0 rounded-md border border-[var(--border-hairline)] object-cover"
                          />
                        )}
                        <div className="flex min-w-0 items-center gap-2">
                          {photoOcr.status === 'reading' && (
                            <Loader2
                              className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]"
                              aria-hidden="true"
                            />
                          )}
                          {photoOcr.status === 'done' && (
                            <Check
                              className="h-3.5 w-3.5 shrink-0 text-[var(--status-ok)]"
                              aria-hidden="true"
                            />
                          )}
                          {photoOcr.status === 'error' && (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate font-medium">{photoOcr.message}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {photoOcr.status === 'error' && lastPreparedRef.current && (
                          <button
                            type="button"
                            onClick={() => {
                              if (lastPreparedRef.current) {
                                void extractTextFromPrepared(lastPreparedRef.current);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--status-risk-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--status-risk)] hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
                          >
                            Retry
                          </button>
                        )}
                        {photoOcr.status !== 'reading' && (
                          <button
                            type="button"
                            onClick={() => setCameraOpen(true)}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] whitespace-nowrap"
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            Retake
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            ocrRequestSeqRef.current += 1;
                            setPhotoOcr(null);
                          }}
                          aria-label="Dismiss photo notice"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <textarea
                  id="client-request-input"
                  value={rawText}
                  onChange={(e) => onRawTextChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      (e.metaKey || e.ctrlKey) &&
                      e.key === 'Enter' &&
                      !isAnalyzing &&
                      !isReadingImage &&
                      !isEmpty &&
                      !isTooLong
                    ) {
                      e.preventDefault();
                      onAnalyze('hybrid');
                    }
                  }}
                  placeholder='Paste a WhatsApp, Slack, or email message here — or drop / paste a screenshot (e.g., "Need a sleek e-commerce website like Apple with standard features ASAP")'
                  rows={6}
                  maxLength={MAX_CHARS + 500}
                  className="mt-2.5 w-full resize-y rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3.5 py-3 text-sm leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
                />

                {/* Compact Utility Footer */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                  <div className="flex items-center gap-3">
                    <span className="font-mono tabular-nums">
                      {wordCount} {wordCount === 1 ? 'word' : 'words'} ·{' '}
                      <span className={isTooLong ? 'font-semibold text-[var(--status-risk)]' : ''}>
                        {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()} chars
                      </span>
                    </span>
                    {(rawText.length > 0 || photoOcr) && (
                      <button
                        type="button"
                        onClick={() => {
                          ocrRequestSeqRef.current += 1;
                          onRawTextChange('');
                          onBriefTitleChange('');
                          setPhotoOcr(null);
                        }}
                        className="font-medium text-[var(--ink-secondary)] underline decoration-[var(--border-strong)] underline-offset-2 hover:text-[var(--ink-primary)]"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <label className="inline-flex items-center gap-2 text-[var(--ink-secondary)] select-none">
                    <input
                      type="checkbox"
                      checked={redactPiiEnabled}
                      onChange={(e) => onToggleRedactPii(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                    />
                    <span className="whitespace-nowrap">Hide emails &amp; phones</span>
                  </label>
                </div>
              </div>

              {/* Real-Time Live Preview Strip */}
              <AnimatePresence>
                {liveXRay && (
                  <motion.div
                    key="live-xray-bar"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    data-testid="live-xray-bar"
                    className="mt-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-inset)] px-4 py-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                        <span className="font-medium text-[var(--ink-muted)]">Live preview</span>
                        <span aria-hidden="true" className="text-[var(--border-strong)]">
                          ·
                        </span>
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            liveXRay.grade.letter === 'A' || liveXRay.grade.letter === 'B'
                              ? 'text-[var(--status-ok)]'
                              : liveXRay.grade.letter === 'C'
                                ? 'text-[var(--status-warn)]'
                                : 'text-[var(--status-risk)]'
                          }`}
                        >
                          Grade {liveXRay.grade.letter} · {liveXRay.grade.score}% ready
                        </span>
                        <span aria-hidden="true" className="text-[var(--border-strong)]">
                          ·
                        </span>
                        <span className="text-[var(--ink-secondary)]">
                          <strong className="font-mono font-semibold text-[var(--ink-primary)] tabular-nums">
                            {liveXRay.confirmedCount}/{liveXRay.totalDimensions}
                          </strong>{' '}
                          details spotted
                        </span>
                      </div>

                      <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                        {liveXRay.grade.verdict}
                      </span>
                    </div>

                    {liveXRay.vagueTerms.length > 0 && (
                      <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
                        Vague words ({liveXRay.vagueTerms.length}):{' '}
                        <span className="font-mono font-medium text-[var(--status-warn)]">
                          {liveXRay.vagueTerms.map((t) => `“${t}”`).join(', ')}
                        </span>
                      </p>
                    )}

                    {liveXRay.tensionCount > 0 && liveXRay.topTensionTitle && (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--status-risk)]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Unrealistic scope: {liveXRay.topTensionTitle}
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Live PII Detection Notice */}
              {piiPreview.redactionCount > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-3.5 py-2.5 text-xs text-[var(--ink-primary)]">
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      className="h-4 w-4 shrink-0 text-[var(--status-ok)]"
                      aria-hidden="true"
                    />
                    <span>
                      Found{' '}
                      <strong className="font-mono tabular-nums">{piiPreview.redactionCount}</strong>{' '}
                      email or phone number{piiPreview.redactionCount === 1 ? '' : 's'}.{' '}
                      {redactPiiEnabled
                        ? 'Hidden locally before checking.'
                        : 'Hide contact info before sending.'}
                    </span>
                  </div>
                  {!redactPiiEnabled && (
                    <button
                      type="button"
                      onClick={() => onToggleRedactPii(true)}
                      className="font-semibold text-[var(--accent)] underline underline-offset-4 whitespace-nowrap"
                    >
                      Hide them
                    </button>
                  )}
                </div>
              )}

              {/* Step 2: Optional Project Details Row */}
              <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[var(--border-hairline)] pt-5 sm:grid-cols-12">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="brief-intake-title"
                    className="block text-xs font-semibold text-[var(--ink-primary)]"
                  >
                    Project name{' '}
                    <span className="font-normal text-[var(--ink-muted)]">(optional)</span>
                  </label>
                  <input
                    id="brief-intake-title"
                    type="text"
                    value={briefTitle}
                    onChange={(e) => onBriefTitleChange(e.target.value)}
                    placeholder="e.g., Candle shop website"
                    maxLength={120}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3.5 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label
                    htmlFor="domain-lens-intake"
                    className="block text-xs font-semibold text-[var(--ink-primary)]"
                  >
                    Project type
                  </label>
                  <select
                    id="domain-lens-intake"
                    value={domainLens}
                    onChange={(e) => onDomainLensChange(e.target.value as DomainLensOption)}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
                  >
                    {DOMAIN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt === 'Auto' && liveXRay
                          ? `Auto (${liveXRay.detectedDomain})`
                          : opt === 'Auto'
                            ? 'Auto-detect'
                            : opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Step 3: Action Footer */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-5">
                <button
                  type="button"
                  disabled={isAnalyzing || isReadingImage || isEmpty || isTooLong}
                  onClick={() => onAnalyze('offline_ml')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <Zap className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                  Instant check
                </button>

                <div className="flex items-center gap-2.5">
                  <span className="hidden font-mono text-[11px] text-[var(--ink-muted)] sm:inline">
                    ⌘/Ctrl + Enter
                  </span>
                  <button
                    type="button"
                    disabled={isAnalyzing || isReadingImage || isEmpty || isTooLong}
                    onClick={() => onAnalyze('hybrid')}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4.5 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                  >
                    {isAnalyzing ? analysisStageLabel : 'Check with AI'}
                    {!isAnalyzing && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              {/* Honest Error Banner */}
              {errorMessage && (
                <div
                  role="alert"
                  className="mt-4 flex flex-col gap-3 rounded-lg border border-[var(--status-risk-border)] bg-[var(--status-risk-bg)] px-4 py-3 text-xs text-[var(--status-risk)] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{errorMessage}</span>
                  </div>
                  {canFallbackOffline && (
                    <button
                      type="button"
                      onClick={() => onAnalyze('offline_ml')}
                      className="rounded-lg border border-[var(--status-risk-border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--status-risk)] hover:bg-[var(--bg-surface-hover)] whitespace-nowrap shrink-0"
                    >
                      Run instant check instead
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Separated Sibling Section: Quick-Load Example Messages */}
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
              <h2 className="font-display text-xs font-bold text-[var(--ink-primary)]">
                Or load an example message
              </h2>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Click any scenario to fill the composer
              </p>
            </div>

            <div className="mt-2.5 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--border-hairline)] sm:grid-cols-2">
              {BUILT_IN_SAMPLES.map((sample) => {
                const isSelected = rawText.trim() === sample.text.trim();
                const isGoodGrade =
                  sample.tag.includes('Grade A') || sample.tag.includes('Grade B');

                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      ocrRequestSeqRef.current += 1;
                      onRawTextChange(sample.text);
                      onBriefTitleChange(sample.label);
                      setPhotoOcr(null);
                      if (sample.id === 'landing-redesign') {
                        onToggleRedactPii(true);
                      }
                    }}
                    className={`group flex flex-col justify-between p-3.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-soft)]'
                        : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--ink-muted)]">
                        {isSelected && (
                          <Check className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                        )}
                        {sample.channel}
                      </span>
                      <span
                        className={`font-mono text-[10.5px] font-medium ${
                          isGoodGrade ? 'text-[var(--status-ok)]' : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {sample.tag}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                      {sample.label}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--ink-secondary)]">
                      &ldquo;{sample.text}&rdquo;
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Calm Reference Sidebar */}
        <aside
          aria-label="What we check"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-4"
        >
          <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
            What we check
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
            Every message is checked for 6 essentials. Anything missing stays{' '}
            <strong className="font-semibold text-[var(--ink-primary)]">To be confirmed</strong>.
          </p>

          <ul className="mt-4 divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
            {CORE_BRIEF_DIMENSIONS.map((dim, idx) => (
              <li key={dim.key} className="py-2.5 text-xs leading-relaxed">
                <span className="font-mono text-[var(--ink-muted)]">0{idx + 1}</span>{' '}
                <strong className="font-semibold text-[var(--ink-primary)]">{dim.label}</strong>
                <span className="mt-0.5 block text-[11px] text-[var(--ink-muted)]">
                  {dim.description}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-3 border-t border-[var(--border-hairline)] pt-3.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
            We also flag vague words like &ldquo;modern&rdquo;, &ldquo;smooth&rdquo;, or
            &ldquo;quick asf&rdquo;, and warn you when a big build clashes with a rushed deadline.
          </div>
        </aside>
      </div>

      {/* Live Camera Capture Modal */}
      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptureDataUrl={(dataUrl) => {
          void extractTextFromDataUrl(dataUrl);
        }}
        onFallbackFileSelected={(file) => {
          void handleImageFile(file);
        }}
      />
    </section>
  );
}
